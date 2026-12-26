import type { MapDef, Obstacle, PathPt, VehicleSpec } from './types';
import { angDiff, boxCorners, carBox, obstacleBox, pointBoxDist } from './geometry';
import { minRadius } from './vehicles';
import { dubinsAll, dubinsSample } from './planner';
import { DistField, carFootprint, poseCollides } from './geometry';

export interface Maneuver {
  idx: number; dir: 1 | -1; i0: number; i1: number; s0: number; s1: number; len: number;
  dTheta: number; maxSteer: number; minClear: number; clearWhere: string; clearObs: string;
  title: string; how: string; why: string; angleStart: number; angleEnd: number;
}
export interface PlanReport {
  maneuvers: Maneuver[]; total: number; summary: string; directNote: string; stats: { len: number; moves: number; minClear: number; expansions: number; ms: number; reverse: number };
}

const deg = (r: number) => (r * 180) / Math.PI;
const cm = (m: number) => `${Math.round(m * 100)} cm`;

export function labelFor(o: Obstacle, map: MapDef): string {
  const s = map.slot;
  const base = o.label;
  if (!s) return `the ${base}`;
  const dx = o.x - s.x, dy = o.y - s.y;
  const c = Math.cos(s.rot), sn = Math.sin(s.rot);
  const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
  if (o.kind === 'curb' && s.type === 'parallel') return 'the kerb';
  if (o.kind === 'car' || o.kind === 'pillar' || o.kind === 'cone' || o.kind === 'bollard') {
    if (s.type === 'parallel') {
      if (lx > s.l / 2 - 0.5) return `the ${base} ahead of the space`;
      if (lx < -s.l / 2 + 0.5) return `the ${base} behind the space`;
      return `the ${base} across the road`;
    }
    if (Math.abs(ly) > s.w / 2 && Math.abs(lx) < s.l) return `the ${base} on the ${ly > 0 ? 'left' : 'right'} of the bay`;
    return `the ${base} in the opposite row`;
  }
  return `the ${base}`;
}

function cornerName(lx: number, ly: number, spec: VehicleSpec): string {
  const fx = lx > spec.L * 0.18 ? 'front' : lx < -spec.L * 0.18 ? 'rear' : '';
  const fy = ly > spec.W * 0.18 ? 'left' : ly < -spec.W * 0.18 ? 'right' : '';
  if (fx && fy) return `${fx}-${fy} corner`;
  if (fx) return `${fx} bumper`;
  if (fy) return `${fy} side`;
  return 'body';
}

export function clearanceAt(spec: VehicleSpec, obstacles: Obstacle[], map: MapDef, x: number, y: number, th: number) {
  const b = carBox(spec, x, y, th);
  const cs = boxCorners(b);
  const pts: [number, number][] = [];
  for (let i = 0; i < 4; i++) {
    const a = cs[i], c = cs[(i + 1) % 4];
    for (let k = 0; k < 5; k++) pts.push([a[0] + ((c[0] - a[0]) * k) / 5, a[1] + ((c[1] - a[1]) * k) / 5]);
  }
  let best = 99, where = '', obs = '';
  for (const o of obstacles) {
    const ob = obstacleBox(o);
    if (Math.hypot(o.x - b.x, o.y - b.y) > 14 + Math.max(o.hl, o.hw)) continue;
    for (const p of pts) {
      const d = pointBoxDist(p[0], p[1], ob);
      if (d < best) {
        best = d;
        const dx = p[0] - b.x, dy = p[1] - b.y;
        const lx = dx * Math.cos(th) + dy * Math.sin(th), ly = -dx * Math.sin(th) + dy * Math.cos(th);
        where = cornerName(lx, ly, spec);
        obs = labelFor(o, map);
      }
    }
  }
  return { d: best, where, obs };
}

function steerWord(f: number): string {
  const a = Math.abs(f);
  if (a < 0.1) return 'straight';
  const side = f > 0 ? 'left' : 'right';
  if (a < 0.45) return `slightly ${side}`;
  if (a < 0.85) return `half ${side}`;
  return `full ${side}`;
}

