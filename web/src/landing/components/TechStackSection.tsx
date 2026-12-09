import React from 'react';
import { TECH_STACK_ITEMS } from '../data/landingData';

const SCOPE_STYLE: Record<string, string> = {
  'Shared / Web + Desktop':
    'bg-brand-500/10 text-brand-700 dark:text-brand-300 border-brand-500/25',
  'Desktop Host & Worker':
    'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25',
  'Optional Desktop AI Pack':
    'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
};

export const TechStackSection: React.FC = () => {
  return (
    <section className="py-16 sm:py-20 border-b border-slate-200 dark:border-slate-800/80 bg-slate-100/40 dark:bg-slate-900/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="max-w-3xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Focused Engineering Stack
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Every technology in XakuGraph is assigned to the layer where it delivers verifiable
            correctness, speed, or compatibility.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {TECH_STACK_ITEMS.map((tech) => (
            <div
              key={tech.name}
              className="h-full flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-3 shadow-sm dark:shadow-none"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {tech.name}
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {tech.layer}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border shrink-0 ${SCOPE_STYLE[tech.scope]}`}
                >
                  {tech.scope}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {tech.purpose}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
