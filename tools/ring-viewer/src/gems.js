// Faceted stones and the diamond material.
// A stone is a closed, convex, faceted solid. The material traces light inside it: the light enters through the facet
// that is drawn, bounces off the inner facets (total internal reflection) and leaves through another facet, picking up
// the studio around it. The facets are passed to the shader as planes, so it needs no other geometry.
import { BufferGeometry, Float32BufferAttribute, ShaderMaterial, Vector3 } from 'three';
import { boundary } from './shapes.js';

const DEG = Math.PI / 180;

// proportions of the stone from its total depth D (mm) and width W
function heights(D, W){
  const g = Math.min(0.045 * D, 0.03 * W + 0.02);
  const crown = Math.min(0.245 * D, 0.165 * W);
  const pav = Math.max(0.25 * D, D - g - crown);
  return { g, crown, pav, top: g / 2 + crown, girdleTop: g / 2, girdleBot: -g / 2, culet: -g / 2 - pav };
}

// builds triangles, turned to face outward from an inside point, plus the matching planes
function solid(inner){
  const pos = [], planes = [];
  const add = (a, b, c) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const len = Math.hypot(n[0], n[1], n[2]);
    if(len < 1e-9) return; // a collapsed triangle adds nothing
    n = [n[0] / len, n[1] / len, n[2] / len];
    const m = [(a[0] + b[0] + c[0]) / 3 - inner[0], (a[1] + b[1] + c[1]) / 3 - inner[1], (a[2] + b[2] + c[2]) / 3 - inner[2]];
    if(n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0){ const t = b; b = c; c = t; n = [-n[0], -n[1], -n[2]]; }
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    const d = n[0] * a[0] + n[1] * a[1] + n[2] * a[2];
    for(const p of planes){ if(p[0] * n[0] + p[1] * n[1] + p[2] * n[2] > 0.99995 && Math.abs(p[3] - d) < 2e-4) return; }
    planes.push([n[0], n[1], n[2], d]);
  };
  const done = () => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals(); // not indexed: every triangle keeps its own flat normal
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    const flat = new Float32Array(planes.length * 4);
    planes.forEach((p, i) => flat.set(p, i * 4));
    return { geometry: geo, planes: flat, planeCount: planes.length };
  };
  return { add, done };
}

// brilliant cut (round, oval, pear, marquise, heart, cushion, princess, radiant, trillion, Portuguese)
export function brilliant(sh, D, table){
  const h = heights(D, Math.min(sh.L, sh.W));
  const fold = sh.fold, per = sh.perSector, n = fold * per;
  const c = sh.center;
  const P = (aDeg, s, y) => { const b = boundary(sh, aDeg); return [c[0] + (b[0] - c[0]) * s, y, c[1] + (b[1] - c[1]) * s]; };
  const t = table, starS = t + (1 - t) * 0.52, lowS = 0.22;
  const T = [], S = [], G = [], B = [], LB = [];
  for(let j = 0; j < fold; j++){
    T.push(P(j * 360 / fold, t, h.top));
    S.push(P((j + 0.5) * 360 / fold, starS, h.girdleTop + h.crown * 0.5));
    LB.push(P((j + 0.5) * 360 / fold, lowS, h.girdleBot - h.pav * 0.765));
  }
  for(let k = 0; k < n; k++){ G.push(P(k * 360 / n, 1, h.girdleTop)); B.push(P(k * 360 / n, 1, h.girdleBot)); }
  const C = [c[0], h.culet, c[1]];
  const tc = [T.reduce((s, p) => s + p[0], 0) / fold, h.top, T.reduce((s, p) => s + p[2], 0) / fold];
  const s = solid([c[0], (h.top + h.culet) * 0.35, c[1]]);
  for(let j = 0; j < fold; j++){
    const jn = (j + 1) % fold, jp = (j - 1 + fold) % fold;
    s.add(tc, T[j], T[jn]);                         // table
    s.add(T[j], T[jn], S[j]);                       // star facet
    s.add(T[j], S[jp], G[j * per]);                 // main crown facet, two halves
    s.add(T[j], G[j * per], S[j]);
    for(let i = 0; i < per; i++) s.add(S[j], G[(j * per + i) % n], G[(j * per + i + 1) % n]);   // upper girdle facets
    for(let i = 0; i < per; i++) s.add(LB[j], B[(j * per + i) % n], B[(j * per + i + 1) % n]); // lower girdle facets
    s.add(B[j * per], LB[j], C);                    // pavilion main facet, two halves
    s.add(B[j * per], C, LB[jp]);
  }
  for(let k = 0; k < n; k++){ const kn = (k + 1) % n; s.add(G[k], G[kn], B[kn]); s.add(G[k], B[kn], B[k]); } // girdle
  return Object.assign(s.done(), { h });
}

