import * as THREE from 'three';

/**
 * All textures are generated procedurally on canvas so the game has zero
 * external asset dependencies and still reads as a damp 1970s apartment block.
 */
const cache = new Map();

function canvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function noise(ctx, size, amount, alpha = 0.5) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    d[i + 3] = Math.max(0, Math.min(255, d[i + 3] * alpha + 255 * (1 - alpha)));
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx, size, count, color, maxR, alpha) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const r = 4 + Math.random() * maxR;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color.replace('ALPHA', alpha));
    g.addColorStop(1, color.replace('ALPHA', 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
}

function toTexture(c, repeatX, repeatY, anisotropy) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

/* ---------------- generators ---------------- */

function woodFloorCanvas(size = 512) {
  const c = canvas(size), ctx = c.getContext('2d');
  ctx.fillStyle = '#4c3a29';
  ctx.fillRect(0, 0, size, size);
  const plankH = size / 8;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const tone = 40 + Math.random() * 22;
    ctx.fillStyle = `rgb(${tone + 32},${tone + 18},${tone + 6})`;
    ctx.fillRect(0, y, size, plankH - 1.5);
    // grain
    for (let i = 0; i < 40; i++) {
      ctx.strokeStyle = `rgba(${18 + Math.random() * 20},${12 + Math.random() * 14},${6 + Math.random() * 10},${0.12 + Math.random() * 0.22})`;
      ctx.lineWidth = Math.random() * 1.6;
      const gy = y + Math.random() * plankH;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      for (let x = 0; x < size; x += 24) ctx.lineTo(x, gy + Math.sin(x * 0.02 + row) * 2 + (Math.random() - 0.5) * 2);
      ctx.stroke();
    }
    // plank seams
    ctx.fillStyle = 'rgba(8,5,3,0.85)';
    ctx.fillRect(0, y + plankH - 2, size, 2);
    const split = Math.random() * size;
    ctx.fillRect(split, y, 2, plankH);
  }
  blotches(ctx, size, 26, 'rgba(10,8,5,ALPHA)', 50, 0.22);
  noise(ctx, size, 26);
  return c;
}

function wallpaperCanvas(size = 512, base = [62, 52, 44]) {
  const c = canvas(size), ctx = c.getContext('2d');
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
  ctx.fillRect(0, 0, size, size);
  // vertical stripes + damask-ish motif
  for (let x = 0; x < size; x += 32) {
    ctx.fillStyle = 'rgba(255,240,215,0.035)';
    ctx.fillRect(x, 0, 14, size);
  }
  const step = size / 4;
  ctx.strokeStyle = 'rgba(210,190,160,0.075)';
  ctx.lineWidth = 2;
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      ctx.save();
      ctx.translate(gx * step + step / 2, gy * step + step / 2);
      ctx.beginPath();
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const rr = a % 2 ? step * 0.12 : step * 0.3;
        ctx[a === 0 ? 'moveTo' : 'lineTo'](Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      ctx.closePath(); ctx.stroke();
      ctx.restore();
    }
  }
  // damp stains, peeling
  blotches(ctx, size, 16, 'rgba(28,22,16,ALPHA)', 90, 0.4);
  blotches(ctx, size, 8, 'rgba(120,120,90,ALPHA)', 40, 0.1);
  ctx.strokeStyle = 'rgba(20,15,10,0.25)';
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    let x = Math.random() * size, y = Math.random() * size;
    ctx.moveTo(x, y);
    for (let s = 0; s < 15; s++) { x += (Math.random() - 0.5) * 18; y += Math.random() * 14; ctx.lineTo(x, y); }
    ctx.lineWidth = Math.random() * 1.6;
    ctx.stroke();
  }
  noise(ctx, size, 22);
  return c;
}

