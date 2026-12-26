import { useCallback, useEffect, useRef, useState } from 'react';
import type { MapDef, MapObj, ObjKind, Surface, ThemeId, TimeId, WeatherId } from '../game/types';
import { DEFAULT_SIZE } from '../game/geometry';
import { PARKED_COLORS, VEHICLES, getVehicle } from '../game/vehicles';
import { SURF_COLOR } from '../game/textures';
import { THEME_INFO, TIMES } from '../game/world';

const glass = 'bg-black/55 backdrop-blur-md border border-white/15';
type Sel = string | null; // object id | '#start' | '#slot'

const PALETTE: { kind: ObjKind; icon: string; label: string }[] = [
  { kind: 'car', icon: '🚗', label: 'Car' }, { kind: 'wall', icon: '🧱', label: 'Wall' }, { kind: 'curb', icon: '▬', label: 'Kerb' }, { kind: 'cone', icon: '🔺', label: 'Cone' },
  { kind: 'barrier', icon: '🚧', label: 'Barrier' }, { kind: 'pillar', icon: '⬛', label: 'Pillar' }, { kind: 'tree', icon: '🌳', label: 'Tree' }, { kind: 'palm', icon: '🌴', label: 'Palm' },
  { kind: 'lamp', icon: '💡', label: 'Lamp' }, { kind: 'dumpster', icon: '🗑', label: 'Dumpster' }, { kind: 'bollard', icon: '⚪', label: 'Bollard' }, { kind: 'building', icon: '🏢', label: 'Building' },
  { kind: 'hedge', icon: '🌿', label: 'Hedge' }, { kind: 'bench', icon: '🪑', label: 'Bench' }, { kind: 'area', icon: '🟫', label: 'Ground' }, { kind: 'line', icon: '〰', label: 'Paint line' },
];
const SURFACES: Surface[] = ['asphalt', 'concrete', 'sidewalk', 'paver', 'cobble', 'grass', 'sand', 'dirt', 'water'];
const KIND_COLOR: Partial<Record<ObjKind, string>> = { wall: '#9a9488', curb: '#cfcdc6', cone: '#ff6a13', barrier: '#a9a9a9', pillar: '#7f8186', tree: '#2e7d32', palm: '#3d8a3c', lamp: '#ffd54a', dumpster: '#2c6b4a', bollard: '#ffd23a', building: '#8a7f74', hedge: '#2d5f2a', bench: '#8b6a45' };

let counter = 0;
const nid = () => 'e' + Date.now().toString(36) + (counter++).toString(36);
const deg = (r: number) => (r * 180) / Math.PI;
const rad = (d: number) => (d * Math.PI) / 180;

function carDims(o: MapObj) { const s = getVehicle(o.model || 'sedan'); return { l: s.L, w: s.W }; }

