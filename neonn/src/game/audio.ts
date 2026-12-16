// ─────────────────────────────────────────────────────────────
// NEON MAZE — Procedural Web Audio Synthesizer (zero assets)
// ─────────────────────────────────────────────────────────────

type BgmMode = 'normal' | 'overdrive';
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private delay: DelayNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;

  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmMode: BgmMode = 'normal';
  private bgmFilter: BiquadFilterNode | null = null;
  private arpGain: GainNode | null = null;

  /** Must be called from a user gesture at least once. */
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();

    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(this.ctx.destination);

    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.9; this.sfxGain.connect(this.master);
    this.bgmGain = this.ctx.createGain(); this.bgmGain.gain.value = 0.5; this.bgmGain.connect(this.master);

    // Feedback delay for arps — instant synthwave depth
    this.delay = this.ctx.createDelay(1.0);
    this.delay.delayTime.value = 0.32;
    const fb = this.ctx.createGain(); fb.gain.value = 0.34;
    const wet = this.ctx.createGain(); wet.gain.value = 0.22;
    this.delay.connect(fb); fb.connect(this.delay);
    this.delay.connect(wet); wet.connect(this.bgmGain);

    // Noise buffer
    const len = this.ctx.sampleRate * 1.2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.02);
  }
  isMuted() { return this.muted; }

  /* ══════════ SFX primitives ══════════ */
  private envGain(peak: number, attack: number, decay: number, dest?: AudioNode) {
    const g = this.ctx!.createGain();
    const t = this.ctx!.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(dest ?? this.sfxGain!);
    return g;
  }
  private osc(type: OscillatorType, freq: number, dest: AudioNode) {
    const o = this.ctx!.createOscillator(); o.type = type; o.frequency.value = freq; o.connect(dest); return o;
  }
  private noise(dest: AudioNode) {
    const src = this.ctx!.createBufferSource(); src.buffer = this.noiseBuf!; src.loop = true; src.connect(dest); return src;
  }
  private sweep(o: OscillatorNode, from: number, to: number, dur: number) {
    const t = this.ctx!.currentTime;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t + dur);
  }

  private chompFlip = false;
  chomp() {
    if (!this.ctx) return;
    this.chompFlip = !this.chompFlip;
    const g = this.envGain(0.32, 0.008, 0.075);
    const o = this.osc('square', this.chompFlip ? 392 : 523, g);
    this.sweep(o, this.chompFlip ? 392 : 523, this.chompFlip ? 660 : 880, 0.07);
    o.start(); o.stop(this.ctx.currentTime + 0.1);
  }
  capsule() {
    if (!this.ctx) return;
    [880, 1108, 1318, 1760].forEach((f, i) => {
      const g = this.envGain(0.28, 0.01, 0.32);
      const o = this.osc('sine', f, g); o.start(this.ctx!.currentTime + i * 0.07); o.stop(this.ctx!.currentTime + i * 0.07 + 0.4);
    });
  }
  coin(value = 1) {
    if (!this.ctx) return;
    const base = 620 + Math.min(value, 5) * 70;
    const g = this.envGain(0.2, 0.004, 0.13);
    const o = this.osc('sine', base, g);
    this.sweep(o, base, base * 1.6, 0.12);
    o.start(); o.stop(this.ctx.currentTime + 0.16);
  }
  gem() {
    if (!this.ctx) return;
    [1568, 2093].forEach((f, i) => {
      const g = this.envGain(0.22, 0.01, 0.3);
      const o = this.osc('triangle', f, g); o.start(this.ctx!.currentTime + i * 0.06); o.stop(this.ctx!.currentTime + i * 0.06 + 0.36);
    });
  }
  laser() {
    if (!this.ctx) return;
    const g = this.envGain(0.3, 0.006, 0.13);
    const o = this.osc('sawtooth', 1200, g); this.sweep(o, 1200, 240, 0.12);
    o.start(); o.stop(this.ctx.currentTime + 0.16);
  }
  slash() {
    if (!this.ctx) return;
    const g = this.envGain(0.34, 0.004, 0.14);
    const o = this.osc('sawtooth', 2400, g); this.sweep(o, 2400, 500, 0.13);
    const ng = this.envGain(0.18, 0.004, 0.1);
    const n = this.noise(ng); n.start(); n.stop(this.ctx.currentTime + 0.12);
    o.start(); o.stop(this.ctx.currentTime + 0.16);
  }
  dash() {
    if (!this.ctx) return;
    const ng = this.envGain(0.26, 0.01, 0.22);
    const n = this.noise(ng);
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.setValueAtTime(400, this.ctx.currentTime); hp.frequency.exponentialRampToValueAtTime(4200, this.ctx.currentTime + 0.2);
    n.disconnect(); n.connect(hp); hp.connect(ng);
    n.start(); n.stop(this.ctx.currentTime + 0.26);
    const g = this.envGain(0.2, 0.008, 0.18);
    const o = this.osc('sawtooth', 140, g); this.sweep(o, 140, 620, 0.17); o.start(); o.stop(this.ctx.currentTime + 0.2);
  }
  explosion(big = false) {
    if (!this.ctx) return;
    const g = this.envGain(big ? 0.65 : 0.45, 0.008, big ? 1.0 : 0.62);
    const o = this.osc('sine', 150, g); this.sweep(o, 150, 34, big ? 0.9 : 0.55);
    o.start(); o.stop(this.ctx.currentTime + (big ? 1.05 : 0.7));
    const ng = this.envGain(big ? 0.5 : 0.3, 0.005, big ? 0.75 : 0.42);
    const n = this.noise(ng);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, this.ctx.currentTime); lp.frequency.exponentialRampToValueAtTime(90, this.ctx.currentTime + (big ? 0.7 : 0.4));
    n.disconnect(); n.connect(lp); lp.connect(ng);
    n.start(); n.stop(this.ctx.currentTime + (big ? 0.8 : 0.5));
  }
  ghostEat() {
    if (!this.ctx) return;
    [520, 700, 940, 1250].forEach((f, i) => {
      const g = this.envGain(0.26, 0.006, 0.14);
      const o = this.osc('square', f, g); o.start(this.ctx!.currentTime + i * 0.05); o.stop(this.ctx!.currentTime + i * 0.05 + 0.16);
    });
  }
  hit() {
    if (!this.ctx) return;
    this.explosion(false);
    const g = this.envGain(0.3, 0.005, 0.3);
    const o = this.osc('sawtooth', 220, g); this.sweep(o, 220, 60, 0.3); o.start(); o.stop(this.ctx.currentTime + 0.34);
  }
  shieldBreak() {
    if (!this.ctx) return;
    const g = this.envGain(0.35, 0.005, 0.28);
    const o = this.osc('triangle', 1800, g); this.sweep(o, 1800, 300, 0.26); o.start(); o.stop(this.ctx.currentTime + 0.3);
  }
  powerupSpawn() {
    if (!this.ctx) return;
    const g = this.envGain(0.2, 0.02, 0.5);
    const o = this.osc('sine', 660, g); this.sweep(o, 660, 1320, 0.45); o.start(); o.stop(this.ctx.currentTime + 0.5);
  }
  teleport() {
    if (!this.ctx) return;
    const g = this.envGain(0.28, 0.01, 0.3);
    const o = this.osc('triangle', 300, g); this.sweep(o, 300, 1400, 0.26); o.start(); o.stop(this.ctx.currentTime + 0.3);
  }
  laserGate() {
    if (!this.ctx) return;
    const g = this.envGain(0.16, 0.01, 0.09);
    const o = this.osc('square', 1800, g); o.start(); o.stop(this.ctx.currentTime + 0.1);
  }
  bossRoar() {
    if (!this.ctx) return;
    const g = this.envGain(0.5, 0.05, 1.1);
    const o = this.osc('sawtooth', 70, g); this.sweep(o, 70, 44, 1.0);
    const o2 = this.osc('sawtooth', 73, g); this.sweep(o2, 73, 46, 1.0);
    o.start(); o2.start(); o.stop(this.ctx.currentTime + 1.15); o2.stop(this.ctx.currentTime + 1.15);
  }
  uiClick() {
    this.ensure();
    if (!this.ctx) return;
    const g = this.envGain(0.14, 0.004, 0.06);
    const o = this.osc('square', 1400, g); o.start(); o.stop(this.ctx.currentTime + 0.07);
  }
  buy() {
    if (!this.ctx) return;
    [1046, 1568].forEach((f, i) => {
      const g = this.envGain(0.2, 0.006, 0.22);
      const o = this.osc('sine', f, g); o.start(this.ctx!.currentTime + i * 0.08); o.stop(this.ctx!.currentTime + i * 0.08 + 0.25);
    });
  }
  denied() {
    if (!this.ctx) return;
    const g = this.envGain(0.2, 0.006, 0.18);
    const o = this.osc('square', 180, g); o.start(); o.stop(this.ctx.currentTime + 0.2);
  }
  levelClear() {
    if (!this.ctx) return;
    const seq = [69, 73, 76, 81, 76, 81];
    seq.forEach((m, i) => {
      const g = this.envGain(0.3, 0.01, 0.34);
      const o = this.osc('square', mtof(m), g); o.start(this.ctx!.currentTime + i * 0.13); o.stop(this.ctx!.currentTime + i * 0.13 + 0.36);
    });
  }
  gameOver() {
    if (!this.ctx) return;
    const seq = [64, 60, 57, 52];
    seq.forEach((m, i) => {
      const g = this.envGain(0.3, 0.02, 0.5);
      const o = this.osc('sawtooth', mtof(m), g); o.start(this.ctx!.currentTime + i * 0.28); o.stop(this.ctx!.currentTime + i * 0.28 + 0.55);
    });
  }

  /* ══════════ BGM — looping synthwave sequencer ══════════ */
  setIntensity(mode: BgmMode) {
    this.bgmMode = mode;
    if (this.ctx && this.bgmFilter && this.arpGain) {
      const t = this.ctx.currentTime;
      this.bgmFilter.frequency.setTargetAtTime(mode === 'overdrive' ? 2600 : 1200, t, 0.4);
      this.arpGain.gain.setTargetAtTime(mode === 'overdrive' ? 0.34 : 0.18, t, 0.4);
    }
  }

  startBgm() {
    this.ensure();
    if (!this.ctx || this.bgmTimer !== null) return;
    this.bgmStep = 0;
    this.bgmFilter = this.ctx.createBiquadFilter(); this.bgmFilter.type = 'lowpass'; this.bgmFilter.frequency.value = this.bgmMode === 'overdrive' ? 2600 : 1200; this.bgmFilter.Q.value = 9;
    this.bgmFilter.connect(this.bgmGain!);
    this.arpGain = this.ctx.createGain(); this.arpGain.gain.value = this.bgmMode === 'overdrive' ? 0.34 : 0.18;
    this.arpGain.connect(this.delay!); this.arpGain.connect(this.bgmFilter);

    const stepMs = (60 / (this.bgmMode === 'overdrive' ? 116 : 100)) * 500; // 8th notes
    const bassRoots = [33, 29, 36, 31];            // A1 F1 C2 G1 — one bar each
    const bassPattern = [0, 0, 12, 0, 7, 0, 10, 12];
    const arpPattern  = [12, 15, 19, 24, 19, 15, 19, 24];
    const chordOf     = [0, 3, 4, 0];               // minor/major-ish per bar

    this.bgmTimer = window.setInterval(() => {
      if (!this.ctx || !this.bgmFilter) return;
      const s = this.bgmStep % 32;
      const bar = Math.floor(s / 8);
      const step = s % 8;
      const root = bassRoots[bar];
      const t = this.ctx.currentTime;

      // Kick on quarters
      if (step % 2 === 0) {
        const kg = this.envGain(0.55, 0.004, 0.24, this.bgmGain!);
        const ko = this.osc('sine', 120, kg); this.sweep(ko, 120, 36, 0.22); ko.start(t); ko.stop(t + 0.26);
      }
      // Hats on offbeats
      if (step % 2 === 1) {
        const hg = this.envGain(0.07, 0.002, 0.05, this.bgmGain!);
        const hn = this.noise(hg); hn.start(t); hn.stop(t + 0.06);
      }
      // Bass — driving 8ths
      const bNote = root + bassPattern[step];
      const bg = this.envGain(0.3, 0.008, stepMs / 1000 * 0.85, this.bgmFilter);
      const bo = this.osc('sawtooth', mtof(bNote), bg); bo.start(t); bo.stop(t + stepMs / 1000);
      // Sub octave sine
      const sg = this.envGain(0.22, 0.008, stepMs / 1000 * 0.85, this.bgmGain!);
      const so = this.osc('sine', mtof(bNote - 12), sg); so.start(t); so.stop(t + stepMs / 1000);
      // Arp sparkle (skip some steps for groove)
      if (step !== 3 && step !== 6) {
        const aNote = root + arpPattern[step] + 12;
        const ag = this.envGain(0.16, 0.006, 0.24, this.arpGain!);
        const ao = this.osc('square', mtof(aNote), ag); ao.start(t); ao.stop(t + 0.26);
      }
      // Pad at bar starts
      if (step === 0) {
        const third = chordOf[bar] === 4 ? 4 : 3;
        [0, third, 7].forEach(iv => {
          const pg = this.envGain(0.055, 0.3, 1.9, this.bgmGain!);
          const po = this.osc('triangle', mtof(root + 24 + iv), pg); po.start(t); po.stop(t + 2.3);
        });
      }
      this.bgmStep += 1;
    }, stepMs);
  }

  stopBgm() {
    if (this.bgmTimer !== null) { window.clearInterval(this.bgmTimer); this.bgmTimer = null; }
    this.bgmFilter?.disconnect(); this.bgmFilter = null;
    this.arpGain?.disconnect(); this.arpGain = null;
  }
}

export const sound = new SoundManager();
