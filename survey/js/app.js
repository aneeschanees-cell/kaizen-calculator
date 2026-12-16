// Kaizen Site Survey: offline field app for first site visits. Builds form SCR-001 as a PDF.
import { surveys, photos, kv, uid, memoryOnly } from './db.js';
import { blank, room, CEILING, CONDITION, ACTION, YNA, PREMISES, OCCUPANCY, roomArea, totalArea, f2, missing, progress, tags, fileBase, fmtDate } from './model.js';
import { compress, blobToDataURL, dataURLToBlob, loadImage } from './image.js';
import { pad } from './pad.js';
import { buildPdf, preloadFonts, pdfReady } from './pdf.js';

export const APP_VERSION = '1.0.0';
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEF = { surveyor: '', officeTo: 'info.kaizeninteriors@kpme.com', officeCc: '', formRev: 'Rev. 2', quality: 'standard' };
let settings = { ...DEF };
let cur = null; // survey being edited
let pads = [];
const thumbs = new Map();

const I = {
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  img: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m4 17 5-5 4 4 3-3 4 4"/></svg>',
  pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m4 20 4-1 11-11-3-3L5 16z"/><path d="m14 7 3 3"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>',
  pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12 20 4l-4 16-4-6z"/><path d="m12 14 8-10"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 5-7 7 7 7"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
};

