// Stone shapes for the ring viewer. Units are millimetres.
// x runs across the finger (the stone's width), z runs along the finger (the stone's length), y points up.
// Angles are "normalised": a direction at angle a points to (cos a * W/2, sin a * L/2), so 90 is the +z tip.

const DEG = Math.PI / 180;

function num(v){
  if(typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v == null ? '' : v).replace(/[^0-9.\-]/g, '');
  if(!s || s === '-' || s === '.') return null;
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}

// stock shape names (as the portal writes them) to the shapes drawn here
export function shapeKey(name){
  const s = String(name || '').toLowerCase();
  if(/taper/.test(s)) return 'tapered';
  if(/bagu/.test(s)) return 'baguette';
  if(/portug/.test(s)) return 'portuguese';
  if(/hex/.test(s)) return 'hexagonal';
  if(/capsul/.test(s)) return 'capsule';
  if(/tri|trill/.test(s)) return 'triangular';
  if(/round|brilliant/.test(s)) return 'round';
  for(const k of ['oval', 'pear', 'marquise', 'heart', 'cushion', 'princess', 'radiant', 'emerald', 'asscher']){
    if(s.indexOf(k) >= 0) return k;
  }
  return 'other';
}

// "12.45*6.69*4.11", "3.98-4.02*2.39" (round: smallest-largest diameter, depth), "6.45 x 6.48 x 3.98"
export function parseMeasurements(s){
  if(s == null || s === '') return null;
  const txt = String(s).toLowerCase().replace(/mm/g, ' ').replace(/[×x*]/g, '*').replace(/\s+/g, '');
  const parts = txt.split('*').filter(Boolean);
  const nums = [];
  let range = false;
  parts.forEach((p, i) => {
    const m = i === 0 && p.match(/^(\d*\.?\d+)-(\d*\.?\d+)$/);
    if(m){ nums.push(parseFloat(m[1]), parseFloat(m[2])); range = true; }
    else { const n = parseFloat(p); if(isFinite(n)) nums.push(n); }
  });
  const ok = nums.filter(n => n > 0.3 && n < 60);
  if(ok.length < 2) return null;
  return { a: ok[0], b: ok[1], c: ok[2] || null, range };
}

// typical size of a 1 carat stone, length x width in mm
const ONE_CARAT = {
  round: [6.45, 6.45], portuguese: [6.45, 6.45], oval: [7.7, 5.7], pear: [8.5, 5.5], marquise: [10.0, 5.0],
  heart: [6.3, 6.9], cushion: [6.1, 5.8], princess: [5.5, 5.5], radiant: [6.6, 5.4], emerald: [7.0, 5.0],
  asscher: [5.5, 5.5], hexagonal: [8.6, 5.2], capsule: [8.4, 4.8], baguette: [8.8, 4.4], tapered: [8.8, 4.6],
  triangular: [7.0, 7.0], other: [6.45, 6.45]
};
const DEPTH = { round: 61.5, portuguese: 64, oval: 62, pear: 62, marquise: 60, heart: 61, cushion: 66, princess: 72,
  radiant: 66, emerald: 66, asscher: 68, hexagonal: 62, capsule: 66, baguette: 66, tapered: 66, triangular: 50, other: 62 };
const TABLE = { round: 57, portuguese: 56, princess: 70, radiant: 64, emerald: 66, asscher: 66, hexagonal: 66,
  capsule: 66, baguette: 70, tapered: 70, cushion: 62, triangular: 62 };