// step cut (emerald, asscher, baguette, tapered baguette, hexagon, capsule): rows of facets parallel to the outline
export function step(sh, D, table){
  const h = heights(D, Math.min(sh.L, sh.W));
  const poly = sh.poly, M = poly.length, t = table;
  const ring = (sx, sz, y) => poly.map(p => [p[0] * sx, y, p[1] * sz]);
  const crownS = [1, 1 - (1 - t) * 0.4, 1 - (1 - t) * 0.74, t];
  const crownY = [h.girdleTop, h.girdleTop + h.crown * 0.44, h.girdleTop + h.crown * 0.78, h.top];
  const pavS = [1, 0.78, 0.56, 0.34];
  const pavY = [h.girdleBot, h.girdleBot - h.pav * 0.3, h.girdleBot - h.pav * 0.58, h.girdleBot - h.pav * 0.82];
  const rings = [];
  crownS.slice().reverse().forEach((sc, i) => rings.push(ring(sc, sc, crownY[3 - i])));   // table down to the girdle
  pavS.forEach((sc, i) => rings.push(ring(sc, sc, pavY[i])));                            // girdle down the pavilion
  const elong = Math.max(sh.L, sh.W) / Math.min(sh.L, sh.W);
  const keel = elong > 1.12 ? Math.min(0.6, (1 - 1 / elong) * 0.9) : 0.02;
  const longZ = sh.L >= sh.W;
  rings.push(ring(longZ ? 0.02 : keel, longZ ? keel : 0.02, h.culet));
  const s = solid([0, (h.top + h.culet) * 0.35, 0]);
  const top = rings[0];
  const tc = [0, h.top, 0];
  for(let e = 0; e < M; e++) s.add(tc, top[e], top[(e + 1) % M]);
  for(let r = 0; r < rings.length - 1; r++){
    const a = rings[r], b = rings[r + 1];
    for(let e = 0; e < M; e++){
      const en = (e + 1) % M;
      s.add(a[e], a[en], b[en]); s.add(a[e], b[en], b[e]);
    }
  }
  return Object.assign(s.done(), { h });
}

export function cutStone(sh, D, table){ return sh.kind === 'step' ? step(sh, D, table) : brilliant(sh, D, table); }

// ---------- the diamond material ----------
const VERT = /* glsl */`
varying vec3 vPos;
varying vec3 vNrm;
varying vec3 vCam;
varying mat3 vRot;
void main(){
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = m * instanceMatrix;
  #endif
  vPos = position;
  vNrm = normal;
  vCam = (inverse(m) * vec4(cameraPosition, 1.0)).xyz;
  vRot = mat3(m);
  gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.0);
}`;

