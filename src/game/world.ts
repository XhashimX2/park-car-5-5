import * as THREE from 'three';
import type { MapDef, MapObj, Surface, ThemeId, TimeId, WeatherId } from './types';
import { buildCar } from './carModel';
import { getVehicle } from './vehicles';
import { SURF_COLOR, TILE, facadeTextures, glowTexture, surfaceTexture } from './textures';

export interface TimePreset {
  name: string; icon: string;
  top: string; mid: string; hor: string; sunCol: string; sunI: number; el: number; az: number;
  hemiSky: string; hemiGnd: string; hemiI: number; exposure: number; envI: number; lamps: boolean; stars: number;
}
export const TIMES: Record<TimeId, TimePreset> = {
  dawn: { name: 'Dawn', icon: '🌅', top: '#4a6aa6', mid: '#c98fa3', hor: '#ffbf93', sunCol: '#ffb585', sunI: 2.3, el: 9, az: 110, hemiSky: '#a9b8e2', hemiGnd: '#6c5c55', hemiI: 0.95, exposure: 0.95, envI: 0.7, lamps: false, stars: 0.15 },
  noon: { name: 'Noon', icon: '☀️', top: '#2c74d6', mid: '#69aeea', hor: '#cfe6f7', sunCol: '#fff1d8', sunI: 3.6, el: 58, az: 205, hemiSky: '#bcd9ff', hemiGnd: '#7a7260', hemiI: 1.0, exposure: 1.0, envI: 1.0, lamps: false, stars: 0 },
  sunset: { name: 'Sunset', icon: '🌇', top: '#2a4a8c', mid: '#e0846a', hor: '#ffc07a', sunCol: '#ff9b55', sunI: 2.8, el: 10, az: 262, hemiSky: '#9db0d8', hemiGnd: '#554240', hemiI: 0.8, exposure: 0.98, envI: 0.75, lamps: false, stars: 0.1 },
  dusk: { name: 'Dusk', icon: '🌆', top: '#0d1a3c', mid: '#3d3b74', hor: '#d56e6e', sunCol: '#ff7b5a', sunI: 0.7, el: 2, az: 270, hemiSky: '#5c70a8', hemiGnd: '#2e2832', hemiI: 0.7, exposure: 1.1, envI: 0.5, lamps: true, stars: 0.5 },
  night: { name: 'Night', icon: '🌙', top: '#02050d', mid: '#071427', hor: '#17263f', sunCol: '#9db8ff', sunI: 0.45, el: 42, az: 120, hemiSky: '#2c3e6c', hemiGnd: '#10141c', hemiI: 0.55, exposure: 1.25, envI: 0.35, lamps: true, stars: 1 },
};

export const THEME_INFO: Record<ThemeId, { name: string; outside: Surface }> = {
  suburb: { name: 'Suburb', outside: 'grass' },
  city: { name: 'Downtown', outside: 'sidewalk' },
  lot: { name: 'Mall Car Park', outside: 'grass' },
  garage: { name: 'Underground Garage', outside: 'concrete' },
  alley: { name: 'Old Town', outside: 'cobble' },
  seaside: { name: 'Seaside', outside: 'sand' },
  proving: { name: 'Proving Ground', outside: 'grass' },
};

export interface WorldOpts { style: 'real' | 'lite'; time: TimeId; weather: WeatherId; shadowRes: number; lhd: boolean; }

export interface World {
  group: THREE.Group;
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  ceiling: THREE.Object3D | null;
  slot: { fill: THREE.MeshBasicMaterial; border: THREE.MeshBasicMaterial; group: THREE.Group } | null;
  lampsOn: boolean;
  setSlotState(s: 'idle' | 'ok' | 'bad'): void;
  update(dt: number, camPos: THREE.Vector3, t: number): void;
  followSun(p: THREE.Vector3): void;
  dispose(): void;
}

function hash(n: number) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }

function skyMaterial(tp: TimePreset, weather: WeatherId) {
  const gray = weather === 'clear' ? 0 : weather === 'fog' ? 0.8 : weather === 'rain' ? 0.65 : 0.55;
  const dim = weather === 'rain' ? 0.6 : weather === 'snow' ? 0.8 : 1;
  const mixc = (hex: string) => { const c = new THREE.Color(hex); const g = new THREE.Color().setRGB(0.5, 0.52, 0.56).multiplyScalar(dim * (tp.sunI > 1 ? 1 : 0.2)); return c.lerp(g, gray); };
  const el = (tp.el * Math.PI) / 180, az = (tp.az * Math.PI) / 180;
  const sunDir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: mixc(tp.top) }, mid: { value: mixc(tp.mid) }, hor: { value: mixc(tp.hor) },
      sunDir: { value: sunDir }, sunCol: { value: new THREE.Color(tp.sunCol).multiplyScalar(tp.sunI > 1 ? 1 : 0.5) }, stars: { value: weather === 'clear' ? tp.stars : tp.stars * 0.15 },
      sunVis: { value: weather === 'clear' ? 1 : 0.1 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vDir; uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float stars; uniform float sunVis;
    void main(){ vec3 d = normalize(vDir); float h = d.y; float t = clamp(h,0.0,1.0);
      vec3 col = mix(hor, mid, smoothstep(0.0,0.22,t)); col = mix(col, top, smoothstep(0.18,0.85,t));
      if (h < 0.0) col = mix(hor, hor*0.45, clamp(-h*4.0,0.0,1.0));
      float sd = max(dot(d,sunDir),0.0);
      col += sunCol*(pow(sd,6.0)*0.28*sunVis + pow(sd,900.0)*3.0*sunVis);
      if (stars > 0.0) { vec3 p = floor(d*260.0); float r = fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); col += vec3(step(0.9965,r)*stars*smoothstep(0.08,0.35,h)); }
      gl_FragColor = vec4(col,1.0);
      #include <colorspace_fragment>
    }`,
  });
  return { mat, sunDir, horizon: mixc(tp.hor) };
}

const matCache = new Map<string, THREE.Material>();

export function buildWorld(map: MapDef, renderer: THREE.WebGLRenderer, o: WorldOpts): World {
  const real = o.style === 'real';
  const tp = TIMES[o.time];
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  scene.add(group);
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x; };
  const wet = o.weather === 'rain';
  const snow = o.weather === 'snow';
  const garage = map.theme === 'garage';
  const night = o.time === 'night' || o.time === 'dusk';
  const lampsOn = tp.lamps || garage;

  // ---- sky + environment
  const sky = skyMaterial(tp, o.weather);
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), sky.mat);
  skyMesh.frustumCulled = false; skyMesh.renderOrder = -10;
  scene.add(skyMesh);
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), sky.mat));
  const envRT = pm.fromScene(envScene, 0.02);
  pm.dispose();
  scene.environment = garage ? null : envRT.texture;
  scene.environmentIntensity = garage ? 0 : tp.envI * (o.weather === 'clear' ? 1 : 0.7);
  if (garage) scene.background = new THREE.Color('#06070a');
  const fogDen = garage ? 0.004 : { clear: 0.0042, fog: 0.028, rain: 0.011, snow: 0.02 }[o.weather] * (night ? 1.0 : 1);
  scene.fog = new THREE.FogExp2(garage ? new THREE.Color('#0a0c10') : sky.horizon.clone(), fogDen);
  skyMesh.visible = !garage;

  // ---- lights
  const hemi = new THREE.HemisphereLight(garage ? '#6c7686' : tp.hemiSky, garage ? '#202226' : tp.hemiGnd, garage ? 0.9 : tp.hemiI * (o.weather === 'clear' ? 1 : 0.85));
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(tp.sunCol, garage ? 0 : tp.sunI * (o.weather === 'clear' ? 1 : o.weather === 'fog' ? 0.35 : 0.3));
  sun.position.copy(sky.sunDir).multiplyScalar(80);
  sun.castShadow = real && !garage;
  sun.shadow.mapSize.set(o.shadowRes, o.shadowRes);
  const sc = sun.shadow.camera;
  sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 5; sc.far = 220;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);

  // ---- ground
  const outside = THEME_INFO[map.theme].outside;
  const surfMats = new Map<Surface, THREE.MeshStandardMaterial>();
  const surfMat = (s: Surface, repeat?: boolean): THREE.MeshStandardMaterial => {
    let m = surfMats.get(s);
    if (m) return m;
    const t = surfaceTexture(s);
    const col = new THREE.Color('#ffffff');
    if (snow) col.set(s === 'water' ? '#cfe6f2' : '#f1f5fa');
    m = new THREE.MeshStandardMaterial({
      map: real ? t : null, color: real ? col : new THREE.Color(SURF_COLOR[s]).multiply(snow ? new THREE.Color('#f4f8ff') : new THREE.Color('#ffffff')),
      roughness: s === 'water' ? 0.08 : wet && (s === 'asphalt' || s === 'concrete' || s === 'sidewalk' || s === 'paver' || s === 'cobble') ? 0.28 : s === 'grass' ? 1 : 0.88,
      metalness: s === 'water' ? 0.7 : wet ? 0.15 : 0,
      polygonOffset: !repeat, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    if (!real) m.flatShading = true;
    track(m);
    surfMats.set(s, m);
    return m;
  };
  const baseGeo = track(new THREE.PlaneGeometry(1400, 1400));
  { const uv = baseGeo.attributes.uv; const k = 1400 / TILE[outside]; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k); }
  const base = new THREE.Mesh(baseGeo, new THREE.MeshStandardMaterial({
    map: real ? surfaceTexture(outside) : null, color: real ? (snow ? '#f1f5fa' : '#ffffff') : SURF_COLOR[outside], roughness: 1, metalness: 0,
  }));
  base.rotation.x = -Math.PI / 2; base.position.y = -0.02; base.receiveShadow = real;
  track(base.material as THREE.Material);
  group.add(base);

  let areaIdx = 0;
  const addArea = (ob: MapObj) => {
    const s = ob.surface || 'asphalt';
    const g = new THREE.PlaneGeometry(ob.l, ob.w);
    const k = TILE[s];
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (ob.l / k), uv.getY(i) * (ob.w / k));
    track(g);
    const m = new THREE.Mesh(g, surfMat(s));
    m.rotation.set(-Math.PI / 2, 0, ob.rot, 'YXZ');
    m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, 0, 0);
    const holder = new THREE.Group();
    holder.position.set(ob.x, 0.001 + areaIdx * 0.00003, -ob.y);
    holder.rotation.y = ob.rot;
    holder.add(m);
    m.receiveShadow = real;
    m.renderOrder = 1 + (areaIdx % 50) * 0.01;
    areaIdx++;
    group.add(holder);
  };

  // ---- shared materials
  const std = (c: string, rough = 0.8, metal = 0): THREE.Material => {
    const key = `${c}_${rough}_${metal}_${real}`;
    let m = matCache.get(key);
    if (!m) { m = real ? new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }) : new THREE.MeshLambertMaterial({ color: c }); matCache.set(key, m); }
    return m;
  };
  const bmat = (c: string, rough = 0.8) => track(real ? new THREE.MeshStandardMaterial({ color: c, roughness: rough }) : new THREE.MeshLambertMaterial({ color: c }));
  const shadowed = <T extends THREE.Object3D>(ob: T, cast = true, recv = true): T => { ob.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = real && cast; m.receiveShadow = real && recv; } }); return ob; };
  const place = (ob: THREE.Object3D, p: MapObj, y = 0) => { ob.position.set(p.x, y, -p.y); ob.rotation.y = p.rot; group.add(ob); return ob; };
  const B = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = h / 2, z = 0): THREE.Mesh => { const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat); m.position.set(x, y, z); return m; };

  const lampSpots: { x: number; z: number; y: number }[] = [];
  const buildingTex = new Map<string, { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture }>();
  const facadeFor = (tint: string, floors: number, seed: number) => {
    const key = tint + floors + (seed % 3);
    let f = buildingTex.get(key);
    if (!f) { f = facadeTextures(tint, floors, night, seed % 3); buildingTex.set(key, f); }
    return f;
  };
  const FACADES = ['#8a7f74', '#a89a86', '#6d7480', '#9a6e5a', '#b3aca0', '#7d8a8f'];
  const makeBuilding = (cx: number, cz: number, l: number, w: number, h: number, seed: number, tintIn?: string) => {
    const tint = tintIn || FACADES[Math.floor(hash(seed) * FACADES.length)];
    const floors = Math.max(3, Math.round(h / 3.4));
    const f = facadeFor(tint, floors, seed);
    const mk = (rep: number) => {
      const t = f.map.clone(); t.needsUpdate = true; t.repeat.set(Math.max(1, Math.round(rep / 8)), 1);
      const e = f.emissive.clone(); e.needsUpdate = true; e.repeat.copy(t.repeat);
      const wr = o.weather === 'clear' ? 1 : 0.9;
      void wr;
      const m = new THREE.MeshStandardMaterial({ map: real ? t : null, color: real ? '#ffffff' : tint, emissiveMap: real ? e : null, emissive: night ? '#ffffff' : lampsOn || o.time === 'sunset' ? '#553322' : '#000000', emissiveIntensity: night ? 1.1 : 0.4, roughness: 0.75 });
      return track(m);
    };
    const roof = bmat('#4a4c50', 0.9);
    const mats = [mk(w), mk(w), roof, roof, mk(l), mk(l)];
    const geo = track(new THREE.BoxGeometry(l, h, w));
    const mesh = new THREE.Mesh(geo, mats);
    mesh.position.set(cx, h / 2, cz);
    mesh.castShadow = real; mesh.receiveShadow = real;
    group.add(mesh);
    return mesh;
  };

  const treeGreen = snow ? ['#e8eef4', '#dfe8f0'] : map.theme === 'seaside' ? ['#3c7a3a', '#4f9448'] : ['#2f6d2e', '#3f8a3a', '#527f30'];
  const addTree = (ob: MapObj, idx: number) => {
    const g = new THREE.Group();
    const h = 2.3 + hash(idx * 3.1) * 1.4;
    const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.2, h, 8)), std('#5b4330', 0.95));
    trunk.position.y = h / 2; g.add(trunk);
    const cm = std(treeGreen[idx % treeGreen.length], 0.95);
    for (let i = 0; i < 3; i++) {
      const r = 1.5 - i * 0.28 + hash(idx + i) * 0.35;
      const c = new THREE.Mesh(track(new THREE.IcosahedronGeometry(r, real ? 1 : 0)), cm);
      c.position.set((hash(idx * 7 + i) - 0.5) * 0.9, h + 0.7 + i * 0.85, (hash(idx * 11 + i) - 0.5) * 0.9);
      g.add(c);
    }
    place(shadowed(g), ob);
  };
  const addPalm = (ob: MapObj, idx: number) => {
    const g = new THREE.Group();
    const h = 5.2 + hash(idx) * 1.5;
    const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.13, 0.22, h, 8)), std('#8b6a45', 0.95));
    trunk.position.y = h / 2; trunk.rotation.z = 0.08; g.add(trunk);
    const fm = new THREE.MeshStandardMaterial({ color: '#3d8a3c', roughness: 0.9, side: THREE.DoubleSide }); track(fm);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const leaf = new THREE.Mesh(track(new THREE.PlaneGeometry(0.5, 3.0, 1, 3)), fm);
      leaf.position.set(Math.cos(a) * 1.2 + 0.4, h - 0.1, Math.sin(a) * 1.2);
      leaf.rotation.set(Math.PI / 2 - 0.5, -a + Math.PI / 2, 0, 'YXZ');
      leaf.rotation.order = 'YXZ'; leaf.rotation.y = -a + Math.PI / 2; leaf.rotation.x = Math.PI / 2 - 0.6;
      g.add(leaf);
    }
    place(shadowed(g), ob);
  };

  const lampMat = new THREE.MeshStandardMaterial({ color: '#222', emissive: '#ffd9a0', emissiveIntensity: lampsOn ? 3 : 0.1 });
  track(lampMat);
  const glow = glowTexture();
  const glowMat = new THREE.SpriteMaterial({ map: glow, color: '#ffcf8a', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const poolMat = new THREE.MeshBasicMaterial({ map: glow, color: '#ffc477', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  track(glowMat); track(poolMat);
  const poolGeo = track(new THREE.PlaneGeometry(13, 13)); poolGeo.rotateX(-Math.PI / 2);

  const slotGroup = new THREE.Group();
  let slotFill: THREE.MeshBasicMaterial | null = null, slotBorder: THREE.MeshBasicMaterial | null = null;

  let idx = 0;
  for (const ob of map.objects) {
    idx++;
    switch (ob.kind) {
      case 'area': addArea(ob); break;
      case 'line': {
        const g = new THREE.PlaneGeometry(ob.l, ob.w); g.rotateX(-Math.PI / 2); track(g);
        const m = new THREE.Mesh(g, track(new THREE.MeshStandardMaterial({ color: ob.color || '#ffffff', roughness: wet ? 0.3 : 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })));
        m.renderOrder = 5; place(m, ob, 0.004); break;
      }
      case 'car': {
        const sp = getVehicle(ob.model || 'sedan');
        const rig = buildCar(sp, { color: ob.color || '#999999', style: o.style, lhd: o.lhd });
        const k = sp.L / 2 - sp.ro;
        rig.group.position.set(ob.x - Math.cos(ob.rot) * k, 0, -(ob.y - Math.sin(ob.rot) * k));
        rig.group.rotation.y = ob.rot;
        group.add(rig.group);
        break;
      }
      case 'curb': {
        const m = B(ob.l, 0.16, ob.w, std('#b9b7b0', 0.9)); place(shadowed(m, false), ob); break;
      }
      case 'wall': {
        const h = ob.h ?? (garage ? 3.2 : 2.4);
        const m = B(ob.l, h, ob.w, std(garage ? '#6e7074' : '#a39a8c', 0.95)); place(shadowed(m), ob); break;
      }
      case 'building': {
        const b = makeBuilding(ob.x, -ob.y, ob.l, ob.w, ob.h ?? 12, idx, ob.color);
        b.rotation.y = ob.rot; break;
      }
      case 'cone': {
        const g = new THREE.Group();
        g.add(B(0.4, 0.04, 0.4, std('#1a1a1a'), 0, 0.02, 0));
        const c = new THREE.Mesh(track(new THREE.ConeGeometry(0.16, 0.66, 14)), std('#ff6a13', 0.6)); c.position.y = 0.37; g.add(c);
        const s = new THREE.Mesh(track(new THREE.CylinderGeometry(0.095, 0.115, 0.1, 14)), std('#f4f4f4', 0.5)); s.position.y = 0.32; g.add(s);
        place(shadowed(g), ob); break;
      }
      case 'barrier': {
        const g = new THREE.Group();
        g.add(B(ob.l, 0.3, ob.w, std('#a8a8a8', 0.9)));
        g.add(B(ob.l, 0.4, ob.w * 0.55, std('#b6b6b6', 0.9), 0, 0.5));
        g.add(B(ob.l * 0.98, 0.1, ob.w * 0.56, std('#f2c230', 0.6), 0, 0.72));
        place(shadowed(g), ob); break;
      }
      case 'pillar': {
        const h = ob.h ?? 3.2;
        const g = new THREE.Group();
        g.add(B(ob.l, h, ob.w, std('#8c8e92', 0.95)));
        g.add(B(ob.l + 0.02, 0.5, ob.w + 0.02, std('#f0c020', 0.6), 0, 0.25));
        g.add(B(ob.l + 0.03, 0.12, ob.w + 0.03, std('#161616', 0.6), 0, 0.5));
        place(shadowed(g), ob); break;
      }
      case 'tree': addTree(ob, idx); break;
      case 'palm': addPalm(ob, idx); break;
      case 'lamp': {
        const g = new THREE.Group();
        const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.1, 5.4, 8)), std('#33363c', 0.5, 0.6)); pole.position.y = 2.7; g.add(pole);
        const arm = B(1.0, 0.07, 0.07, std('#33363c', 0.5, 0.6), 0.45, 5.35, 0); g.add(arm);
        const head = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.1, 0.25)), lampMat); head.position.set(0.9, 5.3, 0); g.add(head);
        if (lampsOn) {
          const sp = new THREE.Sprite(glowMat); sp.scale.set(1.8, 1.8, 1); sp.position.set(0.9, 5.25, 0); g.add(sp);
          const pool = new THREE.Mesh(poolGeo, poolMat); pool.position.set(0.9, 0.012, 0); pool.renderOrder = 6; g.add(pool);
        }
        place(shadowed(g, true, false), ob);
        const wx = ob.x + Math.cos(ob.rot) * 0.9, wz = -(ob.y + Math.sin(ob.rot) * 0.9);
        lampSpots.push({ x: wx, z: wz, y: 5.2 });
        break;
      }
      case 'dumpster': {
        const g = new THREE.Group();
        g.add(B(ob.l, 1.1, ob.w, std('#2c6b4a', 0.7), 0, 0.75));
        g.add(B(ob.l + 0.05, 0.08, ob.w + 0.05, std('#1f4a34', 0.7), 0, 1.33));
        g.add(B(ob.l, 0.2, 0.1, std('#222'), 0, 0.12, ob.w / 2 - 0.1));
        place(shadowed(g), ob); break;
      }
      case 'bollard': {
        const g = new THREE.Group();
        const c = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.12, 0.95, 12)), std('#3b3f46', 0.5, 0.4)); c.position.y = 0.475; g.add(c);
        const b = new THREE.Mesh(track(new THREE.CylinderGeometry(0.113, 0.113, 0.1, 12)), std('#ffd23a', 0.4)); b.position.y = 0.8; g.add(b);
        place(shadowed(g), ob); break;
      }
      case 'hedge': {
        const m = B(ob.l, 1.1, ob.w, std(snow ? '#dfe8ee' : '#2d5f2a', 1)); place(shadowed(m), ob); break;
      }
      case 'bench': {
        const g = new THREE.Group();
        g.add(B(ob.l, 0.06, ob.w, std('#8b6a45', 0.8), 0, 0.46));
        g.add(B(ob.l, 0.4, 0.05, std('#8b6a45', 0.8), 0, 0.72, -ob.w / 2 + 0.03));
        for (const s of [-1, 1]) g.add(B(0.06, 0.46, ob.w * 0.9, std('#2a2d33', 0.5, 0.6), s * (ob.l / 2 - 0.15), 0.23));
        place(shadowed(g), ob); break;
      }
      default: break;
    }
  }

  // ---- slot marker
  let slot: World['slot'] = null;
  if (map.slot) {
    const s = map.slot;
    slotFill = new THREE.MeshBasicMaterial({ color: '#2dd4ff', transparent: true, opacity: 0.16, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
    slotBorder = new THREE.MeshBasicMaterial({ color: '#35e0ff', transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    const fg = new THREE.PlaneGeometry(s.l, s.w); fg.rotateX(-Math.PI / 2);
    const fill = new THREE.Mesh(fg, slotFill); fill.position.y = 0.01; fill.renderOrder = 7;
    slotGroup.add(fill);
    const t = 0.1;
    const bars: [number, number, number, number][] = [[0, s.w / 2 - t / 2, s.l, t], [0, -s.w / 2 + t / 2, s.l, t], [s.l / 2 - t / 2, 0, t, s.w], [-s.l / 2 + t / 2, 0, t, s.w]];
    for (const [bx, bz, bw, bd] of bars) {
      const g = new THREE.PlaneGeometry(bw, bd); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, slotBorder); m.position.set(bx, 0.012, -bz); m.renderOrder = 8; slotGroup.add(m);
    }
    // corner posts (glowing beacons)
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), slotBorder);
      p.position.set(sx * s.l / 2, 0.55, -sy * s.w / 2); p.renderOrder = 8; slotGroup.add(p);
    }
    slotGroup.position.set(s.x, 0, -s.y); slotGroup.rotation.y = s.rot;
    group.add(slotGroup);
    slot = { fill: slotFill, border: slotBorder, group: slotGroup };
  }

  // ---- boundary walls
  const bw = map.bounds.w, bh = map.bounds.h;
  const wallH = garage ? 3.2 : 0.9;
  const wallMat = std(garage ? '#6a6c70' : '#9c9a95', 0.9);
  const wt = 0.6;
  const bwalls: [number, number, number, number][] = [[0, bh / 2 + wt / 2, bw + wt * 2, wt], [0, -bh / 2 - wt / 2, bw + wt * 2, wt], [bw / 2 + wt / 2, 0, wt, bh], [-bw / 2 - wt / 2, 0, wt, bh]];
  for (const [x, z, l, d] of bwalls) {
    const m = B(l, wallH, d, wallMat, x, wallH / 2, z); shadowed(m, true, true); group.add(m);
    if (!garage && map.theme !== 'alley') {
      const stripe = B(l, 0.1, d + 0.02, std('#d9382c', 0.6), x, wallH - 0.1, z); group.add(stripe);
    }
  }

  // ---- ceiling + fixtures (garage)
  let ceiling: THREE.Object3D | null = null;
  const pointLights: THREE.PointLight[] = [];
  const startX = map.start.x, startY = map.start.y;
  const focus = map.slot ? new THREE.Vector2(map.slot.x, map.slot.y) : new THREE.Vector2(startX, startY);
  if (garage) {
    const c = new THREE.Group();
    const cm = new THREE.Mesh(track(new THREE.PlaneGeometry(bw, bh)), new THREE.MeshStandardMaterial({ color: '#4d4f54', roughness: 1, side: THREE.DoubleSide }));
    cm.rotation.x = Math.PI / 2; cm.position.y = 3.2; c.add(cm);
    const fixMat = new THREE.MeshStandardMaterial({ color: '#222', emissive: '#e9f2ff', emissiveIntensity: 3.2 });
    for (let x = -bw / 2 + 5; x < bw / 2; x += 8) {
      for (const y of [0]) {
        const f = B(3.2, 0.06, 0.3, fixMat, x, 3.14, -y); c.add(f);
        const pm = new THREE.Mesh(poolGeo, poolMat); pm.position.set(x, 0.013, -y); pm.renderOrder = 6; pm.material = new THREE.MeshBasicMaterial({ map: glow, color: '#bcd4ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }); c.add(pm);
      }
    }
    group.add(c); ceiling = c;
    const near = [] as { x: number; d: number }[];
    for (let x = -bw / 2 + 5; x < bw / 2; x += 8) near.push({ x, d: Math.min(Math.abs(x - focus.x), Math.abs(x - startX)) });
    near.sort((a, b) => a.d - b.d);
    for (const n of near.slice(0, 5)) {
      const pl = new THREE.PointLight('#dbe8ff', 42, 26, 2); pl.position.set(n.x, 2.9, 0); scene.add(pl); pointLights.push(pl);
    }
  } else if (lampsOn) {
    lampSpots.sort((a, b) => Math.hypot(a.x - focus.x, a.z + focus.y) - Math.hypot(b.x - focus.x, b.z + focus.y));
    for (const l of lampSpots.slice(0, real ? 5 : 3)) {
      const pl = new THREE.PointLight('#ffd49a', 75, 30, 2); pl.position.set(l.x, l.y, l.z); scene.add(pl); pointLights.push(pl);
    }
  }

  // ---- scenery beyond the map bounds
  if (!garage) {
    const rings = map.theme;
    const rnd = (n: number) => hash(n + 17.3);
    const ringCount = rings === 'proving' ? 0 : rings === 'alley' ? 18 : 40;
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2 + rnd(i) * 0.15;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const edge = Math.min(Math.abs((bw / 2 + 4) / (dx || 1e-6)), Math.abs((bh / 2 + 4) / (dz || 1e-6)));
      const dist = edge + 10 + rnd(i * 3) * (rings === 'city' || rings === 'alley' ? 18 : 40);
      const x = dx * dist, z = dz * dist;
      if (rings === 'city' || rings === 'alley') {
        const h = (rings === 'alley' ? 14 : 28) + rnd(i * 5) * (rings === 'alley' ? 10 : 70);
        makeBuilding(x, z, 14 + rnd(i) * 14, 14 + rnd(i * 2) * 12, h, i + 100);
      } else if (rings === 'suburb') {
        const h = 6 + rnd(i) * 4;
        const house = makeBuilding(x, z, 11 + rnd(i) * 4, 9 + rnd(i * 2) * 3, h, i + 7, ['#d8cdb8', '#c9b79a', '#bda08b', '#e0d6c4'][i % 4]);
        const roof = new THREE.Mesh(track(new THREE.ConeGeometry(9, 3.5, 4)), std('#7a3f32', 0.8)); roof.position.set(x, h + 1.75, z); roof.rotation.y = Math.PI / 4; roof.scale.set(1.15, 1, 0.95); roof.castShadow = real; group.add(roof);
        void house;
      } else if (rings === 'seaside') {
        if (rnd(i) > 0.55) makeBuilding(x, z, 12, 12, 20 + rnd(i * 4) * 30, i + 50, '#d9d4c7');
        else addPalm({ id: 'p', kind: 'palm', x, y: -z, rot: 0, l: 1, w: 1 }, i);
      } else {
        addTree({ id: 't', kind: 'tree', x, y: -z, rot: 0, l: 1, w: 1 }, i + 3);
        if (rnd(i * 9) > 0.7) makeBuilding(x * 1.2, z * 1.2, 26, 14, 8, i + 20, '#b8b0a3');
      }
    }
    // distant hills
    const hillMat = std(snow ? '#e4ecf2' : map.theme === 'seaside' ? '#45705a' : '#4c7a4a', 1);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = 330 + rnd(i) * 60;
      const hill = new THREE.Mesh(track(new THREE.SphereGeometry(60 + rnd(i * 2) * 70, 16, 8)), hillMat);
      hill.scale.y = 0.45; hill.position.set(Math.cos(a) * r, -8, Math.sin(a) * r); group.add(hill);
    }
    if (map.theme === 'seaside') {
      const w = new THREE.Mesh(track(new THREE.PlaneGeometry(900, 400)), surfMat('water', true));
      w.rotation.x = -Math.PI / 2; w.position.set(0, 0.02, bh / 2 + 220); group.add(w);
      const uv = (w.geometry as THREE.PlaneGeometry).attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 90, uv.getY(i) * 40);
    }
  }

  // ---- weather particles
  let rain: THREE.LineSegments | null = null, snowP: THREE.Points | null = null;
  const N = real ? 2400 : 1000;
  const pos = new Float32Array(N * 6);
  const spd = new Float32Array(N);
  const rr = 22, rh = 16;
  if (o.weather === 'rain' || o.weather === 'snow') {
    const attr = o.weather === 'rain' ? new Float32Array(N * 6) : new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * rr * 2, y = Math.random() * rh, z = (Math.random() - 0.5) * rr * 2;
      spd[i] = o.weather === 'rain' ? 16 + Math.random() * 8 : 1.2 + Math.random() * 1.4;
      if (o.weather === 'rain') { attr[i * 6] = x; attr[i * 6 + 1] = y; attr[i * 6 + 2] = z; attr[i * 6 + 3] = x; attr[i * 6 + 4] = y + 0.55; attr[i * 6 + 5] = z; }
      else { attr[i * 3] = x; attr[i * 3 + 1] = y; attr[i * 3 + 2] = z; }
    }
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(attr, 3));
    if (o.weather === 'rain') { rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#b8c8e0', transparent: true, opacity: 0.35, depthWrite: false })); rain.frustumCulled = false; scene.add(rain); }
    else { snowP = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.09, transparent: true, opacity: 0.9, depthWrite: false })); snowP.frustumCulled = false; scene.add(snowP); }
    void pos;
  }

  const world: World = {
    group, scene, sun, ceiling, slot, lampsOn,
    setSlotState(s) {
      if (!slotFill || !slotBorder) return;
      const c = s === 'ok' ? '#3dff8a' : s === 'bad' ? '#ff5a4a' : '#35e0ff';
      slotFill.color.set(c); slotBorder.color.set(c);
    },
    update(dt, cam, t) {
      if (slotBorder && slotFill) {
        slotBorder.opacity = 0.65 + Math.sin(t * 3) * 0.3;
        slotFill.opacity = 0.12 + Math.sin(t * 3) * 0.05;
      }
      const w = surfMats.get('water'); if (w && w.map) w.map.offset.x += dt * 0.004;
      const target = rain ?? snowP;
      if (target) {
        target.position.set(cam.x, 0, cam.z);
        const a = target.geometry.attributes.position as THREE.BufferAttribute;
        const arr = a.array as Float32Array;
        if (rain) {
          for (let i = 0; i < N; i++) {
            const dy = spd[i] * dt;
            arr[i * 6 + 1] -= dy; arr[i * 6 + 4] -= dy;
            if (arr[i * 6 + 1] < 0) { const y = rh; arr[i * 6 + 1] = y; arr[i * 6 + 4] = y + 0.55; }
          }
        } else {
          for (let i = 0; i < N; i++) {
            arr[i * 3 + 1] -= spd[i] * dt; arr[i * 3] += Math.sin(t + i) * dt * 0.3;
            if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] = rh;
          }
        }
        a.needsUpdate = true;
      }
    },
    followSun(p) {
      const k = sky.sunDir;
      sun.target.position.set(p.x, 0, p.z);
      sun.position.set(p.x + k.x * 90, k.y * 90 + 5, p.z + k.z * 90);
    },
    dispose() {
      scene.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh && m.geometry) m.geometry.dispose();
      });
      for (const d of disposables) d.dispose();
      for (const pl of pointLights) pl.dispose();
      envRT.dispose();
      sky.mat.dispose();
      sun.shadow.map?.dispose();
    },
  };
  return world;
}
