import type { PathPt, Pose, VehicleSpec } from './types';
import { DistField, Footprint, angDiff, carFootprint, poseCollides } from './geometry';

const TWO_PI = Math.PI * 2;
const mod2pi = (a: number) => { const r = a % TWO_PI; return r < 0 ? r + TWO_PI : r; };

export type DubinsWord = 'LSL' | 'RSR' | 'LSR' | 'RSL' | 'RLR' | 'LRL';
export interface DubinsPath { word: DubinsWord; t: number; p: number; q: number; len: number; x0: number; y0: number; th0: number; rho: number; }

function segEnd(x: number, y: number, th: number, type: string, len: number): [number, number, number] {
  if (type === 'L') return [x + Math.sin(th + len) - Math.sin(th), y - Math.cos(th + len) + Math.cos(th), th + len];
  if (type === 'R') return [x - Math.sin(th - len) + Math.sin(th), y + Math.cos(th - len) - Math.cos(th), th - len];
  return [x + Math.cos(th) * len, y + Math.sin(th) * len, th];
}

function dubinsCands(x0: number, y0: number, th0: number, x1: number, y1: number, th1: number, rho: number): [DubinsWord, number, number, number][] {
  const dx = x1 - x0, dy = y1 - y0;
  const D = Math.hypot(dx, dy), d = D / rho;
  const theta = mod2pi(Math.atan2(dy, dx));
  const alpha = mod2pi(th0 - theta), beta = mod2pi(th1 - theta);
  const sa = Math.sin(alpha), sb = Math.sin(beta), ca = Math.cos(alpha), cb = Math.cos(beta), cab = Math.cos(alpha - beta);
  const cands: [DubinsWord, number, number, number][] = [];
  let p2: number;
  // LSL
  p2 = 2 + d * d - 2 * cab + 2 * d * (sa - sb);
  if (p2 >= 0) { const t1 = Math.atan2(cb - ca, d + sa - sb); cands.push(['LSL', mod2pi(t1 - alpha), Math.sqrt(p2), mod2pi(beta - t1)]); }
  // RSR
  p2 = 2 + d * d - 2 * cab + 2 * d * (sb - sa);
  if (p2 >= 0) { const t1 = Math.atan2(ca - cb, d - sa + sb); cands.push(['RSR', mod2pi(alpha - t1), Math.sqrt(p2), mod2pi(-beta + t1)]); }
  // LSR
  p2 = -2 + d * d + 2 * cab + 2 * d * (sa + sb);
  if (p2 >= 0) { const p = Math.sqrt(p2); const t0 = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, p); cands.push(['LSR', mod2pi(-alpha + t0), p, mod2pi(-mod2pi(beta) + t0)]); }
  // RSL
  p2 = -2 + d * d + 2 * cab - 2 * d * (sa + sb);
  if (p2 >= 0) { const p = Math.sqrt(p2); const t0 = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, p); cands.push(['RSL', mod2pi(alpha - t0), p, mod2pi(beta - t0)]); }
  // RLR
  let t0 = (6 - d * d + 2 * cab + 2 * d * (sa - sb)) / 8;
  if (Math.abs(t0) <= 1) {
    const phi = Math.atan2(ca - cb, d - sa + sb);
    const p = mod2pi(TWO_PI - Math.acos(t0));
    const t = mod2pi(alpha - phi + mod2pi(p / 2));
    cands.push(['RLR', t, p, mod2pi(alpha - beta - t + mod2pi(p))]);
  }
  // LRL
  t0 = (6 - d * d + 2 * cab + 2 * d * (sb - sa)) / 8;
  if (Math.abs(t0) <= 1) {
    const phi = Math.atan2(ca - cb, d + sa - sb);
    const p = mod2pi(TWO_PI - Math.acos(t0));
    const t = mod2pi(-alpha - phi + p / 2);
    cands.push(['LRL', t, p, mod2pi(mod2pi(beta) - alpha - t + mod2pi(p))]);
  }
  return cands;
}

