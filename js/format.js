const nf = (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const q3 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
export const money = (x) => nf(2).format(x);
export const aed = (x) => 'AED ' + money(x);
export const qty = (x) => (Number.isInteger(x) ? nf(0).format(x) : q3.format(x));
export const pct = (x) => nf(2).format(x) + '%';
export function fmtSummary(s) {
  if (s.money) return { v: money(s.value), u: 'AED' };
  if (s.pct) return { v: nf(2).format(s.value), u: '%' };
  return { v: qty(s.value), u: s.unit || '' };
}
export function fmtBreak(v, unit) {
  if (unit === 'AED') return money(v);
  if (unit === '%' || unit === '% margin') return nf(2).format(v);
  return qty(v);
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function today() { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; }
export function dt(iso) { const d = new Date(iso); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
export function fieldValueText(f, x) {
  if (f.type === 'select') return (f.options.find((o) => o[0] === x) || [x, x])[1];
  return (f.unit === 'AED' || /^AED/.test(f.unit || '')) ? money(x) : qty(x);
}
