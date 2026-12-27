// The index, primaries and backups form one shared library. A Web Lock alone
// does not flush a renderer's localStorage cache before the next tab enters.
// The IndexedDB transaction therefore also carries the last committed token
// for each slot. The actual save format remains localStorage-compatible.
const lockName = 'rimfront-colony-library-v3';
type Mark = {token?:string; backup?:string};
let heads: Map<string,Mark> | undefined;
let changed = false;

export function mayWriteSlots() {
  return typeof window === 'undefined' || !!heads;
}

export function matchesCommittedToken(id:string, token?:string, previous?:string, restoring=false) {
  const mark = heads?.get(id);
  if (!mark || mark.token === token) return true;
  // A tab may close between committing a primary and committing its IndexedDB
  // marker. Only its direct successor or a known backup can recover that gap.
  if (previous && previous === mark.token) return true;
  return restoring && !!mark.token && mark.backup === token;
}

export function recordCommit(id:string,token?:string,backup?:string) {
  if (!heads) return;
  heads.set(id,{token,backup});
  if (heads.size > 128) {
    // A few recent tombstones guard a renderer still showing a deleted slot.
    for (const [key,value] of heads) if (!value.token && key !== id) {
      heads.delete(key);
      if (heads.size <= 96) break;
    }
  }
  changed = true;
}

// IndexedDB always serializes readwrite transactions over this object store,
// including on browsers without Web Locks. No await inside the transaction.
function databaseLock<T>(operation: () => T): Promise<T> {
  return new Promise((resolve,reject) => {
    const open = indexedDB.open(lockName,1);
    open.onupgradeneeded = () => open.result.createObjectStore('writers');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const transaction = db.transaction('writers','readwrite');
        const store=transaction.objectStore('writers');
        const request = store.get('revisions');
        let result: T;
        request.onsuccess = () => {
          heads = request.result ?? new Map();
          changed = false;
          try {
            result = operation();
            if (changed) store.put(heads!,'revisions');
          } catch (error) { transaction.abort(); reject(error); }
          finally { heads = undefined; }
        };
        transaction.onabort = () => reject(transaction.error);
        transaction.oncomplete = () => resolve(result);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

export async function withSaveLock<T>(operation: () => T): Promise<T> {
  if (typeof window === 'undefined') return operation();
  if (navigator.locks) return navigator.locks.request(lockName, () => databaseLock(operation));
  return databaseLock(operation);
}
