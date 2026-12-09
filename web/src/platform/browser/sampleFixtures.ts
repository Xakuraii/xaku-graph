import { MlRunDetail } from '../../types/api';

export const SAMPLE_DATASET_ID = 'sample-iris-dataset';
export const SAMPLE_EMBEDDING_SPACE_ID = 'sample-ai-concepts-embeddings';
export const SAMPLE_RAG_COLLECTION_ID = 'sample-xakugraph-rag-docs';
export const SAMPLE_IRIS_RUN_ID = 'sample-ml-iris-classification';
export const SAMPLE_DIABETES_RUN_ID = 'sample-ml-diabetes-regression';

export const SAMPLE_IRIS_CSV_TEXT = `sepal_length,sepal_width,petal_length,petal_width,species
5.1,3.5,1.4,0.2,setosa
4.9,3.0,1.4,0.2,setosa
4.7,3.2,1.3,0.2,setosa
4.6,3.1,1.5,0.2,setosa
5.0,3.6,1.4,0.2,setosa
5.4,3.9,1.7,0.4,setosa
4.6,3.4,1.4,0.3,setosa
5.0,3.4,1.5,0.2,setosa
4.4,2.9,1.4,0.2,setosa
4.9,3.1,1.5,0.1,setosa
7.0,3.2,4.7,1.4,versicolor
6.4,3.2,4.5,1.5,versicolor
6.9,3.1,4.9,1.5,versicolor
5.5,2.3,4.0,1.3,versicolor
6.5,2.8,4.6,1.5,versicolor
5.7,2.8,4.5,1.3,versicolor
6.3,3.3,4.7,1.6,versicolor
4.9,2.4,3.3,1.0,versicolor
6.6,2.9,4.6,1.3,versicolor
5.2,2.7,3.9,1.4,versicolor
6.3,3.3,6.0,2.5,virginica
5.8,2.7,5.1,1.9,virginica
7.1,3.0,5.9,2.1,virginica
6.3,2.9,5.6,1.8,virginica
6.5,3.0,5.8,2.2,virginica
7.6,3.0,6.6,2.1,virginica
4.9,2.5,4.5,1.7,virginica
7.3,2.9,6.3,1.8,virginica
6.7,2.5,5.8,1.8,virginica
7.2,3.6,6.1,2.5,virginica`;

