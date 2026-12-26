import * as THREE from 'three';
import type { MapDef, ObjKind, Obstacle, PathPt, TimeId, VehicleSpec, WeatherId } from './types';
import { Box, DistField, angDiff, carBox, carCenterToRear, makeBox, mapToObstacles, obstacleBox, rayBox, rearToCarCenter } from './geometry';
import { getVehicle, minRadius } from './vehicles';
import { buildWorld, TIMES, World } from './world';
import { buildCar, CarRig, MirrorId } from './carModel';
import { GameAudio } from './audio';
import { Planner, goalPoses } from './planner';
import { PlanReport, analyzePlan, answer, explainDirect } from './coach';
import { chevronTexture, labelTexture } from './textures';

export type GearT = 'P' | 'R' | 'N' | 'D';
export type ViewMode = 'chase' | 'top' | 'cockpit' | 'overview';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface Settings {
  quality: Quality; style: 'real' | 'lite'; control: 'wheel' | 'joystick'; units: 'kmh' | 'mph'; sound: boolean; lhd: boolean;
  autoCenter: boolean; topRotate: boolean; sensitivity: number; showPath: boolean; hints: boolean; sensors: boolean; wheelSize: number;
}
export const DEFAULT_SETTINGS: Settings = {
  quality: 'high', style: 'real', control: 'wheel', units: 'kmh', sound: true, lhd: true, autoCenter: false, topRotate: false, sensitivity: 1, showPath: true, hints: true, sensors: true, wheelSize: 1,
};

export interface HudState {
  speed: number; gear: GearT; steer: number; steerDeg: number; collisions: number; time: number; view: ViewMode; handbrake: boolean;
  slot: null | { inside: boolean; angleErr: number; offsetCm: number; longCm: number; progress: number; ok: boolean; dist: number };
  sensors: { front: number[]; rear: number[]; left: number[]; right: number[] };
  message: string; messageT: number; hint: string; throttle: number; brake: number;
  coach: CoachState; mirror: Record<MirrorId, { yaw: number; pitch: number }>; look: MirrorId | null;
  targetSteer: number | null; finished: boolean; paused: boolean;
}
export interface CoachState {
  phase: 'idle' | 'planning' | 'ready' | 'playing' | 'paused' | 'done' | 'failed' | 'guide';
  progress: number; expansions: number; step: number; report: PlanReport | null; speedMul: number; mode: 'auto' | 'step'; followGhost: boolean; driveMode: boolean; error: string; planMs: number;
}
export interface ResultInfo { time: number; collisions: number; accuracy: number; angleErr: number; offsetCm: number; stars: number; }

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const rad = (d: number) => (d * Math.PI) / 180;

interface CarState { x: number; y: number; th: number; v: number; steer: number; spin: number; roll: number; pitch: number; accel: number; }

export class GameEngine {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  camera = new THREE.PerspectiveCamera(60, 1, 0.06, 1500);
  audio = new GameAudio();
  world: World | null = null;
  scene: THREE.Scene = new THREE.Scene();
  settings: Settings = { ...DEFAULT_SETTINGS };
  map!: MapDef;
  spec!: VehicleSpec;
  color = '#2f6fed';
  time: TimeId = 'noon';
  weather: WeatherId = 'clear';
  rig: CarRig | null = null;
  ghost: CarRig | null = null;
  pathGroup: THREE.Group | null = null;
  pathMats: THREE.MeshBasicMaterial[] = [];
  car: CarState = { x: 0, y: 0, th: 0, v: 0, steer: 0, spin: 0, roll: 0, pitch: 0, accel: 0 };
  obstacles: Obstacle[] = [];
  boxes: { b: Box; r: number }[] = [];
  field: DistField | null = null;

  // input
  steerInput = 0; padThrottle = 0; padBrake = 0; gear: GearT = 'P'; handbrake = false;
  keys = new Set<string>();
  // game state
  collisions = 0; elapsed = 0; started = false; finished = false; paused = false; menuMode = true; lastHit = -9;
  holdT = 0; parkedProgress = 0;
  message = ''; messageT = 0; hint = '';
  result: ResultInfo | null = null;
  view: ViewMode = 'chase';
  // camera state
  orbitYaw = 0; orbitPitch = 0; orbitIdle = 0; topH = 15; chaseD = 1; fov = 62;
  headYaw = 0; headPitch = 0; headIdle = 0; look: MirrorId | null = null; lookBack = 0;
  camPos = new THREE.Vector3(); camYaw = 0; camInit = false;
  mirrorAdj: Record<MirrorId, { yaw: number; pitch: number }> = { left: { yaw: 0, pitch: 0 }, right: { yaw: 0, pitch: 0 }, rear: { yaw: 0, pitch: 0 } };
  menuAngle = 0;
  // coach
  coach: CoachState = { phase: 'idle', progress: 0, expansions: 0, step: 0, report: null, speedMul: 1, mode: 'auto', followGhost: true, driveMode: false, error: '', planMs: 0 };
  path: PathPt[] = [];
  gS = 0; gV = 0; gHold = 0; gSteer = 0; gSpin = 0; gPlaying = false;
  guideIdx = 0; targetSteer: number | null = null; lastReplan = 0;
  planTimer: number | null = null;
  planner: Planner | null = null;
  pointers = new Map<number, { x: number; y: number }>();
  pinch = 0;
  t = 0; acc = 0; last = 0; raf = 0; hudT = 0;
  onHud: ((h: HudState) => void) | null = null;
  onEvent: ((e: { type: 'collision' | 'parked' | 'message'; text?: string; result?: ResultInfo }) => void) | null = null;
  disposed = false;
  sensorsCache = { front: [9, 9, 9], rear: [9, 9, 9], left: [9, 9], right: [9, 9] };
  slotInfo: HudState['slot'] = null;
  slotT = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('pointerdown', this.onPD);
    canvas.addEventListener('pointermove', this.onPM);
    canvas.addEventListener('pointerup', this.onPU);
    canvas.addEventListener('pointercancel', this.onPU);
    canvas.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('resize', this.resize);
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  /* ------------------------------------------------------------ settings / loading */
  pixelRatio() {
    const q = this.settings.quality;
    const cap = { low: 1, medium: 1.35, high: 1.75, ultra: 2.5 }[q];
    return Math.min(window.devicePixelRatio || 1, cap);
  }
  shadowRes() { return { low: 1024, medium: 2048, high: 3072, ultra: 4096 }[this.settings.quality]; }
  mirrorRes() { return { low: 256, medium: 384, high: 512, ultra: 768 }[this.settings.quality]; }

  resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  setSettings(s: Partial<Settings>) {
    const old = this.settings;
    this.settings = { ...old, ...s };
    this.audio.setMuted(!this.settings.sound);
    this.resize();
    if (!this.map) return;
    if (old.style !== this.settings.style || old.quality !== this.settings.quality || old.lhd !== this.settings.lhd) { this.rebuildRig(); this.rebuildWorld(); }
  }

  loadMap(map: MapDef, opts: { vehicle?: string; color?: string; time?: TimeId; weather?: WeatherId; menu?: boolean } = {}) {
    this.cancelPlan();
    this.map = map;
    this.spec = getVehicle(opts.vehicle || map.vehicle);
    if (opts.color) this.color = opts.color;
    else if (!this.color) this.color = this.spec.colors[0];
    this.time = opts.time || map.time;
    this.weather = opts.weather || map.weather;
    this.menuMode = !!opts.menu;
    this.obstacles = mapToObstacles(map);
    const bw = map.bounds.w, bh = map.bounds.h;
    this.boxes = this.obstacles.map((o) => ({ b: obstacleBox(o), r: Math.hypot(o.hl, o.hw) }));
    const walls: [number, number, number, number][] = [[0, bh / 2 + 5, bw / 2 + 12, 5], [0, -bh / 2 - 5, bw / 2 + 12, 5], [bw / 2 + 5, 0, 5, bh / 2 + 12], [-bw / 2 - 5, 0, 5, bh / 2 + 12]];
    for (const [x, y, hl, hw] of walls) this.boxes.push({ b: makeBox(x, y, 0, hl, hw), r: Math.hypot(hl, hw) });
    this.field = null;
    this.rebuildRig();
    this.rebuildWorld();
    this.resetRun();
  }

  setVehicle(id: string, color?: string) {
    this.spec = getVehicle(id);
    if (color) this.color = color;
    this.rebuildRig();
    this.attachRigs();
    this.resetRun();
  }
  setColor(color: string) { this.color = color; this.rig?.setPaint(color); }
  setEnvironment(time: TimeId, weather: WeatherId) { this.time = time; this.weather = weather; this.rebuildWorld(); }

  rebuildRig() {
    if (this.rig) { this.rig.group.removeFromParent(); this.rig.dispose(); }
    if (this.ghost) { this.ghost.group.removeFromParent(); this.ghost.dispose(); }
    this.rig = buildCar(this.spec, { color: this.color, style: this.settings.style, player: true, mirrorRes: this.mirrorRes(), lhd: this.settings.lhd });
    this.ghost = buildCar(this.spec, { color: '#35e0ff', style: this.settings.style, ghost: true });
    this.ghost.group.visible = false;
    for (const id of ['left', 'right', 'rear'] as MirrorId[]) this.applyMirror(id);
  }

  rebuildWorld() {
    if (this.world) { this.world.dispose(); }
    this.clearPathVisual();
    this.world = buildWorld(this.map, this.renderer, { style: this.settings.style, time: this.time, weather: this.weather, shadowRes: this.shadowRes(), lhd: this.settings.lhd });
    this.scene = this.world.scene;
    this.renderer.toneMappingExposure = this.map.theme === 'garage' ? 1.0 : TIMES[this.time].exposure;
    this.renderer.shadowMap.enabled = this.settings.style === 'real';
    this.attachRigs();
    this.audio.setRain(this.weather === 'rain');
    if (this.path.length && this.coach.report) this.buildPathVisual();
  }

  attachRigs() {
    if (!this.world || !this.rig || !this.ghost) return;
    this.scene.add(this.rig.group);
    this.scene.add(this.ghost.group);
    const dark = this.time === 'night' || this.time === 'dusk' || this.weather === 'fog' || this.weather === 'rain' || this.map.theme === 'garage';
    this.rig.setLights(false, false, dark);
    this.headlights = dark;
    this.ghost.group.visible = false;
    this.world.setSlotState('idle');
  }
  headlights = false;

  resetRun() {
    const m = this.map, s = this.spec;
    const p = carCenterToRear(s, m.start.x, m.start.y, m.start.rot);
    this.car = { x: p.x, y: p.y, th: p.th, v: 0, steer: 0, spin: 0, roll: 0, pitch: 0, accel: 0 };
    this.steerInput = 0; this.padThrottle = 0; this.padBrake = 0; this.gear = 'P'; this.handbrake = true;
    this.collisions = 0; this.elapsed = 0; this.started = false; this.finished = false; this.result = null; this.holdT = 0; this.parkedProgress = 0;
    this.clearCoach();
    this.camInit = false; this.orbitYaw = 0; this.orbitPitch = 0; this.headYaw = 0; this.headPitch = 0; this.look = null;
    this.applyPose();
    this.world?.setSlotState('idle');
  }

