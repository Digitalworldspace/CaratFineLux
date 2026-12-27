// CaratFineLux ring viewer: shows one stone from the stock list set in a ring, in 3D.
// mountRing(element, stockFields, { setting, metal }) draws it into the element and returns controls.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, SphereGeometry, PlaneGeometry, Vector3, Color, MeshBasicMaterial,
  MeshPhysicalMaterial, ShaderMaterial, BackSide, DoubleSide, PMREMGenerator, WebGLCubeRenderTarget, CubeCamera,
  HalfFloatType, LinearMipmapLinearFilter, CanvasTexture, Box3, NeutralToneMapping, SRGBColorSpace, MathUtils
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { prepareStone } from './shapes.js';
import { buildRing } from './setting.js';

export const SETTINGS = [
  ['solitaire', 'Solitaire'], ['halo', 'Halo'], ['hidden', 'Hidden halo'], ['pave', 'Pavé band'], ['three', 'Three stone'], ['bezel', 'Bezel']
];
export const METALS = [
  ['yellow', 'Yellow gold', '#f0c67e'], ['white', 'White gold', '#e9e9e7'], ['rose', 'Rose gold', '#f1b49b'], ['platinum', 'Platinum', '#d4d4d1']
];
const METAL_LOOK = {
  yellow: { color: '#f7d391', rough: 0.14, tint: [1.0, 0.78, 0.42] },
  white: { color: '#efefed', rough: 0.12, tint: [0.95, 0.95, 0.95] },
  rose: { color: '#f6c2ad', rough: 0.14, tint: [1.0, 0.7, 0.58] },
  platinum: { color: '#d9d9d5', rough: 0.18, tint: [0.88, 0.88, 0.87] }
};

export { prepareStone };

// a photo studio, seen from the stone: soft boxes and a few small bright lights on a dark room
function studioScene(bright){
  const scene = new Scene();
  const room = new Mesh(new SphereGeometry(100, 48, 24), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vDir; void main(){ float y = vDir.y; vec3 top = vec3(' + (bright ? '1.05' : '0.8') + '); vec3 mid = vec3(' + (bright ? '0.55' : '0.26') + '); vec3 low = vec3(' + (bright ? '0.22' : '0.05') + ');' +
      ' vec3 c = y > 0.0 ? mix(mid, top, smoothstep(0.05, 0.95, y)) : mix(mid, low, smoothstep(0.0, 0.5, -y)); gl_FragColor = vec4(c, 1.0); }'
  }));
  scene.add(room);
  const panel = (w, h, x, y, z, k) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(k, k, k), side: DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); scene.add(m);
  };
  panel(80, 80, 0, 85, 0, 2.4);     // overhead soft box
  panel(16, 95, -72, 12, 38, 4.2);  // tall strip, front left
  panel(16, 95, 74, 8, 18, 3.6);    // tall strip, right
  panel(90, 26, 0, 22, -86, 1.7);   // back
  panel(44, 18, 26, 34, 82, 2.2);   // front, high
  panel(30, 12, -40, -20, 70, 0.9); // low fill
  // small bright lights give the stone its sparkle
  const spots = [[0.52, 0.62, 0.58], [-0.6, 0.45, 0.66], [0.15, 0.9, -0.4], [-0.25, 0.75, -0.6], [0.8, 0.3, -0.5],
    [-0.85, 0.25, -0.4], [0.35, 0.4, 0.86], [-0.3, 0.2, 0.93], [0.95, 0.15, 0.25], [-0.95, 0.1, 0.2], [0.05, 0.55, 0.83], [0.6, 0.78, 0.1]];
  spots.forEach(s => { const v = new Vector3(s[0], s[1], s[2]).normalize().multiplyScalar(90); panel(3.2, 3.2, v.x, v.y, v.z, 22); });
  return scene;
}

function shadowTexture(){
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.34)'); grd.addColorStop(0.45, 'rgba(0,0,0,0.12)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