// the stock row (portal field names) to the size and shape the viewer draws
export function prepareStone(f){
  f = f || {};
  const key = shapeKey(f.shape);
  const m = parseMeasurements(f.measurements);
  const carat = num(f.carat);
  let L = 0, W = 0, D = 0;
  if(m){
    if(m.range){ L = Math.max(m.a, m.b); W = Math.min(m.a, m.b); }
    else if(key === 'heart'){ L = m.a; W = m.b; } // hearts are given as length x width, often wider than long
    else { L = Math.max(m.a, m.b); W = Math.min(m.a, m.b); }
    D = m.c || 0;
  }
  let measured = L > 0 && W > 0;
  if(!measured){
    const base = ONE_CARAT[key] || ONE_CARAT.other, k = Math.cbrt(carat && carat > 0 ? carat : 1);
    L = base[0] * k; W = base[1] * k;
  }
  if(key === 'round' || key === 'portuguese'){ const d = (L + W) / 2; L = d; W = d; }
  const minSide = Math.min(L, W);
  if(!(D > 0.25 * minSide && D < 1.1 * Math.max(L, W))){
    const dp = num(f.depth);
    D = ((dp > 35 && dp < 95) ? dp : DEPTH[key] || 62) / 100 * minSide;
  }
  const tp = num(f.table);
  const table = Math.min(0.78, Math.max(0.48, ((tp > 40 && tp < 90) ? tp : (TABLE[key] || 60)) / 100));
  let drawn = key;
  if(key === 'other') drawn = Math.abs(L - W) / W > 0.08 ? 'oval' : 'round';
  return { key: drawn, given: key, L, W, D, table, carat, color: String(f.color || '').trim(), measured };
}

