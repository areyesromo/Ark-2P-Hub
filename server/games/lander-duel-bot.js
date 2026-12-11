/**
 * The computer pilot for Lander Duel (see `bot` in index.js). It knows the speeds it wants at each
 * spot: across towards the pad at a safe height over the hills, then down over the pad, slower as
 * it nears it, and upright at the end. Each look, it tries the six things it can do (turn left,
 * not at all or right, engine on or off) a moment ahead on a copy of its lander, and does the one
 * that gets nearest those speeds. It sees the game a reaction late (the room's Sight), so it first
 * runs what it last did on through that moment.
 *   easy:   wants to go slowly and comes down a bit fast; looks only a little ahead;
 *   normal: steadier;
 *   hard:   quick across, saves fuel, and touches down soft.
 * The room steers it (see `steers` in index.js): each update it acts on what it saw a reaction ago.
 */
import { FIELD, LANDER, SAFE, groundAt } from './lander-duel.js';

export const LEVELS = {
  easy: { cross: 1.0, clear: 2.0, sink: 1.0, near: 0.9, lead: 0.3, ahead: 0.4, fuelCost: 0, upright: 0.6 },
  normal: { cross: 1.5, clear: 1.4, sink: 1.0, near: 0.7, lead: 0.27, ahead: 0.3, fuelCost: 0.01, upright: 0.6 },
  hard: { cross: 2.0, clear: 1.1, sink: 1.4, near: 0.6, lead: 0.22, ahead: 0.25, fuelCost: 0.02, upright: 0.6 },
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const STEP = 1 / 60;

/** Run a lander state on for `secs` holding turn and thrust. */
function run(s, turn, thrust, secs, wind, g) {
  let { x, y, vx, vy, angle, fuel } = s;
  for (let t = 0; t < secs; t += STEP) {
    angle = clamp(angle + turn * LANDER.turnRate * STEP, -LANDER.maxTilt, LANDER.maxTilt);
    const push = thrust && fuel > 0 ? LANDER.thrust : 0;
    if (push) fuel -= LANDER.burn * STEP;
    vx += (wind + Math.sin(angle) * push) * STEP;
    vy += (g - Math.cos(angle) * push) * STEP;
    x += vx * STEP;
    y += vy * STEP;
  }
  return { x, y, vx, vy, angle, fuel };
}

export function landerDuelBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const L = LEVELS[level];
  if (!L || !view || !view.landers) return null;
  const idle = { type: 'controls', turn: 0, thrust: false };
  if (view.phase !== 'play') return view.phase === 'countdown' ? idle : null;
  const me = view.landers[view.you];
  if (me.state !== 'flying') return idle;
  const pad = view.pad;
  const r = view.landerR;
  // Where it is by now: what it saw, run on with what it last did.
  const now = run(me, memory.turn || 0, Boolean(memory.thrust), L.lead, view.wind, view.gravity);
  // The highest ground between here and the pad.
  let top = Infinity;
  for (let gx = Math.max(0, Math.min(now.x, pad.x) - 0.8); gx <= Math.min(FIELD.w, Math.max(now.x, pad.x) + 0.8); gx += 0.2) top = Math.min(top, groundAt(view.ground, gx));
  /** How far a state is from what it wants (lower is better). */
  const cost = (s) => {
    const dx = pad.x - s.x;
    const over = Math.abs(dx) < pad.half * 0.7;
    const h = pad.y - (s.y + r);
    const below = groundAt(view.ground, s.x) - (s.y + r);
    if (below < 0) return 1e6 - (over && s.vy < SAFE.vy && Math.abs(s.angle) < SAFE.tilt && Math.abs(s.vx) < SAFE.vx ? 5e5 : 0);
    const vxT = Math.sign(dx) * Math.min(L.cross, Math.sqrt(1.4 * Math.abs(dx)), Math.abs(dx) * 0.8);
    let vyT;
    if (!over) vyT = clamp((top - L.clear - (s.y + r)) * 0.8, -1, 0.4);
    else vyT = h < 1.2 ? L.near : clamp(L.sink * 0.5 + (h - 1.2) * 0.5, 0.5, L.sink);
    if (over && h < 1 && Math.abs(s.vx) > 0.45) vyT = Math.min(vyT, 0); // (stop drifting first)
    // Leaning into the wind holds it still; upright for the last bit down.
    const lim = over && h < L.upright ? 0.12 : 0.6;
    const tiltT = clamp((vxT - s.vx) * 0.5 - Math.asin(clamp(view.wind / view.gravity, -0.6, 0.6)), -lim, lim);
    return (s.vx - vxT) ** 2 + 2 * (s.vy - vyT) ** 2 + (over ? 2 : 0.5) * (s.angle - tiltT) ** 2 + (below < 0.6 && !over ? 4 * (0.6 - below) : 0);
  };
  let best = idle;
  let bestCost = Infinity;
  for (const turn of [-1, 0, 1]) {
    for (const thrust of [false, true]) {
      const s = run(now, turn, thrust, L.ahead, view.wind, view.gravity);
      const c = cost(s) + (thrust ? L.fuelCost : 0) + rng() * 0.002;
      if (c < bestCost) { bestCost = c; best = { type: 'controls', turn, thrust }; }
    }
  }
  memory.turn = best.turn;
  memory.thrust = best.thrust;
  return best;
}
