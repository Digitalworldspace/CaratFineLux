// CaratFineLux home page: one loose stone in 3D. It turns by itself, follows a finger or the mouse, and sparkles.
// mountStone(element, stockFields, { onTap, autoRotate }) draws it into the element and returns { set, dispose, ready }.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, Group, SphereGeometry, PlaneGeometry, Vector3, Color, MeshBasicMaterial,
  ShaderMaterial, BackSide, DoubleSide, WebGLCubeRenderTarget, CubeCamera, HalfFloatType, LinearMipmapLinearFilter,
  NeutralToneMapping, SRGBColorSpace, MathUtils
} from 'three';
import { prepareStone, makeShape } from './shapes.js';
import { cutStone, diamondMaterial, absorptionFor } from './gems.js';

// a dark photo studio with small bright lights: on a dark page the stone shows deep colour and sharp sparkle
function studio(){
  const scene = new Scene();
  scene.add(new Mesh(new SphereGeometry(100, 48, 24), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vDir; void main(){ float y = vDir.y; vec3 top = vec3(0.3); vec3 mid = vec3(0.08); vec3 low = vec3(0.02);' +
      ' vec3 c = y > 0.0 ? mix(mid, top, smoothstep(0.05, 0.95, y)) : mix(mid, low, smoothstep(0.0, 0.5, -y)); gl_FragColor = vec4(c, 1.0); }'
  })));
  const panel = (w, h, x, y, z, k) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(k, k, k), side: DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); scene.add(m);
  };
  panel(80, 80, 0, 85, 0, 0.55); panel(16, 95, -72, 12, 38, 4.2); panel(16, 95, 74, 8, 18, 3.6);
  panel(90, 26, 0, 22, -86, 1.7); panel(44, 18, 26, 34, 82, 0.35); panel(30, 12, -40, -20, 70, 0.9);
  const spots = [[0.52, 0.62, 0.58], [-0.6, 0.45, 0.66], [0.15, 0.9, -0.4], [-0.25, 0.75, -0.6], [0.8, 0.3, -0.5],
    [-0.85, 0.25, -0.4], [0.35, 0.4, 0.86], [-0.3, 0.2, 0.93], [0.95, 0.15, 0.25], [-0.95, 0.1, 0.2], [0.05, 0.55, 0.83], [0.6, 0.78, 0.1]];
  spots.forEach(s => { const v = new Vector3(s[0], s[1], s[2]).normalize().multiplyScalar(90); panel(3.2, 3.2, v.x, v.y, v.z, 22 * 1.6); });
  return scene;
}

