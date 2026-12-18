const DB_NAME = 'clearmind_voice_db';
const DB_VERSION = 1;
const STORE_NAME = 'voiceNotes';

export interface StoredVoiceRecord {
  id: string;
  ownerUid?: string;
  blob: Blob;
  mimeType: string;
  durationSec: number;
  createdAtISO: string;
}

function openVoiceDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveVoiceBlob(
  id: string,
  blob: Blob,
  meta: {
    ownerUid?: string;
    mimeType: string;
    durationSec: number;
    createdAtISO: string;
  }
): Promise<boolean> {
  const db = await openVoiceDb();
  if (!db) return false;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      try {
        db.close();
      } catch {
        // Ignore close errors
      }
      resolve(ok);
    };
    const timeoutId = window.setTimeout(() => finish(false), 3000);
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredVoiceRecord = {
        id,
        ownerUid: meta.ownerUid,
        blob,
        mimeType: meta.mimeType,
        durationSec: meta.durationSec,
        createdAtISO: meta.createdAtISO,
      };
      store.put(record);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

export async function getVoiceBlob(
  id: string
): Promise<{ blob: Blob; mimeType: string } | null> {
  const db = await openVoiceDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        db.close();
        const rec = req.result as StoredVoiceRecord | undefined;
        if (rec?.blob) {
          resolve({
            blob: rec.blob,
            mimeType: rec.mimeType || rec.blob.type || 'audio/webm',
          });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteVoiceBlob(id: string): Promise<void> {
  if (!id) return;
  const db = await openVoiceDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function getVoiceStorageStats(ownerUid?: string): Promise<{
  count: number;
  totalBytes: number;
}> {
  const db = await openVoiceDb();
  if (!db) return { count: 0, totalBytes: 0 };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        db.close();
        const records = ((req.result as StoredVoiceRecord[]) || []).filter(
          (r) => !ownerUid || !r.ownerUid || r.ownerUid === ownerUid
        );
        const totalBytes = records.reduce(
          (sum, r) => sum + (r.blob?.size || 0),
          0
        );
        resolve({ count: records.length, totalBytes });
      };
      req.onerror = () => {
        db.close();
        resolve({ count: 0, totalBytes: 0 });
      };
    } catch {
      db.close();
      resolve({ count: 0, totalBytes: 0 });
    }
  });
}

export async function pruneOrphanedVoiceBlobs(
  referencedIds: Set<string>,
  ownerUid?: string
): Promise<number> {
  const db = await openVoiceDb();
  if (!db) return 0;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      let deletedCount = 0;
      req.onsuccess = () => {
        const records = (req.result as StoredVoiceRecord[]) || [];
        records.forEach((rec) => {
          const belongsToUser =
            !ownerUid || !rec.ownerUid || rec.ownerUid === ownerUid;
          if (belongsToUser && !referencedIds.has(rec.id)) {
            store.delete(rec.id);
            deletedCount += 1;
          }
        });
      };
      tx.oncomplete = () => {
        db.close();
        resolve(deletedCount);
      };
      tx.onerror = () => {
        db.close();
        resolve(0);
      };
    } catch {
      db.close();
      resolve(0);
    }
  });
}
