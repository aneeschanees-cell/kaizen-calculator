// Site Visit Report PDF: one A4 portrait page (jsPDF + AutoTable), Kaizen Interiors design system.
// The page always fits on one sheet: text steps down in size, then photo rows drop to an appendix page.
import { photos } from './db.js';
import { fmtDate, fileBase, progress } from './model.js';
import { forPdf } from './image.js';

const FONTS = [['Montserrat-Bold.ttf', 'Montserrat', 'bold'], ['Nunito-Regular.ttf', 'Nunito', 'normal'], ['Nunito-Bold.ttf', 'Nunito', 'bold']];
let fontData = null, fontPromise = null, logoData = null;
export let FONT_BASE = '../fonts/';
export let LOGO_URL = 'img/kaizen-lockup.png';
function b64(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
export function preloadFonts() {
  if (window.__FONTS) { fontData = FONTS.map(([f]) => window.__FONTS[f]); logoData = window.__LOGO || null; return Promise.resolve(true); }
  if (!fontPromise) {
    fontPromise = Promise.all([
      ...FONTS.map(([f]) => fetch(FONT_BASE + f).then((r) => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); })),
      fetch(LOGO_URL).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null),
    ]).then((b) => { const lg = b.pop(); fontData = b.map(b64); logoData = lg ? 'data:image/png;base64,' + b64(lg) : null; return true; })
      .catch(() => { fontPromise = null; return false; });
  }
  return fontPromise;
}
export const pdfReady = () => !!(window.jspdf && window.jspdf.jsPDF);

// Design system colours (Kaizen Interiors tokens)
const INK = [0, 0, 0], MUTED = [110, 110, 110], LINE = [219, 219, 219], HEAD = [240, 240, 240], ZEBRA = [250, 250, 250], GOLD = [213, 171, 52], METAL = [131, 132, 131];
const FOOT = 'Kaizen Interiors | Jebel Ali, Dubai, UAE | info.kaizeninteriors@kpme.com';
const SLOGAN = 'Transforming Spaces · Preserving Assets · Creating Happiness';
const LOGO_AR = 900 / 600; // trimmed lockup, width / height
const safe = (s) => String(s ?? '').replace(/✓/g, 'Yes').replace(/[\u{1F000}-\u{1FFFF}]/gu, '').trim();
const dash = (s) => safe(s) || '-';
const MAX_ON_PAGE = 6; // photos on the one-page sheet (3 per row)

export async function buildPdf(s, settings = {}, onStep = () => {}) {
  await preloadFonts();
  // prepare photo images once
  const imgs = [];
  for (let k = 0; k < s.photos.length; k++) {
    onStep(`Preparing photo ${k + 1} of ${s.photos.length}`);
    const rec = await photos.get(s.photos[k].id);
    let im = null;
    try { if (rec && rec.blob) im = await forPdf(rec.blob, 1000, 0.66); } catch (e) { console.warn('photo skipped', e); }
    imgs.push(im); // a photo that cannot be read prints as a labelled blank box, it does not stop the report
  }
  // try the largest text and most photos that still fit on one page
  const maxRows = Math.ceil(Math.min(s.photos.length, MAX_ON_PAGE) / 3);
  let last = null;
  outer: for (let rows = maxRows; rows >= 0; rows--) for (const fs of [1, 0.92, 0.85, 0.78]) {
    onStep('Laying out page');
    last = render(s, imgs, { fs, rows });
    if (last.fits) break outer;
  }
  return finish(last, s, imgs);
}

