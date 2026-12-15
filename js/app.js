import { MODULES, byId, defaults, run, CATEGORIES } from './calc.js';
import * as store from './store.js';
import { esc, money, qty, fmtSummary, fmtBreak, fieldValueText, today, dt } from './format.js';
import { buildPdf, preloadFonts, pdfReady } from './pdf.js';

const APP_VERSION = '1.0.0';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view');
const DESC = {
  tiles: 'Tiles, boxes, adhesive, grout', paint: 'Putty, primer, paint, containers', ceiling: 'Boards, channels, hangers, angle',
  partition: 'Boards, studs, tracks, insulation', flooring: 'Packs, underlay, adhesive, profiles', skirting: 'Lengths and adhesive',
  concrete: 'Ready-mix, site mix, screed', wallpaper: 'Rolls by strip method', blockwork: 'Blocks, mortar, cement, sand',
  costing: 'Line items, prelims, contingency', profit: 'Margin vs markup, selling price', vat: 'Add or extract UAE VAT',
};
const settings = () => ({ company: 'Kaizen Interiors', preparedBy: '', ...store.get('settings', {}) });

// ---------- theme ----------
function applyTheme() {
  const t = store.get('theme', 'auto');
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name=theme-color]').setAttribute('content', dark ? '#111a25' : '#1f3a5f');
}
$('#themeBtn').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme === 'dark';
  store.set('theme', dark ? 'light' : 'dark'); applyTheme();
  if (location.hash === '#settings') renderSettings();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

// ---------- toast / dialog ----------
let tt;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(tt); tt = setTimeout(() => t.classList.add('hidden'), 2600); }
function confirmDlg(title, text, okLabel = 'Confirm', danger = false) {
  return new Promise((res) => {
    const d = $('#dlg');
    d.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT"><h2 id="dlgT">${esc(title)}</h2><p>${esc(text)}</p><div class="row"><button class="btn" data-a="0">Cancel</button><button class="btn ${danger ? 'danger' : 'pri'}" data-a="1">${esc(okLabel)}</button></div></div>`;
    d.classList.remove('hidden');
    const close = (v) => { d.classList.add('hidden'); d.innerHTML = ''; res(v); };
    d.onclick = (e) => { const a = e.target.closest('[data-a]'); if (a) close(a.dataset.a === '1'); else if (e.target === d) close(false); };
    $('[data-a="1"]', d).focus();
  });
}

// ---------- number parsing ----------
const parseNum = (s) => { const t = String(s).replace(/,/g, '').trim(); if (t === '') return ''; const n = Number(t); return Number.isFinite(n) ? n : NaN; };

// ---------- state for the open calculator ----------
let S = null; // {mod, v, meta, editingId}
function factory(mod) { const v = defaults(mod); if (mod.lines) v.lines = [{ item: '', category: 'Material', qty: 1, unit: 'nos', rate: 0 }]; return v; }
function userDefaults(mod) { return { ...factory(mod), ...store.get('defaults.' + mod.id, {}) }; }
const blankMeta = () => ({ title: '', project: '', client: '', ref: '', preparedBy: settings().preparedBy, date: today(), notes: '' });
function loadDraft(mod) {
  const d = store.get('draft.' + mod.id);
  if (d && d.v) return { mod, v: { ...userDefaults(mod), ...d.v }, meta: { ...blankMeta(), ...d.meta }, editingId: d.editingId || null };
  return { mod, v: userDefaults(mod), meta: blankMeta(), editingId: null };
}
function saveDraft() { if (S) store.set('draft.' + S.mod.id, { v: S.v, meta: S.meta, editingId: S.editingId }); }

// ---------- router ----------
function route() {
  const h = (location.hash || '#home').slice(1);
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === (byId[h] ? 'home' : h)));
  if (byId[h]) renderModule(h);
  else if (h === 'history') renderHistory();
  else if (h === 'settings') renderSettings();
  else renderHome();
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);

