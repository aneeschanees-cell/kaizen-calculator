// IndexedDB storage. Surveys and photos stay on this device until exported or deleted.
const DB = 'kaizen-survey', VER = 1;
let dbp = null;
function open() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('surveys')) d.createObjectStore('surveys', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' }).createIndex('survey', 'survey');
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
function tx(store, mode, fn) {
  return open().then((d) => new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    let out;
    const r = fn(t.objectStore(store), t);
    if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Storage aborted'));
  }));
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const surveys = {
  all: () => tx('surveys', 'readonly', (s) => s.getAll()).then((l) => (l || []).sort((a, b) => (b.updated || '').localeCompare(a.updated || ''))),
  get: (id) => tx('surveys', 'readonly', (s) => s.get(id)),
  put: (v) => tx('surveys', 'readwrite', (s) => s.put(v)),
  async remove(id) {
    const ps = await photos.forSurvey(id);
    await tx('photos', 'readwrite', (s) => { ps.forEach((p) => s.delete(p.id)); });
    return tx('surveys', 'readwrite', (s) => s.delete(id));
  },
};
export const photos = {
  get: (id) => tx('photos', 'readonly', (s) => s.get(id)),
  put: (p) => tx('photos', 'readwrite', (s) => s.put(p)),
  remove: (id) => tx('photos', 'readwrite', (s) => s.delete(id)),
  forSurvey: (sid) => tx('photos', 'readonly', (s) => s.index('survey').getAll(sid)).then((l) => l || []),
};
export const kv = {
  get: (k, d) => tx('kv', 'readonly', (s) => s.get(k)).then((v) => (v === undefined ? d : v)).catch(() => d),
  set: (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k)),
};
