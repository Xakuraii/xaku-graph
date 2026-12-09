import { ExecutionMode, ProjectExportBundle, StorageStats } from '../types';

const DB_NAME = 'xakugraph_local_v1';
const DB_VERSION = 1;
const STORE_NAMES = [
  'datasets',
  'embedding_spaces',
  'rag_collections',
  'ml_runs',
  'settings',
] as const;

export type BrowserStoreName = (typeof STORE_NAMES)[number];

export class BrowserStorageError extends Error {
  constructor(
    message: string,
    public readonly isQuotaError = false
  ) {
    super(message);
    this.name = 'BrowserStorageError';
  }
}

function isQuotaError(err: unknown): boolean {
  if (err instanceof DOMException) {
    return err.name === 'QuotaExceededError' || err.code === 22;
  }
  return err instanceof Error && /quota/i.test(err.message);
}

class BrowserStorageManager {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memoryFallback = new Map<BrowserStoreName, Map<string, unknown>>();
  private binaryMemoryFallback = new Map<string, ArrayBuffer>();

  private ensureMemoryStore(store: BrowserStoreName): Map<string, unknown> {
    let map = this.memoryFallback.get(store);
    if (!map) {
      map = new Map<string, unknown>();
      this.memoryFallback.set(store, map);
    }
    return map;
  }

