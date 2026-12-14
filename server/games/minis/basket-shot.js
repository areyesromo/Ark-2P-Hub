// Basket Shot: shooting round the arc, both at once, each at your own hoop. Five spots (corner, wing,
// top, wing, corner), then the money ball from the top while the hoop slides side to side. Swipe up
// to shoot: the angle aims, the speed is the power (the deeper spots need more). In by a whisker or a
// swish, it's a point; the money ball is worth 2. The ball takes a moment to get there, so on the
// moving hoop, shoot where it will be. Most points wins.
//
// The moving hoop is worked out from the time (hoopAt), so the screens draw it where the server
// judges it.
import { plausibleT } from './runner.js';

export const SPOTS = [
  { name: 'Left corner', need: 0.6 },
  { name: 'Left wing', need: 0.68 },
  { name: 'Top of the key', need: 0.76 },
  { name: 'Right wing', need: 0.68 },
  { name: 'Right corner', need: 0.6 },
  { name: 'Money ball', need: 0.76, moving: true, points: 2 },
];
export const TOL = { power: 0.06, aim: 0.13 }; // off by more than this: a miss
export const FLIGHT_MS = 700; // the ball's flight
export const NEXT_MS = 1000; // after it lands, to the next spot
export const HOOP = { amp: 0.55, period: 2400 }; // the money-ball hoop's slide (aim units)

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (n) => Math.round(n * 100) / 100;

/** Where the money-ball hoop is `ms` into its slide (aim units, 0 straight ahead). */
export function hoopAt(ms) {
  return HOOP.amp * Math.sin((2 * Math.PI * Math.max(0, ms)) / HOOP.period);
}

/** How a shot goes: in or not, and why not. `target` is where the hoop is when the ball arrives. */
export function judge(power, aim, need, target) {
  const dp = power - need;
  const da = aim - target;
  if (Math.abs(dp) <= TOL.power && Math.abs(da) <= TOL.aim) {
    return { made: true, how: Math.abs(dp) <= TOL.power / 2 && Math.abs(da) <= TOL.aim / 2 ? 'swish' : 'in' };
  }
  // (the bigger miss, as a share of what it was allowed, is what it says)
  return { made: false, how: Math.abs(dp) / TOL.power > Math.abs(da) / TOL.aim ? (dp < 0 ? 'short' : 'long') : da < 0 ? 'left' : 'right' };
}

export default {
  id: 'basket-shot', kind: 'party', look: '2d', name: 'Basket Shot', order: 'SHOOT HOOPS!', howTo: 'Swipe up to shoot (deeper spots need more power). Last shot: the hoop moves! (controller: stick aims, hold A)', durationMs: 45000,
  create(api) {
    const players = [0, 1].map(() => ({ spot: 0, points: 0, shots: [], readyAt: 0, flying: null }));
    let moveAt = null; // when the money-ball hoop started sliding (the first to reach it starts it)
    let done = false;

    function maybeEnd() {
      if (done || players.some((p) => p.spot < SPOTS.length || p.flying)) return;
      done = true;
      api.setTimeout(() => {
        const [a, b] = players.map((p) => p.points);
        api.end({ winner: a === b ? null : a > b ? 0 : 1 });
      }, NEXT_MS);
    }

    /** A ball lands: count it, and on to the next spot. */
    function land(slot) {
      const p = players[slot];
      const f = p.flying;
      if (!f) return;
      p.flying = null;
      p.shots.push({ spot: f.spot, made: f.made, how: f.how });
      if (f.made) p.points += SPOTS[f.spot].points || 1;
      p.spot++;
      p.readyAt = api.elapsed() + NEXT_MS;
      if (p.spot === SPOTS.length - 1 && moveAt === null) moveAt = p.readyAt;
      api.update();
      maybeEnd();
    }

    return {
      start() {},
      onInput(slot, input) {
        if (done || (slot !== 0 && slot !== 1) || input.type !== 'shoot') return;
        const p = players[slot];
        const now = api.elapsed();
        if (p.spot >= SPOTS.length || p.flying || now < p.readyAt || !num(input.power) || !num(input.aim)) return;
        const spot = SPOTS[p.spot];
        const t = Math.max(p.readyAt, plausibleT(input.t, now));
        const target = spot.moving ? hoopAt(t + FLIGHT_MS - (moveAt ?? t)) : 0;
        const power = clamp(input.power, 0, 1);
        const aim = clamp(input.aim, -1, 1);
        p.flying = { spot: p.spot, power: r2(power), aim: r2(aim), ...judge(power, aim, spot.need, target) };
        api.setTimeout(() => land(slot), FLIGHT_MS);
        api.update();
      },
      onTimeUp() {
        if (done) return;
        done = true;
        const [a, b] = players.map((p) => p.points);
        api.end({ winner: a === b ? null : a > b ? 0 : 1 });
      },
      view: () => ({
        spots: SPOTS.map((s) => ({ name: s.name, need: s.need, moving: !!s.moving, points: s.points || 1 })),
        moveAt, hoop: HOOP, flightMs: FLIGHT_MS,
        players: players.map((p) => ({
          spot: p.spot, points: p.points, readyAt: p.readyAt,
          // (the ball in the air: where it was aimed, and how it goes, which the screens show as it lands)
          flying: p.flying && { spot: p.flying.spot, aim: p.flying.aim, made: p.flying.made, how: p.flying.how },
          last: p.shots.length ? p.shots[p.shots.length - 1] : null,
          made: p.shots.map((x) => x.made),
        })),
      }),
    };
  },
};
