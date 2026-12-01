/**
 * AudioEngine — every sound in the game is synthesised at runtime with the
 * Web Audio API. No external files. Positional sounds use PannerNodes and the
 * listener follows the camera.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.volumes = { master: 0.8, amb: 0.7, sfx: 0.85 };
    this.positions = { x: 0, y: 0, z: 0 };
    this.forward = { x: 0, y: 0, z: -1 };
    this.up = { x: 0, y: 1, z: 0 };
    this._ambientNodes = null;
    this._timers = [];
    this._lastAmbient = 0;
    this._enabled = false;
    this._ringing = null;
    this._heartbeat = null;
  }

  async init() {
    if (this.ctx) { await this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC({ latencyHint: 'interactive' });
    await this.ctx.resume();

    this.master = this.ctx.createGain();
    this.master.gain.value = this.volumes.master;
    this.master.connect(this.ctx.destination);

    this.busAmb = this.ctx.createGain();
    this.busAmb.gain.value = this.volumes.amb;
    this.busAmb.connect(this.master);

    this.busSfx = this.ctx.createGain();
    this.busSfx.gain.value = this.volumes.sfx;
    this.busSfx.connect(this.master);

    // a gentle low-shelf to keep footsteps from getting harsh
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -18;
    this.comp.knee.value = 22;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.24;
    this.master.disconnect();
    this.master.connect(this.comp);
    this.comp.connect(this.ctx.destination);

    // shared noise buffer
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // reverb-ish convolver built from noise decay
    this.reverb = this.ctx.createConvolver();
    const rlen = this.ctx.sampleRate * 2.4;
    const ir = this.ctx.createBuffer(2, rlen, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < rlen; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / rlen, 3.2) * 0.5;
      }
    }
    this.reverb.buffer = ir;
    this.revGain = this.ctx.createGain();
    this.revGain.gain.value = 0.34;
    this.reverb.connect(this.revGain);
    this.revGain.connect(this.master);

    this.ready = true;
    return true;
  }

  setVolumes(v) {
    Object.assign(this.volumes, v);
    if (!this.ready) return;
    this.master.gain.setTargetAtTime(this.volumes.master, this.ctx.currentTime, 0.05);
    this.busAmb.gain.setTargetAtTime(this.volumes.amb, this.ctx.currentTime, 0.05);
    this.busSfx.gain.setTargetAtTime(this.volumes.sfx, this.ctx.currentTime, 0.05);
  }

  setListener(pos, forward, up) {
    if (!this.ready) return;
    this.positions = pos;
    this.forward = forward;
    this.up = up || this.up;
    const L = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setTargetAtTime(pos.x, t, 0.02);
      L.positionY.setTargetAtTime(pos.y, t, 0.02);
      L.positionZ.setTargetAtTime(pos.z, t, 0.02);
      L.forwardX.setTargetAtTime(forward.x, t, 0.02);
      L.forwardY.setTargetAtTime(forward.y, t, 0.02);
      L.forwardZ.setTargetAtTime(forward.z, t, 0.02);
      L.upX.setTargetAtTime(up.x, t, 0.02);
      L.upY.setTargetAtTime(up.y, t, 0.02);
      L.upZ.setTargetAtTime(up.z, t, 0.02);
    } else {
      L.setPosition(pos.x, pos.y, pos.z);
      L.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  _panner(pos) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 1.4;
    p.maxDistance = 40;
    p.rolloffFactor = 1.15;
    p.positionX ? p.positionX.value = pos.x : p.setPosition(pos.x, pos.y, pos.z);
    if (p.positionX) { p.positionY.value = pos.y; p.positionZ.value = pos.z; }
    p.connect(this.busSfx);
    return p;
  }

  _noiseSource(rate = 1) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = rate;
    s.loop = true;
    return s;
  }

  /* ------------------------------------------------------------------ */
  /*  synth primitives                                                   */
  /* ------------------------------------------------------------------ */
  _burst({ pos = null, dur = 0.1, filter = 'lowpass', freq = 1200, q = 1, gain = 0.5, rate = 1, attack = 0.004, rev = 0.15, type = 'noise' }) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(gain, t + attack);
    out.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    const bq = this.ctx.createBiquadFilter();
    bq.type = filter;
    bq.frequency.value = freq;
    bq.Q.value = q;

    let src;
    if (type === 'noise') {
      src = this._noiseSource(rate);
    } else {
      src = this.ctx.createOscillator();
      src.type = type;
      src.frequency.value = freq;
    }
    src.connect(bq);
    bq.connect(out);
    const dest = pos ? this._panner(pos) : this.busSfx;
    out.connect(dest);
    if (rev > 0) {
      const rg = this.ctx.createGain();
      rg.gain.value = rev;
      out.connect(rg);
      rg.connect(this.reverb);
    }
    src.start(t);
    src.stop(t + dur + 0.02);
    if (type === 'noise') src.loop = true;
    setTimeout(() => { try { out.disconnect(); } catch (e) {} }, (dur + 0.4) * 1000);
  }

  _tone({ pos = null, freq = 220, endFreq = null, dur = 0.3, type = 'sine', gain = 0.2, attack = 0.01, rev = 0.2, detune = 0 }) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    o.detune.value = detune;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    const dest = pos ? this._panner(pos) : this.busSfx;
    g.connect(dest);
    if (rev > 0) { const rg = this.ctx.createGain(); rg.gain.value = rev; g.connect(rg); rg.connect(this.reverb); }
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /* ------------------------------------------------------------------ */
  /*  named sounds                                                       */
  /* ------------------------------------------------------------------ */
  play(name, opts = {}) {
    if (!this.ready) return;
    const pos = opts.pos || (opts.x !== undefined ? { x: opts.x, y: opts.y, z: opts.z } : null);
    const r = opts.rate || 1;
    const v = opts.volume ?? 1;
    switch (name) {
      case 'foot_wood':
        this._burst({ pos, dur: 0.13, filter: 'lowpass', freq: 420 + Math.random() * 160, q: 1.2, gain: 0.22 * v, rate: 0.9 + Math.random() * 0.2, rev: 0.1 });
        this._burst({ pos, dur: 0.05, filter: 'bandpass', freq: 1600 + Math.random() * 500, q: 2, gain: 0.05 * v, rev: 0.05 });
        break;
      case 'foot_concrete':
        this._burst({ pos, dur: 0.11, filter: 'lowpass', freq: 520 + Math.random() * 200, q: 0.8, gain: 0.24 * v, rev: 0.22 });
        this._burst({ pos, dur: 0.09, filter: 'bandpass', freq: 2400 + Math.random() * 900, q: 1.4, gain: 0.045 * v, rev: 0.2 });
        break;
      case 'foot_tile':
        this._burst({ pos, dur: 0.08, filter: 'bandpass', freq: 2100, q: 2.2, gain: 0.16 * v, rev: 0.25 });
        break;
      case 'door_open':
        this._tone({ pos, freq: 150, endFreq: 90, dur: 0.7, type: 'sawtooth', gain: 0.035 * v, rev: 0.3 });
        this._burst({ pos, dur: 0.55, filter: 'bandpass', freq: 700 + Math.random() * 300, q: 6, gain: 0.09 * v, rev: 0.3, rate: 0.7 });
        setTimeout(() => this._burst({ pos, dur: 0.12, filter: 'lowpass', freq: 240, gain: 0.18 * v, rev: 0.2 }), 420);
        break;
      case 'door_close':
        this._burst({ pos, dur: 0.22, filter: 'lowpass', freq: 260, gain: 0.3 * v, rev: 0.3 });
        this._burst({ pos, dur: 0.06, filter: 'bandpass', freq: 1800, q: 3, gain: 0.08 * v, rev: 0.2 });
        break;
      case 'door_locked':
        this._burst({ pos, dur: 0.09, filter: 'bandpass', freq: 900, q: 4, gain: 0.14 * v, rev: 0.15 });
        setTimeout(() => this._burst({ pos, dur: 0.12, filter: 'bandpass', freq: 600, q: 5, gain: 0.1 * v, rev: 0.15 }), 90);
        break;
      case 'knock': {
        const base = opts.pitch || 1;
        for (let i = 0; i < 3; i++) {
          setTimeout(() => {
            this._burst({ pos, dur: 0.14, filter: 'bandpass', freq: 190 * base, q: 9, gain: 0.34 * v, rev: 0.45 });
            this._burst({ pos, dur: 0.05, filter: 'lowpass', freq: 400, gain: 0.18 * v, rev: 0.3 });
          }, i * 190);
        }
        break;
      }
      case 'knock_single':
        this._burst({ pos, dur: 0.16, filter: 'bandpass', freq: 175, q: 8, gain: 0.32 * v, rev: 0.5 });
        this._burst({ pos, dur: 0.06, filter: 'lowpass', freq: 380, gain: 0.16 * v, rev: 0.35 });
        break;
      case 'pickup':
        this._tone({ pos, freq: 880, endFreq: 1320, dur: 0.16, type: 'triangle', gain: 0.06 * v, rev: 0.25 });
        this._burst({ pos, dur: 0.12, filter: 'highpass', freq: 3000, gain: 0.05 * v, rev: 0.1 });
        break;
      case 'paper':
        this._burst({ pos, dur: 0.3, filter: 'highpass', freq: 2200, q: 0.7, gain: 0.11 * v, rev: 0.12, rate: 1.3 });
        setTimeout(() => this._burst({ pos, dur: 0.18, filter: 'highpass', freq: 3000, gain: 0.07 * v, rev: 0.1 }), 130);
        break;
      case 'drawer':
        this._burst({ pos, dur: 0.35, filter: 'bandpass', freq: 1100, q: 1.2, gain: 0.1 * v, rev: 0.18, rate: 0.8 });
        this._burst({ pos, dur: 0.12, filter: 'lowpass', freq: 300, gain: 0.14 * v, rev: 0.15 });
        break;
      case 'lock_try':
        this._burst({ pos, dur: 0.06, filter: 'bandpass', freq: 1400, q: 8, gain: 0.09 * v, rev: 0.1 });
        break;
      case 'lock_open':
        this._burst({ pos, dur: 0.08, filter: 'bandpass', freq: 1100, q: 6, gain: 0.16 * v, rev: 0.2 });
        setTimeout(() => this._burst({ pos, dur: 0.2, filter: 'lowpass', freq: 500, gain: 0.16 * v, rev: 0.2 }), 110);
        break;
      case 'switch':
        this._burst({ pos, dur: 0.05, filter: 'bandpass', freq: 2600, q: 3, gain: 0.18 * v, rev: 0.1 });
        setTimeout(() => this._tone({ pos, freq: 120, endFreq: 60, dur: 0.5, type: 'sawtooth', gain: 0.05 * v, rev: 0.3 }), 60);
        break;
      case 'power_on':
        this._tone({ pos, freq: 50, endFreq: 50, dur: 1.6, type: 'sawtooth', gain: 0.05 * v, rev: 0.4 });
        this._burst({ pos, dur: 0.5, filter: 'bandpass', freq: 3000, q: 2, gain: 0.12 * v, rev: 0.3 });
        break;
      case 'whisper': {
        const dur = 2.2 + Math.random();
        const t = this.ctx.currentTime;
        const src = this._noiseSource(0.8 + Math.random() * 0.4);
        const bq = this.ctx.createBiquadFilter();
        bq.type = 'bandpass'; bq.frequency.value = 900; bq.Q.value = 7;
        const lfo = this.ctx.createOscillator();
        lfo.frequency.value = 3.1 + Math.random() * 2;
        const lfoGain = this.ctx.createGain();
        lfoGain.gain.value = 520;
        lfo.connect(lfoGain); lfoGain.connect(bq.frequency);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.1 * v, t + 0.4);
        g.gain.linearRampToValueAtTime(0.05 * v, t + dur * 0.6);
        g.gain.linearRampToValueAtTime(0, t + dur);
        src.connect(bq); bq.connect(g);
        const dest = pos ? this._panner(pos) : this.busSfx;
        g.connect(dest);
        const rg = this.ctx.createGain(); rg.gain.value = 0.5; g.connect(rg); rg.connect(this.reverb);
        src.start(t); lfo.start(t);
        src.stop(t + dur); lfo.stop(t + dur);
        break;
      }
      case 'thud':
        this._tone({ pos, freq: 90, endFreq: 40, dur: 0.5, type: 'sine', gain: 0.3 * v, rev: 0.3 });
        this._burst({ pos, dur: 0.25, filter: 'lowpass', freq: 180, gain: 0.2 * v, rev: 0.25 });
        break;
      case 'slam':
        this._burst({ pos, dur: 0.4, filter: 'lowpass', freq: 200, gain: 0.42 * v, rev: 0.6 });
        this._burst({ pos, dur: 0.5, filter: 'bandpass', freq: 900, q: 1, gain: 0.1 * v, rev: 0.6 });
        break;
      case 'glass':
        this._tone({ pos, freq: 2400, endFreq: 1200, dur: 0.4, type: 'triangle', gain: 0.08 * v, rev: 0.4 });
        this._burst({ pos, dur: 0.5, filter: 'highpass', freq: 3500, gain: 0.12 * v, rev: 0.4 });
        break;
      case 'static':
        this._burst({ pos, dur: 1.2, filter: 'bandpass', freq: 2400, q: 0.8, gain: 0.11 * v, rev: 0.2 });
        break;
      case 'tape_hiss':
        this._burst({ pos, dur: 2.0, filter: 'bandpass', freq: 3600, q: 0.7, gain: 0.05 * v, rev: 0.15, rate: 1.0 });
        break;
      case 'stinger':
        this._tone({ freq: 320, endFreq: 42, dur: 1.6, type: 'sawtooth', gain: 0.16 * v, rev: 0.7 });
        this._burst({ dur: 1.1, filter: 'bandpass', freq: 1200, q: 0.7, gain: 0.16 * v, rev: 0.7 });
        break;
      case 'heartbeat':
        this._tone({ freq: 58, endFreq: 34, dur: 0.3, type: 'sine', gain: 0.26 * v, rev: 0.1 });
        setTimeout(() => this._tone({ freq: 48, endFreq: 30, dur: 0.28, type: 'sine', gain: 0.18 * v, rev: 0.1 }), 260);
        break;
      case 'ui_hover':
        this._tone({ freq: 620, endFreq: 700, dur: 0.06, type: 'sine', gain: 0.03 * v, rev: 0.05 });
        break;
      case 'ui_click':
        this._tone({ freq: 340, endFreq: 240, dur: 0.12, type: 'triangle', gain: 0.06 * v, rev: 0.1 });
        break;
      case 'door_creak_long':
        this._tone({ pos, freq: 120, endFreq: 74, dur: 1.9, type: 'sawtooth', gain: 0.03 * v, rev: 0.6 });
        this._burst({ pos, dur: 1.7, filter: 'bandpass', freq: 620, q: 8, gain: 0.07 * v, rev: 0.6, rate: 0.5 });
        break;
      case 'phone_ring':
        this.ringPhone(opts.pos || { x: 0, y: 0, z: 0 }, opts.duration || 6000);
        break;
      case 'chapter':
        this._tone({ freq: 110, endFreq: 108, dur: 3.2, type: 'sine', gain: 0.1 * v, rev: 0.8 });
        this._tone({ freq: 165, endFreq: 164, dur: 3.4, type: 'sine', gain: 0.06 * v, rev: 0.8, detune: 6 });
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  continuous ambience                                                */
  /* ------------------------------------------------------------------ */
  startAmbience() {
    if (!this.ready || this._ambientNodes) return;
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(0.55, t + 5);
    g.connect(this.busAmb);

    // drone: two detuned oscillators + filtered noise
    const o1 = this.ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 52;
    const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 78; o2.detune.value = 7;
    const o3 = this.ctx.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 104; o3.detune.value = -12;
    const dg = this.ctx.createGain(); dg.gain.value = 0.12;
    o1.connect(dg); o2.connect(dg); o3.connect(dg);

    const n = this._noiseSource(0.45);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 1.6;
    const ng = this.ctx.createGain(); ng.gain.value = 0.11;
    n.connect(lp); lp.connect(ng);

    // slow breathing LFO on the noise
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.06;
    const lg = this.ctx.createGain(); lg.gain.value = 0.05;
    lfo.connect(lg); lg.connect(ng.gain);

    dg.connect(g); ng.connect(g);
    o1.start(t); o2.start(t); o3.start(t); n.start(t); lfo.start(t);

    this._ambientNodes = { g, o1, o2, o3, n, lfo, ng };
  }

  setAmbienceIntensity(v) {
    if (this._ambientNodes) {
      this._ambientNodes.g.gain.setTargetAtTime(0.55 * v, this.ctx.currentTime, 0.5);
    }
  }

  /** Random distant building noises, called from the game loop. */
  tickAmbience(dt, level, dread) {
    if (!this.ready) return;
    this._lastAmbient += dt;
    const interval = 9 + Math.random() * 10 - dread * 4;
    if (this._lastAmbient > interval) {
      this._lastAmbient = 0;
      const roll = Math.random();
      const dist = 7 + Math.random() * 9;
      const ang = Math.random() * Math.PI * 2;
      const pos = {
        x: this.positions.x + Math.cos(ang) * dist,
        y: this.positions.y + (Math.random() - 0.4) * 4,
        z: this.positions.z + Math.sin(ang) * dist
      };
      if (roll < 0.28) this.play('knock_single', { pos, volume: 0.55, pitch: 0.75 + Math.random() * 0.5 });
      else if (roll < 0.48) this._burst({ pos, dur: 0.9, filter: 'bandpass', freq: 420 + Math.random() * 300, q: 3, gain: 0.05, rev: 0.5, rate: 0.4 });
      else if (roll < 0.66) this._tone({ pos, freq: 70 + Math.random() * 40, endFreq: 40, dur: 1.4, type: 'sine', gain: 0.05, rev: 0.4 });
      else if (roll < 0.8) this.play('thud', { pos, volume: 0.4 });
      else if (roll < 0.9) this.play('whisper', { pos, volume: 0.35 });
      else this.play('glass', { pos, volume: 0.25 });
    }
  }

  ringPhone(pos, duration = 6000) {
    if (!this.ready) return;
    this.stopPhone();
    const panner = this._panner(pos);
    const gain = this.ctx.createGain();
    gain.gain.value = 0.12;
    gain.connect(panner);
    const start = this.ctx.currentTime;
    const bursts = Math.floor(duration / 2600);
    for (let i = 0; i < Math.max(1, bursts); i++) {
      const t0 = start + i * 2.6;
      for (const f of [440, 480]) {
        const o = this.ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0, t0);
        env.gain.linearRampToValueAtTime(1, t0 + 0.02);
        env.gain.setValueAtTime(1, t0 + 0.5);
        env.gain.linearRampToValueAtTime(0, t0 + 0.55);
        env.gain.setValueAtTime(0, t0 + 0.75);
        env.gain.linearRampToValueAtTime(1, t0 + 0.78);
        env.gain.setValueAtTime(1, t0 + 1.28);
        env.gain.linearRampToValueAtTime(0, t0 + 1.33);
        o.connect(env); env.connect(gain);
        o.start(t0); o.stop(t0 + 1.4);
      }
    }
    this._ringing = { panner, gain };
    setTimeout(() => this.stopPhone(), duration + 200);
  }

  stopPhone() {
    if (!this._ringing) return;
    try {
      this._ringing.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      setTimeout(() => { try { this._ringing.gain.disconnect(); } catch (e) {} }, 400);
    } catch (e) {}
    this._ringing = null;
  }

  /** faint rhythmic heartbeat used when the guest is very close */
  setHeartbeat(on, bpm = 62) {
    if (!this.ready) return;
    if (on && !this._heartbeat) {
      const tick = () => {
        if (!this._heartbeat) return;
        this.play('heartbeat', { volume: 0.8 });
        this._heartbeat.timer = setTimeout(tick, (60 / bpm) * 1000);
      };
      this._heartbeat = { timer: null, bpm };
      tick();
    } else if (!on && this._heartbeat) {
      clearTimeout(this._heartbeat.timer);
      this._heartbeat = null;
    }
  }

  stopAll() {
    this.stopPhone();
    this.setHeartbeat(false);
    if (this._ambientNodes) {
      const { g, o1, o2, o3, n, lfo } = this._ambientNodes;
      try {
        g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
        setTimeout(() => { try { o1.stop(); o2.stop(); o3.stop(); n.stop(); lfo.stop(); } catch (e) {} }, 900);
      } catch (e) {}
      this._ambientNodes = null;
    }
  }
}
