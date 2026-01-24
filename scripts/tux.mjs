// Tux drawn in ASCII, ported from assets/js/mascot.js of cotoo.dev (hats and rasterizer only, no DOM).
// Model: "Tux" by Andy Cuccaro, CC BY 4.0
import { readFileSync } from "node:fs";

const RAMP = " .,:;i1tfLCG08@";
const SS = 2;
const PAD = 1.6;
const CAM_Z = 6;
const HALF = 1.6;
const atDesk = false;
const LIGHT = (() => {
  const l = [-0.45, 0.65, 0.62];
  const n = Math.hypot(...l);
  return l.map((v) => v / n);
})();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = (x, y) => {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

  const DESK = {
    face: 0.35, tux: [-0.75, -0.3], floor: -1.3, lean: 0.06, top: -0.3, pitch: 0.22,
    board: { x0: -0.65, x1: 1.95, z0: 0.56, z1: 1.45 },
    keyboard: [0, 0.7], monitor: [1.25, 1.05], monitorScale: 0.85,
    shift: [0.1, -0.1], scale: 0.8,
    arm: { x: 0.5, y: 0.3, z: -0.05, inward: 0.12, rest: -0.3, lift: -0.8, reach: 0.05 },
  };
  const flipperInner = (y) => 0.4 + (0.2 - y) * 0.42;
  const flipperWeight = (x, y, z) => {
    if (y > 0.36 || y < -0.55) return 0;
    return clamp((Math.abs(x) - flipperInner(y)) / 0.1, 0, 1) * clamp((0.36 - y) / 0.14, 0, 1) * clamp((z + 0.3) / 0.15, 0, 1);
  };

  // Holding the balloon: his right flipper is folded into his side (it is part of the body mesh, so bending it would
  // drag the side along) and drawn again on its own, slim and raised from the shoulder to "hand"
  const HOLD = { shoulder: [0.48, 0.28, 0.12], hand: [1.15, -0.3, 0.32] };

  // Easter Sunday for a year (the Gregorian computus)
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100;
    const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
  }

  const birthday = (date) => date.getMonth() === 3 && date.getDate() === 27;

  function buildSkin(skin) {
    const pos = [], nor = [], mats = [], idx = [];
    // How much each vertex sways with the balloon (only the balloon has it)
    let sway = null;

    // A grid over a parametric surface f(u, v) -> [x, y, z]. Normals come from its derivatives and point away from
    // center(u, v); each triangle is wound so its face normal agrees with them (the model's own convention)
    function surface(f, nu, nv, center, matOf) {
      const base = pos.length / 3;
      const e = 1e-3;
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) {
          const u = i / nu, v = j / nv;
          const p = f(u, v);
          const pu = f(Math.min(1, u + e), v), pu0 = f(Math.max(0, u - e), v);
          const pv = f(u, Math.min(1, v + e)), pv0 = f(u, Math.max(0, v - e));
          const du = [pu[0] - pu0[0], pu[1] - pu0[1], pu[2] - pu0[2]];
          const dv = [pv[0] - pv0[0], pv[1] - pv0[1], pv[2] - pv0[2]];
          let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
          const c = center(u, v);
          const out = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
          let len = Math.hypot(n[0], n[1], n[2]);
          // Degenerate spots (a cone's tip, a sphere's poles) take the outward direction instead
          if (len < 1e-9) {
            n = out;
            len = Math.hypot(n[0], n[1], n[2]) || 1;
          }
          const sign = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1;
          pos.push(p[0], p[1], p[2]);
          nor.push((sign * n[0]) / len, (sign * n[1]) / len, (sign * n[2]) / len);
          mats.push(matOf(p, u, v));
        }
      }
      const at = (i, j) => base + j * (nu + 1) + i;
      const tri = (a, b, c) => {
        const A = a * 3, B = b * 3, C = c * 3;
        const ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2];
        const vx = pos[C] - pos[A], vy = pos[C + 1] - pos[A + 1], vz = pos[C + 2] - pos[A + 2];
        const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
        const d = fx * (nor[A] + nor[B] + nor[C]) + fy * (nor[A + 1] + nor[B + 1] + nor[C + 1]) + fz * (nor[A + 2] + nor[B + 2] + nor[C + 2]);
        if (d >= 0) idx.push(a, b, c);
        else idx.push(a, c, b);
      };
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
          tri(at(i, j), at(i + 1, j), at(i + 1, j + 1));
          tri(at(i, j), at(i + 1, j + 1), at(i, j + 1));
        }
      }
    }

    const TAU = Math.PI * 2;
    // Shapes can pass through a transform "xf" (a tilt, a lean) before they are placed on his head
    const same = (p) => p;
    const matFn = (mat) => (typeof mat === "function" ? mat : () => mat);
    const sphere = (cx, cy, cz, rx, ry, rz, mat, xf = same) =>
      surface(
        (u, v) => {
          const a = u * TAU, b = v * Math.PI;
          return xf([cx + rx * Math.sin(b) * Math.cos(a), cy + ry * Math.cos(b), cz + rz * Math.sin(b) * Math.sin(a)]);
        },
        14, 8, () => xf([cx, cy, cz]), matFn(mat)
      );
    // A cone standing on y0, its tip h above
    const cone = (cx, y0, cz, r, h, mat, xf = same) =>
      surface(
        (u, t) => xf([cx + r * (1 - t) * Math.cos(u * TAU), y0 + h * t, cz + r * (1 - t) * Math.sin(u * TAU)]),
        14, 6, (u, t) => xf([cx, y0 + h * t, cz]), matFn(mat)
      );
    // A wall of a cylinder around the y axis
    const wall = (cx, y0, y1, cz, r, mat, xf = same) =>
      surface(
        (u, v) => xf([cx + r * Math.cos(u * TAU), y0 + (y1 - y0) * v, cz + r * Math.sin(u * TAU)]),
        20, 2, (u, v) => xf([cx, y0 + (y1 - y0) * v, cz]), matFn(mat)
      );
    // A ring: a circle of radius R around the y axis, swept by a tube of radius r
    const ring = (cx, cy, cz, R, r, mat, xf = same) =>
      surface(
        (u, v) => {
          const a = u * TAU, b = v * TAU;
          return xf([cx + (R + r * Math.cos(b)) * Math.cos(a), cy + r * Math.sin(b), cz + (R + r * Math.cos(b)) * Math.sin(a)]);
        },
        20, 6, (u) => xf([cx + R * Math.cos(u * TAU), cy, cz + R * Math.sin(u * TAU)]), matFn(mat)
      );
    // A box with rounded edges (a superquadric), for flat boards
    const slab = (cx, cy, cz, rx, ry, rz, mat, xf = same) => {
      const sp = (x, e) => Math.sign(x) * Math.pow(Math.abs(x), e);
      return surface(
        (u, v) => {
          const w = u * TAU - Math.PI, h = v * Math.PI - Math.PI / 2;
          return xf([cx + rx * sp(Math.cos(h), 0.3) * sp(Math.cos(w), 0.3), cy + ry * sp(Math.sin(h), 0.3), cz + rz * sp(Math.cos(h), 0.3) * sp(Math.sin(w), 0.3)]);
        },
        20, 10, () => xf([cx, cy, cz]), matFn(mat)
      );
    };
    // Rotations about a pivot, and a way to chain them
    const rotZ = (a, px, py) => ([x, y, z]) => [px + (x - px) * Math.cos(a) - (y - py) * Math.sin(a), py + (x - px) * Math.sin(a) + (y - py) * Math.cos(a), z];
    const rotX = (a, py, pz) => ([x, y, z]) => [x, py + (y - py) * Math.cos(a) - (z - pz) * Math.sin(a), pz + (y - py) * Math.sin(a) + (z - pz) * Math.cos(a)];
    // About the vertical axis through the origin, turning +z towards +x
    const rotY = (a) => ([x, y, z]) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
    const chain = (...fs) => (p) => fs.reduce((q, f) => f(q), p);

    if (skin === "natal") {
      // The hat sits tilted back on his head, above the eyes; its cone flops over to one side
      const tilt = -0.3;
      const ct = Math.cos(tilt), st = Math.sin(tilt);
      const frame = ([x, y, z]) => [x, 1.06 + y * ct - z * st, -0.02 + y * st + z * ct];
      const axis = (t) => [0.6 * t * t, 1.15 * t - 0.3 * t * t * t, -0.12 * t * t];
      const radius = (t) => 0.45 * Math.pow(1 - t, 0.8);
      surface(
        (u, t) => {
          const a = u * TAU, c = axis(t), r = radius(t);
          return frame([c[0] + r * Math.cos(a), c[1], c[2] + r * Math.sin(a)]);
        },
        16, 10, (u, t) => frame(axis(t)), () => 3
      );
      // White fur band around the brim
      surface(
        (u, v) => {
          const a = u * TAU, b = v * TAU, R = 0.45, r = 0.1;
          return frame([(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a)]);
        },
        20, 6, (u) => frame([0.45 * Math.cos(u * TAU), 0, 0.45 * Math.sin(u * TAU)]), () => 1
      );
      const tip = frame(axis(1));
      sphere(tip[0], tip[1], tip[2], 0.13, 0.13, 0.13, 1);
    } else if (skin === "halloween") {
      // A witch hat: a wide flat brim and a tall cone whose tip bends back
      const tilt = -0.22;
      const ct = Math.cos(tilt), st = Math.sin(tilt);
      const frame = ([x, y, z]) => [x, 1.1 + y * ct - z * st, -0.02 + y * st + z * ct];
      const axis = (t) => [0.08 * t * t, 1.2 * t - 0.25 * t * t * t, -0.45 * t * t * t];
      const radius = (t) => 0.4 * (1 - t);
      surface(
        (u, v) => {
          const a = u * TAU, b = v * Math.PI;
          return frame([0.8 * Math.sin(b) * Math.cos(a), 0.05 * Math.cos(b), 0.8 * Math.sin(b) * Math.sin(a)]);
        },
        24, 6, () => frame([0, 0, 0]), () => 0
      );
      surface(
        (u, t) => {
          const a = u * TAU, c = axis(t), r = radius(t);
          return frame([c[0] + r * Math.cos(a), c[1], c[2] + r * Math.sin(a)]);
        },
        16, 10, (u, t) => frame(axis(t)), () => 0
      );
    } else if (skin === "pascoa") {
      // Bunny ears: two long white ears with an accent lining, leaning out and a little back
      for (const side of [-1, 1]) {
        const xf = chain(rotZ(-side * 0.22, side * 0.2, 1.25), rotX(-0.12, 1.25, 0));
        sphere(side * 0.2, 1.68, 0, 0.11, 0.4, 0.06, 1, xf);
        sphere(side * 0.2, 1.66, 0.04, 0.06, 0.3, 0.03, 2, xf);
      }
    } else if (skin === "junina") {
      // Festa junina: a straw hat with a red band
      const xf = rotX(-0.14, 1.05, 0);
      sphere(0, 1.08, 0, 0.78, 0.05, 0.78, 2, xf);
      sphere(0, 1.1, 0, 0.42, 0.34, 0.42, 2, xf);
      ring(0, 1.16, 0, 0.42, 0.055, 3, xf);
    } else if (skin === "formatura") {
      // A graduation cap: a flat square board, turned a little, with a button and a tassel hanging on one side
      const xf = chain(rotX(-0.1, 1.3, 0), ((a) => ([x, y, z]) => [x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a)])(0.5));
      slab(0, 1.36, 0, 0.62, 0.035, 0.62, 0, xf);
      sphere(0, 1.41, 0, 0.06, 0.04, 0.06, 2);
      const cord = [[0, 1.4, 0], [0.3, 1.39, 0.12], [0.55, 1.34, 0.22], [0.6, 1.12, 0.24]];
      surface(
        (u, v) => {
          const f = u * 3, i = Math.min(2, Math.floor(f)), k = f - i;
          const A = cord[i], B = cord[i + 1];
          const c = [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k];
          const b = v * TAU;
          return [c[0] + 0.03 * Math.cos(b), c[1] + 0.03 * Math.sin(b), c[2]];
        },
        12, 6, (u) => {
          const f = u * 3, i = Math.min(2, Math.floor(f)), k = f - i;
          const A = cord[i], B = cord[i + 1];
          return [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2])  * k];
        }, () => 2
      );
      sphere(0.6, 1.02, 0.24, 0.07, 0.14, 0.07, 2);
    } else if (skin === "fone") {
      // Headphones: a band over his head and a cup over each ear
      surface(
        (u, v) => {
          const A = Math.PI * u, b = v * TAU;
          const c = [0.47 * Math.cos(A), 0.72 + 0.66 * Math.sin(A)];
          let nx = Math.cos(A) / 0.47, ny = Math.sin(A) / 0.66;
          const n = Math.hypot(nx, ny);
          nx /= n;
          ny /= n;
          return [c[0] + 0.055 * (Math.cos(b) * nx), c[1] + 0.055 * (Math.cos(b) * ny), -0.02 + 0.055 * Math.sin(b)];
        },
        24, 6, (u) => [0.47 * Math.cos(Math.PI * u), 0.72 + 0.66 * Math.sin(Math.PI * u), -0.02], () => 1
      );
      for (const side of [-1, 1]) sphere(side * 0.46, 0.72, -0.02, 0.11, 0.2, 0.2, 1);
    } else if (skin === "coroa") {
      // A crown: a gold band with five points, each ending in a white bead
      const xf = rotX(-0.1, 1.02, 0);
      wall(0, 1.02, 1.16, 0, 0.43, 2, xf);
      ring(0, 1.02, 0, 0.43, 0.025, 2, xf);
      ring(0, 1.16, 0, 0.43, 0.025, 2, xf);
      for (let k = 0; k < 5; k++) {
        const a = 0.5 + (k * TAU) / 5;
        const x = 0.43 * Math.cos(a), z = 0.43 * Math.sin(a);
        cone(x, 1.16, z, 0.12, 0.34, 2, xf);
        sphere(x, 1.54, z, 0.065, 0.065, 0.065, 1, xf);
      }
    } else if (skin === "sono") {
      // A nightcap: a long striped cone that rises a little and then flops down beside his head, with a pompom
      const frame = ([x, y, z]) => [x, 1.04 + y * Math.cos(-0.25) - z * Math.sin(-0.25), -0.02 + y * Math.sin(-0.25) + z * Math.cos(-0.25)];
      const axis = (t) => [0.8 * t * t, 1.35 * t - 0.95 * t * t * t, -0.12 * t * t];
      const radius = (t) => 0.44 * Math.pow(1 - t, 0.9) + 0.02;
      surface(
        (u, t) => {
          const a = u * TAU, c = axis(t), r = radius(t);
          return frame([c[0] + r * Math.cos(a), c[1], c[2] + r * Math.sin(a)]);
        },
        16, 14, (u, t) => frame(axis(t)), (p, u, t) => (Math.floor(t * 6) % 2 ? 2 : 1)
      );
      ring(0, 0, 0, 0.45, 0.07, 1, frame);
      const tip = frame(axis(1));
      sphere(tip[0], tip[1], tip[2], 0.12, 0.12, 0.12, 1);
    } else if (skin === "festa") {
      // A party hat: a striped cone leaning to one side, with a white pompom
      const frame = chain(rotZ(-0.28, 0, 1.06), rotX(-0.15, 1.06, 0));
      cone(0, 1.06, 0, 0.36, 0.95, (p, u, t) => (Math.floor(t * 7) % 2 ? 1 : 3), frame);
      const tip = frame([0, 2.01, 0]);
      sphere(tip[0], tip[1], tip[2], 0.1, 0.1, 0.1, 1);
    } else if (skin === "balao") {
      // Not a skin: the balloon. His raised right flipper (see HOLD), a flat oval along the line from the shoulder to the
      // hand, and a red balloon beside his head (no higher, so the big party Tux keeps it on screen and under the
      // title), tied to a white string that rises from the hand in a slight curve
      const { shoulder, hand } = HOLD;
      const d = hand.map((h, k) => h - shoulder[k]);
      const len = Math.hypot(d[0], d[1], d[2]);
      const turn = Math.atan2(-d[0], d[1]);
      const flipper = ([x, y, z]) => [
        (shoulder[0] + hand[0]) / 2 + x * Math.cos(turn) - y * Math.sin(turn),
        (shoulder[1] + hand[1]) / 2 + x * Math.sin(turn) + y * Math.cos(turn),
        (shoulder[2] + hand[2]) / 2 + z + (y / len) * d[2],
      ];
      // Broad at the shoulder and narrowing to a rounded tip, like his own flippers
      const taper = ([x, y, z]) => {
        const k = 1 - 0.5 * clamp((y + len / 2) / len, 0, 1);
        return flipper([x * k, y, z * k]);
      };
      sphere(0, 0, 0, 0.18, len / 2 + 0.06, 0.09, 0, taper);
      const knot = [1.38, 0.54, 0.2], bend = [1.3, 0.2, 0.3];
      const at = (u) => hand.map((h, k) => (1 - u) * (1 - u) * h + 2 * (1 - u) * u * bend[k] + u * u * knot[k]);
      const string0 = pos.length / 3;
      surface(
        (u, v) => {
          const c = at(u), b = v * TAU;
          return [c[0] + 0.03 * Math.cos(b), c[1], c[2] + 0.03 * Math.sin(b)];
        },
        12, 6, at, () => 1
      );
      const string1 = pos.length / 3;
      cone(knot[0], knot[1] - 0.02, knot[2], 0.06, 0.08, 3);
      // Narrower towards the knot, like a balloon, with a white glint on its upper left
      const drop = ([x, y, z]) => {
        const k = y < 0.9 ? 1 - 0.25 * ((0.9 - y) / 0.34) ** 2 : 1;
        return [1.42 + (x - 1.42) * k, y, 0.2 + (z - 0.2) * k];
      };
      sphere(1.42, 0.9, 0.2, 0.27, 0.34, 0.27, 3, drop);
      sphere(1.33, 1.03, 0.42, 0.05, 0.08, 0.03, 1);
      // The string sways more the further it is from his hand (rows of 13 vertices along it), the balloon all of it
      sway = new Float32Array(pos.length / 3);
      for (let k = string0; k < sway.length; k++) sway[k] = k < string1 ? ((k - string0) % 13) / 12 : 1;
    } else if (skin === "pc") {
      // Not a skin: his desk on /uses, laid out around him (see DESK). A board on four legs, an old CRT with its
      // screen turned to him (bezel, glass, the deep tube behind and a stand), and a keyboard with three rows of keys
      const top = DESK.top;
      const { x0, x1, z0, z1 } = DESK.board;
      slab((x0 + x1) / 2, top - 0.03, (z0 + z1) / 2, (x1 - x0) / 2, 0.03, (z1 - z0) / 2, 2);
      for (const [x, z] of [[x0 + 0.08, z0 + 0.08], [x1 - 0.08, z0 + 0.08], [x0 + 0.08, z1 - 0.08], [x1 - 0.08, z1 - 0.08]]) {
        slab(x, (DESK.floor + top - 0.06) / 2, z, 0.035, (top - 0.06 - DESK.floor) / 2, 0.035, 2);
      }
      const [mx, mz] = DESK.monitor;
      const k = DESK.monitorScale;
      const monitor = chain(([x, y, z]) => [x * k, y * k, z * k], rotY(Math.atan2(-mx, -mz)), ([x, y, z]) => [x + mx, y + top, z + mz]);
      slab(0, 0.6, 0, 0.62, 0.5, 0.14, 1, monitor);
      slab(0, 0.62, 0.12, 0.5, 0.4, 0.05, 4, monitor);
      slab(0, 0.6, -0.4, 0.46, 0.4, 0.3, 1, monitor);
      slab(0, 0.05, -0.12, 0.36, 0.05, 0.34, 1, monitor);
      const [kx, kz] = DESK.keyboard;
      const keyboard = ([x, y, z]) => [x + kx, y + top, z + kz];
      slab(0, 0.035, 0, 0.74, 0.035, 0.12, 0, keyboard);
      for (const z of [-0.06, 0, 0.06]) slab(0, 0.075, z, 0.68, 0.012, 0.022, 1, keyboard);
    }
    return { pos, nor, mats, idx, sway };
  }


