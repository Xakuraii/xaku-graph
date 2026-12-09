import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesktopAddonsPanel } from '../src/components/DesktopAddonsPanel';
import { Header } from '../src/components/Header';
import { DESKTOP_DOWNLOAD_URL } from '../src/components/DesktopDownloadBanner';
import { browserProcessingAdapter } from '../src/platform/adapters/browserAdapter';
import { DesktopProcessingAdapter } from '../src/platform/adapters/desktopAdapter';
import { buildFeatureMatrix, detectPlatformCapabilities } from '../src/platform/capabilities';
import { engineManager } from '../src/platform/engineManager';
import { ProcessingEngine } from '../src/platform/types';

describe('Platform Engine & Capability Detection', () => {
  afterEach(() => {
    engineManager.registerAdapters({
      browserAdapter: browserProcessingAdapter,
      desktopAdapter: new DesktopProcessingAdapter(),
    });
    engineManager.resetEngine();
    delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('builds honest capability matrices for full desktop vs limited web modes', async () => {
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
    expect(browserFeatures.find((f) => f.id === 'ml_browser')?.level).toBe('compatible_model');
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

  it('resolves directly to browserAdapter outside Tauri desktop with zero HTTP probing', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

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
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('routes DesktopProcessingAdapter vectors to native Rust IPC and datasets to python_worker_call', async () => {
    const invokeMock = vi.fn().mockImplementation(async (cmd: string) => {
      if (cmd === 'native_vector_similarity_full') {
        return {
          dimension: 2,
          cosine_similarity: 0,
          cosine_distance: 1,
          euclidean_distance: Math.SQRT2,
          manhattan_distance: 2,
          dot_product: 0,
          angle_degrees: 90,
          norm_a: 1,
          norm_b: 1,
          normalized_a: [1, 0],
          normalized_b: [0, 1],
        };
      }
      if (cmd === 'python_worker_call') {
        return { datasets: [], total: 0 };
      }
      return null;
    });

    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {
      invoke: invokeMock,
    };

    const desktop = new DesktopProcessingAdapter();
    const sim = await desktop.computeSimilarity({ vector_a: [1, 0], vector_b: [0, 1] });
    expect(sim.angle_degrees).toBe(90);
    expect(invokeMock).toHaveBeenCalledWith('native_vector_similarity_full', {
      vectorA: [1, 0],
      vectorB: [0, 1],
    });

    const dsList = await desktop.listDatasets();
    expect(dsList.datasets).toEqual([]);
    expect(invokeMock).toHaveBeenCalledWith(
      'python_worker_call',
      expect.objectContaining({ method: 'datasets.list' })
    );
  });

  it('shows Download Desktop CTA button in browser Header mode and hides it in desktop mode', () => {
    const { rerender } = render(
      <Header
        health={null}
        loading={false}
        isDark={true}
        onThemeChange={vi.fn()}
        engineMode="browser"
      />
    );
    const link = screen.getByRole('link', { name: /Download Desktop/i });
    expect(link).toHaveAttribute('href', DESKTOP_DOWNLOAD_URL);

    rerender(
      <Header
        health={null}
        loading={false}
        isDark={true}
        onThemeChange={vi.fn()}
        engineMode="desktop"
      />
    );
    expect(screen.queryByRole('link', { name: /Download Desktop/i })).not.toBeInTheDocument();
  });

  it('renders DesktopAddonsPanel only on Desktop, displays MB/GB sizes, and triggers install on click', async () => {
    const installMock = vi.fn().mockResolvedValue({
      pack: {
        id: 'ml_suite',
        title: 'Optional AI & UMAP Pack',
        summary: 'Adds UMAP and neural embeddings.',
        details: 'Optional pack.',
        unlocks: ['UMAP 2D & 3D manifold projection'],
        packages: ['umap-learn>=0.5.6'],
        download_size_mb: 220,
        disk_size_mb: 950,
        download_size_label: '~220 MB download',
        disk_size_label: '842 MB installed',
        installed_size_mb: 842,
        installed: true,
        can_install: true,
      },
      installed_now: true,
      message: 'Optional AI & UMAP Pack installed successfully (842 MB installed).',
    });

    const listMock = vi
      .fn()
      .mockResolvedValueOnce([
        {
          id: 'ml_suite',
          title: 'Optional AI & UMAP Pack',
          summary: 'Adds UMAP manifold projection plus offline neural text and image embeddings.',
          details: 'Core features already work without it.',
          unlocks: ['UMAP 2D & 3D manifold projection'],
          packages: ['umap-learn>=0.5.6', 'torch>=2.4.0'],
          download_size_mb: 220,
          disk_size_mb: 950,
          download_size_label: '~220 MB download',
          disk_size_label: '~950 MB disk space',
          installed: false,
          can_install: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'ml_suite',
          title: 'Optional AI & UMAP Pack',
          summary: 'Adds UMAP manifold projection plus offline neural text and image embeddings.',
          details: 'Core features already work without it.',
          unlocks: ['UMAP 2D & 3D manifold projection'],
          packages: ['umap-learn>=0.5.6', 'torch>=2.4.0'],
          download_size_mb: 220,
          disk_size_mb: 950,
          download_size_label: '~220 MB download',
          disk_size_label: '842 MB installed',
          installed_size_mb: 842,
          installed: true,
          can_install: true,
        },
      ]);

    const onInstalled = vi.fn();
    engineManager.setEngine({
      ...browserProcessingAdapter,
      mode: 'desktop',
      listAddons: listMock,
      installAddon: installMock,
    } as unknown as ProcessingEngine);

    render(<DesktopAddonsPanel packId="ml_suite" onInstalled={onInstalled} />);

    await waitFor(() => {
      expect(screen.getByText('Optional AI & UMAP Pack')).toBeInTheDocument();
      expect(screen.getByText(/~220 MB download/i)).toBeInTheDocument();
      expect(screen.getByText(/~950 MB disk space/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Download & Install/i }));

    await waitFor(() => {
      expect(installMock).toHaveBeenCalledWith('ml_suite', expect.any(Object));
      expect(onInstalled).toHaveBeenCalledWith('ml_suite');
    });
  });
});
