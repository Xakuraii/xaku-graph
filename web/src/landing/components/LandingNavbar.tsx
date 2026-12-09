import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Download, Github, Menu, Play, X } from 'lucide-react';
import { ThemeToggle } from '../../components/ThemeToggle';
import { GITHUB_DOCS_URL, GITHUB_REPO_URL } from '../data/landingData';

interface LandingNavbarProps {
  isDark: boolean;
  onThemeChange: (next: 'light' | 'dark') => void;
  onLaunchApp: () => void;
}

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#comparison', label: 'Web vs. Desktop' },
  { href: '#performance', label: 'Performance' },
  { href: GITHUB_DOCS_URL, label: 'Documentation', external: true },
  { href: GITHUB_REPO_URL, label: 'GitHub', external: true },
];

export const LandingNavbar: React.FC<LandingNavbarProps> = ({
  isDark,
  onThemeChange,
  onLaunchApp,
}) => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-colors ${
        scrolled
          ? 'border-slate-200/90 dark:border-slate-800/90 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md shadow-sm'
          : 'border-slate-200/60 dark:border-slate-800/60 bg-slate-50/80 dark:bg-slate-950/80 backdrop-blur-sm'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand Identity */}
        <a
          href="#top"
          className="flex items-center space-x-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        >
          <img
            src="/XakuGraph.svg"
            alt="XakuGraph logo"
            className="w-10 h-10 object-contain shrink-0"
          />
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-semibold tracking-tight text-slate-900 dark:text-white text-base">
                Xaku<span className="text-brand-600 dark:text-brand-500">Graph</span>
              </span>
              <span className="hidden sm:inline-block text-[11px] font-mono px-1.5 py-0.5 rounded bg-brand-500/10 text-brand-700 dark:text-brand-400 border border-brand-500/20">
                Xaku Projects
              </span>
            </div>
          </div>
        </a>

        {/* Desktop Nav Links */}
        <nav aria-label="Primary Navigation" className="hidden lg:flex items-center space-x-6">
          {NAV_LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="inline-flex items-center space-x-1 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors rounded px-1 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              {link.label === 'GitHub' && <Github className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{link.label}</span>
              {link.external && link.label !== 'GitHub' && (
                <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
              )}
            </a>
          ))}
        </nav>

        {/* Actions */}
        <div className="flex items-center space-x-2 sm:space-x-2.5">
          <ThemeToggle isDark={isDark} onToggle={onThemeChange} />

          <a
            href="#download"
            className="hidden sm:inline-flex items-center space-x-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            <Download className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />
            <span>Download</span>
          </a>

          <button
            type="button"
            onClick={onLaunchApp}
            className="inline-flex items-center space-x-1.5 whitespace-nowrap px-3 sm:px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
          >
            <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Launch Web App</span>
            <span className="sm:hidden">Launch App</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile Navigation"
          className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-4 space-y-2"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              onClick={() => setMobileOpen(false)}
              className="flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              <span>{link.label}</span>
              {link.external && <ArrowUpRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />}
            </a>
          ))}
          <div className="pt-2 flex flex-col gap-2 border-t border-slate-200 dark:border-slate-800">
            <a
              href="#download"
              onClick={() => setMobileOpen(false)}
              className="flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <Download className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />
              <span>Download Desktop</span>
            </a>
          </div>
        </nav>
      )}
    </header>
  );
};