// ---------- utilities ----------
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), ms); }
function dialog(html, bind) {
  const s = $('#dlg'); s.innerHTML = `<div class="dlg" role="dialog" aria-modal="true">${html}</div>`; s.classList.remove('hidden');
  const close = () => { s.classList.add('hidden'); s.innerHTML = ''; };
  s.onclick = (e) => { if (e.target === s) close(); };
  s.querySelectorAll('[data-close]').forEach((b) => (b.onclick = close));
  if (bind) bind(s, close);
  return close;
}
function confirmDlg(title, text, okLabel = 'OK', danger = false) {
  return new Promise((res) => {
    dialog(`<h2>${esc(title)}</h2><div>${text}</div><div class="row" style="margin-top:14px"><button class="btn ghost sp" data-no>Cancel</button><button class="btn ${danger ? 'dng' : 'pri'} sp" data-ok>${esc(okLabel)}</button></div>`, (s, close) => {
      s.querySelector('[data-ok]').onclick = () => { close(); res(true); };
      s.querySelector('[data-no]').onclick = () => { close(); res(false); };
      s.onclick = (e) => { if (e.target === s) { close(); res(false); } };
    });
  });
}
const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) { const ks = p.split('.'); const last = ks.pop(); const t = ks.reduce((a, k) => a[k], o); t[last] = v; }
const opts = (list, v, ph = 'Select') => `<option value="">${ph}</option>` + list.map((x) => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('');
const fld = (label, path, o = {}) => {
  const v = getPath(cur, path) ?? '';
  const req = o.req ? ' <em>*</em>' : '';
  const sm = o.hint ? ` <small>${esc(o.hint)}</small>` : '';
  let input;
  if (o.select) input = `<select data-p="${path}">${opts(o.select, v)}</select>`;
  else if (o.area) input = `<textarea data-p="${path}" rows="${o.rows || 4}" placeholder="${esc(o.ph || '')}">${esc(v)}</textarea>`;
  else input = `<input data-p="${path}" type="${o.type || 'text'}" value="${esc(v)}" ${o.mode ? `inputmode="${o.mode}"` : ''} placeholder="${esc(o.ph || '')}" ${o.ac ? `autocomplete="${o.ac}"` : ''}>`;
  if (o.after) input = `<div class="inl">${input}${o.after}</div>`;
  return `<label class="f"><span>${esc(label)}${req}${sm}</span>${input}</label>`;
};
const seg = (path, list) => { const v = getPath(cur, path); return `<div class="seg" role="group">${list.map((x) => `<button type="button" data-seg="${path}" data-v="${esc(x)}" class="${x === v ? 'on' : ''}" aria-pressed="${x === v}">${esc(x)}</button>`).join('')}</div>`; };
const tagCount = (tag) => cur.photos.filter((p) => p.tag === tag).length;
const camBtn = (tag) => { const n = tagCount(tag); return `<button type="button" class="cam" data-snap="${esc(tag)}" aria-label="Take photo for ${esc(tag)}">${I.cam}${n ? `<b>${n}</b>` : 'Photo'}</button>`; };

// ---------- save ----------
let saveT = null;
function markDirty() {
  cur.updated = new Date().toISOString();
  const s = $('#saveState'); if (s) s.textContent = 'Saving…';
  clearTimeout(saveT); saveT = setTimeout(flush, 350);
}
async function flush() {
  clearTimeout(saveT); saveT = null;
  if (!cur) return;
  try { await surveys.put(structuredClone(cur)); const s = $('#saveState'); if (s) s.textContent = 'Saved on device'; }
  catch (e) { toast('Could not save: ' + (e.message || 'storage error')); }
}
window.addEventListener('pagehide', () => { if (saveT) flush(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && saveT) flush(); });

// ---------- routing ----------
async function route() {
  if (saveT) await flush();
  pads.forEach((p) => p.destroy()); pads = [];
  const h = location.hash.slice(1) || 'list';
  const [r, id] = h.split('/');
  $('#back').classList.toggle('hidden', r === 'list');
  $('#saveState').textContent = '';
  if (r === 's' && id) {
    const s = await surveys.get(id);
    if (!s) { location.hash = '#list'; return; }
    cur = s; renderSurvey();
  } else if (r === 'settings') { cur = null; renderSettings(); }
  else { cur = null; renderList(); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

// ---------- list ----------
async function renderList() {
  $('#act').classList.add('hidden');
  const all = await surveys.all();
  view.innerHTML = `${memoryOnly() ? '<p class="warn">This browser view cannot store data. Surveys are kept only until you close or reload it, so send the PDF before leaving.</p>' : ''}
    <section class="hero">
      <h1>Site surveys</h1>
      <p>Record measurements, existing conditions, photos and sign-off on site, then send the Site Condition Report (SCR-001) to the office as a PDF. Works offline. Data stays on this device until you send or back it up.</p>
      <button class="btn pri wide" id="newBtn">${I.plus}New site survey</button>
    </section>
    ${all.length ? `<input class="search" id="q" type="search" placeholder="Search project, client or location" aria-label="Search surveys">` : ''}
    <div id="lst">${all.length ? '' : '<p class="empty">No surveys yet. Tap <b>New site survey</b> when you arrive on site.</p>'}</div>`;
  const draw = (q = '') => {
    const ql = q.toLowerCase();
    const list = all.filter((s) => !ql || [s.info.project, s.info.client, s.info.location, s.info.ref].join(' ').toLowerCase().includes(ql));
    $('#lst').innerHTML = list.map((s) => {
      const p = progress(s);
      return `<a class="sv" href="#s/${s.id}"><div class="row"><b class="sp">${esc(s.info.project || 'Untitled survey')}</b><span class="badge ${s.status}">${s.status === 'sent' ? 'Sent' : 'Draft'}</span></div>
        <div class="m">${esc([s.info.client, s.info.location].filter(Boolean).join(' · ') || 'No client or location yet')}</div>
        <div class="m">${esc(fmtDate(s.info.date))} · ${p.rooms} spaces · ${f2(totalArea(s)) || 0} m² · ${p.checked}/${p.of} items · ${p.photos} photos</div></a>`;
    }).join('') || (all.length ? '<p class="empty">No match.</p>' : $('#lst').innerHTML);
  };
  if (all.length) { draw(); $('#q').oninput = (e) => draw(e.target.value); }
  $('#newBtn').onclick = async () => { const s = blank(settings); await surveys.put(s); location.hash = '#s/' + s.id; };
}

// ---------- survey editor ----------
const SECTIONS = [['info', 'Project'], ['rooms', 'Spaces'], ['check', 'Conditions'], ['auth', 'Authority'], ['notes', 'Notes'], ['photos', 'Photos'], ['sign', 'Sign-off']];
function renderSurvey() {
  if (!cur) return;
  const s = cur, p = progress(s);
  const count = { rooms: p.rooms, check: `${p.checked}/${p.of}`, photos: p.photos, auth: s.authority.filter((a) => a.status).length + '/' + s.authority.length };
  $('#act').classList.remove('hidden');
  view.innerHTML = `
    <nav class="chips" id="chips">${SECTIONS.map(([k, t]) => `<a href="#" data-go="${k}">${t}${count[k] != null ? `<i>${count[k]}</i>` : ''}</a>`).join('')}</nav>
    ${s.status === 'sent' ? `<p class="warn">Sent to office ${esc(s.sentAt ? new Date(s.sentAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '')}. Any change you make now will need to be sent again.</p>` : ''}
    <section class="sec" id="sec-info"><header><h2>PROJECT DETAILS</h2><small>SCR-001</small></header><div class="bd"><div class="grid">
      ${fld('Project name', 'info.project', { req: 1, ph: 'e.g. Office fit-out, Level 3' })}
      ${fld('Enquiry / reference no.', 'info.ref', { ph: 'Optional' })}
      ${fld('Client name', 'info.client', { req: 1, ph: 'Company or person' })}
      ${fld('Client contact person', 'info.contact', { ac: 'off' })}
      ${fld('Client phone', 'info.phone', { type: 'tel', mode: 'tel' })}
      ${fld('Client email', 'info.email', { type: 'email', mode: 'email' })}
      ${fld('Project location', 'info.location', { req: 1, ph: 'Building, area, emirate' })}
      ${fld('Unit / floor', 'info.unit', { ph: 'e.g. Unit 305, 3rd floor' })}
      ${fld('GPS location', 'info.gps', { ph: 'Tap the pin on site', after: `<button type="button" class="btn sm" id="gpsBtn" aria-label="Use current location">${I.pin}</button>` })}
      ${fld('Survey date', 'info.date', { type: 'date', req: 1 })}
      ${fld('Time on site', 'info.time', { type: 'time' })}
      ${fld('Survey conducted by', 'info.surveyor', { req: 1 })}
      ${fld('Site contact (building / client)', 'info.siteContact', { ph: 'Name and phone' })}
      ${fld('Premises type', 'info.premises', { select: PREMISES })}
      ${fld('Site status', 'info.occupancy', { select: OCCUPANCY })}
    </div></div></section>

    <section class="sec" id="sec-rooms"><header><h2>1 · SPACE & ROOM MEASUREMENTS</h2></header><div class="bd">
      <div id="roomsList">${s.rooms.map(roomHtml).join('')}</div>
      <div class="tot"><span>Total measured area</span><span id="totArea">${f2(totalArea(s)) || 0} m²</span></div>
      <button type="button" class="btn wide" id="addRoom">${I.plus}Add space</button>
      <p class="hint">Area is worked out from length × width. For an L-shaped or irregular space, type the area directly and it will be marked * on the report.</p>
    </div></section>

    <section class="sec" id="sec-check"><header><h2>2 · EXISTING CONDITIONS & SERVICES</h2></header><div class="bd">
      ${s.checklist.map((c, k) => `<div class="ck">
        <div class="t"><span class="num">${k + 1}</span><span class="sp">${c.custom ? `<input class="in" data-p="checklist.${k}.item" value="${esc(c.item)}" placeholder="Item / system">` : esc(c.item)}</span>${camBtn(c.item)}</div>
        <div class="ckg">
          <div><p class="lbl">Condition</p>${seg(`checklist.${k}.cond`, CONDITION)}</div>
          <div><p class="lbl">Retain / Demo / New</p>${seg(`checklist.${k}.action`, ACTION)}</div>
          <div class="q f"><input data-p="checklist.${k}.qty" inputmode="decimal" placeholder="Qty" aria-label="Quantity" value="${esc(c.qty)}"><input data-p="checklist.${k}.notes" placeholder="Notes (type, size, make, issue)" aria-label="Notes" value="${esc(c.notes)}"></div>
        </div></div>`).join('')}
      <button type="button" class="btn wide" id="addCk" style="margin-top:6px">${I.plus}Add other item</button>
    </div></section>

    <section class="sec" id="sec-auth"><header><h2>3 · AUTHORITY & LANDLORD REQUIREMENTS</h2></header><div class="bd">
      ${s.authority.map((a, k) => `<div class="ck"><div class="t"><span class="num">${k + 1}</span><span class="sp">${a.custom ? `<input class="in" data-p="authority.${k}.req" value="${esc(a.req)}" placeholder="Requirement">` : esc(a.req)}</span></div>
        <div class="ckg"><div>${seg(`authority.${k}.status`, YNA)}</div><div class="f"><input data-p="authority.${k}.notes" placeholder="Details / notes" aria-label="Details" value="${esc(a.notes)}"></div></div></div>`).join('')}
      <button type="button" class="btn wide" id="addAuth" style="margin-top:6px">${I.plus}Add requirement</button>
    </div></section>

    <section class="sec" id="sec-notes"><header><h2>4 · SURVEYOR'S NOTES & QUOTE CONSIDERATIONS</h2></header><div class="bd"><div class="grid" style="grid-template-columns:1fr">
      ${fld('Scope requested by client', 'notes.scope', { area: 1, rows: 3, ph: 'What the client wants done, in their words' })}
      ${fld('Key observations, risks, special requirements & assumptions', 'notes.observations', { area: 1, rows: 6, ph: 'Site constraints, access, defects found, items to confirm, assumptions for pricing' })}
      <div class="grid">
        ${fld('Client budget indication', 'notes.budget', { ph: 'e.g. AED 250,000 or not disclosed' })}
        ${fld('Target start / completion', 'notes.timeline', { ph: 'e.g. Start Feb, handover end of April' })}
      </div>
    </div></div></section>

    <section class="sec" id="sec-photos"><header><h2>5 · SITE PHOTOS & SKETCHES</h2><small>${p.photos}</small></header><div class="bd">
      <div class="row">
        <button type="button" class="btn pri sp" data-snap="General">${I.cam}Camera</button>
        <button type="button" class="btn sp" id="galBtn">${I.img}Gallery</button>
        <button type="button" class="btn sp" id="sketchBtn">${I.pen}Sketch</button>
      </div>
      <p class="hint">Photos are resized on the phone (about 0.3 MB each) so the report stays small enough to email. Tap a photo to mark it up.</p>
      <div class="ph" id="phList">${s.photos.map(photoHtml).join('')}</div>
    </div></section>

    <section class="sec" id="sec-sign"><header><h2>6 · SURVEY SIGN-OFF</h2></header><div class="bd">
      <p class="hint" style="margin:0 0 10px">I / We confirm the information above is accurate and was gathered during a physical site visit on the date stated.</p>
      <div class="grid">${fld('Surveyor name', 'sign.name', { req: 1 })}${fld('Date', 'sign.date', { type: 'date' })}</div>
      <p class="lbl" style="margin-top:12px">Surveyor signature <span style="color:var(--danger)">*</span></p>
      <canvas class="sig" id="sig1" aria-label="Surveyor signature pad"></canvas>
      <div class="row" style="margin-top:6px"><span class="hint sp" style="margin:0">Sign with your finger.</span><button type="button" class="btn sm" data-clear="sign">Clear</button></div>
      <details style="margin-top:14px" ${s.client.name || s.client.img ? 'open' : ''}><summary class="lbl" style="cursor:pointer">Client representative acknowledgement (optional)</summary>
        <div style="margin-top:8px">${fld('Client representative name', 'client.name')}
        <canvas class="sig" id="sig2" style="margin-top:8px" aria-label="Client signature pad"></canvas>
        <div class="row" style="margin-top:6px"><span class="sp"></span><button type="button" class="btn sm" data-clear="client">Clear</button></div></div>
      </details>
    </div></section>
    <div class="row" style="justify-content:center;margin:10px 0"><button type="button" class="btn dng sm" id="delBtn">Delete this survey</button></div>`;
  bindSurvey();
  loadThumbs();
}
function roomHtml(r, k) {
  const a = roomArea(r);
  return `<div class="item" data-room="${k}">
    <div class="top"><span class="num">${k + 1}</span><div class="f sp"><input data-p="rooms.${k}.name" value="${esc(r.name)}" placeholder="Space / area name (e.g. Reception)" aria-label="Space name"></div>${camBtn(r.name.trim() || 'General')}</div>
    <div class="dims">
      <label class="f"><span>Length (m)</span><input data-p="rooms.${k}.l" inputmode="decimal" value="${esc(r.l)}"></label>
      <label class="f"><span>Width (m)</span><input data-p="rooms.${k}.w" inputmode="decimal" value="${esc(r.w)}"></label>
      <label class="f"><span>Height (m)</span><input data-p="rooms.${k}.h" inputmode="decimal" value="${esc(r.h)}"></label>
      <label class="f"><span>Area (m²)</span><input data-p="rooms.${k}.area" inputmode="decimal" value="${esc(r.area)}" placeholder="${a != null && (r.area === '' || r.area == null) ? f2(a) : 'auto'}"></label>
    </div>
    <div class="two"><label class="f"><select data-p="rooms.${k}.ceiling" aria-label="Ceiling type">${opts(CEILING, r.ceiling, 'Ceiling type')}</select></label><label class="f"><input data-p="rooms.${k}.notes" value="${esc(r.notes)}" placeholder="Notes" aria-label="Notes"></label></div>
    <div class="row" style="margin-top:8px"><span class="area sp" data-area="${k}">${a != null ? f2(a) + ' m²' : ''}</span>${cur.rooms.length > 1 ? `<button type="button" class="btn sm dng" data-delroom="${k}">Remove</button>` : ''}</div>
  </div>`;
}
function photoHtml(p, k) {
  const t = tags(cur); if (p.tag && !t.includes(p.tag)) t.push(p.tag);
  return `<div class="pc" data-photo="${p.id}"><div class="im" data-mark="${p.id}" role="button" aria-label="Mark up photo"><span>${p.kind === 'sketch' ? 'S' : 'P'}${k + 1}</span></div><div class="bd f">
    <select data-p="photos.${k}.tag" aria-label="Photo relates to">${opts(t, p.tag, 'Relates to')}</select>
    <input data-p="photos.${k}.caption" value="${esc(p.caption)}" placeholder="Caption (what does this show?)" aria-label="Caption">
    <button type="button" class="btn sm dng" data-delphoto="${p.id}">Remove</button></div></div>`;
}
async function loadThumbs() {
  for (const p of cur ? cur.photos : []) {
    const el = view.querySelector(`[data-mark="${p.id}"]`); if (!el) continue;
    let u = thumbs.get(p.id);
    if (!u) { const rec = await photos.get(p.id); if (!rec) continue; u = URL.createObjectURL(rec.blob); thumbs.set(p.id, u); }
    el.style.backgroundImage = `url("${u}")`;
  }
}
function refreshCounts() {
  if (!cur) return;
  const p = progress(cur);
  const chips = view.querySelectorAll('#chips a i');
  const vals = [p.rooms, `${p.checked}/${p.of}`, cur.authority.filter((a) => a.status).length + '/' + cur.authority.length, p.photos];
  chips.forEach((c, i) => (c.textContent = vals[i]));
}
function bindSurvey() {
  view.oninput = (e) => {
    const p = e.target.dataset.p; if (!p) return;
    setPath(cur, p, e.target.value);
    if (p === 'info.surveyor' && !cur.sign.name) { cur.sign.name = e.target.value; }
    const m = p.match(/^rooms\.(\d+)\./);
    if (m) {
      const k = +m[1], a = roomArea(cur.rooms[k]);
      view.querySelector(`[data-area="${k}"]`).textContent = a != null ? f2(a) + ' m²' : '';
      const ai = view.querySelector(`[data-p="rooms.${k}.area"]`); if (ai !== e.target) ai.placeholder = a != null && !cur.rooms[k].area ? f2(a) : 'auto';
      $('#totArea').textContent = (f2(totalArea(cur)) || 0) + ' m²';
      refreshCounts();
    }
    markDirty();
  };
  view.onchange = (e) => {
    const p = e.target.dataset.p;
    if (p && /^rooms\.\d+\.name$/.test(p)) { // keep photo tag options and camera labels in step with room names
      const k = +p.split('.')[1]; const box = view.querySelector(`[data-room="${k}"] .cam`);
      if (box) box.outerHTML = camBtn(cur.rooms[k].name.trim() || 'General');
      $('#phList').innerHTML = cur.photos.map(photoHtml).join(''); loadThumbs();
    }
  };
  view.onclick = async (e) => {
    const b = e.target.closest('button,[data-go],[data-mark]'); if (!b) return;
    const d = b.dataset;
    if (d.go) { e.preventDefault(); $('#sec-' + d.go).scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (d.seg) {
      const was = getPath(cur, d.seg); setPath(cur, d.seg, was === d.v ? '' : d.v);
      b.parentElement.querySelectorAll('button').forEach((x) => { const on = x.dataset.v === getPath(cur, d.seg); x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
      refreshCounts(); markDirty(); return;
    }
    if (d.snap) return pickPhotos(d.snap, true);
    if (d.delroom != null) {
      const k = +d.delroom, r = cur.rooms[k];
      if ((r.name || r.l || r.w) && !(await confirmDlg('Remove space?', `<p>${esc(r.name || 'This space')} and its measurements will be removed.</p>`, 'Remove', true))) return;
      cur.rooms.splice(k, 1); markDirty(); rerenderRooms(); return;
    }
    if (d.delphoto) {
      if (!(await confirmDlg('Remove photo?', '<p>The photo will be deleted from this survey.</p>', 'Remove', true))) return;
      cur.photos = cur.photos.filter((p) => p.id !== d.delphoto); await photos.remove(d.delphoto);
      const u = thumbs.get(d.delphoto); if (u) URL.revokeObjectURL(u); thumbs.delete(d.delphoto);
      await flush(); renderSurveyKeep(); return;
    }
    if (d.mark) return markup(d.mark);
    if (d.clear) { const pd = pads[d.clear === 'sign' ? 0 : 1]; pd && pd.clear(); cur[d.clear].img = ''; markDirty(); return; }
  };
  $('#addRoom').onclick = () => { cur.rooms.push(room()); markDirty(); rerenderRooms(); const n = view.querySelectorAll('[data-room]'); n[n.length - 1].querySelector('input').focus(); };
  $('#addCk').onclick = () => { cur.checklist.push({ id: uid(), item: '', cond: '', qty: '', action: '', notes: '', custom: true }); markDirty(); renderSurveyKeep('#sec-check .ck:last-of-type input'); };
  $('#addAuth').onclick = () => { cur.authority.push({ id: uid(), req: '', status: '', notes: '', custom: true }); markDirty(); renderSurveyKeep('#sec-auth .ck:last-of-type input'); };
  $('#galBtn').onclick = () => pickPhotos('General', false);
  $('#sketchBtn').onclick = () => sketch();
  $('#gpsBtn').onclick = gps;
  $('#delBtn').onclick = async () => {
    if (!(await confirmDlg('Delete survey?', `<p>This permanently deletes <b>${esc(cur.info.project || 'this survey')}</b> and its ${cur.photos.length} photos from this device. It cannot be undone.</p>`, 'Delete', true))) return;
    clearTimeout(saveT); saveT = null; await surveys.remove(cur.id); cur = null; location.hash = '#list'; toast('Survey deleted');
  };
  // signatures
  const sigs = [['sig1', 'sign'], ['sig2', 'client']];
  for (const [id, key] of sigs) {
    const c = $('#' + id);
    const pd = pad(c, { width: 2.4 });
    pads.push(pd);
    if (cur[key].img) loadImage(cur[key].img).then((im) => pd.setImage(im)).catch(() => {});
    c.addEventListener('pointerup', () => { if (!pd.empty()) { cur[key].img = sigPng(c); markDirty(); } });
  }
  // highlight current section chip
  const chips = [...view.querySelectorAll('#chips a')];
  const io = new IntersectionObserver((ents) => {
    for (const en of ents) if (en.isIntersecting) { const k = en.target.id.slice(4); chips.forEach((a) => a.classList.toggle('on', a.dataset.go === k)); const on = chips.find((a) => a.dataset.go === k); on && on.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  }, { rootMargin: '-45% 0px -50% 0px' });
  view.querySelectorAll('.sec').forEach((x) => io.observe(x));
}
// Signature saved at a fixed 600x190 so PDFs are consistent regardless of phone
function sigPng(c) {
  const o = document.createElement('canvas'); o.width = 600; o.height = 190;
  const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 190);
  const k = Math.min(600 / c.width, 190 / c.height); x.drawImage(c, 0, 0, c.width * k, c.height * k);
  return o.toDataURL('image/png');
}
function rerenderRooms() {
  $('#roomsList').innerHTML = cur.rooms.map(roomHtml).join('');
  $('#totArea').textContent = (f2(totalArea(cur)) || 0) + ' m²'; refreshCounts();
}
function renderSurveyKeep(focusSel) {
  const y = window.scrollY; pads.forEach((p) => p.destroy()); pads = [];
  renderSurvey(); window.scrollTo(0, y);
  if (focusSel) { const els = view.querySelectorAll(focusSel); const el = els[els.length - 1]; el && el.focus(); }
}

// ---------- photos ----------
function pickPhotos(tag, camera) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  if (camera) inp.capture = 'environment'; else inp.multiple = true;
  inp.onchange = async () => {
    const files = [...inp.files]; if (!files.length) return;
    toast(files.length > 1 ? `Adding ${files.length} photos…` : 'Adding photo…', 8000);
    const max = settings.quality === 'high' ? 2048 : 1600;
    let added = 0;
    for (const f of files) {
      try {
        const { blob, w, h } = await compress(f, max, settings.quality === 'high' ? 0.82 : 0.75);
        const id = uid();
        await photos.put({ id, survey: cur.id, blob, w, h, created: new Date().toISOString() });
        cur.photos.push({ id, tag, caption: '', kind: 'photo' }); added++;
      } catch (e) { toast('Could not add a photo: ' + e.message); }
    }
    await flush(); renderSurveyKeep();
    toast(added === 1 ? `Photo added to ${tag}` : `${added} photos added`);
  };
  inp.click();
}
// Full-screen drawing: blank sketch or mark-up over a photo
async function sketch(photoId) {
  let bg = null, rec = null;
  if (photoId) { rec = await photos.get(photoId); if (!rec) return; bg = await loadImage(URL.createObjectURL(rec.blob)); }
  const el = document.createElement('div'); el.className = 'full';
  const colors = [['#1c2430', 'Black'], ['#d32f2f', 'Red'], ['#1565c0', 'Blue'], ['#f0b440', 'Amber']];
  el.innerHTML = `<div class="tb"><button class="ib" data-x>Cancel</button><span class="sp"></span>
    ${colors.map(([c, n], i) => `<button class="dot${(photoId ? i === 1 : i === 0) ? ' on' : ''}" data-c="${c}" style="background:${c}" aria-label="${n} pen"></button>`).join('')}
    <button class="ib" data-u aria-label="Undo">↶</button><button class="ib" data-cl>Clear</button><button class="ib" data-s style="background:var(--amber);border-color:var(--amber)">Save</button></div>
    <div class="cv"><canvas></canvas></div>`;
  document.body.appendChild(el);
  const cv = el.querySelector('canvas'), box = el.querySelector('.cv');
  // size canvas to fit, keeping photo aspect (or 4:3 landscape for a sketch)
  const ar = bg ? bg.naturalWidth / bg.naturalHeight : (box.clientWidth > box.clientHeight ? 4 / 3 : 3 / 4);
  const bw = box.clientWidth - 20, bh = box.clientHeight - 20;
  const w = Math.min(bw, bh * ar), h = w / ar;
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const pd = pad(cv, { color: photoId ? '#d32f2f' : '#1c2430', width: photoId ? 3.5 : 2.4, image: bg });
  const close = () => { pd.destroy(); el.remove(); if (bg) URL.revokeObjectURL(bg.src); };
  el.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { pd.setPen({ color: b.dataset.c }); el.querySelectorAll('.dot').forEach((x) => x.classList.toggle('on', x === b)); }
    if ('u' in b.dataset) pd.undo();
    if ('cl' in b.dataset) { pd.clear(); if (bg) pd.setImage(bg); }
    if ('x' in b.dataset) close();
    if ('s' in b.dataset) {
      if (pd.empty()) { toast(photoId ? 'Nothing marked up yet' : 'Draw something first'); return; }
      const out = await exportCanvas(cv, bg ? Math.max(bg.naturalWidth, bg.naturalHeight) : 1600);
      if (photoId) { await photos.put({ ...rec, blob: out.blob, w: out.w, h: out.h }); const u = thumbs.get(photoId); if (u) URL.revokeObjectURL(u); thumbs.delete(photoId); }
      else { const id = uid(); await photos.put({ id, survey: cur.id, blob: out.blob, w: out.w, h: out.h, created: new Date().toISOString() }); cur.photos.push({ id, tag: 'General', caption: 'Site sketch', kind: 'sketch' }); }
      close(); await flush(); renderSurveyKeep(); toast(photoId ? 'Mark-up saved' : 'Sketch added');
    }
  };
}
async function exportCanvas(cv, max) {
  const k = Math.min(1, max / Math.max(cv.width, cv.height)) || 1;
  const o = document.createElement('canvas'); o.width = Math.round(cv.width * k); o.height = Math.round(cv.height * k);
  o.getContext('2d').drawImage(cv, 0, 0, o.width, o.height);
  const blob = await new Promise((r) => o.toBlob(r, 'image/jpeg', 0.82));
  return { blob, w: o.width, h: o.height };
}
async function markup(id) {
  const p = cur.photos.find((x) => x.id === id); if (!p) return;
  const u = thumbs.get(id);
  dialog(`<h2>${p.kind === 'sketch' ? 'Sketch' : 'Photo'}</h2>${u ? `<img src="${u}" alt="" style="width:100%;border-radius:10px;margin:6px 0 12px;max-height:55vh;object-fit:contain;background:var(--surface2)">` : ''}
    <div class="stack"><button class="btn pri" data-m>${I.pen}Draw on this ${p.kind === 'sketch' ? 'sketch' : 'photo'}</button><button class="btn ghost" data-close>Close</button></div>`,
  (s, close) => { s.querySelector('[data-m]').onclick = () => { close(); sketch(id); }; });
}
function gps() {
  if (!navigator.geolocation) return toast('Location is not available on this device');
  toast('Getting location…', 10000);
  navigator.geolocation.getCurrentPosition((pos) => {
    const { latitude: a, longitude: b, accuracy } = pos.coords;
    cur.info.gps = `${a.toFixed(6)}, ${b.toFixed(6)}`; view.querySelector('[data-p="info.gps"]').value = cur.info.gps; markDirty();
    toast(`Location saved (±${Math.round(accuracy)} m)`);
  }, (err) => toast(err.code === 1 ? 'Location permission was refused' : 'Could not get location. Try again near a window.'), { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}

// ---------- export & send ----------
let lastPdf = null;
async function makePdf() {
  if (!pdfReady()) { toast('PDF engine still loading. Try again in a moment.'); return null; }
  await flush();
  const m = missing(cur);
  if (m.length && !(await confirmDlg('Some details are missing', `<p>The report can still be created, but the office will see these as blank:</p><ul>${m.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`, 'Create PDF anyway'))) return null;
  const close = dialog('<h2>Creating report…</h2><p id="pstep">Preparing pages</p>');
  try {
    const out = await buildPdf(cur, settings, (t) => { const e = $('#pstep'); if (e) e.textContent = t; });
    close(); lastPdf = out; return out;
  } catch (e) { close(); toast('PDF failed: ' + e.message, 5000); console.error(e); return null; }
}
const mb = (b) => (b.size / 1048576).toFixed(1) + ' MB';
function emailText() {
  const s = cur, i = s.info, p = progress(s);
  const poor = s.checklist.filter((c) => c.cond === 'Poor').map((c) => c.item);
  const subject = `Site Condition Report - ${i.project || 'Survey'}${i.client ? ' - ' + i.client : ''} - ${fmtDate(i.date)}`;
  const lines = [
    'Hi team,', '', `Please find attached the site condition report for ${i.project || 'the site visit'}.`, '',
    `Client: ${i.client || '-'}${i.contact ? ' (' + i.contact + (i.phone ? ', ' + i.phone : '') + ')' : ''}`,
    `Location: ${[i.unit, i.location].filter(Boolean).join(', ') || '-'}`,
    `Survey date: ${fmtDate(i.date)}${i.time ? ' ' + i.time : ''}`,
    `Measured area: ${f2(totalArea(s)) || 0} m2 across ${p.rooms} space(s)`,
    `Photos: ${p.photos}`,
  ];
  if (poor.length) lines.push(`Items in poor condition: ${poor.join(', ')}`);
  if (s.notes.scope) lines.push('', 'Scope requested:', s.notes.scope);
  if (s.notes.timeline) lines.push(`Target timeline: ${s.notes.timeline}`);
  lines.push('', 'Regards,', s.sign.name || i.surveyor || '');
  return { subject, body: lines.join('\n') };
}
async function markSent() { cur.status = 'sent'; cur.sentAt = new Date().toISOString(); await flush(); }
async function sendFlow() {
  const out = await makePdf(); if (!out) return;
  const file = new File([out.blob], out.filename, { type: 'application/pdf' });
  const { subject, body } = emailText();
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  const to = settings.officeTo, cc = settings.officeCc;
  const mailto = `mailto:${encodeURIComponent(to)}?${cc ? 'cc=' + encodeURIComponent(cc) + '&' : ''}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body + '\n\n(PDF attached: ' + out.filename + ')')}`;
  dialog(`<h2>Report ready</h2>
    <dl class="kv"><dt>File</dt><dd>${esc(out.filename)}</dd><dt>Size</dt><dd>${mb(out.blob)} · ${out.pages} page${out.pages > 1 ? 's' : ''}</dd><dt>Send to</dt><dd>${esc(to || 'Not set')}${cc ? '<br>cc ' + esc(cc) : ''}</dd></dl>
    ${out.blob.size > 20 * 1048576 ? '<p class="warn" style="margin-top:10px">This file is over 20 MB and may be rejected by email. Remove some photos or send it by OneDrive link.</p>' : ''}
    <div class="stack" style="margin-top:14px">
      ${canShare ? `<button class="btn pri" data-share>${I.send}Email / share PDF</button><p class="hint" style="margin:-2px 0 4px">Choose Outlook or Gmail. The PDF is attached. Enter <b>${esc(to)}</b> as recipient if it is not filled in.</p>` : ''}
      <button class="btn ${canShare ? '' : 'pri'}" data-mail>${I.send}${canShare ? 'Open email draft (attach PDF yourself)' : 'Download PDF and open email'}</button>
      <button class="btn" data-dl>${I.pdf}Download / view PDF</button>
      <button class="btn ghost" data-copy>Copy email text</button>
      ${cur.status !== 'sent' ? '<button class="btn ghost" data-sent>Mark as sent</button>' : ''}
      <button class="btn ghost" data-close>Close</button>
    </div>`, (s, close) => {
    const dl = () => { if (window.__saveFile) return window.__saveFile(out.filename, out.blob); const a = document.createElement('a'); a.href = URL.createObjectURL(out.blob); a.download = out.filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
    s.querySelector('[data-share]')?.addEventListener('click', async () => {
      try { await navigator.share({ files: [file], title: subject, text: body }); await markSent(); close(); renderSurveyKeep(); toast('Shared. Survey marked as sent.'); }
      catch (e) { if (e.name !== 'AbortError') toast('Sharing failed: ' + e.message); }
    });
    s.querySelector('[data-mail]').onclick = () => { if (!canShare) dl(); setTimeout(() => { location.href = mailto; }, 400); toast(canShare ? 'Attach the PDF from Downloads before sending' : 'PDF downloaded. Attach it to the email.', 5000); };
    s.querySelector('[data-dl]').onclick = dl;
    s.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(subject + '\n\n' + body); toast('Email text copied'); } catch { toast('Copy not allowed here'); } };
    s.querySelector('[data-sent]')?.addEventListener('click', async () => { await markSent(); close(); renderSurveyKeep(); toast('Marked as sent'); });
  });
}
async function previewFlow() {
  const out = await makePdf(); if (!out) return;
  const u = URL.createObjectURL(out.blob);
  const w = window.__saveFile ? null : window.open(u, '_blank');
  if (window.__saveFile) { window.__saveFile(out.filename, out.blob); return; }
  if (!w) { const a = document.createElement('a'); a.href = u; a.download = out.filename; a.click(); }
  setTimeout(() => URL.revokeObjectURL(u), 120000);
}

// ---------- settings ----------
async function renderSettings() {
  $('#act').classList.add('hidden');
  let est = '';
  try { const e = await navigator.storage.estimate(); est = `${(e.usage / 1048576).toFixed(1)} MB used of about ${(e.quota / 1073741824).toFixed(1)} GB available`; } catch {}
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
  view.innerHTML = `
    <section class="sec"><header><h2>SETTINGS</h2></header><div class="bd"><div class="grid">
      <label class="f"><span>Your name <small>(fills "Survey conducted by")</small></span><input data-s="surveyor" value="${esc(settings.surveyor)}"></label>
      <label class="f"><span>Send reports to</span><input data-s="officeTo" type="email" inputmode="email" value="${esc(settings.officeTo)}"></label>
      <label class="f"><span>Cc <small>(optional)</small></span><input data-s="officeCc" type="email" inputmode="email" value="${esc(settings.officeCc)}"></label>
      <label class="f"><span>Form revision on PDF</span><input data-s="formRev" value="${esc(settings.formRev)}"></label>
      <label class="f"><span>Photo quality</span><select data-s="quality"><option value="standard"${settings.quality !== 'high' ? ' selected' : ''}>Standard (smaller email)</option><option value="high"${settings.quality === 'high' ? ' selected' : ''}>High (larger files)</option></select></label>
    </div></div></section>
    <section class="sec"><header><h2>DATA ON THIS DEVICE</h2></header><div class="bd">
      <p class="hint" style="margin-top:0">Surveys are stored only on this phone. ${esc(est)}. Storage protection: <b>${persisted ? 'on' : 'off'}</b>.</p>
      <div class="stack" style="display:grid;gap:8px">
        ${persisted ? '' : '<button class="btn" id="persistBtn">Protect storage from automatic clean-up</button>'}
        <button class="btn" id="expBtn">Back up all surveys (file)</button>
        <button class="btn" id="impBtn">Restore from backup file</button>
      </div>
      <p class="hint">Back up regularly, or after a survey is sent, delete it. If the app is removed or browser data is cleared, surveys that were not sent or backed up are lost.</p>
    </div></section>
    <p class="hint" style="text-align:center">Kaizen Site Survey v${APP_VERSION} · Form SCR-001</p>`;
  view.oninput = view.onchange = (e) => { const k = e.target.dataset.s; if (!k) return; settings[k] = e.target.value; kv.set('settings', settings); };
  view.onclick = null;
  $('#persistBtn') && ($('#persistBtn').onclick = async () => { const ok = await navigator.storage.persist(); toast(ok ? 'Storage protected' : 'The browser did not allow it. Install the app to the home screen and try again.'); renderSettings(); });
  $('#expBtn').onclick = exportBackup;
  $('#impBtn').onclick = importBackup;
}
async function exportBackup() {
  toast('Preparing backup…', 10000);
  const all = await surveys.all(); const ph = [];
  for (const s of all) for (const p of await photos.forSurvey(s.id)) ph.push({ ...p, blob: undefined, data: await blobToDataURL(p.blob) });
  const blob = new Blob([JSON.stringify({ app: 'kaizen-survey', version: APP_VERSION, exported: new Date().toISOString(), surveys: all, photos: ph })], { type: 'application/json' });
  const name = `kaizen-surveys-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); toast('Backup shared'); return; } catch (e) { if (e.name === 'AbortError') return; } }
  if (window.__saveFile) { await window.__saveFile(name, blob); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(`Backup saved: ${all.length} surveys, ${ph.length} photos`);
}
function importBackup() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.onchange = async () => {
    try {
      const d = JSON.parse(await inp.files[0].text());
      if (d.app !== 'kaizen-survey' || !Array.isArray(d.surveys)) throw new Error('Not a Kaizen survey backup');
      const have = new Set((await surveys.all()).map((s) => s.id));
      const add = d.surveys.filter((s) => !have.has(s.id));
      for (const p of d.photos || []) if (add.some((s) => s.id === p.survey)) { const { data, ...rest } = p; await photos.put({ ...rest, blob: await dataURLToBlob(data) }); }
      for (const s of add) await surveys.put(s);
      toast(`Restored ${add.length} survey${add.length === 1 ? '' : 's'}${d.surveys.length - add.length ? `, ${d.surveys.length - add.length} already on device` : ''}`);
    } catch (e) { toast('Restore failed: ' + e.message, 5000); }
  };
  inp.click();
}

// ---------- start ----------
async function start() {
  settings = { ...DEF, ...(await kv.get('settings', {})) };
  $('#pdfBtn').onclick = previewFlow;
  $('#sendBtn').onclick = sendFlow;
  $('#back').onclick = (e) => { e.preventDefault(); location.hash = '#list'; };
  preloadFonts();
  await route();
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.__NO_SW) navigator.serviceWorker.register('sw.js').catch(() => {});
}
start().catch((e) => { view.innerHTML = `<p class="warn">The app could not start: ${esc(e.message)}. Make sure the browser is not in private mode.</p>`; });
