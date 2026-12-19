// aircraft-model.js — the Kestrel herself: a built-looking low-poly mail plane
// assembled from tapered fuselage sections, a strut-braced high wing with
// working ailerons, tail feathers, spinning prop blur, canopy glint, fixed
// gear, mail panniers and nav lights. Local axes: x right, y up, z forward;
// buildAircraft() poses her from the flight state each frame.

import { attitudeBasis, rgb, shadeColor } from './math3d.js';
import { shadeBySun } from './archipelago.js';

const CREAM = rgb('#f2e3c2');
const RED = rgb('#c8402e');
const TEAL = rgb('#2e7d86');
const DARK = rgb('#333a40');
const GLASS = rgb('#1d3d4d');
const TAN = rgb('#a9805a');

// One polygon in local space, posed into the world by `pose`.
function localPoly(pose, pts, col, extra = {}) {
  const world = pts.map(([x, y, z]) => [
    pose.origin[0] + pose.right[0] * x + pose.up[0] * y + pose.fwd[0] * z,
    pose.origin[1] + pose.right[1] * x + pose.up[1] * y + pose.fwd[1] * z,
    pose.origin[2] + pose.right[2] * x + pose.up[2] * y + pose.fwd[2] * z,
  ]);
  return { pts: world, col: shadeBySun(col, world), ...extra };
}
const flatLocal = (pose, pts, col, extra = {}) => {
  const p = localPoly(pose, pts, col, extra);
  p.col = col;
  return p;
};

// Tapered octagonal fuselage from a list of [forward, radius, centreHeight].
function fuselagePolys(pose, stations, colFor) {
  const polys = [], SIDES = 8;
  const ring = ([z, r, cy]) => {
    const pts = [];
    for (let i = 0; i < SIDES; i++) {
      const a = (i / SIDES) * Math.PI * 2 + Math.PI / SIDES;
      pts.push([Math.cos(a) * r, cy + Math.sin(a) * r * 0.92, z]);
    }
    return pts;
  };
  for (let s = 0; s < stations.length - 1; s++) {
    const a = ring(stations[s]), b = ring(stations[s + 1]);
    for (let i = 0; i < SIDES; i++) {
      const j = (i + 1) % SIDES;
      polys.push(localPoly(pose, [a[i], a[j], b[j], b[i]], colFor(s, i)));
    }
  }
  return polys;
}

// A tapered wing panel: root/tip chord, thickness, dihedral, optional sweep.
function wingPanel(pose, side, rootX, tipX, rootY, tipY, leadZ, rootChord, tipChord, thick, col, tipCol) {
  const t = thick / 2;
  const r = {
    leadTop: [side * rootX, rootY + t, leadZ],
    trailTop: [side * rootX, rootY + t, leadZ - rootChord],
    leadBot: [side * rootX, rootY - t, leadZ],
    trailBot: [side * rootX, rootY - t, leadZ - rootChord],
  };
  const tipLeadZ = leadZ - (rootChord - tipChord) * 0.45;
  const q = {
    leadTop: [side * tipX, tipY + t, tipLeadZ],
    trailTop: [side * tipX, tipY + t, tipLeadZ - tipChord],
    leadBot: [side * tipX, tipY - t, tipLeadZ],
    trailBot: [side * tipX, tipY - t, tipLeadZ - tipChord],
  };
  const polys = [
    localPoly(pose, [r.leadTop, q.leadTop, q.trailTop, r.trailTop], col),       // top
    localPoly(pose, [r.trailBot, q.trailBot, q.leadBot, r.leadBot], shadeColor(col, 0.72)), // underside
    localPoly(pose, [r.leadBot, q.leadBot, q.leadTop, r.leadTop], shadeColor(col, 1.06)),    // leading edge
    localPoly(pose, [q.trailBot, r.trailBot, r.trailTop, q.trailTop], shadeColor(col, 0.85)),
    localPoly(pose, [q.leadBot, q.trailBot, q.trailTop, q.leadTop], tipCol),     // tip cap
  ];
  return polys;
}

// Thin strut between two local points, drawn as a quad facing sideways.
function strut(pose, a, b, width, col) {
  return localPoly(pose, [
    [a[0] - width, a[1], a[2]], [a[0] + width, a[1], a[2]],
    [b[0] + width, b[1], b[2]], [b[0] - width, b[1], b[2]],
  ], col);
}

