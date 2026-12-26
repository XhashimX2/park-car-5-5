export type Surface = 'asphalt' | 'concrete' | 'grass' | 'sidewalk' | 'cobble' | 'sand' | 'paver' | 'water' | 'dirt';
export type ThemeId = 'suburb' | 'city' | 'lot' | 'garage' | 'alley' | 'seaside' | 'proving';
export type TimeId = 'dawn' | 'noon' | 'sunset' | 'dusk' | 'night';
export type WeatherId = 'clear' | 'fog' | 'rain' | 'snow';
export type ObjKind =
  | 'car' | 'wall' | 'curb' | 'cone' | 'barrier' | 'pillar' | 'tree' | 'lamp'
  | 'dumpster' | 'bollard' | 'building' | 'hedge' | 'bench' | 'area' | 'line' | 'palm';

export interface MapObj {
  id: string;
  kind: ObjKind;
  x: number; // centre, metres
  y: number;
  rot: number; // radians, CCW, length axis
  w: number; // width (across)
  l: number; // length (along rot)
  model?: string;
  color?: string;
  surface?: Surface;
  h?: number;
}

export interface SlotDef {
  x: number; y: number; rot: number; w: number; l: number;
  type: 'parallel' | 'perpendicular' | 'angled';
}

export interface MapDef {
  id: string;
  name: string;
  desc: string;
  theme: ThemeId;
  bounds: { w: number; h: number };
  vehicle: string;
  start: { x: number; y: number; rot: number }; // body centre
  slot: SlotDef | null;
  objects: MapObj[];
  time: TimeId;
  weather: WeatherId;
  difficulty: number;
  par: number; // seconds
  tips: string[];
  custom?: boolean;
}

export interface Obstacle {
  id: string;
  x: number; y: number; rot: number;
  hl: number; hw: number;
  kind: ObjKind;
  label: string;
}

export interface VehicleSpec {
  id: string;
  name: string;
  brand: string;
  kind: 'mini' | 'hatch' | 'sedan' | 'coupe' | 'suv' | 'pickup' | 'van';
  L: number; W: number; H: number; wb: number; ro: number; fo: number;
  track: number; maxSteer: number; // degrees
  wheelR: number; tireW: number;
  topSpeed: number; // m/s
  accel: number;
  colors: string[];
}

export interface Pose { x: number; y: number; th: number; }
export interface PathPt { x: number; y: number; th: number; dir: 1 | -1; steer: number; s: number; }
