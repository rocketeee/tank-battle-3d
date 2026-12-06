/** Punchy procedural WebAudio cartoon tank SFX engine — zero external audio files needed. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  enabled = true;

  private ensure() {
    if (this.ctx) return;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.36;
    this.master.connect(this.ctx.destination);
  }

  /** Must be called from a user gesture to unlock audio on mobile. */
  resume() {
    this.ensure();
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol = 0.3, slideTo?: number, delay = 0) {
    if (!this.enabled) return;
    this.ensure();
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }

  private noise(dur: number, vol = 0.3, filterFreq = 1200, delay = 0) {
    if (!this.enabled) return;
    this.ensure();
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  fire(heavy = false) {
    if (heavy) {
      this.tone(170, 0.18, 'triangle', 0.36, 52);
      this.noise(0.16, 0.28, 720);
    } else {
      this.tone(240, 0.13, 'triangle', 0.32, 74);
      this.tone(120, 0.11, 'square', 0.16, 48);
      this.noise(0.12, 0.22, 1050);
    }
  }

  explosion(big = false) {
    this.noise(big ? 0.65 : 0.45, big ? 0.5 : 0.38, big ? 480 : 620);
    this.tone(big ? 92 : 110, big ? 0.55 : 0.36, 'sawtooth', big ? 0.36 : 0.26, 28);
    this.tone(60, big ? 0.5 : 0.3, 'sine', 0.32, 24);
  }

  barrelBlast() {
    this.explosion(true);
    this.tone(280, 0.2, 'sawtooth', 0.22, 65, 0.03);
  }

  crateBreak() {
    this.noise(0.18, 0.26, 1600);
    this.tone(320, 0.12, 'square', 0.15, 140);
  }

  ricochet() {
    this.tone(1450, 0.14, 'sine', 0.22, 2400);
    this.tone(920, 0.09, 'triangle', 0.14, 1650);
  }

  hit() {
    this.tone(460, 0.075, 'triangle', 0.2, 260);
  }

  crit() {
    this.tone(880, 0.11, 'square', 0.22, 1380);
    this.tone(660, 0.13, 'triangle', 0.2, 1020);
  }

  combo(level: number) {
    const base = Math.min(1200, 480 + level * 90);
    this.tone(base, 0.1, 'triangle', 0.2, base * 1.25);
    this.tone(base * 1.5, 0.14, 'sine', 0.18, base * 1.6, 0.06);
  }

  sniperLock() {
    this.tone(1100, 0.12, 'sine', 0.11, 1480);
  }

  sniperShot() {
    this.tone(960, 0.22, 'sawtooth', 0.24, 180);
    this.noise(0.14, 0.22, 2200);
  }

  jump() {
    this.tone(180, 0.32, 'sine', 0.28, 540);
    this.noise(0.24, 0.14, 1800);
  }

  hurt() {
    this.tone(280, 0.24, 'sawtooth', 0.28, 72);
  }

  shieldHit() {
    this.tone(620, 0.16, 'sine', 0.22, 920);
    this.tone(420, 0.12, 'triangle', 0.15, 290);
  }

  enemyShot() {
    this.tone(520, 0.09, 'sawtooth', 0.13, 190);
  }

  pickup() {
    this.tone(587, 0.09, 'triangle', 0.24, 659);
    this.tone(880, 0.14, 'triangle', 0.24, 1175, 0.07);
  }

  upgrade() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.15, 'triangle', 0.22, f * 1.04, i * 0.065));
  }

  cameraToggle() {
    this.tone(720, 0.06, 'sine', 0.16, 980);
  }

  levelUp() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'square', 0.2, undefined, i * 0.085));
  }

  bossWarn() {
    this.tone(115, 0.36, 'sawtooth', 0.28, 190);
    this.tone(115, 0.42, 'sawtooth', 0.28, 220, 0.42);
  }

  gameOver() {
    [440, 349, 261].forEach((f, i) => this.tone(f, 0.38, 'triangle', 0.26, undefined, i * 0.2));
  }
}
