export const MAX_BROWSER_UPLOAD_MB = 50;
export const MAX_BROWSER_UPLOAD_BYTES = MAX_BROWSER_UPLOAD_MB * 1024 * 1024;
export const ALLOWED_DATASET_EXTENSIONS = ['.csv', '.json', '.jsonl', '.parquet', '.xlsx'] as const;

export interface ParsedTabularDataset {
  format: string;
  columns: string[];
  rows: Record<string, unknown>[];
  dtypes: Record<string, 'Float64' | 'Int64' | 'Boolean' | 'String'>;
}

function sanitizeCell(val: unknown): unknown {
  if (val === undefined || val === null) return null;
  if (typeof val === 'bigint') {
    return Number.isSafeInteger(Number(val)) ? Number(val) : val.toString();
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  return val;
}

function inferCellScalar(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'nan') {
    return null;
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  const num = Number(trimmed);
  if (!Number.isNaN(num) && Number.isFinite(num) && /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(trimmed)) {
    return num;
  }
  return raw;
}

export function parseCsvText(text: string): { columns: string[]; rows: Record<string, unknown>[] } {
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const cleaned = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.length > 1 || row[0] !== '') records.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.length > 1 || row[0] !== '') records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') records.push(row);
  }

  if (records.length === 0) {
    throw new Error('CSV file is empty.');
  }

  const headers = records[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  const outRows: Record<string, unknown>[] = [];
  for (let r = 1; r < records.length; r++) {
    const rec = records[r];
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = c < rec.length ? inferCellScalar(rec[c]) : null;
    }
    outRows.push(obj);
  }
  return { columns: headers, rows: outRows };
}

function parseJsonRecords(rawText: string): Record<string, unknown>[] {
  let parsed: unknown = JSON.parse(rawText);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    for (const key of ['data', 'records', 'rows', 'items']) {
      if (Array.isArray(obj[key])) {
        parsed = obj[key];
        break;
      }
    }
  }

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const colObj = parsed as Record<string, unknown>;
    const keys = Object.keys(colObj);
    if (keys.length > 0 && keys.every((k) => Array.isArray(colObj[k]))) {
      const len = (colObj[keys[0]] as unknown[]).length;
      if (keys.every((k) => (colObj[k] as unknown[]).length === len)) {
        const out: Record<string, unknown>[] = [];
        for (let i = 0; i < len; i++) {
          const item: Record<string, unknown> = {};
          for (const k of keys) {
            item[k] = sanitizeCell((colObj[k] as unknown[])[i]);
          }
          out.push(item);
        }
        return out;
      }
    }
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('JSON dataset contains zero records.');
  }
  return parsed.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('JSON rows must be objects.');
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
      clean[k] = sanitizeCell(v);
    }
    return clean;
  });
}

function parseJsonlRecords(rawText: string): Record<string, unknown>[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    throw new Error('JSONL file contains zero records.');
  }
  return lines.map((line) => {
    const parsed = JSON.parse(line) as Record<string, unknown>;
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed)) {
      clean[k] = sanitizeCell(v);
    }
    return clean;
  });
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '');
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

async function parseXlsxBuffer(buffer: ArrayBuffer): Promise<{ columns: string[]; rows: Record<string, unknown>[] }> {
  const { unzipSync, strFromU8 } = await import('fflate');
  const entries = unzipSync(new Uint8Array(buffer));

  let sharedStrings: string[] = [];
  if (entries['xl/sharedStrings.xml']) {
    const xml = strFromU8(entries['xl/sharedStrings.xml']);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const siNodes = Array.from(doc.getElementsByTagName('si'));
    sharedStrings = siNodes.map((si) =>
      Array.from(si.getElementsByTagName('t'))
        .map((t) => t.textContent ?? '')
        .join('')
    );
  }

  const sheetKey =
    Object.keys(entries).find((k) => /^xl\/worksheets\/sheet1\.xml$/i.test(k)) ??
    Object.keys(entries).find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
  if (!sheetKey) {
    throw new Error('Excel workbook contains no worksheet.');
  }

  const sheetXml = strFromU8(entries[sheetKey]);
  const doc = new DOMParser().parseFromString(sheetXml, 'application/xml');
  const rowNodes = Array.from(doc.getElementsByTagName('row'));
  if (rowNodes.length === 0) {
    throw new Error('Excel worksheet is empty.');
  }

  const grid: unknown[][] = [];
  let maxCols = 0;

  for (const rNode of rowNodes) {
    const rowArr: unknown[] = [];
    const cells = Array.from(rNode.getElementsByTagName('c'));
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const ref = c.getAttribute('r');
      const colIdx = ref ? colRefToIndex(ref) : i;
      const type = c.getAttribute('t');
      let val: unknown = null;

      if (type === 'inlineStr') {
        val = c.getElementsByTagName('t')[0]?.textContent ?? '';
      } else {
        const rawV = c.getElementsByTagName('v')[0]?.textContent ?? null;
        if (rawV !== null) {
          if (type === 's') {
            val = sharedStrings[Number(rawV)] ?? '';
          } else if (type === 'b') {
            val = rawV === '1';
          } else if (type === 'str') {
            val = rawV;
          } else {
            const num = Number(rawV);
            val = Number.isNaN(num) ? rawV : num;
          }
        }
      }

      rowArr[colIdx] = val;
      if (colIdx + 1 > maxCols) maxCols = colIdx + 1;
    }
    grid.push(rowArr);
  }

  if (grid.length < 1 || maxCols === 0) {
    throw new Error('Excel worksheet has no columns.');
  }

  const headers = Array.from({ length: maxCols }, (_, idx) => {
    const raw = grid[0][idx];
    return raw !== undefined && raw !== null && String(raw).trim() !== ''
      ? String(raw).trim()
      : `column_${idx + 1}`;
  });

  const rows: Record<string, unknown>[] = [];
  for (let r = 1; r < grid.length; r++) {
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = sanitizeCell(grid[r][c]);
    }
    rows.push(obj);
  }
  return { columns: headers, rows };
}

