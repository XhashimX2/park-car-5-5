import type { MapDef, MapObj, ObjKind, Surface, ThemeId, TimeId, WeatherId } from './types';
import { getVehicle, PARKED_COLORS } from './vehicles';

const D = Math.PI / 180;
let uid = 0;
let colorIdx = 3;
const nid = () => 'o' + uid++;
const nextColor = () => PARKED_COLORS[colorIdx++ % PARKED_COLORS.length];

function obj(kind: ObjKind, x: number, y: number, rot: number, l: number, w: number, extra: Partial<MapObj> = {}): MapObj {
  return { id: nid(), kind, x, y, rot, l, w, ...extra };
}
function car(model: string, x: number, y: number, rot: number, color?: string): MapObj {
  const s = getVehicle(model);
  return obj('car', x, y, rot, s.L, s.W, { model, color: color || nextColor() });
}
function area(x: number, y: number, l: number, w: number, surface: Surface, rot = 0): MapObj {
  return obj('area', x, y, rot, l, w, { surface });
}
function line(x: number, y: number, rot: number, l: number, w = 0.14, color = '#ffffff'): MapObj {
  return obj('line', x, y, rot, l, w, { color });
}
function building(x: number, y: number, l: number, w: number, h: number, color?: string): MapObj {
  return obj('building', x, y, 0, l, w, { h, color });
}
function curbBetween(x0: number, y0: number, x1: number, y1: number): MapObj {
  return obj('curb', (x0 + x1) / 2, (y0 + y1) / 2, Math.atan2(y1 - y0, x1 - x0), Math.hypot(x1 - x0, y1 - y0), 0.3);
}

const MODELS = ['hatch', 'sedan', 'suv', 'coupe', 'mini', 'sedan', 'hatch', 'van', 'suv'];
let mIdx = 0;
const nextModel = () => MODELS[mIdx++ % MODELS.length];

interface Base {
  id: string; name: string; desc: string; theme: ThemeId; vehicle: string; time: TimeId; weather: WeatherId;
  difficulty: number; par: number; tips: string[];
}

