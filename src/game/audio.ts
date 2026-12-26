export class GameAudio {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  o1: OscillatorNode | null = null;
  o2: OscillatorNode | null = null;
  eg: GainNode | null = null;
  filt: BiquadFilterNode | null = null;
  rainG: GainNode | null = null;
  muted = false;
  beepT = 0;

  init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; this.master.connect(ctx.destination);
    this.filt = ctx.createBiquadFilter(); this.filt.type = 'lowpass'; this.filt.frequency.value = 500;
    this.eg = ctx.createGain(); this.eg.gain.value = 0;
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth'; this.o1.frequency.value = 40;
    this.o2 = ctx.createOscillator(); this.o2.type = 'square'; this.o2.frequency.value = 20;
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    this.o1.connect(this.filt); this.o2.connect(g2); g2.connect(this.filt);
    this.filt.connect(this.eg); this.eg.connect(this.master);
    this.o1.start(); this.o2.start();
    // rain noise
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
    this.rainG = ctx.createGain(); this.rainG.gain.value = 0;
    src.connect(hp); hp.connect(this.rainG); this.rainG.connect(this.master); src.start();
  }

  setMuted(m: boolean) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.8; }
  setRain(on: boolean) { if (this.rainG && this.ctx) this.rainG.gain.setTargetAtTime(on ? 0.05 : 0, this.ctx.currentTime, 0.3); }

  engine(speed: number, throttle: number, on: boolean) {
    if (!this.ctx || !this.o1 || !this.o2 || !this.eg || !this.filt) return;
    const t = this.ctx.currentTime;
    const gearRatio = Math.min(1, Math.abs(speed) / 3.5);
    const rpm = 800 + gearRatio * 1800 + Math.abs(speed) * 140 + throttle * 1500;
    const f = rpm / 60 * 2;
    this.o1.frequency.setTargetAtTime(f, t, 0.06);
    this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.06);
    this.filt.frequency.setTargetAtTime(380 + throttle * 700 + Math.abs(speed) * 30, t, 0.08);
    this.eg.gain.setTargetAtTime(on ? 0.05 + throttle * 0.05 : 0, t, 0.1);
  }

  tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.15, slide = 0) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  thud(strength: number) { this.tone(90 + strength * 20, 0.25, 'sawtooth', Math.min(0.5, 0.15 + strength * 0.08), -60); this.tone(180, 0.1, 'square', 0.08, -100); }
  beep(distance: number, dt: number) {
    // parking sensor: faster beeps when closer
    this.beepT -= dt;
    if (distance > 1.6) return;
    const interval = distance < 0.3 ? 0.07 : 0.1 + distance * 0.3;
    if (this.beepT <= 0) { this.tone(distance < 0.3 ? 1500 : 1100, 0.06, 'square', 0.04); this.beepT = interval; }
  }
  chime() { [660, 880, 1320].forEach((f, i) => setTimeout(() => this.tone(f, 0.35, 'sine', 0.16), i * 120)); }
  click() { this.tone(900, 0.03, 'square', 0.04); }
  gear() { this.tone(240, 0.06, 'square', 0.06); }
}
