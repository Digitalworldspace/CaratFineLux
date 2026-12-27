// The metal parts of the ring and where the stones sit.
// The ring stands upright: the finger runs along z, the band is a circle in the x-y plane and the centre stone sits on top.
import {
  Group, Mesh, InstancedMesh, LatheGeometry, TubeGeometry, SphereGeometry, CatmullRomCurve3, Vector2, Vector3,
  Matrix4, Quaternion, BufferGeometry, Float32BufferAttribute
} from 'three';
import { makeShape, outline, girdleAt, spread } from './shapes.js';
import { cutStone, brilliant, diamondMaterial, absorptionFor } from './gems.js';

export const RING = { inner: 8.45 }; // US size 6.5, inner diameter about 16.9 mm

// band cross-section (radius r, height h along the finger) turned around the finger:
// outer face up, across the top edge, inner face down, across the bottom edge, with rounded corners
function bandGeometry(ri, thick, width, flatTop){
  const hw = width / 2, fr = Math.min(0.35, thick * 0.24, hw * 0.45);
  const outer = h => ri + thick - (flatTop ? 0.06 * Math.pow(h / hw, 4) : 0.22 * (h / hw) * (h / hw));
  const inner = h => ri - 0.07 * (1 - (h / hw) * (h / hw));
  const pts = [], N = 24, C = 8;
  const arc = (cx, cy, a0, a1) => { for(let i = 1; i <= C; i++){ const a = a0 + (a1 - a0) * i / C; pts.push(new Vector2(cx + fr * Math.cos(a), cy + fr * Math.sin(a))); } };
  for(let i = 0; i <= N; i++){ const h = -hw + fr + (2 * hw - 2 * fr) * i / N; pts.push(new Vector2(outer(h), h)); }
  arc(outer(hw - fr) - fr, hw - fr, 0, Math.PI / 2);
  arc(inner(hw - fr) + fr, hw - fr, Math.PI / 2, Math.PI);
  for(let i = 1; i <= N; i++){ const h = hw - fr - (2 * hw - 2 * fr) * i / N; pts.push(new Vector2(inner(h), h)); }
  arc(inner(-hw + fr) + fr, -hw + fr, Math.PI, Math.PI * 1.5);
  arc(outer(-hw + fr) - fr, -hw + fr, Math.PI * 1.5, Math.PI * 2);
  const g = new LatheGeometry(pts, 240);
  g.rotateX(Math.PI / 2);
  return g;
}

function tube(points, radius, closed, segs){
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(p[0], p[1], p[2])), !!closed, 'centripetal');
  return new TubeGeometry(curve, segs || Math.max(16, points.length * 6), radius, 10, !!closed);
}

// one stone with its prongs or bezel; y = 0 is the middle of the girdle
function stoneUnit(st, opts, mats, env){
  const sh = makeShape(st);
  const cut = cutStone(sh, st.D, st.table);
  const h = cut.h;
  const group = new Group();
  const mat = diamondMaterial(cut, env, { bounces: opts.bounces || 5, absorb: absorptionFor(st.color) });
  mats.gems.push(mat);
  const gem = new Mesh(cut.geometry, mat);
  group.add(gem);
  const minSide = Math.min(sh.L, sh.W);
  const pr = Math.min(0.72, Math.max(0.3, 0.068 * minSide)); // prong radius
  return { group, sh, h, cut, pr, minSide };
}