export function mountStone(el, fields, opts = {}){
  let renderer;
  try{ renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch(e){ throw new Error('3D is not available in this browser'); }
  const maxDpr = opts.maxDpr || 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'hs3d-canvas';
  canvas.setAttribute('role', 'img');
  el.appendChild(canvas);

  const room = studio();
  const cubeRT = new WebGLCubeRenderTarget(512, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  new CubeCamera(0.5, 400, cubeRT).update(renderer, room);
  room.traverse(o => { if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); });

  const scene = new Scene();
  const tilt = new Group(), spin = new Group();
  tilt.add(spin); scene.add(tilt);
  const camera = new PerspectiveCamera(24, 1, 0.1, 100);
  const el0 = MathUtils.degToRad(26);
  const dist = 1.4 / Math.sin(MathUtils.degToRad(12));
  camera.position.set(0, Math.sin(el0) * dist, Math.cos(el0) * dist);
  camera.lookAt(0, 0, 0);
  const baseTilt = MathUtils.degToRad(34); // the table leans toward the viewer, so the face of the stone shows

  let mesh = null, mat = null, grow = 1, growT = 0;
  function build(f){
    if(mesh){ spin.remove(mesh); mesh.geometry.dispose(); mat.dispose(); }
    const st = prepareStone(f);
    const cut = cutStone(makeShape(st), st.D, st.table);
    mat = diamondMaterial(cut, cubeRT.texture, { bounces: 6, absorb: absorptionFor(st.color) });
    mesh = new Mesh(cut.geometry, mat);
    cut.geometry.computeBoundingSphere();
    const bs = cut.geometry.boundingSphere;
    // every shape fills the view the same way: this is a showcase, not a size guide
    const k = 1 / bs.radius;
    mesh.scale.setScalar(k);
    mesh.position.set(-bs.center.x * k, -bs.center.y * k, -bs.center.z * k);
    spin.add(mesh);
    grow = 0.82; growT = 0;
    canvas.setAttribute('aria-label', '3D view of a ' + String(f.colorName || '').toLowerCase() + ' ' + String(f.shape || 'diamond').toLowerCase() +
      ' diamond. Drag to turn it.');
    needs = true;
  }

  // turning: by itself, and by dragging; a short tap counts as a tap
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const auto = !reduce && opts.autoRotate !== false;
  let yaw = 0.6, pitch = 0, vel = 0, dragging = false, needs = true, lastX = 0, lastY = 0, downX = 0, downY = 0, downT = 0, moved = 0, lastMoveT = 0;
  canvas.addEventListener('pointerdown', e => {
    dragging = true; moved = 0; downX = lastX = e.clientX; downY = lastY = e.clientY; downT = lastMoveT = performance.now(); vel = 0;
    try{ canvas.setPointerCapture(e.pointerId); }catch(err){}
  });
  canvas.addEventListener('pointermove', e => {
    if(!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY, now = performance.now();
    moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY));
    yaw += dx * 0.011;
    pitch = MathUtils.clamp(pitch + dy * 0.006, -0.5, 0.5);
    const dt = Math.max(1, now - lastMoveT);
    vel = MathUtils.lerp(vel, dx * 0.011 / dt * 1000, 0.5);
    lastX = e.clientX; lastY = e.clientY; lastMoveT = now; needs = true;
  });
  const up = e => {
    if(!dragging) return;
    dragging = false;
    if(performance.now() - lastMoveT > 90) vel = 0;
    if(e.type === 'pointerup' && moved < 8 && performance.now() - downT < 500 && opts.onTap) opts.onTap();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function resize(){
    const w = el.clientWidth || 300, h = el.clientHeight || w;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix(); needs = true;
  }
  const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
  if(ro) ro.observe(el); else window.addEventListener('resize', resize);

  // draw only while the stone is on screen and the page is open
  let onScreen = true, raf = 0, running = false, disposed = false, lastT = 0, slow = 0, firstFrame;
  const ready = new Promise(r => { firstFrame = r; });
  const io = window.IntersectionObserver ? new IntersectionObserver(es => { onScreen = es[0].isIntersecting; onScreen ? start() : stop(); }) : null;
  if(io) io.observe(el);
  function loop(t){
    raf = requestAnimationFrame(loop);
    const dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0;
    if(lastT && t - lastT > 55) slow++; else if(slow > 0) slow -= 0.25;
    lastT = t;
    if(!dragging){
      if(auto) yaw += 0.42 * dt;
      if(Math.abs(vel) > 0.02){ yaw += vel * dt; vel *= Math.pow(0.12, dt); needs = true; }
      if(!auto) pitch *= Math.pow(0.3, dt);
    }
    if(grow < 1){ growT = Math.min(1, growT + dt / 0.45); grow = 0.82 + 0.18 * (1 - Math.pow(1 - growT, 3)); needs = true; }
    if(!auto && !needs) return;
    spin.rotation.y = yaw;
    tilt.rotation.x = baseTilt + pitch;
    tilt.scale.setScalar(grow);
    renderer.render(scene, camera);
    if(firstFrame){ firstFrame(); firstFrame = null; }
    needs = false;
    if(slow > 12){
      slow = 0;
      const pr = renderer.getPixelRatio();
      if(pr > 0.8){ renderer.setPixelRatio(Math.max(0.75, pr * 0.75)); resize(); }
    }
  }
  function start(){ if(running || disposed || !onScreen || document.hidden) return; running = true; lastT = 0; raf = requestAnimationFrame(loop); }
  function stop(){ running = false; cancelAnimationFrame(raf); }
  const vis = () => { if(document.hidden) stop(); else start(); };
  document.addEventListener('visibilitychange', vis);

  resize();
  build(fields);
  start();

  return {
    ready,
    set(f){ build(f); },
    dispose(){
      disposed = true; stop();
      document.removeEventListener('visibilitychange', vis);
      if(io) io.disconnect();
      if(ro) ro.disconnect(); else window.removeEventListener('resize', resize);
      if(mesh){ mesh.geometry.dispose(); mat.dispose(); }
      cubeRT.dispose(); renderer.dispose();
      if(renderer.forceContextLoss) renderer.forceContextLoss();
      if(canvas.parentNode) canvas.parentNode.removeChild(canvas);
    }
  };
}
