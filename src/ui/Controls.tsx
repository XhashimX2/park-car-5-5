import { useEffect, useRef, useState } from 'react';
import type { GameEngine, GearT, HudState } from '../game/engine';

/* ------------------------------------------------------------------ steering wheel */
export function SteeringWheel({ engine, hud, size }: { engine: GameEngine; hud: HudState; size: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const st = useRef<{ id: number; last: number; angle: number } | null>(null);
  const angleOf = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
  };
  const down = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    st.current = { id: e.pointerId, last: angleOf(e), angle: engine.steerInput * 540 };
    engine.wheelHeld = true;
  };
  const move = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s || s.id !== e.pointerId) return;
    const a = angleOf(e);
    let d = a - s.last;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    s.last = a;
    // screen clockwise (positive atan2 delta) = turn right = negative steer
    s.angle = Math.max(-540, Math.min(540, s.angle - ((d * 180) / Math.PI) * engine.settings.sensitivity));
    engine.setSteer(s.angle / 540);
  };
  const up = () => { st.current = null; engine.wheelHeld = false; };
  const ang = -hud.steer * 540;
  const tgt = hud.targetSteer;
  return (
    <div className="relative select-none touch-none" style={{ width: size, height: size }}>
      <div ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={() => engine.setSteer(0)}
        className="absolute inset-0" style={{ transform: `rotate(${ang}deg)`, transition: 'none' }}>
        <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]">
          <defs>
            <radialGradient id="wh" cx="50%" cy="40%" r="60%"><stop offset="0" stopColor="#3a404c" /><stop offset="1" stopColor="#14171d" /></radialGradient>
            <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#59606e" /><stop offset="0.5" stopColor="#262a33" /><stop offset="1" stopColor="#0f1115" /></linearGradient>
          </defs>
          <circle cx="100" cy="100" r="88" fill="none" stroke="url(#rim)" strokeWidth="20" />
          <circle cx="100" cy="100" r="88" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2" strokeDasharray="3 5" />
          <path d="M18 108 Q100 80 182 108 L182 122 Q100 100 18 122Z" fill="url(#rim)" />
          <path d="M92 118 L84 184 L116 184 L108 118Z" fill="url(#rim)" />
          <circle cx="100" cy="106" r="30" fill="url(#wh)" stroke="#4b5260" strokeWidth="2" />
          <text x="100" y="112" textAnchor="middle" fontSize="15" fontWeight="800" fill="#ff9d1f" fontFamily="system-ui">P</text>
          <rect x="95" y="8" width="10" height="20" rx="3" fill="#ff9d1f" />
        </svg>
      </div>
      {tgt !== null && (
        <div className="absolute inset-0 pointer-events-none" style={{ transform: `rotate(${-tgt * 540}deg)` }}>
          <div className="absolute left-1/2 -translate-x-1/2 -top-2 w-4 h-4 rotate-45 bg-cyan-300 shadow-[0_0_14px_#22d3ee]" />
        </div>
      )}
      <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 text-[10px] font-bold text-white/70 tabular-nums pointer-events-none bg-black/40 px-1.5 rounded">
        {Math.abs(Math.round(hud.steer * 540))}° {hud.steer > 0.01 ? 'L' : hud.steer < -0.01 ? 'R' : ''}
      </div>
      <button onClick={() => engine.setSteer(0)} className="absolute -right-1 top-0 w-8 h-8 rounded-full bg-black/45 border border-white/20 text-white/80 text-sm active:scale-90">⟲</button>
    </div>
  );
}

