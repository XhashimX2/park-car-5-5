import { useCallback, useEffect, useRef, useState } from 'react';
import { GameEngine, Settings, ResultInfo } from './game/engine';
import { FREE_MAP, LEVELS, newCustomMap } from './game/levels';
import { getVehicle } from './game/vehicles';
import type { MapDef } from './game/types';
import { loadGarage, loadMaps, loadProgress, loadSettings, saveGarage, saveMaps, saveProgress, saveSettings } from './ui/store';
import type { Garage, Progress } from './ui/store';
import { GarageScreen, Launch, LevelSelect, MainMenu, SettingsScreen, Splash } from './ui/Menus';
import { GameView } from './ui/GameView';
import { Editor } from './ui/Editor';
import { useLandscape } from './ui/Controls';

type Screen = 'splash' | 'menu' | 'levels' | 'maps' | 'garage' | 'settings' | 'editor' | 'game';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<GameEngine | null>(null);
  const [screen, setScreen] = useState<Screen>('splash');
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [garage, setGarageState] = useState<Garage>(loadGarage);
  const [maps, setMaps] = useState<MapDef[]>(loadMaps);
  const [launch, setLaunch] = useState<Launch | null>(null);
  const [editing, setEditing] = useState<MapDef | null>(null);
  const [returnTo, setReturnTo] = useState<Screen>('menu');
  const landscape = useLandscape();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // engine lifecycle
  useEffect(() => {
    if (!canvasRef.current) return;
    const e = new GameEngine(canvasRef.current);
    e.setSettings(settingsRef.current);
    e.loadMap(LEVELS[0], { menu: true });
    (window as unknown as { __pm: GameEngine }).__pm = e;
    setEngine(e);
    return () => { e.dispose(); };
  }, []);

  const setSettings = useCallback((s: Partial<Settings>) => {
    setSettingsState((old) => { const n = { ...old, ...s }; saveSettings(n); return n; });
  }, []);
  useEffect(() => { engine?.setSettings(settings); }, [settings, engine]);

  const setGarage = (g: Garage) => { setGarageState(g); saveGarage(g); };

  const startSplash = () => {
    try { void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' } as FullscreenOptions); } catch { /* ignore */ }
    try {
      const so = window.screen.orientation as unknown as { lock?: (o: string) => Promise<void> };
      so.lock?.('landscape')?.catch(() => undefined);
    } catch { /* ignore */ }
    engine?.audio.init();
    setScreen('menu');
  };

  const bgMenu = useCallback((m: MapDef = LEVELS[0]) => {
    if (!engine) return;
    engine.loadMap(m, { menu: true, vehicle: garage.vehicle || m.vehicle, color: garage.color || undefined });
  }, [engine, garage]);

  useEffect(() => { if (screen === 'menu') bgMenu(); }, [screen]); // eslint-disable-line

  const play = (l: Launch) => {
    if (!engine) return;
    const spec = getVehicle(l.vehicle);
    engine.audio.init();
    engine.loadMap(l.map, { vehicle: l.vehicle, time: l.time, weather: l.weather, color: garage.color && (garage.vehicle === l.vehicle || !garage.vehicle) ? garage.color : spec.colors[0] });
    engine.setView('chase');
    setLaunch(l);
    setScreen('game');
  };

  const onResult = useCallback((r: ResultInfo) => {
    setLaunch((l) => {
      if (l) setProgress((p) => {
        const n: Progress = { stars: { ...p.stars, [l.map.id]: Math.max(p.stars[l.map.id] || 0, r.stars) }, best: { ...p.best, [l.map.id]: Math.min(p.best[l.map.id] || 1e9, r.time) } };
        saveProgress(n);
        return n;
      });
      return l;
    });
  }, []);

  const exitGame = () => {
    engine?.clearCoach();
    if (returnTo === 'editor') setScreen('editor');
    else setScreen(returnTo === 'maps' ? 'maps' : launch && launch.index >= 0 && !launch.map.custom && launch.map.id !== 'free' ? 'levels' : 'menu');
    setReturnTo('menu');
  };

  const nextLevel = () => {
    if (!launch) return;
    const i = LEVELS.findIndex((m) => m.id === launch.map.id);
    if (i >= 0 && i < LEVELS.length - 1) { const m = LEVELS[i + 1]; play({ map: m, index: i + 1, vehicle: garage.vehicle || m.vehicle, time: m.time, weather: m.weather }); }
  };

  const saveMap = (m: MapDef) => {
    setMaps((list) => {
      const n = list.some((x) => x.id === m.id) ? list.map((x) => (x.id === m.id ? m : x)) : [...list, m];
      saveMaps(n);
      return n;
    });
    setEditing(m);
  };

  const isLevel = launch && LEVELS.some((m) => m.id === launch.map.id);
  const nextAvail = !!(launch && isLevel && LEVELS.findIndex((m) => m.id === launch.map.id) < LEVELS.length - 1);

  return (
    <div className="fixed inset-0 overflow-hidden bg-black text-white font-sans" style={{ fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' }}>
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full touch-none" />
      {engine && screen === 'splash' && <Splash onStart={startSplash} />}
      {engine && screen === 'menu' && (
        <MainMenu progress={progress} total={LEVELS.length} go={(s) => { if (s === 'editor') { setEditing(newCustomMap()); setScreen('editor'); } else setScreen(s); }}
          onFree={() => { play({ map: FREE_MAP, index: -1, vehicle: garage.vehicle || 'sedan', time: 'noon', weather: 'clear' }); }} />
      )}
      {engine && screen === 'levels' && <LevelSelect title="Campaign" maps={LEVELS} progress={progress} garage={garage} engine={engine} onBack={() => setScreen('menu')} onPlay={(l) => { setReturnTo('menu'); play(l); }} />}
      {engine && screen === 'maps' && (
        <LevelSelect title="My Maps" maps={maps} progress={progress} garage={garage} engine={engine} onBack={() => setScreen('menu')}
          onPlay={(l) => { setReturnTo('maps'); play(l); }}
          onEdit={(m) => { setEditing(m); setScreen('editor'); }}
          onDelete={(m) => { const n = maps.filter((x) => x.id !== m.id); setMaps(n); saveMaps(n); }} />
      )}
      {engine && screen === 'garage' && <GarageScreen engine={engine} garage={garage} setGarage={setGarage} map={LEVELS[0]} onBack={() => setScreen('menu')} />}
      {engine && screen === 'settings' && <SettingsScreen settings={settings} setSettings={setSettings} onBack={() => setScreen('menu')} />}
      {engine && screen === 'editor' && editing && (
        <Editor key={editing.id} initial={editing} onSave={saveMap} onBack={() => { engine.loadMap(LEVELS[0], { menu: true }); setScreen('menu'); }}
          onPlay={(m) => { setReturnTo('editor'); play({ map: m, index: -1, vehicle: garage.vehicle || m.vehicle, time: m.time, weather: m.weather }); }} />
      )}
      {engine && screen === 'game' && launch && (
        <GameView engine={engine} map={launch.map} levelIndex={isLevel ? LEVELS.findIndex((m) => m.id === launch.map.id) : -1} settings={settings} setSettings={setSettings}
          onExit={exitGame} onNext={nextAvail ? nextLevel : null} onResult={onResult} />
      )}
      {!engine && <div className="absolute inset-0 grid place-items-center text-white/60 text-sm">Loading…</div>}
      {!landscape && (
        <div className="absolute inset-0 z-50 grid place-items-center bg-[#05070d] text-center p-8">
          <div><div className="text-6xl mb-3 animate-bounce">📱↻</div><div className="text-2xl font-black">Rotate your phone</div><div className="text-sm text-white/60 mt-1">Park Master is played in landscape mode.</div></div>
        </div>
      )}
    </div>
  );
}