function plasterCanvas(size = 512, tint = [48, 46, 42]) {
  const c = canvas(size), ctx = c.getContext('2d');
  ctx.fillStyle = `rgb(${tint[0]},${tint[1]},${tint[2]})`;
  ctx.fillRect(0, 0, size, size);
  blotches(ctx, size, 30, 'rgba(15,14,12,ALPHA)', 110, 0.3);
  blotches(ctx, size, 14, 'rgba(150,145,130,ALPHA)', 60, 0.07);
  noise(ctx, size, 34);
  return c;
}

function concreteCanvas(size = 512) {
  const c = canvas(size), ctx = c.getContext('2d');
  ctx.fillStyle = '#565550';
  ctx.fillRect(0, 0, size, size);
  blotches(ctx, size, 40, 'rgba(110,108,100,ALPHA)', 70, 0.14);
  blotches(ctx, size, 26, 'rgba(18,18,16,ALPHA)', 120, 0.3);
  noise(ctx, size, 40);
  // form lines
  ctx.strokeStyle = 'rgba(20,20,18,0.35)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(0, (size / 4) * i); ctx.lineTo(size, (size / 4) * i); ctx.stroke();
  }
  return c;
}

function tileCanvas(size = 256, c1 = '#8f8f86', c2 = '#6f6f68') {
  const c = canvas(size), ctx = c.getContext('2d');
  ctx.fillStyle = c2; ctx.fillRect(0, 0, size, size);
  const n = 4, s = size / n;
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
    ctx.fillStyle = (x + y) % 2 ? c1 : c2;
    ctx.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
  }
  blotches(ctx, size, 20, 'rgba(30,30,25,ALPHA)', 40, 0.25);
  noise(ctx, size, 20);
  return c;
}

function doorCanvas(size = 256, tint = [58, 42, 30]) {
  const c = canvas(size), ctx = c.getContext('2d');
  ctx.fillStyle = `rgb(${tint[0]},${tint[1]},${tint[2]})`;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 120; i++) {
    ctx.strokeStyle = `rgba(${tint[0] - 18},${tint[1] - 14},${tint[2] - 10},${0.1 + Math.random() * 0.2})`;
    ctx.lineWidth = Math.random() * 2.2;
    const x = Math.random() * size;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (Math.random() - 0.5) * 8, size); ctx.stroke();
  }
  blotches(ctx, size, 18, 'rgba(20,14,8,ALPHA)', 60, 0.28);
  noise(ctx, size, 22);
  return c;
}

function fabricCanvas(size = 256, rgb = [70, 32, 30]) {
  const c = canvas(size), ctx = c.getContext('2d');
  ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size; i += 3) {
    ctx.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.08})`;
    ctx.fillRect(0, i, size, 1);
    ctx.fillStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.03})`;
    ctx.fillRect(i, 0, 1, size);
  }
  blotches(ctx, size, 14, 'rgba(0,0,0,ALPHA)', 50, 0.18);
  noise(ctx, size, 16);
  return c;
}

function rustCanvas(size = 256) {
  const c = canvas(size), ctx = c.getContext('2d');
  ctx.fillStyle = '#4a3d31'; ctx.fillRect(0, 0, size, size);
  blotches(ctx, size, 60, 'rgba(120,60,25,ALPHA)', 40, 0.35);
  blotches(ctx, size, 40, 'rgba(30,22,16,ALPHA)', 50, 0.35);
  noise(ctx, size, 36);
  return c;
}

