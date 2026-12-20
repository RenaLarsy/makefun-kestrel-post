// input-touch-mouse.js — keyboard, mouse steering and touch buttons.
// Produces one plain input state the flight model reads: pitch, bank and
// throttleDelta in [-1, 1], plus one-shot actions queued for the main loop.

import { clamp } from './math-camera.js';

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.actions = [];
    this.mouseSteer = false;
    this.mouseX = 0;
    this.mouseY = 0;
    this.touch = { pitch: 0, bank: 0, throttle: 0 };
    this.canvas = canvas;

    window.addEventListener('keydown', (event) => {
      const code = event.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
        event.preventDefault();
      }
      if (!event.repeat) this.actions.push(code);
      this.keys.add(code);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointermove', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      this.mouseY = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    });
    canvas.addEventListener('pointerdown', (event) => {
      this.actions.push('PointerDown');
      this.pointerAt = { x: event.clientX, y: event.clientY };
    });

    this.bindTouchButtons();
  }

  // Touch buttons are real DOM buttons in index.html, shown only on
  // coarse pointers; hold-to-fly via pointer events.
  bindTouchButtons() {
    const hold = (id, apply) => {
      const el = document.getElementById(id);
      if (!el) return;
      const on = (event) => { event.preventDefault(); apply(1); };
      const off = (event) => { event.preventDefault(); apply(0); };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    hold('touch-left', (v) => { this.touch.bank = v ? -1 : 0; });
    hold('touch-right', (v) => { this.touch.bank = v ? 1 : 0; });
    hold('touch-climb', (v) => { this.touch.pitch = v ? 1 : 0; });
    hold('touch-descend', (v) => { this.touch.pitch = v ? -1 : 0; });
    hold('touch-throttle-up', (v) => { this.touch.throttle = v ? 1 : 0; });
    hold('touch-throttle-down', (v) => { this.touch.throttle = v ? -1 : 0; });
    const tap = (id, code) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.actions.push(code);
      });
    };
    tap('touch-drop', 'Space');
    tap('touch-camera', 'KeyC');
    tap('touch-start', 'Enter');
  }

  has(...codes) {
    return codes.some((code) => this.keys.has(code));
  }

  // Drain one-shot actions (Enter, Space, C, G, P, digits, clicks...).
  takeActions() {
    const taken = this.actions;
    this.actions = [];
    return taken;
  }

  // Continuous flight input for this frame. Pull (Down/S) climbs, like a
  // real stick; mouse steering maps screen offset to bank and pitch.
  flightInput() {
    let pitch = 0;
    let bank = 0;
    let throttleDelta = 0;
    if (this.has('ArrowDown', 'KeyS')) pitch += 1;
    if (this.has('ArrowUp', 'KeyW')) pitch -= 1;
    if (this.has('ArrowLeft', 'KeyA')) bank -= 1;
    if (this.has('ArrowRight', 'KeyD')) bank += 1;
    if (this.has('KeyR', 'ShiftLeft', 'ShiftRight')) throttleDelta += 1;
    if (this.has('KeyF', 'ControlLeft', 'ControlRight')) throttleDelta -= 1;
    if (this.mouseSteer) {
      bank += clamp(this.mouseX * 1.25, -1, 1);
      pitch += clamp(this.mouseY * 1.15, -1, 1);
    }
    pitch += this.touch.pitch;
    bank += this.touch.bank;
    throttleDelta += this.touch.throttle;
    return {
      pitch: clamp(pitch, -1, 1),
      bank: clamp(bank, -1, 1),
      throttleDelta: clamp(throttleDelta, -1, 1),
    };
  }
}