export const SAMPLE_AI_CONCEPTS: Array<{
  label: string;
  text: string;
  metadata: Record<string, string>;
}> = [
  {
    label: 'Polars DataFrame',
    text: 'Polars is a fast columnar DataFrame engine built in Rust for tabular analytics and Parquet files.',
    metadata: { category: 'Data Engineering', level: 'Intermediate' },
  },
  {
    label: 'Apache Parquet',
    text: 'Apache Parquet stores columnar tabular datasets efficiently with compression and schema metadata.',
    metadata: { category: 'Data Engineering', level: 'Beginner' },
  },
  {
    label: 'Outlier Detection',
    text: 'Interquartile range fences and Z-scores detect extreme anomalous values in numeric columns.',
    metadata: { category: 'Data Engineering', level: 'Beginner' },
  },
  {
    label: 'Missing Value Audit',
    text: 'Data quality checks measure null percentages, completeness ratios, and duplicate rows before training.',
    metadata: { category: 'Data Engineering', level: 'Beginner' },
  },
  {
    label: 'Correlation Heatmap',
    text: 'Pearson linear correlation and Spearman rank correlation quantify relationships between numeric features.',
    metadata: { category: 'Data Engineering', level: 'Intermediate' },
  },
  {
    label: 'Feature Normalization',
    text: 'Standard scaling and min-max normalization align numeric tabular feature ranges prior to modeling.',
    metadata: { category: 'Data Engineering', level: 'Beginner' },
  },
  {
    label: 'Transformer Attention',
    text: 'Self-attention neural networks weigh token relationships across sequences using query key value projections.',
    metadata: { category: 'Machine Learning', level: 'Advanced' },
  },
  {
    label: 'Gradient Descent',
    text: 'Stochastic gradient descent iteratively updates neural network weights to minimize training loss.',
    metadata: { category: 'Machine Learning', level: 'Beginner' },
  },
  {
    label: 'Confusion Matrix',
    text: 'Classification evaluation tracks true positives, false positives, precision, recall, and F1 score.',
    metadata: { category: 'Machine Learning', level: 'Intermediate' },
  },
  {
    label: 'Cross-Entropy Loss',
    text: 'Cross-entropy loss measures divergence between predicted class probabilities and ground truth labels.',
    metadata: { category: 'Machine Learning', level: 'Intermediate' },
  },
  {
    label: 'Principal Component Analysis',
    text: 'PCA projects high-dimensional numerical features onto orthogonal axes capturing maximum variance.',
    metadata: { category: 'Machine Learning', level: 'Intermediate' },
  },
  {
    label: 'K-Means Clustering',
    text: 'Unsupervised K-Means partitions high-dimensional vector representations into k centroid clusters.',
    metadata: { category: 'Machine Learning', level: 'Beginner' },
  },
  {
    label: 'Cosine Similarity',
    text: 'Cosine similarity measures the angle between two high-dimensional embedding vectors via dot product.',
    metadata: { category: 'RAG & Vectors', level: 'Beginner' },
  },
  {
    label: 'Document Chunking',
    text: 'RAG pipelines split long documents into overlapping text chunks with source metadata for retrieval.',
    metadata: { category: 'RAG & Vectors', level: 'Intermediate' },
  },
  {
    label: 'Vector Database Index',
    text: 'ChromaDB and Qdrant index dense embedding vectors for fast approximate nearest neighbor similarity search.',
    metadata: { category: 'RAG & Vectors', level: 'Intermediate' },
  },
  {
    label: 'Retrieval Ranking',
    text: 'Semantic retrieval ranks candidate document chunks by cosine similarity score against the query vector.',
    metadata: { category: 'RAG & Vectors', level: 'Intermediate' },
  },
  {
    label: 'Dense Text Embeddings',
    text: 'Sentence transformer encoders map natural language sentences into dense semantic vector spaces.',
    metadata: { category: 'RAG & Vectors', level: 'Intermediate' },
  },
  {
    label: 'Euclidean L2 Distance',
    text: 'Euclidean distance computes straight-line geometric distance between original high-dimensional vectors.',
    metadata: { category: 'RAG & Vectors', level: 'Beginner' },
  },
];

export const SAMPLE_RAG_DOCUMENTS = [
  {
    doc_id: 'doc-architecture',
    title: 'XakuGraph Local-First Architecture',
    source: 'docs/architecture/overview.md',
    metadata: { topic: 'Architecture', audience: 'Engineers' },
    content:
      'XakuGraph is a local-first Data and AI Visualization Studio engineered around strict privacy boundaries. All dataset parsing, embedding generation, and vector database inspections run locally without mandatory cloud uploads. Both the browser WebAssembly edition and the Tauri 2 desktop shell share one unified React frontend and portable Rust computational core.',
  },
  {
    doc_id: 'doc-polars-datasets',
    title: 'Polars Dataset Profiling & Quality Checks',
    source: 'docs/api/datasets.md',
    metadata: { topic: 'Datasets', audience: 'Data Scientists' },
    content:
      'Dataset ingestion in XakuGraph supports CSV, JSON, JSONL, Parquet, and Excel XLSX files via an extensible loader registry. Uploaded tabular files are validated against size limits and inspected locally. Statistical quality checks compute completeness percentages, missing value counts per column, exact duplicate row counts, and both IQR fence and Z-score outlier flags.',
  },
  {
    doc_id: 'doc-embeddings-projections',
    title: 'Embedding Spaces & Dimensionality Reduction',
    source: 'docs/decisions/ADR-0004',
    metadata: { topic: 'Embeddings', audience: 'ML Engineers' },
    content:
      'Embedding adapters strictly isolate text and image modalities so incompatible encoders cannot be mixed silently. PCA, t-SNE, and optional UMAP algorithms project vectors into 2D or 3D coordinates solely for visual inspection. K-Means clustering and point nearest-neighbor ranking always operate on the original high-dimensional vectors.',
  },
  {
    doc_id: 'doc-vector-similarity',
    title: 'Vector Similarity & Distance Metrics',
    source: 'docs/api/vectors.md',
    metadata: { topic: 'Vectors', audience: 'Researchers' },
    content:
      'Cosine similarity measures the cosine of the angle between two non-zero vectors using their dot product divided by the product of their L2 norms. Euclidean L2 distance measures straight-line geometric separation between coordinates, while Manhattan L1 distance sums absolute component differences. The xakugraph-core Rust and WASM crates guarantee deterministic math.',
  },
  {
    doc_id: 'doc-rag-debugging',
    title: 'RAG Pipeline Debugging & Read-Only Connectors',
    source: 'docs/api/rag.md',
    metadata: { topic: 'RAG', audience: 'RAG Developers' },
    content:
      'Debugging Retrieval-Augmented Generation pipelines requires inspecting raw source documents, chunk boundaries, chunk overlap, metadata tags, and underlying embedding vectors. XakuGraph connects to ChromaDB and Qdrant vector databases in strictly read-only mode or inspects exported RAG vector artifacts locally in the browser.',
  },
];