/** A framed family photograph rendered procedurally (aged, faded). */
export function photoTexture(kind = 0) {
  const size = 256;
  const c = canvas(size), ctx = c.getContext('2d');
  ctx.fillStyle = '#b9ab8d'; ctx.fillRect(0, 0, size, size);
  // sky / wall
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#9aa08d'); g.addColorStop(1, '#6b6a56');
  ctx.fillStyle = g; ctx.fillRect(8, 8, size - 16, size - 16);

  const figure = (x, y, h, tone, child = false) => {
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.ellipse(x, y - h * 0.86, h * 0.13, h * 0.16, 0, 0, Math.PI * 2); // head
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - h * 0.19, y);
    ctx.lineTo(x - h * 0.13, y - h * 0.74);
    ctx.lineTo(x + h * 0.13, y - h * 0.74);
    ctx.lineTo(x + h * 0.19, y);
    ctx.closePath(); ctx.fill();
    if (child) { ctx.fillRect(x - h * 0.1, y - h * 0.05, h * 0.2, h * 0.1); }
  };

  if (kind === 0) {
    // grandmother + child by a doorway
    figure(96, 210, 130, 'rgba(40,36,30,0.82)');
    figure(150, 214, 76, 'rgba(52,48,40,0.82)', true);
    ctx.strokeStyle = 'rgba(40,36,30,0.5)'; ctx.lineWidth = 6;
    ctx.strokeRect(40, 40, 60, 170);
  } else if (kind === 1) {
    // birthday table
    ctx.fillStyle = 'rgba(70,60,45,0.5)'; ctx.fillRect(20, 190, 216, 8);
    figure(80, 188, 120, 'rgba(38,34,28,0.85)');
    figure(190, 188, 96, 'rgba(46,42,34,0.85)');
    ctx.fillStyle = 'rgba(220,190,120,0.6)';
    for (let i = 0; i < 4; i++) ctx.fillRect(120 + i * 10, 178, 3, 12);
  } else {
    // corridor with a small figure far away
    ctx.fillStyle = 'rgba(30,28,24,0.55)';
    ctx.fillRect(0, 60, 256, 18);
    ctx.beginPath();
    ctx.moveTo(0, 256); ctx.lineTo(96, 96); ctx.lineTo(160, 96); ctx.lineTo(256, 256);
    ctx.closePath(); ctx.fill();
    figure(128, 176, 58, 'rgba(16,15,13,0.95)', true);
  }

  // photo border (white)
  ctx.strokeStyle = 'rgba(235,228,210,0.9)'; ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, size - 14, size - 14);
  // aging
  blotches(ctx, size, 22, 'rgba(120,90,50,ALPHA)', 46, 0.2);
  ctx.fillStyle = 'rgba(210,190,150,0.07)'; ctx.fillRect(0, 0, size, size);
  noise(ctx, size, 26);
  return toTexture(c, 1, 1, 4);
}

/* ---------------- public API ---------------- */

