// Kaizen Calculator - calculation engine (pure functions, no DOM).
// Every consumption rate, coverage and price is a user input. Defaults are
// indicative starting points only and are flagged as such in the UI and PDF.

export const EPS = 1e-9;
export const ceil = (x) => Math.ceil(x - EPS);
export const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
export const r3 = (x) => Math.round((x + Number.EPSILON) * 1000) / 1000;

// ---------- shared field builders ----------
const num = (id, label, unit, def, o = {}) => ({ id, label, unit, type: 'number', default: def, min: 0, ...o });
const sel = (id, label, options, def, o = {}) => ({ id, label, type: 'select', options, default: def, ...o });
const price = (id, label, unit, def, o = {}) => num(id, label, unit, def, { group: 'Prices & labour', price: true, ...o });
const waste = (id = 'waste', label = 'Wastage', def = 10, o = {}) =>
  num(id, label, '%', def, { group: 'Wastage', max: 100, warnAbove: 30, indicative: true, ...o });

const areaFields = (L = 5, W = 4) => [
  sel('mode', 'Measure by', [['dims', 'Length × width'], ['area', 'Enter area directly']], 'dims', { group: 'Measurements' }),
  num('length', 'Length', 'm', L, { group: 'Measurements', showIf: (v) => v.mode === 'dims', positive: true }),
  num('width', 'Width', 'm', W, { group: 'Measurements', showIf: (v) => v.mode === 'dims', positive: true }),
  num('area', 'Area', 'm²', L * W, { group: 'Measurements', showIf: (v) => v.mode === 'area', positive: true }),
];
const grossArea = (v) => (v.mode === 'area' ? v.area : v.length * v.width);

// ---------- cost helpers ----------
function line(item, category, qty, unit, rate) {
  return { item, category, qty: r3(qty), unit, rate: r2(rate), amount: r2(qty * rate) };
}
export function costTotals(lines) {
  const t = { Material: 0, Labour: 0, Subcontract: 0, Equipment: 0, Other: 0 };
  for (const l of lines) t[l.category] = (t[l.category] || 0) + l.amount;
  const total = Object.values(t).reduce((a, b) => a + b, 0);
  return { byCategory: Object.fromEntries(Object.entries(t).map(([k, x]) => [k, r2(x)])), total: r2(total) };
}

// ---------- generic validation ----------
export function validate(mod, v) {
  const errors = {};
  const warnings = [];
  for (const f of mod.fields) {
    if (f.showIf && !f.showIf(v)) continue;
    if (f.type !== 'number') continue;
    const x = v[f.id];
    if (x === '' || x === null || x === undefined) { errors[f.id] = 'Required'; continue; }
    if (typeof x !== 'number' || !Number.isFinite(x)) { errors[f.id] = 'Enter a number'; continue; }
    if (f.min !== undefined && x < f.min) errors[f.id] = `Must be ${f.min} or more`;
    else if (f.positive && x <= 0) errors[f.id] = 'Must be greater than 0';
    else if (f.max !== undefined && x > f.max) errors[f.id] = `Must be ${f.max} or less`;
    else if (f.integer && !Number.isInteger(x)) errors[f.id] = 'Whole number only';
    else if (f.warnAbove !== undefined && x > f.warnAbove) warnings.push(`${f.label} of ${x}${f.unit ? ' ' + f.unit : ''} is unusually high. Please check.`);
  }
  if (mod.check && Object.keys(errors).length === 0) mod.check(v, errors, warnings);
  return { errors, warnings, ok: Object.keys(errors).length === 0 };
}

export function defaults(mod) {
  const v = {};
  for (const f of mod.fields) v[f.id] = f.default;
  return v;
}

// Warn when a price input still holds the app's sample value
export function samplePriceWarnings(mod, v) {
  const names = mod.fields.filter((f) => f.price && (!f.showIf || f.showIf(v)) && v[f.id] === f.default && f.default !== 0).map((f) => f.label);
  return names.length ? [`Sample prices still in use (${names.join(', ')}). These are placeholders, not supplier quotations. Replace them with your own rates.`] : [];
}

export function run(mod, v) {
  const val = validate(mod, v);
  if (!val.ok) return { ok: false, errors: val.errors, warnings: val.warnings };
  const out = mod.compute(v);
  out.warnings = [...val.warnings, ...(out.warnings || []), ...samplePriceWarnings(mod, v)];
  out.ok = true;
  if (out.cost) out.costTotals = costTotals(out.cost);
  return out;
}

// =====================================================================
// MODULES
// =====================================================================
export const MODULES = [];
const def = (m) => { MODULES.push(m); return m; };

// 1. TILES -------------------------------------------------------------
def({
  id: 'tiles', title: 'Floor & wall tiles', short: 'Tiles', group: 'Finishes',
  fields: [
    ...areaFields(5, 4),
    num('deduct', 'Deductions (openings, fixed items)', 'm²', 0, { group: 'Measurements' }),
    num('tileL', 'Tile length', 'mm', 600, { group: 'Material & coverage', positive: true, max: 3600 }),
    num('tileW', 'Tile width', 'mm', 600, { group: 'Material & coverage', positive: true, max: 3600 }),
    num('tileT', 'Tile thickness', 'mm', 10, { group: 'Material & coverage', positive: true, max: 50 }),
    num('joint', 'Grout joint width', 'mm', 3, { group: 'Material & coverage', max: 20 }),
    num('perBox', 'Tiles per box', 'pcs', 4, { group: 'Material & coverage', positive: true, integer: true }),
    num('adhCov', 'Adhesive consumption', 'kg/m²', 5, { group: 'Material & coverage', indicative: true, help: 'Depends on trowel notch, tile size and substrate. Take from the adhesive TDS.' }),
    num('adhBag', 'Adhesive bag size', 'kg', 20, { group: 'Material & coverage', positive: true }),
    num('groutDen', 'Grout density factor', 'kg/dm³', 1.6, { group: 'Material & coverage', positive: true, indicative: true, help: 'Cementitious grout ≈1.6. Check the grout TDS (epoxy grouts differ).' }),
    num('groutBag', 'Grout bag size', 'kg', 5, { group: 'Material & coverage', positive: true }),
    waste('waste', 'Tile wastage', 10, { help: 'Typical 5–10% straight lay, 10–15% diagonal or large format. Adjust to layout.' }),
    waste('consWaste', 'Adhesive & grout allowance', 10),
    price('pTile', 'Tile price', 'AED/m²', 45),
    price('pAdh', 'Adhesive price', 'AED/bag', 25),
    price('pGrout', 'Grout price', 'AED/bag', 30),
    price('pLab', 'Labour rate (fixing)', 'AED/m²', 30),
  ],
  check(v, e) { if (v.deduct >= grossArea(v)) e.deduct = 'Deductions must be less than the gross area'; },
  compute(v) {
    const gross = grossArea(v), net = gross - v.deduct;
    const tileArea = (v.tileL / 1000) * (v.tileW / 1000);
    const reqArea = net * (1 + v.waste / 100);
    const tiles = ceil(reqArea / tileArea);
    const boxes = ceil(tiles / v.perBox);
    const supplied = boxes * v.perBox * tileArea;
    const adhKg = net * v.adhCov * (1 + v.consWaste / 100);
    const adhBags = ceil(adhKg / v.adhBag);
    const groutPerM2 = ((v.tileL + v.tileW) / (v.tileL * v.tileW)) * v.tileT * v.joint * v.groutDen;
    const groutKg = net * groutPerM2 * (1 + v.consWaste / 100);
    const groutBags = v.joint > 0 ? ceil(groutKg / v.groutBag) : 0;
    return {
      summary: [
        { label: 'Net area', value: net, unit: 'm²' },
        { label: 'Tiles', value: tiles, unit: 'pcs', key: true },
        { label: 'Boxes', value: boxes, unit: 'boxes', key: true },
        { label: 'Adhesive', value: adhBags, unit: 'bags' },
        { label: 'Grout', value: groutBags, unit: 'bags' },
      ],
      breakdown: [
        ['Gross area', gross, 'm²'], ['Less deductions', v.deduct, 'm²'], ['Net area', net, 'm²'],
        ['Area incl. ' + v.waste + '% wastage', reqArea, 'm²'], ['Single tile area', tileArea, 'm²'],
        ['Tiles required', tiles, 'pcs'], ['Boxes (' + v.perBox + ' pcs/box)', boxes, 'boxes'],
        ['Area supplied (full boxes)', supplied, 'm²'], ['Adhesive required', adhKg, 'kg'],
        ['Adhesive bags (' + v.adhBag + ' kg)', adhBags, 'bags'], ['Grout consumption', groutPerM2, 'kg/m²'],
        ['Grout required', groutKg, 'kg'], ['Grout bags (' + v.groutBag + ' kg)', groutBags, 'bags'],
      ],
      cost: [
        line('Tiles (full boxes supplied)', 'Material', supplied, 'm²', v.pTile),
        line('Tile adhesive', 'Material', adhBags, 'bag', v.pAdh),
        line('Grout', 'Material', groutBags, 'bag', v.pGrout),
        line('Tiling labour', 'Labour', net, 'm²', v.pLab),
      ],
      formulas: [
        'Net area = gross area − deductions',
        'Tiles = ⌈ net area × (1 + wastage%) ÷ (tile length × tile width) ⌉',
        'Boxes = ⌈ tiles ÷ tiles per box ⌉',
        'Adhesive (kg) = net area × consumption × (1 + allowance%)',
        'Grout (kg/m²) = (A + B) ÷ (A × B) × C × D × density   [A, B tile sides mm, C thickness mm, D joint mm]',
        'Grout (kg) = net area × grout kg/m² × (1 + allowance%)',
      ],
      assumptions: [
        'Tile count uses the nominal tile size; joints are ignored, which slightly overstates tiles (conservative).',
        'Labour is measured on net area. Skirting, cutting to profiles, waterproofing and screeding are excluded.',
        'Adhesive consumption and grout density come from your inputs. Confirm against the manufacturer\'s technical data sheet.',
      ],
      warnings: tileArea > 1.5 ? ['Large-format tiles: check handling, back-buttering (higher adhesive use) and substrate flatness.'] : [],
    };
  },
});