// ---------- outlines ----------
function polyInside(poly, x, z){
  let inside = false;
  for(let i = 0, j = poly.length - 1; i < poly.length; j = i++){
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if(((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}
function cutRect(W, L, c){ // rectangle with cut corners, counter-clockwise from +x
  const w = W / 2, l = L / 2;
  return [[w, -l + c], [w, l - c], [w - c, l], [-w + c, l], [-w, l - c], [-w, -l + c], [-w + c, -l], [w - c, -l]];
}
// every shape: kind (brilliant or step), its outline test, and where the prongs go
export function makeShape(st){
  const L = st.L, W = st.W, k = st.key;
  const sh = { key: k, L, W, center: [0, 0], fold: 8, perSector: 4, kind: 'brilliant', inside: null, poly: null,
    prongs: [45, 135, 225, 315].map(a => ({ a })), sharp: [] };
  const w = W / 2, l = L / 2;
  if(k === 'round' || k === 'portuguese'){
    sh.inside = (x, z) => (x * x) / (w * w) + (z * z) / (l * l) <= 1;
    if(k === 'portuguese'){ sh.fold = 10; sh.perSector = 3; sh.prongs = [0, 60, 120, 180, 240, 300].map(a => ({ a })); }
  } else if(k === 'oval'){
    sh.inside = (x, z) => (x * x) / (w * w) + (z * z) / (l * l) <= 1;
    sh.prongs = [52, 128, 232, 308].map(a => ({ a }));
  } else if(k === 'cushion'){
    const p = 2.7;
    sh.inside = (x, z) => Math.pow(Math.abs(x / w), p) + Math.pow(Math.abs(z / l), p) <= 1;
  } else if(k === 'princess'){
    sh.inside = (x, z) => Math.abs(x) <= w && Math.abs(z) <= l;
    sh.prongs = [45, 135, 225, 315].map(a => ({ a, v: true }));
    sh.sharp = [45, 135, 225, 315];
  } else if(k === 'radiant'){
    const c = 0.16 * Math.min(W, L);
    sh.inside = (x, z) => Math.abs(x) <= w && Math.abs(z) <= l && (w - Math.abs(x)) + (l - Math.abs(z)) >= c;
  } else if(k === 'pear'){
    const r = w, cz = -l + r, tip = l;
    const half = z => {
      if(z < -l || z > l) return -1;
      if(z <= cz){ const d = z - cz; return Math.sqrt(Math.max(0, r * r - d * d)); }
      const t = (z - cz) / (tip - cz);
      return r * Math.pow(Math.cos(t * Math.PI / 2), 0.8);
    };
    sh.inside = (x, z) => Math.abs(x) <= half(z);
    sh.center = [0, -l * 0.12];
    sh.prongs = [{ a: 90, v: true }, { a: 212 }, { a: 328 }];
    sh.sharp = [90];
  } else if(k === 'marquise'){
    const R = (L * L + W * W) / (4 * W);
    sh.inside = (x, z) => Math.abs(z) <= l && Math.abs(x) <= Math.sqrt(Math.max(0, R * R - z * z)) - (R - w);
    sh.prongs = [{ a: 90, v: true }, { a: 270, v: true }, { a: 8 }, { a: 172 }];
    sh.sharp = [90, 270];
  } else if(k === 'heart'){
    // two round lobes toward -z, the point toward +z
    const rl = w * 0.54, ax = w - rl, cz = -l + rl;
    const below = z => { const t = (z - cz) / (l - cz); return w * Math.pow(Math.cos(Math.min(1, Math.max(0, t)) * Math.PI / 2), 0.92); };
    sh.inside = (x, z) => {
      if(z > l || z < -l) return false;
      const a = (x - ax) * (x - ax) + (z - cz) * (z - cz) <= rl * rl;
      const b = (x + ax) * (x + ax) + (z - cz) * (z - cz) <= rl * rl;
      return a || b || (z >= cz && Math.abs(x) <= below(z));
    };
    sh.center = [0, -l * 0.08];
    sh.prongs = [{ a: 90, v: true }, { a: 208 }, { a: 332 }];
    sh.sharp = [90];
  } else if(k === 'triangular'){
    const side = W, H = side * Math.sqrt(3) / 2;
    const V = [[0, H * 2 / 3], [-side / 2, -H / 3], [side / 2, -H / 3]];
    const s = 0.065 * side, R = (side * side / 4 + s * s) / (2 * s);
    const cc = [];
    for(let i = 0; i < 3; i++){
      const a = V[(i + 1) % 3], b = V[(i + 2) % 3];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, len = Math.hypot(mx, mz) || 1;
      cc.push([mx - mx / len * (R - s), mz - mz / len * (R - s)]); // centre on the inner side, so the side bulges out
    }
    sh.inside = (x, z) => cc.every(c => (x - c[0]) * (x - c[0]) + (z - c[1]) * (z - c[1]) <= R * R);
    sh.L = H; sh.fold = 6;
    sh.prongs = [{ a: 90, v: true }, { a: 210, v: true }, { a: 330, v: true }];
    sh.sharp = [90, 210, 330];
    sh.center = [0, 0];
  } else {
    // step cuts: emerald, asscher, baguette, tapered baguette, hexagonal, capsule
    sh.kind = 'step';
    let poly;
    if(k === 'emerald') poly = cutRect(W, L, 0.15 * Math.min(W, L));
    else if(k === 'asscher') poly = cutRect(W, L, 0.24 * Math.min(W, L));
    else if(k === 'baguette') poly = [[w, -l], [w, l], [-w, l], [-w, -l]];
    else if(k === 'tapered') poly = [[w, -l], [w * 0.62, l], [-w * 0.62, l], [-w, -l]];
    else if(k === 'hexagonal'){ const s = L * 0.2; poly = [[w, -s], [w, s], [0, l], [-w, s], [-w, -s], [0, -l]]; }
    else if(k === 'capsule'){
      // a rectangle with a half circle at each end, counter-clockwise from the right side
      poly = []; const r = w, c = Math.max(0, l - r), seg = 5;
      for(let i = 0; i <= seg; i++){ const a = (180 * i / seg) * DEG; poly.push([Math.cos(a) * r, c + Math.sin(a) * r]); }
      for(let i = 0; i <= seg; i++){ const a = (180 + 180 * i / seg) * DEG; poly.push([Math.cos(a) * r, -c + Math.sin(a) * r]); }
    }
    else poly = cutRect(W, L, 0.15 * Math.min(W, L));
    sh.poly = poly;
    sh.inside = (x, z) => polyInside(poly, x, z);
    if(k === 'hexagonal'){ sh.prongs = [{ a: 90, v: true }, { a: 270, v: true }, { a: 22 }, { a: 158 }, { a: 202 }, { a: 338 }]; sh.sharp = [90, 270]; }
    if(k === 'tapered' || k === 'baguette') sh.prongs = [{ a: 45, v: true }, { a: 135, v: true }, { a: 225, v: true }, { a: 315, v: true }];
  }
  return sh;
}
// where a ray from the shape centre at normalised angle a meets the outline
export function boundary(sh, aDeg){
  const a = aDeg * DEG, dx = Math.cos(a) * sh.W / 2, dz = Math.sin(a) * sh.L / 2;
  const len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  const cx = sh.center[0], cz = sh.center[1];
  let lo = 0, hi = Math.max(sh.L, sh.W) * 1.2;
  for(let i = 0; i < 40; i++){
    const mid = (lo + hi) / 2;
    if(sh.inside(cx + ux * mid, cz + uz * mid)) lo = mid; else hi = mid;
  }
  return [cx + ux * lo, cz + uz * lo];
}

// a dense closed outline with outward normals, for prongs, halos and bezels
export function outline(sh, n = 192, offset = 0){
  const pts = [];
  for(let i = 0; i < n; i++) pts.push(boundary(sh, 360 * i / n));
  const out = [];
  for(let i = 0; i < n; i++){
    const p = pts[(i - 1 + n) % n], q = pts[(i + 1) % n], c = pts[i];
    let tx = q[0] - p[0], tz = q[1] - p[1];
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    let nx = tz, nz = -tx;
    if(nx * (c[0] - sh.center[0]) + nz * (c[1] - sh.center[1]) < 0){ nx = -nx; nz = -nz; }
    out.push({ x: c[0] + nx * offset, z: c[1] + nz * offset, nx, nz, a: 360 * i / n });
  }
  return out;
}

// point and outward normal at one normalised angle
export function girdleAt(sh, aDeg){
  const c = boundary(sh, aDeg), p = boundary(sh, aDeg - 1.2), q = boundary(sh, aDeg + 1.2);
  let tx = q[0] - p[0], tz = q[1] - p[1];
  const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
  let nx = tz, nz = -tx;
  if(nx * (c[0] - sh.center[0]) + nz * (c[1] - sh.center[1]) < 0){ nx = -nx; nz = -nz; }
  // at a sharp tip the two sides disagree: point straight out from the centre
  if(sh.sharp && sh.sharp.some(s => Math.abs(((aDeg - s + 540) % 360) - 180) < 2)){
    const ox = c[0] - sh.center[0], oz = c[1] - sh.center[1], ol = Math.hypot(ox, oz) || 1;
    nx = ox / ol; nz = oz / ol;
  }
  return { x: c[0], z: c[1], nx, nz };
}

// spread n points evenly along a closed outline
export function spread(path, spacing){
  const n = path.length, seg = [];
  let total = 0;
  for(let i = 0; i < n; i++){
    const a = path[i], b = path[(i + 1) % n], d = Math.hypot(b.x - a.x, b.z - a.z);
    seg.push(d); total += d;
  }
  const count = Math.max(6, Math.round(total / spacing));
  const step = total / count, out = [];
  let i = 0, acc = 0;
  for(let k = 0; k < count; k++){
    const target = k * step;
    while(i < n - 1 && acc + seg[i] < target){ acc += seg[i]; i++; }
    const a = path[i], b = path[(i + 1) % n], t = seg[i] ? (target - acc) / seg[i] : 0;
    const nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t, nl = Math.hypot(nx, nz) || 1;
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx: nx / nl, nz: nz / nl });
  }
  return { points: out, spacing: step, length: total };
}