export function analyzePlan(spec: VehicleSpec, map: MapDef, obstacles: Obstacle[], path: PathPt[], meta: { expansions: number; ms: number }, direct: string): PlanReport {
  const maxS = (spec.maxSteer * Math.PI) / 180;
  const man: Maneuver[] = [];
  const slotAxis = map.slot ? map.slot.rot : 0;
  const axisA = (th: number) => { let d = Math.abs(deg(angDiff(th, slotAxis))); if (d > 90) d = 180 - d; return d; };
  const pushSeg = (a0: number, a1: number) => {
    if (a1 <= a0) return;
    man.push({ idx: man.length, dir: path[a0 + 1].dir, i0: a0, i1: a1, s0: path[a0].s, s1: path[a1].s, len: path[a1].s - path[a0].s, dTheta: 0, maxSteer: 0, minClear: 99, clearWhere: '', clearObs: '', title: '', how: '', why: '', angleStart: 0, angleEnd: 0 });
  };
  let segStart = 0;
  for (let i = 1; i < path.length; i++) {
    if (path[i].dir !== path[i - 1].dir && i - 1 > segStart) { pushSeg(segStart, i - 1); segStart = i - 1; }
  }
  pushSeg(segStart, path.length - 1);
  // merge ultra-short manoeuvres into the previous one
  for (let k = man.length - 1; k > 0; k--) {
    if (man[k].len < 0.35) { man[k - 1].i1 = man[k].i1; man[k - 1].s1 = man[k].s1; man[k - 1].len = man[k - 1].s1 - man[k - 1].s0; man.splice(k, 1); }
  }
  man.forEach((m, i) => (m.idx = i));
  const R = minRadius(spec);
  let globalMin = 99;
  man.forEach((m, mi) => {
    const a = path[m.i0], b = path[m.i1];
    m.dTheta = deg(angDiff(b.th, a.th));
    m.angleStart = axisA(a.th); m.angleEnd = axisA(b.th);
    // clearance + steering phases
    const phases: { w: string; len: number; f: number }[] = [];
    for (let i = m.i0 + 1; i <= m.i1; i++) {
      const p = path[i];
      const f = p.steer / maxS;
      m.maxSteer = Math.max(m.maxSteer, Math.abs(f));
      const w = steerWord(f);
      const dl = p.s - path[i - 1].s;
      const last = phases[phases.length - 1];
      if (last && last.w === w) { last.len += dl; last.f = (last.f + f) / 2; } else phases.push({ w, len: dl, f });
      if ((i - m.i0) % 3 === 0 || i === m.i1) {
        const c = clearanceAt(spec, obstacles, map, p.x, p.y, p.th);
        if (c.d < m.minClear) { m.minClear = c.d; m.clearWhere = c.where; m.clearObs = c.obs; }
      }
    }
    // merge tiny phases
    const ph: typeof phases = [];
    for (const p of phases) { const l = ph[ph.length - 1]; if (l && (p.len < 0.45 || l.w === p.w)) l.len += p.len; else ph.push({ ...p }); }
    globalMin = Math.min(globalMin, m.minClear);
    const gear = m.dir > 0 ? 'D (drive)' : 'R (reverse)';
    const words = ph.map((p, i) => {
      const deg0 = Math.round((Math.abs(p.f) * 540) / 5) * 5;
      const wheel = p.w === 'straight' ? 'keep the wheel straight' : `turn the wheel ${p.w}${deg0 ? ` (~${deg0}° on the steering wheel)` : ''}`;
      return `${i === 0 ? '' : i === ph.length - 1 ? 'finally ' : 'then '}${wheel} for ${p.len.toFixed(1)} m`;
    });
    m.title = `${m.dir > 0 ? 'Drive forward' : 'Reverse'} ${m.len.toFixed(1)} m`;
    m.how = `Stop, select ${gear}. Then ${words.join(', ')}. Heading changes ${Math.abs(m.dTheta) < 3 ? 'almost nothing' : `${Math.abs(m.dTheta).toFixed(0)}° to the ${m.dTheta > 0 ? 'left' : 'right'}`}.`;
    // why
    const lines: string[] = [];
    const last = mi === man.length - 1, first = mi === 0;
    const slotWord = map.slot ? (map.slot.type === 'parallel' ? 'space' : 'bay') : 'target';
    if (!map.slot) lines.push('This is the path to the goal pose.');
    else if (last) {
      lines.push(`This is the finishing move. The car arrives ${m.angleEnd < 3 ? 'parallel to' : `${m.angleEnd.toFixed(0)}° off`} the ${slotWord} axis and ends centred. ${m.dir < 0 ? 'Reversing' : 'Rolling forward'} here lets you straighten the wheels as the car becomes parallel, so the final stop is straight instead of crooked.`);
      if (m.dir < 0 && m.maxSteer > 0.5) lines.push(`With reverse, the rear wheels follow a tighter arc than the front: first lock tucks the tail into the ${slotWord}, then the opposite lock swings the nose in behind it.`);
    } else if (first) {
      if (m.dir > 0) lines.push(`A positioning move. A ${spec.name} has a minimum turning circle of about ${(2 * R).toFixed(1)} m (rear axle), so it cannot swing straight into the ${slotWord} from here. Driving forward first puts the car at ${m.angleEnd.toFixed(0)}° to the ${slotWord} axis, exactly where the next arc has to start.`);
      else lines.push(`The planner starts by reversing: from your current pose the shortest safe route to the ${slotWord} starts backwards, so the tail swings toward the target while the front stays clear.`);
    } else {
      lines.push(`A corrective move. After the previous move the car is ${m.angleStart.toFixed(0)}° to the ${slotWord} axis - too steep or too shallow to finish in one go. ${m.dir > 0 ? 'Rolling forward' : 'Backing up'} here re-aims the car (${m.angleStart.toFixed(0)}° → ${m.angleEnd.toFixed(0)}°) and gives the finishing move a clear run.`);
    }
    if (m.minClear < 0.6) lines.push(`Tightest point: ${cm(Math.max(0, m.minClear))} between your ${m.clearWhere} and ${m.clearObs}. Roll very slowly here and watch that corner.`);
    else lines.push(`Clearance stays above ${cm(m.minClear)} - comfortable.`);
    m.why = lines.join(' ');
  });
  const total = path.length ? path[path.length - 1].s : 0;
  const rev = man.filter((m) => m.dir < 0).reduce((a, m) => a + m.len, 0);
  const summary = `${man.length} move${man.length === 1 ? '' : 's'}, ${total.toFixed(0)} m total (${rev.toFixed(0)} m in reverse), closest approach ${cm(Math.max(0, globalMin))}.`;
  return { maneuvers: man, total, summary, directNote: direct, stats: { len: total, moves: man.length, minClear: globalMin, expansions: meta.expansions, ms: meta.ms, reverse: rev } };
}

