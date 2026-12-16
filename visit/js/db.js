// IndexedDB storage (separate from the survey app). Visits and photos stay on this device until exported or deleted.
const DB = 'kaizen-visit', VER = 1;
let dbp = null;
function open() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('No IndexedDB'));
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
// In-memory fallback where the browser blocks IndexedDB (private mode, some embedded viewers)
let mem = null;
export const memoryOnly = () => !!mem;
function memTx(store, fn) {
  const m = mem[store];
  const api = { get: (k) => ({ result: m.get(k) }), getAll: () => ({ result: [...m.values()] }), put: (v, k) => { m.set(k ?? v.id, v); return {}; }, delete: (k) => { m.delete(k); return {}; },
    index: () => ({ getAll: (sid) => ({ result: [...m.values()].filter((p) => p.survey === sid) }) }) };
  const r = fn(api); return Promise.resolve(r && r.result);
}
function tx(store, mode, fn) {
  if (mem) return memTx(store, fn);
  return open().then((d) => new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    let out;
    const r = fn(t.objectStore(store), t);
    if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Storage aborted'));
  }), (e) => { // IndexedDB blocked: keep working for this session only
    console.warn('IndexedDB unavailable, using memory', e);
    mem = mem || { surveys: new Map(), photos: new Map(), kv: new Map() };
    return memTx(store, fn);
  });
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const visits = {
  all: () => tx('surveys', 'readonly', (s) => s.getAll()).then((l) => (l || []).sort((a, b) => (b.updated || '').localeCompare(a.updated || ''))),
  get: (id) => tx('surveys', 'readonly', (s) => s.get(id)),
  put: (v) => tx('surveys', 'readwrite', (s) => s.put(v)),
  async remove(id) {
    const ps = await photos.forSurvey(id);
    await tx('photos', 'readwrite', (s) => { ps.forEach((p) => s.delete(p.id)); });
    return tx('surveys', 'readwrite', (s) => s.delete(id));
  },
};
// Photos are stored as ArrayBuffer, not Blob: iOS Safari / WebKit can return Blobs from IndexedDB
// that no longer load as images ("Could not read image"). Callers still put and get { blob }.
const toBuf = (b) => (b.arrayBuffer ? b.arrayBuffer() : new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsArrayBuffer(b); }));
async function pack(p) {
  const r = { ...p };
  if (r.blob) { r.type = r.blob.type || 'image/jpeg'; r.buf = await toBuf(r.blob); delete r.blob; }
  return r;
}
function unpack(r) {
  if (r && r.buf && !r.blob) return { ...r, blob: new Blob([r.buf], { type: r.type || 'image/jpeg' }) };
  return r;
}
export const photos = {
  get: (id) => tx('photos', 'readonly', (s) => s.get(id)).then(unpack),
  put: async (p) => { const r = await pack(p); return tx('photos', 'readwrite', (s) => s.put(r)); },
  remove: (id) => tx('photos', 'readwrite', (s) => s.delete(id)),
  forSurvey: (sid) => tx('photos', 'readonly', (s) => s.index('survey').getAll(sid)).then((l) => (l || []).map(unpack)),
};
export const kv = {
  get: (k, d) => tx('kv', 'readonly', (s) => s.get(k)).then((v) => (v === undefined ? d : v)).catch(() => d),
  set: (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k)),
};
