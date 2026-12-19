// sound-engine.js — all audio is synthesized with WebAudio: a puttering
// radial engine whose note follows the throttle, slipstream wind that rises
// with airspeed, and one-shot chimes, thuds and warning beeps. Nothing loads
// from the network; the context starts on the first key press or click.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  // Must be called from a user gesture at least once.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, plus a putter LFO on gain.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.putter = ctx.createOscillator();
    this.putter.type = 'sine';
    this.putterGain = ctx.createGain();
    this.putterGain.gain.value = 0;
    this.putter.connect(this.putterGain);
    this.putterGain.connect(this.engineGain.gain);
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
    this.putter.start();

    // Wind: looping filtered noise.
    const noiseLen = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04; // brownish
      data[i] = last * 3.2;
    }
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = buffer;
    this.windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.windSource.start();
    this.lastBeep = 0;
  }

  // Continuous state: call every frame while flying.
  update(throttle, speed, stalled, engineAlive, time) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = engineAlive ? 0.22 + throttle * 0.78 : 0.05;
    const freq = 42 + rpm * 88;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.09);
    this.engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, t, 0.09);
    this.engineFilter.frequency.setTargetAtTime(300 + rpm * 950, t, 0.12);
    this.engineGain.gain.setTargetAtTime(engineAlive ? 0.05 + throttle * 0.11 : 0.012, t, 0.12);
    this.putter.frequency.setTargetAtTime(9 + rpm * 26, t, 0.1);
    this.putterGain.gain.setTargetAtTime(engineAlive ? 0.028 + throttle * 0.03 : 0, t, 0.12);
    const wind = Math.min(0.34, Math.max(0, (speed - 16) / 190));
    this.windGain.gain.setTargetAtTime(wind, t, 0.18);
    this.windFilter.frequency.setTargetAtTime(480 + speed * 13, t, 0.2);
    if (stalled && time - this.lastBeep > 0.62) {
      this.lastBeep = time;
      this.beep(880, 0.14, 0.12);
    }
  }

  silence() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.15);
    this.windGain.gain.setTargetAtTime(0, t, 0.15);
  }

  tone(freq, dur, gain, type = 'sine', slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  beep(freq = 880, dur = 0.14, gain = 0.12) {
    this.tone(freq, dur, gain, 'square');
  }
  ringChime() {
    this.tone(1318, 0.34, 0.16, 'sine');
    this.tone(1760, 0.42, 0.13, 'sine', null, 0.07);
    this.tone(2637, 0.3, 0.06, 'sine', null, 0.14);
  }
  crateRelease() {
    this.tone(520, 0.22, 0.1, 'triangle', 240);
  }
  crateThud(good) {
    this.tone(good ? 150 : 96, 0.28, 0.24, 'sine', 52);
    if (good) {
      this.tone(1046, 0.3, 0.12, 'sine', null, 0.09);
      this.tone(1568, 0.36, 0.1, 'sine', null, 0.17);
    }
  }
  touchdown(sinkRate) {
    const hard = Math.min(0.4, 0.1 + sinkRate * 0.05);
    this.tone(120, 0.3, hard, 'sine', 48);
    this.tone(2400, 0.09, 0.05, 'triangle', 1700); // tyre chirp
  }
  liftoff() {
    this.tone(660, 0.25, 0.08, 'sine', 990);
  }
  gearClunk() {
    this.tone(210, 0.16, 0.14, 'triangle', 120);
    this.tone(340, 0.12, 0.08, 'triangle', 210, 0.09);
  }
  completeFanfare() {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.5, 0.13, 'triangle', null, i * 0.13));
  }
  crash() {
    if (!this.ctx) return;
    this.tone(90, 0.8, 0.4, 'sawtooth', 34);
    this.tone(55, 1.0, 0.36, 'sine', 28);
    this.silence();
  }
  uiClick() {
    this.tone(740, 0.07, 0.07, 'triangle');
  }
}
