import * as THREE from 'three';
import type { Surface } from './types';

let seed = 1337;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}
function tex(c: HTMLCanvasElement, aniso = 8): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}
function speckle(g: CanvasRenderingContext2D, n: number, size: number, light: string, dark: string, S: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rnd() > 0.5 ? light : dark;
    g.globalAlpha = 0.04 + rnd() * 0.14;
    g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * size, 1 + rnd() * size);
  }
  g.globalAlpha = 1;
}

const cache = new Map<string, THREE.CanvasTexture>();
export const TILE: Record<Surface, number> = { asphalt: 7, concrete: 5, grass: 6, sidewalk: 3.2, cobble: 3.6, sand: 8, paver: 3.4, water: 10, dirt: 6 };
export const SURF_COLOR: Record<Surface, string> = { asphalt: '#3a3d44', concrete: '#8a8c90', grass: '#4d7a37', sidewalk: '#a3a09a', cobble: '#7a746b', sand: '#d8c28b', paver: '#b8a58c', water: '#1d5a7a', dirt: '#6d5a40' };

export function surfaceTexture(s: Surface): THREE.CanvasTexture {
  const key = 's' + s;
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 512;
  const { c, g } = canvas(S, S);
  const base = SURF_COLOR[s];
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  seed = 99 + s.length * 13;
  if (s === 'asphalt') {
    speckle(g, 5000, 2, '#ffffff', '#000000', S);
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) { g.beginPath(); let x = rnd() * S, y = rnd() * S; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 80; y += (rnd() - 0.5) * 80; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let i = 0; i < 8; i++) { g.beginPath(); g.ellipse(rnd() * S, rnd() * S, 30 + rnd() * 50, 20 + rnd() * 40, rnd() * 3, 0, 7); g.fill(); }
  } else if (s === 'concrete') {
    speckle(g, 6000, 2, '#ffffff', '#000000', S);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
    g.strokeRect(1, 1, S - 2, S - 2); g.beginPath(); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.moveTo(0, S / 2); g.lineTo(S, S / 2); g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 10; i++) { g.beginPath(); g.ellipse(rnd() * S, rnd() * S, 20 + rnd() * 50, 15 + rnd() * 30, rnd() * 3, 0, 7); g.fill(); }
  } else if (s === 'grass') {
    speckle(g, 9000, 3, '#9bd16a', '#1d3b12', S);
    for (let i = 0; i < 2500; i++) { g.strokeStyle = rnd() > 0.5 ? '#6da24a' : '#335c22'; g.globalAlpha = 0.5; g.beginPath(); const x = rnd() * S, y = rnd() * S; g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 5); g.stroke(); }
    g.globalAlpha = 1;
  } else if (s === 'sidewalk' || s === 'paver') {
    const n = s === 'sidewalk' ? 4 : 8;
    const cs = S / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const off = s === 'paver' && j % 2 ? cs / 2 : 0;
      const l = 0.82 + rnd() * 0.2;
      g.fillStyle = `rgba(${s === 'paver' ? '210,170,130' : '190,188,182'},${0.55})`;
      g.fillStyle = shade(base, l);
      g.fillRect(i * cs + off + 1.5, j * cs + 1.5, cs - 3, cs - 3);
      if (off) g.fillRect(i * cs + off - cs + 1.5, j * cs + 1.5, cs - 3, cs - 3);
    }
    speckle(g, 3000, 2, '#ffffff', '#000000', S);
  } else if (s === 'cobble') {
    for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) {
      const cs = S / 14, off = j % 2 ? cs / 2 : 0;
      const x = i * cs + off + cs / 2, y = j * cs + cs / 2;
      g.fillStyle = shade(base, 0.72 + rnd() * 0.5);
      g.beginPath(); g.ellipse(x, y, cs * 0.46, cs * 0.4, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1.2; g.stroke();
      if (off && i === 13) { g.fillStyle = shade(base, 0.9); g.beginPath(); g.ellipse(x - S, y, cs * 0.46, cs * 0.4, 0, 0, 7); g.fill(); }
    }
    speckle(g, 2500, 2, '#ffffff', '#000000', S);
  } else if (s === 'sand') {
    speckle(g, 12000, 2, '#fff2c8', '#9a7f4d', S);
  } else if (s === 'dirt') {
    speckle(g, 9000, 3, '#a58a63', '#2f2415', S);
  } else {
    // water
    for (let i = 0; i < 60; i++) { g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 2; g.beginPath(); const y = rnd() * S, x = rnd() * S; g.moveTo(x, y); g.bezierCurveTo(x + 30, y - 8, x + 60, y + 8, x + 90, y); g.stroke(); }
  }
  const t = tex(c);
  cache.set(key, t);
  return t;
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * k), gg = Math.min(255, ((n >> 8) & 255) * k), b = Math.min(255, (n & 255) * k);
  return `rgb(${r | 0},${gg | 0},${b | 0})`;
}

