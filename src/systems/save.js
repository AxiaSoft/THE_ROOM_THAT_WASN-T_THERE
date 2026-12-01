/**
 * IndexedDB save system: one autosave slot plus manual saves.
 */
const DB_NAME = 'room_not_there';
const DB_VERSION = 1;
const STORE = 'saves';
const KEY = 'slot1';

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('no-indexeddb')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class SaveSystem {
  constructor() {
    this.available = 'indexedDB' in window;
    this.cached = null;
  }

  async save(data) {
    const payload = { ...data, savedAt: Date.now(), version: 1 };
    this.cached = payload;
    // synchronous mirror first so a quit/reload can never race the IndexedDB write
    try { localStorage.setItem(KEY, JSON.stringify(payload)); } catch (e) {}
    if (!this.available) return true;
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(payload, KEY);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return true;
    } catch (e) {
      try { localStorage.setItem(KEY, JSON.stringify(payload)); } catch (err) {}
      return false;
    }
  }

  async load() {
    if (!this.available) return this._fromLocal();
    try {
      const db = await openDB();
      const data = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      this.cached = data;
      return data || this._fromLocal();
    } catch (e) {
      return this._fromLocal();
    }
  }

  _fromLocal() {
    try {
      const raw = localStorage.getItem(KEY);
      this.cached = raw ? JSON.parse(raw) : null;
      return this.cached;
    } catch (e) { return null; }
  }

  async hasSave() {
    const d = await this.load();
    return !!d;
  }

  async clear() {
    this.cached = null;
    try { localStorage.removeItem(KEY); } catch (e) {}
    if (!this.available) return;
    try {
      const db = await openDB();
      await new Promise((resolve) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(KEY);
        tx.oncomplete = resolve;
        tx.onerror = resolve;
      });
      db.close();
    } catch (e) {}
  }
}
