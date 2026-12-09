import React from 'react';
import {
  ArrowUpRight,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  HardDrive,
  Monitor,
  Sparkles,
} from 'lucide-react';
import {
  GITHUB_CHANGELOG_URL,
  GITHUB_DESKTOP_GUIDE_URL,
  GITHUB_RELEASES_URL,
} from '../data/landingData';
import { useGitHubRelease } from '../hooks/useGitHubRelease';

export const DownloadSection: React.FC = () => {
  const release = useGitHubRelease();
  const setupExe = release.assets.find((a) => a.kind === 'setup_exe');
  const msiAsset = release.assets.find((a) => a.kind === 'msi');
  const portableAsset = release.assets.find((a) => a.kind === 'portable');
  const extraAssets = release.assets.filter(
    (a) => a !== setupExe && a !== msiAsset && a !== portableAsset
  );

  return (
    <section
      id="download"
      className="py-16 sm:py-20 border-b border-slate-200 dark:border-slate-800/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <div className="inline-flex items-center space-x-2 px-2.5 py-0.5 rounded-full bg-brand-500/10 border border-brand-500/25 text-brand-700 dark:text-brand-400 text-xs font-mono">
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              <span>XakuGraph Desktop · Windows x64</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Download XakuGraph Desktop
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Full native Tauri 2 edition with multi-threaded Rust kernels, persistent Python 3.12
              processing, large Parquet scans, and optional one-click AI & Vector DB packs.
            </p>
          </div>

          <div className="flex items-center space-x-3 text-xs">
            <span className="font-mono px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              Release: {release.version}
            </span>
            <a
              href={GITHUB_CHANGELOG_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center space-x-1 text-brand-700 dark:text-brand-400 font-medium hover:underline"
            >
              <span>Release Notes</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Distribution Card */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-6 space-y-5 shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Windows x64 Installers (GitHub Releases)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Distributed directly via GitHub Releases — installers are not hosted inside
                  Cloudflare Pages.
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                x86_64 · NSIS / MSI
              </span>
            </div>

            {release.assets.length > 0 ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {setupExe && (
                    <a
                      href={setupExe.downloadUrl}
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white transition-colors shadow-sm"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-semibold truncate">{setupExe.label}</p>
                        <p className="text-[11px] font-mono text-emerald-100">
                          {setupExe.name} · {setupExe.sizeLabel}
                        </p>
                      </div>
                      <Download className="w-4 h-4 shrink-0 ml-2" aria-hidden="true" />
                    </a>
                  )}

                  {msiAsset && (
                    <a
                      href={msiAsset.downloadUrl}
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white transition-colors"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-semibold truncate">{msiAsset.label}</p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {msiAsset.name} · {msiAsset.sizeLabel}
                        </p>
                      </div>
                      <Download
                        className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0 ml-2"
                        aria-hidden="true"
                      />
                    </a>
                  )}

                  {portableAsset && (
                    <a
                      href={portableAsset.downloadUrl}
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white transition-colors"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-semibold truncate">{portableAsset.label}</p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {portableAsset.name} · {portableAsset.sizeLabel}
                        </p>
                      </div>
                      <Download
                        className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0 ml-2"
                        aria-hidden="true"
                      />
                    </a>
                  )}

                  {extraAssets.map((asset) => (
                    <a
                      key={asset.id}
                      href={asset.downloadUrl}
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white transition-colors"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-semibold truncate">{asset.label}</p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {asset.sizeLabel}
                        </p>
                      </div>
                      <Download
                        className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0 ml-2"
                        aria-hidden="true"
                      />
                    </a>
                  ))}
                </div>

                <a
                  href={release.releaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-1.5 text-xs font-medium text-brand-700 dark:text-brand-400 hover:underline"
                >
                  <span>View all checksums & release assets on GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {release.loading
                    ? 'Checking GitHub Releases for the latest Windows x64 installer artifacts...'
                    : 'Windows x64 NSIS (.exe) and MSI (.msi) installers are published on GitHub Releases as tagged desktop builds become available.'}
                </p>

                <div className="flex flex-wrap gap-3">
                  <a
                    href={release.releaseUrl || GITHUB_RELEASES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition-colors shadow-sm"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Open GitHub Releases ({release.version})</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>

                  <a
                    href={GITHUB_DESKTOP_GUIDE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors"
                  >
                    <FileCode2 className="w-4 h-4 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                    <span>Build Desktop Locally</span>
                  </a>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Release Summary
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {release.notes}
              </p>
            </div>
          </div>

          {/* System Requirements & Optional Packs */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-6 space-y-5 shadow-sm dark:shadow-none">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              System Requirements & Optional Packs
            </h3>

            <ul className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-start space-x-2.5">
                <Monitor className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Windows 10 / 11 (64-bit x86_64)
                  </p>
                  <p>Includes WebView2 bootstrapper and bundled Python worker runtime in packaged builds.</p>
                </div>
              </li>
              <li className="flex items-start space-x-2.5">
                <Cpu className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Hardware (8 GB RAM recommended)
                  </p>
                  <p>Runs locally on CPU out of the box; no CUDA GPU required for standard workflows.</p>
                </div>
              </li>
              <li className="flex items-start space-x-2.5">
                <HardDrive className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Optional In-App AI & Connector Packs
                  </p>
                  <p>
                    Install inside Desktop Studio only if needed: AI & UMAP Pack (~220 MB download /
                    ~950 MB disk) and Vector DB Connectors Pack (~75 MB download / ~220 MB disk).
                  </p>
                </div>
              </li>
              <li className="flex items-start space-x-2.5">
                <Sparkles className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Zero Manual Configuration
                  </p>
                  <p>
                    Clicking Download & Install inside Desktop automatically activates UMAP,
                    SentenceTransformers, CLIP, and read-only ChromaDB/Qdrant support.
                  </p>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
};
