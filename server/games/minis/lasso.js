// Lasso: a calf runs laps round your pen, now quick, now slowing almost to a stop. You stand at the
// rail; THROW and the loop lands on the X a moment later: if the calf's on it then, caught. A miss
// costs you a moment to coil the rope again. Both of you get the same calves (each a little quicker
// than the last), in your own pens. First to three catches wins (at time up, the most; even is a
// draw).
//
// The calf's lap is worked out from the time (calfAt), so the screens draw it where the server
// judges it.
import { plausibleT } from './runner.js';

export const CATCHES = 3;
export const FLIGHT_MS = 600; // the loop's flight to the X
export const RECOIL_MS = 1200; // coiling the rope again after a miss
export const NEXT_MS = 1000; // after a catch, till the next calf's let out
export const REACH = 0.3; // how far round the lap from the X (radians) still catches
export const X_AT = Math.PI / 2; // the X: the bottom of the lap, by your rail
const CALVES = CATCHES + 1;

const num = (v) => typeof v === 'number' && Number.isFinite(v);

/** Where calf `c` is round its lap (radians) `ms` after it was let out. */
export function calfAt(c, ms) {
  const w = (2 * Math.PI) / c.lapMs;
  const t = Math.max(0, ms);
  // (the surge: its speed swings by `surge` of the average, so near 1 it almost stops)
  return c.phase + w * t + ((c.surge * w) / c.w2) * Math.sin(c.w2 * t + c.phase2);
}

/** How far calf angle `a` is from the X (radians, 0..π). */
export function offX(a) {
  const d = (((a - X_AT) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  return Math.abs(d);
}

export default {
  id: 'lasso', kind: 'party', look: '2d', name: 'Lasso', order: 'ROPE THE CALF!', howTo: 'THROW so the loop lands on the X just as the calf gets there. A miss costs you a moment. First to 3 catches', durationMs: 50000,
  create(api) {
    // The calves, the same for you both: each quicker round the lap than the last.
    const calves = [];
    for (let n = 0; n < CALVES; n++) {
      calves.push({
        lapMs: 2600 - n * 280,
        phase: api.rng() * 2 * Math.PI,
        w2: (2 * Math.PI) / (1500 + api.rng() * 1200),
        phase2: api.rng() * 2 * Math.PI,
        surge: 0.55 + api.rng() * 0.35,
      });
    }
    const players = [0, 1].map(() => ({ catches: 0, since: 0, rope: null, readyAt: 0, last: null, throws: 0 }));
    let done = false;

    function over(winner) {
      if (done) return;
      done = true;
      api.setTimeout(() => api.end({ winner }), 1500);
    }

    function land(slot) {
      const p = players[slot];
      const r = p.rope;
      if (!r || done) return;
      p.rope = null;
      p.last = { caught: r.caught, at: r.lands, off: r.off };
      if (r.caught) {
        p.catches++;
        p.since = r.lands + NEXT_MS;
        p.readyAt = p.since;
        if (p.catches >= CATCHES) over(slot);
      } else p.readyAt = r.lands + RECOIL_MS;
      api.update();
    }

    return {
      start() {},
      onInput(slot, input) {
        if (done || (slot !== 0 && slot !== 1) || input.type !== 'throw') return;
        const p = players[slot];
        const now = api.elapsed();
        if (p.rope || now < p.readyAt || (input.t !== undefined && !num(input.t))) return;
        const t = Math.max(p.readyAt, plausibleT(input.t, now));
        const lands = t + FLIGHT_MS;
        const off = offX(calfAt(calves[p.catches], lands - p.since));
        p.throws++;
        p.rope = { at: t, lands, caught: off <= REACH, off: Math.round(off * 100) / 100 };
        api.setTimeout(() => land(slot), lands - now);
        api.update();
      },
      onTimeUp() {
        const [a, b] = players.map((p) => p.catches);
        over(a === b ? null : a > b ? 0 : 1);
      },
      view: () => ({
        calves, catches: CATCHES, reach: REACH, xAt: X_AT, flightMs: FLIGHT_MS, done,
        players: players.map((p) => ({
          catches: p.catches, since: p.since, readyAt: p.readyAt, throws: p.throws, last: p.last,
          // (whether the loop in the air will catch is only known when it lands)
          rope: p.rope && { at: p.rope.at, lands: p.rope.lands },
        })),
      }),
    };
  },
};
