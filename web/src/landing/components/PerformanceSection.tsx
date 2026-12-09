import React, { useState } from 'react';
import { m } from 'motion/react';
import { ArrowUpRight, Cpu, Layers, Zap } from 'lucide-react';
import {
  GITHUB_BENCHMARKS_URL,
  NATIVE_KERNEL_BENCHMARKS,
  PIPELINE_BENCHMARKS,
} from '../data/landingData';

type PerfTab = 'kernels' | 'pipeline' | 'wasm';

export const PerformanceSection: React.FC = () => {
  const [tab, setTab] = useState<PerfTab>('kernels');

  return (
    <section
      id="performance"
      className="py-16 sm:py-20 border-b border-slate-200 dark:border-slate-800/80 bg-slate-100/40 dark:bg-slate-900/20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Measured Performance Architecture
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Verified measurements recorded on Windows 11 AMD64 (12 logical CPUs, Python 3.12.10,
              rustc 1.100.0). Kernel speedups isolate native mathematical routines and are kept
              separate from end-to-end application and browser WASM behavior.
            </p>
          </div>

          <a
            href={GITHUB_BENCHMARKS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center space-x-1.5 text-xs font-semibold text-brand-700 dark:text-brand-400 hover:underline shrink-0"
          >
            <span>Inspect raw benchmark report</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>

        {/* Category Switcher */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Benchmark scope">
          {[
            { id: 'kernels' as const, label: 'Native Rust Kernels', icon: Cpu },
            { id: 'pipeline' as const, label: 'End-to-End Pipeline & Worker', icon: Zap },
            { id: 'wasm' as const, label: 'Browser WASM & Bundle Split', icon: Layers },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-brand-600 text-white border-brand-600'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'kernels' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-6 space-y-5 shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Python Baseline Median (ms) vs. Rust{' '}
                <code className="font-mono text-brand-700 dark:text-brand-400">
                  xakugraph-core --release --features parallel
                </code>
              </p>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Lower ms = faster kernel execution
              </span>
            </div>

            <div className="space-y-4">
              {NATIVE_KERNEL_BENCHMARKS.map((row) => {
                const rustWidthPct = Math.max(
                  2,
                  Math.min(100, (row.rustReleaseMs / row.pythonMedianMs) * 100)
                );
                return (
                  <div key={row.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-900 dark:text-white">
                        {row.workload}
                      </span>
                      <div className="flex items-center space-x-3 font-mono text-[11px]">
                        <span className="text-slate-500 dark:text-slate-400">
                          Python: {row.pythonMedianMs.toFixed(3)} ms
                        </span>
                        <span className="text-brand-700 dark:text-brand-400 font-semibold">
                          Rust: {row.rustReleaseMs.toFixed(3)} ms ({row.ratioLabel})
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full w-full bg-slate-400/70 dark:bg-slate-600 rounded-full" />
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <m.div
                          initial={{ width: 0 }}
                          whileInView={{ width: `${rustWidthPct}%` }}
                          viewport={{ once: true, amount: 0.2 }}
                          transition={{ duration: 0.5, ease: 'easeOut' }}
                          className="h-full bg-brand-600 rounded-full"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'pipeline' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {PIPELINE_BENCHMARKS.map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-3 shadow-sm dark:shadow-none"
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {item.label}
                </h3>
                <div className="space-y-1.5 text-xs font-mono">
                  <p className="text-slate-500 dark:text-slate-400">
                    Before: <span>{item.baseline}</span>
                  </p>
                  <p className="text-brand-700 dark:text-brand-400 font-semibold">
                    After: <span>{item.optimized}</span>
                  </p>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.note}
                </p>
              </div>
            ))}
          </div>
        )}

        {tab === 'wasm' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-6 grid grid-cols-1 md:grid-cols-3 gap-6 shadow-sm dark:shadow-none">
            <div className="space-y-1.5">
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                xakugraph-wasm binary
              </p>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                241.79 KB
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Single-threaded portable Rust math running inside an ES Web Worker so the main UI
                thread stays responsive.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Landing Route Isolation
              </p>
              <p className="text-2xl font-bold font-mono text-brand-700 dark:text-brand-400">
                0 KB Plotly / WASM
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Landing route never downloads Plotly.js (~4.8 MB raw), xakugraph-wasm, or Worker
                storage adapters until you launch `/app`.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Numerical Verification Scope
              </p>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                Parity Tested
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Browser WASM throughput depends on client hardware and is functionally verified in
                Vitest alongside native Rust/Python numerical parity checks.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
