import '../platform/bootstrap';
import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Header } from '../components/Header';
import { JobProgressBar } from '../components/JobProgressBar';
import { AppLayout, NavModuleId } from '../layouts/AppLayout';
import { StudioOverview } from '../features/overview/StudioOverview';
import { engineManager } from '../platform/engineManager';
import { ExecutionMode, PlatformCapabilities } from '../platform/types';
import { apiClient } from '../services/apiClient';
import {
  ensureDesktopBackendRunning,
  isTauriDesktop,
} from '../services/desktopBridge';
import { HealthResponse } from '../types/api';

const DatasetExplorer = lazy(() =>
  import('../features/datasets/DatasetExplorer').then((m) => ({ default: m.DatasetExplorer }))
);
const VectorExplorer = lazy(() =>
  import('../features/vectors/VectorExplorer').then((m) => ({ default: m.VectorExplorer }))
);
const EmbeddingExplorer = lazy(() =>
  import('../features/embeddings/EmbeddingExplorer').then((m) => ({
    default: m.EmbeddingExplorer,
  }))
);
const RagExplorer = lazy(() =>
  import('../features/rag/RagExplorer').then((m) => ({ default: m.RagExplorer }))
);
const MlExplorer = lazy(() =>
  import('../features/machine-learning/MlExplorer').then((m) => ({ default: m.MlExplorer }))
);

const ModuleFallback: React.FC = () => (
  <div className="p-6 space-y-4 animate-pulse" aria-busy="true">
    <div className="h-7 w-56 rounded-lg bg-slate-200 dark:bg-slate-800" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="h-28 rounded-xl bg-slate-200/80 dark:bg-slate-800/70" />
      <div className="h-28 rounded-xl bg-slate-200/80 dark:bg-slate-800/70" />
      <div className="h-28 rounded-xl bg-slate-200/80 dark:bg-slate-800/70" />
    </div>
    <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-slate-800/50" />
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

export const App: React.FC = () => {
  const [activeModule, setActiveModule] = useState<NavModuleId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loadingHealth, setLoadingHealth] = useState<boolean>(true);
  const [engineMode, setEngineMode] = useState<ExecutionMode>(() => engineManager.getEngine().mode);
  const [capabilities, setCapabilities] = useState<PlatformCapabilities | null>(null);
  const [isDark, setIsDark] = useState<boolean>(getInitialTheme);

  useEffect(() => {
    return engineManager.subscribeEngine((engine) => {
      setEngineMode(engine.mode);
    });
  }, []);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  const checkHealth = useCallback(async () => {
    try {
      const resolvedEngine = await engineManager.resolveBestEngine();
      setEngineMode(resolvedEngine.mode);
      const [data, caps] = await Promise.all([
        resolvedEngine.getHealth(),
        resolvedEngine.getCapabilities().catch(() => null),
      ]);
      setHealth(data);
      if (caps) setCapabilities(caps);
    } catch {
      if (isTauriDesktop()) {
        try {
          await ensureDesktopBackendRunning();
          const data = await apiClient.getHealth();
          setHealth(data);
          return;
        } catch {
          // Backend auto-recovery failed; fall through to disconnected state
        }
      }
      setHealth(null);
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    const interval = setInterval(() => void checkHealth(), 15000);
    return () => clearInterval(interval);
  }, [checkHealth]);

  const handleRetryBackend = useCallback(() => {
    setLoadingHealth(true);
    void checkHealth();
  }, [checkHealth]);

  const handleThemeChange = useCallback((nextTheme: 'light' | 'dark') => {
    const nextIsDark = nextTheme === 'dark';
    setIsDark(nextIsDark);
    try {
      localStorage.setItem('theme', nextTheme);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const renderModuleContent = () => {
    switch (activeModule) {
      case 'overview':
        return (
          <StudioOverview
            health={health}
            capabilities={capabilities}
            onNavigate={(mod) => setActiveModule(mod)}
          />
        );
      case 'datasets':
        return <DatasetExplorer isDark={isDark} />;
      case 'vectors':
        return <VectorExplorer isDark={isDark} />;
      case 'embeddings':
        return <EmbeddingExplorer isDark={isDark} />;
      case 'rag':
        return <RagExplorer isDark={isDark} />;
      case 'ml':
        return <MlExplorer isDark={isDark} />;
      default:
        return (
          <StudioOverview
            health={health}
            onNavigate={(mod) => setActiveModule(mod)}
          />
        );
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        health={health}
        loading={loadingHealth}
        isDark={isDark}
        onThemeChange={handleThemeChange}
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
        onRetryBackend={isTauriDesktop() ? handleRetryBackend : undefined}
        engineMode={engineMode}
      />
      <AppLayout
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        mobileMenuOpen={mobileMenuOpen}
        onCloseMobileMenu={() => setMobileMenuOpen(false)}
      >
        <Suspense fallback={<ModuleFallback />}>{renderModuleContent()}</Suspense>
      </AppLayout>
      <JobProgressBar />
    </div>
  );
};

export default App;
