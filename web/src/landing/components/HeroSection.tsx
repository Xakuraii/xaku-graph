import React from 'react';
import { m } from 'motion/react';
import { Download, Github, Play, ShieldCheck } from 'lucide-react';
import { GITHUB_REPO_URL } from '../data/landingData';
import { HeroManifoldCanvas } from './HeroManifoldCanvas';

interface HeroSectionProps {
  isDark: boolean;
  onLaunchApp: () => void;
}

const HIGHLIGHTS = [
  'Open-source',
  'Local-first',
  'Rust-powered',
  'Privacy-focused',
  'No account required',
];

export const HeroSection: React.FC<HeroSectionProps> = ({ isDark, onLaunchApp }) => {
  return (
    <section
      id="top"
      className="relative overflow-hidden border-b border-slate-200 dark:border-slate-800/80 bg-sci-grid"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Narrative & Primary Actions */}
          <m.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="lg:col-span-6 space-y-6"
          >
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-brand-500/10 border border-brand-500/25 text-brand-700 dark:text-brand-400 text-xs font-medium">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Xaku Projects · Local-First Data & AI Studio</span>
            </div>

            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12] max-w-xl">
              Explore Data. Understand Intelligence.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              An open-source, local-first visualization studio for exploring datasets,
              embeddings, vector spaces, retrieval systems, and machine learning — powered by
              Rust, Python, and WebAssembly.
            </p>

            {/* Primary + Secondary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onLaunchApp}
                className="inline-flex items-center space-x-2 px-5 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Launch Web App</span>
              </button>

              <a
                href="#download"
                className="inline-flex items-center space-x-2 px-5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                <Download className="w-4 h-4 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                <span>Download Desktop</span>
              </a>

              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center space-x-2 px-4 py-3 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                <Github className="w-4 h-4" aria-hidden="true" />
                <span>View on GitHub</span>
              </a>
            </div>

            {/* Product Highlights */}
            <ul className="flex flex-wrap gap-2 pt-2" aria-label="Key characteristics">
              {HIGHLIGHTS.map((item) => (
                <li
                  key={item}
                  className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-md bg-white/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-600 dark:bg-brand-400" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </m.div>

          {/* Interactive Scientific Manifold */}
          <m.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08, ease: 'easeOut' }}
            className="lg:col-span-6"
          >
            <HeroManifoldCanvas isDark={isDark} />
          </m.div>
        </div>
      </div>
    </section>
  );
};