/* ------------------------------------------------------------------ street (parallel) */
interface StreetCfg extends Base {
  gap: number; front?: string; rear?: string; opposite?: { x: number; model: string }[]; fill?: number;
  w?: number; h?: number; roadHalf?: number; start?: { x: number; y: number; rot: number }; slotX?: number; buildings?: boolean;
}
function street(c: StreetCfg): MapDef {
  uid = 0; colorIdx = 3; mIdx = c.difficulty;
  const spec = getVehicle(c.vehicle);
  const W = c.w ?? 76, H = c.h ?? 32, rh = c.roadHalf ?? 6;
  const o: MapObj[] = [];
  const sx = c.slotX ?? 0;
  const sl = spec.L + c.gap;
  o.push(area(0, 0, W, rh * 2, 'asphalt'));
  o.push(area(0, -rh - 2, W, 4, 'sidewalk'));
  o.push(area(0, rh + 2, W, 4, 'sidewalk'));
  for (let x = -W / 2 + 2; x < W / 2; x += 5) o.push(line(x, 0, 0, 2.6, 0.16, '#e8c73a'));
  o.push(obj('curb', 0, -rh - 0.15, 0, W, 0.3));
  o.push(obj('curb', 0, rh + 0.15, 0, W, 0.3));
  // parked cars on the kerb side (south)
  const y = -rh + 0.3 + 0.95;
  const fm = c.front ?? nextModel(), rm = c.rear ?? nextModel();
  const fs = getVehicle(fm), rs = getVehicle(rm);
  let xf = sx + sl / 2 + 0.35 + fs.L / 2;
  let xr = sx - sl / 2 - 0.35 - rs.L / 2;
  o.push(car(fm, xf, -rh + 0.3 + fs.W / 2, 0));
  o.push(car(rm, xr, -rh + 0.3 + rs.W / 2, 0));
  const nFill = c.fill ?? 2;
  for (let i = 0; i < nFill; i++) {
    const m1 = nextModel(), m2 = nextModel();
    const a = getVehicle(m1), b = getVehicle(m2);
    xf += (i === 0 ? fs.L / 2 : getVehicle(MODELS[0]).L / 2) + 0.7 + a.L / 2;
    xf = Math.min(xf, W / 2 - a.L / 2 - 1);
    if (xf > sx + 10) o.push(car(m1, xf, -rh + 0.3 + a.W / 2, 0));
    xr -= (i === 0 ? rs.L / 2 : 2.3) + 0.7 + b.L / 2;
    if (xr < sx - 10 && xr > -W / 2 + b.L / 2 + 1) o.push(car(m2, xr, -rh + 0.3 + b.W / 2, 0));
  }
  void y;
  for (const oc of c.opposite ?? []) {
    const s = getVehicle(oc.model);
    o.push(car(oc.model, oc.x, rh - 0.3 - s.W / 2, Math.PI));
  }
  // slot paint
  const sw = spec.W + 0.5;
  const sy = -rh + 0.3 + spec.W / 2;
  for (const dx of [-sl / 2, sl / 2]) o.push(line(sx + dx, sy, Math.PI / 2, sw, 0.1));
  // dressing
  const theme = c.theme;
  for (let x = -W / 2 + 6; x < W / 2 - 3; x += 14) {
    o.push(obj('tree', x, -rh - 2.6, 0, 0.6, 0.6));
    o.push(obj('tree', x + 7, rh + 2.6, 0, 0.6, 0.6));
  }
  for (let x = -W / 2 + 12; x < W / 2 - 3; x += 24) {
    o.push(obj('lamp', x, -rh - 0.9, 0, 0.35, 0.35));
    o.push(obj('lamp', x + 12, rh + 0.9, 0, 0.35, 0.35));
  }
  if (c.buildings !== false) {
    const by = rh + 4 + (H / 2 - rh - 4) / 2;
    const bd = H / 2 - rh - 4 - 0.2;
    const bh = theme === 'city' ? 26 : 7;
    for (let x = -W / 2 + 8; x < W / 2; x += 16) {
      o.push(building(x, by, 14, bd, bh + ((x * 7) % 9), theme === 'city' ? undefined : undefined));
      o.push(building(x + 0.0, -by, 14, bd, bh + (((x + 5) * 5) % 8)));
    }
  }
  const start = c.start ?? { x: sx - 17, y: -1.6, rot: 0 };
  return {
    id: c.id, name: c.name, desc: c.desc, theme: c.theme, bounds: { w: W, h: H }, vehicle: c.vehicle, start,
    slot: { x: sx, y: sy, rot: 0, w: sw, l: sl, type: 'parallel' }, objects: o, time: c.time, weather: c.weather,
    difficulty: c.difficulty, par: c.par, tips: c.tips,
  };
}

