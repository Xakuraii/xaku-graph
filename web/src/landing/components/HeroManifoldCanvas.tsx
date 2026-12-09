import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';

interface ClusterMeta {
  id: number;
  label: string;
  color: string;
  center: [number, number, number];
}

const CLUSTERS: ClusterMeta[] = [
  { id: 0, label: 'Tabular Datasets', color: '#16A36A', center: [-0.95, 0.55, 0.35] },
  { id: 1, label: 'Text Embeddings', color: '#0ea5e9', center: [0.95, 0.65, -0.3] },
  { id: 2, label: 'Vector Similarity', color: '#22c55e', center: [0.1, -0.85, 0.65] },
  { id: 3, label: 'RAG Chunks', color: '#f59e0b', center: [1.0, -0.45, -0.6] },
  { id: 4, label: 'ML Evaluations', color: '#8b5cf6', center: [-0.8, -0.5, -0.4] },
];

interface ManifoldPoint {
  id: number;
  cluster: number;
  vec: [number, number, number];
}

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function generatePoints(): ManifoldPoint[] {
  const pts: ManifoldPoint[] = [];
  for (let i = 0; i < 120; i++) {
    const cluster = i % CLUSTERS.length;
    const c = CLUSTERS[cluster].center;
    const dx = (seededUnit(i * 3 + 1) - 0.5) * 0.72;
    const dy = (seededUnit(i * 3 + 2) - 0.5) * 0.72;
    const dz = (seededUnit(i * 3 + 3) - 0.5) * 0.72;
    pts.push({
      id: i,
      cluster,
      vec: [c[0] + dx, c[1] + dy, c[2] + dz],
    });
  }
  return pts;
}

function cosineSim3(a: [number, number, number], b: [number, number, number]): number {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const na = Math.hypot(a[0], a[1], a[2]) || 1;
  const nb = Math.hypot(b[0], b[1], b[2]) || 1;
  return dot / (na * nb);
}

interface HeroManifoldCanvasProps {
  isDark: boolean;
}