function addProngs(unit, prongs, baseY, mats, bandHalf){
  const { sh, h, pr, group } = unit;
  const geos = [];
  prongs.forEach(p => {
    const G = girdleAt(sh, p.a);
    const r = p.v ? pr * 1.12 : pr;            // a claw on a sharp tip is a little wider
    const bx = Math.max(-sh.W * 0.18, Math.min(sh.W * 0.18, G.x * 0.3));
    const bz = Math.max(-bandHalf, Math.min(bandHalf, G.z * 0.3));
    const inset = p.v ? r * 0.15 : r * 0.5;     // how far the tip reaches over the stone
    const pts = [
      [bx, baseY, bz],
      [G.x * 0.7 + G.nx * r * 1.1, h.girdleBot - h.pav * 0.55, G.z * 0.7 + G.nz * r * 1.1],
      [G.x + G.nx * r * 0.95, h.girdleBot - h.pav * 0.1, G.z + G.nz * r * 0.95],
      [G.x + G.nx * r * 0.55, h.girdleTop + r * 0.35, G.z + G.nz * r * 0.55]
    ];
    geos.push(tube(pts, r, false, 36));
    const tip = new SphereGeometry(r * (p.v ? 1.18 : 1.06), 16, 12);
    tip.translate(G.x - G.nx * inset, h.girdleTop + h.crown * 0.18 + r * 0.2, G.z - G.nz * inset);
    tip.scale(1, 1, 1);
    geos.push(tip);
    // join the top of the prong to its tip
    geos.push(tube([pts[3], [G.x - G.nx * inset, h.girdleTop + h.crown * 0.18 + r * 0.2, G.z - G.nz * inset]], r * 0.98, false, 4));
    const base = new SphereGeometry(r * 1.1, 12, 10);
    base.translate(pts[0][0], pts[0][1], pts[0][2]);
    geos.push(base);
  });
  // a rail joining the prongs under the stone
  const rail = outline(sh, 72).map(o => [o.x * 0.7 + o.nx * pr * 1.1, h.girdleBot - h.pav * 0.55, o.z * 0.7 + o.nz * pr * 1.1]);
  geos.push(tube(rail, pr * 0.62, true, 160));
  geos.forEach(g => group.add(new Mesh(g, mats.metal)));
}

function addBezel(unit, mats, baseY){
  const { sh, h, group } = unit;
  const ring = outline(sh, 160);
  const lowY = h.girdleBot - h.pav * 0.45;
  // the pavilion gets smaller toward the culet: the cup follows it down to the band
  const at = y => Math.max(0.12, 1 - (h.girdleBot - y) / h.pav);
  const foot = Math.max(baseY, h.culet + 0.1);
  const loops = [
    ring.map(o => [o.x - o.nx * 0.16, h.girdleTop + h.crown * 0.12, o.z - o.nz * 0.16]),
    ring.map(o => [o.x + o.nx * 0.1, h.girdleTop + h.crown * 0.2 + 0.05, o.z + o.nz * 0.1]),
    ring.map(o => [o.x + o.nx * 0.44, h.girdleTop + h.crown * 0.1, o.z + o.nz * 0.44]),
    ring.map(o => [o.x + o.nx * 0.56, h.girdleTop - 0.2, o.z + o.nz * 0.56]),
    ring.map(o => [o.x * 0.96 + o.nx * 0.52, lowY, o.z * 0.96 + o.nz * 0.52]),
    ring.map(o => [o.x * at(foot) + o.nx * 0.5, foot, o.z * at(foot) + o.nz * 0.5]),
    ring.map(o => [o.x * at(foot) * 0.6, foot + 0.02, o.z * at(foot) * 0.6])
  ];
  group.add(new Mesh(loft(loops, true), mats.metal));
}