/* ------------------------------------------------------------------ lot (perpendicular / angled) */
interface LotCfg extends Base {
  bays: number; bayW: number; bayL?: number; angle?: number; aisleHalf: number; target: number;
  north: boolean[]; south?: boolean[]; w?: number; h?: number; start?: { x: number; y: number; rot: number };
  pillars?: boolean; garage?: boolean; extras?: MapObj[]; surface?: Surface;
}
function lot(c: LotCfg): MapDef {
  uid = 0; colorIdx = 5; mIdx = c.difficulty + 2;
  const spec = getVehicle(c.vehicle);
  const W = c.w ?? 64, H = c.h ?? 40;
  const a = (c.angle ?? 90) * D;
  const bayL = c.bayL ?? Math.max(5.3, spec.L + 0.9);
  const extent = bayL * Math.sin(a) + c.bayW * Math.cos(a);
  const pitch = c.bayW / Math.sin(a);
  const o: MapObj[] = [];
  o.push(area(0, 0, W, H, c.surface ?? (c.garage ? 'concrete' : 'asphalt')));
  const x0 = -((c.bays - 1) * pitch) / 2;
  const cyN = c.aisleHalf + extent / 2;
  const rowFor = (sign: 1 | -1, occ: boolean[]) => {
    const rot = sign === 1 ? a : -a; // north heads north(-east), south heads south(-west)... mirrored
    const cy = sign * cyN;
    const cxOf = (i: number) => sign === 1 ? x0 + i * pitch : -(x0 + i * pitch);
    for (let i = 0; i <= c.bays; i++) {
      const bx = sign === 1 ? x0 + (i - 0.5) * pitch : -(x0 + (i - 0.5) * pitch);
      o.push(line(bx, cy, rot, bayL, 0.12));
    }
    const hd = [Math.cos(rot), Math.sin(rot)];
    for (let i = 0; i < c.bays; i++) {
      if (!occ[i]) continue;
      const m = nextModel();
      const s = getVehicle(m);
      const sh = bayL / 2 - s.L / 2 - 0.35;
      o.push(car(m, cxOf(i) + hd[0] * sh, cy + hd[1] * sh, rot));
    }
    // back wall / kerb
    const wallY = sign * (c.aisleHalf + extent + 0.25);
    if (c.garage) o.push(obj('wall', 0, wallY + sign * 0.2, 0, W, 0.5, { h: 3 }));
    else {
      o.push(obj('curb', 0, wallY, 0, W, 0.4));
    }
    return { cy, cxOf };
  };
  const nrow = rowFor(1, c.north);
  if (c.south) rowFor(-1, c.south);
  // fill the rest of the lot beyond the rows
  if (!c.garage) {
    const edge = c.aisleHalf + extent + 0.6;
    const rest = H / 2 - edge;
    if (rest > 3) {
      o.push(area(0, edge + rest / 2, W, rest, 'grass'));
      o.push(area(0, -(edge + rest / 2), W, rest, 'grass'));
      for (let x = -W / 2 + 5; x < W / 2 - 2; x += 9) {
        o.push(obj('tree', x, edge + rest / 2, 0, 0.6, 0.6));
        o.push(obj('tree', x + 4, -(edge + rest / 2), 0, 0.6, 0.6));
      }
      o.push(obj('hedge', 0, edge + 0.8, 0, W, 0.9));
      if (c.south) o.push(obj('hedge', 0, -(edge + 0.8), 0, W, 0.9));
    }
  } else {
    const edge = c.aisleHalf + extent + 0.6;
    const rest = H / 2 - edge;
    if (rest > 0.5) {
      o.push(obj('wall', 0, edge + rest / 2, 0, W, rest, { h: 3 }));
      o.push(obj('wall', 0, -(edge + rest / 2), 0, W, rest, { h: 3 }));
    }
  }
  if (c.pillars) {
    for (let i = 3; i < c.bays; i += 3) {
      if (i === c.target || i === c.target + 1) continue;
      const px = x0 + (i - 0.5) * pitch;
      o.push(obj('pillar', px, c.aisleHalf + 0.4, 0, 0.7, 0.7, { h: 3 }));
      o.push(obj('pillar', -px, -(c.aisleHalf + 0.4), 0, 0.7, 0.7, { h: 3 }));
    }
  }
  // lamps down the middle of the aisle edge
  if (!c.garage) for (let x = -W / 2 + 9; x < W / 2 - 4; x += 16) {
    o.push(obj('lamp', x, c.aisleHalf + 0.3, 0, 0.35, 0.35));
  }
  if (c.extras) o.push(...c.extras);
  // slot
  const slotL = spec.L + 0.9;
  const ang = rowDir(a);
  void ang;
  const tx = nrow.cxOf(c.target);
  const sh = bayL / 2 - slotL / 2;
  const slot = { x: tx + Math.cos(a) * sh, y: nrow.cy + Math.sin(a) * sh, rot: a, w: c.bayW, l: slotL, type: (c.angle ?? 90) === 90 ? 'perpendicular' as const : 'angled' as const };
  return {
    id: c.id, name: c.name, desc: c.desc, theme: c.theme, bounds: { w: W, h: H }, vehicle: c.vehicle,
    start: c.start ?? { x: -W / 2 + 10, y: 0, rot: 0 }, slot, objects: o, time: c.time, weather: c.weather,
    difficulty: c.difficulty, par: c.par, tips: c.tips,
  };
}
function rowDir(a: number) { return a; }

