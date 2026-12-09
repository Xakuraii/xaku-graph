import { useEffect, useState } from 'react';
import {
  GITHUB_API_LATEST_RELEASE,
  GITHUB_RELEASES_URL,
} from '../data/landingData';

export interface ReleaseAssetInfo {
  id: number;
  name: string;
  kind: 'setup_exe' | 'msi' | 'portable' | 'other';
  label: string;
  downloadUrl: string;
  sizeBytes: number;
  sizeLabel: string;
}

export interface ReleaseState {
  version: string;
  releaseUrl: string;
  publishedAt: string | null;
  notes: string;
  assets: ReleaseAssetInfo[];
  loading: boolean;
  fetchedFromApi: boolean;
}

const CACHE_KEY = 'xakugraph_latest_release_v1';
const CACHE_TTL_MS = 15 * 60 * 1000;

interface CachedReleasePayload {
  timestamp: number;
  data: Omit<ReleaseState, 'loading'>;
}

export function formatDecimalMegabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unknown size';
  const mb = bytes / 1_000_000;
  if (mb >= 1000) {
    return `${(mb / 1000).toFixed(2)} GB`;
  }
  return `${mb.toFixed(1)} MB`;
}

function classifyWindowsAsset(name: string): {
  kind: ReleaseAssetInfo['kind'];
  label: string;
} {
  const lower = name.toLowerCase();
  if (lower.endsWith('.msi')) {
    return { kind: 'msi', label: 'Windows x64 MSI Installer (.msi)' };
  }
  if (lower.includes('portable') || (lower.endsWith('.zip') && lower.includes('win'))) {
    return { kind: 'portable', label: 'Windows x64 Portable Archive' };
  }
  if (lower.endsWith('.exe')) {
    return { kind: 'setup_exe', label: 'Windows x64 Setup (.exe)' };
  }
  return { kind: 'other', label: name };
}

const FALLBACK_STATE: Omit<ReleaseState, 'loading'> = {
  version: 'v1.0.0',
  releaseUrl: GITHUB_RELEASES_URL,
  publishedAt: null,
  notes:
    'Native Tauri 2 Windows x64 release with embedded Rust parallel vector core, persistent Python 3.12 NDJSON worker, and optional on-demand AI/Vector DB packs.',
  assets: [],
  fetchedFromApi: false,
};

function readCachedRelease(): Omit<ReleaseState, 'loading'> | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedReleasePayload;
    if (
      parsed &&
      typeof parsed.timestamp === 'number' &&
      Date.now() - parsed.timestamp < CACHE_TTL_MS &&
      parsed.data
    ) {
      return parsed.data;
    }
  } catch {
    // Ignore storage read failures
  }
  return null;
}

function writeCachedRelease(data: Omit<ReleaseState, 'loading'>): void {
  try {
    const payload: CachedReleasePayload = { timestamp: Date.now(), data };
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage write failures
  }
}

export function useGitHubRelease(): ReleaseState {
  const [state, setState] = useState<ReleaseState>(() => {
    const cached = readCachedRelease();
    if (cached) {
      return { ...cached, loading: false };
    }
    return { ...FALLBACK_STATE, loading: true };
  });

  useEffect(() => {
    const cached = readCachedRelease();
    if (cached) {
      setState({ ...cached, loading: false });
      return;
    }

    const controller = new AbortController();
    let active = true;

    async function fetchRelease() {
      try {
        const res = await fetch(GITHUB_API_LATEST_RELEASE, {
          headers: { Accept: 'application/vnd.github+json' },
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`GitHub Releases status ${res.status}`);
        }
        const json = (await res.json()) as {
          tag_name?: string;
          html_url?: string;
          published_at?: string;
          body?: string;
          assets?: Array<{
            id: number;
            name: string;
            browser_download_url: string;
            size: number;
          }>;
        };

        const parsedAssets: ReleaseAssetInfo[] = (json.assets ?? [])
          .filter((asset) => {
            const lower = asset.name.toLowerCase();
            return (
              lower.endsWith('.exe') ||
              lower.endsWith('.msi') ||
              (lower.endsWith('.zip') && lower.includes('win'))
            );
          })
          .map((asset) => {
            const classified = classifyWindowsAsset(asset.name);
            return {
              id: asset.id,
              name: asset.name,
              kind: classified.kind,
              label: classified.label,
              downloadUrl: asset.browser_download_url,
              sizeBytes: asset.size,
              sizeLabel: formatDecimalMegabytes(asset.size),
            };
          });

        const nextData: Omit<ReleaseState, 'loading'> = {
          version: json.tag_name || FALLBACK_STATE.version,
          releaseUrl: json.html_url || GITHUB_RELEASES_URL,
          publishedAt: json.published_at ?? null,
          notes: json.body?.trim() ? json.body.trim().slice(0, 600) : FALLBACK_STATE.notes,
          assets: parsedAssets,
          fetchedFromApi: true,
        };

        writeCachedRelease(nextData);
        if (active) {
          setState({ ...nextData, loading: false });
        }
      } catch {
        if (!active || controller.signal.aborted) return;
        setState({ ...FALLBACK_STATE, loading: false });
      }
    }

    void fetchRelease();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  return state;
}
