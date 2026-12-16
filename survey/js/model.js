// Survey structure. Mirrors form SCR-001 so the PDF lines up with the paper form.
import { uid } from './db.js';

export const FORM_REF = 'SCR-001';
export const CEILING = ['Gypsum Board', 'Concrete / Slab', 'Grid / T-Bar', 'Exposed', 'Other'];
export const CONDITION = ['Good', 'Fair', 'Poor', 'N/A'];
export const ACTION = ['Retain', 'Demo', 'New', 'N/A'];
export const YNA = ['Yes', 'No', 'N/A'];
export const PREMISES = ['Office', 'Retail', 'F&B', 'Residential', 'Clinic', 'Warehouse / Industrial', 'Other'];
export const OCCUPANCY = ['Vacant', 'Occupied', 'Shell & core', 'Under construction'];

// Section 2 list exactly as on SCR-001 Rev. 2
export const CHECKLIST = [
  'Floor Finish (tiles / carpet / timber)', 'Ceiling (existing type & height)', 'Internal Partitions / Walls', 'Main Entrance Door & Frame',
  'Internal Doors & Frames', 'Windows & Glazing', 'Electrical Distribution Board (DB)', 'Power Points / Sockets', 'Lighting Fixtures',
  'Emergency Lighting & Exit Signs', 'A/C System (type & no. of units)', 'A/C Ductwork & Diffusers', 'Plumbing & Sanitary (toilets / pantry)',
  'Hot Water System', 'Smoke Detectors', 'Sprinklers', 'Emergency Lights', 'Exit Lights', 'Sounder', 'Break Glass',
];
// Section 3: the two SCR-001 rows, then site logistics that affect pricing and programme
export const AUTHORITY = [
  'NOC / Permit required from landlord', 'Municipality / DM & Civil Defence Approvals',
  'Free zone / master developer approval (e.g. JAFZA, DMCC, Trakhees)', 'Landlord fit-out guide / design criteria received',
  'Working hour or noise restrictions', 'Service lift / material access available', 'Parking / loading bay for deliveries', 'Security deposit / insurance required by building',
];

export function blank(defaults = {}) {
  const now = new Date();
  const iso = now.toISOString();
  return {
    id: uid(), status: 'draft', created: iso, updated: iso, sentAt: null,
    info: { project: '', ref: '', client: '', contact: '', phone: '', email: '', location: '', unit: '', gps: '', date: iso.slice(0, 10), time: now.toTimeString().slice(0, 5),
      surveyor: defaults.surveyor || '', siteContact: '', premises: '', occupancy: '' },
    rooms: [room()],
    checklist: CHECKLIST.map((item) => ({ id: uid(), item, cond: '', qty: '', action: '', notes: '' })),
    authority: AUTHORITY.map((req) => ({ id: uid(), req, status: '', notes: '' })),
    notes: { scope: '', observations: '', budget: '', timeline: '' },
    photos: [], // [{id, tag, caption, kind:'photo'|'sketch'}] blobs live in the photos store
    sign: { name: defaults.surveyor || '', date: iso.slice(0, 10), img: '' },
    client: { name: '', img: '' },
  };
}
export const room = () => ({ id: uid(), name: '', l: '', w: '', h: '', area: '', ceiling: '', notes: '' });
export const num = (x) => { const n = parseFloat(String(x ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
// Area: typed value wins (irregular rooms), otherwise L x W
export function roomArea(r) {
  const a = num(r.area); if (a != null) return a;
  const l = num(r.l), w = num(r.w); return l != null && w != null ? l * w : null;
}
export const totalArea = (s) => s.rooms.reduce((t, r) => t + (roomArea(r) || 0), 0);
export const f2 = (x) => (x == null ? '' : (Math.round(x * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }));

export function missing(s) {
  const m = [];
  const i = s.info;
  if (!i.project.trim()) m.push('Project name');
  if (!i.client.trim()) m.push('Client name');
  if (!i.location.trim()) m.push('Project location');
  if (!i.date) m.push('Survey date');
  if (!i.surveyor.trim()) m.push('Survey conducted by');
  if (!s.rooms.some((r) => r.name.trim() && roomArea(r))) m.push('At least one measured space');
  if (!s.sign.img) m.push('Surveyor signature');
  return m;
}
export function progress(s) {
  const c = s.checklist.filter((x) => x.cond || x.action).length;
  return { rooms: s.rooms.filter((r) => r.name.trim() || roomArea(r)).length, checked: c, of: s.checklist.length, photos: s.photos.length };
}
// Tag choices for photos: General, each named space, each checklist item
export function tags(s) {
  return ['General', ...s.rooms.filter((r) => r.name.trim()).map((r) => r.name.trim()), ...s.checklist.map((c) => c.item)];
}
export function fileBase(s) {
  const p = (s.info.project || 'Survey').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 50) || 'Survey';
  return `SCR_${p}_${s.info.date || new Date().toISOString().slice(0, 10)}`;
}
export const fmtDate = (d) => { if (!d) return ''; const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}`; };