/* ------------------------------------------------------------------ old-town niche */
function alley(c: Base & { laneHalf: number; nicheExtra: number; nicheX: number }): MapDef {
  uid = 0; colorIdx = 1; mIdx = 4;
  const spec = getVehicle(c.vehicle);
  const W = 58, H = 30, lh = c.laneHalf;
  const o: MapObj[] = [];
  o.push(area(0, 0, W, H, 'cobble'));
  const nw = spec.W + c.nicheExtra, nd = spec.L + 0.6;
  const nx0 = c.nicheX - nw / 2, nx1 = c.nicheX + nw / 2;
  const bh = 12;
  const northDepth = H / 2 - lh;
  const left = nx0 - -W / 2, right = W / 2 - nx1;
  o.push(building(-W / 2 + left / 2, lh + northDepth / 2, left, northDepth, bh));
  o.push(building(nx1 + right / 2, lh + northDepth / 2, right, northDepth, bh));
  o.push(building(c.nicheX, lh + nd + (northDepth - nd) / 2, nw + 0.2, northDepth - nd, bh));
  o.push(area(c.nicheX, lh + nd / 2, nw, nd, 'concrete'));
  o.push(building(0, -lh - northDepth / 2, W, northDepth, bh));
  // doorway lights & clutter
  o.push(obj('lamp', nx0 - 0.5, lh - 0.3, 0, 0.35, 0.35));
  o.push(obj('lamp', -16, -lh + 0.4, 0, 0.35, 0.35));
  o.push(obj('lamp', 20, -lh + 0.4, 0, 0.35, 0.35));
  o.push(obj('dumpster', -6, -lh + 0.8, 0, 1.9, 1.3));
  o.push(obj('bollard', 14, -lh + 0.3, 0, 0.3, 0.3));
  o.push(obj('bollard', 15.5, -lh + 0.3, 0, 0.3, 0.3));
  o.push(obj('bench', -10, lh - 0.4, 0, 1.8, 0.55));
  o.push(car('mini', 12, -lh + 0.4 + 0.82, 0, '#e0527a'));
  o.push(obj('cone', c.nicheX + 4.5, 0.5, 0, 0.4, 0.4));
  const sy = lh + 0.1 + (nd - 0.1) / 2;
  const slotL = spec.L + 0.5;
  return {
    id: c.id, name: c.name, desc: c.desc, theme: 'alley', bounds: { w: W, h: H }, vehicle: c.vehicle,
    start: { x: -22, y: 0, rot: 0 },
    slot: { x: c.nicheX, y: lh + nd - slotL / 2 - 0.05, rot: Math.PI / 2, w: nw, l: slotL, type: 'perpendicular' },
    objects: o, time: c.time, weather: c.weather, difficulty: c.difficulty, par: c.par, tips: c.tips,
  };
  void sy;
}