export function Editor({ initial, onSave, onPlay, onBack }: { initial: MapDef; onSave: (m: MapDef) => void; onPlay: (m: MapDef) => void; onBack: () => void }) {
  const [map, setMap] = useState<MapDef>(() => JSON.parse(JSON.stringify(initial)));
  const [sel, setSel] = useState<Sel>(null);
  const [view, setView] = useState({ s: 12, cx: 0, cy: 0 });
  const [snap, setSnap] = useState(true);
  const [tab, setTab] = useState<'add' | 'map'>('add');
  const [msg, setMsg] = useState('');
  const hist = useRef<string[]>([]);
  const ref = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: 'move' | 'rot' | 'pan'; dx: number; dy: number; id: number; moved: boolean } | null>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);

  const push = useCallback((m: MapDef) => { hist.current.push(JSON.stringify(m)); if (hist.current.length > 40) hist.current.shift(); }, []);
  const edit = (fn: (m: MapDef) => void, record = true) => setMap((m) => { if (record) push(m); const c = JSON.parse(JSON.stringify(m)) as MapDef; fn(c); return c; });
  const undo = () => { const s = hist.current.pop(); if (s) setMap(JSON.parse(s)); };
  const flash = (t: string) => { setMsg(t); window.setTimeout(() => setMsg(''), 2200); };

  const getObj = (id: Sel): { x: number; y: number; rot: number; l: number; w: number; o?: MapObj } | null => {
    if (id === '#start') { const s = getVehicle(map.vehicle); return { x: map.start.x, y: map.start.y, rot: map.start.rot, l: s.L, w: s.W }; }
    if (id === '#slot' && map.slot) return { ...map.slot };
    const o = map.objects.find((q) => q.id === id);
    if (!o) return null;
    const d = o.kind === 'car' ? carDims(o) : { l: o.l, w: o.w };
    return { x: o.x, y: o.y, rot: o.rot, ...d, o };
  };

  /* ---------------- drawing */
  useEffect(() => {
    const cv = ref.current, bx = box.current;
    if (!cv || !bx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = bx.clientWidth, H = bx.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0b1018'; g.fillRect(0, 0, W, H);
    const S = view.s;
    const tx = (x: number) => W / 2 + (x - view.cx) * S, ty = (y: number) => H / 2 - (y - view.cy) * S;
    // bounds
    g.fillStyle = '#18202c'; g.fillRect(tx(-map.bounds.w / 2), ty(map.bounds.h / 2), map.bounds.w * S, map.bounds.h * S);
    const withObj = (x: number, y: number, rot: number, fn: () => void) => { g.save(); g.translate(tx(x), ty(y)); g.rotate(-rot); fn(); g.restore(); };
    // areas first
    for (const o of map.objects) if (o.kind === 'area') withObj(o.x, o.y, o.rot, () => { g.fillStyle = SURF_COLOR[o.surface || 'asphalt']; g.globalAlpha = 0.9; g.fillRect(-o.l * S / 2, -o.w * S / 2, o.l * S, o.w * S); g.globalAlpha = 1; });
    // grid
    g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 1;
    const step = S > 18 ? 1 : S > 8 ? 5 : 10;
    for (let x = Math.ceil(-map.bounds.w / 2); x <= map.bounds.w / 2; x += step) { g.beginPath(); g.moveTo(tx(x), ty(-map.bounds.h / 2)); g.lineTo(tx(x), ty(map.bounds.h / 2)); g.stroke(); }
    for (let y = Math.ceil(-map.bounds.h / 2); y <= map.bounds.h / 2; y += step) { g.beginPath(); g.moveTo(tx(-map.bounds.w / 2), ty(y)); g.lineTo(tx(map.bounds.w / 2), ty(y)); g.stroke(); }
    g.strokeStyle = '#ef4444'; g.lineWidth = 2; g.strokeRect(tx(-map.bounds.w / 2), ty(map.bounds.h / 2), map.bounds.w * S, map.bounds.h * S);
    for (const o of map.objects) {
      if (o.kind === 'area') continue;
      withObj(o.x, o.y, o.rot, () => {
        const d = o.kind === 'car' ? carDims(o) : { l: o.l, w: o.w };
        const l = d.l * S, w = d.w * S;
        if (o.kind === 'line') { g.fillStyle = o.color || '#fff'; g.fillRect(-l / 2, -Math.max(1, w * S / S) / 2, l, Math.max(1.5, w)); return; }
        if (o.kind === 'car') {
          g.fillStyle = o.color || '#999'; g.beginPath(); g.roundRect(-l / 2, -w / 2, l, w, w * 0.22); g.fill();
          g.fillStyle = 'rgba(10,20,30,0.75)'; g.fillRect(-l * 0.18, -w * 0.38, l * 0.42, w * 0.76);
          g.fillStyle = '#fff'; g.fillRect(l / 2 - 3, -w / 2 + 2, 3, w * 0.22); g.fillRect(l / 2 - 3, w / 2 - 2 - w * 0.22, 3, w * 0.22);
        } else if (o.kind === 'tree' || o.kind === 'palm') { g.fillStyle = KIND_COLOR[o.kind]!; g.beginPath(); g.arc(0, 0, Math.max(5, 1.4 * S), 0, 7); g.fill(); g.fillStyle = '#5b4330'; g.beginPath(); g.arc(0, 0, Math.max(2, 0.25 * S), 0, 7); g.fill(); }
        else if (o.kind === 'cone' || o.kind === 'bollard' || o.kind === 'lamp') { g.fillStyle = KIND_COLOR[o.kind]!; g.beginPath(); g.arc(0, 0, Math.max(3, l / 2), 0, 7); g.fill(); if (o.kind === 'lamp') { g.strokeStyle = 'rgba(255,213,74,0.4)'; g.beginPath(); g.arc(0, 0, 3 * S, 0, 7); g.stroke(); } }
        else { g.fillStyle = KIND_COLOR[o.kind] || '#888'; g.fillRect(-l / 2, -w / 2, l, w); g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1; g.strokeRect(-l / 2, -w / 2, l, w); }
      });
    }
    // slot
    if (map.slot) withObj(map.slot.x, map.slot.y, map.slot.rot, () => { const l = map.slot!.l * S, w = map.slot!.w * S; g.fillStyle = 'rgba(34,211,238,0.18)'; g.fillRect(-l / 2, -w / 2, l, w); g.strokeStyle = '#22d3ee'; g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeRect(-l / 2, -w / 2, l, w); g.setLineDash([]); g.fillStyle = '#22d3ee'; g.font = 'bold 11px system-ui'; g.fillText('P', -3, 4); });
    // start
    { const sp = getVehicle(map.vehicle); withObj(map.start.x, map.start.y, map.start.rot, () => { const l = sp.L * S, w = sp.W * S; g.fillStyle = 'rgba(250,204,21,0.35)'; g.strokeStyle = '#facc15'; g.lineWidth = 2; g.beginPath(); g.roundRect(-l / 2, -w / 2, l, w, w * 0.2); g.fill(); g.stroke(); g.beginPath(); g.moveTo(l * 0.1, 0); g.lineTo(l * 0.45, 0); g.moveTo(l * 0.33, -w * 0.18); g.lineTo(l * 0.45, 0); g.lineTo(l * 0.33, w * 0.18); g.stroke(); }); }
    // selection
    const so = getObj(sel);
    if (so) withObj(so.x, so.y, so.rot, () => {
      g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.setLineDash([5, 3]); g.strokeRect(-so.l * S / 2 - 3, -so.w * S / 2 - 3, so.l * S + 6, so.w * S + 6); g.setLineDash([]);
      g.fillStyle = '#f97316'; g.beginPath(); g.arc(so.l * S / 2 + 18, 0, 8, 0, 7); g.fill(); g.strokeStyle = '#f97316'; g.beginPath(); g.moveTo(so.l * S / 2 + 3, 0); g.lineTo(so.l * S / 2 + 12, 0); g.stroke();
    });
    // scale bar
    g.fillStyle = '#fff'; g.font = '10px system-ui'; g.fillText(`${(S >= 14 ? 5 : 10)} m`, 20, H - 12); g.fillRect(14, H - 22, (S >= 14 ? 5 : 10) * S, 2);
  }, [map, sel, view]);

  /* ---------------- interaction */
  const toWorld = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: view.cx + (e.clientX - r.left - r.width / 2) / view.s, y: view.cy - (e.clientY - r.top - r.height / 2) / view.s };
  };
  const hit = (wx: number, wy: number): Sel => {
    const test = (x: number, y: number, rot: number, l: number, w: number, minS = 0.9) => {
      const dx = wx - x, dy = wy - y, c = Math.cos(rot), s = Math.sin(rot);
      const lx = dx * c + dy * s, ly = -dx * s + dy * c;
      return Math.abs(lx) <= Math.max(l / 2, minS / 2) && Math.abs(ly) <= Math.max(w / 2, minS / 2);
    };
    const sp = getVehicle(map.vehicle);
    if (test(map.start.x, map.start.y, map.start.rot, sp.L, sp.W)) return '#start';
    for (let i = map.objects.length - 1; i >= 0; i--) {
      const o = map.objects[i];
      if (o.kind === 'area') continue;
      const d = o.kind === 'car' ? carDims(o) : { l: o.l, w: o.w };
      if (test(o.x, o.y, o.rot, d.l, d.w, o.kind === 'line' ? 0.7 : 1.2)) return o.id;
    }
    if (map.slot && test(map.slot.x, map.slot.y, map.slot.rot, map.slot.l, map.slot.w)) return '#slot';
    for (let i = map.objects.length - 1; i >= 0; i--) { const o = map.objects[i]; if (o.kind === 'area' && test(o.x, o.y, o.rot, o.l, o.w)) return o.id; }
    return null;
  };
  const sn = (v: number) => (snap ? Math.round(v * 4) / 4 : v);
  const setPose = (id: Sel, p: Partial<{ x: number; y: number; rot: number; l: number; w: number }>, rec = false) => edit((m) => {
    if (id === '#start') Object.assign(m.start, { x: p.x ?? m.start.x, y: p.y ?? m.start.y, rot: p.rot ?? m.start.rot });
    else if (id === '#slot' && m.slot) Object.assign(m.slot, p);
    else { const o = m.objects.find((q) => q.id === id); if (o) Object.assign(o, p); }
  }, rec);

  const pd = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) { const [a, b] = [...pts.current.values()]; pinch.current = Math.hypot(a.x - b.x, a.y - b.y); drag.current = null; return; }
    const w = toWorld(e);
    const so = getObj(sel);
    if (so) {
      const hx = so.x + Math.cos(so.rot) * (so.l / 2 + 18 / view.s), hy = so.y + Math.sin(so.rot) * (so.l / 2 + 18 / view.s);
      if (Math.hypot(w.x - hx, w.y - hy) < 16 / view.s) { hist.current.push(JSON.stringify(map)); drag.current = { mode: 'rot', dx: 0, dy: 0, id: e.pointerId, moved: false }; return; }
    }
    const h = hit(w.x, w.y);
    if (h) {
      setSel(h);
      const g = getObj(h)!;
      hist.current.push(JSON.stringify(map));
      drag.current = { mode: 'move', dx: g.x - w.x, dy: g.y - w.y, id: e.pointerId, moved: false };
    } else { setSel(null); drag.current = { mode: 'pan', dx: e.clientX, dy: e.clientY, id: e.pointerId, moved: false }; }
  };
  const pm = (e: React.PointerEvent) => {
    const p = pts.current.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current > 0) setView((v) => ({ ...v, s: Math.max(3, Math.min(60, v.s * (d / pinch.current))) }));
      pinch.current = d; return;
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.moved = true;
    if (d.mode === 'pan') { const ddx = e.clientX - d.dx, ddy = e.clientY - d.dy; d.dx = e.clientX; d.dy = e.clientY; setView((v) => ({ ...v, cx: v.cx - ddx / v.s, cy: v.cy + ddy / v.s })); return; }
    const w = toWorld(e);
    if (d.mode === 'move') setPose(sel, { x: sn(w.x + d.dx), y: sn(w.y + d.dy) }, false);
    else { const so = getObj(sel); if (so) { let a = Math.atan2(w.y - so.y, w.x - so.x); if (snap) a = Math.round(a / rad(5)) * rad(5); setPose(sel, { rot: a }, false); } }
  };
  const pu = (e: React.PointerEvent) => { pts.current.delete(e.pointerId); pinch.current = 0; if (drag.current?.id === e.pointerId) drag.current = null; };

  /* ---------------- actions */
  const add = (kind: ObjKind) => {
    const d = DEFAULT_SIZE[kind];
    const o: MapObj = { id: nid(), kind, x: sn(view.cx), y: sn(view.cy), rot: 0, l: d.l, w: d.w };
    if (kind === 'car') { o.model = 'sedan'; o.color = PARKED_COLORS[Math.floor(Math.random() * PARKED_COLORS.length)]; }
    if (kind === 'area') o.surface = 'asphalt';
    if (kind === 'building') o.h = 14;
    if (kind === 'line') o.color = '#ffffff';
    edit((m) => { m.objects.push(o); });
    setSel(o.id);
  };
  const del = () => { if (!sel || sel.startsWith('#')) { if (sel === '#slot') edit((m) => { m.slot = null; }); return; } edit((m) => { m.objects = m.objects.filter((o) => o.id !== sel); }); setSel(null); };
  const dup = () => { const o = map.objects.find((q) => q.id === sel); if (!o) return; const c = { ...o, id: nid(), x: o.x + 1, y: o.y - 1 }; edit((m) => { m.objects.push(c); }); setSel(c.id); };
  const back = (front: boolean) => edit((m) => { const i = m.objects.findIndex((o) => o.id === sel); if (i < 0) return; const [o] = m.objects.splice(i, 1); if (front) m.objects.push(o); else m.objects.unshift(o); });
  const addSlot = () => { if (map.slot) { setSel('#slot'); return; } const sp = getVehicle(map.vehicle); edit((m) => { m.slot = { x: sn(view.cx), y: sn(view.cy), rot: Math.PI / 2, w: sp.W + 0.7, l: sp.L + 0.7, type: 'perpendicular' }; }); setSel('#slot'); };
  const autoSlot = () => {
    // fit the slot to the vehicle
    const sp = getVehicle(map.vehicle);
    edit((m) => { if (m.slot) { m.slot.w = +(sp.W + 0.6).toFixed(2); m.slot.l = +(sp.L + (m.slot.type === 'parallel' ? 2.2 : 0.8)).toFixed(2); } });
    flash('Slot sized for ' + sp.name);
  };
  const save = () => { onSave(map); flash('Saved!'); };
  const so = getObj(sel);
  const f = (v: number, d = 2) => (Number.isFinite(v) ? +v.toFixed(d) : 0);
  const Num = ({ label, v, on, step = 0.25 }: { label: string; v: number; on: (n: number) => void; step?: number }) => (
    <label className="flex items-center gap-1 text-[10px] text-white/70"><span className="w-6">{label}</span><input type="number" step={step} value={f(v)} onChange={(e) => on(parseFloat(e.target.value) || 0)} className="w-full min-w-0 rounded bg-white/10 border border-white/15 px-1.5 py-1 text-white text-xs outline-none" /></label>
  );

  return (
    <div className="absolute inset-0 pointer-events-auto bg-[#080c13] text-white flex flex-col">
      <div className={`flex items-center gap-2 px-2 py-1.5 ${glass}`}>
        <button onClick={onBack} className="w-9 h-9 rounded-xl bg-white/10 font-black">◀</button>
        <input value={map.name} onChange={(e) => edit((m) => { m.name = e.target.value; }, false)} className="w-40 rounded-lg bg-white/10 border border-white/15 px-2 py-1.5 text-sm font-bold outline-none" />
        <button onClick={undo} className="px-2.5 h-9 rounded-xl bg-white/10 text-xs font-bold">↶ Undo</button>
        <button onClick={() => setSnap(!snap)} className={`px-2.5 h-9 rounded-xl text-xs font-bold ${snap ? 'bg-cyan-500/70' : 'bg-white/10'}`}>Snap</button>
        <button onClick={() => setView((v) => ({ ...v, s: Math.min(60, v.s * 1.25) }))} className="w-9 h-9 rounded-xl bg-white/10 font-black">＋</button>
        <button onClick={() => setView((v) => ({ ...v, s: Math.max(3, v.s / 1.25) }))} className="w-9 h-9 rounded-xl bg-white/10 font-black">－</button>
        <button onClick={() => setView({ s: Math.min(window.innerWidth * 0.55 / map.bounds.w, window.innerHeight * 0.75 / map.bounds.h), cx: 0, cy: 0 })} className="px-2.5 h-9 rounded-xl bg-white/10 text-xs font-bold">Fit</button>
        <div className="flex-1 text-center text-xs text-emerald-300 font-bold">{msg}</div>
        <button onClick={save} className="px-3 h-9 rounded-xl bg-emerald-400 text-black text-xs font-black">💾 Save</button>
        <button onClick={() => { if (!map.slot) { flash('Add a parking slot first (P button)'); return; } onSave(map); onPlay(map); }} className="px-3 h-9 rounded-xl bg-gradient-to-r from-cyan-300 to-emerald-300 text-black text-xs font-black">▶ Test play</button>
      </div>
      <div className="flex-1 min-h-0 flex">
        <div className={`w-[168px] flex flex-col ${glass} border-t-0`}>
          <div className="flex text-[11px] font-bold">{(['add', 'map'] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={`flex-1 py-1.5 ${tab === t ? 'bg-cyan-500/40' : 'bg-white/5'}`}>{t === 'add' ? 'ADD' : 'MAP'}</button>)}</div>
          {tab === 'add' ? (
            <div className="flex-1 overflow-y-auto p-1.5 grid grid-cols-3 gap-1 content-start">
              {PALETTE.map((p) => <button key={p.kind} onClick={() => add(p.kind)} className="rounded-lg bg-white/8 bg-white/10 py-1.5 text-center active:bg-cyan-500/40"><div className="text-lg leading-none">{p.icon}</div><div className="text-[8px] font-bold mt-0.5">{p.label}</div></button>)}
              <button onClick={addSlot} className="col-span-3 rounded-lg bg-cyan-500/30 border border-cyan-300/50 py-1.5 text-[11px] font-black">🅿 Parking slot</button>
              <button onClick={() => setSel('#start')} className="col-span-3 rounded-lg bg-amber-400/30 border border-amber-300/50 py-1.5 text-[11px] font-black">🚩 Start position</button>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-2 space-y-2 text-[11px]">
              <label className="block">Theme<select value={map.theme} onChange={(e) => edit((m) => { m.theme = e.target.value as ThemeId; })} className="w-full mt-0.5 rounded bg-white/10 border border-white/15 p-1 text-xs">{(Object.keys(THEME_INFO) as ThemeId[]).map((t) => <option key={t} value={t} className="text-black">{THEME_INFO[t].name}</option>)}</select></label>
              <label className="block">Vehicle<select value={map.vehicle} onChange={(e) => edit((m) => { m.vehicle = e.target.value; })} className="w-full mt-0.5 rounded bg-white/10 border border-white/15 p-1 text-xs">{VEHICLES.map((v) => <option key={v.id} value={v.id} className="text-black">{v.name}</option>)}</select></label>
              <label className="block">Time<select value={map.time} onChange={(e) => edit((m) => { m.time = e.target.value as TimeId; })} className="w-full mt-0.5 rounded bg-white/10 border border-white/15 p-1 text-xs">{(Object.keys(TIMES) as TimeId[]).map((t) => <option key={t} value={t} className="text-black">{TIMES[t].name}</option>)}</select></label>
              <label className="block">Weather<select value={map.weather} onChange={(e) => edit((m) => { m.weather = e.target.value as WeatherId; })} className="w-full mt-0.5 rounded bg-white/10 border border-white/15 p-1 text-xs">{['clear', 'fog', 'rain', 'snow'].map((t) => <option key={t} value={t} className="text-black capitalize">{t}</option>)}</select></label>
              <Num label="W" v={map.bounds.w} step={2} on={(n) => edit((m) => { m.bounds.w = Math.max(20, Math.min(160, n)); })} />
              <Num label="H" v={map.bounds.h} step={2} on={(n) => edit((m) => { m.bounds.h = Math.max(16, Math.min(120, n)); })} />
              <div className="text-white/50 leading-tight">Map size in metres. The red rectangle is the play area edge.</div>
              <label className="block">Description<textarea value={map.desc} onChange={(e) => edit((m) => { m.desc = e.target.value; }, false)} rows={3} className="w-full mt-0.5 rounded bg-white/10 border border-white/15 p-1 text-xs outline-none" /></label>
            </div>
          )}
        </div>
        <div ref={box} className="flex-1 relative touch-none overflow-hidden" onWheel={(e) => setView((v) => ({ ...v, s: Math.max(3, Math.min(60, v.s * (e.deltaY < 0 ? 1.1 : 0.9))) }))}>
          <canvas ref={ref} onPointerDown={pd} onPointerMove={pm} onPointerUp={pu} onPointerCancel={pu} className="absolute inset-0 touch-none" />
          <div className="absolute left-2 bottom-2 text-[10px] text-white/50 pointer-events-none bg-black/40 rounded px-2 py-1">Tap to select · drag to move · orange handle rotates · drag empty space to pan · pinch to zoom</div>
        </div>
        <div className={`w-[200px] ${glass} border-t-0 overflow-y-auto p-2 space-y-2 text-xs`}>
          {!so && <div className="text-white/55 text-[11px] leading-snug">Select an object, the slot (🅿) or the start (🚩) to edit it. Use <b>ADD</b> to place new items at the centre of the view, <b>MAP</b> for theme, size, time and weather. Press <b>Test play</b> to drive your map.</div>}
          {so && (
            <>
              <div className="font-black text-sm text-cyan-300">{sel === '#start' ? '🚩 Start position' : sel === '#slot' ? '🅿 Parking slot' : so.o ? DEFAULT_SIZE[so.o.kind].name : ''}</div>
              <div className="grid grid-cols-2 gap-1.5">
                <Num label="X" v={so.x} on={(n) => setPose(sel, { x: n }, true)} />
                <Num label="Y" v={so.y} on={(n) => setPose(sel, { y: n }, true)} />
                <Num label="∠°" v={deg(so.rot)} step={5} on={(n) => setPose(sel, { rot: rad(n) }, true)} />
                {sel !== '#start' && !(so.o && so.o.kind === 'car') && <><Num label="L" v={so.l} on={(n) => setPose(sel, { l: Math.max(0.1, n) }, true)} /><Num label="W" v={so.w} on={(n) => setPose(sel, { w: Math.max(0.05, n) }, true)} /></>}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[-90, -15, 15, 90].map((d) => <button key={d} onClick={() => setPose(sel, { rot: so.rot + rad(d) }, true)} className="py-1.5 rounded-lg bg-white/10 text-[10px] font-bold">{d > 0 ? '+' : ''}{d}°</button>)}
              </div>
              {so.o?.kind === 'car' && (
                <>
                  <label className="block text-[10px]">Model<select value={so.o.model} onChange={(e) => edit((m) => { const o = m.objects.find((q) => q.id === sel); if (o) o.model = e.target.value; })} className="w-full mt-0.5 rounded bg-white/10 border border-white/15 p-1 text-xs">{VEHICLES.map((v) => <option key={v.id} value={v.id} className="text-black">{v.name} ({v.L}m)</option>)}</select></label>
                  <div className="flex gap-1 flex-wrap">{PARKED_COLORS.map((c) => <button key={c} onClick={() => edit((m) => { const o = m.objects.find((q) => q.id === sel); if (o) o.color = c; })} className="w-5 h-5 rounded-full border border-white/40" style={{ background: c }} />)}</div>
                </>
              )}
              {so.o?.kind === 'area' && <label className="block text-[10px]">Surface<select value={so.o.surface} onChange={(e) => edit((m) => { const o = m.objects.find((q) => q.id === sel); if (o) o.surface = e.target.value as Surface; })} className="w-full mt-0.5 rounded bg-white/10 border border-white/15 p-1 text-xs">{SURFACES.map((s) => <option key={s} value={s} className="text-black capitalize">{s}</option>)}</select></label>}
              {so.o && (so.o.kind === 'building' || so.o.kind === 'wall' || so.o.kind === 'pillar') && <Num label="H" v={so.o.h ?? (so.o.kind === 'building' ? 12 : 3)} step={1} on={(n) => edit((m) => { const o = m.objects.find((q) => q.id === sel); if (o) o.h = n; })} />}
              {so.o?.kind === 'line' && <input type="color" value={so.o.color || '#ffffff'} onChange={(e) => edit((m) => { const o = m.objects.find((q) => q.id === sel); if (o) o.color = e.target.value; }, false)} className="w-full h-7 rounded" />}
              {sel === '#slot' && map.slot && (
                <>
                  <label className="block text-[10px]">Slot type<select value={map.slot.type} onChange={(e) => edit((m) => { if (m.slot) m.slot.type = e.target.value as 'parallel'; })} className="w-full mt-0.5 rounded bg-white/10 border border-white/15 p-1 text-xs">{['parallel', 'perpendicular', 'angled'].map((s) => <option key={s} value={s} className="text-black capitalize">{s}</option>)}</select></label>
                  <button onClick={autoSlot} className="w-full py-1.5 rounded-lg bg-cyan-500/30 border border-cyan-300/40 text-[10px] font-bold">Fit slot to my vehicle</button>
                  <div className="text-[9px] text-white/50 leading-tight">Slot rotation = the direction the parked car points. Its length (L) runs along that direction.</div>
                </>
              )}
              {sel !== '#start' && sel !== '#slot' && (
                <div className="grid grid-cols-2 gap-1">
                  <button onClick={dup} className="py-1.5 rounded-lg bg-white/10 text-[10px] font-bold">⧉ Duplicate</button>
                  <button onClick={del} className="py-1.5 rounded-lg bg-red-500/40 text-[10px] font-bold">🗑 Delete</button>
                  <button onClick={() => back(true)} className="py-1.5 rounded-lg bg-white/10 text-[10px] font-bold">⬆ Front</button>
                  <button onClick={() => back(false)} className="py-1.5 rounded-lg bg-white/10 text-[10px] font-bold">⬇ Back</button>
                </div>
              )}
              {sel === '#slot' && <button onClick={del} className="w-full py-1.5 rounded-lg bg-red-500/40 text-[10px] font-bold">🗑 Remove slot</button>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
