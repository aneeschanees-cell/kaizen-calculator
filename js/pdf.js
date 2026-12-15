// PDF report builder (jsPDF + AutoTable, fonts embedded so the PDF matches the app).
import { money, qty, fmtSummary, fmtBreak, fieldValueText, today } from './format.js';

const FONTS = [
  ['Montserrat-Bold.ttf', 'Montserrat', 'bold'],
  ['Nunito-Regular.ttf', 'Nunito', 'normal'],
  ['Nunito-Bold.ttf', 'Nunito', 'bold'],
];
let fontData = null, fontPromise = null;
function b64(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
export function preloadFonts() {
  if (!fontPromise) {
    fontPromise = Promise.all(FONTS.map(([f]) => fetch('fonts/' + f).then((r) => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); })))
      .then((bufs) => { fontData = bufs.map(b64); return true; })
      .catch(() => { fontData = null; fontPromise = null; return false; });
  }
  return fontPromise;
}
export const fontsReady = () => !!fontData;
export const pdfReady = () => !!(window.jspdf && window.jspdf.jsPDF);

const NAVY = [31, 58, 95], INK = [28, 36, 48], MUTED = [91, 100, 115], LINE = [214, 219, 226], HEAD = [236, 239, 243], AMBER = [183, 121, 11];
const FOOT = 'Kaizen Interiors | Jebel Ali, Dubai, UAE | info.kaizeninteriors@kpme.com';
const SLOGAN = 'Transforming Spaces · Preserving Assets · Creating Happiness';

// PDF fonts are subset to Latin; swap symbols that may be missing for safe text
const safe = (s) => String(s ?? '').replace(/⌈/g, 'ceil(').replace(/⌉/g, ')').replace(/⌊/g, 'floor(').replace(/⌋/g, ')').replace(/Σ/g, 'Sum of').replace(/−/g, '-').replace(/≈/g, '~');