/* ------------------------------------------------------------------ city block master */
function cityBlock(c: Base & { gap: number }): MapDef {
  uid = 0; colorIdx = 2; mIdx = 6;
  const spec = getVehicle(c.vehicle);
  const W = 100, H = 70, rh = 6;
  const o: MapObj[] = [];
  const sideX = -22; // vertical street centre
  o.push(area(0, 0, W, H, 'sidewalk'));
  o.push(area(0, 0, W, rh * 2, 'asphalt'));
  o.push(area(sideX, -(H / 4 + rh / 2), rh * 2, H / 2 - rh, 'asphalt'));
  o.push(area(sideX, H / 4 + rh / 2, rh * 2, H / 2 - rh, 'asphalt'));
  for (let x = -W / 2 + 2; x < W / 2; x += 5) if (Math.abs(x - sideX) > 8) o.push(line(x, 0, 0, 2.6, 0.16, '#e8c73a'));
  for (let y = -H / 2 + 2; y < H / 2; y += 5) if (Math.abs(y) > 8) o.push(line(sideX, y, Math.PI / 2, 2.6, 0.16, '#e8c73a'));
  // kerbs
  const sx0 = sideX - rh, sx1 = sideX + rh;
  o.push(curbBetween(-W / 2, -rh - 0.15, sx0, -rh - 0.15));
  o.push(curbBetween(sx1, -rh - 0.15, W / 2, -rh - 0.15));
  o.push(curbBetween(-W / 2, rh + 0.15, sx0, rh + 0.15));
  o.push(curbBetween(sx1, rh + 0.15, W / 2, rh + 0.15));
  o.push(curbBetween(sx0 - 0.15, -rh, sx0 - 0.15, -H / 2));
  o.push(curbBetween(sx1 + 0.15, -rh, sx1 + 0.15, -H / 2));
  o.push(curbBetween(sx0 - 0.15, rh, sx0 - 0.15, H / 2));
  o.push(curbBetween(sx1 + 0.15, rh, sx1 + 0.15, H / 2));
  // buildings
  const bt = rh + 4;
  o.push(building((-W / 2 + sx0 - 4) / 2, -(bt + (H / 2 - bt) / 2), sx0 - 4 + W / 2, H / 2 - bt, 30));
  o.push(building((sx1 + 4 + W / 2) / 2, -(bt + (H / 2 - bt) / 2), W / 2 - sx1 - 4, H / 2 - bt, 24));
  o.push(building((-W / 2 + sx0 - 4) / 2, bt + (H / 2 - bt) / 2, sx0 - 4 + W / 2, H / 2 - bt, 36));
  o.push(building((sx1 + 4 + W / 2) / 2, bt + (H / 2 - bt) / 2, W / 2 - sx1 - 4, H / 2 - bt, 28));
  // parked cars both kerbs
  const slotX = 24, sl = spec.L + c.gap;
  const fm = 'hatch', rm = 'suv';
  const fs = getVehicle(fm), rs = getVehicle(rm);
  o.push(car(fm, slotX + sl / 2 + 0.35 + fs.L / 2, -rh + 0.3 + fs.W / 2, 0));
  o.push(car(rm, slotX - sl / 2 - 0.35 - rs.L / 2, -rh + 0.3 + rs.W / 2, 0));
  let xx = slotX + sl / 2 + 0.35 + fs.L + 0.8;
  for (const m of ['sedan', 'van']) { const s = getVehicle(m); o.push(car(m, xx + s.L / 2, -rh + 0.3 + s.W / 2, 0)); xx += s.L + 0.7; }
  xx = slotX - sl / 2 - 0.35 - rs.L - 0.7;
  for (const m of ['coupe', 'sedan', 'mini']) { const s = getVehicle(m); o.push(car(m, xx - s.L / 2, -rh + 0.3 + s.W / 2, 0)); xx -= s.L + 0.7; }
  xx = 6;
  for (const m of ['sedan', 'hatch', 'suv', 'mini', 'sedan']) { const s = getVehicle(m); o.push(car(m, xx + s.L / 2, rh - 0.3 - s.W / 2, Math.PI)); xx += s.L + 2.2; }
  xx = -4;
  for (const m of ['hatch', 'sedan']) { const s = getVehicle(m); o.push(car(m, xx - s.L / 2, rh - 0.3 - s.W / 2, Math.PI)); xx -= s.L + 1.5; }
  // side street parked cars
  o.push(car('suv', sideX - rh + 0.3 + 0.99, -22, Math.PI / 2));
  o.push(car('sedan', sideX + rh - 0.3 - 0.92, -16, -Math.PI / 2));
  o.push(car('hatch', sideX + rh - 0.3 - 0.9, -26, -Math.PI / 2));
  for (let x = -W / 2 + 6; x < W / 2 - 2; x += 12) {
    if (Math.abs(x - sideX) < 9) continue;
    o.push(obj('tree', x, -rh - 2.5, 0, 0.6, 0.6));
    o.push(obj('lamp', x + 6, rh + 0.9, 0, 0.35, 0.35));
  }
  for (let y = -H / 2 + 8; y < -rh - 4; y += 16) o.push(obj('lamp', sideX + rh + 0.9, y, 0, 0.35, 0.35));
  o.push(obj('cone', sideX + 3, -12, 0, 0.4, 0.4));
  o.push(obj('cone', sideX + 3, -12 + 1, 0, 0.4, 0.4));
  const sy = -rh + 0.3 + spec.W / 2;
  const sw = spec.W + 0.5;
  for (const dx of [-sl / 2, sl / 2]) o.push(line(slotX + dx, sy, Math.PI / 2, sw, 0.1));
  return {
    id: c.id, name: c.name, desc: c.desc, theme: 'city', bounds: { w: W, h: H }, vehicle: c.vehicle,
    start: { x: sideX + 2.2, y: -H / 2 + 8, rot: Math.PI / 2 }, slot: { x: slotX, y: sy, rot: 0, w: sw, l: sl, type: 'parallel' },
    objects: o, time: c.time, weather: c.weather, difficulty: c.difficulty, par: c.par, tips: c.tips,
  };
}

