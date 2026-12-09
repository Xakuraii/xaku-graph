import React from 'react';
import { ArrowUpRight, BookOpen, GitPullRequest, Github, MessageSquareWarning, Scale } from 'lucide-react';
import {
  GITHUB_CONTRIBUTING_URL,
  GITHUB_DOCS_URL,
  GITHUB_ISSUES_URL,
  GITHUB_LICENSE_URL,
  GITHUB_REPO_URL,
} from '../data/landingData';

export const OpenSourceSection: React.FC = () => {
  const links = [
    {
      icon: Github,
      title: 'Source Repository',
      description: 'Inspect the Rust crates, WASM worker, Tauri shell, and React frontend on GitHub.',
      href: GITHUB_REPO_URL,
      cta: 'github.com/Xakuraii/xaku-graph',
    },
    {
      icon: GitPullRequest,
      title: 'Contributing Guidelines',
      description: 'Review monorepo verification checks, benchmark scripts, and coding conventions.',
      href: GITHUB_CONTRIBUTING_URL,
      cta: 'Read CONTRIBUTING.md',
    },
    {
      icon: MessageSquareWarning,
      title: 'Bug Reports & Feature Ideas',
      description: 'Report numerical edge cases, packaging bugs, or module workflow proposals.',
      href: GITHUB_ISSUES_URL,
      cta: 'Open GitHub Issues',
    },
    {
      icon: BookOpen,
      title: 'Architecture & Benchmarks',
      description: 'Read ADRs, dual-platform design records, and Cloudflare Pages deployment docs.',
      href: GITHUB_DOCS_URL,
      cta: 'Browse docs/',
    },
  ];

  return (
    <section className="py-16 sm:py-20 border-b border-slate-200 dark:border-slate-800/80 bg-slate-100/40 dark:bg-slate-900/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Open-Source Under Xaku Projects
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Auditable computation, transparent benchmark fixtures, and community-driven engineering
              dual-licensed under Apache-2.0 or MIT.
            </p>
          </div>

          <a
            href={GITHUB_LICENSE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-700 dark:text-slate-300 hover:border-brand-600 transition-colors shrink-0"
          >
            <Scale className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />
            <span>Apache-2.0 / MIT License</span>
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {links.map((item) => {
            const Icon = item.icon;
            return (
              <a
                key={item.title}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 flex flex-col justify-between space-y-4 hover:border-brand-600/60 transition-colors shadow-sm dark:shadow-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                <div className="space-y-2.5">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <span className="inline-flex items-center space-x-1 text-xs font-semibold text-brand-700 dark:text-brand-400">
                  <span>{item.cta}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
};
