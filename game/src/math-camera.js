// math-camera.js — small vector helpers and the pinhole camera that turns
// world points (x east, y up, z north, metres) into screen points.
// Everything in the game is drawn with this one projection, so the terrain,
// the rings, the village and the mail crates all agree about where "ahead" is.

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

// Wrap an angle to [-PI, PI) so heading maths never spins the long way round.
export function wrapAngle(a) {
  while (a >= Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

// Compass heading in degrees (0 = north, 90 = east) from a world heading
// angle measured the same way: heading vector is (sin h, cos h) in (x, z).
export function headingDegrees(h) {
  let d = Math.round(h / DEG) % 360;
  if (d < 0) d += 360;
  return d === 0 ? 360 : d;
}

export function pad3(n) {
  return String(n).padStart(3, '0');
}

// Deterministic pseudo-random from an integer seed. The archipelago, the
// trees and the clouds must look identical on every load and in every
// screenshot, so nothing in world generation may call Math.random.
export function seeded(seed) {
  let s = (seed * 2654435761) >>> 0;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

// Smooth value noise for island shoulders and field patchwork.
export function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

// A camera is a position plus an orthonormal basis. Pitch looks up/down,
// roll banks the horizon; both come straight from the aeroplane so the
// world tilts exactly as much as the pilot asked it to.
export class Camera {
  constructor(width, height) {
    this.resize(width, height);
    this.pos = { x: 0, y: 300, z: -900 };
    this.fwd = { x: 0, y: 0, z: 1 };
    this.right = { x: 1, y: 0, z: 0 };
    this.up = { x: 0, y: 1, z: 0 };
  }

  resize(width, height) {
    this.w = width;
    this.h = height;
    this.cx = width / 2;
    this.cy = height / 2;
    // Focal length: a touch wider than 60 degrees vertical reads fast and
    // keeps the runway, rings and horizon in frame together.
    this.f = height * 0.92;
  }

  // Pose the camera. heading/pitch/roll are radians; roll is damped by the
  // caller in chase view so the horizon never whips.
  pose(pos, heading, pitch, roll) {
    this.pos = pos;
    const sh = Math.sin(heading), ch = Math.cos(heading);
    const sp = Math.sin(pitch), cp = Math.cos(pitch);
    this.fwd = { x: sh * cp, y: sp, z: ch * cp };
    // Right before roll: perpendicular to heading, level with the sea.
    const rx = ch, rz = -sh;
    const sr = Math.sin(roll), cr = Math.cos(roll);
    // Up before roll completes the triad.
    const ux = -sh * sp, uy = cp, uz = -ch * sp;
    this.right = {
      x: rx * cr + ux * sr,
      y: uy * sr,
      z: rz * cr + uz * sr,
    };
    this.up = {
      x: ux * cr - rx * sr,
      y: uy * cr,
      z: uz * cr - rz * sr,
    };
    this.heading = heading;
    this.pitch = pitch;
    this.roll = roll;
  }

  // Project one world point. Returns null behind the near plane, else
  // {x, y, depth, scale} where scale turns metres into pixels at depth.
  project(x, y, z) {
    const dx = x - this.pos.x, dy = y - this.pos.y, dz = z - this.pos.z;
    const cz = dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z;
    if (cz < 2.5) return null;
    const cx = dx * this.right.x + dy * this.right.y + dz * this.right.z;
    const cy = dx * this.up.x + dy * this.up.y + dz * this.up.z;
    return {
      x: this.cx + (this.f * cx) / cz,
      y: this.cy - (this.f * cy) / cz,
      depth: cz,
      scale: this.f / cz,
    };
  }

  // Depth only, for painter sorting and frustum culling.
  depthOf(x, y, z) {
    return (x - this.pos.x) * this.fwd.x
      + (y - this.pos.y) * this.fwd.y
      + (z - this.pos.z) * this.fwd.z;
  }

  // Project a far-away direction (sun, compass landmarks) onto the sky.
  projectDirection(dx, dy, dz) {
    const cz = dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z;
    if (cz < 0.02) return null;
    const cx = dx * this.right.x + dy * this.right.y + dz * this.right.z;
    const cy = dx * this.up.x + dy * this.up.y + dz * this.up.z;
    return {
      x: this.cx + (this.f * cx) / cz,
      y: this.cy - (this.f * cy) / cz,
      facing: cz,
    };
  }
}

// Mix two [r,g,b] colours; the renderer shades with this constantly.
export function mixColour(a, b, t) {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

export function cssColour(c, alpha = 1) {
  return alpha >= 1
    ? `rgb(${c[0]},${c[1]},${c[2]})`
    : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

// Dawn fog: distant things melt toward a warm pale horizon colour instead
// of a grey one, which keeps the whole scene bright and readable.
export const FOG_COLOUR = [255, 224, 188];
export function applyFog(colour, depth) {
  const t = clamp((depth - 1400) / 7800, 0, 0.82);
  return t <= 0 ? colour : mixColour(colour, FOG_COLOUR, t);
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatSigned(value, digits = 1) {
  const v = value.toFixed(digits);
  return value > 0 ? `+${v}` : v;
}
