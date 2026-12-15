// Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODULES, byId, defaults, run, markupToMargin, marginToMarkup } from '../js/calc.js';

const R = (id, o = {}) => run(byId[id], { ...defaults(byId[id]), ...o });
const S = (res, label) => res.summary.find((s) => s.label === label)?.value;
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);
const amt = (res, item) => res.cost.find((c) => c.item.startsWith(item)).amount;

test('every module runs with defaults and returns the standard shape', () => {
  assert.equal(MODULES.length, 12);
  for (const m of MODULES) {
    const v = defaults(m);
    if (m.lines) v.lines = [{ item: 'Test', category: 'Material', qty: 1, unit: 'nos', rate: 10 }];
    const r = run(m, v);
    assert.ok(r.ok, m.id + ' ' + JSON.stringify(r.errors));
    for (const k of ['summary', 'breakdown', 'formulas', 'assumptions']) assert.ok(Array.isArray(r[k]) && r[k].length, m.id + ' ' + k);
    for (const s of r.summary) assert.ok(Number.isFinite(s.value), m.id + ' ' + s.label);
    for (const b of r.breakdown) assert.ok(Number.isFinite(b[1]), m.id + ' ' + b[0]);
  }
});

test('tiles: 5x4 m, 600x600, 10% waste', () => {
  const r = R('tiles');
  assert.equal(S(r, 'Tiles'), 62);          // 22 / 0.36 = 61.1 -> 62
  assert.equal(S(r, 'Boxes'), 16);          // 62 / 4 = 15.5 -> 16
  assert.equal(S(r, 'Adhesive'), 6);        // 20*5*1.1 = 110 kg / 20 = 5.5 -> 6
  assert.equal(S(r, 'Grout'), 1);           // 0.16 kg/m2 *20*1.1 = 3.52 kg -> 1 bag of 5
  near(r.breakdown.find((b) => b[0] === 'Grout consumption')[1], 0.16);
  near(amt(r, 'Tiles'), 1036.8);            // 23.04 m2 supplied * 45
  near(r.costTotals.total, 1036.8 + 150 + 30 + 600);
});
test('tiles: exact multiples do not round up from float noise', () => {
  const r = R('tiles', { mode: 'area', area: 0.36 * 100, waste: 0 });
  assert.equal(S(r, 'Tiles'), 100);
  assert.equal(S(r, 'Boxes'), 25);
});
test('tiles: validation', () => {
  assert.equal(R('tiles', { deduct: 25 }).ok, false);
  assert.equal(R('tiles', { tileL: 0 }).ok, false);
  assert.equal(R('tiles', { waste: -1 }).ok, false);
  assert.equal(R('tiles', { perBox: 2.5 }).ok, false);
  assert.equal(R('tiles', { length: NaN }).ok, false);
  assert.ok(R('tiles', { waste: 40 }).warnings.some((w) => w.includes('unusually high')));
  assert.ok(R('tiles').warnings.some((w) => w.includes('Sample prices')));
});

test('painting', () => {
  const r = R('paint');
  assert.equal(S(r, 'Area to paint'), 70);    // 18*3-4+20
  near(S(r, 'Primer'), 7.7);
  near(S(r, 'Paint'), 15.4);
  assert.equal(S(r, 'Paint containers'), 1);
  const r2 = R('paint', { paintPack: 3.6 });
  assert.equal(S(r2, 'Paint containers'), 5); // 15.4/3.6 = 4.28 -> 5
  assert.equal(R('paint', { primerCoats: 0, paintCoats: 0 }).ok, false);
  const p = R('paint', { puttyCoats: 2 });
  assert.equal(S(p, 'Putty'), 8);             // 70*2*1*1.1 = 154 kg /20 = 7.7 -> 8
});

test('gypsum ceiling 6x5', () => {
  const r = R('ceiling');
  assert.equal(S(r, 'Boards'), 12);           // 30*1.1/2.88 = 11.46
  assert.equal(S(r, 'Main channels'), 8);     // 25 m *1.1 /3.6 = 7.64
  assert.equal(S(r, 'Furring channels'), 23); // 75 m *1.1/3.6 = 22.9
  assert.equal(S(r, 'Hangers'), 21);          // 30/1.44 = 20.8
  assert.equal(S(r, 'Perimeter angle'), 9);   // 22*1.1/3 = 8.07
  near(r.breakdown.find((b) => b[0] === 'Joint tape')[1], 41.25);
});