// ---------- home ----------
function renderHome() {
  S = null;
  const n = store.history.all().length;
  let i = 0;
  view.innerHTML = `
  <section class="hero">
    <div><h1>Fit-out calculators</h1><p>Quantities, costs, margin and VAT for UAE interior fit-out. Metric units and AED. Every wastage, coverage and rate is editable, and each result shows its formula.</p></div>
    <div><div class="stat">${n}</div><div class="note">saved calculation${n === 1 ? '' : 's'} · <a href="#history">open history</a></div></div>
  </section>
  <div class="mods">${MODULES.map((m, i) => `
    <a class="mod" href="#${m.id}"><span class="n">${String(i + 1).padStart(2, '0')}</span><span><b>${esc(m.title)}</b><small>${DESC[m.id]}</small></span></a>`).join('')}</div>
  ${store.persistent ? '' : '<p class="warn" style="margin:16px 0">Storage is blocked in this browser, so saved calculations will be lost when the page closes.</p>'}`;
}

// ---------- calculator ----------
function fieldHTML(f, v, err) {
  const hidden = f.showIf && !f.showIf(v) ? ' hidden' : '';
  const tag = f.indicative ? '<span class="tag" title="Indicative default. Verify with the manufacturer data sheet.">VERIFY</span>' : '';
  let ctrl;
  if (f.type === 'select') ctrl = `<select id="f_${f.id}" data-f="${f.id}">${f.options.map(([k, l]) => `<option value="${k}"${v[f.id] === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  else ctrl = `<input id="f_${f.id}" data-f="${f.id}" inputmode="decimal" autocomplete="off" value="${Number.isFinite(v[f.id]) ? v[f.id] : ''}">`;
  return `<div class="f${err ? ' bad' : ''}${hidden}" data-wrap="${f.id}">
    <label for="f_${f.id}"><span>${esc(f.label)}${tag}</span><span class="u">${esc(f.type === 'select' ? '' : f.unit || '')}</span></label>
    <div class="in">${ctrl}</div>
    <div class="err" data-err="${f.id}">${err ? esc(err) : ''}</div>
    ${f.help ? `<div class="help">${esc(f.help)}</div>` : ''}</div>`;
}

function linesHTML() {
  const L = S.v.lines || [];
  return `<div class="lines">${L.map((l, i) => `
    <div class="lrow" data-line="${i}">
      <div class="f d"><label for="l${i}item">Description</label><div class="in"><input id="l${i}item" data-l="item" value="${esc(l.item)}" placeholder="e.g. 12.5 mm gypsum board"></div><div class="err" data-err="l${i}item"></div></div>
      <div class="f"><label for="l${i}cat">Category</label><div class="in"><select id="l${i}cat" data-l="category">${CATEGORIES.map((c) => `<option${l.category === c ? ' selected' : ''}>${c}</option>`).join('')}</select></div></div>
      <div class="f"><label for="l${i}qty">Qty</label><div class="in"><input id="l${i}qty" data-l="qty" inputmode="decimal" value="${Number.isFinite(l.qty) ? l.qty : ''}"></div><div class="err" data-err="l${i}qty"></div></div>
      <div class="f"><label for="l${i}unit">Unit</label><div class="in"><input id="l${i}unit" data-l="unit" value="${esc(l.unit)}"></div></div>
      <div class="f"><label for="l${i}rate">Rate (AED)</label><div class="in"><input id="l${i}rate" data-l="rate" inputmode="decimal" value="${Number.isFinite(l.rate) ? l.rate : ''}"></div><div class="err" data-err="l${i}rate"></div></div>
      <div class="amt"><span data-amt="${i}">${money((l.qty || 0) * (l.rate || 0))}</span><button class="btn sm danger" data-rm="${i}" type="button" aria-label="Remove line ${i + 1}">Remove</button></div>
    </div>`).join('')}</div>
    <div class="err" data-err="_lines"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" id="addLine" type="button">+ Add line</button></div>`;
}

function renderModule(id) {
  const mod = byId[id];
  if (!S || S.mod !== mod) S = loadDraft(mod);
  const groups = [...new Set(mod.fields.map((f) => f.group))];
  const m = S.meta;
  view.innerHTML = `
  <div class="crumb"><a href="#home">← Calculators</a><span class="note">/</span><h1>${esc(mod.title)}</h1>${S.editingId ? '<span class="tag" style="color:var(--accent)">EDITING SAVED</span>' : ''}</div>
  <div class="layout">
    <div class="stackc" id="form">
      <details class="card" ${m.title || m.project ? 'open' : ''}><summary>Calculation details</summary><div class="bd meta">
        ${[['title', 'Calculation title', 'e.g. Villa 12 – ground floor tiles'], ['project', 'Project', ''], ['client', 'Client', ''], ['ref', 'Reference', 'e.g. KI-Q-2026-041'], ['preparedBy', 'Prepared by', ''], ['date', 'Date', '']]
          .map(([k, l, p]) => `<div class="f"><label for="m_${k}">${l}</label><div class="in"><input id="m_${k}" data-m="${k}" value="${esc(m[k])}" placeholder="${esc(p)}"></div></div>`).join('')}
        <div class="f" style="grid-column:1/-1"><label for="m_notes">Notes (printed on PDF)</label><div class="in"><input id="m_notes" data-m="notes" value="${esc(m.notes)}"></div></div>
      </div></details>
      ${mod.lines ? `<section class="card"><div class="hd">Cost lines</div><div class="bd" id="linesBox">${linesHTML()}</div></section>` : ''}
      ${groups.map((g) => `<details class="card" open><summary>${esc(g)}</summary><div class="bd fields">${mod.fields.filter((f) => f.group === g).map((f) => fieldHTML(f, S.v)).join('')}</div></details>`).join('')}
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" id="resetBtn" type="button">Reset inputs</button>
        <button class="btn" id="myDefBtn" type="button">Save inputs as my defaults</button>
        <button class="btn" id="newBtn" type="button">New calculation</button>
      </div>
    </div>
    <section class="card results" id="results" aria-live="polite"></section>
  </div>
  <a class="peek" id="peek" href="#results" aria-label="Jump to results"></a>`;

  // events
  const form = $('#form');
  form.addEventListener('input', onInput);
  form.addEventListener('change', onInput);
  form.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { S.v.lines.splice(+rm.dataset.rm, 1); $('#linesBox').innerHTML = linesHTML(); update(); }
    if (e.target.id === 'addLine') { S.v.lines.push({ item: '', category: 'Material', qty: 1, unit: 'nos', rate: 0 }); $('#linesBox').innerHTML = linesHTML(); update(); $(`#l${S.v.lines.length - 1}item`).focus(); }
  });
  $('#resetBtn').onclick = async () => { if (await confirmDlg('Reset inputs?', 'All inputs return to your saved defaults (or the app defaults). Calculation details are kept.', 'Reset')) { const lines = S.v.lines; S.v = userDefaults(mod); if (mod.lines && lines) S.v.lines = lines; renderModule(id); saveDraft(); toast('Inputs reset'); } };
  $('#myDefBtn').onclick = () => { const d = { ...S.v }; delete d.lines; store.set('defaults.' + mod.id, d); toast('Saved as your defaults for ' + mod.short); };
  $('#newBtn').onclick = async () => { if (await confirmDlg('Start a new calculation?', 'The form is cleared and returns to your defaults. Saved history is not affected.', 'Start new')) { store.del('draft.' + mod.id); S = { mod, v: userDefaults(mod), meta: blankMeta(), editingId: null }; renderModule(id); } };
  $('#peek').onclick = (e) => { e.preventDefault(); $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const io = new IntersectionObserver(([en]) => $('#peek')?.classList.toggle('away', en.isIntersecting), { threshold: 0.05 });
  io.observe($('#results'));
  update();
}

