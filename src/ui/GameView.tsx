import { useEffect, useState } from 'react';
import type { GameEngine, HudState, ResultInfo, Settings, ViewMode } from '../game/engine';
import type { MapDef, TimeId, WeatherId } from '../game/types';
import type { MirrorId } from '../game/carModel';
import { TIMES } from '../game/world';
import { CoachPanel } from './CoachPanel';
import { Joystick, Pedals, GearBox, SensorWidget, Speedo, SteeringWheel } from './Controls';

export const fmtTime = (t: number) => `${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, '0')}`;

const glass = 'bg-black/45 backdrop-blur-md border border-white/15';
const IconBtn = ({ on, onClick, children, label }: { on?: boolean; onClick: () => void; children: React.ReactNode; label?: string }) => (
  <button onClick={onClick} className={`h-10 min-w-10 px-2.5 rounded-xl text-sm font-extrabold text-white active:scale-95 transition flex items-center justify-center gap-1 ${on ? 'bg-cyan-500/80 border border-cyan-200' : glass}`}>{children}{label && <span className="text-[10px] hidden sm:inline">{label}</span>}</button>
);

const VIEWS: { id: ViewMode; icon: string; label: string }[] = [
  { id: 'chase', icon: '🚘', label: 'Chase' }, { id: 'top', icon: '🛰️', label: 'Top' }, { id: 'cockpit', icon: '🧑‍✈️', label: 'Driver' }, { id: 'overview', icon: '🗺️', label: 'Map' },
];
const WEATHER: { id: WeatherId; icon: string }[] = [{ id: 'clear', icon: '☀️' }, { id: 'fog', icon: '🌫️' }, { id: 'rain', icon: '🌧️' }, { id: 'snow', icon: '❄️' }];