export function inferColumnDtypes(
  columns: string[],
  rows: Record<string, unknown>[]
): Record<string, 'Float64' | 'Int64' | 'Boolean' | 'String'> {
  const dtypes: Record<string, 'Float64' | 'Int64' | 'Boolean' | 'String'> = {};
  for (const col of columns) {
    let sawValue = false;
    let allBool = true;
    let allInt = true;
    let allNum = true;

    for (const r of rows) {
      const v = r[col];
      if (v === null || v === undefined) continue;
      sawValue = true;
      if (typeof v === 'boolean') {
        allInt = false;
        allNum = false;
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        allBool = false;
        if (!Number.isInteger(v)) allInt = false;
      } else {
        allBool = false;
        allInt = false;
        allNum = false;
        break;
      }
    }

    if (!sawValue) {
      dtypes[col] = 'String';
    } else if (allBool) {
      dtypes[col] = 'Boolean';
    } else if (allInt) {
      dtypes[col] = 'Int64';
    } else if (allNum) {
      dtypes[col] = 'Float64';
    } else {
      dtypes[col] = 'String';
    }
  }
  return dtypes;
}

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file as text'));
    reader.readAsText(file);
  });
}

async function readFileBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file as buffer'));
    reader.readAsArrayBuffer(file);
  });
}

export async function parseBrowserDatasetFile(file: File): Promise<ParsedTabularDataset> {
  const name = file.name.trim();
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : '';
  if (!ALLOWED_DATASET_EXTENSIONS.includes(ext as (typeof ALLOWED_DATASET_EXTENSIONS)[number])) {
    throw new Error(
      `Unsupported dataset format '${ext || '(none)'}'. Supported: ${ALLOWED_DATASET_EXTENSIONS.join(', ')}`
    );
  }
  if (file.size === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (file.size > MAX_BROWSER_UPLOAD_BYTES) {
    throw new Error(
      `File exceeds browser upload limit of ${MAX_BROWSER_UPLOAD_MB} MB. Use XakuGraph Desktop for larger files.`
    );
  }

  let columns: string[] = [];
  let rows: Record<string, unknown>[] = [];
  let format = ext.slice(1);

  if (ext === '.csv') {
    const parsed = parseCsvText(await readFileText(file));
    columns = parsed.columns;
    rows = parsed.rows;
  } else if (ext === '.json') {
    rows = parseJsonRecords(await readFileText(file));
    const colSet = new Set<string>();
    for (const r of rows) {
      for (const k of Object.keys(r)) colSet.add(k);
    }
    columns = Array.from(colSet);
  } else if (ext === '.jsonl') {
    rows = parseJsonlRecords(await readFileText(file));
    const colSet = new Set<string>();
    for (const r of rows) {
      for (const k of Object.keys(r)) colSet.add(k);
    }
    columns = Array.from(colSet);
  } else if (ext === '.parquet') {
    const buf = await readFileBuffer(file);
    const { parquetReadObjects } = await import('hyparquet');
    const rawRows = await parquetReadObjects({ file: buf });
    rows = rawRows.map((raw) => {
      const clean: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(raw)) {
        clean[k] = sanitizeCell(v);
      }
      return clean;
    });
    const colSet = new Set<string>();
    for (const r of rows) {
      for (const k of Object.keys(r)) colSet.add(k);
    }
    columns = Array.from(colSet);
    format = 'parquet';
  } else if (ext === '.xlsx') {
    const buf = await readFileBuffer(file);
    const parsed = await parseXlsxBuffer(buf);
    columns = parsed.columns;
    rows = parsed.rows;
  }

  if (columns.length === 0) {
    throw new Error('Dataset contains zero columns.');
  }

  return {
    format,
    columns,
    rows,
    dtypes: inferColumnDtypes(columns, rows),
  };
}