export function loadModel(path) {
  const file = readFileSync(path);
  const buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x54555831) throw new Error("bad model file");
  const V = dv.getUint32(4, true);
  const T = dv.getUint32(8, true);
  const extent = dv.getFloat32(12, true);
  const even = (n) => n + (n % 2);
  const q = new Int16Array(buf, 16, V * 3);
  const pos = Float32Array.from(q, (v) => (v / 32767) * extent);
  const nStart = 16 + V * 6;
  const nor = Float32Array.from(new Int8Array(buf, nStart, V * 3), (v) => v / 127);
  const mats = new Uint8Array(buf, nStart + even(V * 3), V);
  const idx = new Uint16Array(buf, nStart + even(V * 3) + even(V), T * 3);
  return { V, T, pos, nor, mats, idx };
}

export function seasonSkin(now) {
  const m = now.getMonth();
  const d = now.getDate();
  if (birthday(now)) return "festa";
  if (m === 11 || (m === 0 && d <= 6)) return "natal";
  if ((m === 9 && d >= 20) || (m === 10 && d <= 2)) return "halloween";
  if (m === 5) return "junina";
  const today = new Date(now.getFullYear(), m, d);
  const sunday = easter(now.getFullYear());
  const day = (n) => new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + n);
  return today >= day(-7) && today <= day(1) ? "pascoa" : "";
}

