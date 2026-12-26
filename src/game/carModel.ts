import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleSpec } from './types';
import { plateTexture } from './textures';

export type MirrorId = 'left' | 'right' | 'rear';

export interface MirrorRig {
  id: MirrorId;
  pivot: THREE.Group;
  reflector: Reflector | null;
  fallback: THREE.Mesh;
  pos: THREE.Vector3;
  baseYaw: number;
  basePitch: number;
  w: number; h: number;
}

export interface CarOpts {
  color: string;
  style: 'real' | 'lite';
  player?: boolean;
  ghost?: boolean;
  mirrorRes?: number;
  lhd?: boolean;
}

export interface CarRig {
  group: THREE.Group;
  body: THREE.Group;
  spec: VehicleSpec;
  eye: THREE.Vector3;
  steerPivots: THREE.Group[];
  spinners: THREE.Group[];
  frontIdx: number[];
  wheelDefs: { x: number; z: number; front: boolean }[];
  steeringWheel: THREE.Group | null;
  mirrors: Record<MirrorId, MirrorRig> | null;
  brakeMat: THREE.MeshStandardMaterial | null;
  revMat: THREE.MeshStandardMaterial | null;
  headMat: THREE.MeshStandardMaterial | null;
  spots: THREE.SpotLight[];
  profile: { cf0: number; cr0: number; beltY: number; roofY: number; cf1: number; cr1: number };
  setSteer(delta: number): void;
  setWheelSpin(angle: number): void;
  setLights(brake: boolean, reverse: boolean, head: boolean): void;
  setPaint(color: string): void;
  paint: THREE.Material | null;
  setMirrorsVisible(v: boolean): void;
  dispose(): void;
}

const KIND: Record<string, { hood: number; trunk: number; rakeF: number; rakeR: number; belt: number; hoodF: number; trunkF: number; gc: number }> = {
  mini: { hood: 0.85, trunk: 0.3, rakeF: 40, rakeR: 78, belt: 0.58, hoodF: 0.55, trunkF: 0.62, gc: 0.14 },
  hatch: { hood: 1.4, trunk: 0.42, rakeF: 31, rakeR: 62, belt: 0.61, hoodF: 0.57, trunkF: 0.67, gc: 0.15 },
  sedan: { hood: 1.55, trunk: 1.05, rakeF: 30, rakeR: 25, belt: 0.6, hoodF: 0.57, trunkF: 0.63, gc: 0.15 },
  coupe: { hood: 1.75, trunk: 1.0, rakeF: 26, rakeR: 22, belt: 0.63, hoodF: 0.55, trunkF: 0.64, gc: 0.12 },
  suv: { hood: 1.3, trunk: 0.3, rakeF: 38, rakeR: 82, belt: 0.62, hoodF: 0.58, trunkF: 0.8, gc: 0.22 },
  van: { hood: 0.85, trunk: 0.05, rakeF: 52, rakeR: 89, belt: 0.55, hoodF: 0.5, trunkF: 0.9, gc: 0.2 },
  pickup: { hood: 1.5, trunk: 1.95, rakeF: 40, rakeR: 84, belt: 0.63, hoodF: 0.6, trunkF: 0.6, gc: 0.25 },
};

function extrude(pts: [number, number][], width: number, bs = 0.035): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width - 2 * bs, bevelEnabled: true, bevelThickness: bs, bevelSize: bs, bevelOffset: -bs, bevelSegments: 3, curveSegments: 1,
  });
  g.translate(0, 0, -(width - 2 * bs) / 2);
  g.computeVertexNormals();
  return g;
}

export function aimMirror(pos: THREE.Vector3, eye: THREE.Vector3, reflectDir: THREE.Vector3) {
  const d = pos.clone().sub(eye).normalize();
  const n = reflectDir.clone().normalize().sub(d).normalize();
  return { yaw: Math.atan2(n.x, n.z), pitch: Math.asin(-n.y) };
}

