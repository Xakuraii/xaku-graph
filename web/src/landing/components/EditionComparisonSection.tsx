import React from 'react';
import { CheckCircle2, Globe, Monitor } from 'lucide-react';
import { EDITION_COMPARISON_ROWS } from '../data/landingData';

const WEB_STATUS_LABEL: Record<string, string> = {
  full: 'Full Parity',
  limited: 'Bounded Client',
  imported: 'Artifact / CORS',
  unavailable: 'Desktop Exclusive',
};

const WEB_STATUS_STYLE: Record<string, string> = {
  full: 'bg-brand-500/15 text-brand-700 dark:text-brand-300 border-brand-500/30',
  limited: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
  imported: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25',
  unavailable: 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700',
};

export const EditionComparisonSection: React.FC = () => {
  return (
    <section
      id="comparison"
      className="py-16 sm:py-20 border-b border-slate-200 dark:border-slate-800/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="max-w-3xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Web Edition vs. Desktop Edition
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Both editions share one React and TypeScript interface. Choose the zero-install Web
            Edition for instant WASM exploration, or upgrade to Desktop for native multi-threading
            and Python AI/ML capabilities.
          </p>
        </div>

        {/* Two Edition Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Globe className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Web Edition
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Static SPA · Cloudflare Pages
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                Browser WASM
              </span>
            </div>

            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
              {[
                'Runs directly in your browser with zero installation or account',
                'Portable Rust WebAssembly (xakugraph-wasm) inside Web Workers',
                'Client-side IndexedDB and OPFS storage (no automatic server uploads)',
                'Explicit browser limits: <= 50 MB files & bounded ML (<= 2,000 rows)',
              ].map((line) => (
                <li key={line} className="flex items-start space-x-2">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-brand-500/40 bg-brand-500/[0.03] dark:bg-brand-500/[0.06] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-lg bg-brand-600 text-white flex items-center justify-center">
                  <Monitor className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Desktop Edition
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tauri 2 · Native Rust + Python 3.12
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-brand-500/15 text-brand-700 dark:text-brand-300 border border-brand-500/30">
                Full Capability
              </span>
            </div>

            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
              {[
                'Native xakugraph-core Rust engine + Rayon parallel CPU acceleration',
                'Persistent Python 3.12 NDJSON stdio worker with zero HTTP server',
                'Full Polars Parquet queries, Scikit-Learn ML & local SQLite catalogs',
                'One-click optional packs for UMAP, PyTorch SentenceTransformers & ChromaDB/Qdrant',
              ].map((line) => (
                <li key={line} className="flex items-start space-x-2">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Detailed Comparison Table */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden shadow-sm dark:shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-slate-600 dark:text-slate-300">
                  <th className="py-3.5 px-4 font-semibold">Capability</th>
                  <th className="py-3.5 px-4 font-semibold">Web Status</th>
                  <th className="py-3.5 px-4 font-semibold">Web Edition</th>
                  <th className="py-3.5 px-4 font-semibold">Desktop Edition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {EDITION_COMPARISON_ROWS.map((row) => (
                  <tr
                    key={row.capability}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {row.capability}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block text-[11px] font-mono px-2 py-0.5 rounded border ${WEB_STATUS_STYLE[row.webStatus]}`}
                      >
                        {WEB_STATUS_LABEL[row.webStatus]}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 min-w-[220px]">
                      {row.webEdition}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 dark:text-slate-200 min-w-[240px]">
                      {row.desktopEdition}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
