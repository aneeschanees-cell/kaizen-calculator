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

---

# Kaizen Site Survey (`/survey/`)

Offline field app for the first site visit on a new enquiry. It follows form **SCR-001 Site Condition Report** and produces the same report as an A4 PDF.

**Open it at** `<your site>/survey/` and use *Add to Home Screen*. It installs as its own app (Kaizen Survey) next to the calculator and shares its fonts, icons and PDF library.

| Section | What the engineer records |
|---|---|
| Project details | Project, enquiry ref, client and contact, location, unit, GPS (one tap), date/time, surveyor, site contact, premises type, site status |
| 1 Spaces | Unlimited spaces: L × W × H, auto area (or typed area for irregular rooms, marked *), ceiling type, notes, total area |
| 2 Conditions | The 20 SCR-001 items with tap buttons for Good/Fair/Poor/N/A and Retain/Demo/New/N/A, qty, notes, photo per item; extra items can be added |
| 3 Authority | The two SCR-001 rows plus free zone/master developer approval, fit-out guide, working hours, service lift, loading bay, deposit; extra rows can be added |
| 4 Notes | Client scope, observations/risks/assumptions, budget indication, target timeline |
| 5 Photos | Camera or gallery, tagged to a space or checklist item, caption, finger mark-up; freehand site sketches |
| 6 Sign-off | Surveyor finger signature, optional client representative signature |

**Send to office** builds the PDF (`SCR_<Project>_<date>.pdf`). On phones that support it, the share sheet opens with the PDF attached so the engineer picks Outlook or Gmail. Otherwise the PDF downloads and an email draft opens addressed to the office (set in Settings, default info.kaizeninteriors@kpme.com) with a summary in the body. A web app cannot attach a file to an email by itself; that is a browser security limit.

**Storage.** Surveys and photos are kept in IndexedDB on the phone, autosaved on every change. Photos are resized to about 1600 px (~0.3 MB). Settings has backup/restore to a JSON file. Nothing is uploaded anywhere.

On release: bump `VERSION` in `survey/sw.js` and `APP_VERSION` in `survey/js/app.js`.

# Kaizen Site Visit (`/visit/`)

Quick app for a **first site visit**, before a detailed survey: understand what the client wants, which fit-out trades are in scope, and take photos. Lighter than the Site Survey: no room-by-room measurements, condition checklist or signatures.

**Open it at** `<your site>/visit/` and use *Add to Home Screen*. It installs as its own app (Kaizen Visit) and keeps its own data on the phone, separate from the survey app.

| Section | What is captured |
|---|---|
| Project details | Project, ref, client and contact, location, unit, GPS, date/time, visited by, met on site, premises type, site status, approx. area |
| 1 Client brief | Requirement in the client's words, design status, drawings, budget indication, target timeline, decision maker |
| 2 Fit-out scope | 15 trades (strip-out to approvals) marked Yes / No / TBC with a note and photo button each, plus custom items |
| 3 Site observations | Existing condition, access / working hours / building rules, risks and items to confirm |
| 4 Photos | Camera, gallery, sketch, mark-up, tag to a trade, caption |
| 5 Next steps | Agreed actions (quote, detailed survey, drawings, MEP or joinery team visit…), lead priority, follow-up date |

**Report:** one-page A4 "Site Visit Report" in the Kaizen Interiors design system (approved lockup, black on white, gold for TBC). Yes/TBC trades are listed two per row; "No" items are summarised in one line. Up to 6 photos sit on the page; text steps down in size to keep it on one sheet, and any extra photos go to an appendix page.

**Logo:** `visit/img/kaizen-lockup.png` is the primary lockup from the Kaizen Interiors design system (trimmed, transparent). App icons use the metal K mark. Do not redraw or recolour either.

On release: bump `VERSION` in `visit/sw.js` and `APP_VERSION` in `visit/js/app.js`. The visit app reuses `survey/css/survey.css`, so a change there affects both apps.
