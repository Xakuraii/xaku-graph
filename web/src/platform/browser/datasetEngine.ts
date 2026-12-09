import {
  CategoryCount,
  ColumnDetail,
  ColumnDistribution,
  ColumnQualityMetric,
  CorrelationMatrixResponse,
  CorrelationMethod,
  DatasetDeleteResponse,
  DatasetDistributionsResponse,
  DatasetInspectionResponse,
  DatasetListResponse,
  DatasetQualityResponse,
  DatasetRowsQuery,
  DatasetRowsResponse,
  DatasetSummary,
} from '../../types/api';
import { computeClient } from '../../workers/computeClient';
import { browserStorage } from '../storage/browserStorage';
import {
  inferColumnDtypes,
  parseBrowserDatasetFile,
  parseCsvText,
} from './parsers';
import { SAMPLE_DATASET_ID, SAMPLE_IRIS_CSV_TEXT } from './sampleFixtures';

export interface StoredBrowserDataset {
  id: string;
  name: string;
  source_format: string;
  file_size_bytes: number;
  created_at: string;
  columns: string[];
  dtypes: Record<string, 'Float64' | 'Int64' | 'Boolean' | 'String'>;
  rows: Record<string, unknown>[];
  is_sample: boolean;
}

const MAX_PREVIEW_ROWS = 100;

function estimateMemoryBytes(rows: Record<string, unknown>[], columns: string[]): number {
  return Math.max(128, rows.length * columns.length * 16);
}

function isNumericDtype(dtype: string): boolean {
  return dtype === 'Float64' || dtype === 'Int64';
}

function getNumericColumnFloat64(
  rows: Record<string, unknown>[],
  col: string
): Float64Array {
  const arr = new Float64Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const v = rows[i][col];
    arr[i] = typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN;
  }
  return arr;
}

function getSampleDatasetRecord(): StoredBrowserDataset {
  const parsed = parseCsvText(SAMPLE_IRIS_CSV_TEXT);
  return {
    id: SAMPLE_DATASET_ID,
    name: 'Iris Benchmark Sample (30 samples)',
    source_format: 'csv',
    file_size_bytes: SAMPLE_IRIS_CSV_TEXT.length,
    created_at: '2026-11-21T07:00:00Z',
    columns: parsed.columns,
    dtypes: inferColumnDtypes(parsed.columns, parsed.rows),
    rows: parsed.rows,
    is_sample: true,
  };
}

function toSummary(ds: StoredBrowserDataset): DatasetSummary {
  return {
    id: ds.id,
    name: ds.name,
    row_count: ds.rows.length,
    column_count: ds.columns.length,
    columns: ds.columns,
    memory_bytes: estimateMemoryBytes(ds.rows, ds.columns),
    is_sample: ds.is_sample,
    source_format: ds.source_format,
    file_size_bytes: ds.file_size_bytes,
    created_at: ds.created_at,
  };
}

export async function loadBrowserDataset(datasetId: string): Promise<StoredBrowserDataset> {
  if (datasetId === SAMPLE_DATASET_ID) {
    return getSampleDatasetRecord();
  }
  const stored = await browserStorage.getItem<StoredBrowserDataset>('datasets', datasetId);
  if (!stored) {
    throw new Error(`Dataset '${datasetId}' not found.`);
  }
  return stored;
}

export async function inspectBrowserDataset(
  ds: StoredBrowserDataset,
  signal?: AbortSignal
): Promise<DatasetInspectionResponse> {
  const rowCount = ds.rows.length;
  const colDetails: ColumnDetail[] = [];

  for (const col of ds.columns) {
    const dtype = ds.dtypes[col] ?? 'String';
    let nullCount = 0;
    const uniqueSet = new Set<string>();
    for (const row of ds.rows) {
      const val = row[col];
      if (val === null || val === undefined || (typeof val === 'number' && !Number.isFinite(val))) {
        nullCount += 1;
      } else {
        uniqueSet.add(String(val));
      }
    }
    const nullPct = rowCount > 0 ? Math.round((nullCount / rowCount) * 10000) / 100 : 0;

    if (isNumericDtype(dtype)) {
      const arr = getNumericColumnFloat64(ds.rows, col);
      const prof = await computeClient.numericProfile(arr, 15, signal);
      colDetails.push({
        name: col,
        dtype,
        null_count: nullCount,
        null_percentage: nullPct,
        unique_count: uniqueSet.size,
        min_value: prof.min_value,
        max_value: prof.max_value,
        mean_value: prof.mean_value,
        median_value: prof.median_value,
        std_value: prof.std_value,
        q1_value: prof.q1_value,
        q3_value: prof.q3_value,
      });
    } else {
      colDetails.push({
        name: col,
        dtype,
        null_count: nullCount,
        null_percentage: nullPct,
        unique_count: uniqueSet.size,
        min_value: null,
        max_value: null,
        mean_value: null,
        median_value: null,
        std_value: null,
        q1_value: null,
        q3_value: null,
      });
    }
  }

  return {
    summary: toSummary(ds),
    columns: colDetails,
    preview_rows: ds.rows.slice(0, MAX_PREVIEW_ROWS),
    metadata: { row_preview_limit: MAX_PREVIEW_ROWS, execution_mode: 'browser' },
  };
}