// 2. PAINTING ----------------------------------------------------------
def({
  id: 'paint', title: 'Painting & primer', short: 'Painting', group: 'Finishes',
  fields: [
    sel('mode', 'Wall area by', [['dims', 'Perimeter × height'], ['area', 'Enter area directly']], 'dims', { group: 'Measurements' }),
    num('perimeter', 'Wall perimeter', 'm', 18, { group: 'Measurements', showIf: (v) => v.mode === 'dims' }),
    num('height', 'Wall height', 'm', 3, { group: 'Measurements', showIf: (v) => v.mode === 'dims', max: 30 }),
    num('area', 'Wall area', 'm²', 54, { group: 'Measurements', showIf: (v) => v.mode === 'area' }),
    num('deduct', 'Deduct openings', 'm²', 4, { group: 'Measurements' }),
    num('ceiling', 'Ceiling area to paint', 'm²', 20, { group: 'Measurements', help: 'Enter 0 for walls only.' }),
    num('puttyCoats', 'Putty / skim coats', 'coats', 0, { group: 'Material & coverage', integer: true, max: 5 }),
    num('puttyCov', 'Putty consumption per coat', 'kg/m²', 1.0, { group: 'Material & coverage', indicative: true, showIf: (v) => v.puttyCoats > 0 }),
    num('puttyBag', 'Putty bag size', 'kg', 20, { group: 'Material & coverage', positive: true, showIf: (v) => v.puttyCoats > 0 }),
    num('primerCoats', 'Primer coats', 'coats', 1, { group: 'Material & coverage', integer: true, max: 5 }),
    num('primerCov', 'Primer spreading rate', 'm²/L per coat', 10, { group: 'Material & coverage', positive: true, indicative: true, help: 'Use the practical rate from the product data sheet, not the theoretical maximum.' }),
    num('primerPack', 'Primer container size', 'L', 18, { group: 'Material & coverage', positive: true }),
    num('paintCoats', 'Finish coats', 'coats', 2, { group: 'Material & coverage', integer: true, max: 5 }),
    num('paintCov', 'Paint spreading rate', 'm²/L per coat', 10, { group: 'Material & coverage', positive: true, indicative: true }),
    num('paintPack', 'Paint container size', 'L', 18, { group: 'Material & coverage', positive: true }),
    waste('waste', 'Wastage / loss', 10, { help: 'Covers roller/brush loss, absorbent substrates and touch-ups.' }),
    price('pPutty', 'Putty price', 'AED/bag', 30, { showIf: (v) => v.puttyCoats > 0 }),
    price('pPrimer', 'Primer price', 'AED/container', 150),
    price('pPaint', 'Paint price', 'AED/container', 220),
    price('pLab', 'Labour rate (full system)', 'AED/m²', 8),
  ],
  check(v, e) {
    const wall = v.mode === 'area' ? v.area : v.perimeter * v.height;
    if (v.deduct > wall) e.deduct = 'Openings cannot exceed the wall area';
    if (wall - v.deduct + v.ceiling <= 0) e.ceiling = 'Total area to paint must be greater than 0';
    if (v.primerCoats + v.paintCoats + v.puttyCoats === 0) e.paintCoats = 'At least one coat is required';
  },
  compute(v) {
    const wall = v.mode === 'area' ? v.area : v.perimeter * v.height;
    const netWall = wall - v.deduct, total = netWall + v.ceiling;
    const k = 1 + v.waste / 100;
    const primerL = v.primerCoats ? total * v.primerCoats / v.primerCov * k : 0;
    const paintL = v.paintCoats ? total * v.paintCoats / v.paintCov * k : 0;
    const puttyKg = v.puttyCoats ? total * v.puttyCoats * v.puttyCov * k : 0;
    const primerU = ceil(primerL / v.primerPack), paintU = ceil(paintL / v.paintPack);
    const puttyU = v.puttyCoats ? ceil(puttyKg / v.puttyBag) : 0;
    const cost = [];
    if (puttyU) cost.push(line('Wall putty', 'Material', puttyU, 'bag', v.pPutty));
    if (primerU) cost.push(line('Primer', 'Material', primerU, 'container', v.pPrimer));
    if (paintU) cost.push(line('Finish paint', 'Material', paintU, 'container', v.pPaint));
    cost.push(line('Painting labour', 'Labour', total, 'm²', v.pLab));
    return {
      summary: [
        { label: 'Area to paint', value: total, unit: 'm²' },
        { label: 'Primer', value: primerL, unit: 'L' },
        { label: 'Primer containers', value: primerU, unit: '× ' + v.primerPack + ' L', key: true },
        { label: 'Paint', value: paintL, unit: 'L' },
        { label: 'Paint containers', value: paintU, unit: '× ' + v.paintPack + ' L', key: true },
        ...(v.puttyCoats ? [{ label: 'Putty', value: puttyU, unit: 'bags' }] : []),
      ],
      breakdown: [
        ['Gross wall area', wall, 'm²'], ['Less openings', v.deduct, 'm²'], ['Net wall area', netWall, 'm²'],
        ['Ceiling area', v.ceiling, 'm²'], ['Total area', total, 'm²'],
        ...(v.puttyCoats ? [['Putty (' + v.puttyCoats + ' coats)', puttyKg, 'kg'], ['Putty bags', puttyU, 'bags']] : []),
        ['Primer (' + v.primerCoats + ' coat/s)', primerL, 'L'], ['Primer containers', primerU, 'nos'],
        ['Paint (' + v.paintCoats + ' coats)', paintL, 'L'], ['Paint containers', paintU, 'nos'],
      ],
      cost,
      formulas: [
        'Net wall area = (perimeter × height) − openings',
        'Total area = net wall area + ceiling area',
        'Litres = total area × coats ÷ spreading rate × (1 + wastage%)',
        'Containers = ⌈ litres ÷ container size ⌉',
        'Putty (kg) = total area × coats × kg/m² per coat × (1 + wastage%)',
      ],
      assumptions: [
        'Same spreading rate assumed for walls and ceiling.',
        'Surface preparation beyond the coats entered (crack repair, sanding, sealing stains) is excluded.',
        'Spreading rates are inputs. Confirm practical rates against the paint manufacturer\'s data sheet.',
      ],
    };
  },
});

