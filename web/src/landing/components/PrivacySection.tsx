import React from 'react';
import { Database, EyeOff, HardDrive, Info, Lock, ServerOff } from 'lucide-react';

const PRIVACY_PILLARS = [
  {
    icon: HardDrive,
    title: 'Local Processing by Default',
    description:
      'Datasets, vector arrays, and evaluation metrics stay on your machine — processed via native Rust + Python on Desktop or browser WebAssembly on Web.',
  },
  {
    icon: ServerOff,
    title: 'Zero Mandatory Cloud Backend',
    description:
      'No hosted API, no cloud PostgreSQL/Redis cluster, and no automatic dataset uploads. You control every file and local workspace.',
  },
  {
    icon: EyeOff,
    title: 'Zero Telemetry or Registration',
    description:
      'Open XakuGraph Web or install XakuGraph Desktop with no accounts, tracking pixels, or hidden analytics pipelines.',
  },
  {
    icon: Database,
    title: 'Transparent Local Persistence',
    description:
      'Desktop stores catalogs in local SQLite and Parquet files; Web stores working datasets inside browser IndexedDB and OPFS.',
  },
];

export const PrivacySection: React.FC = () => {
  return (
    <section className="py-16 sm:py-20 border-b border-slate-200 dark:border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="max-w-3xl space-y-2">
          <div className="inline-flex items-center space-x-2 text-xs font-semibold text-brand-700 dark:text-brand-400">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Local-First Architecture</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Your Data Never Leaves Your Device Unasked
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Built for proprietary datasets, internal embeddings, and confidential RAG corpora where
            uploading raw rows to third-party servers is unacceptable.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {PRIVACY_PILLARS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5 space-y-2.5"
              >
                <div className="w-9 h-9 rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-400 flex items-center justify-center">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>

        {/* Honest Storage & Network Caveats */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-5 flex items-start space-x-3">
          <Info
            className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              Honest Scope: Storage Eviction & Optional Network Features
            </p>
            <p>
              In the Web Edition, IndexedDB and OPFS are managed by your browser and can be cleared
              or evicted under disk pressure; always keep authoritative source files externally.
              Network access only occurs when you explicitly fetch GitHub release info on this page,
              install optional Desktop Python packs, download neural HuggingFace weights on Desktop,
              or query an external vector database endpoint you configure yourself.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