export function dress(base, skin) {
  if (!skin) return base;
  const parts = [base, buildSkin(skin)];
  if (skin === "festa") parts.push(buildSkin("balao"));
  const V = parts.reduce((n, p) => n + p.pos.length / 3, 0);
  const T = parts.reduce((n, p) => n + p.idx.length / 3, 0);
  const pos = new Float32Array(V * 3);
  const nor = new Float32Array(V * 3);
  const mats = new Uint8Array(V);
  const idx = new Uint16Array(T * 3);
  let v0 = 0, t0 = 0;
  for (const p of parts) {
    pos.set(p.pos, v0 * 3);
    nor.set(p.nor, v0 * 3);
    mats.set(p.mats, v0);
    idx.set(Array.from(p.idx, (i) => i + v0), t0 * 3);
    v0 += p.pos.length / 3;
    t0 += p.idx.length / 3;
  }
  // The raised flipper is in the balloon, so the one on his side folds in
  if (skin === "festa") {
    for (let i = 0; i < base.V; i++) {
      const k = i * 3;
      const x = pos[k];
      const w = mats[i] === 0 && x > 0 ? flipperWeight(x, pos[k + 1], pos[k + 2]) : 0;
      if (w) pos[k] = x - (x - flipperInner(pos[k + 1])) * w;
    }
  }
  return { V, T, pos, nor, mats, idx };
}