// 3. GYPSUM CEILINGS ---------------------------------------------------
const boardFields = (L = 2400, W = 1200) => [
  num('boardL', 'Board length', 'mm', L, { group: 'Material & coverage', positive: true }),
  num('boardW', 'Board width', 'mm', W, { group: 'Material & coverage', positive: true }),
];
def({
  id: 'ceiling', title: 'Gypsum ceilings', short: 'Ceilings', group: 'Drywall',
  fields: [
    sel('mode', 'Measure by', [['dims', 'Length × width'], ['area', 'Area + perimeter']], 'dims', { group: 'Measurements' }),
    num('length', 'Room length', 'm', 6, { group: 'Measurements', showIf: (v) => v.mode === 'dims', positive: true }),
    num('width', 'Room width', 'm', 5, { group: 'Measurements', showIf: (v) => v.mode === 'dims', positive: true }),
    num('area', 'Ceiling area', 'm²', 30, { group: 'Measurements', showIf: (v) => v.mode === 'area', positive: true }),
    num('perimeter', 'Ceiling perimeter', 'm', 22, { group: 'Measurements', showIf: (v) => v.mode === 'area' }),
    ...boardFields(),
    num('layers', 'Board layers', 'layers', 1, { group: 'Material & coverage', integer: true, positive: true, max: 3 }),
    num('mainSp', 'Main channel spacing', 'mm', 1200, { group: 'Material & coverage', positive: true, indicative: true, help: 'Follow the system manufacturer\'s span tables for the board type and layers.' }),
    num('furSp', 'Furring channel spacing', 'mm', 400, { group: 'Material & coverage', positive: true, indicative: true }),
    num('hangSp', 'Hanger spacing along main channel', 'mm', 1200, { group: 'Material & coverage', positive: true, indicative: true }),
    num('mainLen', 'Main channel stock length', 'm', 3.6, { group: 'Material & coverage', positive: true }),
    num('furLen', 'Furring channel stock length', 'm', 3.6, { group: 'Material & coverage', positive: true }),
    num('angLen', 'Perimeter angle stock length', 'm', 3.0, { group: 'Material & coverage', positive: true }),
    num('angFix', 'Perimeter angle fixing centres', 'mm', 600, { group: 'Material & coverage', positive: true }),
    num('screws', 'Board screws per m² per layer', 'nos/m²', 17, { group: 'Material & coverage', indicative: true }),
    num('compound', 'Jointing compound', 'kg/m²', 0.4, { group: 'Material & coverage', indicative: true }),
    num('compoundPack', 'Compound pack size', 'kg', 20, { group: 'Material & coverage', positive: true }),
    num('tapeRoll', 'Joint tape roll length', 'm', 75, { group: 'Material & coverage', positive: true }),
    num('access', 'Access panels', 'nos', 0, { group: 'Material & coverage', integer: true }),
    waste('waste', 'Wastage', 10),
    price('pBoard', 'Gypsum board', 'AED/board', 22),
    price('pMain', 'Main channel', 'AED/length', 9),
    price('pFur', 'Furring channel', 'AED/length', 8),
    price('pAng', 'Perimeter angle', 'AED/length', 5),
    price('pHang', 'Hanger set (rod, clip, anchor)', 'AED/set', 2.5),
    price('pCompound', 'Jointing compound', 'AED/pack', 45),
    price('pAccess', 'Access panel', 'AED/nos', 85),
    price('pSundry', 'Screws, tape & sundries', 'AED/m²', 3),
    price('pLab', 'Labour rate (supply-fix)', 'AED/m²', 22),
  ],
  compute(v) {
    const A = v.mode === 'dims' ? v.length * v.width : v.area;
    const P = v.mode === 'dims' ? 2 * (v.length + v.width) : v.perimeter;
    const k = 1 + v.waste / 100;
    const bA = (v.boardL / 1000) * (v.boardW / 1000);
    const boards = ceil(A * v.layers * k / bA);
    const mainM = A / (v.mainSp / 1000), furM = A / (v.furSp / 1000);
    const mainPcs = ceil(mainM * k / v.mainLen), furPcs = ceil(furM * k / v.furLen);
    const hangers = ceil(A / ((v.mainSp / 1000) * (v.hangSp / 1000)));
    const angPcs = ceil(P * k / v.angLen);
    const angFix = ceil(P / (v.angFix / 1000));
    const screws = ceil(A * v.layers * v.screws * k);
    const tapeM = A * ((v.boardL + v.boardW) / 1000) / bA * k;
    const tapeRolls = ceil(tapeM / v.tapeRoll);
    const compKg = A * v.compound * k;
    const compPacks = ceil(compKg / v.compoundPack);
    const cost = [
      line('Gypsum board', 'Material', boards, 'board', v.pBoard),
      line('Main channel', 'Material', mainPcs, 'length', v.pMain),
      line('Furring channel', 'Material', furPcs, 'length', v.pFur),
      line('Perimeter angle', 'Material', angPcs, 'length', v.pAng),
      line('Hanger sets', 'Material', hangers, 'set', v.pHang),
      line('Jointing compound', 'Material', compPacks, 'pack', v.pCompound),
      line('Screws, tape & sundries', 'Material', A, 'm²', v.pSundry),
    ];
    if (v.access) cost.push(line('Access panels', 'Material', v.access, 'nos', v.pAccess));
    cost.push(line('Ceiling installation labour', 'Labour', A, 'm²', v.pLab));
    return {
      summary: [
        { label: 'Ceiling area', value: A, unit: 'm²' },
        { label: 'Boards', value: boards, unit: 'boards', key: true },
        { label: 'Main channels', value: mainPcs, unit: 'lengths' },
        { label: 'Furring channels', value: furPcs, unit: 'lengths', key: true },
        { label: 'Hangers', value: hangers, unit: 'sets' },
        { label: 'Perimeter angle', value: angPcs, unit: 'lengths' },
      ],
      breakdown: [
        ['Ceiling area', A, 'm²'], ['Perimeter', P, 'm'], ['Board area', bA, 'm²'],
        ['Boards (' + v.layers + ' layer/s)', boards, 'nos'],
        ['Main channel run', mainM, 'm'], ['Main channel lengths (' + v.mainLen + ' m)', mainPcs, 'nos'],
        ['Furring channel run', furM, 'm'], ['Furring channel lengths (' + v.furLen + ' m)', furPcs, 'nos'],
        ['Hanger points', hangers, 'nos'], ['Perimeter angle lengths (' + v.angLen + ' m)', angPcs, 'nos'],
        ['Perimeter angle fixings', angFix, 'nos'], ['Board screws', screws, 'nos'],
        ['Joint tape', tapeM, 'm'], ['Tape rolls (' + v.tapeRoll + ' m)', tapeRolls, 'rolls'],
        ['Jointing compound', compKg, 'kg'], ['Compound packs (' + v.compoundPack + ' kg)', compPacks, 'packs'],
        ...(v.access ? [['Access panels', v.access, 'nos']] : []),
      ],
      cost,
      formulas: [
        'Boards = ⌈ area × layers × (1 + wastage%) ÷ board area ⌉',
        'Channel run (m) = area ÷ channel spacing (m); lengths = ⌈ run × (1 + wastage%) ÷ stock length ⌉',
        'Hangers = ⌈ area ÷ (main spacing × hanger spacing) ⌉',
        'Perimeter angle = ⌈ perimeter × (1 + wastage%) ÷ stock length ⌉',
        'Joint tape (m) = area × (board L + board W) ÷ board area × (1 + wastage%)',
        'Compound (kg) = area × kg/m² × (1 + wastage%)',
      ],
      assumptions: [
        'Flat suspended ceiling on a main/furring channel grid, measured by area. Bulkheads, coves and level changes should be measured separately.',
        'Wastage covers channel laps and offcuts. Hanger drop length depends on the slab-to-ceiling void.',
        'Spacings must match the system manufacturer\'s published span tables for the board type, layers and any fire or acoustic rating.',
      ],
    };
  },
});

