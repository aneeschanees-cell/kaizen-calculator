// Local storage wrapper. All data stays on this device.
const P = 'kc.';
let mem = {};
function ok() { try { localStorage.setItem(P + 't', '1'); localStorage.removeItem(P + 't'); return true; } catch { return false; } }
const LS = ok();
export const persistent = LS;
export function get(k, d) {
  try { const s = LS ? localStorage.getItem(P + k) : mem[k]; return s == null ? d : JSON.parse(s); } catch { return d; }
}
export function set(k, v) {
  const s = JSON.stringify(v);
  try { if (LS) localStorage.setItem(P + k, s); else mem[k] = s; return true; } catch { return false; }
}
export function del(k) { try { if (LS) localStorage.removeItem(P + k); else delete mem[k]; } catch {} }

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// History: array of {id, module, meta:{title,project,client,ref,preparedBy}, inputs, created, updated}
export const history = {
  all() { return get('history', []); },
  save(rec) {
    const list = this.all(); const now = new Date().toISOString();
    const i = list.findIndex((r) => r.id === rec.id);
    if (i >= 0) list[i] = { ...list[i], ...rec, updated: now };
    else list.unshift({ ...rec, id: rec.id || uid(), created: now, updated: now });
    if (!set('history', list)) throw new Error('Storage full');
    return i >= 0 ? list[i] : list[0];
  },
  get(id) { return this.all().find((r) => r.id === id); },
  remove(id) { set('history', this.all().filter((r) => r.id !== id)); },
  replaceAll(list) { return set('history', list); },
};
