// Site visit structure: a short first visit to understand the fit-out scope before quoting.
// Lighter than the detailed Site Condition Report (SCR-001): no room-by-room measurements or sign-off.
import { uid } from './db.js';

export const PREMISES = ['Office', 'Retail', 'F&B', 'Residential', 'Clinic', 'Warehouse / Industrial', 'Other'];
export const OCCUPANCY = ['Shell & core', 'Existing fit-out', 'Occupied', 'Under construction'];
export const SCOPE_STATUS = ['Yes', 'No', 'TBC'];
export const DESIGN = ['Client has design', 'Design & build', 'Concept only', 'Not known'];
export const DRAWINGS = ['Received', 'Requested', 'None'];
export const PRIORITY = ['Hot', 'Warm', 'Cold'];

// Fit-out trades the client may want. Tick Yes / No / TBC and add a short note.
export const SCOPE = [
  'Strip-out / demolition', 'Partitions & drywall', 'False ceiling', 'Flooring', 'Wall finishes & painting',
  'Doors & ironmongery', 'Glass partitions & glazing', 'Joinery & loose furniture', 'Electrical & lighting',
  'Data, IT, AV & security', 'HVAC (A/C & ventilation)', 'Plumbing & sanitary (washrooms / pantry)',
  'Fire alarm & fire fighting', 'Signage & branding', 'Design, drawings & authority approvals',
];
export const NEXT = [
  'Prepare quotation', 'Detailed site survey (SCR-001) needed', 'Request drawings / landlord fit-out guide',
  'Prepare design concept', 'MEP team site visit', 'Joinery team site visit', 'Arrange client meeting',
];

export function blank(defaults = {}) {
  const now = new Date();
  const iso = now.toISOString();
  return {
    id: uid(), status: 'draft', created: iso, updated: iso, sentAt: null,
    info: { project: '', ref: '', client: '', contact: '', phone: '', email: '', location: '', unit: '', gps: '',
      date: iso.slice(0, 10), time: now.toTimeString().slice(0, 5), visitedBy: defaults.surveyor || '', metWith: '',
      premises: '', occupancy: '', area: '' },
    brief: { requirement: '', design: '', drawings: '', budget: '', timeline: '', decision: '' },
    scope: SCOPE.map((item) => ({ id: uid(), item, inc: '', notes: '' })),
    site: { condition: '', access: '', risks: '' },
    next: { actions: [], followUp: '', priority: '', notes: '' },
    photos: [], // [{id, tag, caption, kind:'photo'|'sketch'}] blobs live in the photos store
  };
}
export const num = (x) => { const n = parseFloat(String(x ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
export const f2 = (x) => (x == null ? '' : (Math.round(x * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }));

export function missing(s) {
  const m = [];
  const i = s.info;
  if (!i.project.trim()) m.push('Project name');
  if (!i.client.trim()) m.push('Client name');
  if (!i.location.trim()) m.push('Project location');
  if (!i.date) m.push('Visit date');
  if (!i.visitedBy.trim()) m.push('Visited by');
  if (!s.scope.some((x) => x.inc === 'Yes' || x.inc === 'TBC')) m.push('Scope of works (nothing ticked Yes or TBC)');
  return m;
}
export function progress(s) {
  return {
    inScope: s.scope.filter((x) => x.inc === 'Yes').length,
    tbc: s.scope.filter((x) => x.inc === 'TBC').length,
    answered: s.scope.filter((x) => x.inc).length, of: s.scope.length,
    photos: s.photos.length,
  };
}
// Photo tag choices: General plus each scope item
export const tags = (s) => ['General', ...s.scope.map((c) => c.item).filter(Boolean)];
export function fileBase(s) {
  const p = (s.info.project || 'Visit').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 50) || 'Visit';
  return `SiteVisit_${p}_${s.info.date || new Date().toISOString().slice(0, 10)}`;
}
export const fmtDate = (d) => { if (!d) return ''; const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}`; };
