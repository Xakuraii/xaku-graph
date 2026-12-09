import React, { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  ArrowRight,
  Binary,
  CheckCircle2,
  Cpu,
  Database,
  GitGraph,
  Layers,
  ShieldCheck,
  Sparkles,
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
    summary:
      'Profile multi-format tabular datasets with column distributions, missing-value checks, and Pearson/Spearman correlations.',
    capabilityNote: 'CSV / JSON / JSONL / Excel / Parquet · <= 50 MB Web, Polars Lazy Desktop',
  },
  {
    id: 'embeddings',
    label: 'Embedding Space',
    icon: Layers,
    summary:
      'Explore clustered concept manifolds in 2D or 3D while inspecting original high-dimensional nearest neighbors.',
    capabilityNote: 'PCA & t-SNE everywhere · UMAP, all-MiniLM-L6-v2 & CLIP ViT-B/32 on Desktop',
  },
  {
    id: 'vectors',
    label: 'Vector & Similarity',
    icon: Binary,
    summary:
      'Compare vectors directly in high-dimensional space across Cosine Similarity, Euclidean, Manhattan, and Dot Product.',
    capabilityNote: 'Native Rust (xakugraph-core) on Desktop · Rust WASM (xakugraph-wasm) on Web',
  },
  {
    id: 'rag',
    label: 'RAG Pipeline',
    icon: GitGraph,
    summary:
      'Trace document chunk boundaries, inspect metadata and embeddings, and verify read-only vector retrieval rankings.',
    capabilityNote: 'Browser Sandboxes & Artifacts on Web · Local ChromaDB / Qdrant on Desktop',
  },
  {
    id: 'ml',
    label: 'ML Evaluation',
    icon: Cpu,
    summary:
      'Review confusion matrices, training/validation loss progression, feature importance, and prediction errors.',
    capabilityNote: 'Full Scikit-Learn on Desktop · Bounded Training (<= 2k rows) + Import on Web',
  },
];

interface PreviewEmbeddingNode {
  id: string;
  label: string;
  cluster: string;
  color: string;
  x2d: number;
  y2d: number;
  x3d: number;
  y3d: number;
  l2Norm: string;
  neighbors: Array<{ label: string; cosine: string }>;
}

const EMBEDDING_PREVIEW_NODES: PreviewEmbeddingNode[] = [
  {
    id: 'polars',
    label: 'Polars DataFrame',
    cluster: 'Data Eng',
    color: '#16A36A',
    x2d: 18,
    y2d: 28,
    x3d: 26,
    y3d: 20,
    l2Norm: '1.0000',
    neighbors: [
      { label: 'Apache Parquet', cosine: '0.8942' },
      { label: 'Columnar Pushdown', cosine: '0.8215' },
      { label: 'Cosine Distance', cosine: '0.4120' },
    ],
  },
  {
    id: 'parquet',
    label: 'Apache Parquet',
    cluster: 'Data Eng',
    color: '#16A36A',
    x2d: 24,
    y2d: 46,
    x3d: 33,
    y3d: 36,
    l2Norm: '1.0000',
    neighbors: [
      { label: 'Polars DataFrame', cosine: '0.8942' },
      { label: 'Chunk Overlap', cosine: '0.5018' },
      { label: 'Attention Heads', cosine: '0.3340' },
    ],
  },
  {
    id: 'attention',
    label: 'Attention Heads',
    cluster: 'ML Theory',
    color: '#0ea5e9',
    x2d: 64,
    y2d: 24,
    x3d: 58,
    y3d: 32,
    l2Norm: '1.0000',
    neighbors: [
      { label: 'Gradient Boosting', cosine: '0.8470' },
      { label: 'Cosine Distance', cosine: '0.6785' },
      { label: 'Chunk Overlap', cosine: '0.5890' },
    ],
  },
  {
    id: 'boosting',
    label: 'Gradient Boosting',
    cluster: 'ML Theory',
    color: '#0ea5e9',
    x2d: 72,
    y2d: 44,
    x3d: 68,
    y3d: 52,
    l2Norm: '1.0000',
    neighbors: [
      { label: 'Attention Heads', cosine: '0.8470' },
      { label: 'Polars DataFrame', cosine: '0.4910' },
      { label: 'Cosine Distance', cosine: '0.4425' },
    ],
  },
  {
    id: 'cosine',
    label: 'Cosine Distance',
    cluster: 'Vectors',
    color: '#f59e0b',
    x2d: 44,
    y2d: 74,
    x3d: 40,
    y3d: 68,
    l2Norm: '1.0000',
    neighbors: [
      { label: 'Chunk Overlap', cosine: '0.7834' },
      { label: 'Attention Heads', cosine: '0.6785' },
      { label: 'Polars DataFrame', cosine: '0.4120' },
    ],
  },
  {
    id: 'chunking',
    label: 'Chunk Overlap',
    cluster: 'RAG',
    color: '#8b5cf6',
    x2d: 58,
    y2d: 68,
    x3d: 53,
    y3d: 78,
    l2Norm: '1.0000',
    neighbors: [
      { label: 'Cosine Distance', cosine: '0.7834' },
      { label: 'Attention Heads', cosine: '0.5890' },
      { label: 'Apache Parquet', cosine: '0.5018' },
    ],
  },
];

