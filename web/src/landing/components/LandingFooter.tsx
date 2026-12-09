import React from 'react';
import {
  GITHUB_BENCHMARKS_URL,
  GITHUB_CLOUDFLARE_GUIDE_URL,
  GITHUB_CONTRIBUTING_URL,
  GITHUB_DOCS_URL,
  GITHUB_ISSUES_URL,
  GITHUB_LICENSE_URL,
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
} from '../data/landingData';

interface LandingFooterProps {
  onLaunchApp: () => void;
}

export const LandingFooter: React.FC<LandingFooterProps> = ({ onLaunchApp }) => {
  return (
    <footer className="bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800/80 py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center space-x-2.5">
              <img
                src="/XakuGraph.svg"
                alt="XakuGraph logo"
                className="w-9 h-9 object-contain shrink-0"
              />
              <div>
                <span className="font-semibold text-slate-900 dark:text-white text-base">
                  Xaku<span className="text-brand-600 dark:text-brand-500">Graph</span>
                </span>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  A Xaku Projects Release
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm">
              Open-source, local-first Data & AI Visualization Studio for datasets, embeddings,
              high-dimensional vectors, RAG retrieval inspection, and ML evaluation.
            </p>
          </div>

          <div className="md:col-span-2 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">Product</h3>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={onLaunchApp}
                  className="hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
                >
                  Launch Web App
                </button>
              </li>
              <li>
                <a href="#features" className="hover:text-brand-600 dark:hover:text-brand-400">
                  Core Modules
                </a>
              </li>
              <li>
                <a href="#comparison" className="hover:text-brand-600 dark:hover:text-brand-400">
                  Web vs. Desktop
                </a>
              </li>
              <li>
                <a href="#download" className="hover:text-brand-600 dark:hover:text-brand-400">
                  Desktop Download
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
              Documentation
            </h3>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li>
                <a
                  href={GITHUB_DOCS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-600 dark:hover:text-brand-400"
                >
                  System Architecture
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_BENCHMARKS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-600 dark:hover:text-brand-400"
                >
                  Benchmarks Report
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_CLOUDFLARE_GUIDE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-600 dark:hover:text-brand-400"
                >
                  Cloudflare Pages Guide
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">Project</h3>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li>
                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-600 dark:hover:text-brand-400"
                >
                  GitHub Repository
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_RELEASES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-600 dark:hover:text-brand-400"
                >
                  GitHub Releases
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_CONTRIBUTING_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-600 dark:hover:text-brand-400"
                >
                  Contributing Guide
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_ISSUES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-600 dark:hover:text-brand-400"
                >
                  Issue Tracker
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_LICENSE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-600 dark:hover:text-brand-400"
                >
                  Apache-2.0 / MIT License
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <p>© {new Date().getFullYear()} Xaku Projects. Released under Apache-2.0 / MIT License.</p>
          <p className="font-mono text-[11px]">Local-First · Zero Cloud Storage · Rust + Python + WASM</p>
        </div>
      </div>
    </footer>
  );
};