export const SAMPLE_IRIS_ML_RUN: MlRunDetail = {
  id: SAMPLE_IRIS_RUN_ID,
  name: 'Iris Classification Benchmark (Random Forest)',
  task_type: 'classification',
  algorithm: 'random_forest',
  source: 'sample',
  dataset_id: SAMPLE_DATASET_ID,
  target_column: 'species',
  sample_count: 150,
  train_count: 105,
  val_count: 45,
  primary_metric_name: 'accuracy',
  primary_metric_value: 0.933333,
  is_sample: true,
  created_at: '2026-11-21T07:00:00Z',
  feature_columns: ['sepal_length', 'sepal_width', 'petal_length', 'petal_width'],
  hyperparameters: { n_estimators: 50, max_depth: 6, random_state: 42 },
  training_history: [
    { step: 1, label: '5 trees', train_loss: 0.34, val_loss: 0.41, train_score: 0.9143, val_score: 0.8889 },
    { step: 2, label: '10 trees', train_loss: 0.25, val_loss: 0.32, train_score: 0.9429, val_score: 0.9111 },
    { step: 3, label: '15 trees', train_loss: 0.19, val_loss: 0.27, train_score: 0.9619, val_score: 0.9111 },
    { step: 4, label: '25 trees', train_loss: 0.14, val_loss: 0.23, train_score: 0.9714, val_score: 0.9333 },
    { step: 5, label: '35 trees', train_loss: 0.11, val_loss: 0.21, train_score: 0.9810, val_score: 0.9333 },
    { step: 6, label: '50 trees', train_loss: 0.09, val_loss: 0.19, train_score: 0.9810, val_score: 0.9333 },
  ],
  classification: {
    accuracy: 0.933333,
    precision_macro: 0.934524,
    recall_macro: 0.933333,
    f1_macro: 0.933259,
    precision_weighted: 0.934524,
    recall_weighted: 0.933333,
    f1_weighted: 0.933259,
    per_class: [
      { label: 'setosa', precision: 1.0, recall: 1.0, f1_score: 1.0, support: 15 },
      { label: 'versicolor', precision: 0.875, recall: 0.933333, f1_score: 0.903226, support: 15 },
      { label: 'virginica', precision: 0.928571, recall: 0.866667, f1_score: 0.896552, support: 15 },
    ],
    confusion_matrix: {
      labels: ['setosa', 'versicolor', 'virginica'],
      matrix: [
        [15, 0, 0],
        [0, 14, 1],
        [0, 2, 13],
      ],
      normalized_matrix: [
        [1.0, 0.0, 0.0],
        [0.0, 0.9333, 0.0667],
        [0.0, 0.1333, 0.8667],
      ],
    },
  },
  regression: null,
  feature_importances: [
    { feature: 'petal_length', importance: 0.442, permutation_importance: 0.264, std: 0.038 },
    { feature: 'petal_width', importance: 0.408, permutation_importance: 0.231, std: 0.031 },
    { feature: 'sepal_length', importance: 0.105, permutation_importance: 0.042, std: 0.015 },
    { feature: 'sepal_width', importance: 0.045, permutation_importance: 0.011, std: 0.008 },
  ],
  predictions: [
    { index: 0, actual: 'setosa', predicted: 'setosa', is_correct: true, confidence: 0.98, features: { sepal_length: 5.1, sepal_width: 3.5, petal_length: 1.4, petal_width: 0.2 } },
    { index: 1, actual: 'versicolor', predicted: 'versicolor', is_correct: true, confidence: 0.91, features: { sepal_length: 6.4, sepal_width: 3.2, petal_length: 4.5, petal_width: 1.5 } },
    { index: 2, actual: 'virginica', predicted: 'versicolor', is_correct: false, confidence: 0.56, features: { sepal_length: 6.0, sepal_width: 2.7, petal_length: 5.1, petal_width: 1.6 } },
    { index: 3, actual: 'virginica', predicted: 'virginica', is_correct: true, confidence: 0.94, features: { sepal_length: 6.9, sepal_width: 3.1, petal_length: 5.9, petal_width: 2.1 } },
    { index: 4, actual: 'versicolor', predicted: 'virginica', is_correct: false, confidence: 0.52, features: { sepal_length: 6.3, sepal_width: 2.5, petal_length: 4.9, petal_width: 1.5 } },
  ],
};

