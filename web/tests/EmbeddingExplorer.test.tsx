import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EmbeddingExplorer } from '../src/features/embeddings/EmbeddingExplorer';
import { engineManager } from '../src/platform/engineManager';
import { installMockEngine } from './helpers/mockEngine';

const SAMPLE_SPACE = {
  id: 'sample-ai-concepts-embeddings',
  name: 'AI & Data Concepts Sample (18 texts)',
  modality: 'text' as const,
  model_id: 'local-text-hash-128',
  dimensions: 128,
  item_count: 18,
  metadata_keys: ['category', 'level'],
  is_sample: true,
};

const CUSTOM_SPACE = {
  id: 'emb-custom99',
  name: 'Custom Embedding Space',
  modality: 'text' as const,
  model_id: 'local-text-hash-128',
  dimensions: 128,
  item_count: 5,
  metadata_keys: ['category'],
  is_sample: false,
};

describe('EmbeddingExplorer Stage 3', () => {
  beforeEach(() => {
    installMockEngine({
      listEmbeddingModels: async () => [
        {
          model_id: 'local-text-hash-128',
          name: 'Local Hash N-Gram Text (128D)',
          modality: 'text',
          dimensions: 128,
          description: 'Local text',
          available: true,
          is_local_lightweight: true,
        },
        {
          model_id: 'local-image-descriptor-96',
          name: 'Local Visual Descriptor Image (96D)',
          modality: 'image',
          dimensions: 96,
          description: 'Local image',
          available: true,
          is_local_lightweight: true,
        },
      ],
      listReducers: async () => [
        { method: 'pca', name: 'PCA', description: 'PCA', available: true, supports_3d: true },
        { method: 'tsne', name: 't-SNE', description: 't-SNE', available: true, supports_3d: true },
        {
          method: 'umap',
          name: 'UMAP',
          description: 'UMAP',
          available: false,
          supports_3d: true,
          install_hint: 'Optional',
        },
      ],
      listEmbeddingSpaces: async () => ({ spaces: [SAMPLE_SPACE], total: 1 }),
      listDatasets: async () => ({ datasets: [], total: 0 }),
      createTextEmbeddingSpace: async () => CUSTOM_SPACE,
      projectEmbeddingSpace: async (spaceId, body) => ({
        space: spaceId === 'emb-custom99' ? CUSTOM_SPACE : SAMPLE_SPACE,
        method: body.method ?? 'pca',
        dimensions: body.dimensions ?? 2,
        points: [
          {
            index: 0,
            label: 'Polars DataFrame',
            snippet: 'Polars is a fast columnar DataFrame engine.',
            x: 0.42,
            y: -0.18,
            z: body.dimensions === 3 ? 0.11 : null,
            cluster: 0,
            metadata: { category: 'Data Engineering' },
          },
        ],
        clusters: [{ cluster_id: 0, count: 1, percentage: 100 }],
        explained_variance_ratio: body.method === 'pca' ? [0.24, 0.15] : null,
        total_points: 18,
        filtered_points: 18,
        effective_params: {},
      }),
      inspectEmbeddingPoint: async () => ({
        space_id: 'sample-ai-concepts-embeddings',
        index: 0,
        label: 'Polars DataFrame',
        content: 'Polars is a fast columnar DataFrame engine built in Rust.',
        modality: 'text',
        metadata: { category: 'Data Engineering' },
        original_dimension: 128,
        vector_norm: 1.0,
        vector_min: -0.25,
        vector_max: 0.31,
        vector_mean: 0.01,
        vector_preview: [0.12, -0.05, 0.08],
        neighbors: [
          {
            index: 1,
            label: 'Apache Parquet',
            snippet: 'Apache Parquet stores columnar tabular datasets.',
            cosine_similarity: 0.642,
            euclidean_distance: 0.846,
            metadata: { category: 'Data Engineering' },
          },
        ],
        similarity_basis: 'original_high_dimensional_vectors',
      }),
    });
  });

  afterEach(() => {
    engineManager.resetEngine();
  });

  it('loads sample embedding space, renders plot, and inspects high-dim point neighbors', async () => {
    render(<EmbeddingExplorer isDark={true} />);

    await waitFor(() => {
      expect(screen.getByText('Sample Embedding Space:')).toBeInTheDocument();
      expect(screen.getByTestId('embedding-plot')).toBeInTheDocument();
      expect(screen.getByText(/PCA 2D Projection/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('3D'));
    await waitFor(() => {
      expect(screen.getByText(/PCA 3D Projection/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Polars DataFrame' }));
    await waitFor(() => {
      expect(screen.getByText('Exact 128D Math')).toBeInTheDocument();
      expect(screen.getByText('Apache Parquet')).toBeInTheDocument();
      expect(screen.getByText(/cos: 0\.6420/i)).toBeInTheDocument();
    });
  });

  it('opens space builder, enforces modality-specific model options, and submits text space', async () => {
    render(<EmbeddingExplorer isDark={true} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /New Embedding Space/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /New Embedding Space/i }));
    expect(screen.getByLabelText('Text model adapter')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Local Images'));
    expect(screen.getByLabelText('Image model adapter')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Text / Sentences'));
    fireEvent.click(screen.getByText('Generate & Project'));

    await waitFor(() => {
      expect(screen.getByTestId('embedding-plot')).toBeInTheDocument();
    });
  });

  it('unlocks UMAP immediately in desktop mode after installing optional AI pack', async () => {
    let installed = false;
    installMockEngine(
      {
        listEmbeddingModels: async () => [
          {
            model_id: 'local-text-hash-128',
            name: 'Local Hash N-Gram Text (128D)',
            modality: 'text',
            dimensions: 128,
            description: 'Local text',
            available: true,
            is_local_lightweight: true,
          },
          {
            model_id: 'sentence-transformers/all-MiniLM-L6-v2',
            name: 'all-MiniLM-L6-v2 (384D Neural)',
            modality: 'text',
            dimensions: 384,
            description: 'Neural text',
            available: installed,
            is_local_lightweight: false,
          },
        ],
        listReducers: async () => [
          { method: 'pca', name: 'PCA', description: 'PCA', available: true, supports_3d: true },
          {
            method: 'umap',
            name: 'UMAP',
            description: 'UMAP',
            available: installed,
            supports_3d: true,
            install_hint: 'Optional',
          },
        ],
        listEmbeddingSpaces: async () => ({ spaces: [SAMPLE_SPACE], total: 1 }),
        listDatasets: async () => ({ datasets: [], total: 0 }),
        listAddons: async () => [
          {
            id: 'ml_suite',
            title: 'Optional AI & UMAP Pack',
            summary: 'Adds UMAP plus neural models.',
            details: 'Optional pack.',
            unlocks: ['UMAP 2D & 3D manifold projection'],
            packages: ['umap-learn>=0.5.6'],
            download_size_mb: 220,
            disk_size_mb: 950,
            download_size_label: '~220 MB download',
            disk_size_label: installed ? '940 MB installed' : '~950 MB disk space',
            installed_size_mb: installed ? 940 : null,
            installed,
            can_install: true,
            install_blocked_reason: null,
          },
        ],
        installAddon: async () => {
          installed = true;
          return {
            pack: {
              id: 'ml_suite',
              title: 'Optional AI & UMAP Pack',
              summary: 'Adds UMAP plus neural models.',
              details: 'Optional pack.',
              unlocks: ['UMAP 2D & 3D manifold projection'],
              packages: ['umap-learn>=0.5.6'],
              download_size_mb: 220,
              disk_size_mb: 950,
              download_size_label: '~220 MB download',
              disk_size_label: '940 MB installed',
              installed_size_mb: 940,
              installed: true,
              can_install: true,
              install_blocked_reason: null,
            },
            installed_now: true,
            message: 'Optional AI & UMAP Pack installed and activated (940 MB installed).',
          };
        },
        projectEmbeddingSpace: async (_spaceId, body) => ({
          space: SAMPLE_SPACE,
          method: body.method ?? 'pca',
          dimensions: body.dimensions ?? 2,
          points: [
            {
              index: 0,
              label: 'Polars DataFrame',
              snippet: 'Polars DataFrame',
              x: 0.42,
              y: -0.18,
              z: null,
              cluster: 0,
              metadata: { category: 'Data Engineering' },
            },
          ],
          clusters: [{ cluster_id: 0, count: 1, percentage: 100 }],
          explained_variance_ratio: null,
          total_points: 18,
          filtered_points: 18,
          effective_params: {},
        }),
      },
      'desktop'
    );

    render(<EmbeddingExplorer isDark={true} />);

    const umapBtn = await screen.findByRole('button', { name: /UMAP/i });
    expect(umapBtn).toBeDisabled();

    const downloadBtn = await screen.findByRole('button', { name: /Download & Install/i });
    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /UMAP/i })).not.toBeDisabled();
      expect(screen.getByText(/installed and activated/i)).toBeInTheDocument();
    });
  });
});
