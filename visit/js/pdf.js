// Site Visit Report PDF (A4 portrait, jsPDF + AutoTable). Kaizen Interiors branding.
import { photos } from './db.js';
import { fmtDate, fileBase, progress } from './model.js';
import { forPdf } from './image.js';

const FONTS = [['Montserrat-Bold.ttf', 'Montserrat', 'bold'], ['Nunito-Regular.ttf', 'Nunito', 'normal'], ['Nunito-Bold.ttf', 'Nunito', 'bold']];
let fontData = null, fontPromise = null;
export let FONT_BASE = '../fonts/';
function b64(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
export function preloadFonts() {
  if (window.__FONTS) { fontData = FONTS.map(([f]) => window.__FONTS[f]); return Promise.resolve(true); }
  if (!fontPromise) {
    fontPromise = Promise.all(FONTS.map(([f]) => fetch(FONT_BASE + f).then((r) => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); })))
      .then((b) => { fontData = b.map(b64); return true; }).catch(() => { fontPromise = null; return false; });
  }
  return fontPromise;
}
export const pdfReady = () => !!(window.jspdf && window.jspdf.jsPDF);

const NAVY = [31, 58, 95], INK = [28, 36, 48], MUTED = [91, 100, 115], LINE = [205, 211, 219], HEAD = [236, 239, 243], ZEBRA = [248, 249, 251], AMBER = [183, 121, 11], GREEN = [46, 125, 50];
const FOOT = 'Kaizen Interiors | Jebel Ali, Dubai, UAE | info.kaizeninteriors@kpme.com';
const SLOGAN = 'Transforming Spaces · Preserving Assets · Creating Happiness';
const safe = (s) => String(s ?? '').replace(/✓/g, 'Yes').replace(/[\u{1F000}-\u{1FFFF}]/gu, '').trim();
const dash = (s) => safe(s) || '-';

