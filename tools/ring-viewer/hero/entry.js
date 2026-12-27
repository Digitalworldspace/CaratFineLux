// Renders loose stones for a still image (home page hero). Scene comes from scenes/<name>.json.
import { WebGLRenderer, Scene, PerspectiveCamera, Mesh, SphereGeometry, PlaneGeometry, Vector3, Color, MeshBasicMaterial,
  ShaderMaterial, BackSide, DoubleSide, WebGLCubeRenderTarget, CubeCamera, HalfFloatType, LinearMipmapLinearFilter,
  NeutralToneMapping, SRGBColorSpace, MathUtils } from 'three';
import { prepareStone, makeShape } from '../src/shapes.js';
import { cutStone, diamondMaterial, absorptionFor } from '../src/gems.js';

function studio(cfg){
  const scene = new Scene();
  const top = cfg.top ?? 0.8, mid = cfg.mid ?? 0.26, low = cfg.low ?? 0.05;
  scene.add(new Mesh(new SphereGeometry(100, 48, 24), new ShaderMaterial({ side: BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; void main(){ float y = vDir.y; vec3 top = vec3(${top}); vec3 mid = vec3(${mid}); vec3 low = vec3(${low});
      vec3 c = y > 0.0 ? mix(mid, top, smoothstep(0.05, 0.95, y)) : mix(mid, low, smoothstep(0.0, 0.5, -y)); gl_FragColor = vec4(c, 1.0); }` })));
  const panel = (w, h, x, y, z, k, tint) => {
    const c = tint ? new Color(tint).multiplyScalar(k) : new Color(k, k, k);
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: c, side: DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); scene.add(m);
  };
  const p = cfg.panels ?? 1;
  panel(80, 80, 0, 85, 0, (cfg.overhead ?? 2.4) * p); panel(16, 95, -72, 12, 38, (cfg.left ?? 4.2) * p); panel(16, 95, 74, 8, 18, (cfg.right ?? 3.6) * p);
  panel(90, 26, 0, 22, -86, (cfg.back ?? 1.7) * p); panel(44, 18, 26, 34, 82, (cfg.front ?? 2.2) * p); panel(30, 12, -40, -20, 70, (cfg.fill ?? 0.9) * p);
  if(cfg.warm) panel(60, 30, 0, -10, -90, cfg.warm, '#ffcf8a');
  const spots = [[0.52, 0.62, 0.58], [-0.6, 0.45, 0.66], [0.15, 0.9, -0.4], [-0.25, 0.75, -0.6], [0.8, 0.3, -0.5],
    [-0.85, 0.25, -0.4], [0.35, 0.4, 0.86], [-0.3, 0.2, 0.93], [0.95, 0.15, 0.25], [-0.95, 0.1, 0.2], [0.05, 0.55, 0.83], [0.6, 0.78, 0.1]];
  spots.forEach(s => { const v = new Vector3(s[0], s[1], s[2]).normalize().multiplyScalar(90); panel(3.2, 3.2, v.x, v.y, v.z, 22 * (cfg.spots ?? 1)); });
  return scene;
}

async function main(){
  const name = new URLSearchParams(location.search).get('scene') || 'hero';
  const cfg = await (await fetch('scenes/' + name + '.json?' + Date.now())).json();
  const W = cfg.width || 1200, H = cfg.height || 1200;
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = cfg.exposure || 1.05;
  renderer.setClearColor(0x000000, 0);
  document.body.appendChild(renderer.domElement);
  const cubeRT = new WebGLCubeRenderTarget(cfg.cube || 1024, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  new CubeCamera(0.5, 400, cubeRT).update(renderer, studio(cfg.studio || {}));
  const scene = new Scene();
  for(const s of cfg.stones){
    const st = prepareStone({ shape: s.shape, measurements: s.m, color: s.color, depth: s.depth, table: s.table });
    const sh = makeShape(st), cut = cutStone(sh, st.D, st.table);
    const mat = diamondMaterial(cut, cubeRT.texture, { bounces: cfg.bounces || 7, absorb: absorptionFor(st.color), intensity: s.intensity || cfg.intensity });
    const gem = new Mesh(cut.geometry, mat);
    const r = (s.rot || [0, 0, 0]).map(MathUtils.degToRad);
    gem.rotation.set(r[0], r[1], r[2], 'XYZ');
    gem.position.set(...(s.pos || [0, 0, 0]));
    scene.add(gem);
  }
  const cam = new PerspectiveCamera(cfg.camera.fov || 22, W / H, 1, 1000);
  cam.position.set(...cfg.camera.pos); cam.lookAt(new Vector3(...(cfg.camera.target || [0, 0, 0])));
  renderer.render(scene, cam);
  window.HERO_DONE = renderer.domElement.toDataURL('image/png');
}
main().catch(e => { window.HERO_ERR = String(e && e.stack || e); });
