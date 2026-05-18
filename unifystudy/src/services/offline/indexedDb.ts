// Minimal Promise wrapper around IndexedDB. No third-party deps.
// Two object stores:
//   - "ops":   pending Firebase write operations (durable across reloads)
//   - "meta":  arbitrary key/value sync metadata (last sync time, schema version, etc.)

const DB_NAME = "unifystudy_offline";
const DB_VERSION = 1;

const STORE_OPS = "ops";
const STORE_META = "meta";

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_OPS)) {
        const store = db.createObjectStore(STORE_OPS, { keyPath: "id" });
        store.createIndex("by_createdAt", "createdAt", { unique: false });
        store.createIndex("by_userId", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("IndexedDB upgrade blocked"));
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | Promise<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const objectStore = transaction.objectStore(store);
        let result: any;
        Promise.resolve(fn(objectStore))
          .then((r) => {
            if (r && typeof (r as IDBRequest).onsuccess !== "undefined") {
              (r as IDBRequest).onsuccess = () => {
                result = (r as IDBRequest).result;
              };
              (r as IDBRequest).onerror = () => reject((r as IDBRequest).error);
            } else {
              result = r;
            }
          })
          .catch(reject);
        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      })
  );
}

export const idbOps = {
  put<T extends { id: string }>(value: T): Promise<void> {
    return tx(STORE_OPS, "readwrite", (s) => s.put(value)) as unknown as Promise<void>;
  },
  get<T>(id: string): Promise<T | undefined> {
    return tx<T>(STORE_OPS, "readonly", (s) => s.get(id) as IDBRequest<T>);
  },
  delete(id: string): Promise<void> {
    return tx(STORE_OPS, "readwrite", (s) => s.delete(id)) as unknown as Promise<void>;
  },
  getAll<T>(): Promise<T[]> {
    return tx<T[]>(STORE_OPS, "readonly", (s) => s.getAll() as IDBRequest<T[]>);
  },
  clear(): Promise<void> {
    return tx(STORE_OPS, "readwrite", (s) => s.clear()) as unknown as Promise<void>;
  },
  count(): Promise<number> {
    return tx<number>(STORE_OPS, "readonly", (s) => s.count() as IDBRequest<number>);
  },
};

export const idbMeta = {
  set(key: string, value: any): Promise<void> {
    return tx(STORE_META, "readwrite", (s) => s.put({ key, value })) as unknown as Promise<void>;
  },
  get<T = any>(key: string): Promise<T | undefined> {
    return tx<{ key: string; value: T } | undefined>(STORE_META, "readonly", (s) =>
      s.get(key) as IDBRequest<{ key: string; value: T } | undefined>
    ).then((r) => r?.value);
  },
};

export function isIDBSupported(): boolean {
  try {
    return typeof indexedDB !== "undefined";
  } catch {
    return false;
  }
}
