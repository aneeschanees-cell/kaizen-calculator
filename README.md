# Kaizen Calculator

Offline Progressive Web App for interior fit-out estimating in the UAE. Metric units, AED, no login, no server, no paid APIs.

## Calculators

| # | Module | Main outputs |
|---|--------|--------------|
| 1 | Floor & wall tiles | Tiles, boxes, adhesive bags, grout bags, cost |
| 2 | Painting & primer | Putty, primer and paint litres and containers, cost |
| 3 | Gypsum ceilings | Boards, main/furring channels, hangers, perimeter angle, screws, tape, compound |
| 4 | Gypsum partitions | Boards, studs, tracks, insulation, screws, tape, compound |
| 5 | Vinyl & wooden flooring | Packs/rolls, underlay, adhesive, profiles |
| 6 | Skirting | Lengths, adhesive tubes |
| 7 | Concrete & screed | Ready-mix order quantity, or cement bags / sand / aggregate for nominal mixes |
| 8 | Wallpaper | Rolls by the strip (drop) method incl. pattern repeat |
| 9 | Blockwork | Blocks per m², blocks, mortar, cement bags, sand |
| 10 | Material & labour costing | Line items by category, preliminaries, contingency |
| 11 | Gross profit, markup & selling price | Price from markup or target margin, margin vs markup |
| 12 | VAT | Add VAT or extract VAT from a gross amount |

Every result shows its formulas, assumptions/exclusions, a full quantity breakdown and a cost table.

## Key rules built in

- **Nothing hardcoded.** Wastage, coverage, consumption, spacing, pack sizes, labour rates and prices are all inputs. Consumption rates that depend on the product are tagged **VERIFY** in the app and marked * in PDFs.
- **Sample prices are flagged.** Any price still at the app's sample value raises a warning in the app and on the PDF. They are placeholders, not supplier quotations.
- **Margin vs markup.** Margin = profit ÷ selling price. Markup = profit ÷ cost. Price from margin = cost ÷ (1 − margin). Price from markup = cost × (1 + markup).
- **VAT.** UAE standard rate 5% (editable). Extraction uses rate ÷ (100 + rate), i.e. 5/105.
- Order quantities round **up** to whole tiles, boxes, bags, lengths, rolls and containers (with a float-noise guard so exact multiples do not round up).

## Formula references

| Module | Formula | Basis |
|---|---|---|
| Tiles | Tiles = ⌈net area × (1 + waste) ÷ tile area⌉ | Nominal tile size, conservative |
| Grout | kg/m² = (A + B) ÷ (A × B) × thickness × joint × density | Standard grout-consumption formula published by grout manufacturers (A, B, thickness, joint in mm; density ≈ 1.6 for cementitious grout, editable) |
| Paint | L = area × coats ÷ spreading rate × (1 + waste) | Practical spreading rate from the product TDS |
| Ceilings | Channel run = area ÷ spacing; hangers = area ÷ (main spacing × hanger spacing); tape = area × (L + W) ÷ (L × W) | Area-based grid take-off |
| Partitions | Stud positions = ⌈length ÷ spacing⌉ + 1 + extra studs at openings | Single stud run |
| Blockwork | Blocks/m² = 1 ÷ ((L + joint)(H + joint)); mortar = wall volume − block volume | 400×200 + 10 mm joint gives 11.61 blocks/m² |
| Concrete/screed | Dry volume = wet × dry factor (1.54 concrete, 1.27–1.33 mortar, editable); cement bags = dry × part/total × 1440 ÷ 50 | Nominal volume batching, estimating only |
| Wallpaper | Strip = height + repeat + trim; strips/roll = ⌊roll length ÷ strip⌋; rolls = ⌈strips ÷ strips per roll⌉ × (1 + allowance) | Drop method |

Spacings, board layers and fixings for drywall must follow the system manufacturer's span tables and any fire or acoustic tested build-up. Structural concrete must follow the engineer's design mix.

## Features

- Save, edit (update), duplicate and delete calculations. History is stored in the browser (localStorage) on the device.
- Backup and restore history as JSON.
- Professional A4 PDF reports (jsPDF + AutoTable) with Montserrat and Nunito embedded, Kaizen header, slogan and standard footer, page numbers.
- Copy a plain-text summary for WhatsApp or email.
- "Add to cost sheet" sends any module's cost lines to the costing module; "Price this cost" sends the total to the margin module.
- Save your usual inputs as personal defaults per calculator.
- Light, dark and automatic themes.
- Installable PWA; service worker precaches all files for offline use.

## Run locally

```bash
npm test            # 15 formula and validation tests (Node 18+)
npm start           # serves on http://localhost:8080
```

No build step. Any static host works (GitHub Pages, Netlify, IIS, SharePoint is not suitable because of service-worker rules).

## Install on iPhone

Open the GitHub Pages URL in Safari → Share → Add to Home Screen → open once online. It then works offline.

## Updating

Change files, bump `VERSION` in `sw.js` and `APP_VERSION` in `js/app.js`, then push. Installed apps pick up the new version on the next launch while online.

## Structure

```
index.html            app shell
css/app.css           styles (light/dark)
js/calc.js            calculation engine (pure functions, unit-tested)
js/app.js             UI, routing, history, settings
js/pdf.js             PDF report builder
js/format.js, store.js
sw.js, manifest.webmanifest, icons/
fonts/                Montserrat & Nunito (SIL Open Font License), Latin subset
vendor/               jsPDF 2.5.2, jsPDF-AutoTable 3.8.4 (MIT)
tests/calc.test.mjs   formula tests
```

Note: no approved Kaizen logo file was available, so the app uses a text wordmark. Replace `icons/*` and the header wordmark when the logo is supplied.