// 4. GYPSUM PARTITIONS -------------------------------------------------
def({
  id: 'partition', title: 'Gypsum partitions', short: 'Partitions', group: 'Drywall',
  fields: [
    num('length', 'Partition length', 'm', 10, { group: 'Measurements', positive: true }),
    num('height', 'Partition height', 'm', 3, { group: 'Measurements', positive: true, max: 15 }),
    num('openArea', 'Openings area (deduct)', 'm²', 2, { group: 'Measurements' }),
    num('openings', 'Number of door/window openings', 'nos', 1, { group: 'Measurements', integer: true }),
    ...boardFields(3000, 1200),
    num('sides', 'Boarded sides', 'sides', 2, { group: 'Material & coverage', integer: true, positive: true, max: 2 }),
    num('layers', 'Board layers per side', 'layers', 1, { group: 'Material & coverage', integer: true, positive: true, max: 3 }),
    num('studSp', 'Stud spacing', 'mm', 600, { group: 'Material & coverage', positive: true, indicative: true, help: 'Typically 600 mm, or 400 mm for tall walls or tile finish. Follow the system span tables.' }),
    num('studLen', 'Stud stock length', 'm', 3.0, { group: 'Material & coverage', positive: true }),
    num('trackLen', 'Track stock length', 'm', 3.0, { group: 'Material & coverage', positive: true }),
    num('extraStuds', 'Extra studs per opening', 'nos', 2, { group: 'Material & coverage', integer: true }),
    num('screws', 'Board screws per m² per layer', 'nos/m²', 15, { group: 'Material & coverage', indicative: true }),
    num('compound', 'Jointing compound per face', 'kg/m²', 0.4, { group: 'Material & coverage', indicative: true }),
    num('compoundPack', 'Compound pack size', 'kg', 20, { group: 'Material & coverage', positive: true }),
    sel('insul', 'Cavity insulation', [['yes', 'Include'], ['no', 'Exclude']], 'yes', { group: 'Material & coverage' }),
    num('insulPack', 'Insulation coverage per pack', 'm²', 5, { group: 'Material & coverage', positive: true, showIf: (v) => v.insul === 'yes' }),
    waste('waste', 'Wastage', 10),
    price('pBoard', 'Gypsum board', 'AED/board', 28),
    price('pStud', 'Stud', 'AED/length', 10),
    price('pTrack', 'Track', 'AED/length', 8),
    price('pInsul', 'Insulation', 'AED/pack', 60, { showIf: (v) => v.insul === 'yes' }),
    price('pCompound', 'Jointing compound', 'AED/pack', 45),
    price('pSundry', 'Screws, tape & sundries', 'AED/m²', 4),
    price('pLab', 'Labour rate', 'AED/m²', 30),
  ],
  check(v, e, w) {
    if (v.openArea >= v.length * v.height) e.openArea = 'Openings must be less than the wall area';
    if (v.height > v.studLen) w.push(`Partition height (${v.height} m) exceeds stud stock length (${v.studLen} m). Studs are counted as spliced lengths; confirm whether longer studs are available, as splicing needs the system manufacturer's detail.`);
  },
  compute(v) {
    const k = 1 + v.waste / 100;
    const gross = v.length * v.height, net = gross - v.openArea;
    const bA = (v.boardL / 1000) * (v.boardW / 1000);
    const boardArea = net * v.sides * v.layers;
    const boards = ceil(boardArea * k / bA);
    const studPos = ceil(v.length / (v.studSp / 1000)) + 1 + v.openings * v.extraStuds;
    const perPos = ceil(v.height / v.studLen);
    const studs = ceil(studPos * perPos * k);
    const trackM = 2 * v.length;
    const tracks = ceil(trackM * k / v.trackLen);
    const screws = ceil(boardArea * v.screws * k);
    const tapeM = net * v.sides * ((v.boardL + v.boardW) / 1000) / bA * k;
    const compKg = net * v.sides * v.compound * k;
    const compPacks = ceil(compKg / v.compoundPack);
    const insPacks = v.insul === 'yes' ? ceil(net * k / v.insulPack) : 0;
    const cost = [
      line('Gypsum board', 'Material', boards, 'board', v.pBoard),
      line('Studs', 'Material', studs, 'length', v.pStud),
      line('Tracks (floor & head)', 'Material', tracks, 'length', v.pTrack),
    ];
    if (insPacks) cost.push(line('Cavity insulation', 'Material', insPacks, 'pack', v.pInsul));
    cost.push(line('Jointing compound', 'Material', compPacks, 'pack', v.pCompound));
    cost.push(line('Screws, tape & sundries', 'Material', net, 'm²', v.pSundry));
    cost.push(line('Partition labour', 'Labour', net, 'm²', v.pLab));
    return {
      summary: [
        { label: 'Net partition area', value: net, unit: 'm²' },
        { label: 'Boards', value: boards, unit: 'boards', key: true },
        { label: 'Studs', value: studs, unit: 'lengths', key: true },
        { label: 'Tracks', value: tracks, unit: 'lengths' },
        ...(insPacks ? [{ label: 'Insulation', value: insPacks, unit: 'packs' }] : []),
      ],
      breakdown: [
        ['Gross area', gross, 'm²'], ['Less openings', v.openArea, 'm²'], ['Net area (one face)', net, 'm²'],
        ['Board area (' + v.sides + ' side/s × ' + v.layers + ' layer/s)', boardArea, 'm²'], ['Boards', boards, 'nos'],
        ['Stud positions (incl. ' + v.openings * v.extraStuds + ' at openings)', studPos, 'nos'],
        ['Stud lengths per position', perPos, 'nos'], ['Studs incl. wastage', studs, 'lengths'],
        ['Track run (floor + head)', trackM, 'm'], ['Track lengths', tracks, 'nos'],
        ['Board screws', screws, 'nos'], ['Joint tape', tapeM, 'm'],
        ['Jointing compound', compKg, 'kg'], ['Compound packs', compPacks, 'packs'],
        ...(insPacks ? [['Insulation packs', insPacks, 'packs']] : []),
      ],
      cost,
      formulas: [
        'Net area = length × height − openings',
        'Boards = ⌈ net area × sides × layers × (1 + wastage%) ÷ board area ⌉',
        'Stud positions = ⌈ length ÷ spacing ⌉ + 1 + openings × extra studs',
        'Studs = ⌈ positions × ⌈ height ÷ stud length ⌉ × (1 + wastage%) ⌉',
        'Tracks = ⌈ 2 × length × (1 + wastage%) ÷ track length ⌉',
        'Insulation packs = ⌈ net area × (1 + wastage%) ÷ pack coverage ⌉',
      ],
      assumptions: [
        'Straight single-stud partition. Corners, junctions, deflection heads and door frames are not separately counted.',
        'Labour is measured per m² of partition (one face), the usual UAE measurement basis.',
        'Fire-rated or acoustic walls must follow the tested system build-up (board type, layers, stud gauge, sealant).',
      ],
    };
  },
});