const defs = {
  /* `metres` is how many world metres one tile of this texture should cover.
     buildKit scales each box face's UVs by its real size, so tiling is now a
     property of the material rather than of the box. `repeat` is left at 1:1
     because the UVs already carry the tiling, and keeping it in one place means
     a 0.4 m tread and a 5.4 m landing grid line up instead of beating against
     each other. */
  woodFloor:  { make: () => woodFloorCanvas(512), metres: 2.4, repeat: [1, 1], rough: 0.72, metal: 0.0 },
  woodFloorV: { make: () => woodFloorCanvas(512), metres: 2.4, repeat: [1, 1], rough: 0.72, metal: 0.0 },
  wallpaper:  { make: () => wallpaperCanvas(512, [96, 84, 70]), metres: 1.6, repeat: [1, 1], rough: 0.94 },
  wallpaperG: { make: () => wallpaperCanvas(512, [70, 78, 64]), metres: 1.6, repeat: [1, 1], rough: 0.95 },
  wallpaperR: { make: () => wallpaperCanvas(512, [86, 60, 55]), metres: 1.6, repeat: [1, 1], rough: 0.95 },
  plaster:    { make: () => plasterCanvas(512, [78, 75, 69]), metres: 1.5, repeat: [1, 1], rough: 0.96 },
  plasterW:   { make: () => plasterCanvas(512, [108, 103, 93]), metres: 1.5, repeat: [1, 1], rough: 0.95 },
  ceiling:    { make: () => plasterCanvas(512, [64, 62, 58]), metres: 1.8, repeat: [1, 1], rough: 0.98 },
  concrete:   { make: () => concreteCanvas(512), metres: 2.0, repeat: [1, 1], rough: 0.92 },
  /* the stairwell's concrete: one 512 px tile per 1.1 m, so the aggregate is
     legible underfoot and the treads and landing share the same grain */
  concreteW:  { make: () => concreteCanvas(512), metres: 1.1, repeat: [1, 1], rough: 0.95 },
  tile:       { make: () => tileCanvas(256), metres: 1.2, repeat: [1, 1], rough: 0.35, metal: 0.02 },
  tileSmall:  { make: () => tileCanvas(256, '#7d7f79', '#5f615c'), metres: 1.0, repeat: [1, 1], rough: 0.3 },
  door:       { make: () => doorCanvas(256, [58, 42, 30]), metres: 1.0, repeat: [1, 1], rough: 0.68 },
  doorPale:   { make: () => doorCanvas(256, [86, 78, 62]), metres: 1.0, repeat: [1, 1], rough: 0.7 },
  door19:     { make: () => doorCanvas(256, [40, 30, 22]), metres: 1.0, repeat: [1, 1], rough: 0.6 },
  fabric:     { make: () => fabricCanvas(256, [72, 30, 28]), metres: 0.8, repeat: [1, 1], rough: 0.95 },
  fabricG:    { make: () => fabricCanvas(256, [36, 48, 40]), metres: 0.8, repeat: [1, 1], rough: 0.95 },
  rust:       { make: () => rustCanvas(256), metres: 0.9, repeat: [1, 1], rough: 0.8, metal: 0.35 },
  metal:      { make: null, color: 0x3a3d40, rough: 0.42, metal: 0.8 },
  darkMetal:  { make: null, color: 0x1d1f21, rough: 0.5, metal: 0.7 },
  brass:      { make: null, color: 0x8a6a2a, rough: 0.35, metal: 0.9 },
  black:      { make: null, color: 0x0a0a0b, rough: 0.9, metal: 0.0 },
  paperMat:   { make: null, color: 0xb8ac90, rough: 0.95 },
  glass:      { make: null, color: 0x9fb4b8, rough: 0.08, metal: 0.1, transparent: true, opacity: 0.28 },
  mirror:     { make: null, color: 0x8a949a, rough: 0.05, metal: 1.0 },
  wood:       { make: () => doorCanvas(256, [46, 32, 22]), metres: 1.0, repeat: [1, 1], rough: 0.62 },
  woodDark:   { make: () => doorCanvas(256, [30, 21, 14]), metres: 1.0, repeat: [1, 1], rough: 0.58 }
};

/**
 * How many world metres one tile of `name` covers. buildKit uses this to size a
 * face's UVs, so every surface of that material has the same texel density no
 * matter how big the box is.
 */
export function textureMetres(name) {
  const d = defs[name];
  return d?.metres ?? 1.5;
}

export function getMaterial(name, anisotropy = 4) {
  const key = name + ':' + anisotropy;
  if (cache.has(key)) return cache.get(key);
  const d = defs[name] || defs.plaster;
  let mat;
  if (!d.make) {
    mat = new THREE.MeshStandardMaterial({
      color: d.color, roughness: d.rough ?? 0.8, metalness: d.metal ?? 0,
      transparent: !!d.transparent, opacity: d.opacity ?? 1
    });
  } else {
    const tex = toTexture(d.make(), d.repeat[0], d.repeat[1], anisotropy);
    mat = new THREE.MeshStandardMaterial({
      map: tex, roughness: d.rough ?? 0.85, metalness: d.metal ?? 0
    });
    if (d.transparent) { mat.transparent = true; mat.opacity = d.opacity; }
  }
  cache.set(key, mat);
  return mat;
}

export function setAnisotropy(value) {
  for (const mat of cache.values()) {
    if (mat.map) mat.map.anisotropy = value;
  }
}

export function clearMaterialCache() { cache.clear(); }
