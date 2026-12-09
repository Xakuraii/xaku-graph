import { isTauriDesktop } from '../services/desktopBridge';
import { httpProcessingAdapter } from './adapters/httpAdapter';
import {
  ExecutionMode,
  JobInfo,
  JobProgressEvent,
  PlatformCapabilities,
  ProcessingEngine,
  ProcessingOptions,
} from './types';

type JobListener = (jobs: JobInfo[]) => void;
type EngineListener = (engine: ProcessingEngine) => void;

export interface RegisteredEngineOptions {
  desktopAdapter?: ProcessingEngine;
  browserAdapter?: ProcessingEngine;
  httpAdapter?: ProcessingEngine;
}

class EngineManager {
  private httpAdapter: ProcessingEngine = httpProcessingAdapter;
  private desktopAdapter: ProcessingEngine | null = null;
  private browserAdapter: ProcessingEngine | null = null;
  private activeEngine: ProcessingEngine | null = null;

  private activeJobs = new Map<string, { info: JobInfo; controller: AbortController }>();
  private jobListeners = new Set<JobListener>();
  private engineListeners = new Set<EngineListener>();
  private jobCounter = 0;

  registerAdapters(adapters: RegisteredEngineOptions): void {
    if (adapters.httpAdapter) this.httpAdapter = adapters.httpAdapter;
    if (adapters.desktopAdapter) this.desktopAdapter = adapters.desktopAdapter;
    if (adapters.browserAdapter) this.browserAdapter = adapters.browserAdapter;
    this.activeEngine = null;
  }

  getConfiguredMode(): ExecutionMode | 'auto' {
    const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
    const raw = viteEnv?.VITE_ENGINE_MODE?.trim().toLowerCase();
    if (raw === 'browser' || raw === 'desktop' || raw === 'http_legacy' || raw === 'http') {
      return raw === 'http' ? 'http_legacy' : raw;
    }
    return 'auto';
  }

  getEngine(): ProcessingEngine {
    if (this.activeEngine) {
      return this.activeEngine;
    }

    const configured = this.getConfiguredMode();
    if (configured === 'browser' && this.browserAdapter) {
      this.activeEngine = this.browserAdapter;
      return this.activeEngine;
    }
    if (configured === 'http_legacy') {
      this.activeEngine = this.httpAdapter;
      return this.activeEngine;
    }
    if ((configured === 'desktop' || isTauriDesktop()) && this.desktopAdapter) {
      this.activeEngine = this.desktopAdapter;
      return this.activeEngine;
    }
    if (isTauriDesktop()) {
      this.activeEngine = this.httpAdapter;
      return this.activeEngine;
    }

    // In standard web sessions without an explicit browser adapter registered yet,
    // default to httpAdapter (until Phase 4 registers browserAdapter or health check triggers fallback).
    return this.httpAdapter;
  }

  setEngine(engine: ProcessingEngine): void {
    this.activeEngine = engine;
    for (const listener of this.engineListeners) {
      listener(engine);
    }
  }

  resetEngine(): void {
    this.activeEngine = null;
  }

  async resolveBestEngine(): Promise<ProcessingEngine> {
    const configured = this.getConfiguredMode();
    if (configured === 'browser' && this.browserAdapter) {
      this.setEngine(this.browserAdapter);
      return this.browserAdapter;
    }
    if (configured === 'http_legacy') {
      this.setEngine(this.httpAdapter);
      return this.httpAdapter;
    }
    if ((configured === 'desktop' || isTauriDesktop()) && this.desktopAdapter) {
      this.setEngine(this.desktopAdapter);
      return this.desktopAdapter;
    }
    if (isTauriDesktop()) {
      this.setEngine(this.httpAdapter);
      return this.httpAdapter;
    }

    // Standard web session: probe HTTP backend briefly; if unavailable and browserAdapter exists, switch cleanly.
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1500);
      try {
        await this.httpAdapter.getHealth({ signal: controller.signal });
        this.setEngine(this.httpAdapter);
        return this.httpAdapter;
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      if (this.browserAdapter) {
        this.setEngine(this.browserAdapter);
        return this.browserAdapter;
      }
      this.setEngine(this.httpAdapter);
      return this.httpAdapter;
    }
  }

  async getCapabilities(): Promise<PlatformCapabilities> {
    return this.getEngine().getCapabilities();
  }

  subscribeEngine(listener: EngineListener): () => void {
    this.engineListeners.add(listener);
    return () => {
      this.engineListeners.delete(listener);
    };
  }

  subscribeJobs(listener: JobListener): () => void {
    this.jobListeners.add(listener);
    listener(this.getJobs());
    return () => {
      this.jobListeners.delete(listener);
    };
  }

  getJobs(): JobInfo[] {
    return Array.from(this.activeJobs.values()).map((entry) => entry.info);
  }

  private emitJobs(): void {
    const snapshot = this.getJobs();
    for (const listener of this.jobListeners) {
      listener(snapshot);
    }
  }

  async runTracked<T>(
    label: string,
    executor: (options: ProcessingOptions) => Promise<T>,
    externalOptions?: ProcessingOptions
  ): Promise<T> {
    this.jobCounter += 1;
    const jobId = `job-${Date.now()}-${this.jobCounter}`;
    const controller = new AbortController();

    const onAbortExternal = () => controller.abort();
    if (externalOptions?.signal) {
      if (externalOptions.signal.aborted) {
        controller.abort();
      } else {
        externalOptions.signal.addEventListener('abort', onAbortExternal, { once: true });
      }
    }

    const info: JobInfo = {
      jobId,
      label,
      stage: 'Running',
      percent: null,
      cancellable: true,
      status: 'running',
      startedAt: Date.now(),
    };
    this.activeJobs.set(jobId, { info, controller });
    this.emitJobs();

    const handleProgress = (event: JobProgressEvent) => {
      const existing = this.activeJobs.get(jobId);
      if (existing) {
        existing.info = {
          ...existing.info,
          stage: event.stage,
          percent: event.percent,
        };
        this.emitJobs();
      }
      externalOptions?.onProgress?.(event);
    };

    try {
      const result = await executor({
        signal: controller.signal,
        onProgress: handleProgress,
        jobLabel: label,
      });
      this.activeJobs.delete(jobId);
      this.emitJobs();
      return result;
    } catch (err) {
      this.activeJobs.delete(jobId);
      this.emitJobs();
      throw err;
    } finally {
      externalOptions?.signal?.removeEventListener('abort', onAbortExternal);
    }
  }

  async cancelJob(jobId: string): Promise<boolean> {
    const entry = this.activeJobs.get(jobId);
    if (!entry) return false;
    entry.controller.abort();
    const cancelledBackend = await this.getEngine().cancelJob(jobId).catch(() => false);
    this.activeJobs.delete(jobId);
    this.emitJobs();
    return cancelledBackend || true;
  }
}

export const engineManager = new EngineManager();
