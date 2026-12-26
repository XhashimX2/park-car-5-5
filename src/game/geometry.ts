import type { MapDef, ObjKind, Obstacle, VehicleSpec } from './types';
import { getVehicle } from './vehicles';

export interface Box { x: number; y: number; c: number; s: number; hl: number; hw: number; }

export function makeBox(x: number, y: number, rot: number, hl: number, hw: number): Box {
  return { x, y, c: Math.cos(rot), s: Math.sin(rot), hl, hw };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  const dx = b.x - a.x, dy = b.y - a.y;
  // axes: a.x, a.y, b.x, b.y
  const axes: [number, number][] = [[a.c, a.s], [-a.s, a.c], [b.c, b.s], [-b.s, b.c]];
  for (const [ax, ay] of axes) {
    const ra = a.hl * Math.abs(a.c * ax + a.s * ay) + a.hw * Math.abs(-a.s * ax + a.c * ay);
    const rb = b.hl * Math.abs(b.c * ax + b.s * ay) + b.hw * Math.abs(-b.s * ax + b.c * ay);
    if (Math.abs(dx * ax + dy * ay) > ra + rb) return false;
  }
  return true;
}

export function boxCorners(b: Box): [number, number][] {
  const out: [number, number][] = [];
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    const lx = sx * b.hl, ly = sy * b.hw;
    out.push([b.x + lx * b.c - ly * b.s, b.y + lx * b.s + ly * b.c]);
  }
  return out;
}

export function pointBoxDist(px: number, py: number, b: Box): number {
  const dx = px - b.x, dy = py - b.y;
  const lx = dx * b.c + dy * b.s, ly = -dx * b.s + dy * b.c;
  const qx = Math.max(Math.abs(lx) - b.hl, 0), qy = Math.max(Math.abs(ly) - b.hw, 0);
  return Math.hypot(qx, qy);
}

export function rayBox(ox: number, oy: number, dx: number, dy: number, b: Box, maxD: number): number {
  const rx = ox - b.x, ry = oy - b.y;
  const lox = rx * b.c + ry * b.s, loy = -rx * b.s + ry * b.c;
  const ldx = dx * b.c + dy * b.s, ldy = -dx * b.s + dy * b.c;
  let t0 = 0, t1 = maxD;
  const slab = (o: number, d: number, h: number): boolean => {
    if (Math.abs(d) < 1e-9) return Math.abs(o) <= h;
    let a = (-h - o) / d, bb = (h - o) / d;
    if (a > bb) { const t = a; a = bb; bb = t; }
    if (a > t0) t0 = a;
    if (bb < t1) t1 = bb;
    return t0 <= t1;
  };
  if (!slab(lox, ldx, b.hl)) return Infinity;
  if (!slab(loy, ldy, b.hw)) return Infinity;
  return t0 <= t1 ? t0 : Infinity;
}

export const DEFAULT_SIZE: Record<ObjKind, { l: number; w: number; solid: boolean; name: string }> = {
  car: { l: 4.5, w: 1.8, solid: true, name: 'parked car' },
  wall: { l: 8, w: 0.4, solid: true, name: 'wall' },
  curb: { l: 10, w: 0.3, solid: true, name: 'curb' },
  cone: { l: 0.4, w: 0.4, solid: true, name: 'traffic cone' },
  barrier: { l: 2.4, w: 0.6, solid: true, name: 'concrete barrier' },
  pillar: { l: 0.7, w: 0.7, solid: true, name: 'concrete pillar' },
  tree: { l: 0.6, w: 0.6, solid: true, name: 'tree' },
  lamp: { l: 0.35, w: 0.35, solid: true, name: 'lamp post' },
  dumpster: { l: 1.9, w: 1.3, solid: true, name: 'dumpster' },
  bollard: { l: 0.3, w: 0.3, solid: true, name: 'bollard' },
  building: { l: 12, w: 8, solid: true, name: 'building' },
  hedge: { l: 6, w: 0.9, solid: true, name: 'hedge' },
  bench: { l: 1.8, w: 0.55, solid: true, name: 'bench' },
  palm: { l: 0.5, w: 0.5, solid: true, name: 'palm tree' },
  area: { l: 10, w: 6, solid: false, name: 'ground patch' },
  line: { l: 5, w: 0.12, solid: false, name: 'paint line' },
};

export function mapToObstacles(map: MapDef): Obstacle[] {
  const out: Obstacle[] = [];
  for (const o of map.objects) {
    const d = DEFAULT_SIZE[o.kind];
    if (!d.solid) continue;
    let l = o.l, w = o.w, label = d.name;
    if (o.kind === 'car') {
      const sp = getVehicle(o.model || 'sedan');
      l = sp.L; w = sp.W; label = `parked ${sp.name}`;
    }
    out.push({ id: o.id, x: o.x, y: o.y, rot: o.rot, hl: l / 2, hw: w / 2, kind: o.kind, label });
  }
  return out;
}

export function obstacleBox(o: Obstacle): Box { return makeBox(o.x, o.y, o.rot, o.hl, o.hw); }