export function dubinsMinLen(x0: number, y0: number, th0: number, x1: number, y1: number, th1: number, rho: number): number {
  let m = 1e9;
  for (const c of dubinsCands(x0, y0, th0, x1, y1, th1, rho)) { const l = c[1] + c[2] + c[3]; if (l < m) m = l; }
  return m * rho;
}

export function dubinsAll(x0: number, y0: number, th0: number, x1: number, y1: number, th1: number, rho: number): DubinsPath[] {
  const out: DubinsPath[] = [];
  const th0n = th0;
  for (const [word, t, p, q] of dubinsCands(x0, y0, th0, x1, y1, th1, rho)) {
    // verify endpoint (guards against any formula slip)
    let x = 0, y = 0, th = th0n;
    const ls = [t, p, q];
    for (let i = 0; i < 3; i++) { [x, y, th] = segEnd(x, y, th, word[i], ls[i]); }
    const ex = x0 + x * rho, ey = y0 + y * rho;
    if (Math.hypot(ex - x1, ey - y1) < 1e-3 * Math.max(1, rho) && Math.abs(angDiff(th, th1)) < 1e-3) {
      out.push({ word, t, p, q, len: (t + p + q) * rho, x0, y0, th0, rho });
    }
  }
  out.sort((a, b) => a.len - b.len);
  return out;
}

export interface Sample { x: number; y: number; th: number; k: number; } // k: +1 left, -1 right, 0 straight
export function dubinsSample(path: DubinsPath, step: number): Sample[] {
  const out: Sample[] = [];
  const rho = path.rho;
  let x = 0, y = 0, th = path.th0;
  const ls = [path.t, path.p, path.q];
  out.push({ x: path.x0, y: path.y0, th, k: path.word[0] === 'L' ? 1 : path.word[0] === 'R' ? -1 : 0 });
  for (let i = 0; i < 3; i++) {
    const type = path.word[i];
    const k = type === 'L' ? 1 : type === 'R' ? -1 : 0;
    const total = ls[i] * rho;
    const n = Math.max(1, Math.ceil(total / step));
    for (let j = 1; j <= n; j++) {
      const [ex, ey, eth] = segEnd(x, y, th, type, (ls[i] * j) / n);
      out.push({ x: path.x0 + ex * rho, y: path.y0 + ey * rho, th: eth, k });
    }
    [x, y, th] = segEnd(x, y, th, type, ls[i]);
  }
  return out;
}

class Heap<T> {
  keys: number[] = []; vals: T[] = [];
  get size() { return this.keys.length; }
  push(k: number, v: T) {
    const K = this.keys, V = this.vals;
    let i = K.length; K.push(k); V.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= k) break;
      K[i] = K[p]; V[i] = V[p]; i = p;
    }
    K[i] = k; V[i] = v;
  }
  pop(): T {
    const K = this.keys, V = this.vals;
    const top = V[0];
    const lk = K.pop()!, lv = V.pop()!;
    const n = K.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && K[c + 1] < K[c]) c++;
        if (K[c] >= lk) break;
        K[i] = K[c]; V[i] = V[c]; i = c;
      }
      K[i] = lk; V[i] = lv;
    }
    return top;
  }
  peekKey() { return this.keys[0]; }
}

interface Node {
  x: number; y: number; th: number; dir: number; sf: number; g: number; parent: Node | null; seg: number[]; closed: boolean;
}

export interface PlanProblem {
  spec: VehicleSpec;
  field: DistField;
  start: Pose;
  goals: Pose[];
  margin?: number;
  /** search from the goals towards `start`, then flip the result (much better for tight bays) */
  backward?: boolean;
}

export interface PlanResult {
  ok: boolean;
  path: PathPt[];
  expansions: number;
  timeMs: number;
  reason?: string;
  cost: number;
}

const XY_RES = 0.3;
const W_H = 1.25;
const TH_BINS = 72;