/* ------------------------------------------------------------------ proving ground (free drive) */
function proving(): MapDef {
  uid = 0; colorIdx = 4; mIdx = 3;
  const W = 120, H = 84;
  const o: MapObj[] = [];
  o.push(area(0, 0, W, H, 'asphalt'));
  o.push(area(-38, -22, 34, 24, 'concrete'));
  // slalom
  for (let i = 0; i < 9; i++) o.push(obj('cone', -45 + i * 7, i % 2 ? 9 : 13, 0, 0.4, 0.4));
  // bay rows
  for (let i = 0; i <= 12; i++) o.push(line(8 + i * 2.6, 32, Math.PI / 2, 5.4, 0.12));
  for (let i = 0; i < 12; i++) if (i % 3 !== 1) o.push(car(nextModel(), 9.3 + i * 2.6, 32 + 0.1, Math.PI / 2));
  o.push(obj('curb', 25, 35.2, 0, 34, 0.4));
  // parallel curb with gaps
  o.push(obj('curb', 30, -33.15, 0, 56, 0.3));
  o.push(area(30, -35.5, 56, 4.5, 'sidewalk'));
  o.push(car('sedan', 14, -32 + 0.3 + 0.1, 0));
  o.push(car('suv', 40, -32 + 0.2, 0));
  o.push(car('hatch', 50, -32 + 0.2, 0));
  // barrier chicane
  for (let i = 0; i < 5; i++) o.push(obj('barrier', -10 + i * 6, -8 + (i % 2) * 6, 0, 2.4, 0.6));
  // pillars & dumpsters
  for (let i = 0; i < 4; i++) o.push(obj('pillar', -40 + i * 6, -22, 0, 0.7, 0.7, { h: 3 }));
  o.push(obj('dumpster', -50, 30, 0.3, 1.9, 1.3));
  o.push(obj('bench', -30, 28, 0, 1.8, 0.55));
  for (let x = -56; x <= 56; x += 14) {
    o.push(obj('lamp', x, 40, 0, 0.35, 0.35));
    o.push(obj('lamp', x, -40, 0, 0.35, 0.35));
  }
  for (let x = -54; x <= 54; x += 9) o.push(obj('tree', x, -41.2, 0, 0.6, 0.6));
  return {
    id: 'free', name: 'Proving Ground', desc: 'Open driving area with slalom, bays, a kerb and a chicane. No objective - practise freely or ask the AI coach to demo any manoeuvre.',
    theme: 'proving', bounds: { w: W, h: H }, vehicle: 'sedan', start: { x: -50, y: 0, rot: 0 }, slot: null, objects: o,
    time: 'noon', weather: 'clear', difficulty: 1, par: 0, tips: ['Use the AI Coach panel and tap "Plan from here" after placing the car anywhere.', 'Try the slalom to learn how the steering responds.'],
  };
}

