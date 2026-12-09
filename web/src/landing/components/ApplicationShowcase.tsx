import React, { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  ArrowRight,
  Binary,
  Cpu,
  Database,
  GitGraph,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import type { NavModuleId } from '../../layouts/AppLayout';

type ShowcaseTabId = Exclude<NavModuleId, 'overview'>;

interface ApplicationShowcaseProps {
  onLaunchModule: (module: NavModuleId) => void;
}

const SHOWCASE_TABS: Array<{
  id: ShowcaseTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  capabilityNote: string;
}> = [
  {
    id: 'datasets',
    label: 'Dataset Explorer',
    icon: Database,
    summary: 'Profile Iris & multi-format tabular files with distributions, missing-value heatmaps, outliers, and Spearman correlations.',
    capabilityNote: 'CSV / JSON / JSONL / Excel / Parquet · <= 50 MB in Browser, Polars Lazy on Desktop',
  },
  {
    id: 'embeddings',
    label: 'Embedding Space',
    icon: Layers,
    summary: 'Inspect 18+ concepts in 2D or 3D manifolds while keeping similarity calculations strictly in original high-dimensional space.',
    capabilityNote: 'PCA & t-SNE everywhere · UMAP, all-MiniLM-L6-v2 & CLIP ViT-B/32 on Desktop',
  },
  {
    id: 'vectors',
    label: 'Vector & Similarity',
    icon: Binary,
    summary: 'Compare normalized embeddings using exact Cosine, Euclidean, Manhattan, Dot Product, Nearest Neighbors & Pairwise matrices.',
    capabilityNote: 'Native Rust (xakugraph-core) on Desktop · Rust WebAssembly (xakugraph-wasm) in Browser',
  },
  {
    id: 'rag',
    label: 'RAG Pipeline',
    icon: GitGraph,
    summary: 'Inspect source chunks, compare retrieval metrics side-by-side, and query ChromaDB or Qdrant in read-only mode.',
    capabilityNote: 'Browser Sandboxes & Artifacts on Web · Local ChromaDB / Qdrant Connectors on Desktop',
  },
  {
    id: 'ml',
    label: 'ML Evaluation',
    icon: Cpu,
    summary: 'Visualize validation curves, confusion matrices, regression residuals, feature importances, and prediction inspection tables.',
    capabilityNote: 'Full Scikit-Learn on Desktop · Bounded Logistic / Ridge / RF (<= 2k rows) + Import on Web',
  },
];

const VECTOR_PRESETS = [
  {
    name: 'Rust Kernel Pair',
    a: [0.84, 0.42, 0.31, 0.14],
    b: [0.81, 0.46, 0.29, 0.19],
    note: 'Near-aligned vectors in original 4D subspace slice',
  },
  {
    name: 'Orthogonal Axis Pair',
    a: [1.0, 0.0, 0.0, 0.0],
    b: [0.0, 1.0, 0.0, 0.0],
    note: 'Exact zero cosine similarity and dot product',
  },
  {
    name: 'Inverted Contrast Pair',
    a: [0.71, 0.52, -0.35, 0.32],
    b: [-0.69, -0.5, 0.38, -0.35],
    note: 'Opposite orientation captured accurately in original space',
  },
];

function computeVectorMetrics(a: number[], b: number[]) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  let sqDiff = 0;
  let absDiff = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
    const diff = a[i] - b[i];
    sqDiff += diff * diff;
    absDiff += Math.abs(diff);
  }
  const cos = dot / ((Math.sqrt(normA) || 1) * (Math.sqrt(normB) || 1));
  return {
    cosine: cos.toFixed(4),
    euclidean: Math.sqrt(sqDiff).toFixed(4),
    manhattan: absDiff.toFixed(4),
    dot: dot.toFixed(4),
  };
}

const EMBEDDING_PREVIEW_POINTS = [
  { label: 'Polars DataFrame', cluster: 'Data Eng', x2d: 24, y2d: 30, x3d: 34, y3d: 22, color: '#16A36A' },
  { label: 'Apache Parquet', cluster: 'Data Eng', x2d: 31, y2d: 39, x3d: 40, y3d: 29, color: '#16A36A' },
  { label: 'Attention Heads', cluster: 'ML Theory', x2d: 72, y2d: 26, x3d: 64, y3d: 38, color: '#0ea5e9' },
  { label: 'Gradient Boosting', cluster: 'ML Theory', x2d: 78, y2d: 36, x3d: 73, y3d: 46, color: '#0ea5e9' },
  { label: 'Cosine Distance', cluster: 'Vectors', x2d: 52, y2d: 74, x3d: 48, y3d: 68, color: '#f59e0b' },
  { label: 'Chunk Overlap', cluster: 'RAG', x2d: 61, y2d: 68, x3d: 59, y3d: 76, color: '#8b5cf6' },
];