export class Planner {
  spec: VehicleSpec; field: DistField; fp: Footprint; margin: number;
  start: Pose; goals: Pose[]; roots: Pose[]; backward: boolean;
  deltaP: number; rho: number;
  open = new Heap<Node>();
  best = new Map<number, number>();
  nx: number; ny: number;
  h2d: Float64Array; hnx: number; hny: number; hres = 0.3;
  expansions = 0;
  t0 = performance.now();
  bestSol: { cost: number; node: Node; samples: { x: number; y: number; th: number; k: number }[]; dir: 1 | -1 } | null = null;
  solFoundAt = -1;
  done = false;
  result: PlanResult | null = null;
  maxExp: number;
  maxTime: number;
  counter = 0;

  constructor(p: PlanProblem, maxExp = 260000, maxTime = 25000) {
    this.spec = p.spec; this.field = p.field; this.fp = carFootprint(p.spec);
    this.margin = p.margin ?? 0.08;
    this.backward = !!p.backward;
    this.start = p.start; this.goals = this.backward ? [p.start] : p.goals;
    this.roots = this.backward ? p.goals : [p.start];
    this.deltaP = (p.spec.maxSteer * Math.PI / 180) * 0.92;
    this.rho = p.spec.wb / Math.tan(this.deltaP);
    this.nx = Math.ceil((p.field.nx * p.field.res) / XY_RES) + 1;
    this.ny = Math.ceil((p.field.ny * p.field.res) / XY_RES) + 1;
    this.maxExp = maxExp; this.maxTime = maxTime;
    this.hnx = Math.ceil((p.field.nx * p.field.res) / this.hres);
    this.hny = Math.ceil((p.field.ny * p.field.res) / this.hres);
    this.h2d = new Float64Array(this.hnx * this.hny).fill(1e6);
    this.buildHeuristic();
    for (const r of this.roots) {
      const root: Node = { x: r.x, y: r.y, th: r.th, dir: 0, sf: 0, g: 0, parent: null, seg: [], closed: false };
      this.open.push(this.hCost(root), root);
      this.best.set(this.keyOf(root), 0);
      this.tryAnalytic(root);
    }
  }

  keyOf(n: { x: number; y: number; th: number; dir: number }): number {
    const ix = Math.floor((n.x - this.field.ox) / XY_RES), iy = Math.floor((n.y - this.field.oy) / XY_RES);
    let ith = Math.round(mod2pi(n.th) / (TWO_PI / TH_BINS)); if (ith >= TH_BINS) ith = 0;
    return ((ix * this.ny + iy) * TH_BINS + ith) * 3 + (n.dir + 1);
  }