export function buildPdf({ mod, v, meta, res, settings }) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  let H = 'helvetica', B = 'helvetica';
  if (fontData) {
    FONTS.forEach(([f, fam, st], i) => { doc.addFileToVFS(f, fontData[i]); doc.addFont(f, fam, st); });
    H = 'Montserrat'; B = 'Nunito';
  }
  const W = 210, M = 15;
  let y = 15;
  // header
  doc.setFont(H, 'bold'); doc.setFontSize(16); doc.setTextColor(...NAVY);
  doc.text(settings.company || 'Kaizen Interiors', M, y + 4);
  doc.setFont(B, 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
  doc.text(SLOGAN, M, y + 9);
  doc.setFont(H, 'bold'); doc.setFontSize(11); doc.setTextColor(...INK);
  doc.text('Calculation Report', W - M, y + 4, { align: 'right' });
  doc.setFont(B, 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED);
  doc.text(mod.title, W - M, y + 9, { align: 'right' });
  y += 13; doc.setDrawColor(...NAVY); doc.setLineWidth(0.6); doc.line(M, y, W - M, y);
  y += 7;
  doc.setFont(H, 'bold'); doc.setFontSize(14); doc.setTextColor(...INK);
  const title = doc.splitTextToSize(safe(meta.title || mod.title), W - 2 * M);
  doc.text(title, M, y); y += title.length * 6 + 1;

  const base = { margin: { left: M, right: M, bottom: 20 }, styles: { font: B, fontSize: 9, textColor: INK, cellPadding: 1.8, lineColor: LINE, lineWidth: 0.1 },
    headStyles: { font: H, fontStyle: 'bold', fillColor: HEAD, textColor: INK, fontSize: 8.5 }, theme: 'grid' };
  const section = (t) => {
    if (y > 260) { doc.addPage(); y = 18; }
    doc.setFont(H, 'bold'); doc.setFontSize(10.5); doc.setTextColor(...NAVY); doc.text(t, M, y); y += 2.5;
  };
  const after = () => { y = doc.lastAutoTable.finalY + 8; };

  // project info
  const info = [['Project', meta.project || '-', 'Date', meta.date || today()], ['Client', meta.client || '-', 'Reference', meta.ref || '-'], ['Prepared by', meta.preparedBy || settings.preparedBy || '-', 'Calculator', mod.title]];
  doc.autoTable({ ...base, startY: y, body: info.map((r) => r.map(safe)), theme: 'plain', styles: { ...base.styles, cellPadding: 1.2 },
    columnStyles: { 0: { font: H, fontStyle: 'bold', cellWidth: 26, textColor: MUTED, fontSize: 8 }, 2: { font: H, fontStyle: 'bold', cellWidth: 24, textColor: MUTED, fontSize: 8 } } });
  after();

  // key results
  section('Key results');
  doc.autoTable({ ...base, startY: y, head: [['Result', { content: 'Value', styles: { halign: 'right' } }, 'Unit']],
    body: res.summary.map((s) => { const f = fmtSummary(s); return [{ content: safe(s.label), styles: s.key ? { fontStyle: 'bold' } : {} }, { content: f.v, styles: { halign: 'right', fontStyle: s.key ? 'bold' : 'normal' } }, safe(f.u)]; }),
    columnStyles: { 1: { cellWidth: 40 }, 2: { cellWidth: 30 } } });
  after();

  // cost
  if (res.cost && res.cost.length) {
    section(mod.id === 'costing' ? 'Cost lines' : 'Cost estimate (excl. VAT)');
    const body = res.cost.map((c) => [safe(c.item), c.category, { content: qty(c.qty), styles: { halign: 'right' } }, safe(c.unit), { content: money(c.rate), styles: { halign: 'right' } }, { content: money(c.amount), styles: { halign: 'right' } }]);
    const foot = [];
    for (const [k, x] of Object.entries(res.costTotals.byCategory)) if (x) foot.push([{ content: k + ' subtotal', colSpan: 5 }, { content: money(x), styles: { halign: 'right' } }]);
    if (mod.id !== 'costing') foot.push([{ content: 'Total cost (AED, excl. VAT)', colSpan: 5, styles: { fontStyle: 'bold' } }, { content: money(res.costTotals.total), styles: { halign: 'right', fontStyle: 'bold' } }]);
    doc.autoTable({ ...base, startY: y, head: [['Item', 'Category', { content: 'Qty', styles: { halign: 'right' } }, 'Unit', { content: 'Rate (AED)', styles: { halign: 'right' } }, { content: 'Amount (AED)', styles: { halign: 'right' } }]],
      body, foot, footStyles: { fillColor: [248, 249, 251], textColor: INK, font: B, fontStyle: 'normal' },
      columnStyles: { 1: { cellWidth: 22 }, 2: { cellWidth: 18 }, 3: { cellWidth: 16 }, 4: { cellWidth: 24 }, 5: { cellWidth: 28 } } });
    after();
  }

  // quantity breakdown
  if (res.breakdown && res.breakdown.length) {
    section(mod.group === 'Commercial' ? 'Breakdown' : 'Quantity breakdown');
    doc.autoTable({ ...base, startY: y, head: [['Item', { content: 'Value', styles: { halign: 'right' } }, 'Unit']],
      body: res.breakdown.map(([a, b, c]) => [safe(a), { content: fmtBreak(b, c), styles: { halign: 'right' } }, safe(c)]), columnStyles: { 1: { cellWidth: 40 }, 2: { cellWidth: 30 } } });
    after();
  }

  // inputs
  section('Inputs and rates used');
  const rows = [];
  let anyInd = false;
  const groups = [...new Set(mod.fields.map((f) => f.group))];
  for (const g of groups) {
    const fs = mod.fields.filter((f) => f.group === g && (!f.showIf || f.showIf(v)));
    if (!fs.length) continue;
    rows.push([{ content: g, colSpan: 3, styles: { font: H, fontStyle: 'bold', fillColor: [248, 249, 251], fontSize: 8.5 } }]);
    for (const f of fs) { if (f.indicative) anyInd = true; rows.push([safe(f.label) + (f.indicative ? ' *' : ''), { content: fieldValueText(f, v[f.id]), styles: { halign: 'right' } }, safe(f.type === 'select' ? '' : f.unit)]); }
  }
  doc.autoTable({ ...base, startY: y, head: [['Input', { content: 'Value', styles: { halign: 'right' } }, 'Unit']], body: rows, columnStyles: { 1: { cellWidth: 40 }, 2: { cellWidth: 30 } } });
  after();
  if (anyInd) { doc.setFont(B, 'normal'); doc.setFontSize(7.5); doc.setTextColor(...AMBER); doc.text('* Consumption or coverage rate entered by the user. Verify against the manufacturer\'s technical data sheet.', M, y - 5); y += 1; }

  // formulas / assumptions / notes
  const list = (t, items, color = INK) => {
    if (!items || !items.length) return;
    section(t);
    doc.setFont(B, 'normal'); doc.setFontSize(8.8); doc.setTextColor(...color);
    y += 2;
    for (const it of items) {
      const ls = doc.splitTextToSize(safe(it), W - 2 * M - 5);
      if (y + ls.length * 4 > 278) { doc.addPage(); y = 18; doc.setFont(B, 'normal'); doc.setFontSize(8.8); doc.setTextColor(...color); }
      doc.text('•', M, y); doc.text(ls, M + 4, y); y += ls.length * 4 + 1.2;
    }
    y += 4;
  };
  list('Formulas', res.formulas);
  list('Assumptions and exclusions', res.assumptions);
  list('Points to check', res.warnings, AMBER);
  if (meta.notes) list('Notes', [meta.notes]);
  list('Disclaimer', ['Quantities and costs are estimates based on the inputs shown. Verify site measurements, drawings, product data sheets and supplier quotations before ordering or quoting. Prices exclude VAT unless stated.'], MUTED);

  // footer on every page
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(M, 284, W - M, 284);
    doc.setFont(B, 'normal'); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
    doc.text(FOOT, M, 289);
    doc.text(`Page ${i} of ${n}`, W - M, 289, { align: 'right' });
  }
  const slug = (meta.title || mod.short).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || mod.id;
  const d = new Date();
  const filename = `Kaizen-${slug}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.pdf`;
  return { blob: doc.output('blob'), filename };
}