/** Why can't the car just do one smooth arc? Check direct Dubins connections and describe what blocks them. */
export function explainDirect(spec: VehicleSpec, map: MapDef, field: DistField, obstacles: Obstacle[], start: { x: number; y: number; th: number }, goals: { x: number; y: number; th: number }[], moves: number): string {
  const fp = carFootprint(spec);
  const rho = spec.wb / Math.tan(((spec.maxSteer * 0.92) * Math.PI) / 180);
  let blocked = '';
  for (const g of goals) {
    for (const dir of [1, -1]) {
      const cand = dir > 0 ? dubinsAll(start.x, start.y, start.th, g.x, g.y, g.th, rho) : dubinsAll(g.x, g.y, g.th, start.x, start.y, start.th, rho);
      if (!cand.length) continue;
      const smp = dubinsSample(cand[0], 0.25);
      for (const s of smp) {
        if (poseCollides(field, fp, s.x, s.y, s.th, 0.07)) {
          const c = clearanceAt(spec, obstacles, map, s.x, s.y, s.th);
          blocked = `A single smooth ${dir > 0 ? 'forward' : 'reverse'} arc from here would hit ${c.obs} with the ${c.where || 'body'}.`;
          break;
        }
      }
      if (!blocked) return moves <= 1 ? 'A single smooth arc is free of obstacles, so the AI uses it.' : 'A direct arc exists but the planner found a safer route.';
    }
  }
  return blocked ? `${blocked} That is why the AI adds ${Math.max(0, moves - 1)} extra move${moves > 2 ? 's' : ''} to re-position.` : '';
}