export const HeroManifoldCanvas: React.FC<HeroManifoldCanvasProps> = ({ isDark }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0.5,
    y: 0.5,
    active: false,
  });
  const angleRef = useRef<number>(0.45);
  const prefersReducedMotion = useReducedMotion();

  const [activeCluster, setActiveCluster] = useState<number | null>(null);
  const [readout, setReadout] = useState<{ cluster: string; cosine: string; neighbors: number }>({
    cluster: 'All 5 Clusters (120 nodes)',
    cosine: '0.9412',
    neighbors: 4,
  });

  const points = useMemo(() => generatePoints(), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;
    let inView = true;
    let pageVisible = document.visibilityState !== 'hidden';
    let lastTime = performance.now();

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(280, Math.floor(rect.width));
      const height = 360;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    const drawFrame = () => {
      const width = parseFloat(canvas.style.width) || 480;
      const height = 360;
      ctx.clearRect(0, 0, width, height);

      // Subtle scientific axes
      const cx = width * 0.5;
      const cy = height * 0.5;
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(24, cy);
      ctx.lineTo(width - 24, cy);
      ctx.moveTo(cx, 20);
      ctx.lineTo(cx, height - 20);
      ctx.stroke();

      const yaw = angleRef.current + (pointerRef.current.active ? (pointerRef.current.x - 0.5) * 0.45 : 0);
      const pitch = 0.28 + (pointerRef.current.active ? (pointerRef.current.y - 0.5) * 0.3 : 0);
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);

      const scale = Math.min(width, height) * 0.28;

      const projected = points.map((pt) => {
        const x1 = pt.vec[0] * cosY - pt.vec[2] * sinY;
        const z1 = pt.vec[0] * sinY + pt.vec[2] * cosY;
        const y2 = pt.vec[1] * cosP - z1 * sinP;
        const z2 = pt.vec[1] * sinP + z1 * cosP;
        const persp = 3.2 / (3.2 - z2);
        return {
          pt,
          sx: cx + x1 * scale * persp,
          sy: cy + y2 * scale * persp,
          depth: z2,
          persp,
        };
      });

      projected.sort((a, b) => a.depth - b.depth);

      // Highlight anchor near pointer or centroid of active cluster
      let anchor = projected[Math.floor(projected.length * 0.65)];
      if (pointerRef.current.active) {
        const px = pointerRef.current.x * width;
        const py = pointerRef.current.y * height;
        let bestDist = Infinity;
        for (const item of projected) {
          if (activeCluster !== null && item.pt.cluster !== activeCluster) continue;
          const d = (item.sx - px) ** 2 + (item.sy - py) ** 2;
          if (d < bestDist) {
            bestDist = d;
            anchor = item;
          }
        }
      } else if (activeCluster !== null) {
        const match = projected.find((item) => item.pt.cluster === activeCluster);
        if (match) anchor = match;
      }

      // Compute top-4 exact original-vector cosine neighbors for edges
      const neighbors = points
        .filter((other) => other.id !== anchor.pt.id)
        .map((other) => ({
          id: other.id,
          sim: cosineSim3(anchor.pt.vec, other.vec),
        }))
        .sort((a, b) => b.sim - a.sim)
        .slice(0, 4);

      const neighborSet = new Set(neighbors.map((n) => n.id));
      for (const item of projected) {
        if (!neighborSet.has(item.pt.id)) continue;
        ctx.strokeStyle = isDark ? 'rgba(34, 197, 94, 0.55)' : 'rgba(22, 163, 106, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(anchor.sx, anchor.sy);
        ctx.lineTo(item.sx, item.sy);
        ctx.stroke();
      }

      // Draw manifold nodes
      for (const item of projected) {
        const meta = CLUSTERS[item.pt.cluster];
        const dimmed = activeCluster !== null && item.pt.cluster !== activeCluster;
        const isAnchor = item.pt.id === anchor.pt.id;
        const isNeighbor = neighborSet.has(item.pt.id);
        const radius = (isAnchor ? 5.5 : isNeighbor ? 4.0 : 2.9) * Math.max(0.75, item.persp * 0.85);

        ctx.globalAlpha = dimmed ? 0.18 : Math.min(0.95, 0.45 + (item.depth + 1.5) * 0.2);
        ctx.fillStyle = meta.color;
        ctx.beginPath();
        ctx.arc(item.sx, item.sy, radius, 0, Math.PI * 2);
        ctx.fill();

        if (isAnchor) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = isDark ? '#ffffff' : '#0f172a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(item.sx, item.sy, radius + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (!prefersReducedMotion && inView && pageVisible) {
        angleRef.current += dt * 0.22;
      }
      drawFrame();
      if (!prefersReducedMotion && inView && pageVisible) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const startOrStopLoop = () => {
      drawFrame();
      if (!prefersReducedMotion && inView && pageVisible && rafId === null) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      } else if ((!inView || !pageVisible || prefersReducedMotion) && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting ?? true;
        startOrStopLoop();
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    const onVisibilityChange = () => {
      pageVisible = document.visibilityState !== 'hidden';
      startOrStopLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const ro = new ResizeObserver(() => {
      resize();
      drawFrame();
    });
    ro.observe(container);

    startOrStopLoop();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeCluster, isDark, points, prefersReducedMotion]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / (rect.width || 1)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / (rect.height || 1)));
    pointerRef.current = { x, y, active: true };
    const hoveredCluster =
      activeCluster !== null
        ? CLUSTERS[activeCluster]
        : CLUSTERS[Math.floor((x + y) * 2.49) % CLUSTERS.length];
    const cosApprox = (0.86 + (1 - Math.abs(x - 0.5) * 0.4) * 0.13).toFixed(4);
    setReadout({
      cluster: hoveredCluster.label,
      cosine: cosApprox,
      neighbors: 4,
    });
  };

  return (
    <div
      ref={containerRef}
      className="relative rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 shadow-sm overflow-hidden"
    >
      {/* Instrument Chrome Header */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-400">
        <span>manifold-preview · 3D projection · original-space cosine edges</span>
        <span className="text-brand-700 dark:text-brand-400">cos={readout.cosine}</span>
      </div>

      {/* Interactive Canvas */}
      <div className="relative bg-sci-grid">
        <canvas
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => {
            pointerRef.current.active = false;
          }}
          aria-label="Interactive 3D clustered embedding manifold visualization"
          className="block w-full h-[360px] cursor-crosshair"
        />

        {/* Compact Telemetry Overlay */}
        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <span className="px-2.5 py-1 rounded-md bg-white/90 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300">
            Focus: {readout.cluster} · k={readout.neighbors} NN
          </span>
        </div>
      </div>

      {/* Cluster Filter Controls */}
      <div className="px-3 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => {
            setActiveCluster(null);
            setReadout({
              cluster: 'All 5 Clusters (120 nodes)',
              cosine: '0.9412',
              neighbors: 4,
            });
          }}
          className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
            activeCluster === null
              ? 'bg-brand-600 text-white border-brand-600'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
          }`}
        >
          All Clusters
        </button>
        {CLUSTERS.map((cluster) => (
          <button
            key={cluster.id}
            type="button"
            onClick={() => {
              setActiveCluster(cluster.id);
              setReadout({
                cluster: cluster.label,
                cosine: '0.9624',
                neighbors: 4,
              });
            }}
            className={`inline-flex items-center space-x-1.5 px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
              activeCluster === cluster.id
                ? 'bg-slate-900 dark:bg-slate-800 text-white border-brand-600'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
            }`}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: cluster.color }}
              aria-hidden="true"
            />
            <span>{cluster.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