function render(s, imgs, { fs, rows }) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  let H = 'helvetica', B = 'helvetica';
  if (fontData) { FONTS.forEach(([f, fam, st], i) => { doc.addFileToVFS(f, fontData[i]); doc.addFont(f, fam, st); }); H = 'Montserrat'; B = 'Nunito'; }
  const W = 210, M = 12, CW = W - 2 * M, BOTTOM = 280;
  const z = (n) => n * fs;
  const i = s.info;
  let y = 10;

  // header: approved lockup (black on white) left, title right
  if (logoData) { const lh = 17; doc.addImage(logoData, 'PNG', M - 1, y - 1, lh * LOGO_AR, lh); }
  else { doc.setFont(H, 'bold'); doc.setFontSize(15); doc.setTextColor(...INK); doc.text('kaizen interiors', M, y + 8); }
  doc.setFont(H, 'bold'); doc.setFontSize(14); doc.setTextColor(...INK); doc.setCharSpace(0.6);
  doc.text('SITE VISIT REPORT', W - M, y + 5, { align: 'right' }); doc.setCharSpace(0);
  doc.setFont(B, 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
  doc.text(`${fmtDate(i.date)}${i.time ? '  ' + i.time : ''}${i.ref ? '   |   Ref: ' + safe(i.ref) : ''}`, W - M, y + 10, { align: 'right' });
  doc.text(SLOGAN, W - M, y + 14, { align: 'right' });
  y += 18; doc.setDrawColor(...INK); doc.setLineWidth(0.35); doc.line(M, y, W - M, y); y += 3;

  const base = { margin: { left: M, right: M, bottom: 18, top: 12 }, theme: 'grid', pageBreak: 'avoid',
    styles: { font: B, fontSize: z(7.8), textColor: INK, cellPadding: { top: z(1.1), bottom: z(1.1), left: 1.4, right: 1.4 }, lineColor: LINE, lineWidth: 0.1, valign: 'middle', overflow: 'linebreak' },
    headStyles: { font: H, fontStyle: 'bold', fillColor: HEAD, textColor: INK, fontSize: z(6.8) }, alternateRowStyles: {} };
  const lab = { font: H, fontStyle: 'bold', textColor: MUTED, fontSize: z(6.4), cellWidth: 28, fillColor: ZEBRA };
  const after = (gap = 3) => { y = doc.lastAutoTable.finalY + gap; };
  const head = (t) => {
    doc.setFont(H, 'bold'); doc.setFontSize(z(7.6)); doc.setTextColor(...INK); doc.setCharSpace(0.5);
    doc.text(t, M, y + 3); doc.setCharSpace(0);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(M, y + 4.4, W - M, y + 4.4);
    y += z(5) + 1;
  };
  const kv = (rows) => { doc.autoTable({ ...base, startY: y, body: rows, columnStyles: { 0: lab, 2: lab } }); after(); };

  // project details
  kv([
    ['Project', dash(i.project), 'Client', dash(i.client)],
    ['Location', dash([i.unit, i.location].filter(Boolean).join(', ')), 'Contact', dash([i.contact, i.phone].filter(Boolean).join(' · '))],
    ['Premises / status', dash([i.premises, i.occupancy].filter(Boolean).join(' · ')), 'Approx. area', safe(i.area) ? safe(i.area) + ' m²' : '-'],
    ['Visited by', dash(i.visitedBy), 'Met on site', dash(i.metWith)],
  ]);

  // 1 brief
  const b = s.brief;
  head('CLIENT BRIEF');
  const brief = [];
  if (safe(b.requirement)) brief.push([{ content: 'Requirement', styles: lab }, { content: safe(b.requirement), colSpan: 3 }]);
  brief.push(['Design status', dash(b.design), 'Drawings', dash(b.drawings)]);
  brief.push(['Budget', dash(b.budget), 'Target timeline', dash(b.timeline)]);
  if (safe(b.decision)) brief.push([{ content: 'Decision maker', styles: lab }, { content: safe(b.decision), colSpan: 3 }]);
  kv(brief);

  // 2 scope
  head('FIT-OUT SCOPE OF WORKS');
  const inc = s.scope.filter((x) => x.inc === 'Yes' || x.inc === 'TBC' || (!x.inc && safe(x.notes)));
  const out = s.scope.filter((x) => x.inc === 'No').map((x) => safe(x.item)).filter(Boolean);
  // two items per row keeps the list short; notes sit under the item name
  const cell = (x) => (x ? safe(x.item) + (safe(x.notes) ? '\n' + safe(x.notes) : '') : '');
  const body = [];
  for (let k = 0; k < inc.length; k += 2) { const a = inc[k], c = inc[k + 1]; body.push([cell(a), a ? a.inc || '-' : '', cell(c), c ? c.inc || '-' : '']); }
  const half = (CW) / 2, stW = 12;
  doc.autoTable({ ...base, startY: y,
    head: [['Work item / notes', { content: 'Scope', styles: { halign: 'center' } }, 'Work item / notes', { content: 'Scope', styles: { halign: 'center' } }]],
    body: body.length ? body : [[{ content: 'No scope items recorded', colSpan: 4, styles: { textColor: MUTED } }]],
    columnStyles: { 0: { cellWidth: half - stW }, 1: { cellWidth: stW, halign: 'center' }, 2: { cellWidth: half - stW }, 3: { cellWidth: stW, halign: 'center' } },
    didParseCell: (d) => {
      if (d.section !== 'body') return;
      if (d.column.index % 2 === 1) { d.cell.styles.font = H; d.cell.styles.fontStyle = 'bold'; d.cell.styles.fontSize = z(6.8); if (d.cell.raw === 'TBC') d.cell.styles.fillColor = GOLD; }
    },
});
  after(1.5);
  doc.setFont(B, 'normal'); doc.setFontSize(z(6.8)); doc.setTextColor(...MUTED);
  const note = (out.length ? 'Not in scope: ' + out.join(', ') + '.  ' : '') + 'TBC = to confirm with client. Scope is indicative, subject to detailed survey and drawings.';
  const nl = doc.splitTextToSize(note, CW); doc.text(nl, M, y + 2); y += nl.length * z(2.9) + 2.5;

  // 3 site + next steps side by side
  const st = s.site, n = s.next;
  const siteRows = [['Existing condition', st.condition], ['Access & rules', st.access], ['Risks / to confirm', st.risks]].filter(([, v]) => safe(v)).map(([a, v]) => [a, safe(v)]);
  const nextRows = [];
  if ((n.actions || []).length) nextRows.push(['Actions', n.actions.map((a) => '• ' + a).join('\n')]);
  if (n.followUp) nextRows.push(['Follow-up', fmtDate(n.followUp)]);
  if (n.priority) nextRows.push(['Lead priority', n.priority]);
  if (safe(n.notes)) nextRows.push(['Notes', safe(n.notes)]);
  const colGap = 5, colW = (CW - colGap) / 2;
  const y0 = y;
  const lab2 = { ...lab, cellWidth: 24 };
  let yL = y, yR = y;
  const sub = (t, x) => { doc.setFont(H, 'bold'); doc.setFontSize(z(7.6)); doc.setTextColor(...INK); doc.setCharSpace(0.5); doc.text(t, x, y0 + 3); doc.setCharSpace(0); doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(x, y0 + 4.4, x + colW, y0 + 4.4); };
  sub('SITE OBSERVATIONS', M); sub('NEXT STEPS', M + colW + colGap);
  const tY = y0 + z(5) + 1;
  doc.autoTable({ ...base, startY: tY, margin: { ...base.margin, left: M, right: W - M - colW }, tableWidth: colW, body: siteRows.length ? siteRows : [['-', 'None recorded']], columnStyles: { 0: lab2 }, styles: { ...base.styles, valign: 'top' } });
  yL = doc.lastAutoTable.finalY; const pL = doc.getNumberOfPages();
  doc.setPage(1);
  doc.autoTable({ ...base, startY: tY, margin: { ...base.margin, left: M + colW + colGap, right: M }, tableWidth: colW, body: nextRows.length ? nextRows : [['-', 'None recorded']], columnStyles: { 0: lab2 }, styles: { ...base.styles, valign: 'top' } });
  yR = doc.lastAutoTable.finalY;
  y = Math.max(yL, yR) + 3;
  let fits = doc.getNumberOfPages() === 1 && pL === 1;

  // photos: up to rows x 3 on the sheet
  const n0 = Math.min(s.photos.length, rows * 3, MAX_ON_PAGE);
  let shown = 0;
  if (fits && n0) {
    const gap = 3, pw = (CW - 2 * gap) / 3, ph = pw * 0.68, cap = 6.5, rowH = ph + cap;
    const need = Math.ceil(n0 / 3) * rowH + z(5) + 2;
    if (y + need > BOTTOM) fits = false;
    else {
      head(`SITE PHOTOS${s.photos.length > n0 ? ` (${n0} of ${s.photos.length}, rest in appendix)` : ` (${n0})`}`);
      for (let k = 0; k < n0; k++) {
        const x = M + (k % 3) * (pw + gap), yy = y + Math.floor(k / 3) * rowH;
        drawPhoto(doc, s.photos[k], imgs[k], k, x, yy, pw, ph, H, B);
      }
      shown = n0;
      y += Math.ceil(n0 / 3) * rowH;
    }
  }
  if (y > BOTTOM) fits = false;
  return { doc, fits, shown, H, B };
}

