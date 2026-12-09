import React from 'react';
import { Binary, Check, Cpu, Database, GitGraph, Layers } from 'lucide-react';
import { CORE_MODULES } from '../data/landingData';
import type { NavModuleId } from '../../layouts/AppLayout';

const MODULE_ICONS: Record<Exclude<NavModuleId, 'overview'>, React.ComponentType<{ className?: string }>> = {
  datasets: Database,
  embeddings: Layers,
  rag: GitGraph,
  ml: Cpu,
  vectors: Binary,
};

export const CoreFeaturesSection: React.FC = () => {
  return (
    <section
      id="features"
      className="py-16 sm:py-20 border-b border-slate-200 dark:border-slate-800/80 bg-slate-100/40 dark:bg-slate-900/20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="max-w-3xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Five Core Scientific & AI Modules
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Every workspace operates against the shared ProcessingEngine contract with explicit
            distinctions between built-in browser compute and unrestricted native Desktop execution.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-5">
          {CORE_MODULES.map((mod, idx) => {
            const Icon = MODULE_ICONS[mod.id];
            const spanClass =
              idx < 2 ? 'lg:col-span-3' : idx === 4 ? 'md:col-span-2 lg:col-span-2' : 'lg:col-span-2';
            return (
              <article
                key={mod.id}
                className={`${spanClass} h-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-6 flex flex-col justify-between space-y-5 shadow-sm dark:shadow-none`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-10 h-10 rounded-xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-600 dark:text-brand-400 shrink-0">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {mod.availability}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {mod.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{mod.subtitle}</p>
                  </div>

                  <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                    {mod.capabilities.map((cap) => (
                      <li key={cap} className="flex items-start space-x-2">
                        <Check
                          className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <p>
                    <strong className="text-slate-700 dark:text-slate-200 font-medium">Web:</strong>{' '}
                    {mod.webNotes}
                  </p>
                  <p>
                    <strong className="text-slate-700 dark:text-slate-200 font-medium">
                      Desktop:
                    </strong>{' '}
                    {mod.desktopNotes}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