// 5. FLOORING ------------------------------------------------------------
def({
  id: 'flooring', title: 'Vinyl & wooden flooring', short: 'Flooring', group: 'Finishes',
  fields: [
    sel('type', 'Flooring type', [['lvt', 'Vinyl / LVT / SPC'], ['wood', 'Laminate / engineered wood'], ['sheet', 'Sheet vinyl']], 'lvt', { group: 'Measurements' }),
    ...areaFields(6, 5),
    num('deduct', 'Deductions', 'm²', 0, { group: 'Measurements' }),
    num('packCov', 'Coverage per pack / roll', 'm²', 2.2, { group: 'Material & coverage', positive: true, help: 'From the product label (e.g. m² per box).' }),
    sel('underlay', 'Underlay', [['yes', 'Include'], ['no', 'Exclude']], 'yes', { group: 'Material & coverage' }),
    num('underlayRoll', 'Underlay roll coverage', 'm²', 10, { group: 'Material & coverage', positive: true, showIf: (v) => v.underlay === 'yes' }),
    sel('glue', 'Adhesive (glue-down)', [['no', 'Not required (floating/click)'], ['yes', 'Required']], 'no', { group: 'Material & coverage' }),
    num('glueCov', 'Adhesive coverage per bucket', 'm²', 60, { group: 'Material & coverage', positive: true, indicative: true, showIf: (v) => v.glue === 'yes' }),
    num('profiles', 'Transition / end profiles', 'm', 2, { group: 'Material & coverage' }),
    num('profileLen', 'Profile stock length', 'm', 2.7, { group: 'Material & coverage', positive: true }),
    waste('waste', 'Wastage', 7, { help: 'Typical 5–8% straight lay; 10–15% herringbone/diagonal or many cuts.' }),
    price('pFloor', 'Flooring price', 'AED/m²', 65),
    price('pUnder', 'Underlay', 'AED/roll', 60, { showIf: (v) => v.underlay === 'yes' }),
    price('pGlue', 'Adhesive', 'AED/bucket', 220, { showIf: (v) => v.glue === 'yes' }),
    price('pProfile', 'Profile', 'AED/length', 40),
    price('pLab', 'Labour rate', 'AED/m²', 15),
  ],
  check(v, e) { if (v.deduct >= grossArea(v)) e.deduct = 'Deductions must be less than the gross area'; },
  compute(v) {
    const gross = grossArea(v), net = gross - v.deduct;
    const req = net * (1 + v.waste / 100);
    const packs = ceil(req / v.packCov);
    const supplied = packs * v.packCov;
    const under = v.underlay === 'yes' ? ceil(net * 1.05 / v.underlayRoll) : 0;
    const glue = v.glue === 'yes' ? ceil(net / v.glueCov) : 0;
    const prof = v.profiles > 0 ? ceil(v.profiles / v.profileLen) : 0;
    const unitName = v.type === 'sheet' ? 'rolls' : 'packs';
    const cost = [line('Flooring (full ' + unitName + ' supplied)', 'Material', supplied, 'm²', v.pFloor)];
    if (under) cost.push(line('Underlay', 'Material', under, 'roll', v.pUnder));
    if (glue) cost.push(line('Flooring adhesive', 'Material', glue, 'bucket', v.pGlue));
    if (prof) cost.push(line('Profiles', 'Material', prof, 'length', v.pProfile));
    cost.push(line('Flooring labour', 'Labour', net, 'm²', v.pLab));
    return {
      summary: [
        { label: 'Net area', value: net, unit: 'm²' },
        { label: v.type === 'sheet' ? 'Rolls' : 'Packs', value: packs, unit: unitName, key: true },
        { label: 'Area supplied', value: supplied, unit: 'm²' },
        ...(under ? [{ label: 'Underlay', value: under, unit: 'rolls' }] : []),
        ...(glue ? [{ label: 'Adhesive', value: glue, unit: 'buckets' }] : []),
      ],
      breakdown: [
        ['Gross area', gross, 'm²'], ['Less deductions', v.deduct, 'm²'], ['Net area', net, 'm²'],
        ['Required incl. ' + v.waste + '% wastage', req, 'm²'], [cap(unitName) + ' (' + v.packCov + ' m² each)', packs, 'nos'],
        ['Area supplied', supplied, 'm²'],
        ...(under ? [['Underlay rolls (net + 5% overlap)', under, 'rolls']] : []),
        ...(glue ? [['Adhesive buckets', glue, 'nos']] : []),
        ...(prof ? [['Profile lengths', prof, 'nos']] : []),
      ],
      cost,
      formulas: [
        'Packs = ⌈ net area × (1 + wastage%) ÷ coverage per pack ⌉',
        'Area supplied = packs × coverage per pack',
        'Underlay rolls = ⌈ net area × 1.05 ÷ roll coverage ⌉ (5% overlap allowance)',
        'Adhesive buckets = ⌈ net area ÷ coverage per bucket ⌉',
        'Profiles = ⌈ profile length ÷ stock length ⌉',
      ],
      assumptions: [
        'Subfloor levelling, moisture testing / DPM and skirting are excluded (use Screed and Skirting modules).',
        'Underlay is not used under glue-down products. Check the flooring manufacturer\'s installation guide.',
        'Expansion gaps follow the manufacturer\'s guide and are covered by skirting or profiles.',
      ],
      warnings: v.glue === 'yes' && v.underlay === 'yes' ? ['Glue-down flooring normally has no underlay. Check the selection.'] : [],
    };
  },
});
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

// 6. SKIRTING ------------------------------------------------------------
def({
  id: 'skirting', title: 'Skirting', short: 'Skirting', group: 'Finishes',
  fields: [
    num('perimeter', 'Room perimeter', 'm', 40, { group: 'Measurements', positive: true }),
    num('doors', 'Door openings', 'nos', 2, { group: 'Measurements', integer: true }),
    num('doorW', 'Door opening width', 'mm', 900, { group: 'Measurements' }),
    num('stock', 'Skirting stock length', 'm', 2.4, { group: 'Material & coverage', positive: true }),
    num('adhCov', 'Adhesive coverage per tube', 'm', 6, { group: 'Material & coverage', positive: true, indicative: true, help: 'Enter 0 price if skirting is mechanically fixed only.' }),
    waste('waste', 'Wastage (cuts & joints)', 10),
    price('pSkirt', 'Skirting price', 'AED/length', 35),
    price('pAdh', 'Adhesive', 'AED/tube', 18),
    price('pLab', 'Labour rate', 'AED/m', 8),
  ],
  check(v, e) { if (v.doors * v.doorW / 1000 >= v.perimeter) e.doors = 'Door widths exceed the perimeter'; },
  compute(v) {
    const doorsM = v.doors * v.doorW / 1000, net = v.perimeter - doorsM;
    const req = net * (1 + v.waste / 100);
    const pcs = ceil(req / v.stock);
    const tubes = ceil(net / v.adhCov);
    return {
      summary: [
        { label: 'Net length', value: net, unit: 'm' },
        { label: 'Skirting', value: pcs, unit: 'lengths', key: true },
        { label: 'Adhesive', value: tubes, unit: 'tubes' },
      ],
      breakdown: [
        ['Perimeter', v.perimeter, 'm'], ['Less door openings', doorsM, 'm'], ['Net length', net, 'm'],
        ['Required incl. ' + v.waste + '% wastage', req, 'm'], ['Lengths (' + v.stock + ' m)', pcs, 'nos'],
        ['Length supplied', pcs * v.stock, 'm'], ['Adhesive tubes', tubes, 'nos'],
      ],
      cost: [
        line('Skirting', 'Material', pcs, 'length', v.pSkirt),
        line('Skirting adhesive', 'Material', tubes, 'tube', v.pAdh),
        line('Skirting labour', 'Labour', net, 'm', v.pLab),
      ],
      formulas: [
        'Net length = perimeter − (doors × door width)',
        'Lengths = ⌈ net length × (1 + wastage%) ÷ stock length ⌉',
        'Adhesive tubes = ⌈ net length ÷ coverage per tube ⌉',
      ],
      assumptions: ['Mitred corners and short returns are covered by the wastage allowance. Increase it for rooms with many corners or columns.'],
    };
  },
});