function onInput(e) {
  const t = e.target;
  if (!S || !t.isConnected || !$('#form')?.contains(t)) return;
  if (t.dataset.m) { S.meta[t.dataset.m] = t.value; saveDraft(); if (t.dataset.m === 'title') update(); return; }
  if (t.dataset.l) {
    const i = +t.closest('[data-line]').dataset.line, k = t.dataset.l;
    if (!S.v.lines || !S.v.lines[i]) return;
    S.v.lines[i][k] = k === 'qty' || k === 'rate' ? parseNum(t.value) : t.value;
    const l = S.v.lines[i]; const a = $(`[data-amt="${i}"]`); if (a) a.textContent = money((l.qty || 0) * (l.rate || 0));
    update(); return;
  }
  const id = t.dataset.f; if (!id) return;
  const f = S.mod.fields.find((x) => x.id === id);
  S.v[id] = f.type === 'select' ? t.value : parseNum(t.value);
  // toggle conditional fields
  for (const g of S.mod.fields) if (g.showIf) $(`[data-wrap="${g.id}"]`)?.classList.toggle('hidden', !g.showIf(S.v));
  update();
}

let lastRes = null;
function update() {
  saveDraft();
  const res = run(S.mod, S.v);
  lastRes = res;
  // field errors
  $$('[data-err]').forEach((el) => { const k = el.dataset.err; const msg = res.errors?.[k] || ''; el.textContent = msg; el.closest('.f')?.classList.toggle('bad', !!msg); });
  const box = $('#results');
  const peek = $('#peek');
  if (peek) {
    if (!res.ok) peek.innerHTML = `<span>Check inputs</span><b>${Object.keys(res.errors).length} to fix</b>`;
    else { const k = res.summary.find((x) => x.key) || res.summary[0]; const f = fmtSummary(k); const tot = res.costTotals && S.mod.group !== 'Commercial' ? res.costTotals.total : (S.mod.id === 'costing' ? res.totalCost : null);
      peek.innerHTML = `<span>${esc(k.label)}: <b>${f.u === 'AED' ? 'AED ' + f.v : f.v + ' ' + esc(f.u)}</b>${tot !== null ? ` · AED ${money(tot)}` : ''}</span><b>Results ↓</b>`; }
    peek.classList.toggle('bad', !res.ok);
  }
  if (!res.ok) {
    box.innerHTML = `<div class="hd">Results</div><div class="errbox">Please correct the highlighted inputs (${Object.keys(res.errors).length}).${res.errors._lines ? ' ' + esc(res.errors._lines) + '.' : ''}</div>`;
    return;
  }
  const mod = S.mod;
  const total = res.costTotals ? (mod.id === 'costing' ? res.totalCost : res.costTotals.total) : null;
  box.innerHTML = `
    <div class="hd"><span>Results</span><span class="note">${esc(S.meta.title || '')}</span></div>
    <div class="kpis">${res.summary.map((s) => { const f = fmtSummary(s); return `<div class="kpi${s.key ? ' key' : ''}"><span>${esc(s.label)}</span><b>${f.v}<i>${esc(f.u)}</i></b></div>`; }).join('')}</div>
    ${total !== null && mod.group !== 'Commercial' ? `<div class="total"><span>Estimated cost excl. VAT</span><b>AED ${money(total)}</b></div>` : ''}
    ${mod.id === 'costing' ? `<div class="total"><span>Total cost excl. VAT</span><b>AED ${money(total)}</b></div>` : ''}
    ${res.warnings.length ? `<div class="warn">${res.warnings.map((w) => `<p>${esc(w)}</p>`).join('')}</div>` : ''}
    <div class="actions">
      <button class="btn pri" id="saveBtn" type="button">${S.editingId ? 'Update saved' : 'Save'}</button>
      ${S.editingId ? '<button class="btn" id="saveCopyBtn" type="button">Save as copy</button>' : ''}
      <button class="btn amber" id="pdfBtn" type="button">Export PDF</button>
      <button class="btn" id="copyBtn" type="button">Copy summary</button>
      ${res.cost && mod.id !== 'costing' ? '<button class="btn" id="toCostBtn" type="button">Add to cost sheet</button>' : ''}
      ${mod.id === 'costing' ? '<button class="btn" id="toProfitBtn" type="button">Price this cost</button>' : ''}
    </div>
    ${res.cost && mod.id !== 'costing' ? `<div class="sec"><h3>Cost estimate</h3><div class="scroll"><table>
      <thead><tr><th>Item</th><th class="n">Qty</th><th>Unit</th><th class="n">Rate</th><th class="n">Amount</th></tr></thead>
      <tbody>${res.cost.map((c) => `<tr><td>${esc(c.item)}</td><td class="n">${qty(c.qty)}</td><td>${esc(c.unit)}</td><td class="n">${money(c.rate)}</td><td class="n">${money(c.amount)}</td></tr>`).join('')}</tbody>
      <tfoot>${Object.entries(res.costTotals.byCategory).filter(([, x]) => x).map(([k, x]) => `<tr><td colspan="4">${k}</td><td class="n">${money(x)}</td></tr>`).join('')}<tr><td colspan="4">Total (AED, excl. VAT)</td><td class="n">${money(res.costTotals.total)}</td></tr></tfoot>
    </table></div></div>` : ''}
    <div class="sec"><h3>${mod.group === 'Commercial' ? 'Breakdown' : 'Quantity breakdown'}</h3><div class="scroll"><table><tbody>
      ${res.breakdown.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td class="n">${fmtBreak(b, c)}</td><td style="width:1%;white-space:nowrap;color:var(--muted)">${esc(c)}</td></tr>`).join('')}
    </tbody></table></div></div>
    <div class="sec"><h3>Formulas</h3><ol class="fx">${res.formulas.map((f) => `<li>${esc(f)}</li>`).join('')}</ol></div>
    <div class="sec"><h3>Assumptions & exclusions</h3><ul class="as">${res.assumptions.map((f) => `<li>${esc(f)}</li>`).join('')}
      ${mod.fields.some((f) => f.indicative) ? '<li>Inputs marked VERIFY are indicative starting values. Replace them with the rate from the product\'s technical data sheet.</li>' : ''}</ul></div>`;

  $('#saveBtn').onclick = () => saveRecord(false);
  $('#saveCopyBtn') && ($('#saveCopyBtn').onclick = () => saveRecord(true));
  $('#pdfBtn').onclick = () => exportPdf(S.mod, S.v, S.meta, res);
  $('#copyBtn').onclick = () => copyText(summaryText(S.mod, S.v, S.meta, res));
  $('#toCostBtn') && ($('#toCostBtn').onclick = () => sendToCosting(res));
  $('#toProfitBtn') && ($('#toProfitBtn').onclick = () => {
    const p = byId.profit; const d = store.get('draft.profit') || { v: userDefaults(p), meta: { ...S.meta } };
    d.v = { ...userDefaults(p), ...d.v, cost: res.totalCost }; d.meta = { ...blankMeta(), ...d.meta, title: S.meta.title, project: S.meta.project, client: S.meta.client, ref: S.meta.ref };
    store.set('draft.profit', d); S = null; location.hash = '#profit'; toast('Cost of AED ' + money(res.totalCost) + ' sent to pricing');
  });
}

function saveRecord(asCopy) {
  if (!S.meta.title.trim()) S.meta.title = `${S.mod.short} – ${today()}`;
  const rec = { module: S.mod.id, meta: { ...S.meta }, inputs: JSON.parse(JSON.stringify(S.v)) };
  if (S.editingId && !asCopy) rec.id = S.editingId;
  if (asCopy) rec.meta.title = rec.meta.title + ' (copy)';
  try {
    const saved = store.history.save(rec);
    S.editingId = saved.id; S.meta = { ...saved.meta };
    saveDraft(); renderModule(S.mod.id);
    toast(asCopy ? 'Saved as a new copy' : 'Saved to history');
  } catch { toast('Could not save: device storage is full or blocked'); }
}

function sendToCosting(res) {
  const c = byId.costing;
  const d = store.get('draft.costing') || { v: userDefaults(c), meta: blankMeta() };
  d.v = { ...userDefaults(c), ...d.v };
  const existing = (d.v.lines || []).filter((l) => l.item && l.item.trim());
  const tag = S.meta.title ? ` (${S.meta.title})` : '';
  d.v.lines = [...existing, ...res.cost.map((l) => ({ item: l.item + tag, category: l.category, qty: l.qty, unit: l.unit, rate: l.rate }))];
  if (!d.meta?.project && S.meta.project) d.meta = { ...blankMeta(), ...d.meta, project: S.meta.project, client: S.meta.client };
  store.set('draft.costing', d);
  toast(`${res.cost.length} lines added to the cost sheet`);
}

function summaryText(mod, v, meta, res) {
  const L = [];
  L.push(`KAIZEN INTERIORS – ${mod.title}`);
  if (meta.title) L.push(meta.title);
  const info = [meta.project && 'Project: ' + meta.project, meta.client && 'Client: ' + meta.client, meta.ref && 'Ref: ' + meta.ref, 'Date: ' + (meta.date || today())].filter(Boolean);
  L.push(info.join(' | '), '');
  L.push('RESULTS');
  res.summary.forEach((s) => { const f = fmtSummary(s); L.push(`- ${s.label}: ${f.u === 'AED' ? 'AED ' + f.v : f.v + ' ' + f.u}`); });
  if (res.cost && res.cost.length) {
    L.push('', 'COST (AED, excl. VAT)');
    res.cost.forEach((c) => L.push(`- ${c.item}: ${qty(c.qty)} ${c.unit} × ${money(c.rate)} = ${money(c.amount)}`));
    L.push(`Total: AED ${money(mod.id === 'costing' ? res.totalCost : res.costTotals.total)}`);
  }
  L.push('', 'KEY INPUTS');
  mod.fields.filter((f) => !f.showIf || f.showIf(v)).forEach((f) => L.push(`- ${f.label}: ${fieldValueText(f, v[f.id])}${f.type === 'select' ? '' : ' ' + (f.unit || '')}`));
  if (res.warnings.length) { L.push('', 'CHECK'); res.warnings.forEach((w) => L.push('- ' + w)); }
  return L.join('\n');
}

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Summary copied'); }
  catch {
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove();
    toast(ok ? 'Summary copied' : 'Copy is blocked here. Long-press to select text instead.');
  }
}

// ---------- PDF delivery ----------
let downloadsCap; // Claude artifact runtime (only when previewed inside Claude)
if (window.claude && typeof window.claude.use === 'function') {
  downloadsCap = window.claude.use('downloads').catch(() => null);
}
async function exportPdf(mod, v, meta, res) {
  if (!pdfReady()) { toast('PDF engine still loading. Try again in a moment.'); return; }
  await preloadFonts();
  let out;
  try { out = buildPdf({ mod, v, meta, res, settings: settings() }); }
  catch (e) { console.error(e); toast('PDF could not be created: ' + e.message); return; }
  const { blob, filename } = out;
  if (downloadsCap) {
    const d = await downloadsCap;
    if (d) { try { await d.save({ filename, data: blob }); toast('PDF ready'); } catch (e) { if (e?.code !== 'declined') toast('PDF save was blocked here (' + (e?.code || 'error') + ')'); } return; }
  }
  const file = new File([blob], filename, { type: 'application/pdf' });
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('PDF downloaded');
}

// ---------- history ----------
function renderHistory() {
  S = null;
  const all = store.history.all();
  view.innerHTML = `
    <div class="crumb"><h1>History</h1><span class="note">${all.length} saved on this device</span></div>
    <div class="toolbar">
      <div class="in"><input id="hq" type="search" placeholder="Search title, project, client, ref" aria-label="Search history"></div>
      <div class="in" style="flex:0 1 220px"><select id="hm" aria-label="Filter by calculator"><option value="">All calculators</option>${MODULES.map((m) => `<option value="${m.id}">${esc(m.title)}</option>`).join('')}</select></div>
    </div>
    <div class="hlist" id="hlist"></div>
    <div class="toolbar" style="margin-top:20px">
      <button class="btn" id="bkBtn" type="button">Back up history (JSON)</button>
      <label class="btn" for="imp" style="cursor:pointer">Restore from backup</label><input id="imp" type="file" accept="application/json,.json" class="hidden">
    </div>
    <p class="note">History is stored only in this browser on this device. Back it up regularly, especially before clearing Safari data.</p>`;
  const draw = () => {
    const q = $('#hq').value.toLowerCase().trim(), m = $('#hm').value;
    const list = store.history.all().filter((r) => (!m || r.module === m) && (!q || Object.values(r.meta || {}).join(' ').toLowerCase().includes(q)));
    $('#hlist').innerHTML = list.length ? list.map((r) => {
      const mod = byId[r.module]; if (!mod) return '';
      let head = '';
      try { const res = run(mod, { ...factory(mod), ...r.inputs }); if (res.ok) { const k = res.summary.filter((s) => s.key).slice(0, 3).map((s) => { const f = fmtSummary(s); return f.u === 'AED' ? 'AED ' + f.v : f.v + ' ' + f.u; }); const tot = res.costTotals ? (mod.id === 'costing' ? res.totalCost : res.costTotals.total) : null; head = k.join(' · ') + (tot !== null && mod.group !== 'Commercial' ? ' · AED ' + money(tot) : ''); } } catch {}
      return `<article class="hitem"><div class="t">${esc(r.meta?.title || mod.title)}</div>
        <div class="m">${esc(mod.title)}${r.meta?.project ? ' · ' + esc(r.meta.project) : ''}${r.meta?.client ? ' · ' + esc(r.meta.client) : ''} · updated ${esc(dt(r.updated))}</div>
        ${head ? `<div>${esc(head)}</div>` : ''}
        <div class="row"><button class="btn sm pri" data-h="open" data-id="${r.id}">Open & edit</button><button class="btn sm" data-h="dup" data-id="${r.id}">Duplicate</button><button class="btn sm" data-h="pdf" data-id="${r.id}">PDF</button><button class="btn sm" data-h="copy" data-id="${r.id}">Copy</button><button class="btn sm danger" data-h="del" data-id="${r.id}">Delete</button></div></article>`;
    }).join('') : `<div class="empty">${all.length ? 'No saved calculations match.' : 'No saved calculations yet. Open a calculator and tap Save.'}</div>`;
  };
  $('#hq').oninput = draw; $('#hm').onchange = draw; draw();
  $('#hlist').onclick = async (e) => {
    const b = e.target.closest('[data-h]'); if (!b) return;
    const r = store.history.get(b.dataset.id); if (!r) return;
    const mod = byId[r.module];
    const v = { ...factory(mod), ...r.inputs };
    if (b.dataset.h === 'open') { S = { mod, v, meta: { ...blankMeta(), ...r.meta }, editingId: r.id }; store.set('draft.' + mod.id, { v, meta: S.meta, editingId: r.id }); location.hash = '#' + mod.id; }
    if (b.dataset.h === 'dup') { store.history.save({ module: r.module, meta: { ...r.meta, title: (r.meta.title || mod.title) + ' (copy)' }, inputs: r.inputs }); toast('Duplicated'); draw(); }
    if (b.dataset.h === 'pdf' || b.dataset.h === 'copy') { const res = run(mod, v); if (!res.ok) { toast('This record has invalid inputs. Open it to fix.'); return; } b.dataset.h === 'pdf' ? exportPdf(mod, v, r.meta, res) : copyText(summaryText(mod, v, r.meta, res)); }
    if (b.dataset.h === 'del' && await confirmDlg('Delete this calculation?', `"${r.meta?.title || mod.title}" will be removed from this device. This cannot be undone.`, 'Delete', true)) {
      store.history.remove(r.id);
      for (const m of MODULES) { const d = store.get('draft.' + m.id); if (d?.editingId === r.id) { d.editingId = null; store.set('draft.' + m.id, d); } }
      toast('Deleted'); draw();
    }
  };
  $('#bkBtn').onclick = async () => {
    const data = JSON.stringify({ app: 'kaizen-calculator', version: APP_VERSION, exported: new Date().toISOString(), history: store.history.all(), defaults: Object.fromEntries(MODULES.map((m) => [m.id, store.get('defaults.' + m.id)]).filter(([, x]) => x)), settings: store.get('settings', {}) }, null, 1);
    const name = `kaizen-calculator-backup-${new Date().toISOString().slice(0, 10)}.json`;
    if (downloadsCap) { const d = await downloadsCap; if (d) { try { await d.save({ filename: name, data }); } catch {} return; } }
    const blob = new Blob([data], { type: 'application/json' });
    const file = new File([blob], name, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  };
  $('#imp').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.app !== 'kaizen-calculator' || !Array.isArray(d.history)) throw new Error('Not a Kaizen Calculator backup');
      const cur = store.history.all(); const ids = new Set(cur.map((r) => r.id));
      const add = d.history.filter((r) => r && r.id && byId[r.module] && !ids.has(r.id));
      store.history.replaceAll([...add, ...cur].sort((a, b) => String(b.updated).localeCompare(String(a.updated))));
      if (d.defaults) for (const [k, x] of Object.entries(d.defaults)) if (byId[k] && !store.get('defaults.' + k)) store.set('defaults.' + k, x);
      toast(`Restored ${add.length} calculation${add.length === 1 ? '' : 's'}`); renderHistory();
    } catch (err) { toast('Restore failed: ' + err.message); }
  };
}

// ---------- settings ----------
function renderSettings() {
  S = null;
  const st = settings(), th = store.get('theme', 'auto');
  const custom = MODULES.filter((m) => store.get('defaults.' + m.id));
  view.innerHTML = `
  <div class="crumb"><h1>Settings</h1></div>
  <div class="stackc" style="max-width:760px">
    <section class="card"><div class="hd">Appearance</div><div class="bd"><div class="seg" role="group" aria-label="Theme">
      ${[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button type="button" data-th="${k}" class="${th === k ? 'on' : ''}">${l}</button>`).join('')}</div></div></section>
    <section class="card"><div class="hd">PDF report details</div><div class="bd meta">
      <div class="f"><label for="s_company">Company name</label><div class="in"><input id="s_company" data-s="company" value="${esc(st.company)}"></div></div>
      <div class="f"><label for="s_prep">Default "prepared by"</label><div class="in"><input id="s_prep" data-s="preparedBy" value="${esc(st.preparedBy)}" placeholder="Your name"></div></div>
    </div></section>
    <section class="card"><div class="hd">My default inputs</div><div class="bd">
      <p class="note" style="margin-top:0">Open any calculator, set your usual wastage, coverage and rates, then tap “Save inputs as my defaults”.</p>
      ${custom.length ? `<div class="row" style="display:flex;flex-wrap:wrap;gap:6px">${custom.map((m) => `<button class="btn sm" data-rd="${m.id}" type="button">Reset ${esc(m.short)}</button>`).join('')}</div>` : '<p class="note">No custom defaults saved yet.</p>'}
    </div></section>
    <section class="card"><div class="hd">Install on iPhone</div><div class="bd">
      <ol class="fx"><li>Open this page in Safari.</li><li>Tap Share, then “Add to Home Screen”.</li><li>Open Kaizen Calc from the Home Screen once while online. It then works offline.</li></ol>
      <p class="note">On Android Chrome use the menu, then “Install app”. On desktop Chrome or Edge use the install icon in the address bar.</p>
    </div></section>
    <section class="card"><div class="hd">Data</div><div class="bd">
      <p class="note" style="margin-top:0">Everything is stored only on this device. No login, no server, no tracking.</p>
      <button class="btn danger" id="clearAll" type="button">Delete all history and drafts</button>
    </div></section>
    <p class="note">Kaizen Calculator v${APP_VERSION} · ${swActive() ? 'Offline ready' : 'Offline cache not active in this view'}</p>
  </div>`;
  view.onclick = null;
  $$('[data-th]').forEach((b) => (b.onclick = () => { store.set('theme', b.dataset.th); applyTheme(); renderSettings(); }));
  $$('[data-s]').forEach((i) => (i.oninput = () => { const s = store.get('settings', {}); s[i.dataset.s] = i.value; store.set('settings', s); }));
  $$('[data-rd]').forEach((b) => (b.onclick = () => { store.del('defaults.' + b.dataset.rd); toast('Defaults reset'); renderSettings(); }));
  $('#clearAll').onclick = async () => {
    if (await confirmDlg('Delete everything?', 'All saved calculations and drafts on this device will be deleted. Export a backup from History first if you need it.', 'Delete all', true)) {
      store.history.replaceAll([]); MODULES.forEach((m) => store.del('draft.' + m.id)); toast('All data deleted');
    }
  };
}

// ---------- boot ----------
function swActive() { try { return !!navigator.serviceWorker?.controller; } catch { return false; } }
applyTheme();
route();
setTimeout(preloadFonts, 800);
if (location.protocol === 'https:' || location.hostname === 'localhost') {
  try { navigator.serviceWorker?.register('sw.js').catch(() => {}); } catch {}
}