const FRAG = /* glsl */`
uniform vec4 planes[PLANE_COUNT];
uniform samplerCube envMap;
uniform float envIntensity;
uniform vec3 ior;
uniform vec3 absorb;
uniform vec3 metalTint;
uniform float metalMix;
varying vec3 vPos;
varying vec3 vNrm;
varying vec3 vCam;
varying mat3 vRot;

vec3 env(vec3 d){
  vec3 w = normalize(vRot * d);
  vec3 c = textureCube(envMap, w).rgb;
  // light coming up from below has bounced off the setting: tint it with the metal
  float down = smoothstep(-0.1, -0.7, w.y) * metalMix;
  c = mix(c, c * metalTint * 1.6 + metalTint * 0.06, down);
  return c * envIntensity;
}
float fresnel(float c){ return 0.172 + 0.828 * pow(1.0 - c, 5.0); }

void main(){
  vec3 V = normalize(vPos - vCam);
  vec3 N = normalize(vNrm);
  if(dot(N, V) > 0.0) N = -N;
  float F = fresnel(clamp(-dot(V, N), 0.0, 1.0));
  vec3 col = env(reflect(V, N)) * F;
  vec3 r = refract(V, N, 1.0 / ior.g);
  vec3 p = vPos;
  vec3 thr = vec3(1.0 - F);
  for(int b = 0; b < BOUNCES; b++){
    float tMin = 1e6;
    vec3 nHit = vec3(0.0, 1.0, 0.0);
    for(int i = 0; i < PLANE_COUNT; i++){
      vec4 pl = planes[i];
      float dn = dot(r, pl.xyz);
      if(dn > 1e-6){
        float t = (pl.w - dot(pl.xyz, p)) / dn;
        if(t > 1e-5 && t < tMin){ tMin = t; nHit = pl.xyz; }
      }
    }
    if(tMin > 1e5) break;
    p += r * tMin;
    thr *= exp(-absorb * tMin);
    vec3 og = refract(r, -nHit, ior.g);
    if(dot(og, og) > 0.0){
      vec3 orr = refract(r, -nHit, ior.r);
      vec3 ob = refract(r, -nHit, ior.b);
      float Fo = fresnel(clamp(dot(og, nHit), 0.0, 1.0));
      vec3 e;
      e.g = env(og).g;
      e.r = dot(orr, orr) > 0.0 ? env(orr).r : e.g;
      e.b = dot(ob, ob) > 0.0 ? env(ob).b : e.g;
      col += thr * (1.0 - Fo) * e;
      thr *= Fo;
    }
    r = reflect(r, nHit);
  }
  col += thr * env(r) * 0.6;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// absorption per mm (red, green, blue) for each fancy hue; the word forms cover overtones such as "Yellowish" or "Orangy"
const HUES = [
  [/PINK(ISH)?|ROS[EY]/g, [0.0, 0.16, 0.07]], [/BLU(E|ISH)/g, [0.16, 0.06, 0.0]], [/GREEN(ISH)?/g, [0.14, 0.0, 0.12]],
  [/YELLOW(ISH)?|CANARY/g, [0.0, 0.035, 0.2]], [/ORANG(E|Y)/g, [0.0, 0.11, 0.24]], [/\bRED(DISH)?\b/g, [0.0, 0.24, 0.2]],
  [/PURPL(E|ISH)|VIOLET/g, [0.1, 0.18, 0.0]], [/BROWN(ISH)?|CHAMPAGNE|COGNAC|CHOCOLATE/g, [0.03, 0.08, 0.16]],
  [/BLACK/g, [0.9, 0.9, 0.9]], [/GR[AE]Y(ISH)?/g, [0.06, 0.06, 0.05]]
];
// how strong the colour is, from the intensity word on the certificate (Faint to Vivid, Deep, Dark)
function intensityOf(c){
  if(/DARK|DEEP/.test(c)) return 1.45;
  if(/VIVID/.test(c)) return 1.25;
  if(/INTENSE/.test(c)) return 1.0;
  if(/VERY\s*LIGHT/.test(c)) return 0.32;
  if(/FANCY\s*LIGHT/.test(c)) return 0.6;
  if(/LIGHT/.test(c)) return 0.48;
  if(/FAINT/.test(c)) return 0.22;
  if(/FANCY/.test(c)) return 0.8;
  return 0.9;
}
// absorption per mm for the colour grade (D-F clear, then slowly warmer) or a fancy colour such as "Vivid Green"
export function absorptionFor(color){
  const c = String(color || '').toUpperCase().trim();
  const v = new Vector3(0, 0, 0);
  // every hue named, in order: the last one is the main colour, the ones before it are overtones
  const found = [];
  HUES.forEach(([re, a]) => { re.lastIndex = 0; let m; while((m = re.exec(c))) found.push({ at: m.index, a, ish: /ISH$|ORANGY$|ROSY$/.test(m[0]) }); });
  if(found.length){
    found.sort((p, q) => p.at - q.at);
    const k = intensityOf(c), main = found[found.length - 1];
    v.set(main.a[0], main.a[1], main.a[2]);
    found.slice(0, -1).forEach(o => { const w = o.ish ? 0.35 : 0.6; v.x += o.a[0] * w; v.y += o.a[1] * w; v.z += o.a[2] * w; });
    return v.multiplyScalar(k);
  }
  const grade = 'DEFGHIJKLMNOPQRSTUVWXYZ'.indexOf(c.charAt(0));
  if(grade > 2 && c.length <= 3){ const k = (grade - 2) * 0.004; return v.set(0.0, k * 0.35, k * 1.6); }
  return v;
}

export function diamondMaterial(cut, envMap, opts = {}){
  return new ShaderMaterial({
    defines: { PLANE_COUNT: cut.planeCount, BOUNCES: opts.bounces || 5 },
    uniforms: {
      planes: { value: cut.planes },
      envMap: { value: envMap },
      envIntensity: { value: opts.intensity || 1.12 },
      ior: { value: new Vector3(2.395, 2.418, 2.452) },
      absorb: { value: opts.absorb || new Vector3() },
      metalTint: { value: new Vector3(1, 1, 1) },
      metalMix: { value: 0.0 }
    },
    vertexShader: VERT,
    fragmentShader: FRAG
  });
}

export { heights, DEG };