export function carCenterToRear(spec: VehicleSpec, cx: number, cy: number, rot: number) {
  const k = spec.L / 2 - spec.ro;
  return { x: cx - Math.cos(rot) * k, y: cy - Math.sin(rot) * k, th: rot };
}
export function rearToCarCenter(spec: VehicleSpec, x: number, y: number, th: number) {
  const k = spec.L / 2 - spec.ro;
  return { x: x + Math.cos(th) * k, y: y + Math.sin(th) * k };
}
export function carBox(spec: VehicleSpec, x: number, y: number, th: number, pad = 0): Box {
  const c = rearToCarCenter(spec, x, y, th);
  return makeBox(c.x, c.y, th, spec.L / 2 + pad, spec.W / 2 + pad);
}

export function angDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Euclidean distance transform on a regular grid (chamfer) for fast collision checks. */
export class DistField {
  res: number; ox: number; oy: number; nx: number; ny: number; d: Float32Array;
  constructor(bounds: { w: number; h: number }, obstacles: Obstacle[], res = 0.1) {
    this.res = res;
    this.ox = -bounds.w / 2; this.oy = -bounds.h / 2;
    this.nx = Math.ceil(bounds.w / res); this.ny = Math.ceil(bounds.h / res);
    const { nx, ny } = this;
    const d = new Float32Array(nx * ny).fill(1e6);
    this.d = d;
    for (const o of obstacles) {
      const b = obstacleBox(o);
      const cs = boxCorners(b);
      let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
      for (const [x, y] of cs) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
      const i0 = Math.max(0, Math.floor((minx - this.ox) / res)), i1 = Math.min(nx - 1, Math.ceil((maxx - this.ox) / res));
      const j0 = Math.max(0, Math.floor((miny - this.oy) / res)), j1 = Math.min(ny - 1, Math.ceil((maxy - this.oy) / res));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const px = this.ox + (i + 0.5) * res, py = this.oy + (j + 0.5) * res;
          if (pointBoxDist(px, py, b) <= res * 0.5) d[j * nx + i] = 0;
        }
      }
    }
    for (let i = 0; i < nx; i++) { d[i] = 0; d[(ny - 1) * nx + i] = 0; }
    for (let j = 0; j < ny; j++) { d[j * nx] = 0; d[j * nx + nx - 1] = 0; }
    const S2 = 1.4142;
    for (let j = 1; j < ny; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        let v = d[k];
        v = Math.min(v, d[k - 1] + 1, d[k - nx] + 1, d[k - nx - 1] + S2, d[k - nx + 1] + S2);
        d[k] = v;
      }
    }
    for (let j = ny - 2; j >= 0; j--) {
      for (let i = nx - 2; i >= 1; i--) {
        const k = j * nx + i;
        let v = d[k];
        v = Math.min(v, d[k + 1] + 1, d[k + nx] + 1, d[k + nx + 1] + S2, d[k + nx - 1] + S2);
        d[k] = v;
      }
    }
    for (let k = 0; k < d.length; k++) d[k] *= res;
  }
  dist(x: number, y: number): number {
    const i = ((x - this.ox) / this.res) | 0, j = ((y - this.oy) / this.res) | 0;
    if (x < this.ox || y < this.oy || i >= this.nx || j >= this.ny) return 0;
    return this.d[j * this.nx + i];
  }
}

export interface Footprint { px: Float64Array; py: Float64Array; ix: number[]; ir: number; }
/** Perimeter sample points (local, from rear axle) + a few inscribed circles for the interior. */
export function carFootprint(spec: VehicleSpec): Footprint {
  const xs: number[] = [], ys: number[] = [];
  const x0 = -spec.ro, x1 = spec.L - spec.ro, hw = spec.W / 2;
  const nL = Math.ceil(spec.L / 0.32), nW = Math.ceil(spec.W / 0.32);
  for (let i = 0; i <= nL; i++) {
    const x = x0 + (spec.L * i) / nL;
    xs.push(x, x); ys.push(hw, -hw);
  }
  for (let j = 1; j < nW; j++) {
    const y = -hw + (spec.W * j) / nW;
    xs.push(x0, x1); ys.push(y, y);
  }
  const ix = [x0 + spec.L * 0.2, x0 + spec.L * 0.5, x0 + spec.L * 0.8];
  return { px: Float64Array.from(xs), py: Float64Array.from(ys), ix, ir: hw * 0.85 };
}

export function poseCollides(f: DistField, fp: Footprint, x: number, y: number, th: number, margin: number): boolean {
  const c = Math.cos(th), s = Math.sin(th);
  const px = fp.px, py = fp.py;
  for (let i = 0; i < px.length; i++) {
    if (f.dist(x + px[i] * c - py[i] * s, y + px[i] * s + py[i] * c) < margin) return true;
  }
  for (let i = 0; i < fp.ix.length; i++) {
    if (f.dist(x + fp.ix[i] * c, y + fp.ix[i] * s) < fp.ir) return true;
  }
  return false;
}
