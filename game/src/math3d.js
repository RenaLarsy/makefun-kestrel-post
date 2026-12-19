// math3d.js — small vector / angle helpers and the pinhole camera the whole game shares.
// World axes: +x east, +y up, +z south. Heading 0 = north (-z), 90 = east (+x).
// Vectors are plain [x, y, z] arrays so geometry code stays terse and allocation-light.

export const DEG = Math.PI / 180;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Wrap an angle in degrees to (-180, 180].
export const wrapDeg = (d) => ((d + 540) % 360) - 180;
// Wrap a compass heading to [0, 360).
export const wrapHeading = (d) => ((d % 360) + 360) % 360;
// Shortest signed turn from heading a to heading b, in degrees.
export const headingDelta = (a, b) => wrapDeg(b - a);

export const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vScale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vCross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const vLen = (a) => Math.hypot(a[0], a[1], a[2]);
export function vNorm(a) {
  const l = vLen(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// Deterministic RNG (mulberry32) so the archipelago is identical on every load.
export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Aircraft attitude basis from heading / pitch / roll, all in degrees.
// Returns { fwd, right, up } unit vectors in world space.
export function attitudeBasis(headingDeg, pitchDeg, rollDeg) {
  const h = headingDeg * DEG, p = pitchDeg * DEG, r = rollDeg * DEG;
  const fwd = [Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p)];
  // Level right vector, then roll it (and up) around the forward axis.
  const rightLevel = [Math.cos(h), 0, Math.sin(h)];
  const upLevel = vCross(rightLevel, fwd);
  const right = vAdd(vScale(rightLevel, Math.cos(r)), vScale(upLevel, Math.sin(r)));
  const up = vAdd(vScale(upLevel, Math.cos(r)), vScale(rightLevel, -Math.sin(r)));
  return { fwd, right, up };
}

// Pinhole camera looking from pos toward target, with an extra roll in degrees
// (used so the chase camera leans a little into the bank without fighting the pilot).
export function makeCamera(pos, target, rollDeg = 0) {
  const fwd = vNorm(vSub(target, pos));
  let right = vNorm(vCross(fwd, [0, 1, 0]));
  if (!isFinite(right[0])) right = [1, 0, 0];
  let up = vCross(right, fwd);
  if (rollDeg) {
    const r = rollDeg * DEG, c = Math.cos(r), s = Math.sin(r);
    const nr = vAdd(vScale(right, c), vScale(up, s));
    const nu = vAdd(vScale(up, c), vScale(right, -s));
    right = nr; up = nu;
  }
  return { pos, fwd, right, up };
}

// Project a world point. Returns [screenX, screenY, depth] where depth is the
// forward distance in metres (<= 0 means behind the camera).
export function projectPoint(cam, p, width, height, focal) {
  const dx = p[0] - cam.pos[0], dy = p[1] - cam.pos[1], dz = p[2] - cam.pos[2];
  const cx = dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2];
  const cy = dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2];
  const cz = dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2];
  if (cz <= 0.1) return [0, 0, cz];
  return [width / 2 + (cx / cz) * focal, height / 2 - (cy / cz) * focal, cz];
}

// Camera-space coordinates of a world point: [right, up, forward].
export function toCameraSpace(cam, p) {
  const dx = p[0] - cam.pos[0], dy = p[1] - cam.pos[1], dz = p[2] - cam.pos[2];
  return [
    dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2],
    dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2],
    dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2],
  ];
}

// Colour helpers. Colours travel through the renderer as [r, g, b] 0..255 triples
// so dawn fog can be blended in per polygon at draw time.
export const rgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
export const shadeColor = (c, f) => [
  clamp(c[0] * f, 0, 255),
  clamp(c[1] * f, 0, 255),
  clamp(c[2] * f, 0, 255),
];
export const mixColor = (a, b, t) => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
export const cssColor = (c, alpha = 1) =>
  alpha >= 1
    ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
    : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;
