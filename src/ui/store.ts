import { DEFAULT_SETTINGS, Settings } from '../game/engine';
import type { MapDef } from '../game/types';

function load<T>(key: string, def: T): T {
  try { const s = localStorage.getItem(key); return s ? { ...def, ...JSON.parse(s) } : def; } catch { return def; }
}
function save(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } }

export const loadSettings = (): Settings => load('pm_settings', DEFAULT_SETTINGS);
export const saveSettings = (s: Settings) => save('pm_settings', s);

export interface Progress { stars: Record<string, number>; best: Record<string, number>; }
export const loadProgress = (): Progress => load('pm_progress', { stars: {}, best: {} });
export const saveProgress = (p: Progress) => save('pm_progress', p);

export interface Garage { vehicle: string | null; color: string | null; }
export const loadGarage = (): Garage => load('pm_garage', { vehicle: null, color: null });
export const saveGarage = (g: Garage) => save('pm_garage', g);

export function loadMaps(): MapDef[] {
  try { const s = localStorage.getItem('pm_maps'); return s ? (JSON.parse(s) as MapDef[]) : []; } catch { return []; }
}
export function saveMaps(m: MapDef[]) { save('pm_maps', m); }