// 7. CONCRETE & SCREED -----------------------------------------------------
def({
  id: 'concrete', title: 'Concrete & screed', short: 'Concrete', group: 'Civil',
  fields: [
    sel('kind', 'Work type', [['rmc', 'Concrete – ready-mix'], ['site', 'Concrete – site mix (nominal ratio)'], ['screed', 'Cement-sand screed']], 'screed', { group: 'Measurements' }),
    ...areaFields(6, 5),
    num('thk', 'Thickness', 'mm', 50, { group: 'Measurements', positive: true, max: 1000 }),
    num('order', 'Ready-mix order increment', 'm³', 0.5, { group: 'Material & coverage', positive: true, showIf: (v) => v.kind === 'rmc' }),
    num('rc', 'Mix ratio – cement', 'part', 1, { group: 'Material & coverage', positive: true, showIf: (v) => v.kind !== 'rmc' }),
    num('rs', 'Mix ratio – sand', 'parts', 4, { group: 'Material & coverage', positive: true, showIf: (v) => v.kind !== 'rmc' }),
    num('ra', 'Mix ratio – aggregate', 'parts', 4, { group: 'Material & coverage', showIf: (v) => v.kind === 'site' }),
    num('dry', 'Dry volume factor', '×', 1.33, { group: 'Material & coverage', positive: true, indicative: true, showIf: (v) => v.kind !== 'rmc', help: 'Converts wet volume to dry loose material. Commonly 1.54 for concrete, 1.27–1.33 for mortar/screed.' }),
    num('cemDen', 'Cement bulk density', 'kg/m³', 1440, { group: 'Material & coverage', positive: true, showIf: (v) => v.kind !== 'rmc' }),
    num('bag', 'Cement bag size', 'kg', 50, { group: 'Material & coverage', positive: true, showIf: (v) => v.kind !== 'rmc' }),
    waste('waste', 'Wastage', 5, { help: 'Covers uneven substrate, spillage and pump losses.' }),
    price('pRmc', 'Ready-mix concrete', 'AED/m³', 320, { showIf: (v) => v.kind === 'rmc' }),
    price('pCem', 'Cement', 'AED/bag', 17, { showIf: (v) => v.kind !== 'rmc' }),
    price('pSand', 'Sand', 'AED/m³', 90, { showIf: (v) => v.kind !== 'rmc' }),
    price('pAgg', 'Aggregate', 'AED/m³', 110, { showIf: (v) => v.kind === 'site' }),
    price('pLab', 'Labour rate', 'AED/m²', 20),
  ],
  check(v, e, w) {
    if (v.kind === 'screed' && v.thk > 100) w.push('Screed over 100 mm thick: consider lightweight fill or concrete, and check slab loading.');
    if (v.kind === 'screed' && v.thk < 25) w.push('Bonded cement-sand screeds are rarely laid below 25 mm. Check the specification.');
  },
  compute(v) {
    const A = grossArea(v), t = v.thk / 1000;
    const wet = A * t, wetW = wet * (1 + v.waste / 100);
    const cost = [];
    const bd = [['Area', A, 'm²'], ['Thickness', v.thk, 'mm'], ['Wet volume', wet, 'm³'], ['Volume incl. ' + v.waste + '% wastage', wetW, 'm³']];
    let summary, formulas, assumptions;
    if (v.kind === 'rmc') {
      const orderQ = ceil(wetW / v.order) * v.order;
      bd.push(['Order quantity (' + v.order + ' m³ steps)', orderQ, 'm³']);
      cost.push(line('Ready-mix concrete', 'Material', orderQ, 'm³', v.pRmc));
      summary = [{ label: 'Wet volume', value: wet, unit: 'm³' }, { label: 'Order quantity', value: orderQ, unit: 'm³', key: true }];
      formulas = ['Volume = area × thickness', 'Order = ⌈ volume × (1 + wastage%) ÷ increment ⌉ × increment'];
      assumptions = ['Grade, slump and exposure class must follow the structural engineer\'s specification. Pump hire, reinforcement and curing are excluded.'];
    } else {
      const parts = v.rc + v.rs + (v.kind === 'site' ? v.ra : 0);
      const dryV = wetW * v.dry;
      const cemM3 = dryV * v.rc / parts, sand = dryV * v.rs / parts, agg = v.kind === 'site' ? dryV * v.ra / parts : 0;
      const cemKg = cemM3 * v.cemDen, bags = ceil(cemKg / v.bag);
      bd.push(['Dry volume (× ' + v.dry + ')', dryV, 'm³'], ['Ratio total parts', parts, ''], ['Cement volume', cemM3, 'm³'], ['Cement weight', cemKg, 'kg'],
        ['Cement bags (' + v.bag + ' kg)', bags, 'bags'], ['Sand', sand, 'm³']);
      if (agg) bd.push(['Aggregate', agg, 'm³']);
      cost.push(line('Cement', 'Material', bags, 'bag', v.pCem), line('Sand', 'Material', r3(sand), 'm³', v.pSand));
      if (agg) cost.push(line('Aggregate', 'Material', r3(agg), 'm³', v.pAgg));
      summary = [{ label: 'Wet volume', value: wet, unit: 'm³' }, { label: 'Cement', value: bags, unit: 'bags', key: true }, { label: 'Sand', value: sand, unit: 'm³', key: true }];
      if (agg) summary.push({ label: 'Aggregate', value: agg, unit: 'm³', key: true });
      formulas = [
        'Wet volume = area × thickness × (1 + wastage%)',
        'Dry volume = wet volume × dry volume factor',
        'Each material = dry volume × its ratio part ÷ total parts',
        'Cement bags = ⌈ cement volume × bulk density ÷ bag size ⌉',
      ];
      assumptions = [
        'Nominal volume-batched mix for estimating only. Structural concrete must use the engineer\'s design mix.',
        'Water, admixtures, fibres, DPM and reinforcement mesh are excluded.',
      ];
    }
    cost.push(line(v.kind === 'screed' ? 'Screed labour' : 'Concrete labour', 'Labour', A, 'm²', v.pLab));
    return { summary, breakdown: bd, cost, formulas, assumptions };
  },
});