export const ApplicationShowcase: React.FC<ApplicationShowcaseProps> = ({ onLaunchModule }) => {
  const [activeTab, setActiveTab] = useState<ShowcaseTabId>('datasets');
  const [dimMode, setDimMode] = useState<'2D' | '3D'>('2D');
  const [presetIndex, setPresetIndex] = useState(0);

  const activeMeta = useMemo(
    () => SHOWCASE_TABS.find((t) => t.id === activeTab) ?? SHOWCASE_TABS[0],
    [activeTab]
  );

  const activeVectorPreset = VECTOR_PRESETS[presetIndex];
  const vectorMetrics = useMemo(
    () => computeVectorMetrics(activeVectorPreset.a, activeVectorPreset.b),
    [activeVectorPreset]
  );

  return (
    <section className="py-16 sm:py-20 border-b border-slate-200 dark:border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="max-w-3xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Inside the XakuGraph Studio
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Preview all five analytical workspaces directly below. These lightweight interactive
            previews reflect built-in sample fixtures; launching the studio loads the full WebAssembly
            or Desktop engine on demand.
          </p>
        </div>

        {/* Module Switcher Tabs */}
        <div
          role="tablist"
          aria-label="Workspace modules preview"
          className="flex flex-wrap gap-2"
        >
          {SHOWCASE_TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
                  selected
                    ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                    : 'bg-white dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Studio Window Preview Container */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 shadow-sm overflow-hidden">
          {/* Mock Titlebar */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="flex items-center space-x-1.5" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-brand-600" />
              </div>
              <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
                xakugraph.studio/app/{activeMeta.id}
              </span>
            </div>

            <div className="flex items-center space-x-2">
              <span className="hidden sm:inline-flex items-center space-x-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-brand-500/10 text-brand-700 dark:text-brand-400 border border-brand-500/20">
                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                <span>Local Preview</span>
              </span>
              <button
                type="button"
                onClick={() => onLaunchModule(activeMeta.id)}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                <span>Open {activeMeta.label}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Panel Content */}
          <div className="p-5 sm:p-6">
            <AnimatePresence mode="wait">
              <m.div
                key={activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <p className="text-sm text-slate-700 dark:text-slate-200 font-medium">
                    {activeMeta.summary}
                  </p>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {activeMeta.capabilityNote}
                  </span>
                </div>

                {activeTab === 'datasets' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                      <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                        <span>Iris Benchmark Sample (30 rows x 5 cols)</span>
                        <span className="font-mono text-[11px] text-brand-700 dark:text-brand-400">
                          0 missing
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50/70 dark:bg-slate-950/40 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="py-2 px-3 font-medium">sepal_length</th>
                              <th className="py-2 px-3 font-medium">sepal_width</th>
                              <th className="py-2 px-3 font-medium">petal_length</th>
                              <th className="py-2 px-3 font-medium">species</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono">
                            {[
                              ['5.1', '3.5', '1.4', 'setosa'],
                              ['4.9', '3.0', '1.4', 'setosa'],
                              ['7.0', '3.2', '4.7', 'versicolor'],
                              ['6.3', '3.3', '6.0', 'virginica'],
                            ].map((row, idx) => (
                              <tr key={idx} className="text-slate-700 dark:text-slate-300">
                                <td className="py-2 px-3">{row[0]}</td>
                                <td className="py-2 px-3">{row[1]}</td>
                                <td className="py-2 px-3">{row[2]}</td>
                                <td className="py-2 px-3 text-brand-700 dark:text-brand-400">
                                  {row[3]}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Pearson & Spearman Correlation Preview
                      </p>
                      {[
                        { pair: 'petal_length / petal_width', val: '0.96', w: '96%' },
                        { pair: 'sepal_length / petal_length', val: '0.87', w: '87%' },
                        { pair: 'sepal_length / sepal_width', val: '-0.11', w: '18%' },
                      ].map((item) => (
                        <div key={item.pair} className="space-y-1 text-xs">
                          <div className="flex justify-between font-mono text-[11px]">
                            <span className="text-slate-600 dark:text-slate-300">{item.pair}</span>
                            <span className="text-brand-700 dark:text-brand-400">{item.val}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-brand-600 rounded-full"
                              style={{ width: item.w }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === 'embeddings' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-slate-600 dark:text-slate-300">
                        AI & Data Concepts Fixture (128D Hash N-Gram · PCA / t-SNE / Desktop UMAP)
                      </span>
                      <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 p-0.5 bg-slate-100 dark:bg-slate-950 text-xs">
                        {(['2D', '3D'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setDimMode(mode)}
                            className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                              dimMode === mode
                                ? 'bg-brand-600 text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {mode} View
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="relative h-52 rounded-xl border border-slate-200 dark:border-slate-800 bg-sci-grid bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden p-4">
                      <svg
                        viewBox="0 0 100 90"
                        preserveAspectRatio="none"
                        className="w-full h-full overflow-visible"
                        aria-label={`Embedding projection ${dimMode} preview`}
                      >
                        <line
                          x1="0"
                          y1="45"
                          x2="100"
                          y2="45"
                          stroke="currentColor"
                          className="text-slate-300 dark:text-slate-700"
                          strokeWidth="0.3"
                        />
                        <line
                          x1="50"
                          y1="0"
                          x2="50"
                          y2="90"
                          stroke="currentColor"
                          className="text-slate-300 dark:text-slate-700"
                          strokeWidth="0.3"
                        />
                        {EMBEDDING_PREVIEW_POINTS.map((pt) => {
                          const x = dimMode === '2D' ? pt.x2d : pt.x3d;
                          const y = dimMode === '2D' ? pt.y2d : pt.y3d;
                          return (
                            <g key={pt.label}>
                              <circle cx={x} cy={y} r="2.2" fill={pt.color} />
                              <text
                                x={x + 2.8}
                                y={y + 1.2}
                                fontSize="3.2"
                                className="fill-slate-700 dark:fill-slate-300 font-mono"
                              >
                                {pt.label}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  </div>
                )}

                {activeTab === 'vectors' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {VECTOR_PRESETS.map((preset, idx) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => setPresetIndex(idx)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            presetIndex === idx
                              ? 'bg-brand-600/15 border-brand-600 text-brand-700 dark:text-brand-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {preset.name}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        { label: 'Cosine Similarity', value: vectorMetrics.cosine },
                        { label: 'Euclidean Distance', value: vectorMetrics.euclidean },
                        { label: 'Manhattan Distance', value: vectorMetrics.manhattan },
                        { label: 'Dot Product', value: vectorMetrics.dot },
                      ].map((metric) => (
                        <div
                          key={metric.label}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-950/60"
                        >
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {metric.label}
                          </p>
                          <p className="text-lg font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                            {metric.value}
                          </p>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      A = [{activeVectorPreset.a.join(', ')}] · B = [
                      {activeVectorPreset.b.join(', ')}] — {activeVectorPreset.note}
                    </p>
                  </div>
                )}

                {activeTab === 'rag' && (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Retrieval Ranking Breakdown (built-in knowledge-base fixture · cosine &
                      distance computed strictly on chunk vectors)
                    </p>
                    <div className="space-y-2.5">
                      {[
                        {
                          rank: '#1',
                          doc: 'RAG Pipeline Debugging & Read-Only Connectors',
                          chunk: 'doc-rag-debugging::c0',
                          cos: '0.9125',
                          width: '91%',
                        },
                        {
                          rank: '#2',
                          doc: 'Chunk Size & Overlap Tradeoffs',
                          chunk: 'doc-chunking::c1',
                          cos: '0.7400',
                          width: '74%',
                        },
                        {
                          rank: '#3',
                          doc: 'High-Dimensional Vector Math Guarantees',
                          chunk: 'doc-vectors::c0',
                          cos: '0.6840',
                          width: '68%',
                        },
                      ].map((item) => (
                        <div
                          key={item.chunk}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/60 dark:bg-slate-950/50 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center space-x-2">
                              <span className="font-mono font-semibold text-brand-700 dark:text-brand-400">
                                {item.rank}
                              </span>
                              <span className="font-medium text-slate-900 dark:text-white">
                                {item.doc}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {item.chunk} · cos {item.cos}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-brand-600 rounded-full"
                              style={{ width: item.width }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === 'ml' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/60 dark:bg-slate-950/50 space-y-3">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Classification Confusion Matrix (Sample Iris Run)
                      </p>
                      <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-xs">
                        {[
                          { v: '10', active: true },
                          { v: '0', active: false },
                          { v: '0', active: false },
                          { v: '0', active: false },
                          { v: '9', active: true },
                          { v: '1', active: false },
                          { v: '0', active: false },
                          { v: '0', active: false },
                          { v: '10', active: true },
                        ].map((cell, idx) => (
                          <div
                            key={idx}
                            className={`py-2.5 rounded-lg border ${
                              cell.active
                                ? 'bg-brand-600/20 border-brand-600/40 text-brand-800 dark:text-brand-300 font-bold'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {cell.v}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/60 dark:bg-slate-950/50 space-y-2.5">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Top Feature Importance & Algorithms
                      </p>
                      {[
                        { feat: 'petal_width_cm', score: '0.46' },
                        { feat: 'petal_length_cm', score: '0.41' },
                        { feat: 'sepal_length_cm', score: '0.09' },
                      ].map((row) => (
                        <div key={row.feat} className="space-y-1 text-xs">
                          <div className="flex justify-between font-mono text-[11px]">
                            <span className="text-slate-700 dark:text-slate-300">{row.feat}</span>
                            <span className="text-brand-700 dark:text-brand-400">{row.score}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-brand-600 rounded-full"
                              style={{ width: `${Number(row.score) * 100}%` }}
                            />
                          </div>
                        </div>
                      ))}
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                        Desktop unlocks Gradient Boosting & larger tables; Web supports Logistic,
                        Ridge, Random Forest (&lt;= 2,000 rows) & JSON import.
                      </p>
                    </div>
                  </div>
                )}
              </m.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
};