export function mountRing(el, fields, opts = {}){
  const stone = prepareStone(fields);
  let renderer;
  try{
    renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  }catch(e){
    throw new Error('3D is not available in this browser');
  }
  const caps = renderer.capabilities;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'dp-ring-canvas';
  canvas.setAttribute('role', 'img');
  el.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 1, 600);
  const studio = studioScene(false), studioLight = studioScene(true);
  const pmrem = new PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(studioLight, 0.02);
  scene.environment = envRT.texture;
  const cubeRT = new WebGLCubeRenderTarget(512, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  const cubeCam = new CubeCamera(0.5, 400, cubeRT);
  cubeCam.update(renderer, studio);

  const metal = new MeshPhysicalMaterial({ metalness: 1, roughness: 0.17, color: new Color('#f2c57c'), envMapIntensity: 1.0 });
  const shadow = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2;

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.rotateSpeed = 0.8;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = Math.PI - 0.35;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  controls.autoRotate = !reduce && opts.autoRotate !== false;
  controls.autoRotateSpeed = 1.6;
  let resumeTimer = 0, needs = true, raf = 0, running = false, disposed = false;
  controls.addEventListener('change', () => { needs = true; });
  controls.addEventListener('start', () => { controls.autoRotate = false; clearTimeout(resumeTimer); });
  controls.addEventListener('end', () => { clearTimeout(resumeTimer); if(!reduce && opts.autoRotate !== false) resumeTimer = setTimeout(() => { controls.autoRotate = true; }, 6000); });

  let state = { setting: opts.setting || 'solitaire', metal: opts.metal || 'yellow' };
  let ring = null, mats = null, framed = false;

  function disposeRing(){
    if(!ring) return;
    scene.remove(ring.root);
    ring.root.traverse(o => { if(o.geometry) o.geometry.dispose(); });
    mats.gems.forEach(m => m.dispose());
    ring = null;
  }
  function applyMetal(){
    const look = METAL_LOOK[state.metal] || METAL_LOOK.yellow;
    metal.color.set(look.color); metal.roughness = look.rough;
    if(mats) mats.gems.forEach(m => { m.uniforms.metalTint.value.set(look.tint[0], look.tint[1], look.tint[2]); m.uniforms.metalMix.value = 0.55; });
    needs = true;
  }
  // the distance at which the whole ring fits the view, looking along dir at target
  function fitDistance(box, target, dir, margin){
    const tanV = Math.tan(MathUtils.degToRad(camera.fov / 2)) * margin, tanH = tanV * camera.aspect;
    const up = new Vector3(0, 1, 0), right = new Vector3().crossVectors(up, dir).normalize(), u = new Vector3().crossVectors(dir, right);
    let need = 0;
    for(let i = 0; i < 8; i++){
      const c = new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(target);
      const z = c.dot(dir), x = Math.abs(c.dot(right)), y = Math.abs(c.dot(u));
      need = Math.max(need, z + x / tanH, z + y / tanV);
    }
    return need;
  }
  function frame(){
    const box = new Box3().setFromObject(ring.root);
    const target = box.getCenter(new Vector3());
    const az = MathUtils.degToRad(30), el = MathUtils.degToRad(32);
    const dir = framed ? camera.position.clone().sub(controls.target).normalize()
      : new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    framed = true;
    const fit = fitDistance(box, target, dir, 0.9);
    camera.position.copy(target).addScaledVector(dir, fit);
    controls.target.copy(target);
    controls.minDistance = fit * 0.4;
    controls.maxDistance = fit * 2.2;
    shadow.position.set(0, -(ring.ro + 0.02), 0);
    const s = ring.ro * 2.3;
    shadow.scale.set(s, s * 0.85, 1);
    controls.update();
  }
  function build(){
    disposeRing();
    mats = { metal, gems: [] };
    ring = buildRing(stone, state.setting, mats, cubeRT.texture);
    scene.add(ring.root);
    if(!shadow.parent) scene.add(shadow);
    applyMetal();
    frame();
    needs = true;
  }

  function resize(){
    const w = el.clientWidth || 300, h = el.clientHeight || w;
    renderer.setSize(w, h, false);
    canvas.style.width = '100%'; canvas.style.height = '100%';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    needs = true;
  }
  const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
  if(ro) ro.observe(el); else window.addEventListener('resize', resize);

  // slow devices: draw fewer pixels
  let slow = 0, lastT = 0;
  function loop(t){
    raf = requestAnimationFrame(loop);
    controls.update();
    if(!needs) { lastT = t; return; }
    renderer.render(scene, camera);
    needs = false;
    if(lastT && t - lastT > 55){ slow++; } else if(slow > 0) slow -= 0.25;
    lastT = t;
    if(slow > 12){
      slow = 0;
      const pr = renderer.getPixelRatio();
      if(pr > 0.8){ renderer.setPixelRatio(Math.max(0.75, pr * 0.75)); resize(); }
    }
  }
  function start(){ if(running || disposed) return; running = true; lastT = 0; raf = requestAnimationFrame(loop); }
  function stop(){ running = false; cancelAnimationFrame(raf); }
  const vis = () => { if(document.hidden) stop(); else start(); };
  document.addEventListener('visibilitychange', vis);

  resize();
  build();
  start();
  describe();

  function describe(){
    const set = (SETTINGS.find(s => s[0] === state.setting) || SETTINGS[0])[1];
    const met = (METALS.find(m => m[0] === state.metal) || METALS[0])[1];
    const name = (fields.shape || 'diamond');
    canvas.setAttribute('aria-label', '3D view of this ' + name.toLowerCase() + ' stone in a ' + set.toLowerCase() + ' ring in ' + met.toLowerCase() + '. Drag to turn it.');
  }

  return {
    stone,
    set(next){
      const before = state;
      state = Object.assign({}, state, next || {});
      if(next && next.setting && next.setting !== before.setting) build();
      else applyMetal();
      describe();
    },
    get(){ return Object.assign({}, state); },
    snapshot(){ renderer.render(scene, camera); return canvas.toDataURL('image/png'); },
    dispose(){
      disposed = true; stop(); clearTimeout(resumeTimer);
      document.removeEventListener('visibilitychange', vis);
      if(ro) ro.disconnect(); else window.removeEventListener('resize', resize);
      controls.dispose();
      disposeRing();
      metal.dispose();
      envRT.dispose(); cubeRT.dispose(); pmrem.dispose();
      shadow.geometry.dispose(); shadow.material.map.dispose(); shadow.material.dispose();
      [studio, studioLight].forEach(sc => sc.traverse(o => { if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); }));
      renderer.dispose();
      if(renderer.forceContextLoss) renderer.forceContextLoss();
      if(canvas.parentNode) canvas.parentNode.removeChild(canvas);
    }
  };
}
