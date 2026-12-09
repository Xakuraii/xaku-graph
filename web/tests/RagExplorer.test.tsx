import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { RagExplorer } from '../src/features/rag/RagExplorer';
import { engineManager } from '../src/platform/engineManager';
import { installMockEngine } from './helpers/mockEngine';

const SAMPLE_COLLECTION = {
  id: 'sample-xakugraph-rag-docs',
  name: 'XakuGraph Knowledge Base Sample (5 Docs)',
  connector_type: 'local_rag' as const,
  document_count: 5,
  chunk_count: 10,
  dimension: 128,
  model_id: 'local-text-hash-128',
  read_only: true,
  is_sample: true,
  metadata_keys: ['topic', 'source'],
};

describe('RagExplorer Stage 3', () => {
  beforeEach(() => {
    installMockEngine({
      listRagConnectors: async () => [
        {
          connector_type: 'local_rag',
          name: 'Local RAG Store',
          description: 'Built-in',
          available: true,
          read_only: true,
          connection_fields: [],
        },
        {
          connector_type: 'chromadb',
          name: 'ChromaDB (Read-Only)',
          description: 'Chroma',
          available: false,
          read_only: true,
          connection_fields: ['path', 'host'],
          install_hint: 'Use XakuGraph Desktop',
        },
      ],
      listRagCollections: async () => ({ collections: [SAMPLE_COLLECTION], total: 1 }),
      listEmbeddingModels: async () => [
        {
          model_id: 'local-text-hash-128',
          name: 'Local Hash N-Gram Text (128D)',
          modality: 'text',
          dimensions: 128,
          description: 'Local',
          available: true,
          is_local_lightweight: true,
        },
      ],
      inspectRagCollection: async () => ({
        collection: SAMPLE_COLLECTION,
        documents: [
          {
            doc_id: 'doc-rag-debugging',
            title: 'RAG Pipeline Debugging & Read-Only Connectors',
            source: 'docs/architecture/overview.md',
            chunk_count: 2,
            total_chars: 420,
            metadata: { topic: 'RAG' },
          },
        ],
        chunks: [
          {
            chunk_id: 'doc-rag-debugging::c0',
            doc_id: 'doc-rag-debugging',
            doc_title: 'RAG Pipeline Debugging & Read-Only Connectors',
            chunk_index: 0,
            content: 'XakuGraph connects to ChromaDB and Qdrant in strictly read-only mode.',
            char_count: 71,
            char_start: 0,
            char_end: 71,
            metadata: { topic: 'RAG', source: 'docs/architecture/overview.md' },
            embedding_dimension: 128,
            embedding_norm: 1.0,
            embedding_preview: [0.12, -0.05, 0.09],
          },
        ],
        total_chunks: 1,
        offset: 0,
        limit: 100,
      }),
      createRagSandbox: async () => ({
        ...SAMPLE_COLLECTION,
        id: 'rag-custom1',
        name: 'Custom RAG Chunk Sandbox',
        is_sample: false,
        read_only: false,
      }),
      searchRag: async () => ({
        collection_id: 'sample-xakugraph-rag-docs',
        query: 'How do ChromaDB and Qdrant read-only connectors inspect RAG chunks?',
        model_id: 'local-text-hash-128',
        metric: 'cosine_similarity',
        query_vector_dimension: 128,
        query_vector_preview: [0.21, -0.08, 0.15, 0.04, -0.11, 0.07],
        total_candidates: 10,
        similarity_basis: 'original_high_dimensional_vectors',
        results: [
          {
            rank: 1,
            chunk_id: 'doc-rag-debugging::c0',
            doc_id: 'doc-rag-debugging',
            doc_title: 'RAG Pipeline Debugging & Read-Only Connectors',
            chunk_index: 0,
            content: 'XakuGraph connects to ChromaDB and Qdrant in strictly read-only mode.',
            score: 0.9125,
            cosine_similarity: 0.9125,
            euclidean_distance: 0.4183,
            dot_product: 0.9125,
            metadata: { topic: 'RAG' },
            embedding_preview: [0.12, -0.05, 0.09],
          },
        ],
      }),
      compareRag: async () => ({
        query: 'How do ChromaDB and Qdrant read-only connectors inspect RAG chunks?',
        run_a: {
          collection_id: 'sample-xakugraph-rag-docs',
          query: 'How do ChromaDB and Qdrant read-only connectors inspect RAG chunks?',
          metric: 'cosine_similarity',
          model_id: 'local-text-hash-128',
          query_vector_dimension: 128,
          query_vector_preview: [0.21, -0.08, 0.15, 0.04, -0.11, 0.07],
          total_candidates: 10,
          similarity_basis: 'original_high_dimensional_vectors',
          results: [
            {
              rank: 1,
              chunk_id: 'doc-rag-debugging::c0',
              doc_id: 'doc-rag-debugging',
              doc_title: 'RAG Pipeline Debugging & Read-Only Connectors',
              chunk_index: 0,
              content: 'XakuGraph connects to ChromaDB and Qdrant in strictly read-only mode.',
              score: 0.9125,
              cosine_similarity: 0.9125,
              euclidean_distance: 0.4183,
              dot_product: 0.9125,
              metadata: { topic: 'RAG' },
              embedding_preview: [0.12, -0.05, 0.09],
            },
          ],
        },
        run_b: {
          collection_id: 'sample-xakugraph-rag-docs',
          query: 'How do ChromaDB and Qdrant read-only connectors inspect RAG chunks?',
          metric: 'euclidean_distance',
          model_id: 'local-text-hash-128',
          query_vector_dimension: 128,
          query_vector_preview: [0.21, -0.08, 0.15, 0.04, -0.11, 0.07],
          total_candidates: 10,
          similarity_basis: 'original_high_dimensional_vectors',
          results: [
            {
              rank: 1,
              chunk_id: 'doc-rag-debugging::c0',
              doc_id: 'doc-rag-debugging',
              doc_title: 'RAG Pipeline Debugging & Read-Only Connectors',
              chunk_index: 0,
              content: 'XakuGraph connects to ChromaDB and Qdrant in strictly read-only mode.',
              score: 0.4183,
              cosine_similarity: 0.9125,
              euclidean_distance: 0.4183,
              dot_product: 0.9125,
              metadata: { topic: 'RAG' },
              embedding_preview: [0.12, -0.05, 0.09],
            },
            {
              rank: 2,
              chunk_id: 'doc-chunking::c1',
              doc_id: 'doc-chunking',
              doc_title: 'Chunk Size & Overlap Tradeoffs',
              chunk_index: 1,
              content: 'Smaller chunks improve precision while overlap preserves context.',
              score: 0.7211,
              cosine_similarity: 0.74,
              euclidean_distance: 0.7211,
              dot_product: 0.74,
              metadata: { topic: 'Chunking' },
              embedding_preview: [0.1, -0.04, 0.07],
            },
          ],
        },
        overlap_count: 1,
        jaccard_overlap: 0.5,
        comparison_items: [
          {
            chunk_id: 'doc-rag-debugging::c0',
            doc_title: 'RAG Pipeline Debugging & Read-Only Connectors',
            chunk_index: 0,
            status: 'both',
            rank_a: 1,
            rank_b: 1,
            rank_delta: 0,
            score_a: 0.9125,
            score_b: 0.4183,
          },
          {
            chunk_id: 'doc-chunking::c1',
            doc_title: 'Chunk Size & Overlap Tradeoffs',
            chunk_index: 1,
            status: 'only_b',
            rank_a: null,
            rank_b: 2,
            rank_delta: null,
            score_a: null,
            score_b: 0.7211,
          },
        ],
      }),
    });
  });

  afterEach(() => {
    engineManager.resetEngine();
  });

  it('displays sample RAG documents, chunks, metadata, and expands vector preview', async () => {
    render(<RagExplorer isDark={true} />);

    await waitFor(() => {
      expect(screen.getByText('Sample RAG Knowledge Base:')).toBeInTheDocument();
      expect(screen.getByText('Source Documents (1)')).toBeInTheDocument();
      expect(screen.getByText('topic: RAG')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Vector \(128D\)/i }));
    expect(screen.getByText(/L2 Norm: 1/i)).toBeInTheDocument();
  });

  it('opens chunk sandbox builder and external read-only connector drawer', async () => {
    render(<RagExplorer isDark={true} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /New Chunk Sandbox/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Connect Chroma \/ Qdrant/i }));
    expect(screen.getByText('Read-Only External Vector DB Inspector')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /New Chunk Sandbox/i }));
    expect(screen.getByText('Local Document Chunker & Indexing Sandbox')).toBeInTheDocument();
  });

  it('runs retrieval playground search and renders ranking chart & scores', async () => {
    render(<RagExplorer isDark={true} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Retrieval Playground/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Retrieval Playground/i }));
    fireEvent.click(screen.getByRole('button', { name: /Run Retrieval Search/i }));

    await waitFor(() => {
      expect(screen.getByTestId('rag-retrieval-chart')).toBeInTheDocument();
      expect(screen.getByText('Rank #1')).toBeInTheDocument();
      expect(screen.getByText('cos: 0.9125')).toBeInTheDocument();
    });
  });

  it('runs side-by-side retrieval comparison and displays Jaccard overlap & rank table', async () => {
    render(<RagExplorer isDark={true} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Compare Retrieval/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Compare Retrieval/i }));
    fireEvent.click(screen.getByRole('button', { name: /Compare Retrieval Results/i }));

    await waitFor(() => {
      expect(screen.getByTestId('rag-compare-chart')).toBeInTheDocument();
      expect(screen.getByTestId('rag-overlap-chart')).toBeInTheDocument();
      expect(screen.getByText('50.0%')).toBeInTheDocument();
      expect(screen.getByText('Only B')).toBeInTheDocument();
    });
  });

  it('activates ChromaDB and Qdrant connectors immediately in desktop mode after download', async () => {
    let installed = false;
    installMockEngine(
      {
        listRagConnectors: async () => [
          {
            connector_type: 'local_rag',
            name: 'Local RAG Store',
            description: 'Built-in',
            available: true,
            read_only: true,
            connection_fields: [],
          },
          {
            connector_type: 'chromadb',
            name: 'ChromaDB (Read-Only)',
            description: 'Chroma',
            available: installed,
            read_only: true,
            connection_fields: ['path', 'host'],
            install_hint: 'Optional download',
          },
          {
            connector_type: 'qdrant',
            name: 'Qdrant (Read-Only)',
            description: 'Qdrant',
            available: installed,
            read_only: true,
            connection_fields: ['path', 'host'],
            install_hint: 'Optional download',
          },
        ],
        listRagCollections: async () => ({ collections: [SAMPLE_COLLECTION], total: 1 }),
        listEmbeddingModels: async () => [
          {
            model_id: 'local-text-hash-128',
            name: 'Local Hash N-Gram Text (128D)',
            modality: 'text',
            dimensions: 128,
            description: 'Local',
            available: true,
            is_local_lightweight: true,
          },
        ],
        inspectRagCollection: async () => ({
          collection: SAMPLE_COLLECTION,
          documents: [],
          chunks: [],
          total_chunks: 0,
          offset: 0,
          limit: 100,
        }),
        listAddons: async () => [
          {
            id: 'rag_connectors',
            title: 'Optional Vector DB Connectors Pack',
            summary: 'Adds ChromaDB and Qdrant read-only inspection.',
            details: 'Optional pack.',
            unlocks: ['ChromaDB local & server read-only inspection'],
            packages: ['chromadb>=0.5.0', 'qdrant-client>=1.11.0'],
            download_size_mb: 75,
            disk_size_mb: 220,
            download_size_label: '~75 MB download',
            disk_size_label: installed ? '210 MB installed' : '~220 MB disk space',
            installed_size_mb: installed ? 210 : null,
            installed,
            can_install: true,
            install_blocked_reason: null,
          },
        ],
        installAddon: async () => {
          installed = true;
          return {
            pack: {
              id: 'rag_connectors',
              title: 'Optional Vector DB Connectors Pack',
              summary: 'Adds ChromaDB and Qdrant read-only inspection.',
              details: 'Optional pack.',
              unlocks: ['ChromaDB local & server read-only inspection'],
              packages: ['chromadb>=0.5.0', 'qdrant-client>=1.11.0'],
              download_size_mb: 75,
              disk_size_mb: 220,
              download_size_label: '~75 MB download',
              disk_size_label: '210 MB installed',
              installed_size_mb: 210,
              installed: true,
              can_install: true,
              install_blocked_reason: null,
            },
            installed_now: true,
            message: 'Optional Vector DB Connectors Pack installed and activated (210 MB installed).',
          };
        },
      },
      'desktop'
    );

    render(<RagExplorer isDark={true} />);

    fireEvent.click(await screen.findByRole('button', { name: /Connect Chroma \/ Qdrant/i }));
    expect(screen.getByText('chromadb: click Download above')).toBeInTheDocument();

    const downloadBtn = await screen.findByRole('button', { name: /Download & Install/i });
    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(screen.getByText('chromadb: ready')).toBeInTheDocument();
      expect(screen.getByText('qdrant: ready')).toBeInTheDocument();
      expect(screen.getByText(/installed and activated/i)).toBeInTheDocument();
    });
  });
});
