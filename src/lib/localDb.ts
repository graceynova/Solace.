import { FinanceState, FinanceTransaction } from '../types/finance';

const DB_NAME = 'silkysolace_finance_idb_v2';
const DB_VERSION = 1;

const STORE_WORKSPACES = 'workspaces';
const STORE_PENDING_TX = 'pending_tx_ops';
const STORE_META = 'sync_meta';

export interface PendingTxOperation {
  key: string; // `${userId}::${txId}`
  userId: string;
  txId: string;
  op: 'upsert' | 'delete';
  tx?: FinanceTransaction;
  updatedAt: string;
}

export interface LocalSyncMeta {
  userId: string;
  workspaceUpdatedAt: string | null;
  lastBackupDate: string | null;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openFinanceDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_WORKSPACES)) {
          db.createObjectStore(STORE_WORKSPACES, { keyPath: 'userId' });
        }
        if (!db.objectStoreNames.contains(STORE_PENDING_TX)) {
          const txStore = db.createObjectStore(STORE_PENDING_TX, {
            keyPath: 'key',
          });
          txStore.createIndex('by_user', 'userId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'userId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

/**
 * บันทึกข้อมูลการเงินทั้งหมดลง IndexedDB ของเครื่อง (ไม่ติดเพดาน 5 MB ของ localStorage)
 */
export async function saveLocalWorkspaceToIdb(
  userId: string,
  state: FinanceState
): Promise<void> {
  const db = await openFinanceDb();
  if (!db) return;

  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_WORKSPACES, 'readwrite');
      tx.objectStore(STORE_WORKSPACES).put({
        userId,
        state,
        savedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore idb write errors
  }
}

/**
 * โหลดข้อมูลการเงินล่าสุดจาก IndexedDB ของเครื่อง
 */
export async function loadLocalWorkspaceFromIdb(
  userId: string
): Promise<FinanceState | null> {
  const db = await openFinanceDb();
  if (!db) return null;

  try {
    return await new Promise<FinanceState | null>((resolve) => {
      const tx = db.transaction(STORE_WORKSPACES, 'readonly');
      const req = tx.objectStore(STORE_WORKSPACES).get(userId);
      req.onsuccess = () => {
        const row = req.result as { state?: FinanceState } | undefined;
        resolve(row?.state ?? null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * บันทึกคิวรายการธุรกรรมที่รอซิงก์ขึ้น Cloud (ป้องกันข้อมูลหายตอนเน็ตหลุดหรือปัดจอรีเฟรช)
 */
export async function enqueuePendingTxOp(
  userId: string,
  op: 'upsert' | 'delete',
  txOrId: FinanceTransaction | string
): Promise<void> {
  const db = await openFinanceDb();
  if (!db) return;

  const txId = typeof txOrId === 'string' ? txOrId : txOrId.id;
  const record: PendingTxOperation = {
    key: `${userId}::${txId}`,
    userId,
    txId,
    op,
    tx: typeof txOrId === 'string' ? undefined : txOrId,
    updatedAt: new Date().toISOString(),
  };

  try {
    await new Promise<void>((resolve) => {
      const transaction = db.transaction(STORE_PENDING_TX, 'readwrite');
      transaction.objectStore(STORE_PENDING_TX).put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function getPendingTxOpsForUser(
  userId: string
): Promise<PendingTxOperation[]> {
  const db = await openFinanceDb();
  if (!db) return [];

  try {
    return await new Promise<PendingTxOperation[]>((resolve) => {
      const tx = db.transaction(STORE_PENDING_TX, 'readonly');
      const store = tx.objectStore(STORE_PENDING_TX);
      const index = store.index('by_user');
      const req = index.getAll(userId);
      req.onsuccess = () => {
        const list = Array.isArray(req.result)
          ? (req.result as PendingTxOperation[])
          : [];
        list.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function removePendingTxOps(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const db = await openFinanceDb();
  if (!db) return;

  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_PENDING_TX, 'readwrite');
      const store = tx.objectStore(STORE_PENDING_TX);
      for (const k of keys) {
        store.delete(k);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function loadLocalSyncMeta(
  userId: string
): Promise<LocalSyncMeta> {
  const db = await openFinanceDb();
  if (!db) {
    return {
      userId,
      workspaceUpdatedAt: null,
      lastBackupDate: null,
    };
  }

  try {
    return await new Promise<LocalSyncMeta>((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(userId);
      req.onsuccess = () => {
        const row = req.result as LocalSyncMeta | undefined;
        resolve(
          row || {
            userId,
            workspaceUpdatedAt: null,
            lastBackupDate: null,
          }
        );
      };
      req.onerror = () =>
        resolve({
          userId,
          workspaceUpdatedAt: null,
          lastBackupDate: null,
        });
    });
  } catch {
    return {
      userId,
      workspaceUpdatedAt: null,
      lastBackupDate: null,
    };
  }
}

export async function saveLocalSyncMeta(meta: LocalSyncMeta): Promise<void> {
  const db = await openFinanceDb();
  if (!db) return;

  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put(meta);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}