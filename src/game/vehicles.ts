import type { VehicleSpec } from './types';

// Real-world dimensions (metres) of popular models. Origin of the car is the centre of the REAR AXLE.
function v(p: Omit<VehicleSpec, 'fo'>): VehicleSpec {
  return { ...p, fo: p.L - p.wb - p.ro };
}

export const VEHICLES: VehicleSpec[] = [
  v({ id: 'mini', name: 'City Mini', brand: 'Fiat 500 class', kind: 'mini', L: 3.57, W: 1.63, H: 1.49, wb: 2.3, ro: 0.62, track: 1.41, maxSteer: 40, wheelR: 0.285, tireW: 0.185, topSpeed: 11, accel: 2.6, colors: ['#f2c230', '#e8e8ea', '#5ec8d8', '#e0527a', '#6aa84f'] }),
  v({ id: 'hatch', name: 'Compact Hatch', brand: 'Golf class', kind: 'hatch', L: 4.28, W: 1.79, H: 1.46, wb: 2.62, ro: 0.8, track: 1.54, maxSteer: 36, wheelR: 0.32, tireW: 0.205, topSpeed: 12, accel: 3.0, colors: ['#2f6fed', '#d83a3a', '#f1f1f1', '#1d1f24', '#f08a24'] }),
  v({ id: 'sedan', name: 'Family Sedan', brand: 'Camry class', kind: 'sedan', L: 4.88, W: 1.84, H: 1.45, wb: 2.83, ro: 1.0, track: 1.59, maxSteer: 34, wheelR: 0.335, tireW: 0.225, topSpeed: 12.5, accel: 3.0, colors: ['#b9bcc4', '#1b2a4a', '#f4f4f4', '#6e1f2b', '#111317'] }),
  v({ id: 'coupe', name: 'Sport Coupe', brand: 'Mustang class', kind: 'coupe', L: 4.78, W: 1.92, H: 1.38, wb: 2.72, ro: 1.0, track: 1.6, maxSteer: 33, wheelR: 0.345, tireW: 0.255, topSpeed: 13, accel: 4.2, colors: ['#e11d2e', '#ffd21e', '#202733', '#f5f5f5', '#3ec3a1'] }),
  v({ id: 'suv', name: 'Full-size SUV', brand: 'Land Cruiser class', kind: 'suv', L: 4.98, W: 1.98, H: 1.95, wb: 2.85, ro: 1.0, track: 1.67, maxSteer: 33, wheelR: 0.4, tireW: 0.265, topSpeed: 12, accel: 2.8, colors: ['#e9e9e9', '#232b38', '#5a6b4a', '#8f8f94', '#6b4a2f'] }),
  v({ id: 'van', name: 'Cargo Van', brand: 'Transit class', kind: 'van', L: 5.0, W: 1.97, H: 2.0, wb: 3.0, ro: 0.95, track: 1.7, maxSteer: 34, wheelR: 0.37, tireW: 0.225, topSpeed: 11.5, accel: 2.4, colors: ['#f2f2f2', '#2a5db0', '#c7352f', '#e8b020', '#4a4f57'] }),
  v({ id: 'pickup', name: 'Full-size Pickup', brand: 'F-150 class', kind: 'pickup', L: 5.89, W: 2.03, H: 1.95, wb: 3.69, ro: 1.2, track: 1.75, maxSteer: 31, wheelR: 0.41, tireW: 0.275, topSpeed: 12, accel: 2.8, colors: ['#c7352f', '#2b3a55', '#d9dadd', '#202226', '#a1763b'] }),
];

export function getVehicle(id: string): VehicleSpec {
  return VEHICLES.find((x) => x.id === id) || VEHICLES[1];
}

/** Minimum turning radius of the rear-axle centre. */
export function minRadius(s: VehicleSpec): number {
  return s.wb / Math.tan((s.maxSteer * Math.PI) / 180);
}

export const PARKED_MODELS = ['mini', 'hatch', 'sedan', 'coupe', 'suv', 'van', 'pickup'];
export const PARKED_COLORS = ['#c8ccd2', '#2a2f3a', '#9b2d30', '#2d5a9b', '#e5e5e5', '#3f6b4f', '#caa02c', '#7a5b3d', '#8c9199', '#101216'];