export function facadeTextures(tint: string, floors: number, night: boolean, seedN: number): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  seed = 4242 + seedN * 31;
  const W = 256, H = 512;
  const { c, g } = canvas(W, H);
  const { c: ce, g: ge } = canvas(W, H);
  g.fillStyle = tint; g.fillRect(0, 0, W, H);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  speckle(g, 2500, 3, '#ffffff', '#000000', W);
  const cols = 4, rows = Math.max(3, Math.min(10, floors));
  const cw = W / cols, rh = H / rows;
  for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
    const x = i * cw + cw * 0.18, y = r * rh + rh * 0.2, w = cw * 0.64, h = rh * 0.58;
    const lit = rnd() > 0.55;
    g.fillStyle = '#1c2630'; g.fillRect(x - 3, y - 3, w + 6, h + 6);
    const grd = g.createLinearGradient(x, y, x + w, y + h);
    grd.addColorStop(0, '#6d8fa8'); grd.addColorStop(1, '#2b3d4e');
    g.fillStyle = grd; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(x, y, w * 0.4, h);
    if (lit) { ge.fillStyle = rnd() > 0.3 ? '#ffd08a' : '#cfe8ff'; ge.fillRect(x, y, w, h); }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x - 3, y + h + 3, w + 6, 3);
  }
  void night;
  const map = tex(c), emissive = tex(ce);
  return { map, emissive };
}

export function chevronTexture(): THREE.CanvasTexture {
  const hit = cache.get('chev');
  if (hit) return hit;
  const { c, g } = canvas(128, 64);
  g.clearRect(0, 0, 128, 64);
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, 22, 128, 20);
  g.strokeStyle = '#fff'; g.lineWidth = 12; g.lineJoin = 'round'; g.lineCap = 'round';
  g.beginPath(); g.moveTo(34, 10); g.lineTo(78, 32); g.lineTo(34, 54); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.colorSpace = THREE.SRGBColorSpace;
  cache.set('chev', t);
  return t;
}

export function glowTexture(): THREE.CanvasTexture {
  const hit = cache.get('glow');
  if (hit) return hit;
  const { c, g } = canvas(128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  cache.set('glow', t);
  return t;
}

export function labelTexture(text: string, color = '#ffffff', bg = '#0b1220'): THREE.CanvasTexture {
  const { c, g } = canvas(128, 128);
  g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
  g.lineWidth = 8; g.strokeStyle = color; g.stroke();
  g.fillStyle = color; g.font = 'bold 70px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function plateTexture(): THREE.CanvasTexture {
  const hit = cache.get('plate');
  if (hit) return hit;
  const { c, g } = canvas(256, 64);
  g.fillStyle = '#f4f4ee'; g.fillRect(0, 0, 256, 64);
  g.strokeStyle = '#222'; g.lineWidth = 4; g.strokeRect(2, 2, 252, 60);
  g.fillStyle = '#12306b'; g.fillRect(4, 4, 30, 56);
  g.fillStyle = '#111'; g.font = 'bold 42px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('PARK-01', 148, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set('plate', t);
  return t;
}