test('gypsum partition 10x3', () => {
  const r = R('partition');
  assert.equal(S(r, 'Net partition area'), 28);
  assert.equal(S(r, 'Boards'), 18);           // 56*1.1/3.6 = 17.1
  assert.equal(S(r, 'Studs'), 22);            // (17+1+2)*1*1.1
  assert.equal(S(r, 'Tracks'), 8);            // 20*1.1/3 = 7.33
  const tall = R('partition', { height: 4 });
  assert.ok(tall.warnings.some((w) => w.includes('exceeds stud stock length')));
  assert.equal(S(tall, 'Studs'), 44);         // 20 positions * 2 lengths * 1.1
});

test('flooring', () => {
  const r = R('flooring');
  assert.equal(S(r, 'Packs'), 15);            // 30*1.07/2.2 = 14.59
  near(S(r, 'Area supplied'), 33);
  assert.equal(S(r, 'Underlay'), 4);          // 31.5/10
  const g = R('flooring', { glue: 'yes', underlay: 'no' });
  assert.equal(S(g, 'Adhesive'), 1);
});

test('skirting', () => {
  const r = R('skirting');
  near(S(r, 'Net length'), 38.2);
  assert.equal(S(r, 'Skirting'), 18);         // 42.02/2.4 = 17.5
  assert.equal(S(r, 'Adhesive'), 7);          // 38.2/6 = 6.37
});

test('screed 30 m2 x 50 mm, 1:4', () => {
  const r = R('concrete');
  near(S(r, 'Wet volume'), 1.5);
  assert.equal(S(r, 'Cement'), 13);           // 1.575*1.33/5*1440 = 603.3 kg
  near(S(r, 'Sand'), 1.575 * 1.33 * 4 / 5);
  const rm = R('concrete', { kind: 'rmc', thk: 150 });
  assert.equal(S(rm, 'Order quantity'), 5);   // 4.5*1.05 = 4.725 -> 5.0
  const sm = R('concrete', { kind: 'site', ra: 4, rs: 2, dry: 1.54, thk: 100 });
  near(S(sm, 'Aggregate'), 3 * 1.05 * 1.54 * 4 / 7);
});

test('wallpaper strip method', () => {
  const r = R('wallpaper');
  assert.equal(S(r, 'Strips'), 29);           // 15.1/0.53 = 28.5
  assert.equal(S(r, 'Rolls'), 11);            // 3 strips/roll -> 10, +5% -> 11
  assert.equal(R('wallpaper', { height: 10.1 }).ok, false);
});

test('blockwork 200 mm', () => {
  const r = R('blockwork');
  near(S(r, 'Blocks per m²'), 1 / (0.41 * 0.21));
  assert.equal(S(r, 'Blocks'), 342);
  const wet = r.breakdown.find((b) => b[0] === 'Mortar (wet)')[1];
  near(wet / 28, ((0.41 * 0.21) - 0.08) * 0.2 / (0.41 * 0.21), 1e-9);
});

test('costing with prelims and contingency', () => {
  const m = byId.costing;
  const r = run(m, { ...defaults(m), prelim: 10, contingency: 5, lines: [
    { item: 'Board', category: 'Material', qty: 10, unit: 'nos', rate: 25 },
    { item: 'Fixer', category: 'Labour', qty: 2, unit: 'day', rate: 175.5 },
  ]});
  near(r.totalCost, (250 + 351) * 1.1 * 1.05, 0.01);
  assert.equal(run(m, { ...defaults(m), lines: [] }).ok, false);
  assert.equal(run(m, { ...defaults(m), lines: [{ item: '', category: 'Material', qty: 1, rate: 1 }] }).ok, false);
});

test('margin vs markup', () => {
  const r = R('profit');                      // cost 10000, margin 20
  assert.equal(S(r, 'Selling price (excl. VAT)'), 12500);
  near(S(r, 'Markup (on cost)'), 25);
  near(S(r, 'Gross margin (on price)'), 20);
  const m = R('profit', { mode: 'markup', markup: 25 });
  near(S(m, 'Gross margin (on price)'), 20);
  const p = R('profit', { mode: 'price', price: 9000 });
  assert.ok(p.warnings.some((w) => w.includes('loss')));
  assert.equal(R('profit', { mode: 'margin', margin: 100 }).ok, false);
  near(markupToMargin(25), 20); near(marginToMarkup(20), 25); near(markupToMargin(100), 50);
  near(S(r, 'Selling price incl. VAT'), 13125);
});

test('VAT add / extract', () => {
  const a = R('vat');
  assert.equal(S(a, 'VAT 5%'), 500);
  const e = R('vat', { mode: 'extract', amount: 10500 });
  assert.equal(S(e, 'VAT 5%'), 500);
  assert.equal(S(e, 'Net amount (excl. VAT)'), 10000);
  const odd = R('vat', { mode: 'extract', amount: 99.99 });
  near(S(odd, 'Net amount (excl. VAT)') + S(odd, 'VAT 5%'), 99.99, 1e-9);
});