export const SAMPLE_DIABETES_ML_RUN: MlRunDetail = {
  id: SAMPLE_DIABETES_RUN_ID,
  name: 'Diabetes Progression Regression (Gradient Boosting)',
  task_type: 'regression',
  algorithm: 'gradient_boosting',
  source: 'sample',
  dataset_id: null,
  target_column: 'disease_progression',
  sample_count: 442,
  train_count: 331,
  val_count: 111,
  primary_metric_name: 'r2',
  primary_metric_value: 0.4682,
  is_sample: true,
  created_at: '2026-11-21T07:00:00Z',
  feature_columns: ['bmi', 'bp', 's5', 's1', 's2', 's3', 's4', 's6', 'age', 'sex'],
  hyperparameters: { n_estimators: 50, learning_rate: 0.08, max_depth: 3, random_state: 42 },
  training_history: [
    { step: 1, label: 'Stage 5', train_loss: 4120.5, val_loss: 4410.2, train_score: 0.304, val_score: 0.251 },
    { step: 2, label: 'Stage 15', train_loss: 2890.1, val_loss: 3580.4, train_score: 0.512, val_score: 0.392 },
    { step: 3, label: 'Stage 25', train_loss: 2210.4, val_loss: 3250.8, train_score: 0.627, val_score: 0.448 },
    { step: 4, label: 'Stage 40', train_loss: 1690.0, val_loss: 3145.6, train_score: 0.715, val_score: 0.466 },
    { step: 5, label: 'Stage 50', train_loss: 1465.2, val_loss: 3132.1, train_score: 0.753, val_score: 0.4682 },
  ],
  classification: null,
  regression: {
    mae: 44.12,
    mse: 3132.1,
    rmse: 55.965,
    r2: 0.4682,
    explained_variance: 0.471,
    max_error: 148.6,
  },
  feature_importances: [
    { feature: 'bmi', importance: 0.354, permutation_importance: 0.241, std: 0.029 },
    { feature: 's5', importance: 0.298, permutation_importance: 0.194, std: 0.024 },
    { feature: 'bp', importance: 0.141, permutation_importance: 0.068, std: 0.014 },
    { feature: 's6', importance: 0.089, permutation_importance: 0.032, std: 0.011 },
  ],
  predictions: [
    { index: 0, actual: 219, predicted: 194.2, residual: 24.8, abs_error: 24.8, features: { bmi: 0.061, bp: 0.022, s5: 0.048 } },
    { index: 1, actual: 70, predicted: 95.6, residual: -25.6, abs_error: 25.6, features: { bmi: -0.051, bp: -0.026, s5: -0.041 } },
    { index: 2, actual: 202, predicted: 188.4, residual: 13.6, abs_error: 13.6, features: { bmi: 0.044, bp: -0.005, s5: 0.029 } },
    { index: 3, actual: 280, predicted: 236.1, residual: 43.9, abs_error: 43.9, features: { bmi: 0.085, bp: 0.056, s5: 0.061 } },
  ],
};
