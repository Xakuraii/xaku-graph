import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import type { NavModuleId } from '../layouts/AppLayout';
import { isTauriDesktop } from '../services/desktopBridge';
import {
  AppRoute,
  getRouteTitle,
  moduleToPath,
  navigateTo,
  parsePathname,
} from './router';

const DESKTOP_ONLY_BUNDLE =
  typeof __XAKU_DESKTOP_ONLY__ !== 'undefined' && __XAKU_DESKTOP_ONLY__;

const LandingPage = DESKTOP_ONLY_BUNDLE
  ? null
  : lazy(() => import('../landing/LandingPage'));
const WorkspaceApp = lazy(() => import('./WorkspaceApp'));

const ShellFallback: React.FC = () => (
  <div
    className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300"
    aria-busy="true"
  >
    <div className="flex items-center space-x-3 text-sm font-medium">
      <span className="w-2.5 h-2.5 rounded-full bg-brand-600 animate-pulse" />
      <span>Loading XakuGraph...</span>
    </div>
  </div>
);

function getInitialTheme(): boolean {
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light') return false;
    if (saved === 'dark') return true;
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return document.documentElement.classList.contains('dark');
}

function resolveCurrentRoute(): AppRoute {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  return parsePathname(pathname, isTauriDesktop());
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(resolveCurrentRoute);
  const [isDark, setIsDark] = useState<boolean>(getInitialTheme);

  useEffect(() => {
    const syncRoute = () => setRoute(resolveCurrentRoute());
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  useEffect(() => {
    document.title = getRouteTitle(route);
  }, [route]);

  const handleThemeChange = useCallback((nextTheme: 'light' | 'dark') => {
    const nextIsDark = nextTheme === 'dark';
    setIsDark(nextIsDark);
    try {
      localStorage.setItem('theme', nextTheme);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSelectModule = useCallback((mod: NavModuleId) => {
    if (isTauriDesktop()) {
      setRoute({ kind: 'workspace', module: mod });
      return;
    }
    navigateTo(moduleToPath(mod));
  }, []);

  const handleLaunchApp = useCallback((mod?: NavModuleId) => {
    const targetPath = moduleToPath(mod ?? 'overview');
    navigateTo(targetPath);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0 });
    }
  }, []);

  const handleNavigateHome = useCallback(() => {
    if (isTauriDesktop()) return;
    navigateTo('/');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0 });
    }
  }, []);

  const desktop = DESKTOP_ONLY_BUNDLE || isTauriDesktop();

  return (
    <Suspense fallback={<ShellFallback />}>
      {desktop || route.kind === 'workspace' || !LandingPage ? (
        <WorkspaceApp
          activeModule={route.kind === 'workspace' ? route.module : 'overview'}
          onSelectModule={handleSelectModule}
          isDark={isDark}
          onThemeChange={handleThemeChange}
          onNavigateHome={desktop ? undefined : handleNavigateHome}
        />
      ) : (
        <LandingPage
          isDark={isDark}
          onThemeChange={handleThemeChange}
          onLaunchApp={handleLaunchApp}
          initialScrollTarget={route.scrollTarget}
        />
      )}
    </Suspense>
  );
};

export default App;
