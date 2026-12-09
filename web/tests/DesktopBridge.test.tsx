import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesktopProcessingAdapter } from '../src/platform/adapters/desktopAdapter';
import {
  computeVectorSimilarityNative,
  getDesktopRuntimeInfo,
  isTauriDesktop,
  restartDesktopPythonWorker,
} from '../src/services/desktopBridge';

interface MutableTauriWindow extends Window {
  __TAURI_INTERNALS__?: {
    invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
  };
}

describe('desktopBridge & Tauri IPC routing', () => {
  const originalLocation = window.location;

  afterEach(() => {
    const win = window as MutableTauriWindow;
    delete win.__TAURI_INTERNALS__;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    vi.restoreAllMocks();
  });

  it('returns false in standard browser sessions', () => {
    expect(isTauriDesktop()).toBe(false);
  });

  it('detects Tauri desktop runtime on tauri.localhost', () => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: new URL('http://tauri.localhost/'),
    });

    expect(isTauriDesktop()).toBe(true);
  });

  it('invokes Tauri IPC commands when __TAURI_INTERNALS__.invoke is injected', async () => {
    const invokeMock = vi
      .fn()
      .mockResolvedValueOnce({
        core_version: '1.0.0',
        app_version: '1.0.0',
        platform: 'windows',
        worker_running: true,
        worker_pid: 4242,
        protocol_version: '1.0',
        backend_dir: 'D:\\Project\\backend',
      })
      .mockResolvedValueOnce({
        running: true,
        pid: 5151,
        protocol_version: '1.0',
        backend_dir: 'D:\\Project\\backend',
        recent_stderr: [],
      })
      .mockResolvedValueOnce({
        cosine_similarity: 1,
        cosine_distance: 0,
        euclidean_distance: 0,
        manhattan_distance: 0,
        dot_product: 5,
        dimension: 2,
      });

    (window as MutableTauriWindow).__TAURI_INTERNALS__ = {
      invoke: invokeMock,
    };

    expect(isTauriDesktop()).toBe(true);

    const runtimeInfo = await getDesktopRuntimeInfo();
    expect(runtimeInfo?.worker_pid).toBe(4242);
    expect(runtimeInfo?.worker_running).toBe(true);

    const restarted = await restartDesktopPythonWorker();
    expect(restarted?.running).toBe(true);
    expect(restarted?.pid).toBe(5151);

    const nativeResult = await computeVectorSimilarityNative([1, 2], [1, 2]);
    expect(nativeResult?.dot_product).toBe(5);

    expect(invokeMock).toHaveBeenNthCalledWith(1, 'get_desktop_runtime_info', undefined);
    expect(invokeMock).toHaveBeenNthCalledWith(2, 'python_worker_restart', undefined);
    expect(invokeMock).toHaveBeenNthCalledWith(3, 'compute_vector_similarity_native', {
      vectorA: [1, 2],
      vectorB: [1, 2],
    });
  });

  it('routes DesktopProcessingAdapter.getHealth directly through persistent Python stdio worker IPC', async () => {
    const invokeMock = vi.fn().mockResolvedValue({
      status: 'healthy',
      version: '1.0.0',
      environment: 'desktop-native-worker',
      timestamp: new Date().toISOString(),
      modules: {},
      system_info: { python_version: '3.12.10', platform: 'Windows', debug: false },
    });
    (window as MutableTauriWindow).__TAURI_INTERNALS__ = {
      invoke: invokeMock,
    };

    const adapter = new DesktopProcessingAdapter();
    const health = await adapter.getHealth();
    expect(health.status).toBe('healthy');
    expect(invokeMock).toHaveBeenCalledWith('python_worker_call', {
      method: 'health',
      params: {},
      jobId: null,
      timeoutMs: 180_000,
    });
  });
});