export async function buildPdf(s, settings = {}, onStep = () => {}) {
  await preloadFonts();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  let H = 'helvetica', B = 'helvetica';
  if (fontData) { FONTS.forEach(([f, fam, st], i) => { doc.addFileToVFS(f, fontData[i]); doc.addFont(f, fam, st); }); H = 'Montserrat'; B = 'Nunito'; }
  const W = 210, M = 14, CW = W - 2 * M, BOTTOM = 278;
  let y = 14;
  const i = s.info;

  // header: logo (if set in Settings) or text wordmark, slogan underneath
  const logo = settings.logo;
  let drawn = false;
  if (logo && logo.data) {
    try {
      const lh = 13, lw = Math.min(70, lh * (logo.w / logo.h));
      doc.addImage(logo.data, logo.data.startsWith('data:image/png') ? 'PNG' : 'JPEG', M, y - 1, lw, lw / (logo.w / logo.h));
      drawn = true;
    } catch { drawn = false; }
  }
  if (!drawn) { doc.setFont(H, 'bold'); doc.setFontSize(16); doc.setTextColor(...NAVY); doc.text('KAIZEN INTERIORS', M, y + 5); }
  doc.setFont(B, 'normal'); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.text(SLOGAN, M, y + (drawn ? 15.5 : 10));
  doc.setFont(H, 'bold'); doc.setFontSize(13); doc.setTextColor(...NAVY); doc.text('SITE VISIT REPORT', W - M, y + 5, { align: 'right' });
  doc.setFont(B, 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
  doc.text(`Initial visit · Fit-out scope${i.ref ? '  |  Ref: ' + safe(i.ref) : ''}`, W - M, y + 10, { align: 'right' });
  y += drawn ? 18 : 13; doc.setDrawColor(...NAVY); doc.setLineWidth(0.5); doc.line(M, y, W - M, y); y += 4;

  const base = { margin: { left: M, right: M, bottom: 22, top: 16 }, theme: 'grid',
    styles: { font: B, fontSize: 8.4, textColor: INK, cellPadding: 1.5, lineColor: LINE, lineWidth: 0.1, valign: 'middle', overflow: 'linebreak' },
    headStyles: { font: H, fontStyle: 'bold', fillColor: HEAD, textColor: INK, fontSize: 7.6 }, alternateRowStyles: { fillColor: ZEBRA } };
  const after = (gap = 5) => { y = doc.lastAutoTable.finalY + gap; };
  const need = (h) => { if (y + h > BOTTOM) { doc.addPage(); y = 16; } };
  const bar = (t) => {
    need(18);
    doc.setFillColor(...NAVY); doc.roundedRect(M, y, CW, 6.5, 1.2, 1.2, 'F');
    doc.setFont(H, 'bold'); doc.setFontSize(8.6); doc.setTextColor(255, 255, 255); doc.text(t, M + 3, y + 4.5);
    y += 8;
  };
  const lab = { font: H, fontStyle: 'bold', textColor: MUTED, fontSize: 7.2, cellWidth: 33 };
  const kvTable = (rows) => {
    doc.autoTable({ ...base, startY: y, theme: 'plain', styles: { ...base.styles, cellPadding: { top: 1.1, bottom: 1.1, left: 1.5, right: 1.5 } },
      body: rows, columnStyles: { 0: lab, 2: lab }, didParseCell: (d) => { if (d.column.index % 2) d.cell.styles.fillColor = ZEBRA; } });
    after(4);
  };
  const textTable = (rows) => {
    const r = rows.filter(([, v]) => safe(v));
    if (!r.length) return;
    doc.autoTable({ ...base, startY: y, alternateRowStyles: {}, body: r.map(([a, b]) => [a, safe(b)]), styles: { ...base.styles, cellPadding: 2, valign: 'top' },
      columnStyles: { 0: { font: H, fontStyle: 'bold', fontSize: 7.4, textColor: MUTED, cellWidth: 42, fillColor: ZEBRA } } });
    after();
  };

  // project information
  const area = safe(i.area) ? safe(i.area) + ' m² (approx.)' : '';
  kvTable([
    ['Project Name', dash(i.project), 'Visit Date', dash(fmtDate(i.date) + (i.time ? '  ' + i.time : ''))],
    ['Client Name', dash(i.client), 'Location', dash([i.unit, i.location].filter(Boolean).join(', '))],
    ['Client Contact', dash([i.contact, i.phone, i.email].filter(Boolean).join(' · ')), 'GPS', dash(i.gps)],
    ['Visited By', dash(i.visitedBy), 'Met on Site', dash(i.metWith)],
    ['Premises Type', dash(i.premises), 'Site Status', dash(i.occupancy)],
    ['Approx. Area', dash(area), 'Lead Priority', dash(s.next.priority)],
  ]);

  // 1 brief
  const b = s.brief;
  bar('1 — CLIENT BRIEF');
  kvTable([
    ['Design Status', dash(b.design), 'Drawings', dash(b.drawings)],
    ['Budget Indication', dash(b.budget), 'Target Timeline', dash(b.timeline)],
    ['Decision Maker', dash(b.decision), '', ''],
  ]);
  y -= 1;
  textTable([['Client requirement', b.requirement]]);

  // 2 scope
  bar('2 — FIT-OUT SCOPE OF WORKS');
  const inc = s.scope.filter((x) => x.inc === 'Yes' || x.inc === 'TBC' || (!x.inc && safe(x.notes)));
  const out = s.scope.filter((x) => x.inc === 'No').map((x) => safe(x.item)).filter(Boolean);
  const stColor = { Yes: GREEN, TBC: AMBER };
  doc.autoTable({ ...base, startY: y,
    head: [['No.', 'Work Item / Trade', 'In Scope', 'Notes']],
    body: inc.length ? inc.map((x, k) => [k + 1, dash(x.item), safe(x.inc) || '-', safe(x.notes)]) : [[{ content: 'No scope items recorded', colSpan: 4, styles: { textColor: MUTED } }]],
    columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 58 }, 2: { cellWidth: 18, halign: 'center' } },
    didParseCell: (d) => { if (d.section === 'body' && d.column.index === 2 && stColor[d.cell.raw]) { d.cell.styles.textColor = stColor[d.cell.raw]; d.cell.styles.fontStyle = 'bold'; } } });
  after(2);
  doc.setFont(B, 'normal'); doc.setFontSize(7.6); doc.setTextColor(...MUTED);
  if (out.length) { const t = doc.splitTextToSize('Not in scope (per client): ' + out.join(', '), CW); need(t.length * 3.4); doc.text(t, M, y + 2); y += t.length * 3.4; }
  doc.text('TBC = to be confirmed with client before quoting. Scope is indicative only and subject to a detailed survey and drawings.', M, y + 2); y += 7;

  // 3 site
  const st = s.site;
  if (safe(st.condition) || safe(st.access) || safe(st.risks)) {
    bar('3 — SITE OBSERVATIONS');
    textTable([['Existing condition', st.condition], ['Access, working hours & building rules', st.access], ['Risks, constraints & items to confirm', st.risks]]);
  }

  // 4 next steps
  const n = s.next;
  bar('4 — NEXT STEPS');
  textTable([['Agreed actions', (n.actions || []).join('\n')], ['Follow-up date', fmtDate(n.followUp)], ['Other notes', n.notes]]);
  if (!(n.actions || []).length && !n.followUp && !safe(n.notes)) { doc.setFont(B, 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED); doc.text('No next steps recorded.', M, y + 2); y += 7; }

  // 5 photos
  const list = s.photos;
  if (list.length) {
    doc.addPage(); y = 16;
    bar(`5 — SITE PHOTOS (${list.length})`);
    const gap = 5, cw = (CW - gap) / 2, ih = 64, rowH = ih + 13;
    let col = 0;
    for (let k = 0; k < list.length; k++) {
      onStep(`Adding photo ${k + 1} of ${list.length}`);
      const p = list[k];
      const rec = await photos.get(p.id);
      if (col === 0 && y + rowH > BOTTOM) { doc.addPage(); y = 16; }
      const x = M + col * (cw + gap);
      doc.setFillColor(...ZEBRA); doc.setDrawColor(...LINE); doc.setLineWidth(0.15); doc.rect(x, y, cw, ih, 'FD');
      if (rec && rec.blob) {
        const im = await forPdf(rec.blob);
        const k2 = Math.min(cw / im.w, ih / im.h), w = im.w * k2, h = im.h * k2;
        doc.addImage(im.data, 'JPEG', x + (cw - w) / 2, y + (ih - h) / 2, w, h, undefined, 'FAST');
      }
      doc.setFont(H, 'bold'); doc.setFontSize(7.4); doc.setTextColor(...NAVY);
      const head = `${p.kind === 'sketch' ? 'S' : 'P'}${k + 1}  ·  ${safe(p.tag || 'General')}`;
      doc.text(doc.splitTextToSize(head, cw)[0], x, y + ih + 4);
      if (p.caption) { doc.setFont(B, 'normal'); doc.setFontSize(7.6); doc.setTextColor(...INK); doc.text(doc.splitTextToSize(safe(p.caption), cw).slice(0, 2), x, y + ih + 7.6); }
      col = 1 - col; if (col === 0) y += rowH;
    }
  }

  // footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(M, 283, W - M, 283);
    doc.setFont(B, 'normal'); doc.setFontSize(7); doc.setTextColor(...MUTED);
    doc.text(FOOT, M, 287.5);
    doc.text('CONFIDENTIAL — For internal use and quote preparation only.', W - M, 287.5, { align: 'right' });
    doc.text(`Prepared by ${safe(i.visitedBy) || 'Kaizen Interiors'}  |  Page ${p} of ${pages}`, W - M, 291, { align: 'right' });
  }
  const pr = progress(s);
  doc.setProperties({ title: `Site Visit Report - ${safe(i.project)}`, subject: `${pr.inScope} scope items, ${pr.photos} photos`, author: safe(i.visitedBy), creator: 'Kaizen Site Visit app' });
  return { blob: doc.output('blob'), filename: fileBase(s) + '.pdf', pages };
}
