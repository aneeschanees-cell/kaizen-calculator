// Photo compression: phones produce 3-8 MB photos; we keep ~1600 px JPEGs (~250 KB) so dozens fit in storage and in an email.
export function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read image')); i.src = src; });
}
export async function compress(file, max = 1600, q = 0.75) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url); // browsers apply EXIF orientation when drawing
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
    return { blob, w, h };
  } finally { URL.revokeObjectURL(url); }
}
export const blobToDataURL = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
export function dataURLToBlob(d) {
  const [h, b] = d.split(','); const bin = atob(b); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: (h.match(/data:([^;]+)/) || [])[1] || 'image/jpeg' });
}
// Load a stored photo as an <img>. Object URL first; if the browser refuses it, try a data URL.
export async function loadBlobImage(blob) {
  const url = URL.createObjectURL(blob);
  try { return await loadImage(url); }
  catch { return loadImage(await blobToDataURL(blob)); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
// Smaller copy for the PDF so a 20-photo report stays under typical email limits
export async function forPdf(blob, max = 1200, q = 0.68) {
  const img = await loadBlobImage(blob);
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
  return { data: c.toDataURL('image/jpeg', q), w, h };
}