// 8. WALLPAPER -------------------------------------------------------------
def({
  id: 'wallpaper', title: 'Wallpaper', short: 'Wallpaper', group: 'Finishes',
  fields: [
    num('perimeter', 'Wall run to cover', 'm', 16, { group: 'Measurements', positive: true }),
    num('height', 'Wall height', 'm', 2.8, { group: 'Measurements', positive: true, max: 10 }),
    num('openW', 'Width of full-height openings to deduct', 'm', 0.9, { group: 'Measurements' }),
    num('rollW', 'Roll width', 'm', 0.53, { group: 'Material & coverage', positive: true }),
    num('rollL', 'Roll length', 'm', 10.05, { group: 'Material & coverage', positive: true }),
    num('repeat', 'Pattern repeat', 'cm', 0, { group: 'Material & coverage', max: 200 }),
    num('trim', 'Top & bottom trim allowance', 'cm', 10, { group: 'Material & coverage' }),
    num('pasteCov', 'Adhesive coverage per pack', 'm²', 25, { group: 'Material & coverage', positive: true, indicative: true }),
    waste('waste', 'Extra allowance', 5, { help: 'Spare rolls from the same batch for damage and future repairs.' }),
    price('pRoll', 'Wallpaper price', 'AED/roll', 120),
    price('pPaste', 'Adhesive', 'AED/pack', 35),
    price('pLab', 'Labour rate', 'AED/roll', 40),
  ],
  check(v, e) {
    const strip = v.height + v.repeat / 100 + v.trim / 100;
    if (strip > v.rollL) e.height = 'Strip length exceeds roll length';
    if (v.openW >= v.perimeter) e.openW = 'Openings must be less than the wall run';
  },
  compute(v) {
    const run = v.perimeter - v.openW;
    const strip = v.height + v.repeat / 100 + v.trim / 100;
    const perRoll = Math.floor(v.rollL / strip + EPS);
    const strips = ceil(run / v.rollW);
    const base = ceil(strips / perRoll);
    const rolls = ceil(base * (1 + v.waste / 100));
    const area = run * v.height;
    const paste = ceil(area / v.pasteCov);
    return {
      summary: [
        { label: 'Wall area', value: area, unit: 'm²' },
        { label: 'Strips', value: strips, unit: 'drops' },
        { label: 'Rolls', value: rolls, unit: 'rolls', key: true },
        { label: 'Adhesive', value: paste, unit: 'packs' },
      ],
      breakdown: [
        ['Wall run less openings', run, 'm'], ['Strip (drop) length', strip, 'm'], ['Strips per roll', perRoll, 'nos'],
        ['Strips required', strips, 'nos'], ['Rolls before allowance', base, 'rolls'], ['Rolls incl. ' + v.waste + '% allowance', rolls, 'rolls'],
        ['Wall area', area, 'm²'], ['Adhesive packs', paste, 'nos'],
      ],
      cost: [
        line('Wallpaper', 'Material', rolls, 'roll', v.pRoll),
        line('Wallpaper adhesive', 'Material', paste, 'pack', v.pPaste),
        line('Hanging labour', 'Labour', base, 'roll', v.pLab),
      ],
      formulas: [
        'Strip length = wall height + pattern repeat + trim allowance',
        'Strips per roll = ⌊ roll length ÷ strip length ⌋',
        'Strips = ⌈ (wall run − openings) ÷ roll width ⌉',
        'Rolls = ⌈ ⌈ strips ÷ strips per roll ⌉ × (1 + allowance%) ⌉',
      ],
      assumptions: [
        'Strip (drop) method: offcuts shorter than a full drop are not reused. Areas above doors and below windows are covered from offcuts.',
        'Order all rolls from one batch number. Labour is priced on rolls hung (before the spare allowance).',
      ],
    };
  },
});

// 9. BLOCKWORK -------------------------------------------------------------
def({
  id: 'blockwork', title: 'Blockwork', short: 'Blockwork', group: 'Civil',
  fields: [
    num('length', 'Wall length', 'm', 10, { group: 'Measurements', positive: true }),
    num('height', 'Wall height', 'm', 3, { group: 'Measurements', positive: true, max: 12 }),
    num('openArea', 'Openings area (deduct)', 'm²', 2, { group: 'Measurements' }),
    num('bL', 'Block length', 'mm', 400, { group: 'Material & coverage', positive: true }),
    num('bH', 'Block height', 'mm', 200, { group: 'Material & coverage', positive: true }),
    num('bT', 'Block thickness', 'mm', 200, { group: 'Material & coverage', positive: true }),
    num('joint', 'Mortar joint', 'mm', 10, { group: 'Material & coverage', max: 25 }),
    num('rc', 'Mortar ratio – cement', 'part', 1, { group: 'Material & coverage', positive: true }),
    num('rs', 'Mortar ratio – sand', 'parts', 4, { group: 'Material & coverage', positive: true, indicative: true }),
    num('dry', 'Mortar dry volume factor', '×', 1.33, { group: 'Material & coverage', positive: true, indicative: true }),
    num('cemDen', 'Cement bulk density', 'kg/m³', 1440, { group: 'Material & coverage', positive: true }),
    num('bag', 'Cement bag size', 'kg', 50, { group: 'Material & coverage', positive: true }),
    waste('waste', 'Block wastage', 5),
    waste('mWaste', 'Mortar wastage', 15),
    price('pBlock', 'Block price', 'AED/block', 3.5),
    price('pCem', 'Cement', 'AED/bag', 17),
    price('pSand', 'Sand', 'AED/m³', 90),
    price('pLab', 'Labour rate', 'AED/m²', 18),
  ],
  check(v, e) { if (v.openArea >= v.length * v.height) e.openArea = 'Openings must be less than the wall area'; },
  compute(v) {
    const net = v.length * v.height - v.openArea;
    const faceA = ((v.bL + v.joint) / 1000) * ((v.bH + v.joint) / 1000);
    const perM2 = 1 / faceA;
    const blocksNet = net * perM2;
    const blocks = ceil(blocksNet * (1 + v.waste / 100));
    const t = v.bT / 1000;
    const mortarWet = (net * t - blocksNet * (v.bL / 1000) * (v.bH / 1000) * t);
    const mortarWetW = mortarWet * (1 + v.mWaste / 100);
    const dryV = mortarWetW * v.dry, parts = v.rc + v.rs;
    const cemKg = dryV * v.rc / parts * v.cemDen, bags = ceil(cemKg / v.bag), sand = dryV * v.rs / parts;
    return {
      summary: [
        { label: 'Net wall area', value: net, unit: 'm²' },
        { label: 'Blocks per m²', value: perM2, unit: 'nos' },
        { label: 'Blocks', value: blocks, unit: 'nos', key: true },
        { label: 'Cement', value: bags, unit: 'bags', key: true },
        { label: 'Sand', value: sand, unit: 'm³' },
      ],
      breakdown: [
        ['Gross area', v.length * v.height, 'm²'], ['Less openings', v.openArea, 'm²'], ['Net area', net, 'm²'],
        ['Block face incl. joint', faceA, 'm²'], ['Blocks per m²', perM2, 'nos'], ['Blocks (net)', blocksNet, 'nos'],
        ['Blocks incl. ' + v.waste + '% wastage', blocks, 'nos'], ['Mortar (wet)', mortarWet, 'm³'],
        ['Mortar incl. ' + v.mWaste + '% wastage', mortarWetW, 'm³'], ['Mortar dry volume', dryV, 'm³'],
        ['Cement', cemKg, 'kg'], ['Cement bags (' + v.bag + ' kg)', bags, 'bags'], ['Sand', sand, 'm³'],
      ],
      cost: [
        line('Concrete blocks ' + v.bT + ' mm', 'Material', blocks, 'block', v.pBlock),
        line('Cement', 'Material', bags, 'bag', v.pCem),
        line('Sand', 'Material', r3(sand), 'm³', v.pSand),
        line('Blockwork labour', 'Labour', net, 'm²', v.pLab),
      ],
      formulas: [
        'Blocks per m² = 1 ÷ [(block length + joint) × (block height + joint)]',
        'Blocks = ⌈ net area × blocks per m² × (1 + wastage%) ⌉',
        'Mortar (wet) = net area × thickness − blocks × block face × thickness',
        'Dry mortar = wet mortar × (1 + mortar wastage%) × dry factor; split by ratio',
        'Cement bags = ⌈ dry cement volume × bulk density ÷ bag size ⌉',
      ],
      assumptions: [
        'Mortar assumes full bed and perpend joints across the block thickness. Shell-bedded hollow blocks use less, so this is conservative.',
        'Lintels, tie beams, wall ties, DPC, plaster and block cores filling are excluded.',
      ],
    };
  },
});

