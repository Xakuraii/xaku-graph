import React from 'react';
import { Download, Monitor } from 'lucide-react';
import { engineManager } from '../platform/engineManager';

export const DESKTOP_DOWNLOAD_URL = 'https://github.com/Xakuraii/xaku-graph/releases';

interface DesktopDownloadBannerProps {
  title: string;
  description: string;
}

export const DesktopDownloadBanner: React.FC<DesktopDownloadBannerProps> = ({
  title,
  description,
}) => {
  const mode = engineManager.getEngine().mode;
  if (mode !== 'browser') {
    return null;
  }

  return (
    <div className="rounded-xl border border-brand-500/25 bg-brand-500/5 dark:bg-brand-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start sm:items-center space-x-3">
        <div className="w-8 h-8 rounded-lg bg-brand-500/15 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
          <Monitor className="w-4 h-4" />
        </div>
        <div className="text-xs leading-relaxed">
          <p className="font-semibold text-slate-900 dark:text-white">{title}</p>
          <p className="text-slate-600 dark:text-slate-300">{description}</p>
        </div>
      </div>

      <a
        href={DESKTOP_DOWNLOAD_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold transition-colors shadow-sm shrink-0 self-start sm:self-center"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Download Desktop</span>
      </a>
    </div>
  );
};