const T = (n: number) => Array.from({ length: n }, () => true);
function occ(n: number, empty: number[]): boolean[] { const a = T(n); for (const e of empty) a[e] = false; return a; }

export const LEVELS: MapDef[] = [
  lot({
    id: 'l1', name: 'First Steps', desc: 'A wide, empty car park. Learn the controls and park straight into the marked bay.', theme: 'lot', vehicle: 'hatch', time: 'noon', weather: 'clear',
    difficulty: 1, par: 90, tips: ['Gas and brake are on the right. Choose D to drive forward and R to reverse.', 'Steer first, then roll. Slow is smooth.', 'Tap the camera button to see the car from above, behind or from the driver seat.'],
    bays: 9, bayW: 3.0, aisleHalf: 6, target: 4, north: occ(9, [0, 1, 2, 3, 4, 5, 6, 7, 8]), w: 60, h: 36, start: { x: -20, y: -1, rot: 0 },
    extras: [obj('cone', 12, -8, 0, 0.4, 0.4), obj('cone', 14, -8, 0, 0.4, 0.4)],
  }),
  street({
    id: 'l2', name: 'Quiet Street', desc: 'Parallel parking at the kerb with a generous gap. Slide in backwards next to the pavement.', theme: 'suburb', vehicle: 'hatch', time: 'noon', weather: 'clear',
    difficulty: 1, par: 120, gap: 4.0, front: 'sedan', rear: 'hatch', tips: ['Pull up level with the front car, about a metre away.', 'Reverse with the wheel full right until about 45 degrees, then full left.', 'Use the right mirror to watch the kerb.'],
  }),
  lot({
    id: 'l3', name: 'Mall Squeeze', desc: 'The classic: reverse or nose into a bay between two parked cars at the mall.', theme: 'lot', vehicle: 'sedan', time: 'dusk', weather: 'clear',
    difficulty: 2, par: 120, tips: ['Swing wide before turning in, so the front does not clip the next car.', 'Check both side mirrors for the lines.'],
    bays: 9, bayW: 2.6, aisleHalf: 3.6, target: 4, north: occ(9, [4, 7]), south: occ(9, [1, 5, 6]), w: 62, h: 40, pillars: false, start: { x: -22, y: -0.6, rot: 0 },
  }),
  street({
    id: 'l4', name: 'Sunday Parallel', desc: 'A proper parallel parking spot in a residential street with cars on the other side too.', theme: 'suburb', vehicle: 'sedan', time: 'sunset', weather: 'clear',
    difficulty: 2, par: 140, gap: 2.6, front: 'suv', rear: 'hatch', opposite: [{ x: -8, model: 'sedan' }, { x: 6, model: 'hatch' }, { x: 16, model: 'suv' }],
    tips: ['Your sedan needs roughly 1.5 car lengths. This gap is enough with the right technique.', 'Straighten up before the final nudge forward.'],
  }),
  lot({
    id: 'l5', name: 'Harbour Angles', desc: 'Angled bays along the sea front. Swing in at the right angle and finish centred.', theme: 'seaside', vehicle: 'hatch', time: 'sunset', weather: 'clear',
    difficulty: 2, par: 120, tips: ['Angled bays are entered nose-first at a shallow angle - or reversed in.', 'Aim the car at the middle of the bay.'],
    bays: 9, bayW: 2.6, angle: 60, aisleHalf: 4.0, target: 5, north: occ(9, [5, 1]), south: occ(9, [0, 2, 3, 7]), w: 62, h: 40, surface: 'paver', start: { x: -22, y: -0.8, rot: 0 },
  }),
  street({
    id: 'l6', name: 'Downtown Tight', desc: 'A narrow gap in a busy downtown street. A sport coupe, little room, every centimetre counts.', theme: 'city', vehicle: 'coupe', time: 'dusk', weather: 'clear',
    difficulty: 3, par: 160, gap: 1.9, front: 'suv', rear: 'sedan', opposite: [{ x: -12, model: 'suv' }, { x: -5, model: 'sedan' }, { x: 3, model: 'van' }, { x: 12, model: 'hatch' }],
    tips: ['Wide coupe: mirrors matter. Tilt the right mirror down to see the kerb.', 'Several short moves beat one big scrape.'],
  }),
  lot({
    id: 'l7', name: 'Underground Level -2', desc: 'A dim underground garage full of pillars. Find the free bay and park a big SUV.', theme: 'garage', vehicle: 'suv', time: 'night', weather: 'clear',
    difficulty: 3, par: 170, tips: ['Pillars hide behind your mirrors - use the parking sensors.', 'Light is poor: rely on the headlights and rear sensors.'],
    bays: 12, bayW: 2.8, aisleHalf: 4.0, target: 9, north: occ(12, [9]), south: occ(12, [0, 3, 4, 8, 10]), w: 64, h: 34, garage: true, pillars: true, start: { x: -25, y: -0.2, rot: 0 },
  }),
  alley({
    id: 'l8', name: 'Old Town Niche', desc: 'Tuck a little city car into a stone garage niche down a narrow cobbled lane.', theme: 'alley', vehicle: 'mini', time: 'night', weather: 'clear',
    difficulty: 4, par: 160, laneHalf: 3.2, nicheExtra: 1.0, nicheX: 6, tips: ['The lane is narrow - swing out to the far wall, then turn in with full lock.', 'Mini wheels turn very sharply - use it.'],
  }),
  street({
    id: 'l9', name: 'Pickup Problems', desc: 'A 5.9 m pickup in a rainy evening street. Long vehicle, long gap, and no room for mistakes.', theme: 'city', vehicle: 'pickup', time: 'sunset', weather: 'rain',
    difficulty: 4, par: 200, gap: 2.0, front: 'sedan', rear: 'suv', opposite: [{ x: -14, model: 'sedan' }, { x: -4, model: 'hatch' }, { x: 8, model: 'sedan' }, { x: 18, model: 'suv' }],
    tips: ['The long wheelbase swings the rear a long way - start further out.', 'Wet roads: take it easy on the pedals.'],
  }),
  cityBlock({
    id: 'l10', name: 'City Block Master', desc: 'Find your way through the city to the free kerb space on the main road, then parallel park in the rain at night.', theme: 'city', vehicle: 'sedan', time: 'night', weather: 'rain',
    difficulty: 5, par: 240, gap: 1.8, tips: ['Follow the highlighted bay marks on the right-hand kerb of the main street.', 'Use the top view to see the whole situation, the driver view to practise mirrors.'],
  }),
];

export const FREE_MAP: MapDef = proving();

export function newCustomMap(): MapDef {
  uid = 1000; colorIdx = 2;
  const sp = getVehicle('hatch');
  const o: MapObj[] = [area(0, 0, 60, 36, 'asphalt')];
  o.push(car('sedan', -3.4, 7.5, Math.PI / 2, '#b9bcc4'));
  o.push(car('suv', 3.4, 7.5, Math.PI / 2, '#232b38'));
  o.push(obj('curb', 0, 11, 0, 60, 0.4));
  return {
    id: 'custom-' + Date.now().toString(36), name: 'My Map', desc: 'Custom map', theme: 'lot', bounds: { w: 60, h: 36 }, vehicle: sp.id,
    start: { x: -15, y: -2, rot: 0 }, slot: { x: 0, y: 7.5, rot: Math.PI / 2, w: 2.6, l: 5.2, type: 'perpendicular' }, objects: o,
    time: 'noon', weather: 'clear', difficulty: 2, par: 120, tips: [], custom: true,
  };
}
