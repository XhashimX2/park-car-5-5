import { useEffect, useRef, useState } from 'react';
import type { GameEngine, HudState } from '../game/engine';

const QUICK = ['Why this step?', 'What angle is best?', 'Will my car fit?', 'How tight is it?', 'How do I use the mirrors?', 'How much steering?'];

function Tog({ on, onClick, label, sub }: { on: boolean; onClick: () => void; label: string; sub?: string }) {
  return (
    <button onClick={onClick} className={`flex-1 rounded-xl px-2 py-1.5 text-left border transition ${on ? 'bg-cyan-500/25 border-cyan-300/70' : 'bg-white/5 border-white/15'}`}>
      <div className="text-[11px] font-bold text-white leading-tight">{label}</div>
      {sub && <div className="text-[9px] text-white/55 leading-tight">{sub}</div>}
    </button>
  );
}

export function CoachPanel({ engine, hud, onClose }: { engine: GameEngine; hud: HudState; onClose: () => void }) {
  const c = hud.coach;
  const rep = c.report;
  const [log, setLog] = useState<{ q: string; a: string }[]>([]);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'plan' | 'ask'>('plan');
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [log, tab]);
  const ask = (text: string) => {
    if (!text.trim()) return;
    setLog((l) => [...l, { q: text, a: engine.ask(text) }]);
    setQ('');
    setTab('ask');
  };
  const cur = rep?.maneuvers[Math.min(c.step, (rep?.maneuvers.length ?? 1) - 1)];
  const playing = c.phase === 'playing';

  return (
    <div className="pointer-events-auto absolute top-14 right-2 bottom-2 w-[min(350px,46vw)] flex flex-col rounded-2xl border border-cyan-300/30 bg-[#070d18]/88 backdrop-blur-md shadow-[0_0_40px_rgba(34,211,238,0.15)] overflow-hidden text-white">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-white/10 bg-gradient-to-r from-cyan-500/20 to-transparent">
        <div className="w-7 h-7 rounded-lg bg-cyan-400 text-black grid place-items-center font-black text-sm">AI</div>
        <div className="flex-1 leading-tight">
          <div className="text-sm font-extrabold">Parking Coach</div>
          <div className="text-[10px] text-cyan-200/80">
            {c.phase === 'idle' ? 'Ready when you are' : c.phase === 'planning' ? 'Thinking…' : c.phase === 'failed' ? 'No route found' : c.phase === 'guide' ? 'Guiding you live' : c.phase === 'done' ? 'Demo finished' : c.phase === 'ready' ? 'Plan ready' : playing ? 'Demonstrating' : 'Paused'}
          </div>
        </div>
        <button onClick={onClose} className="w-7 h-7 rounded-lg bg-white/10 text-white/80 text-sm">✕</button>
      </div>
      <div className="flex text-[11px] font-bold border-b border-white/10">
        {(['plan', 'ask'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`flex-1 py-1.5 ${tab === t ? 'text-cyan-300 border-b-2 border-cyan-300' : 'text-white/50'}`}>{t === 'plan' ? 'ROUTE & STEPS' : 'ASK THE COACH'}</button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2 text-xs">
        {tab === 'plan' && (
          <>
            {c.phase === 'planning' && (
              <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                <div className="flex items-center gap-2 text-sm font-bold"><span className="inline-block w-3 h-3 rounded-full bg-cyan-300 animate-ping" /> Searching the best route…</div>
                <div className="mt-2 h-1.5 rounded bg-white/10 overflow-hidden"><div className="h-full bg-cyan-300 transition-all" style={{ width: `${c.progress * 100}%` }} /></div>
                <div className="mt-1 text-[10px] text-white/55">{c.expansions.toLocaleString()} car positions evaluated (steering, gear and clearance all simulated)</div>
              </div>
            )}
            {c.phase === 'failed' && <div className="rounded-xl bg-red-500/15 border border-red-400/40 p-3 text-red-100">{c.error} Try moving the car to a more open spot, then plan again.</div>}
            {(c.phase === 'idle' || c.phase === 'failed') && (
              <div className="rounded-xl bg-white/5 border border-white/10 p-3 text-white/80 leading-snug">
                Park the car <b>anywhere</b>, then tap the button. The AI simulates your car's exact size, turning circle and clearances, finds the best moves, and shows them in front of you - slowly, step by step, with the reasons.
              </div>
            )}
            <button onClick={() => engine.requestPlan()} disabled={c.phase === 'planning'} className="w-full py-2.5 rounded-xl font-black text-sm text-black bg-gradient-to-r from-cyan-300 to-emerald-300 active:scale-[0.98] disabled:opacity-50">
              {c.phase === 'planning' ? 'PLANNING…' : rep ? '↻ RE-PLAN FROM HERE' : '✦ PLAN FROM HERE'}
            </button>

            {rep && (
              <>
                <div className="rounded-xl bg-cyan-400/10 border border-cyan-300/30 p-2.5 leading-snug">
                  <div className="font-bold text-cyan-200">{rep.summary}</div>
                  {rep.directNote && <div className="mt-1 text-white/70">{rep.directNote}</div>}
                  <div className="mt-1 text-[10px] text-white/45">Planned in {Math.round(c.planMs)} ms · {c.expansions.toLocaleString()} states</div>
                </div>

                <div className="flex gap-1.5">
                  <button onClick={() => engine.ghostCmd('prev')} className="w-10 h-10 rounded-xl bg-white/10 text-lg active:bg-white/25">⏮</button>
                  <button onClick={() => engine.ghostCmd(playing ? 'pause' : 'play')} className="flex-1 h-10 rounded-xl bg-cyan-400 text-black font-black text-sm active:scale-95">{playing ? '❚❚ PAUSE' : c.phase === 'done' ? '↻ REPLAY' : '▶ WATCH AI PARK'}</button>
                  <button onClick={() => engine.ghostCmd('next')} className="w-10 h-10 rounded-xl bg-white/10 text-lg active:bg-white/25">⏭</button>
                </div>
                <div className="flex gap-1.5">
                  <Tog on={c.mode === 'step'} onClick={() => engine.ghostCmd(c.mode === 'step' ? 'mode-auto' : 'mode-step')} label="Step by step" sub="Pause after every move" />
                  <Tog on={c.followGhost} onClick={() => engine.ghostCmd('follow')} label="Camera follows AI" sub="Watch it up close" />
                </div>
                <div className="flex gap-1.5">
                  <Tog on={c.driveMode} onClick={() => engine.ghostCmd('drive')} label="AI drives my car" sub="Use my own car + mirrors" />
                  <Tog on={c.phase === 'guide'} onClick={() => engine.ghostCmd('guide')} label="Guide me live" sub="I drive, AI coaches" />
                </div>
                <div className="rounded-xl bg-white/5 border border-white/10 px-2.5 py-1.5">
                  <div className="flex justify-between text-[10px] text-white/60"><span>Playback speed</span><b className="text-cyan-300">{c.speedMul.toFixed(2)}×</b></div>
                  <input type="range" min={0.25} max={2} step={0.25} value={c.speedMul} onChange={(e) => engine.setSpeedMul(parseFloat(e.target.value))} className="w-full accent-cyan-300" />
                </div>
                <div className="flex gap-1.5">
                  <button onClick={() => engine.ghostCmd('takeover')} className="flex-1 py-1.5 rounded-xl bg-amber-400/90 text-black font-bold text-[11px]">⇥ Take over here</button>
                  <button onClick={() => engine.ghostCmd('takeover', 1)} className="flex-1 py-1.5 rounded-xl bg-white/10 text-white font-bold text-[11px]">Keep my car</button>
                  <button onClick={() => engine.ghostCmd('clear')} className="py-1.5 px-3 rounded-xl bg-white/10 text-white font-bold text-[11px]">Clear</button>
                </div>

                <div className="space-y-1.5">
                  {rep.maneuvers.map((m) => {
                    const active = m.idx === c.step;
                    return (
                      <div key={m.idx} className={`rounded-xl border p-2 transition ${active ? 'bg-white/10 border-cyan-300/60' : 'bg-white/[0.03] border-white/10'}`}>
                        <button className="w-full flex items-center gap-2 text-left" onClick={() => engine.gotoStep(m.idx)}>
                          <span className={`w-6 h-6 rounded-full grid place-items-center font-black text-[11px] text-black ${m.dir > 0 ? 'bg-cyan-300' : 'bg-amber-400'}`}>{m.idx + 1}</span>
                          <span className="flex-1 font-bold">{m.title}</span>
                          <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${m.dir > 0 ? 'bg-emerald-500/30 text-emerald-200' : 'bg-red-500/30 text-red-200'}`}>{m.dir > 0 ? 'D' : 'R'}</span>
                        </button>
                        {active && (
                          <div className="mt-1.5 space-y-1.5 leading-snug">
                            <div className="text-white/90"><b className="text-cyan-300">How: </b>{m.how}</div>
                            <div className="text-white/80"><b className="text-amber-300">Why: </b>{m.why}</div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}

        {tab === 'ask' && (
          <>
            <div className="flex flex-wrap gap-1">
              {QUICK.map((s) => <button key={s} onClick={() => ask(s)} className="px-2 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-semibold active:bg-cyan-400/40">{s}</button>)}
            </div>
            {log.length === 0 && <div className="text-white/55 leading-snug">Ask anything about the current manoeuvre: why a step is needed, which angle is best, whether the car fits, where the tightest point is…{cur ? ` (Now on step ${cur.idx + 1}.)` : ''}</div>}
            {log.map((m, i) => (
              <div key={i} className="space-y-1">
                <div className="ml-6 rounded-xl rounded-br-sm bg-cyan-500/30 px-2.5 py-1.5 text-white">{m.q}</div>
                <div className="mr-4 rounded-xl rounded-bl-sm bg-white/10 px-2.5 py-1.5 leading-snug">{m.a}</div>
              </div>
            ))}
            <div ref={endRef} />
          </>
        )}
      </div>

      {tab === 'ask' && (
        <form className="flex gap-1.5 p-2 border-t border-white/10" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask the coach…" className="flex-1 min-w-0 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-xs outline-none focus:border-cyan-300 text-white placeholder:text-white/35" />
          <button className="px-3 rounded-xl bg-cyan-400 text-black font-black text-xs">SEND</button>
        </form>
      )}
    </div>
  );
}
