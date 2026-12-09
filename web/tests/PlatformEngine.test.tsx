import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildFeatureMatrix, detectPlatformCapabilities } from '../src/platform/capabilities';
import { engineManager } from '../src/platform/engineManager';
import { HttpProcessingAdapter } from '../src/platform/adapters/httpAdapter';
import { ProcessingEngine } from '../src/platform/types';

describe('Platform Engine & Capability Detection', () => {
  afterEach(() => {
    engineManager.registerAdapters({
      httpAdapter: new HttpProcessingAdapter(),
      browserAdapter: undefined,
      desktopAdapter: undefined,
    });
    engineManager.resetEngine();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('builds honest capability matrices for desktop and browser modes', async () => {
    const desktopCaps = await detectPlatformCapabilities('desktop', {
      rustCoreVersion: '1.0.0',
      pythonWorkerReady: true,
    });
    expect(desktopCaps.mode).toBe('desktop');
    expect(desktopCaps.maxUploadSizeMb).toBe(100);
    expect(desktopCaps.features.every((f) => f.level === 'full')).toBe(true);

    const browserFeatures = buildFeatureMatrix('browser');
    expect(browserFeatures.find((f) => f.id === 'vectors_wasm')?.level).toBe('full');
    expect(browserFeatures.find((f) => f.id === 'rag_browser')?.level).toBe('imported_artifact');
    expect(browserFeatures.find((f) => f.id === 'datasets_browser')?.alternative).toContain(
      'XakuGraph Desktop'
    );
  });

  it('tracks active jobs and triggers AbortSignal cancellation', async () => {
    const observedJobCounts: number[] = [];
    const unsubscribe = engineManager.subscribeJobs((jobs) => {
      observedJobCounts.push(jobs.length);
    });

    let capturedSignal: AbortSignal | undefined;
    const pendingPromise = engineManager.runTracked('Test Long Task', async (opts) => {
      capturedSignal = opts.signal;
      opts.onProgress?.({
        jobId: 'ignored',
        label: 'Test Long Task',
        stage: 'Crunching',
        percent: 50,
        cancellable: true,
      });
      await new Promise<void>((_resolve, reject) => {
        opts.signal?.addEventListener('abort', () => reject(new Error('Aborted')), { once: true });
      });
    });

    const activeJobs = engineManager.getJobs();
    expect(activeJobs).toHaveLength(1);
    expect(activeJobs[0].stage).toBe('Crunching');
    expect(activeJobs[0].percent).toBe(50);

    await engineManager.cancelJob(activeJobs[0].jobId);
    expect(capturedSignal?.aborted).toBe(true);
    await expect(pendingPromise).rejects.toThrow('Aborted');
    expect(engineManager.getJobs()).toHaveLength(0);
    expect(observedJobCounts).toContain(1);
    unsubscribe();
  });

  it('falls back to registered browserAdapter when HTTP health probe fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Connection refused')));

    const mockBrowserEngine = {
      mode: 'browser',
      label: 'Browser WASM',
      getCapabilities: vi.fn().mockResolvedValue(await detectPlatformCapabilities('browser')),
      getHealth: vi.fn(),
      cancelJob: vi.fn().mockResolvedValue(false),
    } as unknown as ProcessingEngine;

    engineManager.registerAdapters({ browserAdapter: mockBrowserEngine });
    const resolved = await engineManager.resolveBestEngine();
    expect(resolved.mode).toBe('browser');
  });
});