export function buildCar(spec: VehicleSpec, o: CarOpts): CarRig {
  const real = o.style === 'real';
  const ghost = !!o.ghost;
  const player = !!o.player;
  const lhd = o.lhd !== false;
  const merge = !player && !ghost;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const mats: THREE.Material[] = [];
  const mk = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };
  const ghostMat = ghost ? mk(new THREE.MeshBasicMaterial({ color: 0x3be6ff, transparent: true, opacity: 0.38, depthWrite: false })) : null;
  const pick = <T extends THREE.Material>(m: T): THREE.Material => (ghostMat ? ghostMat : m);

  const paintMat = real
    ? mk(new THREE.MeshPhysicalMaterial({ color: o.color, metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }))
    : mk(new THREE.MeshLambertMaterial({ color: o.color, side: THREE.DoubleSide }));
  const glassMat = real
    ? mk(new THREE.MeshPhysicalMaterial({ color: 0x0b141c, metalness: 0.2, roughness: 0.03, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }))
    : mk(new THREE.MeshLambertMaterial({ color: 0x1b2b38, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
  const trimMat = real ? mk(new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.55, metalness: 0.2, side: THREE.DoubleSide })) : mk(new THREE.MeshLambertMaterial({ color: 0x15161a, side: THREE.DoubleSide }));
  const chromeMat = real ? mk(new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.12 })) : mk(new THREE.MeshLambertMaterial({ color: 0xcccccc }));
  const tireMat = real ? mk(new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.92 })) : mk(new THREE.MeshLambertMaterial({ color: 0x111113 }));
  const rimMat = real ? mk(new THREE.MeshStandardMaterial({ color: 0xc4c8cf, metalness: 0.9, roughness: 0.25 })) : mk(new THREE.MeshLambertMaterial({ color: 0xaeb2b9 }));
  const dark = real ? mk(new THREE.MeshStandardMaterial({ color: 0x131315, roughness: 0.9, side: THREE.DoubleSide })) : mk(new THREE.MeshLambertMaterial({ color: 0x18181b, side: THREE.DoubleSide }));
  const seatMat = real ? mk(new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.85 })) : mk(new THREE.MeshLambertMaterial({ color: 0x2f3238 }));
  const linerMat = real ? mk(new THREE.MeshStandardMaterial({ color: 0x8b8f96, roughness: 0.95, side: THREE.DoubleSide })) : mk(new THREE.MeshLambertMaterial({ color: 0x8b8f96, side: THREE.DoubleSide }));
  const headMat = mk(new THREE.MeshStandardMaterial({ color: 0xf2f6ff, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.2 }));
  const brakeMat = mk(new THREE.MeshStandardMaterial({ color: 0x7a0a0a, emissive: 0xff1010, emissiveIntensity: 0.35, roughness: 0.3 }));
  const revMat = mk(new THREE.MeshStandardMaterial({ color: 0xcccccc, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.3 }));

  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const shadowCast = real && !ghost;
  function part(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, parent?: THREE.Object3D, cast = true) {
    const m = pick(mat);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    if (merge && !parent) {
      mesh.updateMatrix();
      const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(mesh.matrix);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
      let a = buckets.get(m);
      if (!a) { a = []; buckets.set(m, a); }
      a.push(g);
      return mesh;
    }
    mesh.castShadow = shadowCast && cast;
    (parent || body).add(mesh);
    return mesh;
  }
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

  // ---- proportions
  const K = KIND[spec.kind];
  const { L, W, H, wb, ro, fo } = spec;
  const xr = -ro, xf = wb + fo, gc = K.gc;
  const beltY = K.belt * H, hoodY = K.hoodF * H, trunkY = K.trunkF * H, roofY = H - 0.02;
  const cf0 = xf - K.hood, cr0 = xr + K.trunk;
  const dh = roofY - beltY;
  const cf1 = cf0 - dh / Math.tan((K.rakeF * Math.PI) / 180);
  let cr1 = cr0 + dh / Math.tan((K.rakeR * Math.PI) / 180);
  if (cr1 > cf1 - 0.5) cr1 = cf1 - 0.5;
  const Wc = W * 0.86;

  // lower body: front block (engine bay), rear block (boot/bed), door sides, floor
  const bsb = 0.04;
  part(extrude([[cf0, gc + 0.05], [cf0, beltY], [xf - 0.18, hoodY], [xf - bsb, hoodY - 0.07], [xf - bsb, gc + 0.22], [xf - 0.12, gc + 0.05]], W, bsb), paintMat, 0, 0, 0);
  if (spec.kind === 'pickup') {
    part(extrude([[xr + bsb, gc + 0.08], [xr + bsb, trunkY], [cr0 + 0.02, trunkY], [cr0 + 0.02, gc + 0.08]], W, bsb), paintMat, 0, 0, 0);
    // bed liner
    part(box(cr0 - xr - 0.28, 0.02, W - 0.28), dark, (cr0 + xr) / 2 - 0.02, trunkY - 0.1, 0, 0, 0, 0, undefined, false);
    part(box(0.08, 0.28, W - 0.2), paintMat, xr + 0.08, trunkY - 0.1, 0);
  } else if (spec.kind === 'van') {
    part(extrude([[xr + bsb, gc + 0.08], [xr + bsb, roofY - 0.02], [cr0 + 0.6, roofY - 0.02], [cr0 + 0.6, gc + 0.08]], W, bsb), paintMat, 0, 0, 0);
  } else {
    part(extrude([[xr + bsb, gc + 0.08], [xr + bsb, trunkY], [cr0, beltY], [cr0, gc + 0.08]], W, bsb), paintMat, 0, 0, 0);
  }
  const doorX0 = spec.kind === 'van' ? cr0 + 0.55 : cr0, doorX1 = cf0;
  for (const s of [-1, 1]) part(box(doorX1 - doorX0, beltY - gc - 0.05, 0.1), paintMat, (doorX0 + doorX1) / 2, (beltY + gc + 0.05) / 2, s * (W / 2 - 0.05));
  part(box(xf - xr - 0.2, 0.06, W - 0.2), dark, (xf + xr) / 2, 0.27, 0, 0, 0, 0, undefined, false);
  part(box(xf - xr - 0.3, 0.05, W - 0.4), dark, (xf + xr) / 2, gc + 0.03, 0, 0, 0, 0, undefined, false);

  // greenhouse (glass) + pillars + roof
  const cab = extrude([[cr0 + 0.02, beltY], [cr1, roofY], [cf1, roofY], [cf0 - 0.02, beltY]], Wc, 0.02);
  part(cab, glassMat, 0, 0, 0, 0, 0, 0, undefined, false);
  part(box(cf1 - cr1 + 0.1, 0.05, Wc + 0.03), paintMat, (cf1 + cr1) / 2, roofY - 0.005, 0);
  part(box(cf1 - cr1 + 0.1, 0.012, Wc - 0.1), linerMat, (cf1 + cr1) / 2, roofY - 0.04, 0, 0, 0, 0, undefined, false);
  const bar = (x1: number, y1: number, x2: number, y2: number, t: number, z: number) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    part(box(len, t, t * 0.9), trimMat, (x1 + x2) / 2, (y1 + y2) / 2, z, 0, 0, Math.atan2(y2 - y1, x2 - x1));
  };
  for (const s of [-1, 1]) {
    const z = s * (Wc / 2);
    bar(cf0 - 0.02, beltY, cf1, roofY, 0.065, z);
    bar(cr0 + 0.02, beltY, cr1, roofY, spec.kind === 'sedan' || spec.kind === 'coupe' ? 0.14 : 0.08, z);
    if (spec.kind !== 'coupe' && spec.kind !== 'mini' && spec.kind !== 'pickup') bar((cf0 + cr0) / 2 + 0.05, beltY, (cf1 + cr1) / 2 + 0.05, roofY, 0.07, z);
    // door seams + handles
    for (const dx of [cf0 - 0.1, (cf0 + cr0) / 2, cr0 + 0.1]) part(box(0.012, beltY - gc - 0.2, 0.01), trimMat, dx, (beltY + gc + 0.2) / 2, s * (W / 2 + 0.002));
    part(box(0.14, 0.025, 0.02), chromeMat, (cf0 + cr0) / 2 + 0.28, beltY - 0.08, s * (W / 2 + 0.01));
    part(box(0.14, 0.025, 0.02), chromeMat, cr0 + 0.38, beltY - 0.08, s * (W / 2 + 0.01));
    // side skirt
    part(box(xf - xr - 1.3, 0.08, 0.03), trimMat, (xf + xr) / 2, gc + 0.12, s * (W / 2 + 0.004));
  }
  if (spec.kind === 'van') {
    // solid rear cargo panels instead of glass
    part(box(cr0 + 0.6 - xr, roofY - beltY, Wc + 0.02), paintMat, (xr + cr0 + 0.6) / 2, (roofY + beltY) / 2, 0);
  }
  // bumpers, grille, lights, plates
  part(box(0.1, 0.14, W - 0.1), trimMat, xf - 0.04, gc + 0.3, 0);
  part(box(0.1, 0.16, W - 0.1), trimMat, xr + 0.04, gc + 0.3, 0);
  part(box(0.04, 0.16, W * 0.42), trimMat, xf - 0.01, hoodY - 0.2, 0);
  part(box(0.025, 0.05, W * 0.38), chromeMat, xf - 0.005, hoodY - 0.14, 0);
  const plate = new THREE.PlaneGeometry(0.36, 0.09);
  const plateMat = real ? new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.5 }) : new THREE.MeshBasicMaterial({ map: plateTexture() });
  mats.push(plateMat);
  part(plate, plateMat, xr - 0.003, gc + 0.34, 0, 0, -Math.PI / 2, 0);
  part(plate, plateMat, xf + 0.003, gc + 0.3, 0, 0, Math.PI / 2, 0);
  const lightsParent: THREE.Object3D = body;
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(box(0.1, 0.1, W * 0.2), pick(headMat));
    hl.position.set(xf - 0.05, hoodY - 0.1, s * (W / 2 - W * 0.14));
    hl.rotation.y = s * 0.1;
    lightsParent.add(hl);
    const tl = new THREE.Mesh(box(0.08, 0.11, W * 0.22), pick(brakeMat));
    tl.position.set(xr + 0.04, trunkY - 0.09, s * (W / 2 - W * 0.14));
    lightsParent.add(tl);
    const rv = new THREE.Mesh(box(0.06, 0.05, 0.1), pick(revMat));
    rv.position.set(xr + 0.03, trunkY - 0.2, s * (W / 2 - W * 0.32));
    lightsParent.add(rv);
    if (real) {
      const ex = new THREE.CylinderGeometry(0.035, 0.035, 0.1, 10); ex.rotateZ(Math.PI / 2);
      part(ex, chromeMat, xr - 0.01, gc + 0.1, s * (W * 0.3));
    }
  }

  // ---- wheels
  const steerPivots: THREE.Group[] = [];
  const spinners: THREE.Group[] = [];
  const frontIdx: number[] = [];
  const wheelDefs: { x: number; z: number; front: boolean }[] = [];
  const r = spec.wheelR, tw = spec.tireW;
  const zW = W / 2 - tw / 2 + 0.018;
  const tireGeo = new THREE.CylinderGeometry(r, r, tw, real ? 32 : 16); tireGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(r * 0.64, r * 0.64, tw + 0.012, real ? 28 : 12); rimGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(r * 0.16, r * 0.16, tw + 0.03, 12); hubGeo.rotateX(Math.PI / 2);
  const arch = new THREE.CircleGeometry(r * 1.17, 28);
  const archFill = new THREE.CircleGeometry(r * 1.17, 28);
  void archFill;
  for (const [wx, front] of [[0, false], [wb, true]] as [number, boolean][]) {
    for (const s of [-1, 1]) {
      part(arch, dark, wx, r, s * (W / 2 + 0.003), 0, s > 0 ? 0 : Math.PI, 0, undefined, false);
      const pivot = new THREE.Group();
      pivot.position.set(wx, r, s * zW);
      const spin = new THREE.Group();
      pivot.add(spin);
      const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rz = 0) => {
        const m = new THREE.Mesh(geo, pick(mat)); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = shadowCast; spin.add(m); return m;
      };
      add(tireGeo, tireMat);
      add(rimGeo, rimMat);
      add(hubGeo, chromeMat);
      if (real) for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const sp = new THREE.Mesh(box(r * 0.55, r * 0.09, 0.012), pick(trimMat));
        sp.position.set(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3, s * (tw / 2 + 0.005));
        sp.rotation.z = a;
        spin.add(sp);
      }
      if (merge) {
        // flatten parked-car wheels into merged buckets
        pivot.updateMatrixWorld(true);
        spin.traverse((c) => {
          const mesh = c as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.updateMatrix();
          const mm = new THREE.Matrix4().multiplyMatrices(pivot.matrix, spin.matrix).multiply(mesh.matrix);
          const g = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mm);
          for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
          const mat = mesh.material as THREE.Material;
          let a = buckets.get(mat);
          if (!a) { a = []; buckets.set(mat, a); }
          a.push(g);
        });
      } else {
        body.parent!.add(pivot); // wheels are not sprung with body roll
      }
      steerPivots.push(pivot);
      spinners.push(spin);
      if (front) frontIdx.push(steerPivots.length - 1);
      wheelDefs.push({ x: wx, z: s * zW, front });
    }
  }

  // ---- interior
  const eyeX = cf0 - 1.12, eyeY = 1.18 + (H - 1.45) * 0.55;
  const eyeZ = (lhd ? -1 : 1) * Math.min(0.37, W * 0.2);
  const eye = new THREE.Vector3(eyeX, eyeY, eyeZ);
  let steeringWheel: THREE.Group | null = null;
  if (player || ghost) {
    // dash
    part(box(0.6, 0.16, Wc - 0.06), dark, cf0 - 0.3, beltY - 0.1, 0, 0, 0, -0.1);
    part(box(0.18, 0.07, 0.4), dark, cf0 - 0.45, beltY - 0.0, eyeZ);
    part(box(0.03, 0.1, 0.22), real ? mk(new THREE.MeshStandardMaterial({ color: 0x0a1018, emissive: 0x1d5fa0, emissiveIntensity: 0.8 })) : trimMat, cf0 - 0.4, beltY - 0.0, -eyeZ * 0.15, 0, 0.0, 0);
    // seats
    for (const [sz, isDriver] of [[eyeZ, true], [-eyeZ, false]] as [number, boolean][]) {
      void isDriver;
      part(box(0.52, 0.12, 0.5), seatMat, eyeX - 0.28, eyeY - 0.68, sz);
      part(box(0.1, 0.5, 0.5), seatMat, eyeX - 0.58, eyeY - 0.42, sz, 0, 0, 0.18);
    }
    part(box(0.5, 0.12, Wc - 0.1), seatMat, cr0 + 0.55, eyeY - 0.68, 0);
    part(box(0.1, 0.5, Wc - 0.1), seatMat, cr0 + 0.28, eyeY - 0.42, 0, 0, 0, 0.12);
    part(box(0.5, 0.18, 0.2), dark, eyeX - 0.15, eyeY - 0.62, 0);
    // door cards
    for (const s of [-1, 1]) part(box(doorX1 - doorX0 - 0.1, beltY - 0.33, 0.04), seatMat, (doorX0 + doorX1) / 2, (beltY + 0.3) / 2, s * (W / 2 - 0.14));
    // steering wheel
    steeringWheel = new THREE.Group();
    const col = new THREE.Group();
    col.position.set(eyeX + 0.72, eyeY - 0.38, eyeZ);
    col.rotation.z = -0.44;
    const orient = new THREE.Group();
    orient.rotation.y = -Math.PI / 2;
    col.add(orient); orient.add(steeringWheel);
    const wheelMat = pick(real ? mk(new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.6 })) : trimMat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.0185, 12, 36), wheelMat); steeringWheel.add(ring);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.04, 14), wheelMat); hub.rotation.x = Math.PI / 2; steeringWheel.add(hub);
    for (const a of [0, 2.4, 3.88]) {
      const sp = new THREE.Mesh(box(0.16, 0.028, 0.012), wheelMat); sp.position.set(Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0); sp.rotation.z = a; steeringWheel.add(sp);
    }
    const mark = new THREE.Mesh(box(0.025, 0.04, 0.02), pick(mk(new THREE.MeshBasicMaterial({ color: 0xffa31a })))); mark.position.set(0, 0.178, 0.02); steeringWheel.add(mark);
    body.add(col);
  } else {
    part(box(cf0 - cr0 - 0.1, 0.5, Wc - 0.12), dark, (cf0 + cr0) / 2, beltY - 0.1, 0, 0, 0, 0, undefined, false);
  }

  // ---- mirrors (player only)
  let mirrors: Record<MirrorId, MirrorRig> | null = null;
  const spots: THREE.SpotLight[] = [];
  if (player) {
    const res = o.mirrorRes ?? 512;
    mirrors = {} as Record<MirrorId, MirrorRig>;
    const defs: { id: MirrorId; pos: THREE.Vector3; w: number; h: number; dir: THREE.Vector3 }[] = [
      { id: 'left', pos: new THREE.Vector3(cf0 - 0.05, beltY + 0.1, -(W / 2 + 0.1)), w: 0.2, h: 0.13, dir: new THREE.Vector3(-1, -0.13, -0.22) },
      { id: 'right', pos: new THREE.Vector3(cf0 - 0.05, beltY + 0.1, W / 2 + 0.1), w: 0.2, h: 0.13, dir: new THREE.Vector3(-1, -0.13, 0.22) },
      { id: 'rear', pos: new THREE.Vector3(cf1 - 0.1, roofY - 0.2, eyeZ * 0.35), w: 0.27, h: 0.075, dir: new THREE.Vector3(-1, -0.04, 0) },
    ];
    for (const d of defs) {
      const pivot = new THREE.Group();
      pivot.position.copy(d.pos);
      pivot.rotation.order = 'YXZ';
      const aim = aimMirror(d.pos, eye, d.dir);
      pivot.rotation.set(aim.pitch, aim.yaw, 0);
      const housing = new THREE.Mesh(box(d.w + 0.03, d.h + 0.03, 0.05), real ? paintMat : trimMat);
      housing.position.z = -0.03; housing.castShadow = shadowCast;
      pivot.add(housing);
      const fb = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h), new THREE.MeshStandardMaterial({ color: 0x24343f, metalness: 1, roughness: 0.08 }));
      fb.position.z = 0.0015;
      pivot.add(fb);
      let refl: Reflector | null = null;
      if (!ghost) {
        const aspect = d.w / d.h;
        refl = new Reflector(new THREE.PlaneGeometry(d.w, d.h), {
          clipBias: 0.002, textureWidth: res, textureHeight: Math.max(64, Math.round(res / aspect)), color: 0xbfc6cc,
        });
        refl.position.z = 0.003;
        refl.visible = false;
        pivot.add(refl);
      }
      if (d.id === 'rear') {
        // stalk
        part(box(0.02, 0.1, 0.02), trimMat, d.pos.x + 0.02, d.pos.y + 0.08, d.pos.z, 0, 0, 0.3);
      } else {
        part(box(0.1, 0.06, 0.1), trimMat, d.pos.x - 0.05, d.pos.y - 0.06, d.pos.z * 0.93);
      }
      body.add(pivot);
      mirrors[d.id] = { id: d.id, pivot, reflector: refl, fallback: fb, pos: d.pos.clone(), baseYaw: aim.yaw, basePitch: aim.pitch, w: d.w, h: d.h };
    }
    // headlight beams
    for (const s of [-1, 1]) {
      const sp = new THREE.SpotLight(0xfff2d6, 0, 42, 0.5, 0.55, 1.2);
      sp.position.set(xf - 0.1, hoodY - 0.1, s * W * 0.3);
      const tg = new THREE.Object3D(); tg.position.set(xf + 14, 0, s * W * 0.3 + s * 1.2);
      body.add(sp); body.add(tg); sp.target = tg;
      spots.push(sp);
    }
  }

  // ---- flush merged buckets
  if (merge) {
    for (const [mat, geos] of buckets) {
      const g = mergeGeometries(geos, false);
      if (!g) continue;
      const m = new THREE.Mesh(g, mat);
      m.castShadow = shadowCast && mat !== glassMat;
      body.add(m);
      for (const gg of geos) gg.dispose();
    }
  }
  if (ghost) {
    // hologram outline of the lower body
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(L, H * 0.55, W)), new THREE.LineBasicMaterial({ color: 0x9ff5ff, transparent: true, opacity: 0.5 }));
    edges.position.set((xf + xr) / 2, H * 0.3, 0);
    body.add(edges);
  }

  const lhA = (d: number) => d;
  void lhA;
  const rig: CarRig = {
    group, body, spec, eye, steerPivots, spinners, frontIdx, wheelDefs, steeringWheel, mirrors,
    brakeMat: ghost ? null : brakeMat, revMat: ghost ? null : revMat, headMat: ghost ? null : headMat, spots,
    profile: { cf0, cr0, beltY, roofY, cf1, cr1 },
    paint: ghost ? null : paintMat,
    setSteer(delta: number) {
      const tk = Math.tan(Math.abs(delta));
      const sg = Math.sign(delta);
      const T2 = spec.track / 2;
      const inner = Math.atan(wb / (wb / Math.max(1e-6, tk) - T2));
      const outer = Math.atan(wb / (wb / Math.max(1e-6, tk) + T2));
      const ang = (side: number) => (tk < 1e-5 ? 0 : sg * ((side * sg > 0) === (sg > 0) ? 1 : 1) * 0);
      void ang;
      // wheel order in steerPivots: [rear -z, rear +z, front -z, front +z]; left side is -z
      for (const i of frontIdx) {
        const left = wheelDefs[i].z < 0;
        const isInner = sg > 0 ? left : !left;
        steerPivots[i].rotation.y = tk < 1e-5 ? 0 : sg * (isInner ? inner : outer);
      }
      if (steeringWheel) steeringWheel.rotation.z = (delta / ((spec.maxSteer * Math.PI) / 180)) * Math.PI * 1.5;
    },
    setWheelSpin(angle: number) { for (const s of spinners) s.rotation.z = -angle; },
    setLights(brake: boolean, reverse: boolean, head: boolean) {
      brakeMat.emissiveIntensity = brake ? 3.2 : head ? 0.9 : 0.25;
      revMat.emissiveIntensity = reverse ? 3 : 0;
      headMat.emissiveIntensity = head ? 4 : 0.3;
      for (const sp of spots) sp.intensity = head ? 220 : 0;
    },
    setPaint(color: string) { const m = paintMat as THREE.MeshPhysicalMaterial; if (m.color) m.color.set(color); },
    setMirrorsVisible(v: boolean) { if (mirrors) for (const k of Object.keys(mirrors) as MirrorId[]) { const m = mirrors[k]; if (m.reflector) m.reflector.visible = v; m.fallback.visible = !v; } },
    dispose() {
      group.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
        if ((c as Reflector).isReflector) (c as Reflector).dispose?.();
      });
      for (const m of mats) m.dispose();
    },
  };
  return rig;
}