const VECTOR_PRESETS = [
  {
    name: 'Rust Kernel Pair',
    a: [0.84, 0.42, 0.31, 0.14],
    b: [0.81, 0.46, 0.29, 0.19],
    note: 'Near-aligned normalized vectors in original 4D subspace slice',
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
    note: 'Opposite orientation captured cleanly in original dimensions',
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

export const ApplicationShowcase: React.FC<ApplicationShowcaseProps> = ({ onLaunchModule }) => {
  const [activeTab, setActiveTab] = useState<ShowcaseTabId>('datasets');
  const [dimMode, setDimMode] = useState<'2D' | '3D'>('2D');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('polars');
  const [presetIndex, setPresetIndex] = useState(0);

  const activeMeta = useMemo(
    () => SHOWCASE_TABS.find((t) => t.id === activeTab) ?? SHOWCASE_TABS[0],
    [activeTab]
  );

  const selectedNode = useMemo(
    () => EMBEDDING_PREVIEW_NODES.find((n) => n.id === selectedNodeId) ?? EMBEDDING_PREVIEW_NODES[0],
    [selectedNodeId]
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
            Preview all five analytical workspaces below. Each module uses lightweight interactive
            views of built-in studio fixtures — launching the studio loads the full WebAssembly or
            Desktop engine on demand.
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

        {/* Unified Studio Preview Frame */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 shadow-sm overflow-hidden">
          {/* Studio Top Chrome */}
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
                <span>Fixture Preview</span>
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

          {/* Module Body — Consistent Two-Pane Height */}
          <div className="p-5 sm:p-6">
            <AnimatePresence mode="wait">
              <m.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <p className="text-sm text-slate-800 dark:text-slate-200 font-medium">
                    {activeMeta.summary}
                  </p>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {activeMeta.capabilityNote}
                  </span>
                </div>

                {/* DATASET EXPLORER TAB */}
                {activeTab === 'datasets' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:min-h-[340px]">
                    <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
                      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <span>Iris Benchmark Sample (30 rows x 5 columns)</span>
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-brand-500/10 text-brand-700 dark:text-brand-400">
                          0 missing · 0 duplicates
                        </span>
                      </div>
                      <div className="overflow-x-auto flex-1">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50/70 dark:bg-slate-950/40 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="py-2.5 px-3 font-medium">sepal_length</th>
                              <th className="py-2.5 px-3 font-medium">sepal_width</th>
                              <th className="py-2.5 px-3 font-medium">petal_length</th>
                              <th className="py-2.5 px-3 font-medium">petal_width</th>
                              <th className="py-2.5 px-3 font-medium">species</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono">
                            {[
                              ['5.1', '3.5', '1.4', '0.2', 'setosa'],
                              ['4.9', '3.0', '1.4', '0.2', 'setosa'],
                              ['7.0', '3.2', '4.7', '1.4', 'versicolor'],
                              ['6.4', '3.2', '4.5', '1.5', 'versicolor'],
                              ['6.3', '3.3', '6.0', '2.5', 'virginica'],
                              ['5.8', '2.7', '5.1', '1.9', 'virginica'],
                            ].map((row, idx) => (
                              <tr
                                key={idx}
                                className="text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/30"
                              >
                                <td className="py-2.5 px-3">{row[0]}</td>
                                <td className="py-2.5 px-3">{row[1]}</td>
                                <td className="py-2.5 px-3">{row[2]}</td>
                                <td className="py-2.5 px-3">{row[3]}</td>
                                <td className="py-2.5 px-3 font-semibold text-brand-700 dark:text-brand-400">
                                  {row[4]}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between bg-slate-50/60 dark:bg-slate-950/50 space-y-4">
                      <div className="space-y-3">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Column Profiling & Correlations
                        </p>
                        {[
                          { pair: 'petal_length / petal_width', val: '+0.96', pct: 96 },
                          { pair: 'sepal_length / petal_length', val: '+0.87', pct: 87 },
                          { pair: 'sepal_length / petal_width', val: '+0.82', pct: 82 },
                          { pair: 'sepal_length / sepal_width', val: '-0.11', pct: 16 },
                        ].map((item) => (
                          <div key={item.pair} className="space-y-1 text-xs">
                            <div className="flex justify-between font-mono text-[11px]">
                              <span className="text-slate-600 dark:text-slate-300">{item.pair}</span>
                              <span className="text-brand-700 dark:text-brand-400 font-semibold">
                                {item.val}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-brand-600 rounded-full"
                                style={{ width: `${item.pct}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                          <p className="text-slate-500 dark:text-slate-400">Numeric Cols</p>
                          <p className="font-mono font-semibold text-slate-900 dark:text-white">
                            4 Float64
                          </p>
                        </div>
                        <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                          <p className="text-slate-500 dark:text-slate-400">Categorical</p>
                          <p className="font-mono font-semibold text-slate-900 dark:text-white">
                            1 String (3)
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* EMBEDDING SPACE TAB — Aspect-Safe Interactive HTML Scatter */}
                {activeTab === 'embeddings' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:min-h-[340px]">
                    <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden flex flex-col">
                      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                          <span className="font-medium text-slate-800 dark:text-white">
                            Click any concept node:
                          </span>
                          {[
                            { name: 'Data Eng', color: '#16A36A' },
                            { name: 'ML Theory', color: '#0ea5e9' },
                            { name: 'Vectors', color: '#f59e0b' },
                            { name: 'RAG', color: '#8b5cf6' },
                          ].map((legend) => (
                            <span key={legend.name} className="inline-flex items-center space-x-1">
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: legend.color }}
                                aria-hidden="true"
                              />
                              <span>{legend.name}</span>
                            </span>
                          ))}
                        </div>

                        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-950 text-xs shrink-0">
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

                      {/* Crisp HTML/CSS Coordinate Canvas (never stretched SVG) */}
                      <div
                        aria-label={`Embedding projection ${dimMode} preview`}
                        className="relative flex-1 min-h-[280px] bg-sci-grid overflow-hidden"
                      >
                        <div
                          aria-hidden="true"
                          className="absolute inset-y-0 left-1/2 w-px bg-slate-300/70 dark:bg-slate-700/60"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 top-1/2 h-px bg-slate-300/70 dark:bg-slate-700/60"
                        />

                        {EMBEDDING_PREVIEW_NODES.map((node) => {
                          const xPct = dimMode === '2D' ? node.x2d : node.x3d;
                          const yPct = dimMode === '2D' ? node.y2d : node.y3d;
                          const isSelected = node.id === selectedNode.id;

                          return (
                            <button
                              key={node.id}
                              type="button"
                              onClick={() => setSelectedNodeId(node.id)}
                              style={{ left: `${xPct}%`, top: `${yPct}%` }}
                              className="group absolute -translate-y-1/2 -translate-x-2 inline-flex items-center space-x-2 transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 rounded-full"
                            >
                              <span
                                className={`w-3.5 h-3.5 rounded-full shrink-0 transition-transform ${
                                  isSelected
                                    ? 'scale-125 ring-2 ring-slate-900 dark:ring-white ring-offset-2 ring-offset-white dark:ring-offset-slate-950'
                                    : 'group-hover:scale-110'
                                }`}
                                style={{ backgroundColor: node.color }}
                              />
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-mono whitespace-nowrap border shadow-sm transition-colors ${
                                  isSelected
                                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white font-semibold'
                                    : 'bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {node.label}
                              </span>
                            </button>
                          );
                        })}

                        <span className="absolute bottom-2.5 right-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {dimMode} Manifold (128D Hash Space)
                        </span>
                      </div>
                    </div>

                    {/* Point Inspector Sidebar */}
                    <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between bg-slate-50/60 dark:bg-slate-950/50 space-y-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Point Inspector
                          </span>
                          <span
                            className="text-[11px] font-mono px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                          >
                            {selectedNode.cluster}
                          </span>
                        </div>

                        <div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                            {selectedNode.label}
                          </h3>
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                            128D Text · L2 Norm: {selectedNode.l2Norm}
                          </p>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                          <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                            Top-3 Neighbors (Original 128D Cosine)
                          </p>
                          {selectedNode.neighbors.map((nb) => (
                            <div
                              key={nb.label}
                              className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                            >
                              <span className="text-slate-700 dark:text-slate-200 truncate">
                                {nb.label}
                              </span>
                              <span className="font-mono text-[11px] font-semibold text-brand-700 dark:text-brand-400 ml-2">
                                {nb.cosine}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Neighbor rankings remain fixed across 2D and 3D views because math runs in
                        original 128D coordinates.
                      </p>
                    </div>
                  </div>
                )}

                {/* VECTOR & SIMILARITY TAB */}
                {activeTab === 'vectors' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:min-h-[340px]">
                    <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between space-y-4 bg-slate-50/40 dark:bg-slate-950/40">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-white">
                            Select Original Vector Comparison Preset
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {VECTOR_PRESETS.map((preset, idx) => (
                              <button
                                key={preset.name}
                                type="button"
                                onClick={() => setPresetIndex(idx)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                                  presetIndex === idx
                                    ? 'bg-brand-600 border-brand-600 text-white'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {preset.name}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-3 pt-2">
                          {activeVectorPreset.a.map((valA, dimIdx) => {
                            const valB = activeVectorPreset.b[dimIdx];
                            return (
                              <div key={dimIdx} className="space-y-1">
                                <div className="flex justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  <span>dim[{dimIdx}]</span>
                                  <span>
                                    A={valA.toFixed(2)} · B={valB.toFixed(2)}
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full bg-brand-600 rounded-full transition-all duration-300"
                                      style={{ width: `${Math.abs(valA) * 100}%` }}
                                    />
                                  </div>
                                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full bg-sky-500 rounded-full transition-all duration-300"
                                      style={{ width: `${Math.abs(valB) * 100}%` }}
                                    />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-3">
                        {activeVectorPreset.note}
                      </p>
                    </div>

                    <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between bg-slate-50/60 dark:bg-slate-950/50 space-y-3">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        Deterministic Vector Metrics
                      </p>
                      <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5">
                        {[
                          { label: 'Cosine Similarity', value: vectorMetrics.cosine },
                          { label: 'Euclidean Distance', value: vectorMetrics.euclidean },
                          { label: 'Manhattan Distance', value: vectorMetrics.manhattan },
                          { label: 'Dot Product', value: vectorMetrics.dot },
                        ].map((metric) => (
                          <div
                            key={metric.label}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 bg-white dark:bg-slate-900 flex items-center justify-between"
                          >
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {metric.label}
                            </span>
                            <span className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                              {metric.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* RAG PIPELINE TAB */}
                {activeTab === 'rag' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:min-h-[340px]">
                    <div className="lg:col-span-8 space-y-3 flex flex-col justify-between">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-slate-700 dark:text-slate-200 truncate">
                          Query: &ldquo;How do ChromaDB and Qdrant connectors inspect chunks?&rdquo;
                        </span>
                        <span className="text-[11px] font-mono text-brand-700 dark:text-brand-400 shrink-0">
                          top_k=3
                        </span>
                      </div>

                      <div className="space-y-2.5 flex-1">
                        {[
                          {
                            rank: '#1',
                            doc: 'RAG Pipeline Debugging & Read-Only Connectors',
                            chunk: 'doc-rag-debugging::c0',
                            snippet:
                              'XakuGraph connects to ChromaDB and Qdrant in strictly read-only mode so production stores remain untouched.',
                            cos: '0.9125',
                            width: '91%',
                          },
                          {
                            rank: '#2',
                            doc: 'Chunk Size & Overlap Tradeoffs',
                            chunk: 'doc-chunking::c1',
                            snippet:
                              'Sliding window chunk overlap preserves sentence context across adjacent retrieval boundaries.',
                            cos: '0.7400',
                            width: '74%',
                          },
                          {
                            rank: '#3',
                            doc: 'High-Dimensional Vector Math Guarantees',
                            chunk: 'doc-vectors::c0',
                            snippet:
                              'Retrieval scoring computes exact cosine and Euclidean metrics against stored chunk embeddings.',
                            cos: '0.6840',
                            width: '68%',
                          },
                        ].map((item) => (
                          <div
                            key={item.chunk}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-white dark:bg-slate-900/70 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center space-x-2">
                                <span className="font-mono font-semibold text-brand-700 dark:text-brand-400">
                                  {item.rank}
                                </span>
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {item.doc}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {item.chunk} · cos {item.cos}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              {item.snippet}
                            </p>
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

                    <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between bg-slate-50/60 dark:bg-slate-950/50 space-y-4">
                      <div className="space-y-3">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Pipeline & Connector Safety
                        </p>
                        <div className="space-y-2 text-xs">
                          {[
                            { name: 'Local Chunk Sandbox', badge: 'Web + Desktop' },
                            { name: 'Qdrant Read-Only', badge: 'CORS HTTP / Local' },
                            { name: 'ChromaDB Read-Only', badge: 'Desktop Optional' },
                          ].map((conn) => (
                            <div
                              key={conn.name}
                              className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                            >
                              <span className="inline-flex items-center space-x-1.5 text-slate-700 dark:text-slate-200">
                                <CheckCircle2
                                  className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400"
                                  aria-hidden="true"
                                />
                                <span>{conn.name}</span>
                              </span>
                              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                {conn.badge}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Compare Strategy A vs Strategy B side-by-side to inspect Jaccard document
                        overlap and rank deltas.
                      </p>
                    </div>
                  </div>
                )}

                {/* ML EVALUATION TAB */}
                {activeTab === 'ml' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:min-h-[340px]">
                    <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/40 dark:bg-slate-950/40 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                      <div className="space-y-2.5">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Confusion Matrix (Iris Sample Evaluation)
                        </p>
                        <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[11px]">
                          <div />
                          <div className="text-slate-500 dark:text-slate-400">set</div>
                          <div className="text-slate-500 dark:text-slate-400">ver</div>
                          <div className="text-slate-500 dark:text-slate-400">vir</div>

                          <div className="text-left text-slate-500 dark:text-slate-400 self-center">
                            set
                          </div>
                          <div className="py-2.5 rounded-lg bg-brand-600/20 border border-brand-600/40 text-brand-800 dark:text-brand-300 font-bold">
                            10
                          </div>
                          <div className="py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500">
                            0
                          </div>
                          <div className="py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500">
                            0
                          </div>

                          <div className="text-left text-slate-500 dark:text-slate-400 self-center">
                            ver
                          </div>
                          <div className="py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500">
                            0
                          </div>
                          <div className="py-2.5 rounded-lg bg-brand-600/20 border border-brand-600/40 text-brand-800 dark:text-brand-300 font-bold">
                            9
                          </div>
                          <div className="py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                            1
                          </div>

                          <div className="text-left text-slate-500 dark:text-slate-400 self-center">
                            vir
                          </div>
                          <div className="py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500">
                            0
                          </div>
                          <div className="py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500">
                            0
                          </div>
                          <div className="py-2.5 rounded-lg bg-brand-600/20 border border-brand-600/40 text-brand-800 dark:text-brand-300 font-bold">
                            10
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Train vs. Validation Loss Progression
                        </p>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                          <svg
                            viewBox="0 0 280 110"
                            preserveAspectRatio="xMidYMid meet"
                            className="w-full h-auto"
                            aria-label="Training and validation loss preview curve"
                          >
                            <line
                              x1="20"
                              y1="95"
                              x2="265"
                              y2="95"
                              stroke="currentColor"
                              className="text-slate-300 dark:text-slate-700"
                              strokeWidth="1"
                            />
                            <line
                              x1="20"
                              y1="15"
                              x2="20"
                              y2="95"
                              stroke="currentColor"
                              className="text-slate-300 dark:text-slate-700"
                              strokeWidth="1"
                            />
                            <polyline
                              fill="none"
                              stroke="#16A36A"
                              strokeWidth="2.5"
                              points="24,22 72,44 120,62 168,75 216,82 260,86"
                            />
                            <polyline
                              fill="none"
                              stroke="#0ea5e9"
                              strokeDasharray="4 3"
                              strokeWidth="2"
                              points="24,28 72,49 120,66 168,78 216,84 260,88"
                            />
                          </svg>
                          <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1">
                            <span className="text-brand-700 dark:text-brand-400">— Train Loss</span>
                            <span className="text-sky-600 dark:text-sky-400">-- Val Loss</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between bg-slate-50/60 dark:bg-slate-950/50 space-y-4">
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Accuracy
                            </p>
                            <p className="text-base font-mono font-bold text-brand-700 dark:text-brand-400">
                              96.7%
                            </p>
                          </div>
                          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Macro F1
                            </p>
                            <p className="text-base font-mono font-bold text-slate-900 dark:text-white">
                              0.967
                            </p>
                          </div>
                        </div>

                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Feature Importance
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
                      </div>

                      <div className="flex items-start space-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <Sparkles className="w-3.5 h-3.5 text-brand-600 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          Gradient Boosting runs on Desktop; Logistic, Ridge &amp; RF (&lt;= 2,000 rows)
                          plus JSON import run in Browser.
                        </span>
                      </div>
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