/* ------------------------------------------------------------------ joystick */
export function Joystick({ engine, size }: { engine: GameEngine; size: number }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const act = useRef<number | null>(null);
  const upd = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const R = r.width / 2;
    let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
    const m = Math.hypot(dx, dy);
    if (m > R * 0.8) { dx = (dx / m) * R * 0.8; dy = (dy / m) * R * 0.8; }
    setKnob({ x: dx, y: dy });
    const v = Math.max(-1, Math.min(1, (dx / (R * 0.8)) * 1.15 * engine.settings.sensitivity));
    engine.setSteer(-v);
  };
  return (
    <div ref={ref} className="relative rounded-full touch-none select-none border border-white/25 bg-gradient-to-b from-white/10 to-black/40 backdrop-blur-sm shadow-[inset_0_0_30px_rgba(0,0,0,0.5)]" style={{ width: size, height: size }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); act.current = e.pointerId; upd(e); }}
      onPointerMove={(e) => { if (act.current === e.pointerId) upd(e); }}
      onPointerUp={() => { act.current = null; setKnob({ x: 0, y: 0 }); engine.setSteer(0); }}
      onPointerCancel={() => { act.current = null; setKnob({ x: 0, y: 0 }); engine.setSteer(0); }}>
      <div className="absolute inset-0 flex items-center justify-between px-3 text-white/40 text-xl font-black pointer-events-none"><span>◀</span><span>▶</span></div>
      <div className="absolute left-1/2 top-1/2 rounded-full bg-gradient-to-b from-cyan-300 to-cyan-600 shadow-[0_6px_16px_rgba(0,0,0,0.6)] border-2 border-white/60"
        style={{ width: size * 0.38, height: size * 0.38, transform: `translate(-50%,-50%) translate(${knob.x}px, ${knob.y * 0.15}px)` }} />
    </div>
  );
}

/* ------------------------------------------------------------------ pedals */
function Pedal({ label, color, onValue, h, w }: { label: string; color: string; onValue: (v: number) => void; h: number; w: number }) {
  const [v, setV] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const id = useRef<number | null>(null);
  const calc = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    const val = 0.22 + 0.78 * f; // top = light touch, bottom = floor it
    setV(val); onValue(val);
  };
  const end = () => { id.current = null; setV(0); onValue(0); };
  return (
    <div ref={ref} className="relative rounded-2xl overflow-hidden touch-none select-none border border-white/25 backdrop-blur-sm" style={{ width: w, height: h, background: 'linear-gradient(180deg,rgba(255,255,255,0.12),rgba(0,0,0,0.45))' }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); id.current = e.pointerId; calc(e); }}
      onPointerMove={(e) => { if (id.current === e.pointerId) calc(e); }} onPointerUp={end} onPointerCancel={end}>
      <div className="absolute bottom-0 left-0 right-0 transition-[height] duration-75" style={{ height: `${v * 100}%`, background: color, opacity: 0.75 }} />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 pointer-events-none">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="w-3/4 h-1 rounded bg-black/35" />)}
        <span className="mt-1 text-[11px] font-black tracking-widest text-white drop-shadow">{label}</span>
      </div>
    </div>
  );
}

export function Pedals({ engine }: { engine: GameEngine }) {
  const th = useRef(0), br = useRef(0);
  const push = () => engine.setPedals(th.current, br.current);
  return (
    <div className="flex items-end gap-3">
      <Pedal label="BRAKE" color="#ef4444" w={96} h={92} onValue={(v) => { br.current = v; push(); }} />
      <Pedal label="GAS" color="#22c55e" w={78} h={140} onValue={(v) => { th.current = v; push(); }} />
    </div>
  );
}

