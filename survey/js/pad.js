// Finger/pen drawing pad used for signatures and site sketches.
export function pad(canvas, { color = '#1c2430', width = 2.2, bg = '#fff', image = null } = {}) {
  const ctx = canvas.getContext('2d');
  let strokes = [], cur = null, pen = { color, width }, img = image;
  const dpr = () => window.devicePixelRatio || 1;
  function size() {
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(r.width * dpr())); canvas.height = Math.max(1, Math.round(r.height * dpr()));
    redraw();
  }
  function redraw() {
    const d = dpr();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (img) { const k = Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight); ctx.drawImage(img, 0, 0, img.naturalWidth * k, img.naturalHeight * k); }
    ctx.setTransform(d, 0, 0, d, 0, 0); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const s of strokes) draw(s);
  }
  function draw(s) {
    const r = canvas.getBoundingClientRect();
    ctx.strokeStyle = s.color; ctx.lineWidth = s.width; ctx.beginPath();
    s.pts.forEach(([x, y], i) => { const X = x * r.width, Y = y * r.height; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); });
    if (s.pts.length === 1) { const [x, y] = s.pts[0]; ctx.lineTo(x * r.width + 0.1, y * r.height); }
    ctx.stroke();
  }
  const pt = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); cur = { ...pen, pts: [pt(e)] }; strokes.push(cur); draw(cur); });
  canvas.addEventListener('pointermove', (e) => { if (!cur) return; cur.pts.push(pt(e)); redraw(); });
  const end = () => { cur = null; };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  const ro = new ResizeObserver(size); ro.observe(canvas);
  size();
  return {
    empty: () => !strokes.length,
    hasImage: () => !!img,
    setImage(i) { img = i; redraw(); },
    clear() { strokes = []; img = null; redraw(); },
    undo() { strokes.pop(); redraw(); },
    setPen(p) { pen = { ...pen, ...p }; },
    toDataURL(type = 'image/png', q) { return canvas.toDataURL(type, q); },
    toBlob(type = 'image/jpeg', q = 0.85) { return new Promise((r) => canvas.toBlob(r, type, q)); },
    destroy() { ro.disconnect(); },
  };
}
