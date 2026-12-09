import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  HardDrive,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { engineManager } from '../platform/engineManager';
import { apiClient } from '../services/apiClient';
import { AddonPackId, AddonPackInfo } from '../types/api';

interface DesktopAddonsPanelProps {
  packId?: AddonPackId;
  showWhenInstalled?: boolean;
  dismissible?: boolean;
  onInstalled?: (packId: AddonPackId) => void;
}

export const DesktopAddonsPanel: React.FC<DesktopAddonsPanelProps> = ({
  packId,
  showWhenInstalled = false,
  dismissible = true,
  onInstalled,
}) => {
  const mode = engineManager.getEngine().mode;
  const [packs, setPacks] = useState<AddonPackInfo[]>([]);
  const [installingId, setInstallingId] = useState<AddonPackId | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const loadPacks = useCallback(async () => {
    if (engineManager.getEngine().mode !== 'desktop') {
      setPacks([]);
      return;
    }
    try {
      const list = await apiClient.listAddons();
      setPacks(Array.isArray(list) ? list : []);
    } catch {
      setPacks([]);
    }
  }, []);

  useEffect(() => {
    void loadPacks();
  }, [loadPacks]);

  if (mode !== 'desktop' || dismissed) {
    return null;
  }

  const filtered = packId ? packs.filter((p) => p.id === packId) : packs;
  const visiblePacks = showWhenInstalled ? filtered : filtered.filter((p) => !p.installed);

  if (visiblePacks.length === 0) {
    if (!statusMessage && !error) {
      return null;
    }
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center space-x-2 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{statusMessage ?? error}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            setStatusMessage(null);
            setError(null);
          }}
          aria-label="Dismiss status message"
          className="p-1 rounded-lg text-emerald-700/70 dark:text-emerald-300/70 hover:text-emerald-900 dark:hover:text-white"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  const handleInstall = async (targetId: AddonPackId) => {
    setInstallingId(targetId);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await apiClient.installAddon(targetId);
      setStatusMessage(res.message);
      await loadPacks();
      onInstalled?.(targetId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Optional pack installation failed.');
    } finally {
      setInstallingId(null);
    }
  };

  return (
    <div className="space-y-3">
      {visiblePacks.map((pack) => {
        const isInstalling = installingId === pack.id;
        return (
          <div
            key={pack.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3 shadow-sm dark:shadow-none"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Sparkles className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {pack.title}
                  </h3>
                  {pack.installed ? (
                    <span className="inline-flex items-center space-x-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Installed ({pack.disk_size_label})</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center space-x-1 text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      <HardDrive className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                      <span>
                        {pack.download_size_label} · {pack.disk_size_label}
                      </span>
                    </span>
                  )}
                </div>

                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {pack.summary}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {pack.details}
                </p>

                {pack.unlocks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {pack.unlocks.map((item) => (
                      <span
                        key={item}
                        className="text-[11px] px-2 py-0.5 rounded-md bg-brand-500/10 text-brand-700 dark:text-brand-300 border border-brand-500/20"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center space-x-2 shrink-0 self-start">
                {!pack.installed && (
                  <button
                    type="button"
                    disabled={isInstalling || !pack.can_install}
                    onClick={() => void handleInstall(pack.id)}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors shadow-sm"
                    title={pack.install_blocked_reason ?? `Download and install ${pack.title}`}
                  >
                    {isInstalling ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isInstalling
                        ? 'Downloading & Installing...'
                        : `Download & Install (${pack.download_size_label.replace(' download', '')})`}
                    </span>
                  </button>
                )}

                {dismissible && !pack.installed && (
                  <button
                    type="button"
                    onClick={() => setDismissed(true)}
                    aria-label={`Dismiss ${pack.title}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Hide this optional download card"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {!pack.installed && pack.install_blocked_reason && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                {pack.install_blocked_reason}
              </p>
            )}
          </div>
        );
      })}

      {statusMessage && (
        <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
          {statusMessage}
        </p>
      )}
      {error && (
        <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>
      )}
    </div>
  );
};