// joins closed loops of points into a smooth closed surface
function loft(loops, closeEnds){
  const pos = [], idx = [], n = loops[0].length, L = loops.length;
  loops.forEach(lp => lp.forEach(p => pos.push(p[0], p[1], p[2])));
  const last = closeEnds ? L : L - 1;
  for(let r = 0; r < last; r++){
    const a = r, b = (r + 1) % L;
    for(let i = 0; i < n; i++){
      const i2 = (i + 1) % n;
      idx.push(a * n + i, b * n + i, b * n + i2, a * n + i, b * n + i2, a * n + i2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// a 1 mm round brilliant with fewer facets, shared by all small stones
let _melee = null;
function meleeCut(){
  if(!_melee){ const sh = makeShape({ key: 'round', L: 1, W: 1 }); sh.perSector = 2; _melee = brilliant(sh, 0.61, 0.57); }
  return _melee;
}

// small round stones (melee) along a path, each in beads of metal
function melee(points, size, y, mats, env, tilt){
  const cut = meleeCut();
  const mat = diamondMaterial(cut, env, { bounces: 3 });
  mats.gems.push(mat);
  const mesh = new InstancedMesh(cut.geometry, mat, points.length);
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(size, size, size), up = new Vector3(0, 1, 0);
  points.forEach((p, i) => {
    const n = tilt ? new Vector3(p.nx * Math.sin(tilt), Math.cos(tilt), p.nz * Math.sin(tilt)).normalize() : up;
    q.setFromUnitVectors(up, n);
    m.compose(new Vector3(p.x, p.y != null ? p.y : y, p.z), q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function beads(list, r, mats){
  const geo = new SphereGeometry(r, 10, 8);
  const mesh = new InstancedMesh(geo, mats.metal, list.length);
  const m = new Matrix4();
  list.forEach((p, i) => { m.makeTranslation(p[0], p[1], p[2]); mesh.setMatrixAt(i, m); });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

// halo: a row of small stones around the girdle
function addHalo(unit, mats, env){
  const { sh, h, group, minSide } = unit;
  const d = Math.min(1.45, Math.max(0.9, 0.17 * minSide));
  const off = 0.12 + d * 0.5;
  const path = outline(sh, 240, off);
  const sp = spread(path, d * 1.1);
  const y = h.girdleTop - d * 0.28;
  group.add(melee(sp.points, d * 0.98, y, mats, env, 0));
  // frame under the small stones and a fine rim either side
  group.add(new Mesh(tube(path.map(o => [o.x, y - d * 0.42, o.z]), d * 0.44, true, 300), mats.metal));
  group.add(new Mesh(tube(outline(sh, 240, off + d * 0.52).map(o => [o.x, y - d * 0.06, o.z]), d * 0.15, true, 300), mats.metal));
  const b = [];
  const pts = sp.points;
  for(let i = 0; i < pts.length; i++){
    const a = pts[i], c = pts[(i + 1) % pts.length];
    const mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2, nx = (a.nx + c.nx) / 2, nz = (a.nz + c.nz) / 2;
    b.push([mx + nx * d * 0.42, y + d * 0.1, mz + nz * d * 0.42]);
    b.push([mx - nx * d * 0.42, y + d * 0.1, mz - nz * d * 0.42]);
  }
  group.add(beads(b, d * 0.16, mats));
}

// hidden halo: small stones tucked under the girdle, seen from the side
function addHiddenHalo(unit, mats, env){
  const { sh, h, group, minSide } = unit;
  const d = Math.min(1.2, Math.max(0.8, 0.14 * minSide));
  const y = h.girdleBot - h.pav * 0.2;
  const sAt = 0.8; // 20% down the pavilion the stone is about 0.8 of its girdle size
  const path = outline(sh, 220).map(o => ({ x: o.x * (sAt - 0.02) + o.nx * d * 0.5, z: o.z * (sAt - 0.02) + o.nz * d * 0.5, nx: o.nx, nz: o.nz }));
  const sp = spread(path, d * 1.08);
  group.add(melee(sp.points.map(p => ({ ...p, y: y - d * 0.05 })), d, y, mats, env, 1.0));
  group.add(new Mesh(tube(path.map(o => [o.x - o.nx * d * 0.1, y - d * 0.55, o.z - o.nz * d * 0.1]), d * 0.4, true, 260), mats.metal));
}

// pave band: small stones along the top of the band
function addPave(group, ro, headHalf, mats, env, width){
  const d = Math.min(1.5, Math.max(1.05, width * 0.56));
  const rr = ro + 0.02;
  const start = Math.asin(Math.min(0.95, (headHalf + d * 0.9) / rr));
  const end = 78 * Math.PI / 180;
  const stepA = d * 1.1 / rr;
  const pts = [];
  for(const sgn of [-1, 1]){
    for(let a = start; a <= end; a += stepA){
      const phi = Math.PI / 2 + sgn * a;
      pts.push({ x: Math.cos(phi) * rr, y: Math.sin(phi) * rr, z: 0, phi });
    }
  }
  const cut = meleeCut();
  const mat = diamondMaterial(cut, env, { bounces: 3 });
  mats.gems.push(mat);
  const mesh = new InstancedMesh(cut.geometry, mat, pts.length);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), s = new Vector3(d, d, d);
  pts.forEach((p, i) => {
    const n = new Vector3(Math.cos(p.phi), Math.sin(p.phi), 0);
    q.setFromUnitVectors(up, n);
    const c = n.clone().multiplyScalar(rr - d * 0.03);
    m.compose(c, q, s); mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  group.add(mesh);
  const b = [];
  for(let i = 0; i < pts.length; i++){
    const phi = pts[i].phi + stepA / 2 * (pts[i].phi > Math.PI / 2 ? 1 : -1);
    for(const z of [-1, 1]) b.push([Math.cos(phi) * (rr + d * 0.04), Math.sin(phi) * (rr + d * 0.04), z * d * 0.46]);
  }
  group.add(beads(b, d * 0.16, mats));
}

// the whole ring for one stone and one setting
export function buildRing(stone, setting, mats, env){
  const root = new Group();
  const ri = RING.inner;
  const isPave = setting === 'pave';
  const width = isPave ? 2.5 : setting === 'three' ? 2.3 : 2.0;
  const thick = isPave ? 1.8 : 1.65;
  const ro = ri + thick;
  root.add(new Mesh(bandGeometry(ri, thick, width, isPave), mats.metal));
  const bandHalf = width / 2 - 0.25;

  const unit = stoneUnit(stone, { bounces: 5 }, mats, env);
  const { h } = unit;
  const lift = setting === 'bezel' ? 0.3 : setting === 'halo' ? 0.45 : setting === 'hidden' ? 0.7 : 0.4;
  const y0 = ro + lift + h.pav + h.g / 2; // height of the girdle above the ring centre
  unit.group.position.set(0, y0, 0);
  root.add(unit.group);
  const baseY = (ro - 0.25) - y0;
  if(setting === 'bezel') addBezel(unit, mats, baseY);
  else addProngs(unit, unit.sh.prongs, baseY, mats, bandHalf);
  if(setting === 'halo') addHalo(unit, mats, env);
  if(setting === 'hidden') addHiddenHalo(unit, mats, env);
  if(isPave) addPave(root, ro, unit.sh.W / 2 + (0.1), mats, env, width);

  if(setting === 'three'){
    const same = ['round', 'oval', 'cushion', 'princess', 'radiant', 'emerald', 'asscher', 'portuguese'].indexOf(unit.sh.key) >= 0;
    const k = 0.64;
    const side = same ? { ...stone, L: stone.L * k, W: stone.W * k, D: stone.D * k }
      : { key: 'round', L: unit.minSide * 0.7, W: unit.minSide * 0.7, D: unit.minSide * 0.7 * 0.615, table: 0.57, color: stone.color };
    for(const sgn of [-1, 1]){
      const su = stoneUnit(side, { bounces: 4 }, mats, env);
      const x = sgn * (unit.sh.W / 2 + su.sh.W / 2 + 0.35);
      const R = ro + 0.3 + su.h.pav + su.h.g / 2;
      const ang = Math.asin(Math.max(-0.9, Math.min(0.9, x / R)));
      su.group.position.set(Math.sin(ang) * R, Math.cos(ang) * R, 0);
      su.group.rotation.z = -ang * 0.85;
      addProngs(su, su.sh.kind === 'step' || su.sh.key === 'princess' ? su.sh.prongs : [45, 135, 225, 315].map(a => ({ a })), (ro - 0.25) - R, mats, bandHalf);
      root.add(su.group);
    }
  }
  return { root, ro, top: y0 + h.top, unit };
}