function drawPhoto(doc, p, im, k, x, y, w, h, H, B) {
  doc.setFillColor(...ZEBRA); doc.setDrawColor(...LINE); doc.setLineWidth(0.15); doc.rect(x, y, w, h, 'FD');
  if (!im) { doc.setFont(B, 'normal'); doc.setFontSize(7); doc.setTextColor(...MUTED); doc.text('Photo could not be read. Re-add it in the app.', x + w / 2, y + h / 2, { align: 'center', maxWidth: w - 4 }); }
  if (im) { const k2 = Math.min(w / im.w, h / im.h), iw = im.w * k2, ih = im.h * k2; doc.addImage(im.data, 'JPEG', x + (w - iw) / 2, y + (h - ih) / 2, iw, ih, undefined, 'FAST'); }
  const label = `${p.kind === 'sketch' ? 'S' : 'P'}${k + 1}  ${safe(p.caption) || safe(p.tag) || ''}`;
  doc.setFont(B, 'normal'); doc.setFontSize(6.6); doc.setTextColor(...INK);
  doc.text(doc.splitTextToSize(label, w)[0], x, y + h + 3.2);
}

function finish({ doc, shown, H, B, fits }, s, imgs) {
  // appendix pages for photos that did not fit on the sheet
  const rest = s.photos.length - shown;
  if (rest > 0) {
    const W = 210, M = 12, CW = W - 2 * M, gap = 4, pw = (CW - gap) / 2, ph = pw * 0.72, rowH = ph + 9;
    let y = 0, col = 0;
    for (let k = shown; k < s.photos.length; k++) {
      if (y === 0 || (col === 0 && y + rowH > 280)) {
        doc.addPage(); y = 14;
        doc.setFont(H, 'bold'); doc.setFontSize(9); doc.setTextColor(...INK); doc.setCharSpace(0.5);
        doc.text(`APPENDIX: SITE PHOTOS  |  ${safe(s.info.project)}`, M, y); doc.setCharSpace(0);
        doc.setDrawColor(...INK); doc.setLineWidth(0.3); doc.line(M, y + 2, W - M, y + 2); y += 6;
      }
      const x = M + col * (pw + gap);
      drawPhoto(doc, s.photos[k], imgs[k], k, x, y, pw, ph, H, B);
      col = 1 - col; if (col === 0) y += rowH;
    }
  }
  const pages = doc.getNumberOfPages(), W = 210, M = 12;
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...METAL); doc.setLineWidth(0.2); doc.line(M, 285, W - M, 285);
    doc.setFont(B, 'normal'); doc.setFontSize(6.8); doc.setTextColor(...MUTED);
    doc.text(FOOT, M, 289);
    doc.text(`Confidential, for quote preparation  |  Page ${p} of ${pages}`, W - M, 289, { align: 'right' });
  }
  const pr = progress(s);
  doc.setProperties({ title: `Site Visit Report - ${safe(s.info.project)}`, subject: `${pr.inScope} scope items, ${pr.photos} photos`, author: safe(s.info.visitedBy), creator: 'Kaizen Site Visit app' });
  return { blob: doc.output('blob'), filename: fileBase(s) + '.pdf', pages, onePage: pages === 1, overflow: !fits };
}