export function buildAircraft(plane, controls = {}, time = 0) {
  const basis = attitudeBasis(plane.heading, plane.pitch, plane.roll);
  const pose = { origin: plane.pos, ...basis };
  const polys = [];
  const aileron = (controls.roll || 0) * 0.32;    // radians of deflection
  const elevator = (controls.pitch || 0) * 0.3;

  // Fuselage: red cowl, cream cabin, teal cheatline band, tapering tail cone.
  const stations = [
    [4.9, 0.34, 0.12], [4.35, 0.82, 0.1], [3.4, 1.0, 0.08], [1.6, 1.06, 0.14],
    [-0.6, 0.98, 0.2], [-2.6, 0.72, 0.34], [-4.4, 0.42, 0.52], [-5.7, 0.16, 0.66],
  ];
  polys.push(...fuselagePolys(pose, stations, (s, i) => {
    if (s <= 1) return RED;                                   // engine cowl
    if (s === 3 && (i === 1 || i === 5)) return TEAL;         // cheatline flash
    if (s >= 5 && i >= 2 && i <= 3) return RED;               // tail stripe (top)
    return CREAM;
  }));
  // Cowl front plate + air intakes.
  polys.push(localPoly(pose, [[-0.62, -0.42, 4.52], [0.62, -0.42, 4.52], [0.62, 0.62, 4.52], [-0.62, 0.62, 4.52]], shadeColor(RED, 0.8)));
  for (const s of [-1, 1]) {
    polys.push(flatLocal(pose, [[s * 0.3, -0.52, 4.56], [s * 0.78, -0.52, 4.56], [s * 0.78, -0.18, 4.56], [s * 0.3, -0.18, 4.56]], DARK));
  }
  // Exhaust stub, oil-streaked.
  polys.push(strut(pose, [0.72, -0.62, 3.9], [0.95, -0.78, 3.1], 0.09, rgb('#5a4a42')));

  // Canopy bubble with a dawn glint, and the pilot's head inside.
  const canopyStations = [[2.5, 0.52, 0.78], [1.7, 0.78, 0.92], [0.5, 0.8, 0.94], [-0.5, 0.55, 0.82]];
  polys.push(...fuselagePolys(pose, canopyStations, (s, i) =>
    (s === 1 && i === 2) ? rgb('#bfe3ee') : GLASS));
  polys.push(localPoly(pose, [[-0.3, 0.95, 1.15], [0.3, 0.95, 1.15], [0.34, 1.55, 0.95], [-0.34, 1.55, 0.95]], rgb('#4a3428')));
  // Windscreen frame posts.
  for (const s of [-1, 1]) polys.push(strut(pose, [s * 0.66, 0.55, 2.45], [s * 0.6, 1.5, 1.75], 0.05, RED));

  // High wing with red tips, separate ailerons that move with the stick.
  for (const side of [-1, 1]) {
    polys.push(...wingPanel(pose, side, 0.4, 4.6, 1.32, 1.52, 1.95, 2.5, 2.15, 0.24, CREAM, CREAM));
    polys.push(...wingPanel(pose, side, 4.6, 7.7, 1.52, 1.86, 1.8, 2.15, 1.45, 0.2, CREAM, RED));
    // Aileron: trailing-edge flap on the outer panel, deflected by roll input.
    const defl = -side * aileron;
    const hingeY = 1.66, hingeZ = -0.28;
    const tipY = hingeY + 0.24 + Math.sin(defl) * 0.62;
    const tipZ = hingeZ - Math.cos(defl) * 0.62;
    polys.push(localPoly(pose, [
      [side * 4.7, hingeY + 0.1, hingeZ], [side * 7.55, hingeY + 0.34, hingeZ + 0.32],
      [side * 7.55, tipY + 0.24, tipZ + 0.32], [side * 4.7, tipY, tipZ],
    ], shadeColor(RED, 0.92)));
    // Lift struts from the lower longeron to the spar — she looks braced, not glued.
    polys.push(strut(pose, [side * 0.85, -0.55, 1.5], [side * 3.4, 1.38, 1.35], 0.07, TEAL));
    polys.push(strut(pose, [side * 0.85, -0.55, 0.1], [side * 3.4, 1.38, 0.35], 0.07, TEAL));
  }
  // Centre-section fuel cap + aerial mast and wire to the fin.
  polys.push(strut(pose, [0, 1.55, 0.4], [0, 2.25, 0.25], 0.035, DARK));
  polys.push(strut(pose, [0, 2.25, 0.25], [0, 2.5, -5.2], 0.016, DARK));

  // Tailplane + elevator, fin + rudder with a red flash.
  for (const side of [-1, 1]) {
    polys.push(...wingPanel(pose, side, 0.15, 2.7, 0.72, 0.8, -4.35, 1.5, 1.05, 0.16, CREAM, RED));
    const eY = 0.76 + Math.sin(elevator) * 0.55, eZ = -5.85 - Math.cos(elevator) * 0.55 + 0.55;
    polys.push(localPoly(pose, [
      [side * 0.2, 0.76, -5.85], [side * 2.6, 0.84, -5.55],
      [side * 2.6, eY + 0.08, eZ + 0.3], [side * 0.2, eY, eZ],
    ], shadeColor(RED, 0.9)));
  }
  polys.push(localPoly(pose, [[-0.09, 0.7, -4.1], [-0.09, 2.55, -5.15], [-0.09, 2.5, -5.85], [-0.09, 0.72, -5.8]], CREAM));
  polys.push(localPoly(pose, [[0.09, 0.7, -5.8], [0.09, 2.5, -5.85], [0.09, 2.55, -5.15], [0.09, 0.7, -4.1]], shadeColor(CREAM, 0.88)));
  polys.push(localPoly(pose, [[-0.1, 1.9, -5.0], [-0.1, 2.55, -5.15], [-0.1, 2.5, -5.85], [-0.1, 1.85, -5.82]], RED));
  polys.push(localPoly(pose, [[0.1, 1.85, -5.82], [0.1, 2.5, -5.85], [0.1, 2.55, -5.15], [0.1, 1.9, -5.0]], shadeColor(RED, 0.88)));

  // Mail panniers: tan sacks strapped either side of the rear cabin.
  for (const side of [-1, 1]) {
    const x0 = side * 0.92, x1 = side * 1.42;
    polys.push(localPoly(pose, [[x0, -0.5, 0.3], [x1, -0.42, 0.3], [x1, 0.42, 0.3], [x0, 0.5, 0.3]], TAN));
    polys.push(localPoly(pose, [[x1, -0.42, -1.5], [x0, -0.5, -1.5], [x0, 0.5, -1.5], [x1, 0.42, -1.5]], shadeColor(TAN, 0.85)));
    polys.push(localPoly(pose, [[x1, -0.42, 0.3], [x1, -0.42, -1.5], [x1, 0.42, -1.5], [x1, 0.42, 0.3]], shadeColor(TAN, 0.94)));
    polys.push(localPoly(pose, [[x1, 0.42, 0.3], [x1, 0.42, -1.5], [x0, 0.5, -1.5], [x0, 0.5, 0.3]], shadeColor(TAN, 1.08)));
    // Red strap + white mail flash on the outer face.
    polys.push(flatLocal(pose, [[x1 + side * 0.02, -0.42, -0.42], [x1 + side * 0.02, -0.42, -0.78],
      [x1 + side * 0.02, 0.42, -0.78], [x1 + side * 0.02, 0.42, -0.42]], RED));
  }

  // Fixed taildragger gear: oleo legs, spats, wheels, tailwheel.
  if (plane.gearDown) {
    for (const side of [-1, 1]) {
      polys.push(strut(pose, [side * 0.7, -0.7, 1.9], [side * 1.55, -1.95, 2.0], 0.11, TEAL));
      polys.push(strut(pose, [side * 0.7, -0.7, 0.9], [side * 1.55, -1.95, 2.0], 0.09, TEAL));
      // Wheel: dark tyre disc with a cream hub, in the fore-aft plane.
      const wheel = [], hub = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        wheel.push([side * 1.62, -2.0 + Math.sin(a) * 0.52, 2.0 + Math.cos(a) * 0.52]);
        hub.push([side * 1.66, -2.0 + Math.sin(a) * 0.24, 2.0 + Math.cos(a) * 0.24]);
      }
      polys.push(flatLocal(pose, wheel, DARK));
      polys.push(flatLocal(pose, hub, CREAM));
      // Spat fairing over the top of the wheel.
      polys.push(localPoly(pose, [
        [side * 1.44, -1.62, 2.62], [side * 1.8, -1.62, 2.62],
        [side * 1.8, -1.95, 1.42], [side * 1.44, -1.95, 1.42],
      ], RED));
    }
    polys.push(strut(pose, [0, 0.45, -5.3], [0, -0.55, -5.75], 0.06, DARK));
    const tw = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      tw.push([0.06, -0.72 + Math.sin(a) * 0.26, -5.8 + Math.cos(a) * 0.26]);
    }
    polys.push(flatLocal(pose, tw, DARK));
  }

  // Propeller: translucent blur disc, two blades at the spin angle, spinner.
  const propZ = 5.05, propR = 2.05;
  const spin = plane.propAngle;
  if (plane.throttle > 0.03 || plane.speed > 8) {
    const disc = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      disc.push([Math.cos(a) * propR, 0.12 + Math.sin(a) * propR, propZ]);
    }
    polys.push(flatLocal(pose, disc, rgb('#2c2c30'), { alpha: 0.16 + plane.throttle * 0.1, noFog: true }));
    const rim = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      rim.push([Math.cos(a) * propR, 0.12 + Math.sin(a) * propR, propZ + 0.02]);
    }
    polys.push(flatLocal(pose, rim, rgb('#e8dcc0'), { alpha: 0.1, noFog: true }));
  }
  for (const flip of [0, Math.PI]) {
    const a = spin + flip;
    const dx = Math.cos(a), dy = Math.sin(a);
    const px = -dy * 0.17, py = dx * 0.17;
    polys.push(flatLocal(pose, [
      [px, 0.12 + py, propZ + 0.05],
      [dx * propR * 0.97 + px * 0.55, 0.12 + dy * propR * 0.97 + py * 0.55, propZ + 0.05],
      [dx * propR * 0.97 - px * 0.55, 0.12 + dy * propR * 0.97 - py * 0.55, propZ + 0.05],
      [-px, 0.12 - py, propZ + 0.05],
    ], rgb('#4a3428'), { alpha: plane.speed > 12 || plane.throttle > 0.25 ? 0.42 : 0.95, noFog: true }));
    // Yellow blade tips, the classic warning flash.
    polys.push(flatLocal(pose, [
      [dx * propR * 0.82 + px * 0.62, 0.12 + dy * propR * 0.82 + py * 0.62, propZ + 0.06],
      [dx * propR * 0.97 + px * 0.55, 0.12 + dy * propR * 0.97 + py * 0.55, propZ + 0.06],
      [dx * propR * 0.97 - px * 0.55, 0.12 + dy * propR * 0.97 - py * 0.55, propZ + 0.06],
      [dx * propR * 0.82 - px * 0.62, 0.12 + dy * propR * 0.82 - py * 0.62, propZ + 0.06],
    ], rgb('#f2c14e'), { alpha: plane.speed > 12 || plane.throttle > 0.25 ? 0.5 : 0.95, noFog: true }));
  }
  polys.push(localPoly(pose, [[-0.3, -0.18, 4.95], [0.3, -0.18, 4.95], [0.3, 0.42, 4.95], [-0.3, 0.42, 4.95]], RED));
  polys.push(localPoly(pose, [[-0.3, 0.42, 4.95], [0.3, 0.42, 4.95], [0, 0.12, 5.65]], shadeColor(RED, 1.1)));
  polys.push(localPoly(pose, [[0.3, -0.18, 4.95], [-0.3, -0.18, 4.95], [0, 0.12, 5.65]], shadeColor(RED, 0.8)));

  // Nav lights: red port, green starboard, white tail, blinking beacon.
  const toWorld = ([x, y, z]) => [
    pose.origin[0] + pose.right[0] * x + pose.up[0] * y + pose.fwd[0] * z,
    pose.origin[1] + pose.right[1] * x + pose.up[1] * y + pose.fwd[1] * z,
    pose.origin[2] + pose.right[2] * x + pose.up[2] * y + pose.fwd[2] * z,
  ];
  const blink = (time % 1.4) < 0.16;
  const lights = [
    { pos: toWorld([-7.72, 1.86, 0.9]), col: '#ff4a3d', r: 5 },
    { pos: toWorld([7.72, 1.86, 0.9]), col: '#3dff7a', r: 5 },
    { pos: toWorld([0, 0.72, -5.85]), col: '#fff6e0', r: 4 },
  ];
  if (blink) lights.push({ pos: toWorld([0, 2.62, -5.3]), col: '#ff3b30', r: 8 });

  return { polys, lights };
}
