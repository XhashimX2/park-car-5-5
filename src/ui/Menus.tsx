import { useEffect, useRef, useState } from 'react';
import type { GameEngine, Settings } from '../game/engine';
import type { MapDef, TimeId, WeatherId } from '../game/types';
import { VEHICLES, getVehicle, minRadius } from '../game/vehicles';
import { TIMES, THEME_INFO } from '../game/world';
import type { Garage, Progress } from './store';

const glass = 'bg-black/50 backdrop-blur-md border border-white/15';
export const Btn = ({ children, onClick, kind = 'glass', className = '' }: { children: React.ReactNode; onClick?: () => void; kind?: 'primary' | 'glass' | 'warn'; className?: string }) => (
  <button onClick={onClick} className={`rounded-2xl px-5 py-3 font-black tracking-wide active:scale-95 transition ${kind === 'primary' ? 'bg-gradient-to-r from-cyan-300 to-emerald-300 text-black shadow-[0_0_24px_rgba(34,211,238,0.45)]' : kind === 'warn' ? 'bg-amber-400 text-black' : `${glass} text-white hover:bg-white/15`} ${className}`}>{children}</button>
);
export const Header = ({ title, onBack, right }: { title: string; onBack: () => void; right?: React.ReactNode }) => (
  <div className="flex items-center gap-3 px-4 py-3">
    <button onClick={onBack} className={`w-10 h-10 rounded-xl ${glass} text-white font-black active:scale-90`}>◀</button>
    <div className="text-xl font-black text-white tracking-wide flex-1">{title}</div>
    {right}
  </div>
);