  buildHeuristic() {
    const { hnx, hny, hres, field, h2d } = this;
    const thresh = this.spec.W / 2 - 0.12;
    const heap = new Heap<number>();
    for (const g of this.goals) {
      const i = Math.floor((g.x - field.ox) / hres), j = Math.floor((g.y - field.oy) / hres);
      if (i < 0 || j < 0 || i >= hnx || j >= hny) continue;
      h2d[j * hnx + i] = 0; heap.push(0, j * hnx + i);
    }
    const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (heap.size) {
      const c = heap.pop();
      const cj = Math.floor(c / hnx), ci = c - cj * hnx;
      const cv = h2d[c];
      for (const [di, dj, w] of nb) {
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= hnx || nj >= hny) continue;
        const wx = field.ox + (ni + 0.5) * hres, wy = field.oy + (nj + 0.5) * hres;
        if (field.dist(wx, wy) < thresh) continue;
        const nv = cv + w * hres;
        const k = nj * hnx + ni;
        if (nv < h2d[k] - 1e-6) { h2d[k] = nv; heap.push(nv, k); }
      }
    }
  }

  hCost(n: Node): number {
    const i = Math.floor((n.x - this.field.ox) / this.hres), j = Math.floor((n.y - this.field.oy) / this.hres);
    let h = 1e4;
    if (i >= 0 && j >= 0 && i < this.hnx && j < this.hny) h = this.h2d[j * this.hnx + i];
    let e = 1e9;
    for (const g of this.goals) {
      const d = Math.hypot(g.x - n.x, g.y - n.y);
      if (d < 30) {
        const a = dubinsMinLen(n.x, n.y, n.th, g.x, g.y, g.th, this.rho);
        const b = dubinsMinLen(g.x, g.y, g.th, n.x, n.y, n.th, this.rho) * 1.35;
        e = Math.min(e, Math.min(a, b));
      } else e = Math.min(e, d);
    }
    const hh = Math.max(h, e);
    return n.g + (W_H + Math.min(1.2, hh / 50)) * hh;
  }

  pathFree(samples: { x: number; y: number; th: number }[], stride: number): boolean {
    for (let i = 0; i < samples.length; i += stride) {
      const s = samples[i];
      if (poseCollides(this.field, this.fp, s.x, s.y, s.th, this.margin)) return false;
    }
    const l = samples[samples.length - 1];
    return !poseCollides(this.field, this.fp, l.x, l.y, l.th, this.margin);
  }

  tryAnalytic(n: Node) {
    const rho = this.rho;
    let bestLocal: { cost: number; samples: Sample[]; dir: 1 | -1 } | null = null;
    for (const g of this.goals) {
      const fwd = dubinsAll(n.x, n.y, n.th, g.x, g.y, g.th, rho);
      for (const dp of fwd) {
        const cost = n.g + dp.len + (n.dir === -1 ? 5 : 0);
        if (this.bestSol && cost >= this.bestSol.cost) break;
        if (bestLocal && cost >= bestLocal.cost) break;
        const smp = dubinsSample(dp, 0.2);
        if (this.pathFree(smp, 2)) { bestLocal = { cost, samples: smp, dir: 1 }; break; }
      }
      const rev = dubinsAll(g.x, g.y, g.th, n.x, n.y, n.th, rho);
      for (const dp of rev) {
        const cost = n.g + dp.len * 1.35 + (n.dir === 1 ? 5 : 0);
        if (this.bestSol && cost >= this.bestSol.cost) break;
        if (bestLocal && cost >= bestLocal.cost) break;
        const smp = dubinsSample(dp, 0.2);
        if (this.pathFree(smp, 2)) { bestLocal = { cost, samples: smp.reverse(), dir: -1 }; break; }
      }
    }
    if (bestLocal) {
      this.bestSol = { cost: bestLocal.cost, node: n, samples: bestLocal.samples, dir: bestLocal.dir };
      if (this.solFoundAt < 0) this.solFoundAt = this.expansions;
    }
  }

  run(budgetMs: number): boolean {
    if (this.done) return true;
    const tEnd = performance.now() + budgetMs;
    while (this.open.size > 0) {
      if ((this.counter++ & 63) === 0 && performance.now() > tEnd) return false;
      if (this.bestSol && (this.expansions - this.solFoundAt > 1500 || this.open.peekKey() >= this.bestSol.cost)) break;
      if (this.expansions > this.maxExp || performance.now() - this.t0 > this.maxTime) break;
      const n = this.open.pop();
      if (n.closed) continue;
      n.closed = true;
      this.expansions++;
      // analytic expansion toward the goal
      let e = 1e9;
      for (const g of this.goals) e = Math.min(e, Math.hypot(g.x - n.x, g.y - n.y));
      if (e < 5 || (e < 16 && this.expansions % 3 === 0) || this.expansions % 10 === 0) this.tryAnalytic(n);
      this.expand(n);
    }
    this.finish();
    return true;
  }

  expand(n: Node) {
    const ds = 0.7, nsub = 4, sub = ds / nsub;
    for (const dir of [1, -1]) {
      for (const sf of [-1, -0.5, 0, 0.5, 1]) {
        const steer = sf * this.deltaP;
        const tk = Math.tan(steer) / this.spec.wb;
        let x = n.x, y = n.y, th = n.th;
        const seg: number[] = [];
        let ok = true;
        for (let i = 0; i < nsub; i++) {
          x += dir * sub * Math.cos(th); y += dir * sub * Math.sin(th); th += dir * sub * tk;
          if (poseCollides(this.field, this.fp, x, y, th, this.margin)) { ok = false; break; }
          seg.push(x, y, th);
        }
        if (!ok) continue;
        const g = n.g + ds * (dir > 0 ? 1 : 1.35) + (n.dir !== 0 && n.dir !== dir ? 5 : 0) + Math.abs(sf) * 0.15 + Math.abs(sf - n.sf) * 0.6;
        const nn: Node = { x, y, th, dir, sf, g, parent: n, seg, closed: false };
        const key = this.keyOf(nn);
        const old = this.best.get(key);
        if (old !== undefined && old <= g - 1e-6) continue;
        this.best.set(key, g);
        this.open.push(this.hCost(nn), nn);
      }
    }
  }

  finish() {
    this.done = true;
    const timeMs = performance.now() - this.t0;
    if (!this.bestSol) {
      this.result = { ok: false, path: [], expansions: this.expansions, timeMs, reason: 'No collision-free route found within the search limits.', cost: 0 };
      return;
    }
    const chain: Node[] = [];
    for (let n: Node | null = this.bestSol.node; n; n = n.parent) chain.push(n);
    chain.reverse();
    const raw: { x: number; y: number; th: number; dir: 1 | -1; steer: number }[] = [];
    for (const n of chain) {
      if (!n.parent) continue;
      const steer = n.sf * this.deltaP;
      for (let i = 0; i < n.seg.length; i += 3) raw.push({ x: n.seg[i], y: n.seg[i + 1], th: n.seg[i + 2], dir: n.dir as 1 | -1, steer });
    }
    const dk = Math.atan(this.spec.wb / this.rho);
    const sol = this.bestSol;
    for (let i = 1; i < sol.samples.length; i++) {
      const s = sol.samples[i];
      raw.push({ x: s.x, y: s.y, th: s.th, dir: sol.dir, steer: s.k * dk });
    }
    const path: PathPt[] = [];
    const r0 = chain[0];
    path.push({ x: r0.x, y: r0.y, th: r0.th, dir: (raw[0]?.dir ?? 1) as 1 | -1, steer: raw[0]?.steer ?? 0, s: 0 });
    let s = 0;
    for (const r of raw) {
      const p = path[path.length - 1];
      const d = Math.hypot(r.x - p.x, r.y - p.y);
      if (d < 0.02) { p.dir = p.dir; continue; }
      s += d;
      path.push({ x: r.x, y: r.y, th: r.th, dir: r.dir, steer: r.steer, s });
    }
    if (path.length > 1) { path[0].dir = path[1].dir; path[0].steer = path[1].steer; }
    let out = path;
    if (this.backward) {
      const n = path.length;
      out = [];
      let acc = 0;
      for (let k = 0; k < n; k++) {
        const o = path[n - 1 - k];
        const nx = path[n - k] ?? path[1];
        if (k > 0) acc += Math.hypot(o.x - out[k - 1].x, o.y - out[k - 1].y);
        out.push({ x: o.x, y: o.y, th: o.th, dir: (-nx.dir) as 1 | -1, steer: nx.steer, s: acc });
      }
      if (out.length > 1) { out[0].dir = out[1].dir; out[0].steer = out[1].steer; }
    }
    this.result = { ok: out.length > 1, path: out, expansions: this.expansions, timeMs, cost: sol.cost };
  }
}

export function goalPoses(spec: VehicleSpec, slot: { x: number; y: number; rot: number }, bothWays: boolean): Pose[] {
  const k = spec.L / 2 - spec.ro;
  const mk = (th: number): Pose => ({ x: slot.x - Math.cos(th) * k, y: slot.y - Math.sin(th) * k, th });
  const a = mk(slot.rot);
  return bothWays ? [a, mk(slot.rot + Math.PI)] : [a];
}
