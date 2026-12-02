// Fully synthesized WebAudio sound effects + ambience
import G from './game.js';

class AudioSys {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.fires = new Set();
    this.birdTimer = 2;
    this.cricketTimer = 1;
    this.owlTimer = 20;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = G.settings.volume;
    // gentle compressor to glue mix
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.master.connect(this.comp); this.comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.amb = ctx.createGain(); this.amb.gain.value = 0.9; this.amb.connect(this.master);

    const len = ctx.sampleRate * 2;
    const mk = () => ctx.createBuffer(1, len, ctx.sampleRate);
    this.white = mk(); this.pink = mk(); this.brown = mk();
    const w = this.white.getChannelData(0), p = this.pink.getChannelData(0), b = this.brown.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const r = Math.random() * 2 - 1;
      w[i] = r;
      b0 = 0.99886 * b0 + r * 0.0555179; b1 = 0.99332 * b1 + r * 0.0750759;
      b2 = 0.969 * b2 + r * 0.153852; b3 = 0.8665 * b3 + r * 0.3104856;
      b4 = 0.55 * b4 + r * 0.5329522; b5 = -0.7616 * b5 - r * 0.016898;
      p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + r * 0.5362) * 0.11; b6 = r * 0.115926;
      last = (last + 0.02 * r) / 1.02; b[i] = last * 3.5;
    }
    // distortion curve for roars
    const n = 1024; this.curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / n * 2 - 1; this.curve[i] = Math.tanh(x * 3); }

    this._startAmbience();
    this.ready = true;
  }

  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }
  setVolume(v) { if (this.master) this.master.gain.value = v; }

  updateListener(pos, fwd) {
    if (!this.ready) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setTargetAtTime(pos.x, t, 0.02); l.positionY.setTargetAtTime(pos.y, t, 0.02); l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(fwd.x, t, 0.02); l.forwardY.setTargetAtTime(fwd.y, t, 0.02); l.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0);
    }
  }

  // Output node for a one-shot sound (optionally positional)
  _out(pos, vol = 1, bus) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = vol;
    if (pos) {
      const p = ctx.createPanner();
      p.panningModel = 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = 2.5; p.maxDistance = 200; p.rolloffFactor = 1.3;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
      else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p); p.connect(bus || this.sfx);
    } else g.connect(bus || this.sfx);
    return g;
  }

  _noise(dest, t, dur, o = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = o.color === 'pink' ? this.pink : o.color === 'brown' ? this.brown : this.white;
    src.playbackRate.value = o.rate || 1;
    const off = Math.random() * 1.5;
    let node = src;
    if (o.filter) {
      const f = ctx.createBiquadFilter();
      f.type = o.filter; f.frequency.setValueAtTime(o.freq || 1000, t);
      if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t + dur);
      f.Q.value = o.q || 1;
      node.connect(f); node = f;
    }
    if (o.filter2) {
      const f = ctx.createBiquadFilter();
      f.type = o.filter2; f.frequency.value = o.freq2 || 1000; f.Q.value = o.q2 || 0.7;
      node.connect(f); node = f;
    }
    const g = ctx.createGain();
    const a = o.attack ?? 0.005;
    const v = o.vol ?? 0.5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g); g.connect(dest);
    src.start(t, off, dur + 0.05);
    return g;
  }

  _tone(dest, t, dur, o = {}) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.freq || 440, t);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, t + (o.glide || dur));
    if (o.vibrato) {
      const lfo = ctx.createOscillator(); const lg = ctx.createGain();
      lfo.frequency.value = o.vibratoRate || 6; lg.gain.value = o.vibrato;
      lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t); lfo.stop(t + dur + 0.1);
    }
    let node = osc;
    if (o.filter) {
      const f = ctx.createBiquadFilter(); f.type = o.filter; f.frequency.value = o.ffreq || 1000; f.Q.value = o.q || 1;
      node.connect(f); node = f;
    }
    if (o.shape) {
      const ws = ctx.createWaveShaper(); ws.curve = this.curve; node.connect(ws); node = ws;
    }
    const g = ctx.createGain();
    const a = o.attack ?? 0.005;
    const v = o.vol ?? 0.3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    if (o.sustain) g.gain.setValueAtTime(v, t + dur * o.sustain);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g); g.connect(dest);
    osc.start(t); osc.stop(t + dur + 0.05);
    return g;
  }

  play(name, opts = {}) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + (opts.delay || 0);
    const p = opts.pitch || 1;
    const out = this._out(opts.pos, opts.vol ?? 1);
    const N = (d, o) => this._noise(out, t + (o.at || 0), d, o);
    const T = (d, o) => this._tone(out, t + (o.at || 0), d, o);
    const rnd = (a, b) => a + Math.random() * (b - a);
    switch (name) {
      // ---------- footsteps -------------
      case 'step_grass':
        N(0.14, { filter: 'bandpass', freq: rnd(2200, 3200), q: 0.8, vol: 0.16, attack: 0.01 });
        N(0.08, { filter: 'highpass', freq: 5000, vol: 0.05, at: 0.02 }); break;
      case 'step_sand':
        for (let i = 0; i < 3; i++) N(0.07, { filter: 'bandpass', freq: rnd(900, 1600), q: 1.2, vol: 0.14, at: i * 0.025 }); break;
      case 'step_dirt':
        N(0.1, { filter: 'bandpass', freq: rnd(700, 1100), q: 1, vol: 0.22 });
        T(0.06, { freq: 90, freqEnd: 60, vol: 0.12 }); break;
      case 'step_rock':
        N(0.05, { filter: 'bandpass', freq: rnd(2500, 3500), q: 2, vol: 0.18 });
        T(0.05, { freq: 180, freqEnd: 120, vol: 0.12, type: 'triangle' }); break;
      case 'step_wood':
        T(0.12, { freq: rnd(105, 125), freqEnd: 75, vol: 0.35, type: 'triangle' });
        N(0.05, { filter: 'bandpass', freq: 700, q: 2, vol: 0.12 }); break;
      case 'step_stone':
        T(0.06, { freq: 220, freqEnd: 140, vol: 0.2, type: 'triangle' });
        N(0.05, { filter: 'highpass', freq: 2500, vol: 0.15 }); break;
      case 'step_metal':
        T(0.18, { freq: rnd(380, 420), vol: 0.07 }); T(0.12, { freq: 930, vol: 0.04 });
        N(0.06, { filter: 'bandpass', freq: 1800, q: 1.5, vol: 0.15 }); break;
      case 'step_water':
        N(0.28, { filter: 'bandpass', freq: 600, freqEnd: 1800, q: 1.2, vol: 0.25, attack: 0.02 }); break;
      case 'land':
        N(0.15, { filter: 'lowpass', freq: 600, vol: 0.4 }); T(0.12, { freq: 80, freqEnd: 50, vol: 0.3 }); break;
      case 'jump':
        N(0.12, { filter: 'bandpass', freq: 1200, q: 0.8, vol: 0.08 }); break;
      // ---------- combat / gathering -------------
      case 'swing':
        N(0.26 * (opts.len || 1), { filter: 'bandpass', freq: 350 * p, freqEnd: 1600 * p, q: 1.8, vol: 0.22, attack: 0.06 }); break;
      case 'chop':
        T(0.16, { freq: 150 * p, freqEnd: 85, vol: 0.55, type: 'triangle' });
        N(0.09, { filter: 'bandpass', freq: 900, q: 1.2, vol: 0.45 });
        T(0.06, { freq: 560 * p, vol: 0.12, at: 0.005 }); break;
      case 'stone_hit':
        N(0.07, { filter: 'highpass', freq: 2400, vol: 0.4 });
        T(0.22, { freq: 1850 * p, vol: 0.06 }); T(0.18, { freq: 2770 * p, vol: 0.05 }); T(0.12, { freq: 3900 * p, vol: 0.04 });
        T(0.08, { freq: 210, freqEnd: 120, vol: 0.3, type: 'triangle' }); break;
      case 'weak_tree':
        T(0.35, { freq: 520 * p, vol: 0.22, type: 'triangle' }); T(0.25, { freq: 1040 * p, vol: 0.08 }); break;
      case 'weak_rock':
        T(0.45, { freq: 880 * p, vol: 0.2 }); T(0.35, { freq: 1760 * p, vol: 0.08 }); T(0.3, { freq: 2640 * p, vol: 0.04 }); break;
      case 'tree_creak':
        T(1.4, { type: 'sawtooth', freq: 70, freqEnd: 140, vibrato: 18, vibratoRate: 9, filter: 'bandpass', ffreq: 700, q: 6, vol: 0.35, attack: 0.2 });
        T(1.0, { type: 'sawtooth', freq: 110, freqEnd: 60, vibrato: 10, vibratoRate: 13, filter: 'bandpass', ffreq: 900, q: 8, vol: 0.2, attack: 0.3, at: 0.4 });
        break;
      case 'tree_fall':
        N(2.2, { color: 'brown', filter: 'lowpass', freq: 500, vol: 1.0, attack: 0.03 });
        N(1.2, { filter: 'bandpass', freq: 2000, freqEnd: 600, q: 0.7, vol: 0.35, attack: 0.02 });
        T(0.9, { freq: 55, freqEnd: 30, vol: 0.8 });
        for (let i = 0; i < 10; i++) N(0.04, { filter: 'highpass', freq: 2500, vol: rnd(0.1, 0.3), at: rnd(0, 0.8) });
        break;
      case 'barrel_hit':
        T(0.4, { freq: 210 * p, vol: 0.2, type: 'triangle' }); T(0.3, { freq: 333 * p, vol: 0.12 }); T(0.25, { freq: 587 * p, vol: 0.08 });
        N(0.08, { filter: 'bandpass', freq: 1500, q: 1, vol: 0.4 }); break;
      case 'barrel_break':
        N(0.7, { filter: 'lowpass', freq: 2800, freqEnd: 400, vol: 0.7 });
        T(0.6, { freq: 180, vol: 0.25, type: 'triangle' }); T(0.5, { freq: 290, vol: 0.15 });
        for (let i = 0; i < 6; i++) T(0.2, { freq: rnd(800, 2500), vol: 0.05, at: rnd(0.05, 0.4) }); break;
      case 'wood_break':
        N(0.5, { filter: 'lowpass', freq: 1800, freqEnd: 300, vol: 0.7 });
        for (let i = 0; i < 6; i++) T(0.08, { freq: rnd(120, 260), vol: 0.25, type: 'triangle', at: rnd(0, 0.3) }); break;
      case 'flesh':
        T(0.12, { freq: 95, freqEnd: 55, vol: 0.5 }); N(0.12, { filter: 'lowpass', freq: 700, vol: 0.5 }); break;
      case 'hit_marker':
        T(0.05, { freq: 1500, vol: 0.06, type: 'square', filter: 'lowpass', ffreq: 3000 }); break;
      case 'bow_draw':
        N(0.6, { filter: 'bandpass', freq: 900, freqEnd: 1600, q: 9, vol: 0.12, attack: 0.15 });
        T(0.5, { type: 'sawtooth', freq: 60, freqEnd: 90, vibrato: 12, vibratoRate: 20, filter: 'bandpass', ffreq: 800, q: 5, vol: 0.06, attack: 0.2 }); break;
      case 'bow_release':
        T(0.3, { freq: 190, freqEnd: 110, vol: 0.4, type: 'triangle' });
        N(0.05, { filter: 'highpass', freq: 3000, vol: 0.3 });
        N(0.35, { filter: 'bandpass', freq: 1800, freqEnd: 600, q: 2, vol: 0.12, at: 0.03 }); break;
      case 'arrow_hit':
        T(0.09, { freq: 230, freqEnd: 110, vol: 0.45, type: 'triangle' }); N(0.06, { filter: 'bandpass', freq: 1200, q: 1, vol: 0.3 }); break;
      case 'throw':
        N(0.4, { filter: 'bandpass', freq: 300, freqEnd: 1200, q: 2, vol: 0.25, attack: 0.05 }); break;
      // ---------- firearms -------------
      case 'revolver':
        N(0.04, { filter: 'highpass', freq: 1500, vol: 1.0 });
        N(0.5, { color: 'pink', filter: 'lowpass', freq: 2500, freqEnd: 300, vol: 0.9, attack: 0.002 });
        T(0.25, { freq: 120, freqEnd: 45, vol: 0.8 });
        N(1.4, { color: 'brown', filter: 'lowpass', freq: 600, vol: 0.35, attack: 0.05, at: 0.05 }); break;
      case 'eoka':
        N(0.06, { filter: 'highpass', freq: 900, vol: 1.0 });
        N(0.8, { color: 'pink', filter: 'lowpass', freq: 1800, freqEnd: 200, vol: 1.0, attack: 0.002 });
        T(0.4, { freq: 90, freqEnd: 35, vol: 0.9 });
        N(1.8, { color: 'brown', filter: 'lowpass', freq: 500, vol: 0.4, attack: 0.08, at: 0.05 }); break;
      case 'crossbow':
        T(0.25, { freq: 260, freqEnd: 140, vol: 0.5, type: 'triangle' }); N(0.06, { filter: 'highpass', freq: 3000, vol: 0.4 });
        T(0.12, { freq: 90, freqEnd: 60, vol: 0.5 }); break;
      case 'dry_fire':
        T(0.03, { freq: 2200, vol: 0.15, type: 'square', filter: 'bandpass', ffreq: 2500 }); break;
      case 'flint':
        N(0.08, { filter: 'bandpass', freq: 4000, q: 2, vol: 0.3 }); T(0.04, { freq: 1800, vol: 0.08, type: 'square', filter: 'bandpass', ffreq: 2000 }); break;
      case 'reload': {
        const L = opts.len || 2.5;
        T(0.04, { freq: 900, vol: 0.12, type: 'square', filter: 'bandpass', ffreq: 1200, at: 0.15 });
        for (let i = 0; i < 4; i++) T(0.03, { freq: 1500 + i * 80, vol: 0.1, type: 'square', filter: 'bandpass', ffreq: 1800, at: L * 0.3 + i * L * 0.1 });
        T(0.05, { freq: 700, vol: 0.15, type: 'square', filter: 'bandpass', ffreq: 900, at: L * 0.9 }); break;
      }
      case 'ricochet':
        T(0.35, { freq: 3200, freqEnd: 1400, vol: 0.12 }); N(0.05, { filter: 'highpass', freq: 3000, vol: 0.3 }); break;
      case 'thunder':
        N(5, { color: 'brown', filter: 'lowpass', freq: 400 * p, freqEnd: 120, vol: 1.0, attack: 0.02 });
        N(3, { color: 'pink', filter: 'lowpass', freq: 900, freqEnd: 150, vol: 0.5, attack: 0.01 });
        T(2.5, { freq: 45, freqEnd: 28, vol: 0.6, attack: 0.05 });
        for (let i = 0; i < 6; i++) N(0.4, { color: 'brown', filter: 'lowpass', freq: 600, vol: rnd(0.3, 0.7), at: rnd(0.2, 2.5) }); break;
      // ---------- player -------------
      case 'hurt':
        T(0.25, { type: 'sawtooth', freq: 210, freqEnd: 140, filter: 'bandpass', ffreq: 700, q: 3, vol: 0.35, attack: 0.02 });
        N(0.15, { filter: 'lowpass', freq: 500, vol: 0.3 }); break;
      case 'death':
        T(1.2, { type: 'sawtooth', freq: 180, freqEnd: 70, filter: 'bandpass', ffreq: 600, q: 3, vol: 0.35, attack: 0.05 });
        N(1.5, { color: 'brown', filter: 'lowpass', freq: 300, vol: 0.5 }); break;
      case 'eat':
        for (let i = 0; i < 4; i++) N(0.07, { filter: 'bandpass', freq: rnd(1500, 3000), q: 1.5, vol: 0.25, at: i * 0.18 }); break;
      case 'drink':
        for (let i = 0; i < 3; i++) T(0.12, { freq: 320, freqEnd: 180, vol: 0.25, at: i * 0.28 }); break;
      case 'bandage':
        N(0.35, { filter: 'bandpass', freq: 2500, freqEnd: 1500, q: 2, vol: 0.25, attack: 0.03 });
        N(0.25, { filter: 'bandpass', freq: 2200, q: 2, vol: 0.2, at: 0.45 }); break;
      case 'splash':
        N(0.6, { filter: 'bandpass', freq: 500, freqEnd: 2000, q: 0.8, vol: 0.5, attack: 0.02 }); break;
      case 'swim':
        N(0.45, { filter: 'bandpass', freq: 400, freqEnd: 900, q: 1, vol: 0.18, attack: 0.1 }); break;
      // ---------- ui / building -------------
      case 'pickup':
        T(0.08, { freq: 700, vol: 0.08 }); T(0.1, { freq: 1050, vol: 0.06, at: 0.05 });
        N(0.08, { filter: 'bandpass', freq: 2000, q: 1, vol: 0.1 }); break;
      case 'ui':
        T(0.04, { freq: 1200, vol: 0.05, type: 'triangle' }); break;
      case 'ui_drop':
        T(0.06, { freq: 500, freqEnd: 350, vol: 0.08, type: 'triangle' }); break;
      case 'craft_start':
        N(0.2, { filter: 'bandpass', freq: 900, q: 1, vol: 0.12 }); break;
      case 'craft_done':
        T(0.15, { freq: 660, vol: 0.1, type: 'triangle' }); T(0.25, { freq: 990, vol: 0.1, type: 'triangle', at: 0.1 }); break;
      case 'error':
        T(0.15, { freq: 180, vol: 0.12, type: 'square', filter: 'lowpass', ffreq: 800 }); break;
      case 'build_place':
        T(0.2, { freq: 120, freqEnd: 70, vol: 0.5, type: 'triangle' });
        N(0.25, { filter: 'lowpass', freq: 1200, vol: 0.4 });
        for (let i = 0; i < 3; i++) T(0.06, { freq: rnd(200, 400), vol: 0.12, type: 'triangle', at: 0.05 + i * 0.07 }); break;
      case 'upgrade_wood':
        for (let i = 0; i < 4; i++) T(0.12, { freq: rnd(110, 160), freqEnd: 80, vol: 0.4, type: 'triangle', at: i * 0.09 });
        N(0.4, { filter: 'lowpass', freq: 1500, vol: 0.3 }); break;
      case 'upgrade_stone':
        N(0.7, { filter: 'bandpass', freq: 400, q: 0.8, vol: 0.6, color: 'pink' });
        for (let i = 0; i < 5; i++) N(0.06, { filter: 'highpass', freq: 2500, vol: 0.2, at: i * 0.1 });
        T(0.4, { freq: 70, freqEnd: 45, vol: 0.4 }); break;
      case 'upgrade_metal':
        for (let i = 0; i < 3; i++) { T(0.5, { freq: 240 + i * 60, vol: 0.15, type: 'triangle', at: i * 0.12 }); T(0.3, { freq: 880 + i * 200, vol: 0.05, at: i * 0.12 }); }
        N(0.3, { filter: 'bandpass', freq: 2000, q: 1, vol: 0.2 }); break;
      case 'hammer':
        T(0.1, { freq: 300, freqEnd: 180, vol: 0.35, type: 'triangle' }); N(0.05, { filter: 'bandpass', freq: 1500, q: 1, vol: 0.2 }); break;
      case 'demolish':
        N(0.9, { filter: 'lowpass', freq: 1500, freqEnd: 200, vol: 0.8 });
        for (let i = 0; i < 8; i++) T(0.1, { freq: rnd(90, 250), vol: 0.2, type: 'triangle', at: rnd(0, 0.5) }); break;
      case 'door_open':
        T(0.5, { type: 'sawtooth', freq: 300, freqEnd: 520, vibrato: 25, vibratoRate: 17, filter: 'bandpass', ffreq: 1100, q: 7, vol: 0.1, attack: 0.05 });
        break;
      case 'door_close':
        T(0.15, { freq: 110, freqEnd: 70, vol: 0.45, type: 'triangle' }); N(0.1, { filter: 'lowpass', freq: 900, vol: 0.3 }); break;
      case 'fire_on':
        N(0.8, { filter: 'bandpass', freq: 300, freqEnd: 1400, q: 0.8, vol: 0.45, attack: 0.1, color: 'pink' }); break;
      case 'fire_off':
        N(0.6, { filter: 'highpass', freq: 2500, vol: 0.2, attack: 0.02 }); break;
      case 'loot_open':
        N(0.15, { filter: 'bandpass', freq: 800, q: 1, vol: 0.2 }); T(0.1, { freq: 160, vol: 0.2, type: 'triangle' }); break;
      // ---------- animals -------------
      case 'deer_call':
        T(0.55, { type: 'sawtooth', freq: 700 * p, freqEnd: 950 * p, glide: 0.15, filter: 'bandpass', ffreq: 1400, q: 3, vol: 0.25, attack: 0.03 });
        T(0.4, { type: 'sawtooth', freq: 900 * p, freqEnd: 520 * p, filter: 'bandpass', ffreq: 1200, q: 3, vol: 0.18, at: 0.25 }); break;
      case 'boar_grunt':
        for (let i = 0; i < 3; i++) {
          T(0.16, { type: 'square', freq: 85 * p, freqEnd: 70 * p, filter: 'lowpass', ffreq: 600, vol: 0.35, at: i * 0.2 });
          N(0.14, { filter: 'bandpass', freq: 400, q: 2, vol: 0.25, at: i * 0.2 });
        } break;
      case 'wolf_howl':
        T(2.6, { freq: 380 * p, freqEnd: 720 * p, glide: 0.8, vibrato: 9, vibratoRate: 5, vol: 0.28, attack: 0.25, sustain: 0.7 });
        T(2.6, { freq: 760 * p, freqEnd: 1440 * p, glide: 0.8, vibrato: 18, vibratoRate: 5, vol: 0.06, attack: 0.25, sustain: 0.7 }); break;
      case 'wolf_growl':
        T(0.9, { type: 'sawtooth', freq: 75 * p, freqEnd: 95 * p, vibrato: 12, vibratoRate: 25, filter: 'lowpass', ffreq: 700, vol: 0.35, attack: 0.08 });
        N(0.9, { filter: 'bandpass', freq: 500, q: 2, vol: 0.2, attack: 0.1 }); break;
      case 'wolf_bite':
        N(0.12, { filter: 'bandpass', freq: 1200, q: 1, vol: 0.5 }); T(0.2, { type: 'sawtooth', freq: 250, freqEnd: 120, filter: 'lowpass', ffreq: 900, vol: 0.3 }); break;
      case 'bear_roar':
        T(1.5, { type: 'sawtooth', freq: 120 * p, freqEnd: 70 * p, vibrato: 10, vibratoRate: 30, filter: 'lowpass', ffreq: 900, shape: true, vol: 0.45, attack: 0.1 });
        N(1.5, { color: 'pink', filter: 'bandpass', freq: 500, q: 1.2, vol: 0.5, attack: 0.1 }); break;
      case 'bear_swipe':
        N(0.3, { filter: 'bandpass', freq: 300, freqEnd: 1200, q: 1.5, vol: 0.4, attack: 0.05 });
        T(0.4, { type: 'sawtooth', freq: 110, freqEnd: 80, filter: 'lowpass', ffreq: 700, shape: true, vol: 0.3 }); break;
      case 'animal_hurt':
        T(0.3, { type: 'sawtooth', freq: 600 * p, freqEnd: 300 * p, filter: 'bandpass', ffreq: 1200, q: 2, vol: 0.3, attack: 0.01 }); break;
      case 'animal_die':
        T(0.8, { type: 'sawtooth', freq: 400 * p, freqEnd: 120 * p, filter: 'bandpass', ffreq: 900, q: 2, vol: 0.3, attack: 0.02 });
        N(0.4, { filter: 'lowpass', freq: 500, vol: 0.4, at: 0.5 }); break;
      case 'bird':
        for (let i = 0; i < 2 + Math.floor(Math.random() * 4); i++) {
          const f = rnd(2600, 4200);
          T(0.09, { freq: f, freqEnd: f * rnd(1.1, 1.5), vol: 0.05, at: i * rnd(0.11, 0.16), attack: 0.01 });
        } break;
      case 'cricket':
        for (let i = 0; i < 6; i++) T(0.03, { freq: 4400, vol: 0.025, at: i * 0.05, type: 'triangle' }); break;
      case 'owl':
        T(0.4, { freq: 420, freqEnd: 380, vol: 0.1, attack: 0.08 }); T(0.6, { freq: 400, freqEnd: 360, vol: 0.1, attack: 0.08, at: 0.5 }); break;
    }
  }

  // ---------------- ambience ----------------
  _loopSrc(buffer) {
    const s = this.ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.start(); return s;
  }

  _startAmbience() {
    const ctx = this.ctx;
    // wind
    const ws = this._loopSrc(this.brown);
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'lowpass'; this.windFilter.frequency.value = 500;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.0;
    ws.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.amb);
    const ws2 = this._loopSrc(this.pink);
    this.whistle = ctx.createBiquadFilter(); this.whistle.type = 'bandpass'; this.whistle.Q.value = 12; this.whistle.frequency.value = 800;
    this.whistleGain = ctx.createGain(); this.whistleGain.gain.value = 0;
    ws2.connect(this.whistle); this.whistle.connect(this.whistleGain); this.whistleGain.connect(this.amb);
    // ocean
    const os = this._loopSrc(this.pink);
    this.oceanFilter = ctx.createBiquadFilter(); this.oceanFilter.type = 'lowpass'; this.oceanFilter.frequency.value = 700;
    this.oceanGain = ctx.createGain(); this.oceanGain.gain.value = 0;
    os.connect(this.oceanFilter); this.oceanFilter.connect(this.oceanGain); this.oceanGain.connect(this.amb);
    // torch crackle bed (non positional)
    const ts = this._loopSrc(this.brown);
    this.torchFilter = ctx.createBiquadFilter(); this.torchFilter.type = 'bandpass'; this.torchFilter.frequency.value = 900; this.torchFilter.Q.value = 0.6;
    this.torchGain = ctx.createGain(); this.torchGain.gain.value = 0;
    ts.connect(this.torchFilter); this.torchFilter.connect(this.torchGain); this.torchGain.connect(this.sfx);
    this.torchOn = false;
    this.crackleTimer = 0;
    // rain: hiss + low rumble of drops
    const rs = this._loopSrc(this.white);
    this.rainF = ctx.createBiquadFilter(); this.rainF.type = 'bandpass'; this.rainF.frequency.value = 2600; this.rainF.Q.value = 0.4;
    this.rainG = ctx.createGain(); this.rainG.gain.value = 0;
    rs.connect(this.rainF); this.rainF.connect(this.rainG); this.rainG.connect(this.amb);
    const rs2 = this._loopSrc(this.pink);
    this.rainF2 = ctx.createBiquadFilter(); this.rainF2.type = 'lowpass'; this.rainF2.frequency.value = 500;
    this.rainG2 = ctx.createGain(); this.rainG2.gain.value = 0;
    rs2.connect(this.rainF2); this.rainF2.connect(this.rainG2); this.rainG2.connect(this.amb);
  }

  setRain(v) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.rainG.gain.setTargetAtTime(v * 0.22, t, 0.5);
    this.rainG2.gain.setTargetAtTime(v * 0.3, t, 0.5);
  }

  // Positional looping fire sound
  createFire(pos) {
    if (!this.ready) return null;
    const ctx = this.ctx;
    const src = this._loopSrc(this.brown);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    const g = ctx.createGain(); g.gain.value = 0;
    const p = ctx.createPanner();
    p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 2; p.rolloffFactor = 1.4;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    src.connect(f); f.connect(g); g.connect(p); p.connect(this.sfx);
    const h = { pos: pos.clone(), gain: g, src, panner: p, on: false, timer: 0 };
    this.fires.add(h);
    return h;
  }
  setFire(h, on) { if (!h) return; h.on = on; h.gain.gain.setTargetAtTime(on ? 0.35 : 0, this.ctx.currentTime, 0.3); }
  removeFire(h) { if (!h) return; try { h.src.stop(); } catch (e) { } h.gain.disconnect(); this.fires.delete(h); }

  update(dt, info) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    // wind louder with altitude & at night
    const windBase = 0.08 + Math.min(0.25, Math.max(0, info.altitude) / 120) + (info.night ? 0.05 : 0);
    const gust = 0.5 + 0.5 * Math.sin(G.time * 0.31) * Math.sin(G.time * 0.13 + 1.3);
    this.windGain.gain.setTargetAtTime((windBase * (0.6 + gust * 0.6)) * (info.indoors ? 0.4 : 1), t, 0.5);
    this.windFilter.frequency.setTargetAtTime(300 + gust * 500, t, 0.5);
    this.whistleGain.gain.setTargetAtTime(info.indoors ? 0 : gust * 0.02 + Math.min(0.03, Math.max(0, info.altitude) / 1500), t, 0.8);
    this.whistle.frequency.setTargetAtTime(600 + gust * 700, t, 1.0);
    // ocean swell
    const shore = info.shore; // 0..1
    const swell = 0.55 + 0.45 * Math.sin(G.time * 0.45);
    this.oceanGain.gain.setTargetAtTime(shore * (0.18 + swell * 0.3) * (info.underwater ? 0.4 : 1), t, 0.4);
    this.oceanFilter.frequency.setTargetAtTime(info.underwater ? 250 : 400 + swell * 700, t, 0.4);
    // held torch
    this.torchGain.gain.setTargetAtTime(info.torch ? 0.06 : 0, t, 0.2);
    if (info.torch) {
      this.crackleTimer -= dt;
      if (this.crackleTimer <= 0) {
        this.crackleTimer = 0.05 + Math.random() * 0.35;
        const out = this._out(null, 1);
        this._noise(out, t, 0.02 + Math.random() * 0.02, { filter: 'highpass', freq: 2000 + Math.random() * 3000, vol: 0.03 + Math.random() * 0.06 });
      }
    }
    // campfires: random crackles
    for (const h of this.fires) {
      if (!h.on) continue;
      h.timer -= dt;
      if (h.timer <= 0) {
        h.timer = 0.04 + Math.random() * 0.25;
        const d = info.pos.distanceTo(h.pos);
        if (d < 40) {
          const out = this._out(h.pos, 1);
          this._noise(out, t, 0.015 + Math.random() * 0.03, { filter: 'highpass', freq: 1500 + Math.random() * 4000, vol: 0.08 + Math.random() * 0.25 });
          if (Math.random() < 0.15) this._tone(out, t, 0.05, { freq: 120 + Math.random() * 100, vol: 0.1, type: 'triangle' });
        }
      }
    }
    // wildlife ambience
    if (!info.underwater) {
      if (!info.night) {
        this.birdTimer -= dt;
        if (this.birdTimer <= 0 && info.forest > 0.1) {
          this.birdTimer = 2 + Math.random() * 8 / (0.3 + info.forest);
          const a = Math.random() * Math.PI * 2;
          this.play('bird', { pos: { x: info.pos.x + Math.cos(a) * 15, y: info.pos.y + 8, z: info.pos.z + Math.sin(a) * 15 }, vol: 0.8 });
        }
      } else {
        this.cricketTimer -= dt;
        if (this.cricketTimer <= 0) {
          this.cricketTimer = 0.4 + Math.random() * 1.5;
          const a = Math.random() * Math.PI * 2;
          this.play('cricket', { pos: { x: info.pos.x + Math.cos(a) * 8, y: info.pos.y, z: info.pos.z + Math.sin(a) * 8 } });
        }
        this.owlTimer -= dt;
        if (this.owlTimer <= 0) {
          this.owlTimer = 25 + Math.random() * 40;
          const a = Math.random() * Math.PI * 2;
          this.play('owl', { pos: { x: info.pos.x + Math.cos(a) * 30, y: info.pos.y + 10, z: info.pos.z + Math.sin(a) * 30 } });
        }
      }
    }
  }
}

export const audio = new AudioSys();
export default audio;