/* ------------------------------------------------------------------ splash */
export function Splash({ onStart }: { onStart: () => void }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(ellipse_at_center,#12304d_0%,#05070d_70%)] text-white pointer-events-auto" onClick={onStart}>
      <div className="text-center px-6">
        <div className="text-[11px] tracking-[0.5em] text-cyan-300 font-bold">PRECISION PARKING SIMULATOR</div>
        <h1 className="mt-2 text-6xl sm:text-7xl font-black italic tracking-tight bg-gradient-to-r from-cyan-200 via-white to-amber-300 bg-clip-text text-transparent">PARK MASTER</h1>
        <div className="mt-1 text-sm text-white/60">Real car dimensions · real mirrors · AI parking coach · map editor</div>
        <button className="mt-8 px-10 py-4 rounded-2xl bg-gradient-to-r from-cyan-300 to-emerald-300 text-black font-black text-lg animate-pulse shadow-[0_0_40px_rgba(34,211,238,0.5)]">TAP TO START</button>
        <div className="mt-4 text-[11px] text-white/45">Best played in landscape · fullscreen · sound on</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ main menu */
export function MainMenu({ go, onFree, progress, total }: { go: (s: 'levels' | 'garage' | 'settings' | 'editor' | 'maps') => void; onFree: () => void; progress: Progress; total: number }) {
  const stars = Object.values(progress.stars).reduce((a, b) => a + b, 0);
  return (
    <div className="absolute inset-0 flex items-center pointer-events-auto text-white bg-gradient-to-r from-black/80 via-black/35 to-transparent">
      <div className="pl-8 sm:pl-14 w-[min(460px,90vw)]">
        <div className="text-[10px] tracking-[0.5em] text-cyan-300 font-bold">PRECISION PARKING SIMULATOR</div>
        <h1 className="text-5xl sm:text-6xl font-black italic leading-none bg-gradient-to-r from-cyan-200 via-white to-amber-300 bg-clip-text text-transparent">PARK<br />MASTER</h1>
        <div className="mt-2 text-xs text-white/70 flex gap-3"><span>★ {stars} / {total * 3}</span><span>10 levels · 7 vehicles · 5 times of day</span></div>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <Btn kind="primary" onClick={() => go('levels')} className="col-span-2 text-lg py-4">▶ CAMPAIGN</Btn>
          <Btn onClick={onFree}>🏁 Free Drive</Btn>
          <Btn onClick={() => go('garage')}>🚗 Garage</Btn>
          <Btn onClick={() => go('maps')}>🗺 My Maps</Btn>
          <Btn onClick={() => go('editor')}>✏️ Map Editor</Btn>
          <Btn onClick={() => go('settings')} className="col-span-2">⚙ Settings</Btn>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ level select / briefing */
export interface Launch { map: MapDef; index: number; vehicle: string; time: TimeId; weather: WeatherId; }

export function LevelSelect({ title, maps, progress, garage, engine, onBack, onPlay, onEdit, onDelete }: {
  title: string; maps: MapDef[]; progress: Progress; garage: Garage; engine: GameEngine; onBack: () => void; onPlay: (l: Launch) => void; onEdit?: (m: MapDef) => void; onDelete?: (m: MapDef) => void;
}) {
  const [sel, setSel] = useState(0);
  const map = maps[Math.min(sel, maps.length - 1)];
  const [veh, setVeh] = useState<string | null>(null);
  const [time, setTime] = useState<TimeId | null>(null);
  const [weather, setWeather] = useState<WeatherId | null>(null);
  const vId = veh || garage.vehicle || map?.vehicle || 'hatch';
  const tId = time || map?.time || 'noon';
  const wId = weather || map?.weather || 'clear';
  const timer = useRef<number | null>(null);
  useEffect(() => { setVeh(null); setTime(null); setWeather(null); }, [sel]);
  useEffect(() => {
    if (!map) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = window.setTimeout(() => engine.loadMap(map, { vehicle: vId, time: tId, weather: wId, menu: true, color: garage.color || undefined }), 160);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [map, vId, tId, wId, engine, garage.color]);
  if (!map) return (
    <div className="absolute inset-0 pointer-events-auto text-white bg-black/60"><Header title={title} onBack={onBack} /><div className="p-8 text-white/70">No maps yet. Create one in the Map Editor.</div></div>
  );
  const sp = getVehicle(vId);
  return (
    <div className="absolute inset-0 pointer-events-auto text-white flex flex-col bg-gradient-to-b from-black/75 via-black/20 to-black/80">
      <Header title={title} onBack={onBack} />
      <div className="flex-1 min-h-0 flex gap-3 px-4 pb-4">
        <div className="w-[34%] max-w-[330px] overflow-y-auto space-y-2 pr-1">
          {maps.map((m, i) => {
            const st = progress.stars[m.id] || 0;
            return (
              <button key={m.id} onClick={() => setSel(i)} className={`w-full text-left rounded-2xl p-2.5 border transition ${i === sel ? 'bg-cyan-500/25 border-cyan-300/80' : `${glass}`}`}>
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-emerald-400 text-black font-black grid place-items-center">{i + 1}</div>
                  <div className="flex-1 min-w-0">
                    <div className="font-extrabold text-sm truncate">{m.name}</div>
                    <div className="text-[10px] text-white/60">{THEME_INFO[m.theme].name} · {TIMES[m.time].icon} · {'●'.repeat(m.difficulty)}<span className="text-white/20">{'●'.repeat(5 - m.difficulty)}</span></div>
                  </div>
                  <div className="text-amber-300 text-sm tracking-tighter">{[1, 2, 3].map((k) => <span key={k} className={k <= st ? '' : 'text-white/15'}>★</span>)}</div>
                </div>
              </button>
            );
          })}
        </div>
        <div className={`flex-1 min-w-0 rounded-3xl p-4 ${glass} overflow-y-auto`}>
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <div className="text-2xl font-black">{map.name}</div>
              <p className="text-xs text-white/75 mt-1 leading-snug">{map.desc}</p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold">
                <span className="px-2 py-1 rounded-lg bg-white/10">{THEME_INFO[map.theme].name}</span>
                <span className="px-2 py-1 rounded-lg bg-white/10">Map {map.bounds.w}×{map.bounds.h} m</span>
                <span className="px-2 py-1 rounded-lg bg-white/10">{map.slot ? map.slot.type : 'free drive'}</span>
                {map.par > 0 && <span className="px-2 py-1 rounded-lg bg-white/10">Par {Math.floor(map.par / 60)}:{String(map.par % 60).padStart(2, '0')}</span>}
              </div>
            </div>
            {map.custom && <div className="flex flex-col gap-1">{onEdit && <button onClick={() => onEdit(map)} className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-bold">✏️ Edit</button>}{onDelete && <button onClick={() => { onDelete(map); setSel(0); }} className="px-3 py-1.5 rounded-lg bg-red-500/30 text-xs font-bold">🗑 Delete</button>}</div>}
          </div>
          <div className="mt-3 text-[10px] font-bold tracking-widest text-white/50">VEHICLE</div>
          <div className="flex gap-1 flex-wrap mt-1">
            {VEHICLES.map((v) => <button key={v.id} onClick={() => setVeh(v.id)} className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${vId === v.id ? 'bg-cyan-500/70 border-cyan-200' : 'bg-white/5 border-white/10'}`}>{v.name}{v.id === map.vehicle ? ' ★' : ''}</button>)}
          </div>
          <div className="mt-1 text-[10px] text-white/55">{sp.brand}: {sp.L.toFixed(2)} × {sp.W.toFixed(2)} × {sp.H.toFixed(2)} m · wheelbase {sp.wb.toFixed(2)} m · turning circle {(minRadius(sp) * 2).toFixed(1)} m</div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <div className="text-[10px] font-bold tracking-widest text-white/50">TIME OF DAY</div>
              <div className="flex gap-1 mt-1">{(Object.keys(TIMES) as TimeId[]).map((k) => <button key={k} onClick={() => setTime(k)} className={`flex-1 py-1 rounded-lg border text-center ${tId === k ? 'bg-cyan-500/70 border-cyan-200' : 'bg-white/5 border-white/10'}`}><div className="text-base">{TIMES[k].icon}</div><div className="text-[8px] font-bold">{TIMES[k].name}</div></button>)}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold tracking-widest text-white/50">WEATHER</div>
              <div className="flex gap-1 mt-1">{(['clear', 'fog', 'rain', 'snow'] as WeatherId[]).map((k) => <button key={k} onClick={() => setWeather(k)} className={`flex-1 py-1 rounded-lg border text-center ${wId === k ? 'bg-cyan-500/70 border-cyan-200' : 'bg-white/5 border-white/10'}`}><div className="text-base">{{ clear: '☀️', fog: '🌫️', rain: '🌧️', snow: '❄️' }[k]}</div><div className="text-[8px] font-bold capitalize">{k}</div></button>)}</div>
            </div>
          </div>
          <Btn kind="primary" className="w-full mt-4 text-lg" onClick={() => onPlay({ map, index: maps.indexOf(map), vehicle: vId, time: tId, weather: wId })}>▶ START</Btn>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ garage */
export function GarageScreen({ garage, setGarage, engine, map, onBack }: { garage: Garage; setGarage: (g: Garage) => void; engine: GameEngine; map: MapDef; onBack: () => void }) {
  const [id, setId] = useState(garage.vehicle || 'hatch');
  const sp = getVehicle(id);
  const [color, setColor] = useState(garage.color || sp.colors[0]);
  useEffect(() => { engine.loadMap(map, { vehicle: id, color, menu: true }); }, [id, engine, map]); // eslint-disable-line
  useEffect(() => { engine.setColor(color); }, [color, engine]);
  const bar = (label: string, v: number, max: number, unit: string) => (
    <div><div className="flex justify-between text-[10px] text-white/70"><span>{label}</span><b className="text-white">{v.toFixed(2)} {unit}</b></div><div className="h-1.5 rounded bg-white/10"><div className="h-full rounded bg-gradient-to-r from-cyan-300 to-emerald-300" style={{ width: `${(v / max) * 100}%` }} /></div></div>
  );
  return (
    <div className="absolute inset-0 pointer-events-auto text-white flex flex-col bg-gradient-to-l from-black/80 via-black/15 to-transparent">
      <Header title="Garage" onBack={onBack} />
      <div className="flex-1 min-h-0 flex justify-end px-4 pb-4 gap-3">
        <div className="w-[190px] overflow-y-auto space-y-1.5">
          {VEHICLES.map((v) => <button key={v.id} onClick={() => { setId(v.id); setColor(v.colors[0]); }} className={`w-full text-left rounded-xl p-2 border ${id === v.id ? 'bg-cyan-500/30 border-cyan-300' : glass}`}><div className="text-sm font-extrabold">{v.name}</div><div className="text-[10px] text-white/60">{v.brand}</div></button>)}
        </div>
        <div className={`w-[min(340px,44vw)] rounded-3xl p-4 ${glass} overflow-y-auto`}>
          <div className="text-xl font-black">{sp.name}</div>
          <div className="text-[11px] text-white/60 mb-2">{sp.brand} · exact dimensions</div>
          <div className="space-y-2">
            {bar('Length', sp.L, 6.2, 'm')}{bar('Width', sp.W, 2.2, 'm')}{bar('Height', sp.H, 2.2, 'm')}{bar('Wheelbase', sp.wb, 4, 'm')}
            {bar('Turning circle', minRadius(sp) * 2, 12, 'm')}{bar('Steering lock', sp.maxSteer, 42, '°')}
          </div>
          <div className="mt-3 text-[10px] font-bold tracking-widest text-white/50">PAINT</div>
          <div className="flex gap-2 mt-1 flex-wrap">{[...sp.colors, '#ffffff', '#ff7a00', '#14b8a6', '#a855f7'].map((c) => <button key={c} onClick={() => setColor(c)} className={`w-8 h-8 rounded-full border-2 ${color === c ? 'border-white scale-110' : 'border-white/20'}`} style={{ background: c }} />)}</div>
          <Btn kind="primary" className="w-full mt-4" onClick={() => { setGarage({ vehicle: id, color }); onBack(); }}>✔ USE THIS CAR</Btn>
          <button onClick={() => { setGarage({ vehicle: null, color }); onBack(); }} className="w-full mt-2 text-[11px] text-white/60 underline">Use each level's recommended vehicle</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ settings */
export function SettingsScreen({ settings, setSettings, onBack }: { settings: Settings; setSettings: (s: Partial<Settings>) => void; onBack: () => void }) {
  const Row = ({ label, children, sub }: { label: string; children: React.ReactNode; sub?: string }) => (
    <div className="flex items-center gap-3 py-2 border-b border-white/10"><div className="flex-1"><div className="text-sm font-bold">{label}</div>{sub && <div className="text-[10px] text-white/50">{sub}</div>}</div>{children}</div>
  );
  const Seg = <T extends string>({ value, opts, on }: { value: T; opts: [T, string][]; on: (v: T) => void }) => (
    <div className="flex gap-1">{opts.map(([k, l]) => <button key={k} onClick={() => on(k)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${value === k ? 'bg-cyan-500/70 border-cyan-200' : 'bg-white/5 border-white/10'}`}>{l}</button>)}</div>
  );
  const Sw = ({ v, on }: { v: boolean; on: (b: boolean) => void }) => <button onClick={() => on(!v)} className={`w-12 h-7 rounded-full border transition relative ${v ? 'bg-emerald-500 border-emerald-200' : 'bg-white/10 border-white/20'}`}><span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white transition-all ${v ? 'left-[22px]' : 'left-0.5'}`} /></button>;
  return (
    <div className="absolute inset-0 pointer-events-auto text-white flex flex-col bg-black/70 backdrop-blur-sm">
      <Header title="Settings" onBack={onBack} />
      <div className="flex-1 overflow-y-auto px-6 pb-6 max-w-3xl w-full mx-auto">
        <Row label="Graphics quality" sub="Resolution, shadows, mirror sharpness"><Seg value={settings.quality} on={(v) => setSettings({ quality: v })} opts={[['low', 'Low'], ['medium', 'Med'], ['high', 'High'], ['ultra', 'Ultra']]} /></Row>
        <Row label="Render style" sub="3D realistic cars + lighting, or light simple flat style"><Seg value={settings.style} on={(v) => setSettings({ style: v })} opts={[['real', '3D Realistic'], ['lite', 'Lite']]} /></Row>
        <Row label="Touch steering"><Seg value={settings.control} on={(v) => setSettings({ control: v })} opts={[['wheel', 'Steering wheel'], ['joystick', 'Joystick']]} /></Row>
        <Row label="Steering sensitivity"><input type="range" min={0.5} max={2} step={0.1} value={settings.sensitivity} onChange={(e) => setSettings({ sensitivity: parseFloat(e.target.value) })} className="w-40 accent-cyan-300" /></Row>
        <Row label="Control size"><input type="range" min={0.7} max={1.4} step={0.05} value={settings.wheelSize} onChange={(e) => setSettings({ wheelSize: parseFloat(e.target.value) })} className="w-40 accent-cyan-300" /></Row>
        <Row label="Wheel returns to centre" sub="Off = wheel stays where you leave it, like a real car"><Sw v={settings.autoCenter} on={(b) => setSettings({ autoCenter: b })} /></Row>
        <Row label="Driver seat side"><Seg value={settings.lhd ? 'l' : 'r'} on={(v) => setSettings({ lhd: v === 'l' })} opts={[['l', 'Left-hand drive'], ['r', 'Right-hand drive']]} /></Row>
        <Row label="Speed units"><Seg value={settings.units} on={(v) => setSettings({ units: v })} opts={[['kmh', 'km/h'], ['mph', 'mph']]} /></Row>
        <Row label="Sound"><Sw v={settings.sound} on={(b) => setSettings({ sound: b })} /></Row>
        <Row label="Parking sensors (display + beeps)"><Sw v={settings.sensors} on={(b) => setSettings({ sensors: b })} /></Row>
        <Row label="On-screen hints"><Sw v={settings.hints} on={(b) => setSettings({ hints: b })} /></Row>
        <Row label="Show AI path on the ground"><Sw v={settings.showPath} on={(b) => setSettings({ showPath: b })} /></Row>
        <Row label="Top view rotates with car"><Sw v={settings.topRotate} on={(b) => setSettings({ topRotate: b })} /></Row>
      </div>
    </div>
  );
}