export function ScenePanel({ engine, settings, setSettings, hud }: { engine: GameEngine; settings: Settings; setSettings: (s: Partial<Settings>) => void; hud?: HudState }) {
  const [t, setT] = useState<TimeId>(engine.time);
  const [w, setW] = useState<WeatherId>(engine.weather);
  void hud;
  return (
    <div className={`pointer-events-auto rounded-2xl p-3 w-[300px] text-white ${glass} bg-[#070d18]/90`}>
      <div className="text-[10px] font-bold tracking-widest text-white/50 mb-1">TIME OF DAY</div>
      <div className="flex gap-1 mb-2">
        {(Object.keys(TIMES) as TimeId[]).map((k) => (
          <button key={k} onClick={() => { setT(k); engine.setEnvironment(k, w); }} className={`flex-1 py-1.5 rounded-lg text-center border ${t === k ? 'bg-cyan-500/60 border-cyan-200' : 'bg-white/5 border-white/10'}`}>
            <div className="text-lg leading-none">{TIMES[k].icon}</div><div className="text-[9px] font-bold mt-0.5">{TIMES[k].name}</div>
          </button>
        ))}
      </div>
      <div className="text-[10px] font-bold tracking-widest text-white/50 mb-1">WEATHER</div>
      <div className="flex gap-1 mb-2">
        {WEATHER.map((k) => (
          <button key={k.id} onClick={() => { setW(k.id); engine.setEnvironment(t, k.id); }} className={`flex-1 py-1.5 rounded-lg text-lg border ${w === k.id ? 'bg-cyan-500/60 border-cyan-200' : 'bg-white/5 border-white/10'}`}>{k.icon}</button>
        ))}
      </div>
      <div className="text-[10px] font-bold tracking-widest text-white/50 mb-1">GRAPHICS</div>
      <div className="flex gap-1 mb-2">
        {(['real', 'lite'] as const).map((k) => (
          <button key={k} onClick={() => setSettings({ style: k })} className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold border ${settings.style === k ? 'bg-emerald-500/60 border-emerald-200' : 'bg-white/5 border-white/10'}`}>{k === 'real' ? '3D Realistic' : 'Lite / Simple'}</button>
        ))}
      </div>
      <div className="flex gap-1">
        {(['low', 'medium', 'high', 'ultra'] as const).map((k) => (
          <button key={k} onClick={() => setSettings({ quality: k })} className={`flex-1 py-1 rounded-lg text-[10px] font-bold border capitalize ${settings.quality === k ? 'bg-amber-400/80 text-black border-amber-200' : 'bg-white/5 border-white/10'}`}>{k}</button>
        ))}
      </div>
      <label className="flex items-center justify-between mt-2 text-[11px] text-white/80"><span>Top view rotates with car</span><input type="checkbox" checked={settings.topRotate} onChange={(e) => setSettings({ topRotate: e.target.checked })} /></label>
    </div>
  );
}

function MirrorPanel({ engine, hud, onClose }: { engine: GameEngine; hud: HudState; onClose: () => void }) {
  const [sel, setSel] = useState<MirrorId>('left');
  const adj = hud.mirror[sel];
  const names: Record<MirrorId, string> = { left: 'Left mirror', rear: 'Rear-view', right: 'Right mirror' };
  useEffect(() => { engine.setLook(sel); return () => engine.setLook(null, true); }, [sel, engine]);
  const set = (y: number, p: number) => engine.setMirrorAdj(sel, y, p);
  const pad = (label: string, dy: number, dp: number) => (
    <button onPointerDown={() => set(Math.max(-30, Math.min(30, adj.yaw + dy)), Math.max(-25, Math.min(25, adj.pitch + dp)))} className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 text-lg font-black active:bg-cyan-400/60">{label}</button>
  );
  return (
    <div className={`pointer-events-auto rounded-2xl p-3 w-[300px] text-white ${glass} bg-[#070d18]/90`}>
      <div className="flex items-center justify-between mb-2"><div className="text-sm font-extrabold">🪞 Mirror adjustment</div><button onClick={onClose} className="text-white/70">✕</button></div>
      <div className="flex gap-1 mb-2">{(['left', 'rear', 'right'] as MirrorId[]).map((m) => <button key={m} onClick={() => setSel(m)} className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold border ${sel === m ? 'bg-cyan-500/70 border-cyan-200' : 'bg-white/5 border-white/10'}`}>{names[m]}</button>)}</div>
      <div className="flex items-center gap-3">
        <div className="grid grid-cols-3 gap-1">
          <div />{pad('▲', 0, -1)}<div />{pad('◀', -1, 0)}<div className="w-11 h-11 rounded-xl bg-black/40 grid place-items-center text-[9px] text-white/50">tilt</div>{pad('▶', 1, 0)}<div />{pad('▼', 0, 1)}<div />
        </div>
        <div className="flex-1 text-[10px] text-white/70 leading-snug space-y-1">
          <div>Yaw <b className="text-cyan-300 tabular-nums">{adj.yaw.toFixed(0)}°</b> · Pitch <b className="text-cyan-300 tabular-nums">{adj.pitch.toFixed(0)}°</b></div>
          <div>◀ ▶ moves the view outward / inward. ▲ ▼ looks up / down at the road. Real reflection geometry: the image you see is exactly what the mirror shows from the driver's eye.</div>
          <button onClick={() => set(0, 0)} className="px-2 py-1 rounded-lg bg-white/10 border border-white/20 font-bold">Reset to default</button>
        </div>
      </div>
    </div>
  );
}

interface Props {
  engine: GameEngine; map: MapDef; levelIndex: number; settings: Settings; setSettings: (s: Partial<Settings>) => void;
  onExit: () => void; onNext: (() => void) | null; onResult: (r: ResultInfo) => void; stars?: number;
}

export function GameView({ engine, map, levelIndex, settings, setSettings, onExit, onNext, onResult }: Props) {
  const [hud, setHud] = useState<HudState | null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [panel, setPanel] = useState<null | 'scene' | 'mirror' | 'pause'>(null);
  const [result, setResult] = useState<ResultInfo | null>(null);
  const [tipOpen, setTipOpen] = useState(true);

  useEffect(() => {
    engine.onHud = setHud;
    engine.onEvent = (e) => { if (e.type === 'parked' && e.result) { setResult(e.result); onResult(e.result); } };
    return () => { engine.onHud = null; engine.onEvent = null; };
  }, [engine, onResult]);
  useEffect(() => { engine.setPaused(panel === 'pause' || !!result); }, [panel, result, engine]);

  if (!hud) return null;
  const si = hud.slot;
  const cockpit = hud.view === 'cockpit';
  const wheelSize = 170 * settings.wheelSize;
  const restart = () => { setResult(null); setPanel(null); engine.resetRun(); setTipOpen(false); };

  return (
    <div className="absolute inset-0 pointer-events-none text-white select-none overflow-hidden" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      {/* top-left */}
      <div className="absolute top-2 left-2 flex items-center gap-2">
        <IconBtn onClick={() => setPanel(panel === 'pause' ? null : 'pause')}><span className="pointer-events-auto">❚❚</span></IconBtn>
        <div className={`pointer-events-none rounded-xl px-3 py-1.5 ${glass} leading-tight`}>
          <div className="text-[11px] font-extrabold">{levelIndex >= 0 ? `Level ${levelIndex + 1} · ` : ''}{map.name}</div>
          <div className="flex gap-3 text-[11px] text-white/80 tabular-nums"><span>⏱ {fmtTime(hud.time)}</span><span className={hud.collisions ? 'text-red-300' : ''}>💥 {hud.collisions}</span></div>
        </div>
      </div>

      {/* top-center status */}
      <div className="absolute top-2 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[44vw]">
        {settings.hints && hud.hint && <div className={`rounded-xl px-3 py-1.5 text-[12px] font-bold text-center ${glass} ${hud.coach.phase === 'guide' ? 'border-cyan-300/70 text-cyan-100' : ''}`}>{hud.hint}</div>}
        {si && (
          <div className={`rounded-xl px-3 py-1 flex items-center gap-3 text-[11px] font-bold tabular-nums ${glass} ${si.ok ? 'border-emerald-300/80' : ''}`}>
            <span className="text-white/60">SLOT</span>
            <span>↔ {si.offsetCm.toFixed(0)}cm</span>
            <span className={si.angleErr < 7 ? 'text-emerald-300' : 'text-amber-300'}>∠ {si.angleErr.toFixed(0)}°</span>
            <span className="w-16 h-1.5 rounded bg-white/15 overflow-hidden"><span className="block h-full bg-emerald-400" style={{ width: `${si.progress * 100}%` }} /></span>
          </div>
        )}
        {hud.message && <div className="rounded-xl px-4 py-2 text-base font-black bg-red-600/90 border border-red-300 animate-pulse">{hud.message}</div>}
      </div>

      {/* top-right */}
      <div className="absolute top-2 right-2 flex items-center gap-1.5 pointer-events-auto">
        <div className={`flex rounded-xl overflow-hidden ${glass}`}>
          {VIEWS.map((v) => <button key={v.id} onClick={() => engine.setView(v.id)} className={`h-10 px-2 text-center ${hud.view === v.id ? 'bg-cyan-500/80' : 'active:bg-white/20'}`}><div className="text-base leading-none">{v.icon}</div><div className="text-[8px] font-bold">{v.label}</div></button>)}
        </div>
        {cockpit && <IconBtn on={panel === 'mirror'} onClick={() => setPanel(panel === 'mirror' ? null : 'mirror')}>🪞</IconBtn>}
        <IconBtn on={panel === 'scene'} onClick={() => setPanel(panel === 'scene' ? null : 'scene')}>⛅</IconBtn>
        {map.slot && <IconBtn on={coachOpen} onClick={() => setCoachOpen(!coachOpen)}><span className="font-black text-cyan-200">AI</span></IconBtn>}
      </div>

      {/* floating panels */}
      <div className="absolute right-2 top-14 flex flex-col items-end gap-2">
        {panel === 'scene' && <ScenePanel engine={engine} settings={settings} setSettings={setSettings} hud={hud} />}
        {panel === 'mirror' && cockpit && <MirrorPanel engine={engine} hud={hud} onClose={() => setPanel(null)} />}
      </div>
      {coachOpen && map.slot && panel !== 'scene' && panel !== 'mirror' && <CoachPanel engine={engine} hud={hud} onClose={() => setCoachOpen(false)} />}

      {/* driver look buttons */}
      {cockpit && panel !== 'mirror' && !coachOpen && (
        <div className="absolute right-2 top-16 flex flex-col gap-1.5 pointer-events-auto">
          {([['left', '◀ L mirror'], ['rear', '▲ Rear'], ['right', 'R mirror ▶']] as [MirrorId, string][]).map(([id, l]) => (
            <button key={id} onClick={() => engine.setLook(id)} className={`h-8 px-2.5 rounded-lg text-[11px] font-bold ${hud.look === id ? 'bg-cyan-500/80' : glass}`}>{l}</button>
          ))}
          <div className="flex gap-1">
            <button onClick={() => engine.lookOver('left')} className={`flex-1 h-8 px-1.5 rounded-lg text-[10px] font-bold ${glass}`}>↶ Shoulder</button>
            <button onClick={() => engine.lookOver('right')} className={`flex-1 h-8 px-1.5 rounded-lg text-[10px] font-bold ${glass}`}>Shoulder ↷</button>
          </div>
          <div className="flex gap-1">
            <button onClick={() => engine.lookOver('back')} className={`flex-1 h-8 rounded-lg text-[10px] font-bold ${glass}`}>⤺ Look back</button>
            <button onClick={() => engine.setLook(null, true)} className={`flex-1 h-8 rounded-lg text-[10px] font-bold ${glass}`}>⌖ Front</button>
          </div>
          <div className="text-[9px] text-white/60 text-right max-w-[150px] leading-tight">Drag the screen to look around · pinch to zoom</div>
        </div>
      )}

      {/* sensors */}
      {settings.sensors && <div className="absolute left-2 top-[72px]"><SensorWidget hud={hud} w={engine.spec.W} l={engine.spec.L} /></div>}

      {/* bottom controls */}
      <div className="absolute left-3 bottom-3 pointer-events-auto flex items-end gap-2" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {settings.control === 'wheel' ? <SteeringWheel engine={engine} hud={hud} size={wheelSize} /> : <Joystick engine={engine} size={wheelSize * 0.85} />}
      </div>
      <div className="absolute left-1/2 -translate-x-1/2 bottom-3 flex items-end gap-3 pointer-events-auto">
        <Speedo hud={hud} units={settings.units} />
        <GearBox engine={engine} hud={hud} />
      </div>
      <div className="absolute right-3 bottom-3 pointer-events-auto" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}><Pedals engine={engine} /></div>

      {/* briefing tip */}
      {tipOpen && !result && panel !== 'pause' && (
        <div className="absolute left-1/2 top-[38%] -translate-x-1/2 -translate-y-1/2 pointer-events-auto w-[min(520px,70vw)] rounded-2xl p-4 bg-[#070d18]/90 backdrop-blur-md border border-cyan-300/40 shadow-2xl">
          <div className="text-lg font-black">{map.name}</div>
          <p className="text-xs text-white/80 mt-1 leading-snug">{map.desc}</p>
          <ul className="mt-2 space-y-1 text-[11px] text-cyan-100/90 list-disc pl-4">{map.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
          <div className="mt-2 text-[10px] text-white/55">Keyboard: W/S gas &amp; brake · A/D steer · R reverse/drive · P park · Space handbrake · C camera · 2/3/4 look at mirrors</div>
          <button onClick={() => setTipOpen(false)} className="mt-3 w-full py-2 rounded-xl bg-cyan-400 text-black font-black text-sm">LET'S GO</button>
        </div>
      )}

      {/* pause */}
      {panel === 'pause' && (
        <div className="absolute inset-0 grid place-items-center bg-black/55 backdrop-blur-sm pointer-events-auto">
          <div className="w-[min(520px,90vw)] rounded-3xl p-5 bg-[#0a111d]/95 border border-white/15 flex gap-4">
            <div className="flex-1 space-y-2">
              <div className="text-xl font-black mb-2">Paused</div>
              <button onClick={() => setPanel(null)} className="w-full py-2.5 rounded-xl bg-cyan-400 text-black font-black">▶ Resume</button>
              <button onClick={restart} className="w-full py-2.5 rounded-xl bg-white/10 border border-white/20 font-bold">↻ Restart</button>
              <button onClick={onExit} className="w-full py-2.5 rounded-xl bg-white/10 border border-white/20 font-bold">⌂ Quit to menu</button>
              <div className="flex gap-1 pt-1">
                {(['wheel', 'joystick'] as const).map((k) => <button key={k} onClick={() => setSettings({ control: k })} className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold border ${settings.control === k ? 'bg-emerald-500/60 border-emerald-200' : 'bg-white/5 border-white/10'}`}>{k === 'wheel' ? '🎡 Wheel' : '🕹 Joystick'}</button>)}
              </div>
            </div>
            <ScenePanel engine={engine} settings={settings} setSettings={setSettings} />
          </div>
        </div>
      )}

      {/* result */}
      {result && (
        <div className="absolute inset-0 grid place-items-center bg-black/60 backdrop-blur-sm pointer-events-auto">
          <div className="w-[min(480px,92vw)] rounded-3xl p-5 bg-[#0a111d]/95 border border-emerald-300/40 text-center shadow-[0_0_60px_rgba(52,211,153,0.25)]">
            <div className="text-2xl font-black text-emerald-300">PARKED!</div>
            <div className="flex justify-center gap-2 my-2 text-5xl">{[1, 2, 3].map((i) => <span key={i} className={i <= result.stars ? 'text-amber-300 drop-shadow-[0_0_12px_#fbbf24]' : 'text-white/15'}>★</span>)}</div>
            <div className="grid grid-cols-4 gap-2 text-xs">
              {[['TIME', fmtTime(result.time)], ['HITS', String(result.collisions)], ['ACCURACY', `${result.accuracy.toFixed(0)}%`], ['OFFSET', `${result.offsetCm.toFixed(0)}cm · ${result.angleErr.toFixed(1)}°`]].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-white/5 border border-white/10 py-2"><div className="text-[9px] text-white/50 font-bold">{k}</div><div className="font-black text-sm">{v}</div></div>
              ))}
            </div>
            <div className="flex gap-2 mt-4">
              <button onClick={restart} className="flex-1 py-2.5 rounded-xl bg-white/10 border border-white/20 font-bold">↻ Retry</button>
              <button onClick={onExit} className="flex-1 py-2.5 rounded-xl bg-white/10 border border-white/20 font-bold">⌂ Menu</button>
              {onNext && <button onClick={() => { setResult(null); onNext(); }} className="flex-1 py-2.5 rounded-xl bg-emerald-400 text-black font-black">Next ▶</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
