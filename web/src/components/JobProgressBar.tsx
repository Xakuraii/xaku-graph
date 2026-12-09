import React, { useEffect, useState } from 'react';
import { Loader2, XCircle } from 'lucide-react';
import { engineManager } from '../platform/engineManager';
import { JobInfo } from '../platform/types';

export const JobProgressBar: React.FC = () => {
  const [jobs, setJobs] = useState<JobInfo[]>([]);

  useEffect(() => {
    return engineManager.subscribeJobs(setJobs);
  }, []);

  if (jobs.length === 0) {
    return null;
  }

  const active = jobs[jobs.length - 1];

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-40 max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-lg px-4 py-3 flex items-center space-x-3"
    >
      <Loader2 className="w-4 h-4 text-brand-600 dark:text-brand-400 animate-spin shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
          {active.label}
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
          {active.stage}
          {active.percent !== null ? ` (${Math.round(active.percent)}%)` : ''}
          {jobs.length > 1 ? ` · +${jobs.length - 1} queued` : ''}
        </p>
      </div>
      {active.cancellable && (
        <button
          type="button"
          onClick={() => void engineManager.cancelJob(active.jobId)}
          title="Cancel running job"
          aria-label={`Cancel ${active.label}`}
          className="inline-flex items-center space-x-1 px-2 py-1 rounded-md text-[11px] font-medium bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition-colors shrink-0"
        >
          <XCircle className="w-3.5 h-3.5" />
          <span>Cancel</span>
        </button>
      )}
    </div>
  );
};
