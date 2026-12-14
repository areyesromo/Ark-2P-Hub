// Shuffleboard: a short table, three pucks each, taken in turn. Swipe to slide one (the angle aims,
// the speed is the power). Near the far end are the scoring zones, 7, 8 and 10 (the far one); past
// the end, or off the sides, a puck drops off and counts nothing. Pucks knock each other about, so
// a good slide can bump the other's puck out of the 10 (or off the table). Once all six are down,
// each puck scores its zone; the higher total wins.
//
// Seen from above, in table lengths: x across (0 in the middle), z down it from where you slide.
export const TABLE = { half: 0.5, length: 10 };
export const ZONES = [{ from: 7.9, to: 8.6, points: 7 }, { from: 8.6, to: 9.25, points: 8 }, { from: 9.25, to: 10, points: 10 }];
export const PUCK_R = 0.12;
export const PUCKS = 3; // each
export const SLIDE = { minSpeed: 3.6, maxSpeed: 5.2, maxAngle: 0.05, decel: 1.25 };
export const TICK_MS = 50;
export const THROW_MS = 9000; // to slide, or that puck is lost
const SUB = 5;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const r3 = (n) => Math.round(n * 1000) / 1000;

/** What a puck at z scores (by its middle). */
export function pointsAt(z) {
  const zone = ZONES.find((zn) => z >= zn.from && z < zn.to);
  return zone ? zone.points : 0;
}

/** The power that slides a puck (straight, nothing in the way) to stop at z. */
export function powerFor(z) {
  const v = Math.sqrt(2 * SLIDE.decel * z);
  return (v - SLIDE.minSpeed) / (SLIDE.maxSpeed - SLIDE.minSpeed);
}

/** One small step of the physics: pucks slide and slow, knock each other, drop off. Returns the pucks left. */
export function step(pucks, dt) {
  for (const p of pucks) {
    if (!p.moving) continue;
    const v = Math.hypot(p.vx, p.vz);
    const slow = SLIDE.decel * dt;
    if (v <= slow) {
      p.vx = p.vz = 0;
      p.moving = false;
      continue;
    }
    p.vx *= (v - slow) / v;
    p.vz *= (v - slow) / v;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
  }
  // Puck on puck: equal weights, a little bounce lost.
  for (let i = 0; i < pucks.length; i++) {
    for (let j = i + 1; j < pucks.length; j++) {
      const a = pucks[i];
      const b = pucks[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d >= 2 * PUCK_R || d === 0) continue;
      const nx = dx / d;
      const nz = dz / d;
      const push = (2 * PUCK_R - d) / 2;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
      const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (rel <= 0) continue;
      const j2 = rel * 0.92;
      a.vx -= j2 * nx;
      a.vz -= j2 * nz;
      b.vx += j2 * nx;
      b.vz += j2 * nz;
      a.moving = b.moving = true;
    }
  }
  // Off the sides or the end: gone.
  return pucks.filter((p) => Math.abs(p.x) <= TABLE.half && p.z <= TABLE.length);
}

/** A new puck slid with this aim and power (as the game does). */
export function launch(slot, aim, power) {
  const speed = SLIDE.minSpeed + (SLIDE.maxSpeed - SLIDE.minSpeed) * clamp(power, 0, 1);
  const a = clamp(aim, -1, 1) * SLIDE.maxAngle;
  return { slot, x: 0, z: 0, vx: Math.sin(a) * speed, vz: Math.cos(a) * speed, moving: true };
}

/** Where everything ends up after a slide (for the computer player, which reads the table). */
export function slideOut(still, slot, aim, power) {
  let pucks = still.map((p) => ({ slot: p.slot, x: p.x, z: p.z, vx: 0, vz: 0, moving: false }));
  pucks.push(launch(slot, aim, power));
  for (let i = 0; i < 2000 && pucks.some((p) => p.moving); i++) pucks = step(pucks, TICK_MS / 1000 / SUB);
  return pucks;
}

export default {
  id: 'shuffleboard', kind: 'party', look: '2d', name: 'Shuffleboard', order: 'SLIDE IT!', howTo: 'Swipe up to slide your puck into the 10 (controller: stick aims, hold A). Knock theirs off!', durationMs: 75000,
  create(api) {
    let pucks = []; // { id, slot, x, z, vx, vz, moving }
    const slid = [0, 0];
    let turn = api.rng() < 0.5 ? 0 : 1; // (going last is an edge: drawn)
    let phase = 'aim'; // 'aim' | 'sliding' | 'done'
    let ids = 0;
    let timer = null;
    let clock = null;
    let throwBy = 0;
    let done = false;

    const score = (slot) => pucks.filter((p) => p.slot === slot).reduce((a, p) => a + pointsAt(p.z), 0);
    const nextTurn = () => {
      if (slid[0] + slid[1] >= 2 * PUCKS) return finish();
      turn = slid[1 - turn] < PUCKS ? 1 - turn : turn;
      yourTurn();
      api.update();
    };

    function yourTurn() {
      phase = 'aim';
      if (clock) api.clearTimeout(clock);
      throwBy = api.elapsed() + THROW_MS;
      clock = api.setTimeout(() => {
        clock = null;
        slid[turn]++; // (too slow: that puck's lost)
        nextTurn();
      }, THROW_MS);
    }

    function finish() {
      if (done) return;
      done = true;
      if (timer) api.clearTimeout(timer);
      if (clock) api.clearTimeout(clock);
      phase = 'done';
      const [a, b] = [score(0), score(1)];
      api.update();
      api.end({ winner: a === b ? null : a > b ? 0 : 1 });
    }

    function tick() {
      timer = null;
      for (let k = 0; k < SUB; k++) pucks = step(pucks, TICK_MS / 1000 / SUB);
      if (pucks.some((p) => p.moving)) {
        timer = api.setTimeout(tick, TICK_MS);
        return api.update();
      }
      nextTurn();
    }

    return {
      start() { yourTurn(); },
      onInput(slot, input) {
        if (done || slot !== turn || phase !== 'aim' || input.type !== 'slide' || slid[slot] >= PUCKS) return;
        if (!num(input.aim) || !num(input.power)) return;
        pucks.push({ id: ++ids, ...launch(slot, input.aim, input.power) });
        slid[slot]++;
        phase = 'sliding';
        if (clock) api.clearTimeout(clock);
        clock = null;
        if (!timer) timer = api.setTimeout(tick, TICK_MS);
        api.update();
      },
      onTimeUp: finish,
      view: () => ({
        phase, turn, slid, pucksEach: PUCKS, table: TABLE, zones: ZONES, puckR: PUCK_R, throwBy,
        pucks: pucks.map((p) => ({ id: p.id, slot: p.slot, x: r3(p.x), z: r3(p.z), moving: p.moving })),
        scores: [score(0), score(1)],
      }),
      /** Tests only: pucks already down, still. */
      debugPucks(list) {
        pucks = list.map((p) => ({ id: ++ids, vx: 0, vz: 0, moving: false, ...p }));
      },
    };
  },
};
