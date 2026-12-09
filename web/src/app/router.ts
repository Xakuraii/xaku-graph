import type { NavModuleId } from '../layouts/AppLayout';

export type AppRoute =
  | { kind: 'landing'; scrollTarget: 'download' | null }
  | { kind: 'workspace'; module: NavModuleId };

const VALID_MODULES: ReadonlySet<string> = new Set([
  'datasets',
  'embeddings',
  'vectors',
  'rag',
  'ml',
]);

function normalizePath(pathname: string): string {
  const clean = pathname.trim().replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
}

export function parseWorkspaceModule(pathname: string): NavModuleId {
  const normalized = normalizePath(pathname);
  if (normalized === '/app' || normalized === '/') {
    return 'overview';
  }
  if (normalized.startsWith('/app/')) {
    const seg = normalized.slice('/app/'.length).split('/')[0];
    if (VALID_MODULES.has(seg)) {
      return seg as NavModuleId;
    }
  }
  return 'overview';
}

export function parsePathname(pathname: string, isDesktop: boolean): AppRoute {
  if (isDesktop) {
    return {
      kind: 'workspace',
      module: parseWorkspaceModule(pathname),
    };
  }

  const normalized = normalizePath(pathname);
  if (normalized === '/download') {
    return { kind: 'landing', scrollTarget: 'download' };
  }
  if (normalized === '/app' || normalized.startsWith('/app/')) {
    return {
      kind: 'workspace',
      module: parseWorkspaceModule(normalized),
    };
  }
  return { kind: 'landing', scrollTarget: null };
}

export function moduleToPath(module: NavModuleId): string {
  return module === 'overview' ? '/app' : `/app/${module}`;
}

const MODULE_TITLES: Record<NavModuleId, string> = {
  overview: 'XakuGraph — Studio Dashboard',
  datasets: 'XakuGraph — Dataset Visualization',
  embeddings: 'XakuGraph — Embedding Visualization',
  vectors: 'XakuGraph — Vector & Similarity Explorer',
  rag: 'XakuGraph — RAG Visualization',
  ml: 'XakuGraph — ML Visualization',
};

export function getRouteTitle(route: AppRoute): string {
  if (route.kind === 'landing') {
    return route.scrollTarget === 'download'
      ? 'Download XakuGraph Desktop — Local-First Data & AI Studio'
      : 'XakuGraph — Explore Data. Understand Intelligence.';
  }
  return MODULE_TITLES[route.module];
}

export function navigateTo(path: string, replace = false): void {
  if (typeof window === 'undefined') return;
  if (replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}