  /* ------------------------------------------------------------ input */
  onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (this.keys.has(k)) return;
    this.keys.add(k);
    if (k === 'r') this.setGear(this.gear === 'R' ? 'D' : 'R');
    else if (k === 'p') this.setGear('P');
    else if (k === 'n') this.setGear('N');
    else if (k === 'c') this.cycleView();
    else if (k === '1') this.setLook(null, true);
    else if (k === '2') this.setLook('left');
    else if (k === '3') this.setLook('rear');
    else if (k === '4') this.setLook('right');
    else if (k === 'h') this.handbrake = !this.handbrake;
  };
  onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.key.toLowerCase()); };

  onPD = (e: PointerEvent) => {
    this.canvas.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) { const [a, b] = [...this.pointers.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  };
  onPM = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch > 0) this.zoom((this.pinch - d) * 0.02);
      this.pinch = d;
      return;
    }
    if (this.view === 'cockpit') {
      this.headYaw = THREE.MathUtils.clamp(this.headYaw + dx * 0.0045, -2.7, 2.7);
      this.headPitch = THREE.MathUtils.clamp(this.headPitch + dy * 0.0035, -0.9, 0.9);
      this.look = null; this.lookBack = 0; this.headIdle = 0; this.fov = 72;
    } else if (this.view === 'chase') {
      this.orbitYaw += dx * 0.006; this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.004, -0.5, 0.9); this.orbitIdle = 0;
    } else if (this.view === 'top') {
      this.orbitYaw += dx * 0.004; this.orbitIdle = 0;
    }
  };
  onPU = (e: PointerEvent) => { this.pointers.delete(e.pointerId); this.pinch = 0; };
  onWheel = (e: WheelEvent) => { this.zoom(e.deltaY * 0.01); };
  zoom(d: number) {
    if (this.view === 'top') this.topH = THREE.MathUtils.clamp(this.topH + d * 2, 6, 45);
    else if (this.view === 'chase') this.chaseD = THREE.MathUtils.clamp(this.chaseD + d * 0.1, 0.55, 2.2);
    else if (this.view === 'cockpit') this.fov = THREE.MathUtils.clamp(this.fov + d * 4, 28, 90);
  }

  setSteer(v: number) { this.steerInput = THREE.MathUtils.clamp(v, -1, 1); }
  setPedals(throttle: number, brake: number) { this.padThrottle = throttle; this.padBrake = brake; }
  setGear(g: GearT) {
    if (this.gear === g) return;
    if ((g === 'R' || g === 'D') && this.gear !== 'N' && this.gear !== 'P' && Math.abs(this.car.v) > 0.8 && Math.sign(this.car.v) !== (g === 'D' ? 1 : -1)) { this.flash('Stop before changing direction'); return; }
    if (g === 'P' && Math.abs(this.car.v) > 0.8) { this.flash('Stop the car before selecting P'); return; }
    this.gear = g;
    if (g !== 'P') this.handbrake = false;
    this.audio.gear();
  }
  setHandbrake(v: boolean) { this.handbrake = v; }
  cycleView() { const order: ViewMode[] = ['chase', 'top', 'cockpit', 'overview']; this.setView(order[(order.indexOf(this.view) + 1) % order.length]); }
  setView(v: ViewMode) {
    this.view = v; this.camInit = false;
    if (v === 'cockpit') { this.headYaw = 0; this.headPitch = 0; this.look = null; this.fov = 72; }
    this.rig?.setMirrorsVisible(v === 'cockpit');
    if (this.world?.ceiling) this.world.ceiling.visible = v === 'cockpit' || v === 'chase';
  }
  setLook(id: MirrorId | null, reset = false) {
    if (this.view !== 'cockpit') this.setView('cockpit');
    this.look = id; this.lookBack = 0; this.headIdle = 0;
    if (reset || !id) { this.headYaw = 0; this.headPitch = 0; this.fov = 72; }
  }
  lookOver(side: 'left' | 'right' | 'back') {
    if (this.view !== 'cockpit') this.setView('cockpit');
    this.look = null; this.headIdle = 0; this.fov = 70;
    this.headYaw = side === 'left' ? 2.1 : side === 'right' ? -2.1 : Math.PI; this.headPitch = side === 'back' ? 0.05 : 0.0;
    this.lookBack = 1;
  }
  setMirrorAdj(id: MirrorId, yaw: number, pitch: number) { this.mirrorAdj[id] = { yaw, pitch }; this.applyMirror(id); }
  applyMirror(id: MirrorId) {
    const m = this.rig?.mirrors?.[id];
    if (!m) return;
    const a = this.mirrorAdj[id];
    m.pivot.rotation.set(m.basePitch + rad(a.pitch), m.baseYaw + rad(a.yaw), 0);
  }
  flash(text: string) { this.message = text; this.messageT = 2.2; }
  setPaused(p: boolean) { this.paused = p; if (p) this.audio.engine(0, 0, false); }

  /* ------------------------------------------------------------ simulation */
  simulate(dt: number) {
    const c = this.car, s = this.spec;
    // keyboard
    const kL = this.keys.has('a') || this.keys.has('arrowleft'), kR = this.keys.has('d') || this.keys.has('arrowright');
    if (kL || kR) { const tgt = kL ? 1 : -1; this.steerInput += Math.sign(tgt - this.steerInput) * Math.min(Math.abs(tgt - this.steerInput), dt * 2.0 * this.settings.sensitivity); }
    else if (this.settings.autoCenter && this.pointers.size >= 0 && !this.wheelHeld) this.steerInput -= Math.sign(this.steerInput) * Math.min(Math.abs(this.steerInput), dt * 2.5);
    const kg = this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0, kb = this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0;
    const throttle = Math.max(kg, this.padThrottle), brake = Math.max(kb, this.padBrake);
    const hb = this.handbrake || this.keys.has(' ');
    if (this.finished) { c.v *= 0.9; }
    const driven = !this.finished && !this.autopilotActive();
    if (!this.started && (throttle > 0.05) && this.gear !== 'P' && !this.menuMode) this.started = true;
    if (this.started && !this.finished && !this.menuMode) this.elapsed += dt;

    this.thr = throttle; this.brk = brake; this.hbk = hb;
    if (!driven) return;
    const maxS = rad(s.maxSteer);
    const vm = Math.abs(c.v);
    const lim = Math.min(maxS, Math.atan((s.wb * 6.0) / Math.max(vm * vm, 1e-3)));
    const target = this.steerInput * lim;
    const rate = rad(95) / (1 + vm * 0.18);
    c.steer += THREE.MathUtils.clamp(target - c.steer, -rate * dt, rate * dt);

    const dirG = this.gear === 'D' ? 1 : this.gear === 'R' ? -1 : 0;
    let a = 0;
    const vmaxG = dirG > 0 ? s.topSpeed : 4.5;
    if (dirG !== 0 && !hb) {
      a += dirG * throttle * s.accel * (1 - THREE.MathUtils.clamp(vm / vmaxG, 0, 1));
      if (throttle < 0.02 && brake < 0.02) a += THREE.MathUtils.clamp((dirG * 1.25 - c.v) * 2.2, -1.2, 2.2); // creep
    }
    const wetK = this.weather === 'rain' ? 0.75 : this.weather === 'snow' ? 0.55 : 1;
    let dec = 0.2 + 0.012 * vm * vm;
    if (this.gear === 'N') dec += 0.1;
    if (brake > 0) dec += brake * 9 * wetK;
    if (hb) dec += 7 * wetK;
    if (this.gear === 'P') dec += 12;
    c.accel = a;
    const newV = c.v + a * dt;
    const dv = dec * dt;
    c.v = Math.abs(newV) <= dv ? 0 : newV - Math.sign(newV) * dv;
    if (dirG === 0 && Math.abs(c.v) < 0.03) c.v = 0;

    const px = c.x, py = c.y, pth = c.th;
    c.th += (c.v * Math.tan(c.steer) / s.wb) * dt;
    c.x += c.v * Math.cos(c.th) * dt;
    c.y += c.v * Math.sin(c.th) * dt;
    c.spin += (c.v * dt) / s.wheelR;
    if (this.collides(c.x, c.y, c.th)) {
      const hit = Math.abs(c.v);
      c.x = px; c.y = py; c.th = pth;
      c.v = -c.v * 0.18;
      if (this.elapsed - this.lastHit > 0.7 && hit > 0.05) {
        this.lastHit = this.elapsed;
        if (!this.menuMode) { this.collisions++; this.flash('Collision!'); this.onEvent?.({ type: 'collision' }); }
        this.audio.thud(hit);
      }
    }
  }
  thr = 0; brk = 0; hbk = false; wheelHeld = false;

  collides(x: number, y: number, th: number): boolean {
    const b = carBox(this.spec, x, y, th);
    const rc = Math.hypot(b.hl, b.hw);
    for (const o of this.boxes) {
      const dx = o.b.x - b.x, dy = o.b.y - b.y;
      const rr = rc + o.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      if (boxOverlapFast(b, o.b)) return true;
    }
    return false;
  }

  autopilotActive() { return this.coach.driveMode && (this.coach.phase === 'playing' || this.coach.phase === 'paused') && this.path.length > 1; }

  /* ------------------------------------------------------------ parking evaluation */
  evalSlot() {
    const sl = this.map.slot;
    if (!sl) { this.slotInfo = null; return; }
    const c = this.car, s = this.spec;
    const cc = rearToCarCenter(s, c.x, c.y, c.th);
    const cs = Math.cos(sl.rot), sn = Math.sin(sl.rot);
    const dx = cc.x - sl.x, dy = cc.y - sl.y;
    const lx = dx * cs + dy * sn, ly = -dx * sn + dy * cs;
    let ang = Math.abs(angDiff(c.th, sl.rot)); if (ang > Math.PI / 2) ang = Math.PI - ang;
    const b = carBox(s, c.x, c.y, c.th);
    let inside = true;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const px = b.x + sx * b.hl * b.c - sy * b.hw * b.s, py = b.y + sx * b.hl * b.s + sy * b.hw * b.c;
      const ddx = px - sl.x, ddy = py - sl.y;
      const qx = ddx * cs + ddy * sn, qy = -ddx * sn + ddy * cs;
      if (Math.abs(qx) > sl.l / 2 + 0.1 || Math.abs(qy) > sl.w / 2 + 0.06) inside = false;
    }
    const angD = (ang * 180) / Math.PI;
    const ok = inside && angD < 7;
    this.slotInfo = { inside, angleErr: angD, offsetCm: Math.abs(ly) * 100, longCm: Math.abs(lx) * 100, progress: this.parkedProgress, ok, dist: Math.hypot(dx, dy) };
  }

  updateParking(dt: number) {
    const si = this.slotInfo;
    if (!si || this.menuMode || this.finished) return;
    this.world?.setSlotState(si.ok ? 'ok' : si.inside ? 'bad' : 'idle');
    if (si.ok && Math.abs(this.car.v) < 0.08 && !this.autopilotActive()) {
      this.parkedProgress = Math.min(1, this.parkedProgress + dt / 1.2);
      if (this.parkedProgress >= 1) this.finish();
    } else this.parkedProgress = Math.max(0, this.parkedProgress - dt * 2);
  }

  finish() {
    const si = this.slotInfo!;
    this.finished = true;
    this.handbrake = true;
    const acc = Math.max(0, Math.min(100, 100 - si.offsetCm * 0.6 - si.angleErr * 3.2 - Math.max(0, si.longCm - 40) * 0.12));
    const stars = 1 + (this.collisions <= 1 ? 1 : 0) + (this.collisions === 0 && acc >= 80 ? 1 : 0);
    this.result = { time: this.elapsed, collisions: this.collisions, accuracy: acc, angleErr: si.angleErr, offsetCm: si.offsetCm, stars };
    this.audio.chime();
    this.onEvent?.({ type: 'parked', result: this.result });
  }

  /* ------------------------------------------------------------ sensors */
  computeSensors() {
    const c = this.car, s = this.spec;
    const ct = Math.cos(c.th), st = Math.sin(c.th);
    const near = this.boxes.filter((o) => Math.hypot(o.b.x - c.x, o.b.y - c.y) < 9 + o.r);
    const cast = (lx: number, lz: number, dx: number, dy: number, maxD = 3) => {
      // lz: lateral offset (left positive); local -> world
      const ox = c.x + lx * ct - lz * st, oy = c.y + lx * st + lz * ct;
      let m = maxD;
      for (const o of near) { const d = rayBox(ox, oy, dx, dy, o.b, maxD); if (d < m) m = d; }
      return m;
    };
    const hw = s.W / 2 - 0.15, xf = s.L - s.ro, xr = -s.ro;
    const res = {
      front: [cast(xf, hw, ct, st), cast(xf, 0, ct, st), cast(xf, -hw, ct, st)],
      rear: [cast(xr, hw, -ct, -st), cast(xr, 0, -ct, -st), cast(xr, -hw, -ct, -st)],
      left: [cast(s.wb + 0.3, s.W / 2, -st, ct), cast(0.1, s.W / 2, -st, ct)],
      right: [cast(s.wb + 0.3, -s.W / 2, st, -ct), cast(0.1, -s.W / 2, st, -ct)],
    };
    this.sensorsCache = res;
  }

  /* ------------------------------------------------------------ AI coach */
  getField(): DistField {
    if (!this.field) this.field = new DistField(this.map.bounds, this.obstacles, 0.1);
    return this.field;
  }

  clearCoach() {
    this.cancelPlan();
    this.path = []; this.gPlaying = false; this.gS = 0;
    this.coach = { ...this.coach, phase: 'idle', progress: 0, step: 0, report: null, error: '', driveMode: false };
    this.targetSteer = null;
    this.clearPathVisual();
    if (this.ghost) this.ghost.group.visible = false;
  }
  cancelPlan() { if (this.planTimer) { clearTimeout(this.planTimer); this.planTimer = null; } this.planner = null; }

  requestPlan() {
    if (!this.map.slot) { this.flash('This map has no parking target'); return; }
    this.cancelPlan();
    this.clearPathVisual();
    this.gPlaying = false;
    if (this.ghost) this.ghost.group.visible = false;
    const spec = this.spec, field = this.getField();
    const start = { x: this.car.x, y: this.car.y, th: this.car.th };
    const goals = goalPoses(spec, this.map.slot, true);
    this.coach = { ...this.coach, phase: 'planning', progress: 0, expansions: 0, error: '', report: null, step: 0, driveMode: false };
    this.planner = new Planner({ spec, field, start, goals, margin: 0.07, backward: true }, 300000, 20000);
    const slice = () => {
      const p = this.planner;
      if (!p) return;
      const done = p.run(14);
      this.coach.expansions = p.expansions;
      this.coach.progress = Math.min(0.95, p.expansions / 60000);
      if (!done) { this.planTimer = window.setTimeout(slice, 0); return; }
      this.planTimer = null;
      const r = p.result!;
      if (!r.ok) {
        this.coach = { ...this.coach, phase: 'failed', error: r.reason || 'No route found', planMs: r.timeMs };
        return;
      }
      this.path = r.path;
      const direct = explainDirect(spec, this.map, field, this.obstacles, start, goals, 0);
      let report = analyzePlan(spec, this.map, this.obstacles, r.path, { expansions: r.expansions, ms: r.timeMs }, direct);
      const d2 = explainDirect(spec, this.map, field, this.obstacles, start, goals, report.maneuvers.length);
      report = { ...report, directNote: d2 };
      this.coach = { ...this.coach, phase: 'ready', report, step: 0, progress: 1, planMs: r.timeMs };
      this.gS = 0; this.gSteer = r.path[0].steer; this.guideIdx = 0;
      this.buildPathVisual();
      this.placeGhost(0);
      if (this.ghost) this.ghost.group.visible = !this.coach.driveMode;
    };
    this.planTimer = window.setTimeout(slice, 20);
  }

  ghostCmd(cmd: 'play' | 'pause' | 'restart' | 'next' | 'prev' | 'mode-auto' | 'mode-step' | 'follow' | 'drive' | 'guide' | 'clear' | 'takeover', value?: number) {
    const rep = this.coach.report;
    if (cmd === 'clear') { this.clearCoach(); return; }
    if (!rep) return;
    const n = rep.maneuvers.length;
    const goStep = (i: number) => { this.coach.step = THREE.MathUtils.clamp(i, 0, n - 1); this.gS = rep.maneuvers[this.coach.step].s0 + 0.001; this.gHold = 0; this.gSteer = this.pathAt(this.gS).steer; this.placeGhost(this.gS); this.updatePathHighlight(); };
    switch (cmd) {
      case 'play':
        if (this.coach.phase === 'done') { goStep(0); }
        if (this.coach.phase === 'guide') this.coach.phase = 'ready';
        this.coach.phase = 'playing'; this.gPlaying = true;
        if (this.ghost) this.ghost.group.visible = !this.coach.driveMode;
        if (this.coach.driveMode) { this.car.v = 0; this.gS = Math.max(this.gS, this.projectOnPath()); }
        break;
      case 'pause': this.gPlaying = false; if (this.coach.phase === 'playing') this.coach.phase = 'paused'; break;
      case 'restart': goStep(0); this.coach.phase = this.gPlaying ? 'playing' : 'paused'; if (!this.gPlaying) this.gPlaying = false; break;
      case 'next': goStep(this.coach.step + 1); this.gPlaying = true; this.coach.phase = 'playing'; this.coach.mode = 'step'; break;
      case 'prev': goStep(this.coach.step - 1); this.gPlaying = true; this.coach.phase = 'playing'; this.coach.mode = 'step'; break;
      case 'mode-auto': this.coach.mode = 'auto'; break;
      case 'mode-step': this.coach.mode = 'step'; break;
      case 'follow': this.coach.followGhost = !this.coach.followGhost; break;
      case 'drive':
        this.coach.driveMode = !this.coach.driveMode;
        if (this.ghost) this.ghost.group.visible = !this.coach.driveMode && this.coach.phase !== 'idle';
        break;
      case 'guide':
        this.gPlaying = false; this.coach.phase = 'guide'; this.coach.driveMode = false; this.guideIdx = this.projectOnPath();
        if (this.ghost) this.ghost.group.visible = false;
        break;
      case 'takeover': {
        const p = this.pathAt(this.gS);
        if (value !== 1) { this.car.x = p.x; this.car.y = p.y; this.car.th = p.th; this.car.v = 0; this.car.steer = p.steer; }
        this.gPlaying = false; this.coach.driveMode = false; this.coach.phase = 'idle'; this.gear = 'P'; this.handbrake = true;
        if (this.ghost) this.ghost.group.visible = false;
        this.clearPathVisual(); this.path = []; this.coach.report = null;
        break;
      }
    }
  }
  gotoStep(i: number) {
    const rep = this.coach.report;
    if (!rep) return;
    const k = THREE.MathUtils.clamp(i, 0, rep.maneuvers.length - 1);
    this.coach.step = k; this.gS = rep.maneuvers[k].s0 + 0.001; this.gHold = 0; this.gPlaying = false;
    this.gSteer = this.pathAt(this.gS).steer;
    if (this.coach.phase === 'playing' || this.coach.phase === 'done') this.coach.phase = 'paused';
    if (this.ghost && !this.coach.driveMode) this.ghost.group.visible = true;
    this.placeGhost(this.gS); this.updatePathHighlight();
  }
  setSpeedMul(v: number) { this.coach.speedMul = v; }

  ask(q: string): string {
    const slot = this.slotInfo;
    return answer(q, {
      report: this.coach.report, spec: this.spec, map: this.map, step: this.coach.step, speed: this.car.v, gear: this.gear,
      distToSlot: slot ? slot.dist : null, offsetCm: slot ? slot.offsetCm : null, angleErr: slot ? slot.angleErr : null,
    });
  }

  pathAt(s: number): PathPt {
    const p = this.path;
    if (!p.length) return { x: this.car.x, y: this.car.y, th: this.car.th, dir: 1, steer: 0, s: 0 };
    if (s <= 0) return p[0];
    if (s >= p[p.length - 1].s) return p[p.length - 1];
    let lo = 0, hi = p.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (p[mid].s <= s) lo = mid; else hi = mid; }
    const a = p[lo], b = p[hi];
    const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, th: a.th + angDiff(b.th, a.th) * t, dir: b.dir, steer: b.steer, s };
  }
  projectOnPath(): number {
    const p = this.path;
    if (!p.length) return 0;
    let best = 1e9, bi = 0;
    const lo = Math.max(0, this.guideIdx - 15), hi = Math.min(p.length - 1, this.guideIdx + 80);
    for (let i = lo; i <= hi; i++) { const d = Math.hypot(p[i].x - this.car.x, p[i].y - this.car.y); if (d < best) { best = d; bi = i; } }
    this.guideIdx = bi;
    this.guideErr = best;
    return p[bi].s;
  }
  guideErr = 0;

  placeGhost(s: number) {
    const g = this.ghost;
    if (!g) return;
    const p = this.pathAt(s);
    const c = rearToCarCenter(this.spec, p.x, p.y, p.th); void c;
    g.group.position.set(p.x, 0, -p.y);
    g.group.rotation.y = p.th;
    g.setSteer(this.gSteer);
    g.setWheelSpin(this.gSpin);
  }

  updateGhost(dt: number) {
    const rep = this.coach.report;
    if (!rep || !this.path.length) return;
    const ph = this.coach.phase;
    if (ph === 'ready' || ph === 'idle' || ph === 'failed' || ph === 'planning') { this.placeGhost(this.gS); return; }
    const sm = this.coach.speedMul;
    const m = rep.maneuvers[this.coach.step];
    if (this.gPlaying && ph === 'playing') {
      if (this.gHold > 0) {
        this.gHold -= dt * sm;
        const nxt = rep.maneuvers[Math.min(rep.maneuvers.length - 1, this.coach.step)];
        const tgt = this.path[Math.min(this.path.length - 1, nxt.i0 + 1)].steer;
        this.gSteer += THREE.MathUtils.clamp(tgt - this.gSteer, -rad(75) * dt * sm, rad(75) * dt * sm);
        this.gV = 0;
      } else {
        const vmax = (m.dir > 0 ? 2.6 : 1.8) * sm * (m.minClear < 0.35 ? 0.7 : 1);
        const ease = Math.min(1, (this.gS - m.s0) / 1.6 + 0.18, (m.s1 - this.gS) / 1.4 + 0.1);
        const v = vmax * Math.max(0.08, ease);
        this.gV = v;
        this.gS += v * dt;
        const ps = this.pathAt(this.gS);
        this.gSteer += THREE.MathUtils.clamp(ps.steer - this.gSteer, -rad(120) * dt * sm, rad(120) * dt * sm);
        this.gSpin += (m.dir * v * dt) / this.spec.wheelR;
        if (this.gS >= m.s1 - 0.005) {
          this.gS = m.s1;
          if (this.coach.step >= rep.maneuvers.length - 1) { this.gPlaying = false; this.coach.phase = 'done'; this.gV = 0; }
          else if (this.coach.mode === 'step') { this.gPlaying = false; this.coach.phase = 'paused'; this.gV = 0; }
          else { this.coach.step++; this.gHold = 1.0; this.gV = 0; this.updatePathHighlight(); }
        }
      }
    }
    const p = this.pathAt(this.gS);
    if (this.coach.driveMode) {
      this.car.x = p.x; this.car.y = p.y; this.car.th = p.th; this.car.steer = this.gSteer; this.car.v = this.gV * m.dir;
      this.car.spin = this.gSpin;
      this.gear = m.dir > 0 ? 'D' : 'R';
      if (this.coach.phase === 'done') { this.gear = 'P'; this.handbrake = true; this.car.v = 0; }
    } else this.placeGhost(this.gS);
  }

  /* ------------------------------------------------------------ path visuals */
  clearPathVisual() {
    if (this.pathGroup) {
      this.pathGroup.removeFromParent();
      this.pathGroup.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
      this.pathGroup = null;
    }
    this.pathMats = [];
  }
  buildPathVisual() {
    this.clearPathVisual();
    const rep = this.coach.report;
    if (!rep || !this.scene) return;
    const g = new THREE.Group();
    const chev = chevronTexture();
    rep.maneuvers.forEach((m) => {
      const pts = this.path.slice(m.i0, m.i1 + 1);
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      pts.forEach((p, i) => {
        const nx = -Math.sin(p.th), ny = Math.cos(p.th);
        const hw = 0.2;
        pos.push(p.x + nx * hw, 0.035, -(p.y + ny * hw), p.x - nx * hw, 0.035, -(p.y - ny * hw));
        const u = (p.s - m.s0) / 1.1;
        uv.push(u, 1, u, 0);
        if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      const tex = chev.clone(); tex.needsUpdate = true; tex.wrapS = THREE.RepeatWrapping;
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: m.dir > 0 ? '#3fe8ff' : '#ffb02e', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 });
      // reversed manoeuvres: chevrons should point along the motion, which is already the path order
      const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 9; mesh.frustumCulled = false;
      g.add(mesh);
      this.pathMats.push(mat);
      // end marker: footprint rectangle + number
      const e = this.path[m.i1];
      const cc = rearToCarCenter(this.spec, e.x, e.y, e.th);
      const rect = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([sx, sy]) => new THREE.Vector3(sx * this.spec.L / 2, 0.04, sy * this.spec.W / 2))), new THREE.LineBasicMaterial({ color: m.dir > 0 ? '#3fe8ff' : '#ffb02e', transparent: true, opacity: 0.8 }));
      rect.position.set(cc.x, 0, -cc.y); rect.rotation.y = e.th; g.add(rect);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(String(m.idx + 1), m.dir > 0 ? '#3fe8ff' : '#ffb02e'), transparent: true, depthTest: false }));
      sp.scale.set(1.0, 1.0, 1); sp.position.set(cc.x, 1.9, -cc.y); sp.renderOrder = 20; g.add(sp);
    });
    this.scene.add(g);
    this.pathGroup = g;
    this.updatePathHighlight();
  }
  updatePathHighlight() {
    this.pathMats.forEach((m, i) => { m.opacity = i === this.coach.step ? 0.95 : i < this.coach.step ? 0.25 : 0.6; });
  }

  /* ------------------------------------------------------------ guide mode */
  updateGuide() {
    this.targetSteer = null;
    if (this.coach.phase !== 'guide' || !this.path.length || !this.coach.report) return;
    const s = this.projectOnPath();
    const rep = this.coach.report;
    let step = rep.maneuvers.findIndex((m) => s >= m.s0 - 0.01 && s < m.s1 - 0.02);
    if (step < 0) step = rep.maneuvers.length - 1;
    this.coach.step = step; this.updatePathHighlight();
    const m = rep.maneuvers[step];
    const ahead = this.pathAt(Math.min(this.path[this.path.length - 1].s, s + 0.6));
    this.targetSteer = THREE.MathUtils.clamp(ahead.steer / rad(this.spec.maxSteer), -1, 1);
    const remain = m.s1 - s;
    const needGear: GearT = m.dir > 0 ? 'D' : 'R';
    const done = s >= this.path[this.path.length - 1].s - 0.25;
    let h = '';
    if (this.guideErr > 1.6 && this.elapsed - this.lastReplan > 4) { h = 'Off route - re-planning…'; this.lastReplan = this.elapsed; this.requestPlanKeepGuide(); }
    else if (done) h = 'Almost there. Stop, then hold still to finish (or shift to P).';
    else if (this.gear !== needGear) h = Math.abs(this.car.v) > 0.5 ? 'Brake to a stop…' : `Shift to ${needGear === 'D' ? 'D (drive)' : 'R (reverse)'}`;
    else if (remain < 0.5) h = `Brake gently - end of step ${step + 1}. Stop, then shift to ${rep.maneuvers[step + 1]?.dir > 0 ? 'D' : 'R'}.`;
    else {
      const deg = Math.round((this.targetSteer * 540) / 5) * 5;
      const cur = Math.round(this.steerInput * 540 / 5) * 5;
      const diff = deg - cur;
      h = `Step ${step + 1}/${rep.maneuvers.length} · ${m.dir > 0 ? 'forward' : 'reverse'} ${remain.toFixed(1)} m · wheel to ${Math.abs(deg)}° ${deg === 0 ? 'straight' : deg > 0 ? 'left' : 'right'}${Math.abs(diff) > 40 ? ' ← adjust' : ' ✓'}`;
    }
    this.hint = h;
  }
  requestPlanKeepGuide() {
    this.requestPlan();
    const orig = this.coach;
    void orig;
    const wait = () => { if (this.coach.phase === 'ready') { this.ghostCmd('guide'); } else if (this.coach.phase === 'planning') window.setTimeout(wait, 100); };
    window.setTimeout(wait, 100);
  }

  basicHint() {
    const si = this.slotInfo;
    if (!this.settings.hints || this.coach.phase === 'guide') return;
    if (!si) { this.hint = this.map.slot ? '' : 'Free drive - practise anywhere. Ask the AI to demo a manoeuvre.'; return; }
    if (this.finished) { this.hint = 'Parked!'; return; }
    if (si.ok) this.hint = Math.abs(this.car.v) < 0.1 ? 'Perfect - hold still…' : 'In position. Brake to a stop.';
    else if (si.inside) this.hint = si.angleErr >= 7 ? `In the slot but ${si.angleErr.toFixed(0)}° crooked - pull out slightly and straighten.` : 'Inside the slot - fine-tune.';
    else if (this.gear === 'P' && !this.started) this.hint = 'Select D or R, release the handbrake and press the gas.';
    else this.hint = si.dist > 14 ? 'Find the glowing parking slot.' : 'Line up the car with the slot. Tap "Plan from here" for AI help.';
  }

  /* ------------------------------------------------------------ pose + camera */
  applyPose() {
    const rig = this.rig; if (!rig) return;
    const c = this.car;
    rig.group.position.set(c.x, 0, -c.y);
    rig.group.rotation.y = c.th;
    rig.setSteer(c.steer);
    rig.setWheelSpin(c.spin);
    rig.body.rotation.set(c.roll, 0, c.pitch);
  }

  updateCamera(dt: number) {
    const cam = this.camera;
    const useGhost = this.coach.followGhost && this.gPlaying && !this.coach.driveMode && this.ghost?.group.visible;
    let x = this.car.x, y = this.car.y, th = this.car.th;
    if (useGhost) { const p = this.pathAt(this.gS); x = p.x; y = p.y; th = p.th; }
    const cc = rearToCarCenter(this.spec, x, y, th);
    const k = 1 - Math.exp(-dt * 6);
    if (this.menuMode) {
      this.menuAngle += dt * 0.25;
      const d = Math.max(7.5, this.spec.L * 1.7);
      const tx = this.car.x + Math.cos(this.car.th) * (this.spec.L / 2 - this.spec.ro), ty = this.car.y + Math.sin(this.car.th) * (this.spec.L / 2 - this.spec.ro);
      cam.fov = 40; cam.updateProjectionMatrix();
      cam.position.set(tx + Math.cos(this.menuAngle) * d, 2.1 + Math.sin(this.menuAngle * 0.5) * 0.4, -ty + Math.sin(this.menuAngle) * d);
      cam.lookAt(tx, 0.7, -ty);
      return;
    }
    if (this.view === 'chase') {
      this.orbitIdle += dt;
      if (this.orbitIdle > 3) { this.orbitYaw *= 1 - Math.min(1, dt * 1.5); this.orbitPitch *= 1 - Math.min(1, dt * 1.5); }
      if (!this.camInit) { this.camYaw = th; }
      const dy = angDiff(th, this.camYaw);
      this.camYaw += dy * (this.camInit ? 1 - Math.exp(-dt * 3.2) : 1);
      const yaw = this.camYaw + this.orbitYaw;
      const D = (this.spec.L * 0.95 + 2.6) * this.chaseD;
      const pitch = 0.3 + this.orbitPitch;
      const px = cc.x - Math.cos(yaw) * D * Math.cos(pitch), py = cc.y - Math.sin(yaw) * D * Math.cos(pitch);
      const pz = 0.9 + Math.sin(pitch) * D + this.spec.H * 0.35;
      const target = new THREE.Vector3(px, pz, -py);
      if (!this.camInit) { cam.position.copy(target); } else cam.position.lerp(target, 1 - Math.exp(-dt * 10));
      const look = new THREE.Vector3(cc.x + Math.cos(th) * 1.2, 0.7, -(cc.y + Math.sin(th) * 1.2));
      cam.up.copy(WORLD_UP);
      cam.fov += (62 - cam.fov) * k; cam.updateProjectionMatrix();
      cam.lookAt(look);
    } else if (this.view === 'top') {
      const H = this.topH;
      const yaw = this.settings.topRotate ? th + this.orbitYaw : this.orbitYaw;
      // camera sits slightly "below" the screen-up direction so we get a gentle perspective tilt
      const upx = this.settings.topRotate ? Math.cos(yaw) : Math.sin(-this.orbitYaw) * 0 + 0;
      void upx;
      const sx = this.settings.topRotate ? Math.cos(th + this.orbitYaw) : Math.cos(Math.PI / 2 + this.orbitYaw * 0);
      const sy = this.settings.topRotate ? Math.sin(th + this.orbitYaw) : Math.sin(Math.PI / 2);
      // screen-up direction in map coordinates: car heading (rotate) or +y (north)
      const ux = this.settings.topRotate ? Math.cos(th) : 0, uy = this.settings.topRotate ? Math.sin(th) : 1;
      void sx; void sy; void yaw;
      const px = cc.x - ux * H * 0.28, py = cc.y - uy * H * 0.28;
      const target = new THREE.Vector3(px, H, -py);
      if (!this.camInit) cam.position.copy(target); else cam.position.lerp(target, 1 - Math.exp(-dt * 9));
      cam.up.set(ux, 0, -uy);
      cam.fov += (50 - cam.fov) * k; cam.updateProjectionMatrix();
      cam.lookAt(cc.x + ux * H * 0.12, 0, -(cc.y + uy * H * 0.12));
    } else if (this.view === 'overview') {
      const b = this.map.bounds;
      const tf = Math.tan(rad(25));
      const H = Math.max(b.w / (2 * tf * cam.aspect), b.h / (2 * tf)) * 1.04;
      cam.position.set(0, H, 0.01);
      cam.up.set(0, 0, -1);
      cam.fov = 50; cam.updateProjectionMatrix();
      cam.lookAt(0, 0, 0);
    } else {
      this.updateCockpit(dt);
    }
    this.camInit = true;
  }

  updateCockpit(dt: number) {
    const cam = this.camera, rig = this.rig!;
    rig.group.updateMatrixWorld(true);
    const eyeLocal = rig.eye.clone();
    if (Math.abs(this.headYaw) > 0.5) eyeLocal.x -= 0.04; // slight lean while looking back
    const eyeW = rig.group.localToWorld(eyeLocal.clone());
    // pitch/roll of the sprung body shifts the head a bit
    cam.position.copy(eyeW);
    let ty = this.headYaw, tp = this.headPitch, tf = this.fov;
    if (this.look) {
      const m = rig.mirrors![this.look];
      const v = m.pos.clone().sub(rig.eye);
      ty = Math.atan2(-v.z, v.x); tp = Math.atan2(v.y, Math.hypot(v.x, v.z)); tf = this.look === 'rear' ? 30 : 26;
      const ts = 1 - Math.exp(-dt * 9);
      this.headYaw += angDiff(ty, this.headYaw) * ts; this.headPitch += (tp - this.headPitch) * ts; this.fov += (tf - this.fov) * ts;
    } else if (this.lookBack) {
      this.headIdle += dt;
      if (this.headIdle > 1.6) { this.lookBack = 0; this.headYaw = 0; this.headPitch = 0; this.fov = 72; }
    } else {
      this.headIdle += dt;
      if (this.headIdle > 3 && (Math.abs(this.headYaw) > 0.01 || Math.abs(this.headPitch) > 0.01)) { const s = 1 - Math.exp(-dt * 2.5); this.headYaw *= 1 - s; this.headPitch *= 1 - s; }
      this.fov += (Math.max(this.fov, 66) - this.fov) * 0; // keep user zoom
    }
    const q = new THREE.Quaternion();
    rig.group.getWorldQuaternion(q);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(WORLD_UP, -Math.PI / 2));
    q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.headPitch, this.headYaw, 0, 'YXZ')));
    cam.quaternion.copy(q);
    cam.up.copy(WORLD_UP);
    cam.fov = this.fov; cam.updateProjectionMatrix();
  }

  /* ------------------------------------------------------------ main loop */
  loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.world || !this.rig) return;
    this.t += dt;
    if (!this.paused) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= 1 / 120 && n < 8) { if (!this.menuMode) this.simulate(1 / 120); this.acc -= 1 / 120; n++; }
      if (this.menuMode) this.acc = 0;
      this.updateGhost(dt);
      this.guideTick(dt);
      this.visuals(dt);
    }
    this.updateCamera(dt);
    this.world.update(dt, this.camera.position, this.t);
    const fp = this.coach.followGhost && this.gPlaying && !this.coach.driveMode ? this.pathAt(this.gS) : this.car;
    this.world.followSun(new THREE.Vector3(fp.x, 0, -fp.y));
    if (this.settings.style === 'real') this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    this.hudT += dt;
    if (this.hudT > 0.05) { this.hudT = 0; this.emitHud(); }
  };

  sensT = 0;
  guideTick(dt: number) {
    this.sensT += dt;
    if (this.sensT > 0.05) {
      this.sensT = 0;
      this.computeSensors();
      this.evalSlot();
      this.updateGuide();
      this.basicHint();
    }
    this.updateParking(dt);
  }

  visuals(dt: number) {
    const c = this.car, rig = this.rig!;
    // sprung body
    const tr = c.accel * 0.006, tl = (c.v * c.v * Math.tan(c.steer)) / this.spec.wb * 0.0035;
    c.pitch += (-tr - c.pitch) * Math.min(1, dt * 6);
    c.roll += (-tl - c.roll) * Math.min(1, dt * 6);
    this.applyPose();
    const reverse = this.gear === 'R';
    const brake = this.brk > 0.05 || this.hbk;
    rig.setLights(brake, reverse, this.headlights);
    if (this.messageT > 0) this.messageT -= dt;
    // chevron flow
    for (const m of this.pathMats) if (m.map) m.map.offset.x -= dt * 0.9;
    if (this.pathGroup) this.pathGroup.visible = this.settings.showPath && this.view !== 'cockpit' ? true : this.settings.showPath;
    // audio
    if (this.audio.ctx && !this.menuMode) {
      this.audio.engine(c.v, this.thr, this.settings.sound && !this.finished);
      if (this.settings.sensors && !this.finished) {
        const s = this.sensorsCache;
        const d = this.gear === 'R' ? Math.min(...s.rear) : this.gear === 'D' ? Math.min(...s.front) : 9;
        if (Math.abs(c.v) > 0.05) this.audio.beep(d, dt);
      }
    }
    // mirrors active only in cockpit; keep head following lookTarget
    this.rig?.setMirrorsVisible(this.view === 'cockpit' && !this.menuMode);
    if (this.world?.ceiling) this.world.ceiling.visible = (this.view === 'cockpit' || this.view === 'chase') && !this.menuMode;
  }

  emitHud() {
    if (!this.onHud) return;
    const c = this.car;
    const s = this.sensorsCache;
    this.onHud({
      speed: c.v, gear: this.gear, steer: this.steerInput, steerDeg: (c.steer / rad(this.spec.maxSteer)) * 540, collisions: this.collisions, time: this.elapsed, view: this.view, handbrake: this.handbrake,
      slot: this.slotInfo, sensors: { front: s.front.slice(), rear: s.rear.slice(), left: s.left.slice(), right: s.right.slice() },
      message: this.messageT > 0 ? this.message : '', messageT: this.messageT, hint: this.hint, throttle: this.thr, brake: this.brk,
      coach: { ...this.coach }, mirror: { left: { ...this.mirrorAdj.left }, right: { ...this.mirrorAdj.right }, rear: { ...this.mirrorAdj.rear } }, look: this.look,
      targetSteer: this.targetSteer, finished: this.finished, paused: this.paused,
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.cancelPlan();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.resize);
    this.canvas.removeEventListener('pointerdown', this.onPD);
    this.canvas.removeEventListener('pointermove', this.onPM);
    this.canvas.removeEventListener('pointerup', this.onPU);
    this.canvas.removeEventListener('pointercancel', this.onPU);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.world?.dispose();
    this.rig?.dispose();
    this.ghost?.dispose();
    this.renderer.dispose();
    void minRadius;
  }
}

function boxOverlapFast(a: Box, b: Box): boolean {
  const dx = b.x - a.x, dy = b.y - a.y;
  const axes: [number, number][] = [[a.c, a.s], [-a.s, a.c], [b.c, b.s], [-b.s, b.c]];
  for (const [ax, ay] of axes) {
    const ra = a.hl * Math.abs(a.c * ax + a.s * ay) + a.hw * Math.abs(-a.s * ax + a.c * ay);
    const rb = b.hl * Math.abs(b.c * ax + b.s * ay) + b.hw * Math.abs(-b.s * ax + b.c * ay);
    if (Math.abs(dx * ax + dy * ay) > ra + rb) return false;
  }
  return true;
}
export type { ObjKind };
