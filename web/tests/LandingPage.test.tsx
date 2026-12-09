import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../src/app/App';
import { engineManager } from '../src/platform/engineManager';
import { installMockEngine } from './helpers/mockEngine';

describe('XakuGraph Landing Page & Route-Split Shell', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    sessionStorage.clear();
    localStorage.clear();
    document.documentElement.classList.add('dark');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('Offline in unit test'))
    );
  });

  afterEach(() => {
    engineManager.resetEngine();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    window.history.replaceState({}, '', '/');
  });

  it('renders product landing page at "/" without bootstrapping workspace engine', async () => {
    const mockGetHealth = vi.fn();
    installMockEngine({ getHealth: mockGetHealth }, 'browser');

    render(<App />);

    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: /Explore Data\. Understand Intelligence\./i })
        ).toBeInTheDocument();
      },
      { timeout: 5000 }
    );

    expect(screen.getByText(/Inside the XakuGraph Studio/i)).toBeInTheDocument();
    expect(screen.getByText(/Five Core Scientific & AI Modules/i)).toBeInTheDocument();
    expect(screen.getByText(/Web Edition vs\. Desktop Edition/i)).toBeInTheDocument();
    expect(screen.queryByText(/Measured Performance Architecture/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Your Data Never Leaves Your Device Unasked/i)).toBeInTheDocument();
    expect(screen.getByText(/Focused Engineering Stack/i)).toBeInTheDocument();
    expect(screen.getByText(/Open-Source Under Xaku Projects/i)).toBeInTheDocument();
    expect(mockGetHealth).not.toHaveBeenCalled();
  });

  it('switches Application Showcase tabs cleanly including interactive Embedding Space inspector', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Embedding Space/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Embedding Space/i }));
    await waitFor(() => {
      expect(screen.getByText('Point Inspector')).toBeInTheDocument();
      expect(screen.getByText('2D Manifold (128D Hash Space)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '3D View' }));
    expect(screen.getByText('3D Manifold (128D Hash Space)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Gradient Boosting/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Gradient Boosting' })).toBeInTheDocument();
      expect(screen.getAllByText('ML Theory').length).toBeGreaterThanOrEqual(2);
    });

    fireEvent.click(screen.getByRole('tab', { name: /Vector & Similarity/i }));
    await waitFor(() => {
      expect(screen.getByText('Cosine Similarity')).toBeInTheDocument();
      expect(screen.getByText('Orthogonal Axis Pair')).toBeInTheDocument();
    });
  });

  it('falls back cleanly when GitHub Releases API fails, and shows MB installer assets when available', async () => {
    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Open GitHub Releases/i })).toBeInTheDocument();
    });
    unmount();

    sessionStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          tag_name: 'v1.2.0',
          html_url: 'https://github.com/Xakuraii/xaku-graph/releases/tag/v1.2.0',
          body: 'Official Windows installer release.',
          assets: [
            {
              id: 1,
              name: 'XakuGraph_1.2.0_x64-setup.exe',
              browser_download_url:
                'https://github.com/Xakuraii/xaku-graph/releases/download/v1.2.0/XakuGraph_1.2.0_x64-setup.exe',
              size: 48_500_000,
            },
            {
              id: 2,
              name: 'XakuGraph_1.2.0_x64_en-US.msi',
              browser_download_url:
                'https://github.com/Xakuraii/xaku-graph/releases/download/v1.2.0/XakuGraph_1.2.0_x64_en-US.msi',
              size: 52_300_000,
            },
          ],
        }),
      })
    );

    window.history.replaceState({}, '', '/download');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Release: v1.2.0')).toBeInTheDocument();
      expect(screen.getByText(/48\.5 MB/i)).toBeInTheDocument();
      expect(screen.getByText(/52\.3 MB/i)).toBeInTheDocument();
    });
  });

  it('navigates from Landing Page to "/app" and respects deep links like "/app/vectors"', async () => {
    installMockEngine(
      {
        listDatasets: async () => ({ datasets: [], total: 0 }),
      },
      'browser'
    );

    render(<App />);

    const launchButtons = await screen.findAllByRole('button', { name: /Launch Web App/i });
    fireEvent.click(launchButtons[0]);

    await waitFor(
      () => {
        expect(window.location.pathname).toBe('/app');
        expect(screen.getByText('Studio Modules')).toBeInTheDocument();
      },
      { timeout: 5000 }
    );

    act(() => {
      window.history.replaceState({}, '', '/app/vectors');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    await waitFor(() => {
      expect(screen.getByText('Calculate Similarity & Distance')).toBeInTheDocument();
    });
  });

  it('toggles theme on the landing page via ThemeToggle', async () => {
    render(<App />);

    const toggleBtn = await screen.findByRole('button', { name: /Toggle color theme/i });
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(toggleBtn);
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(localStorage.getItem('theme')).toBe('light');
    });
  });

  it('bypasses landing page completely on Tauri Desktop even at "/"', async () => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: new URL('http://tauri.localhost/'),
    });
    installMockEngine({ listDatasets: async () => ({ datasets: [], total: 0 }) }, 'desktop');

    render(<App />);

    await waitFor(
      () => {
        expect(screen.getByText('Studio Modules')).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
    expect(
      screen.queryByRole('heading', { name: /Explore Data\. Understand Intelligence\./i })
    ).not.toBeInTheDocument();
  });
});
