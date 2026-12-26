// Key/value file cache for the Samsung TV build: playlists and guides are far larger
// than localStorage allows, and the TV has no file API we can use from the page.

const DB = "lumio-cache";
const STORE = "files";
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        opening = null;
        reject(req.error);
      };
    });
  }
  return opening;
}

async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = op(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const idbCache = {
  cacheRead: async (key: string): Promise<string | null> => {
    // tizen/boot.js has started on the list already; its copy is good for the first read only.
    const early: Promise<string | undefined> | undefined = key === "iptv_playlist.json" ? (window as any).__lumioList : undefined;
    if (early) {
      delete (window as any).__lumioList;
      const data = await early.catch(() => undefined);
      if (data) return data;
    }
    return (await run<any>("readonly", (s) => s.get(key))) ?? null;
  },
  cacheWrite: async (key: string, data: string): Promise<boolean> => {
    delete (window as any).__lumioList;
    await run("readwrite", (s) => s.put(data, key));
    return true;
  },
  cacheDelete: async (key: string): Promise<boolean> => {
    await run("readwrite", (s) => s.delete(key));
    return true;
  },
};