  private async getDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') {
      return null;
    }
    if (this.dbPromise) {
      return this.dbPromise;
    }
    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const store of STORE_NAMES) {
            if (!db.objectStoreNames.contains(store)) {
              db.createObjectStore(store, { keyPath: 'id' });
            }
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  async putItem<T extends { id: string }>(store: BrowserStoreName, item: T): Promise<void> {
    const db = await this.getDb();
    if (!db) {
      this.ensureMemoryStore(store).set(item.id, item);
      return;
    }

    await new Promise<void>((resolve, reject) => {
      try {
        const tx = db.transaction(store, 'readwrite');
        const os = tx.objectStore(store);
        os.put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          if (isQuotaError(tx.error)) {
            reject(
              new BrowserStorageError(
                'Browser storage quota exceeded. Clear cached datasets or export and remove unused items.',
                true
              )
            );
          } else {
            reject(tx.error ?? new BrowserStorageError('Failed to write to IndexedDB'));
          }
        };
      } catch (err) {
        if (isQuotaError(err)) {
          reject(
            new BrowserStorageError(
              'Browser storage quota exceeded. Clear cached datasets or export and remove unused items.',
              true
            )
          );
        } else {
          reject(err);
        }
      }
    });
  }

  async getItem<T>(store: BrowserStoreName, id: string): Promise<T | null> {
    const db = await this.getDb();
    if (!db) {
      return (this.ensureMemoryStore(store).get(id) as T | undefined) ?? null;
    }

    return new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(id);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new BrowserStorageError('IndexedDB read failed'));
    });
  }

  async listItems<T>(store: BrowserStoreName): Promise<T[]> {
    const db = await this.getDb();
    if (!db) {
      return Array.from(this.ensureMemoryStore(store).values()) as T[];
    }

    return new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => reject(req.error ?? new BrowserStorageError('IndexedDB list failed'));
    });
  }

  async deleteItem(store: BrowserStoreName, id: string): Promise<boolean> {
    const db = await this.getDb();
    if (!db) {
      return this.ensureMemoryStore(store).delete(id);
    }

    return new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error ?? new BrowserStorageError('IndexedDB delete failed'));
    });
  }

  async writeBinaryOpfs(key: string, buffer: ArrayBuffer): Promise<'opfs' | 'memory'> {
    if (typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
      try {
        const root = await navigator.storage.getDirectory();
        const dir = await root.getDirectoryHandle('xakugraph_cache', { create: true });
        const fileHandle = await dir.getFileHandle(key.replace(/[^a-zA-Z0-9._-]/g, '_'), {
          create: true,
        });
        const writable = await fileHandle.createWritable();
        await writable.write(buffer);
        await writable.close();
        return 'opfs';
      } catch (err) {
        if (isQuotaError(err)) {
          throw new BrowserStorageError(
            'OPFS storage quota exceeded. Free browser disk space or clear XakuGraph cache.',
            true
          );
        }
      }
    }
    this.binaryMemoryFallback.set(key, buffer.slice(0));
    return 'memory';
  }

  async readBinaryOpfs(key: string): Promise<ArrayBuffer | null> {
    if (typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
      try {
        const root = await navigator.storage.getDirectory();
        const dir = await root.getDirectoryHandle('xakugraph_cache', { create: false });
        const fileHandle = await dir.getFileHandle(key.replace(/[^a-zA-Z0-9._-]/g, '_'), {
          create: false,
        });
        const file = await fileHandle.getFile();
        return await file.arrayBuffer();
      } catch {
        // Fall through to memory fallback
      }
    }
    return this.binaryMemoryFallback.get(key) ?? null;
  }

  async deleteBinaryOpfs(key: string): Promise<void> {
    this.binaryMemoryFallback.delete(key);
    if (typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
      try {
        const root = await navigator.storage.getDirectory();
        const dir = await root.getDirectoryHandle('xakugraph_cache', { create: false });
        await dir.removeEntry(key.replace(/[^a-zA-Z0-9._-]/g, '_'));
      } catch {
        // Ignore missing entries
      }
    }
  }

  async clearAllUserData(): Promise<void> {
    for (const store of ['datasets', 'embedding_spaces', 'rag_collections', 'ml_runs'] as const) {
      const items = await this.listItems<{ id: string }>(store);
      for (const item of items) {
        await this.deleteItem(store, item.id);
      }
    }
    this.binaryMemoryFallback.clear();
  }

  async getStats(mode: ExecutionMode): Promise<StorageStats> {
    let usageBytes: number | null = null;
    let quotaBytes: number | null = null;
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        usageBytes = typeof est.usage === 'number' ? est.usage : null;
        quotaBytes = typeof est.quota === 'number' ? est.quota : null;
      } catch {
        // Ignore estimate errors
      }
    }

    const [datasets, spaces, collections, runs] = await Promise.all([
      this.listItems('datasets'),
      this.listItems('embedding_spaces'),
      this.listItems('rag_collections'),
      this.listItems('ml_runs'),
    ]);

    return {
      mode,
      backend: 'indexeddb_opfs',
      usageBytes,
      quotaBytes,
      datasetCount: datasets.length,
      embeddingSpaceCount: spaces.length,
      ragCollectionCount: collections.length,
      mlRunCount: runs.length,
      persistent: typeof indexedDB !== 'undefined',
    };
  }

  async exportProjectBundle(sourceMode: ExecutionMode): Promise<ProjectExportBundle> {
    const [datasets, embeddingSpaces, ragCollections, mlRuns] = await Promise.all([
      this.listItems('datasets'),
      this.listItems('embedding_spaces'),
      this.listItems('rag_collections'),
      this.listItems('ml_runs'),
    ]);

    return {
      schema: 'xakugraph-project/v1',
      exportedAt: new Date().toISOString(),
      sourceMode,
      datasets,
      embeddingSpaces,
      ragCollections,
      mlRuns,
    };
  }

  async importProjectBundle(bundle: ProjectExportBundle): Promise<{ imported: number }> {
    if (!bundle || bundle.schema !== 'xakugraph-project/v1') {
      throw new BrowserStorageError('Unsupported or invalid XakuGraph project bundle schema.');
    }

    let imported = 0;
    const groups: Array<[BrowserStoreName, unknown[]]> = [
      ['datasets', Array.isArray(bundle.datasets) ? bundle.datasets : []],
      ['embedding_spaces', Array.isArray(bundle.embeddingSpaces) ? bundle.embeddingSpaces : []],
      ['rag_collections', Array.isArray(bundle.ragCollections) ? bundle.ragCollections : []],
      ['ml_runs', Array.isArray(bundle.mlRuns) ? bundle.mlRuns : []],
    ];

    for (const [store, items] of groups) {
      for (const raw of items) {
        if (raw && typeof raw === 'object' && 'id' in raw && typeof raw.id === 'string') {
          await this.putItem(store, raw as { id: string });
          imported += 1;
        }
      }
    }
    return { imported };
  }
}

export const browserStorage = new BrowserStorageManager();