export interface AskCtx {
  report: PlanReport | null; spec: VehicleSpec; map: MapDef; step: number; speed: number; gear: string; distToSlot: number | null; offsetCm: number | null; angleErr: number | null;
}
export function answer(q: string, c: AskCtx): string {
  const t = q.toLowerCase();
  const sp = c.spec, R = minRadius(sp);
  const slot = c.map.slot;
  const rep = c.report;
  const cur = rep && rep.maneuvers[Math.min(c.step, rep.maneuvers.length - 1)];
  const has = (...k: string[]) => k.some((x) => t.includes(x));
  if (has('why', 'reason', 'explain', 'because')) {
    if (cur) return `Step ${cur.idx + 1}: ${cur.why}`;
    return 'Ask the AI to plan first (tap "Plan from here"), then I can explain every step and why it was chosen.';
  }
  if (has('revers', 'back')) {
    return `Reversing into a space is easier because the steering wheels are at the front: when you reverse, the front swings freely while the rear (which has to enter the space) is placed precisely. You also finish with the nose pointing out, ready to leave. For your ${sp.name} the rear axle needs a ${R.toFixed(1)} m radius at full lock.`;
  }
  if (has('angle', 'degree', '45')) {
    if (cur) return `Your car goes from ${cur.angleStart.toFixed(0)}° to ${cur.angleEnd.toFixed(0)}° relative to the ${slot?.type === 'parallel' ? 'kerb' : 'bay'} in this step. ${slot?.type === 'parallel' ? 'In parallel parking about 30–45° at the moment the rear reaches the kerb line is ideal: shallower needs a longer space, steeper risks hitting the front car.' : 'In a bay, start turning when your door mirror lines up with the first bay line.'}`;
    return 'For parallel parking, aim for about 45° when the rear wheel is level with the rear car\'s front bumper. For bays, turn in when your mirror is level with the line.';
  }
  if (has('mirror', 'blind', 'see', 'view')) {
    return 'Mirror set-up: tilt the side mirrors outward until you only just see the car\'s flank (a thin edge), and aim the rear-view mirror so the whole rear window is visible. In the driver view the mirrors are real planar reflections - open the mirror panel, adjust each one, and watch what changes. For parking, tilt the kerb-side mirror down to see the rear wheel and the kerb/line.';
  }
  if (has('fit', 'enough', 'space', 'gap', 'big', 'room', 'size')) {
    if (!slot) return `The ${sp.name} is ${sp.L.toFixed(2)} m long and ${sp.W.toFixed(2)} m wide (${(sp.W + 0.4).toFixed(2)} m with mirrors folded out roughly).`;
    return `Your ${sp.name} is ${sp.L.toFixed(2)} × ${sp.W.toFixed(2)} m. The marked ${slot.type} slot is ${slot.l.toFixed(2)} × ${slot.w.toFixed(2)} m - that leaves ${cm((slot.l - sp.L) / 2)} at each end and ${cm((slot.w - sp.W) / 2)} at each side when centred.`;
  }
  if (has('tight', 'clear', 'close', 'touch', 'hit', 'crash', 'collid')) {
    if (rep) {
      const m = rep.maneuvers.reduce((a, b) => (b.minClear < a.minClear ? b : a));
      return `The closest point is in step ${m.idx + 1}: ${cm(Math.max(0, m.minClear))} between your ${m.clearWhere} and ${m.clearObs}. ${m.minClear < 0.3 ? 'Take this one at walking pace.' : 'It is manageable.'}`;
    }
    return 'Plan a route first and I will show you the tightest point of the manoeuvre.';
  }
  if (has('steer', 'wheel', 'turn', 'lock')) {
    if (cur) return `${cur.how}`;
    return `At full lock the ${sp.name}\'s front wheels turn ${sp.maxSteer}° - a ${R.toFixed(1)} m turning radius at the rear axle. Turning the wheel while stopped is fine in a game; in a real car do it while rolling slowly to protect the tyres.`;
  }
  if (has('speed', 'slow', 'fast', 'quick')) {
    return `Keep it at walking pace: below 5 km/h while manoeuvring. Creep on the brake pedal instead of the gas - it gives smooth control. Current speed: ${(Math.abs(c.speed) * 3.6).toFixed(1)} km/h.`;
  }
  if (has('gear', 'drive', 'park', 'neutral')) {
    return `Always stop completely before changing between D and R. After the last move, shift to P and apply the handbrake to finish the level. Current gear: ${c.gear}.`;
  }
  if (has('how many', 'moves', 'steps', 'long', 'time')) {
    return rep ? rep.summary : 'No plan yet - tap "Plan from here" and I will count the moves.';
  }
  if (has('start', 'begin', 'first', 'now', 'next', 'what should', 'help')) {
    if (rep && cur) return `Next: ${cur.title}. ${cur.how}`;
    return 'Tap "Plan from here" and I will calculate the full route from where the car stands now. Then I can show it live, step by step, or guide you while you drive.';
  }
  if (has('where', 'position', 'status', 'how am', 'score')) {
    if (c.offsetCm !== null && c.angleErr !== null) return `You are ${c.distToSlot !== null ? c.distToSlot.toFixed(1) + ' m from the slot centre; ' : ''}offset ${c.offsetCm.toFixed(0)} cm sideways, ${c.angleErr.toFixed(0)}° off parallel to the slot.`;
    return 'No slot on this map.';
  }
  return 'I can explain: why a step is done, the best angle, mirrors/blind spots, whether the car fits, how tight it is, steering amounts, speed and gears. Try one of the quick questions.';
}
