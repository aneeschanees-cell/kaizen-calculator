// Site Condition Report PDF (A4, jsPDF + AutoTable). Layout follows form SCR-001.
import { photos } from './db.js';
import { roomArea, totalArea, f2, fmtDate, fileBase, FORM_REF, progress } from './model.js';
import { forPdf } from './image.js';

const FONTS = [['Montserrat-Bold.ttf', 'Montserrat', 'bold'], ['Nunito-Regular.ttf', 'Nunito', 'normal'], ['Nunito-Bold.ttf', 'Nunito', 'bold']];
let fontData = null, fontPromise = null;
export let FONT_BASE = '../fonts/';
export const setFontBase = (b) => { FONT_BASE = b; };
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

const NAVY = [31, 58, 95], INK = [28, 36, 48], MUTED = [91, 100, 115], LINE = [205, 211, 219], HEAD = [236, 239, 243], ZEBRA = [248, 249, 251], AMBER = [183, 121, 11];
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
  const rev = settings.formRev || 'Rev. 2';

  // header
  doc.setFont(H, 'bold'); doc.setFontSize(16); doc.setTextColor(...NAVY); doc.text('KAIZEN INTERIORS', M, y + 5);
  doc.setFont(B, 'normal'); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.text(SLOGAN, M, y + 10);
  doc.setFont(H, 'bold'); doc.setFontSize(13); doc.setTextColor(...NAVY); doc.text('SITE CONDITION REPORT', W - M, y + 5, { align: 'right' });
  doc.setFont(B, 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED); doc.text(`Form: ${FORM_REF}  |  ${rev}${s.info.ref ? '  |  Ref: ' + safe(s.info.ref) : ''}`, W - M, y + 10, { align: 'right' });
  y += 13; doc.setDrawColor(...NAVY); doc.setLineWidth(0.5); doc.line(M, y, W - M, y); y += 4;

  const base = { margin: { left: M, right: M, bottom: 22, top: 16 }, theme: 'grid',
    styles: { font: B, fontSize: 8.4, textColor: INK, cellPadding: 1.5, lineColor: LINE, lineWidth: 0.1, valign: 'middle', overflow: 'linebreak' },
    headStyles: { font: H, fontStyle: 'bold', fillColor: HEAD, textColor: INK, fontSize: 7.6 }, alternateRowStyles: { fillColor: ZEBRA } };
  const after = (gap = 5) => { y = doc.lastAutoTable.finalY + gap; };
  const need = (h) => { if (y + h > BOTTOM) { doc.addPage(); y = 16; } };
  const bar = (t) => {
    need(16);
    doc.setFillColor(...NAVY); doc.roundedRect(M, y, CW, 6.5, 1.2, 1.2, 'F');
    doc.setFont(H, 'bold'); doc.setFontSize(8.6); doc.setTextColor(255, 255, 255); doc.text(t, M + 3, y + 4.5);
    y += 8;
  };

  // project information
  const i = s.info;
  const lab = { font: H, fontStyle: 'bold', textColor: MUTED, fontSize: 7.2, cellWidth: 35 };
  const time = i.time ? '  ' + i.time : '';
  doc.autoTable({ ...base, startY: y, theme: 'plain', styles: { ...base.styles, cellPadding: { top: 1.1, bottom: 1.1, left: 1.5, right: 1.5 } },
    body: [
      ['Project Name', dash(i.project), 'Survey Date', dash(fmtDate(i.date) + time)],
      ['Client Name', dash(i.client), 'Project Location', dash([i.unit, i.location].filter(Boolean).join(', '))],
      ['Client Contact', dash([i.contact, i.phone, i.email].filter(Boolean).join(' · ')), 'GPS', dash(i.gps)],
      ['Survey Conducted By', dash(i.surveyor), 'Site Contact', dash(i.siteContact)],
      ['Premises Type', dash(i.premises), 'Site Status', dash(i.occupancy)],
    ],
    columnStyles: { 0: lab, 2: lab }, didParseCell: (d) => { if (d.column.index % 2) d.cell.styles.fillColor = ZEBRA; } });
  after(4);

  // 1 rooms
  bar('SECTION 1 — SPACE & ROOM MEASUREMENTS');
  const rooms = s.rooms.filter((r) => r.name.trim() || r.l || r.w || r.h || r.area || r.notes);
  const R = { halign: 'right' };
  doc.autoTable({ ...base, startY: y,
    head: [['No.', 'Space / Area Name', { content: 'Length (m)', styles: R }, { content: 'Width (m)', styles: R }, { content: 'Height (m)', styles: R }, { content: 'Area (m²)', styles: R }, 'Ceiling Type', 'Notes']],
    body: rooms.length ? rooms.map((r, k) => [k + 1, dash(r.name), { content: safe(r.l), styles: R }, { content: safe(r.w), styles: R }, { content: safe(r.h), styles: R },
      { content: f2(roomArea(r)) + (r.area !== '' && r.area != null ? ' *' : ''), styles: R }, safe(r.ceiling), safe(r.notes)]) : [[{ content: 'No spaces recorded', colSpan: 8, styles: { textColor: MUTED } }]],
    foot: rooms.length ? [[{ content: 'Total measured area', colSpan: 5, styles: { halign: 'right' } }, { content: f2(totalArea(s)), styles: R }, { content: rooms.some((r) => r.area !== '' && r.area != null) ? '* area entered manually (irregular space)' : '', colSpan: 2, styles: { fontStyle: 'normal', textColor: MUTED, fontSize: 7 } }]] : [],
    footStyles: { font: H, fontStyle: 'bold', fillColor: HEAD, textColor: INK, fontSize: 8 },
    columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 38 }, 2: { cellWidth: 15 }, 3: { cellWidth: 15 }, 4: { cellWidth: 15 }, 5: { cellWidth: 17 }, 6: { cellWidth: 24 } } });
  after();

  // 2 checklist
  bar('SECTION 2 — EXISTING CONDITIONS & SERVICES CHECKLIST');
  const condColor = { Poor: [179, 38, 30], Fair: AMBER };
  doc.autoTable({ ...base, startY: y,
    head: [['No.', 'Item / System', 'Condition', { content: 'Qty', styles: R }, 'Retain / Demo / New', 'Notes']],
    body: s.checklist.map((c, k) => [k + 1, safe(c.item), safe(c.cond), { content: safe(c.qty), styles: R }, safe(c.action), safe(c.notes)]),
    columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 52 }, 2: { cellWidth: 18 }, 3: { cellWidth: 12 }, 4: { cellWidth: 26 } },
    didParseCell: (d) => { if (d.section === 'body' && d.column.index === 2 && condColor[d.cell.raw]) { d.cell.styles.textColor = condColor[d.cell.raw]; d.cell.styles.fontStyle = 'bold'; } } });
  after();

  // 3 authority
  bar('SECTION 3 — BUILDING AUTHORITY & LANDLORD REQUIREMENTS');
  doc.autoTable({ ...base, startY: y,
    head: [['No.', 'Requirement', 'Yes / No / N/A', 'Details / Notes']],
    body: s.authority.map((a, k) => [k + 1, safe(a.req), safe(a.status), safe(a.notes)]),
    columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 82 }, 2: { cellWidth: 24 } } });
  after();

  // 4 notes
  bar("SECTION 4 — SURVEYOR'S NOTES & QUOTE CONSIDERATIONS");
  const n = s.notes;
  const nrows = [['Scope requested by client', n.scope], ['Key observations, risks & assumptions', n.observations], ['Client budget indication', n.budget], ['Target start / completion', n.timeline]]
    .map(([a, b]) => [a, dash(b)]);
  doc.autoTable({ ...base, startY: y, alternateRowStyles: {}, body: nrows, styles: { ...base.styles, cellPadding: 2, valign: 'top' },
    columnStyles: { 0: { font: H, fontStyle: 'bold', fontSize: 7.4, textColor: MUTED, cellWidth: 42, fillColor: ZEBRA } } });
  after();

  // 5 sign-off
  bar('SECTION 5 — SURVEY SIGN-OFF & ACKNOWLEDGEMENT');
  need(40);
  doc.setFont(B, 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
  doc.text('I / We confirm the information above is accurate and was gathered during a physical site visit on the date stated.', M, y + 2); y += 5;
  const sigs = [['Surveyor', s.sign.name || i.surveyor, s.sign.img, fmtDate(s.sign.date)]];
  if (s.client.name || s.client.img) sigs.push(['Client representative (optional)', s.client.name, s.client.img, fmtDate(s.sign.date)]);
  const colW = (CW - 4) / 2;
  sigs.forEach(([role, name, img, date], k) => {
    const x = M + k * (colW + 4);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.roundedRect(x, y, colW, 30, 1.5, 1.5, 'S');
    doc.setFont(H, 'bold'); doc.setFontSize(7); doc.setTextColor(...MUTED); doc.text(role.toUpperCase(), x + 3, y + 4.5);
    if (img) { try { doc.addImage(img, 'PNG', x + 3, y + 6, 50, 16); } catch {} }
    doc.setDrawColor(...LINE); doc.line(x + 3, y + 23, x + colW - 3, y + 23);
    doc.setFont(B, 'bold'); doc.setFontSize(8.5); doc.setTextColor(...INK); doc.text(dash(name), x + 3, y + 27.5);
    doc.setFont(B, 'normal'); doc.setTextColor(...MUTED); doc.text('Date: ' + dash(date), x + colW - 3, y + 27.5, { align: 'right' });
  });
  y += 34;

  // 6 photos
  const list = s.photos;
  if (list.length) {
    doc.addPage(); y = 16;
    bar(`SECTION 6 — SITE PHOTOS & SKETCHES (${list.length})`);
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
    doc.text(`This document remains the property of Kaizen Interiors.  |  Page ${p} of ${pages}`, W - M, 291, { align: 'right' });
  }
  const pr = progress(s);
  doc.setProperties({ title: `Site Condition Report - ${safe(i.project)}`, subject: `${FORM_REF} ${pr.rooms} spaces, ${pr.photos} photos`, author: safe(i.surveyor), creator: 'Kaizen Site Survey app' });
  return { blob: doc.output('blob'), filename: fileBase(s) + '.pdf', pages };
}
