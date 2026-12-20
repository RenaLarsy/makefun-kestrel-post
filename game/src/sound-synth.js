// sound-synth.js — synthesized WebAudio: a puttering engine, wind rush that
// follows airspeed, stall horn, and one-shot chimes for rings, deliveries
// and landings. No audio assets; starts on the first key press or click.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  // Must be called from a user gesture at least once.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, putter from an LFO.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 31;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();

    // Wind: filtered noise, gain follows airspeed.
    const noiseLength = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i++) data[i] = Math.random() * 2 - 1;
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = buffer;
    this.windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.windSource.start();
  }

  // Per-frame engine/wind update from the flight state.
  update(plane, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.25 + plane.throttle * 0.75 : 0;
    this.engineOsc.frequency.setTargetAtTime(46 + rpm * 74, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(23 + rpm * 37, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + rpm * 700, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + rpm * 0.075 : 0, t, 0.12);
    const windLevel = flying ? Math.min(0.16, Math.max(0, (plane.speed - 26)) * 0.0032) : 0;
    this.windGain.gain.setTargetAtTime(windLevel, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(480 + plane.speed * 14, t, 0.15);
  }

  tone(freq, at, dur, type = 'sine', gain = 0.16) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    osc.connect(env);
    env.connect(this.master);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  chime(kind) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (kind === 'ring') {
      this.tone(880, now, 0.34, 'sine', 0.18);
      this.tone(1318, now + 0.09, 0.42, 'sine', 0.16);
    } else if (kind === 'delivered') {
      this.tone(659, now, 0.3, 'triangle', 0.18);
      this.tone(880, now + 0.11, 0.3, 'triangle', 0.18);
      this.tone(1174, now + 0.22, 0.5, 'triangle', 0.16);
    } else if (kind === 'drop') {
      this.tone(420, now, 0.22, 'sine', 0.1);
      this.tone(300, now + 0.1, 0.3, 'sine', 0.08);
    } else if (kind === 'landing') {
      this.tone(196, now, 0.4, 'triangle', 0.2);
      this.tone(392, now + 0.12, 0.5, 'triangle', 0.14);
    } else if (kind === 'crash') {
      this.tone(90, now, 0.7, 'sawtooth', 0.22);
      this.tone(58, now + 0.08, 0.9, 'square', 0.16);
    } else if (kind === 'stall') {
      this.tone(740, now, 0.16, 'square', 0.07);
      this.tone(740, now + 0.2, 0.16, 'square', 0.07);
    } else if (kind === 'click') {
      this.tone(1046, now, 0.12, 'sine', 0.1);
    } else if (kind === 'fanfare') {
      [523, 659, 784, 1046].forEach((f, i) => this.tone(f, now + i * 0.13, 0.55, 'triangle', 0.17));
    }
  }
}