/* ------------------------------------------------------------------ gear selector */
export function GearBox({ engine, hud }: { engine: GameEngine; hud: HudState }) {
  const gears: GearT[] = ['P', 'R', 'N', 'D'];
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex rounded-2xl overflow-hidden border border-white/25 bg-black/40 backdrop-blur-sm">
        {gears.map((g) => (
          <button key={g} onClick={() => engine.setGear(g)}
            className={`w-11 h-11 text-lg font-black transition ${hud.gear === g ? (g === 'R' ? 'bg-red-500 text-white' : g === 'D' ? 'bg-emerald-500 text-white' : g === 'P' ? 'bg-amber-400 text-black' : 'bg-slate-300 text-black') : 'text-white/60 active:bg-white/20'}`}>{g}</button>
        ))}
      </div>
      <button onClick={() => engine.setHandbrake(!engine.handbrake)}
        className={`h-11 px-2.5 rounded-2xl border text-[11px] font-black leading-none ${hud.handbrake ? 'bg-red-500/90 border-red-300 text-white' : 'bg-black/40 border-white/25 text-white/70'}`}>
        <span className="text-base block">(P)</span>HAND
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ speedometer */
export function Speedo({ hud, units }: { hud: HudState; units: 'kmh' | 'mph' }) {
  const v = Math.abs(hud.speed) * (units === 'kmh' ? 3.6 : 2.237);
  const max = units === 'kmh' ? 50 : 31;
  const f = Math.min(1, v / max);
  const R = 46, C = 2 * Math.PI * R * 0.75;
  return (
    <div className="relative w-[96px] h-[96px] select-none pointer-events-none">
      <svg viewBox="0 0 120 120" className="w-full h-full -rotate-[225deg]">
        <circle cx="60" cy="60" r={R} fill="rgba(5,8,14,0.55)" stroke="rgba(255,255,255,0.12)" strokeWidth="9" strokeDasharray={`${C} 999`} strokeLinecap="round" />
        <circle cx="60" cy="60" r={R} fill="none" stroke={hud.gear === 'R' ? '#f87171' : '#22d3ee'} strokeWidth="9" strokeDasharray={`${C * f} 999`} strokeLinecap="round" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="text-2xl font-black text-white tabular-nums leading-none">{v.toFixed(v < 10 ? 1 : 0)}</div>
        <div className="text-[9px] font-bold text-white/60">{units === 'kmh' ? 'KM/H' : 'MPH'}</div>
        <div className={`mt-0.5 text-sm font-black ${hud.gear === 'R' ? 'text-red-400' : hud.gear === 'D' ? 'text-emerald-400' : 'text-amber-300'}`}>{hud.gear}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ parking sensors */
export function SensorWidget({ hud, w, l }: { hud: HudState; w: number; l: number }) {
  const col = (d: number) => (d > 2 ? 'transparent' : d > 1.2 ? '#22c55e' : d > 0.7 ? '#facc15' : d > 0.35 ? '#fb923c' : '#ef4444');
  const bw = 34, bl = Math.min(80, (l / w) * 34);
  const s = hud.sensors;
  const arc = (d: number, i: number, side: 'f' | 'r') => {
    const cx = 50 + (i - 1) * 13;
    const y = side === 'f' ? 50 - bl / 2 - 3 - (Math.min(d, 2) / 2) * 0 : 50 + bl / 2 + 3;
    return <rect key={side + i} x={cx - 6} y={side === 'f' ? y - 5 : y} width="12" height="5" rx="2" fill={col(d)} stroke="rgba(255,255,255,0.12)" />;
  };
  return (
    <div className="pointer-events-none rounded-xl bg-black/40 border border-white/15 backdrop-blur-sm p-1">
      <svg viewBox="0 0 100 130" width="62" height="80">
        <rect x={50 - bw / 2} y={65 - bl / 2} width={bw} height={bl} rx="7" fill="#cbd5e1" opacity="0.9" />
        <rect x={50 - bw / 2 + 4} y={65 - bl / 2 + 12} width={bw - 8} height="12" rx="3" fill="#334155" />
        <g transform="translate(0,15)">{s.front.map((d, i) => arc(d, i, 'f'))}{s.rear.map((d, i) => arc(d, i, 'r'))}</g>
        {s.left.map((d, i) => <rect key={'l' + i} x={50 - bw / 2 - 7} y={65 - bl / 2 + 8 + i * (bl - 26)} width="5" height="14" rx="2" fill={col(d)} />)}
        {s.right.map((d, i) => <rect key={'r' + i} x={50 + bw / 2 + 2} y={65 - bl / 2 + 8 + i * (bl - 26)} width="5" height="14" rx="2" fill={col(d)} />)}
      </svg>
      <div className="text-center text-[9px] font-bold text-white/70 tabular-nums -mt-1">
        {hud.gear === 'R' ? Math.min(...s.rear).toFixed(2) : Math.min(...s.front).toFixed(2)} m
      </div>
    </div>
  );
}

export function useLandscape() {
  const [ok, setOk] = useState(true);
  useEffect(() => {
    const f = () => setOk(window.innerWidth >= window.innerHeight * 1.05 || window.innerWidth > 900);
    f(); window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return ok;
}
