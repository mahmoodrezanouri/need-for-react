// صدای بازی با Web Audio API (بدون فایل صوتی)
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(ctx.destination);

      this.engGain = ctx.createGain();
      this.engGain.gain.value = 0;
      this.engFilter = ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 500;
      this.engFilter.Q.value = 2;

      this.osc1 = ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc1.frequency.value = 55;
      this.osc2 = ctx.createOscillator();
      this.osc2.type = 'square';
      this.osc2.frequency.value = 28;

      this.osc1.connect(this.engFilter);
      this.osc2.connect(this.engFilter);
      this.engFilter.connect(this.engGain);
      this.engGain.connect(this.master);
      this.osc1.start();
      this.osc2.start();
      this.ready = true;
    } catch {
      /* بدون صدا ادامه بده */
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
  }

  engine(speedPct, boost) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const f = 46 + speedPct * 140 + (boost ? 45 : 0);
    this.osc1.frequency.setTargetAtTime(f, t, 0.05);
    this.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.engFilter.frequency.setTargetAtTime(
      320 + speedPct * 1500 + (boost ? 900 : 0),
      t,
      0.08
    );
    this.engGain.gain.setTargetAtTime(
      0.04 + speedPct * 0.06 + (boost ? 0.05 : 0),
      t,
      0.08
    );
  }

  silence() {
    if (this.ready) this.engGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }

  blip(from, to, dur, type = 'triangle', vol = 0.2) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  noise(dur, vol = 0.5) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = vol;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  play(name) {
    if (!this.ready || this.muted) return;
    switch (name) {
      case 'crash':
        this.noise(0.4, 0.6);
        this.blip(180, 50, 0.35, 'sawtooth', 0.28);
        break;
      case 'near':
        this.blip(520, 980, 0.14, 'triangle', 0.15);
        break;
      case 'pick':
        this.blip(660, 1320, 0.16, 'sine', 0.22);
        this.blip(990, 1760, 0.2, 'sine', 0.1);
        break;
      case 'boost':
        this.blip(160, 760, 0.45, 'sawtooth', 0.16);
        break;
      case 'over':
        this.blip(440, 80, 0.8, 'sawtooth', 0.22);
        break;
      default:
    }
  }

  destroy() {
    try {
      this.osc1?.stop();
      this.osc2?.stop();
      this.ctx?.close();
    } catch {
      /* ignore */
    }
    this.ready = false;
    this.ctx = null;
  }
}