// One frame as a grid of [char, material, tone from 0 to 1] (null for an empty cell)
export function raster(model, yaw, isDark, cols, rows, aspect) {
  const SW = cols * SS, SH = rows * SS;
  const { V, T, pos: P, nor, mats, idx } = model;
  const sx = new Float32Array(V), sy_ = new Float32Array(V), sz = new Float32Array(V), lum = new Float32Array(V);
  const zbuf = new Float32Array(SW * SH).fill(Infinity);
  const lbuf = new Float32Array(SW * SH);
  const mbuf = new Uint8Array(SW * SH);
  const hbuf = new Uint8Array(SW * SH);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const half = HALF * PAD;

  for (let i = 0; i < V; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const x1 = x * cy + z * sy;
    const z2 = -x * sy + z * cy;
    const depth = CAM_Z - z2;
    const k = CAM_Z / depth;
    sx[i] = ((x1 * k) / (half * aspect) * 0.5 + 0.5) * SW;
    sy_[i] = (0.5 - ((y * k) / half) * 0.5) * SH;
    sz[i] = depth;

    const nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2];
    const nx1 = nx * cy + nz * sy;
    const nz2 = -nx * sy + nz * cy;
    const diff = Math.max(0, nx1 * LIGHT[0] + ny * LIGHT[1] + nz2 * LIGHT[2]);
    const r = 1 - Math.max(0, nz2);
    const m = mats[i];
    // The rim keeps his outline: lit on a dark page, in shadow on a light one
    const rim = r * r * r * (isDark ? (m === 0 ? 0.5 : 0.12) : -0.35);
    lum[i] = (isDark ? 0.22 : 0.16) + diff * 0.72 + rim;
  }

  for (let t = 0; t < T; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    const x0 = sx[a], y0 = sy_[a], x1 = sx[b], y1 = sy_[b], x2 = sx[c], y2 = sy_[c];
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (area >= 0) continue;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(SW - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(SH - 1, Math.ceil(Math.max(y0, y1, y2)));
    const inv = 1 / area;
    for (let py = minY; py <= maxY; py++) {
      const pyc = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const pxc = px + 0.5;
        const w0 = ((x2 - x1) * (pyc - y1) - (y2 - y1) * (pxc - x1)) * inv;
        const w1 = ((x0 - x2) * (pyc - y2) - (y0 - y2) * (pxc - x2)) * inv;
        const w2 = ((x1 - x0) * (pyc - y0) - (y1 - y0) * (pxc - x0)) * inv;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * sz[a] + w1 * sz[b] + w2 * sz[c];
        const p = py * SW + px;
        if (z < zbuf[p]) {
          zbuf[p] = z;
          lbuf[p] = w0 * lum[a] + w1 * lum[b] + w2 * lum[c];
          mbuf[p] = mats[a];
          hbuf[p] = 1;
        }
      }
    }
  }

  return Array.from({ length: rows }, (_, j) =>
    Array.from({ length: cols }, (_, i) => {
      let count = 0, sum = 0;
      const n = [0, 0, 0, 0, 0];
      for (let v = 0; v < SS; v++) {
        for (let u = 0; u < SS; u++) {
          const p = (j * SS + v) * SW + i * SS + u;
          if (!hbuf[p]) continue;
          count++;
          sum += lbuf[p];
          n[mbuf[p]]++;
        }
      }
      if (count < 2) return null;
      const [m0, m1, m2, m3] = n;
      let material = m1 >= m0 && m1 >= m2 ? 1 : m2 > m0 ? 2 : 0;
      if (m3 > m0 && m3 > m1 && m3 > m2) material = 3;
      const tone = clamp(sum / count, 0, 1);
      // Dense characters all over, thinner only where he ends, so the silhouette stays clean
      const ink = clamp(0.66 + tone * 0.3 + (hash(i, j) - 0.5) * 0.1, 0, 1) * (0.6 + 0.4 * (count / (SS * SS)));
      const ch = RAMP[Math.min(RAMP.length - 1, Math.floor(ink * RAMP.length))];
      return ch === " " ? null : [ch, material, tone];
    }),
  );
}
