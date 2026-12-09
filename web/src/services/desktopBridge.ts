export interface DesktopRuntimeInfo {
  core_version: string;
  app_version: string;
  platform: string;
  worker_running: boolean;
  worker_pid: number | null;
  protocol_version: string | null;
  backend_dir: string | null;
}

export interface WorkerStatusSnapshot {
  running: boolean;
  pid: number | null;
  protocol_version: string | null;
  backend_dir: string | null;
  recent_stderr: string[];
}

export interface NativeVectorResult {
  cosine_similarity: number;
  cosine_distance: number;
  euclidean_distance: number;
  manhattan_distance: number;
  dot_product: number;
  dimension: number;
}

interface TauriInternals {
  invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface TauriGlobalWindow extends Window {
  __TAURI_INTERNALS__?: TauriInternals;
  __TAURI__?: {
    core?: {
      invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
  };
}

function getTauriInvoke():
  | (<T>(cmd: string, args?: Record<string, unknown>) => Promise<T>)
  | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as TauriGlobalWindow;
  if (typeof win.__TAURI_INTERNALS__?.invoke === 'function') {
    return win.__TAURI_INTERNALS__.invoke.bind(win.__TAURI_INTERNALS__);
  }
  if (typeof win.__TAURI__?.core?.invoke === 'function') {
    return win.__TAURI__.core.invoke.bind(win.__TAURI__.core);
  }
  return null;
}

export function isTauriDesktop(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (getTauriInvoke() !== null) {
    return true;
  }
  const { protocol, hostname } = window.location;
  return protocol === 'tauri:' || hostname === 'tauri.localhost';
}

async function invokeTauriCommand<T>(
  command: string,
  args?: Record<string, unknown>
): Promise<T | null> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    return null;
  }
  return invoke<T>(command, args);
}

export async function getDesktopRuntimeInfo(): Promise<DesktopRuntimeInfo | null> {
  return invokeTauriCommand<DesktopRuntimeInfo>('get_desktop_runtime_info');
}

export async function restartDesktopPythonWorker(): Promise<WorkerStatusSnapshot | null> {
  return invokeTauriCommand<WorkerStatusSnapshot>('python_worker_restart');
}

export async function computeVectorSimilarityNative(
  vectorA: number[],
  vectorB: number[]
): Promise<NativeVectorResult | null> {
  return invokeTauriCommand<NativeVectorResult>('compute_vector_similarity_native', {
    vectorA,
    vectorB,
  });
}
