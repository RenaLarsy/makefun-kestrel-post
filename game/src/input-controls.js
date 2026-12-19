// input-controls.js — keyboard, mouse-steering and touch buttons, unified
// into one per-frame control reading plus a queue of one-shot key presses
// (drop, gear, camera, pause...) the game drains each frame.

import { clamp } from './math3d.js';

export class InputControls {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressQueue = [];
    this.mouseSteer = false;
    this.mouseX = 0.5;
    this.mouseY = 0.5;
    this.touch = { pitch: 0, roll: 0, throttle: 0 };
    this.onAnyGesture = null; // sound unlock hook
    this.onClick = null;      // (x, y) in canvas pixels, for title cards
    this.onHover = null;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressQueue.push(e.code);
      this.keys.add(e.code);
      if (this.onAnyGesture) this.onAnyGesture();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = (e.clientX - rect.left) / rect.width;
      this.mouseY = (e.clientY - rect.top) / rect.height;
      if (this.onHover) {
        this.onHover(this.mouseX * canvas.width, this.mouseY * canvas.height);
      }
    });
    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      if (this.onAnyGesture) this.onAnyGesture();
      if (this.onClick) {
        this.onClick(
          (e.clientX - rect.left) / rect.width * canvas.width,
          (e.clientY - rect.top) / rect.height * canvas.height,
        );
      }
    });
    this.buildTouchButtons();
  }

  // Minimal touch cluster: pitch/roll pad left, throttle + drop right.
  // Only shown on coarse-pointer devices; harmless on desktop.
  buildTouchButtons() {
    if (!window.matchMedia || !window.matchMedia('(pointer: coarse)').matches) return;
    const wrap = document.createElement('div');
    wrap.id = 'touch-controls';
    const mk = (label, style, on, off) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = style;
      const start = (e) => { e.preventDefault(); if (this.onAnyGesture) this.onAnyGesture(); on(); };
      const end = (e) => { e.preventDefault(); off(); };
      b.addEventListener('touchstart', start, { passive: false });
      b.addEventListener('touchend', end, { passive: false });
      b.addEventListener('touchcancel', end, { passive: false });
      wrap.appendChild(b);
      return b;
    };
    const base = 'position:fixed;z-index:20;width:62px;height:62px;border-radius:50%;' +
      'background:rgba(10,16,30,0.55);color:#fdf3dd;border:2px solid rgba(255,196,130,0.6);' +
      'font:800 22px system-ui;touch-action:none;';
    mk('◀', base + 'left:18px;bottom:96px', () => { this.touch.roll = -1; }, () => { this.touch.roll = 0; });
    mk('▶', base + 'left:150px;bottom:96px', () => { this.touch.roll = 1; }, () => { this.touch.roll = 0; });
    mk('▲', base + 'left:84px;bottom:164px', () => { this.touch.pitch = 1; }, () => { this.touch.pitch = 0; });
    mk('▼', base + 'left:84px;bottom:28px', () => { this.touch.pitch = -1; }, () => { this.touch.pitch = 0; });
    mk('＋', base + 'right:18px;bottom:164px', () => { this.touch.throttle = 1; }, () => { this.touch.throttle = 0; });
    mk('－', base + 'right:18px;bottom:96px', () => { this.touch.throttle = -1; }, () => { this.touch.throttle = 0; });
    mk('✉', base + 'right:96px;bottom:28px', () => this.pressQueue.push('Space'), () => {});
    document.body.appendChild(wrap);
  }

  drainPresses() {
    const out = this.pressQueue;
    this.pressQueue = [];
    return out;
  }

  // Smoothed analogue reading for this frame. pitch +1 = pull (climb),
  // roll +1 = bank right, throttleDelta is lever speed per second.
  read(dt) {
    const k = this.keys;
    let pitch = 0, roll = 0, throttleDelta = 0;
    if (k.has('ArrowUp') || k.has('KeyW')) pitch -= 1;   // push: nose down
    if (k.has('ArrowDown') || k.has('KeyS')) pitch += 1; // pull: nose up
    if (k.has('ArrowLeft') || k.has('KeyA')) roll -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) roll += 1;
    if (k.has('KeyR') || k.has('ShiftLeft') || k.has('ShiftRight')) throttleDelta += 0.85;
    if (k.has('KeyF') || k.has('ControlLeft') || k.has('ControlRight')) throttleDelta -= 0.85;
    if (this.mouseSteer) {
      roll += clamp((this.mouseX - 0.5) * 2.6, -1, 1);
      pitch += clamp((this.mouseY - 0.5) * 2.6, -1, 1);
    }
    pitch += this.touch.pitch;
    roll += this.touch.roll;
    throttleDelta += this.touch.throttle * 0.85;
    // Ease toward the target so taps feel like stick pressure, not switches.
    const ease = 1 - Math.exp(-dt * 7);
    this.smoothPitch = (this.smoothPitch || 0) + (clamp(pitch, -1, 1) - (this.smoothPitch || 0)) * ease;
    this.smoothRoll = (this.smoothRoll || 0) + (clamp(roll, -1, 1) - (this.smoothRoll || 0)) * ease;
    return {
      pitch: this.smoothPitch,
      roll: this.smoothRoll,
      throttleDelta,
    };
  }
}
