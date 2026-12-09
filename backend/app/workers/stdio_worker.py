"""Persistent NDJSON stdin/stdout worker for XakuGraph Desktop (Tauri 2).

Reads newline-delimited JSON commands from stdin and writes protocol frames to
the original stdout handle while redirecting Python stdout/logging diagnostics
to stderr so protocol framing is never corrupted.
"""

from __future__ import annotations

import json
import logging
import os
import platform
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Any

# Configure bounded thread counts before importing Polars/NumPy/Scikit-learn to
# prevent CPU oversubscription alongside Rust Rayon threads.
_CPU_COUNT = os.cpu_count() or 4
_DEFAULT_WORKER_THREADS = str(max(1, min(4, _CPU_COUNT // 2)))
for _env_key in (
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "POLARS_MAX_THREADS",
):
    os.environ.setdefault(_env_key, _DEFAULT_WORKER_THREADS)

from app.workers.dispatcher import WorkerDispatchError, dispatch_command  # noqa: E402

PROTOCOL_VERSION = "1.0"


class StdioWorkerServer:
    """Line-delimited JSON-RPC server over stdin/stdout with cooperative job cancellation."""

    def __init__(self, stdin_stream: Any, stdout_stream: Any) -> None:
        self._stdin = stdin_stream
        self._stdout = stdout_stream
        self._write_lock = threading.Lock()
        self._jobs_lock = threading.Lock()
        self._cancel_events: dict[str, threading.Event] = {}
        self._shutdown = threading.Event()
        self._executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="xaku-py")

    def emit(self, payload: dict[str, Any]) -> None:
        # Use pure-ASCII JSON escaping so frozen Windows cp1252 pipes never raise UnicodeEncodeError.
        line = json.dumps(payload, ensure_ascii=True, separators=(",", ":")) + "\n"
        with self._write_lock:
            self._stdout.write(line)
            self._stdout.flush()

    def _run_job(
        self,
        request_id: str,
        method: str,
        params: dict[str, Any],
        job_id: str | None,
    ) -> None:
        cancel_event = threading.Event()
        if job_id:
            with self._jobs_lock:
                self._cancel_events[job_id] = cancel_event

        def on_progress(stage: str, percent: float | None) -> None:
            if job_id:
                self.emit(
                    {
                        "type": "progress",
                        "request_id": request_id,
                        "job_id": job_id,
                        "stage": stage,
                        "percent": percent,
                    }
                )

        try:
            result = dispatch_command(
                method,
                params,
                cancel_event=cancel_event,
                progress_cb=on_progress if job_id else None,
            )
            self.emit(
                {
                    "type": "response",
                    "request_id": request_id,
                    "ok": True,
                    "result": result,
                }
            )
        except WorkerDispatchError as err:
            self.emit(
                {
                    "type": "response",
                    "request_id": request_id,
                    "ok": False,
                    "error": {
                        "code": err.code,
                        "status": err.status,
                        "message": err.message,
                    },
                }
            )
        except Exception as err:
            logging.getLogger(__name__).exception("Unhandled exception in worker job '%s'", method)
            self.emit(
                {
                    "type": "response",
                    "request_id": request_id,
                    "ok": False,
                    "error": {
                        "code": "INTERNAL",
                        "status": 500,
                        "message": str(err),
                    },
                }
            )
        finally:
            if job_id:
                with self._jobs_lock:
                    self._cancel_events.pop(job_id, None)

    def handle_line(self, raw_line: str) -> bool:
        """Process one NDJSON request line. Returns False when shutdown is requested."""
        line = raw_line.strip()
        if not line:
            return True

        try:
            msg = json.loads(line)
        except json.JSONDecodeError as err:
            self.emit(
                {
                    "type": "response",
                    "request_id": None,
                    "ok": False,
                    "error": {
                        "code": "BAD_JSON",
                        "status": 400,
                        "message": f"Invalid JSON frame: {err}",
                    },
                }
            )
            return True

        request_id = msg.get("request_id")
        method = str(msg.get("method", ""))
        params = msg.get("params") or {}
        job_id = msg.get("job_id")

        if method == "ping":
            self.emit(
                {
                    "type": "response",
                    "request_id": request_id,
                    "ok": True,
                    "result": {
                        "pong": True,
                        "protocol_version": PROTOCOL_VERSION,
                        "pid": os.getpid(),
                    },
                }
            )
            return True

        if method == "cancel":
            target_job = str(params.get("job_id", ""))
            cancelled = False
            with self._jobs_lock:
                ev = self._cancel_events.get(target_job)
                if ev is not None:
                    ev.set()
                    cancelled = True
            self.emit(
                {
                    "type": "response",
                    "request_id": request_id,
                    "ok": True,
                    "result": {"cancelled": cancelled, "job_id": target_job},
                }
            )
            return True

        if method == "shutdown":
            self._shutdown.set()
            self.emit(
                {
                    "type": "response",
                    "request_id": request_id,
                    "ok": True,
                    "result": {"shutting_down": True},
                }
            )
            return False

        self._executor.submit(self._run_job, str(request_id), method, params, job_id)
        return True

    def serve_forever(self) -> None:
        self.emit(
            {
                "type": "ready",
                "protocol_version": PROTOCOL_VERSION,
                "pid": os.getpid(),
                "python_version": platform.python_version(),
            }
        )
        try:
            while not self._shutdown.is_set():
                raw_line = self._stdin.readline()
                if raw_line == "":
                    break
                if not self.handle_line(raw_line):
                    break
        finally:
            self._executor.shutdown(wait=True, cancel_futures=False)


def main() -> None:
    # Preserve raw stdout for protocol messages; redirect all prints & logs to stderr
    protocol_stdout = sys.stdout
    for stream in (sys.stdin, protocol_stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            try:
                reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass
    sys.stdout = sys.stderr
    logging.basicConfig(
        stream=sys.stderr,
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )

    server = StdioWorkerServer(sys.stdin, protocol_stdout)
    server.serve_forever()


if __name__ == "__main__":
    main()