export const browserDatasetEngine = {
  async listDatasets(): Promise<DatasetListResponse> {
    const sample = getSampleDatasetRecord();
    const userDs = await browserStorage.listItems<StoredBrowserDataset>('datasets');
    userDs.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const summaries = [toSummary(sample), ...userDs.map(toSummary)];
    return { datasets: summaries, total: summaries.length };
  },

  async getSampleDataset(signal?: AbortSignal): Promise<DatasetInspectionResponse> {
    return inspectBrowserDataset(getSampleDatasetRecord(), signal);
  },

  async getDataset(datasetId: string, signal?: AbortSignal): Promise<DatasetInspectionResponse> {
    const ds = await loadBrowserDataset(datasetId);
    return inspectBrowserDataset(ds, signal);
  },

  async uploadDataset(
    file: File,
    name?: string,
    signal?: AbortSignal
  ): Promise<DatasetInspectionResponse> {
    const parsed = await parseBrowserDatasetFile(file);
    const id = `ds-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`;
    const resolvedName = name?.trim() || file.name;
    const record: StoredBrowserDataset = {
      id,
      name: resolvedName,
      source_format: parsed.format,
      file_size_bytes: file.size,
      created_at: new Date().toISOString(),
      columns: parsed.columns,
      dtypes: parsed.dtypes,
      rows: parsed.rows,
      is_sample: false,
    };
    await browserStorage.putItem('datasets', record);
    return inspectBrowserDataset(record, signal);
  },

  async deleteDataset(datasetId: string): Promise<DatasetDeleteResponse> {
    if (datasetId === SAMPLE_DATASET_ID) {
      throw new Error('Cannot delete the built-in sample dataset.');
    }
    const existing = await browserStorage.getItem<StoredBrowserDataset>('datasets', datasetId);
    if (!existing) {
      throw new Error(`Dataset '${datasetId}' not found.`);
    }
    await browserStorage.deleteItem('datasets', datasetId);
    return {
      id: datasetId,
      deleted: true,
      message: `Dataset '${existing.name}' deleted successfully.`,
    };
  },

  async queryDatasetRows(
    datasetId: string,
    query: DatasetRowsQuery = {}
  ): Promise<DatasetRowsResponse> {
    const ds = await loadBrowserDataset(datasetId);
    let filtered = ds.rows;

    if (query.filter_col) {
      if (!ds.columns.includes(query.filter_col)) {
        throw new Error(`Filter column '${query.filter_col}' does not exist in dataset.`);
      }
      if (query.filter_value) {
        const needle = query.filter_value.trim().toLowerCase();
        filtered = filtered.filter((r) => {
          const val = r[query.filter_col!];
          return val !== null && val !== undefined && String(val).toLowerCase().includes(needle);
        });
      }
    }

    if (query.search && query.search.trim() !== '') {
      const needle = query.search.trim().toLowerCase();
      filtered = filtered.filter((r) =>
        ds.columns.some((col) => {
          const val = r[col];
          return val !== null && val !== undefined && String(val).toLowerCase().includes(needle);
        })
      );
    }

    if (query.sort_by) {
      if (!ds.columns.includes(query.sort_by)) {
        throw new Error(`Sort column '${query.sort_by}' does not exist in dataset.`);
      }
      const sortCol = query.sort_by;
      const desc = Boolean(query.sort_desc);
      filtered = [...filtered].sort((a, b) => {
        const va = a[sortCol];
        const vb = b[sortCol];
        if (va === null || va === undefined) return 1;
        if (vb === null || vb === undefined) return -1;
        let cmp = 0;
        if (typeof va === 'number' && typeof vb === 'number') {
          cmp = va - vb;
        } else {
          cmp = String(va).localeCompare(String(vb));
        }
        return desc ? -cmp : cmp;
      });
    }

    const offset = Math.max(0, query.offset ?? 0);
    const limit = Math.max(1, Math.min(query.limit ?? 50, 500));

    return {
      dataset_id: datasetId,
      total_rows: ds.rows.length,
      filtered_rows: filtered.length,
      offset,
      limit,
      columns: ds.columns,
      rows: filtered.slice(offset, offset + limit),
    };
  },

  async getDatasetDistributions(
    datasetId: string,
    bins = 15,
    signal?: AbortSignal
  ): Promise<DatasetDistributionsResponse> {
    const ds = await loadBrowserDataset(datasetId);
    const effBins = Math.max(2, Math.min(bins, 100));
    const distributions: ColumnDistribution[] = [];

    for (const col of ds.columns) {
      const dtype = ds.dtypes[col] ?? 'String';
      if (isNumericDtype(dtype)) {
        const arr = getNumericColumnFloat64(ds.rows, col);
        const prof = await computeClient.numericProfile(arr, effBins, signal);
        distributions.push({
          column: col,
          dtype,
          kind: 'numeric',
          total_count: ds.rows.length,
          non_null_count: prof.non_null_count,
          histogram: prof.histogram,
          boxplot: prof.boxplot,
        });
      } else {
        const counts = new Map<string, number>();
        let nonNullCount = 0;
        for (const r of ds.rows) {
          const val = r[col];
          if (val !== null && val !== undefined) {
            nonNullCount += 1;
            const key = String(val);
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
        }
        const categories: CategoryCount[] = Array.from(counts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 15)
          .map(([value, count]) => ({
            value,
            count,
            percentage: nonNullCount > 0 ? Math.round((count / nonNullCount) * 10000) / 100 : 0,
          }));
        distributions.push({
          column: col,
          dtype,
          kind: 'categorical',
          total_count: ds.rows.length,
          non_null_count: nonNullCount,
          categories,
        });
      }
    }

    return { dataset_id: datasetId, bins: effBins, distributions };
  },

  async getDatasetQuality(datasetId: string, signal?: AbortSignal): Promise<DatasetQualityResponse> {
    const ds = await loadBrowserDataset(datasetId);
    const rowCount = ds.rows.length;
    const colCount = ds.columns.length;
    const totalCells = rowCount * colCount;
    let totalMissing = 0;
    const colMetrics: ColumnQualityMetric[] = [];

    for (const col of ds.columns) {
      const dtype = ds.dtypes[col] ?? 'String';
      let nullCount = 0;
      const nonNullUnique = new Set<string>();
      for (const r of ds.rows) {
        const v = r[col];
        if (v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v))) {
          nullCount += 1;
        } else {
          nonNullUnique.add(String(v));
        }
      }
      totalMissing += nullCount;
      const nullPct = rowCount > 0 ? Math.round((nullCount / rowCount) * 10000) / 100 : 0;
      const uniqueCount = nonNullUnique.size + (nullCount > 0 ? 1 : 0);
      const isConstant = nonNullUnique.size <= 1;

      let iqrOut = 0;
      let zOut = 0;
      let outPct = 0;
      if (isNumericDtype(dtype)) {
        const arr = getNumericColumnFloat64(ds.rows, col);
        const prof = await computeClient.numericProfile(arr, 15, signal);
        iqrOut = prof.iqr_outlier_count;
        zOut = prof.zscore_outlier_count;
        outPct =
          prof.non_null_count > 0 ? Math.round((iqrOut / prof.non_null_count) * 10000) / 100 : 0;
      }

      colMetrics.push({
        column: col,
        dtype,
        null_count: nullCount,
        null_percentage: nullPct,
        unique_count: uniqueCount,
        is_constant: isConstant,
        iqr_outlier_count: iqrOut,
        zscore_outlier_count: zOut,
        outlier_percentage: outPct,
      });
    }

    const rowHashes = new Set<string>();
    for (const r of ds.rows) {
      rowHashes.add(JSON.stringify(ds.columns.map((c) => r[c] ?? null)));
    }
    const duplicateRowCount = Math.max(0, rowCount - rowHashes.size);
    const completeness =
      totalCells > 0 ? Math.round(((totalCells - totalMissing) / totalCells) * 10000) / 100 : 100;

    return {
      dataset_id: datasetId,
      row_count: rowCount,
      column_count: colCount,
      total_cells: totalCells,
      total_missing_cells: totalMissing,
      completeness_percentage: completeness,
      duplicate_row_count: duplicateRowCount,
      columns: colMetrics,
    };
  },

  async getDatasetCorrelations(
    datasetId: string,
    method: CorrelationMethod = 'pearson',
    signal?: AbortSignal
  ): Promise<CorrelationMatrixResponse> {
    const ds = await loadBrowserDataset(datasetId);
    const numericCols = ds.columns.filter((c) => isNumericDtype(ds.dtypes[c] ?? 'String'));
    if (numericCols.length === 0) {
      return { dataset_id: datasetId, method, columns: [], matrix: [] };
    }
    const nRows = ds.rows.length;
    const flat = new Float64Array(numericCols.length * nRows);
    for (let c = 0; c < numericCols.length; c++) {
      const colData = getNumericColumnFloat64(ds.rows, numericCols[c]);
      flat.set(colData, c * nRows);
    }
    const matrix = await computeClient.correlationMatrix(
      flat,
      numericCols.length,
      nRows,
      method,
      signal
    );
    return {
      dataset_id: datasetId,
      method,
      columns: numericCols,
      matrix,
    };
  },
};