// 10. COSTING (line items) ------------------------------------------------
export const CATEGORIES = ['Material', 'Labour', 'Subcontract', 'Equipment', 'Other'];
def({
  id: 'costing', title: 'Material & labour costing', short: 'Costing', group: 'Commercial', lines: true,
  fields: [
    num('prelim', 'Preliminaries / site overheads', '%', 0, { group: 'Add-ons', max: 100, warnAbove: 25, help: 'Applied to the direct cost subtotal.' }),
    num('contingency', 'Contingency', '%', 0, { group: 'Add-ons', max: 100, warnAbove: 20 }),
  ],
  check(v, e) {
    const L = v.lines || [];
    if (!L.length) e._lines = 'Add at least one cost line';
    L.forEach((l, i) => {
      if (!l.item || !String(l.item).trim()) e['l' + i + 'item'] = 'Description required';
      if (!(typeof l.qty === 'number' && Number.isFinite(l.qty) && l.qty >= 0)) e['l' + i + 'qty'] = 'Enter qty ≥ 0';
      if (!(typeof l.rate === 'number' && Number.isFinite(l.rate) && l.rate >= 0)) e['l' + i + 'rate'] = 'Enter rate ≥ 0';
    });
  },
  compute(v) {
    const lines = (v.lines || []).map((l) => line(l.item, CATEGORIES.includes(l.category) ? l.category : 'Other', l.qty, l.unit || '', l.rate));
    const ct = costTotals(lines);
    const prelimAmt = r2(ct.total * v.prelim / 100);
    const contAmt = r2((ct.total + prelimAmt) * v.contingency / 100);
    const total = r2(ct.total + prelimAmt + contAmt);
    const summary = [
      ...CATEGORIES.filter((c) => ct.byCategory[c]).map((c) => ({ label: c, value: ct.byCategory[c], unit: 'AED', money: true })),
      { label: 'Direct cost', value: ct.total, unit: 'AED', money: true },
      ...(prelimAmt ? [{ label: 'Preliminaries ' + v.prelim + '%', value: prelimAmt, unit: 'AED', money: true }] : []),
      ...(contAmt ? [{ label: 'Contingency ' + v.contingency + '%', value: contAmt, unit: 'AED', money: true }] : []),
      { label: 'Total cost (excl. VAT)', value: total, unit: 'AED', money: true, key: true },
    ];
    return {
      summary, cost: lines, totalCost: total,
      breakdown: CATEGORIES.map((c) => [c + ' share', ct.total ? ct.byCategory[c] / ct.total * 100 : 0, '%']).filter((r) => r[1] > 0),
      formulas: [
        'Line amount = quantity × unit rate',
        'Direct cost = Σ line amounts',
        'Preliminaries = direct cost × preliminaries%',
        'Contingency = (direct cost + preliminaries) × contingency%',
        'Total cost = direct cost + preliminaries + contingency (excluding VAT)',
      ],
      assumptions: ['All amounts are cost to Kaizen, excluding VAT and profit. Use the Gross profit module to build the selling price.'],
    };
  },
});

// 11. GROSS PROFIT / MARKUP ------------------------------------------------
export function markupToMargin(m) { return m / (100 + m) * 100; }
export function marginToMarkup(g) { return g / (100 - g) * 100; }
def({
  id: 'profit', title: 'Gross profit, markup & selling price', short: 'Profit', group: 'Commercial',
  fields: [
    sel('mode', 'I know the', [['markup', 'Cost + markup %'], ['margin', 'Cost + target gross margin %'], ['price', 'Cost + selling price']], 'margin', { group: 'Inputs' }),
    num('cost', 'Total cost (excl. VAT)', 'AED', 10000, { group: 'Inputs', positive: true }),
    num('markup', 'Markup on cost', '%', 25, { group: 'Inputs', showIf: (v) => v.mode === 'markup', max: 1000 }),
    num('margin', 'Target gross margin on price', '%', 20, { group: 'Inputs', showIf: (v) => v.mode === 'margin', max: 99.99 }),
    num('price', 'Selling price (excl. VAT)', 'AED', 12500, { group: 'Inputs', showIf: (v) => v.mode === 'price', positive: true }),
    num('vat', 'VAT rate', '%', 5, { group: 'Inputs', max: 100 }),
  ],
  check(v, e, w) {
    if (v.mode === 'margin' && v.margin >= 100) e.margin = 'Margin must be below 100%';
    if (v.mode === 'price' && v.price < v.cost) w.push('Selling price is below cost: this is a loss.');
  },
  compute(v) {
    let price;
    if (v.mode === 'markup') price = v.cost * (1 + v.markup / 100);
    else if (v.mode === 'margin') price = v.cost / (1 - v.margin / 100);
    else price = v.price;
    price = r2(price);
    const gp = r2(price - v.cost);
    const margin = price ? gp / price * 100 : 0;
    const markup = gp / v.cost * 100;
    const vatAmt = r2(price * v.vat / 100);
    const table = [10, 15, 20, 25, 30, 40, 50].map((m) => [`Markup ${m}%`, markupToMargin(m), '% margin']);
    return {
      summary: [
        { label: 'Selling price (excl. VAT)', value: price, unit: 'AED', money: true, key: true },
        { label: 'Gross profit', value: gp, unit: 'AED', money: true },
        { label: 'Gross margin (on price)', value: margin, unit: '%', pct: true, key: true },
        { label: 'Markup (on cost)', value: markup, unit: '%', pct: true, key: true },
        { label: 'VAT ' + v.vat + '%', value: vatAmt, unit: 'AED', money: true },
        { label: 'Selling price incl. VAT', value: r2(price + vatAmt), unit: 'AED', money: true },
      ],
      breakdown: [['Cost', v.cost, 'AED'], ['Selling price', price, 'AED'], ['Gross profit', gp, 'AED'], ['Margin', margin, '%'], ['Markup', markup, '%'], ...table],
      formulas: [
        'Gross profit = selling price − cost',
        'Gross margin % = gross profit ÷ selling price × 100',
        'Markup % = gross profit ÷ cost × 100',
        'Price from markup = cost × (1 + markup%)',
        'Price from margin = cost ÷ (1 − margin%)',
        'Margin = markup ÷ (1 + markup);  Markup = margin ÷ (1 − margin)',
      ],
      assumptions: [
        'Margin is measured on selling price; markup is measured on cost. The same profit gives a lower margin % than markup %.',
        'All figures exclude VAT. VAT is collected for the FTA and is not profit.',
        'Gross profit is before company overheads. Net profit is lower.',
      ],
      warnings: margin < 10 && gp >= 0 ? ['Gross margin below 10% leaves little room for overheads and risk.'] : [],
    };
  },
});

// 12. VAT -------------------------------------------------------------------
def({
  id: 'vat', title: 'VAT calculator', short: 'VAT', group: 'Commercial',
  fields: [
    sel('mode', 'Calculation', [['add', 'Add VAT to a net amount'], ['extract', 'Extract VAT from a gross amount']], 'add', { group: 'Inputs' }),
    num('amount', 'Amount', 'AED', 10000, { group: 'Inputs', positive: true }),
    num('rate', 'VAT rate', '%', 5, { group: 'Inputs', max: 100, help: 'UAE standard rate is 5%. Some supplies are zero-rated or exempt.' }),
  ],
  check(v, e, w) { if (v.rate !== 5) w.push('VAT rate differs from the UAE standard rate of 5%. Confirm the treatment.'); },
  compute(v) {
    let net, vat, gross;
    if (v.mode === 'add') { net = r2(v.amount); vat = r2(net * v.rate / 100); gross = r2(net + vat); }
    else { gross = r2(v.amount); vat = r2(gross * v.rate / (100 + v.rate)); net = r2(gross - vat); }
    return {
      summary: [
        { label: 'Net amount (excl. VAT)', value: net, unit: 'AED', money: true },
        { label: 'VAT ' + v.rate + '%', value: vat, unit: 'AED', money: true, key: true },
        { label: 'Gross amount (incl. VAT)', value: gross, unit: 'AED', money: true, key: true },
      ],
      breakdown: [['Net', net, 'AED'], ['VAT', vat, 'AED'], ['Gross', gross, 'AED']],
      formulas: v.mode === 'add'
        ? ['VAT = net × rate%', 'Gross = net + VAT']
        : ['VAT = gross × rate ÷ (100 + rate)   e.g. 5/105', 'Net = gross − VAT'],
      assumptions: ['Amounts rounded to 2 decimals (fils). Tax invoices must show the VAT amount in AED. Confirm zero-rated or exempt supplies with your tax adviser.'],
    };
  },
});

export const byId = Object.fromEntries(MODULES.map((m) => [m.id, m]));
