/**
 * The computer player for Darts (see `bot` in index.js). It picks a bed like a player would (the
 * treble 20 to score, a double to finish, a single to leave a double, the next number round the
 * clock), aims at it (not quite on it) and throws as the sway swings back through the middle,
 * give or take its timing.
 *   easy:   aims loosely and times its throw roughly;
 *   normal: closer, and better timed;
 *   hard:   close, well timed, and knows its finishes.
 */
import { TIMING, bedAt, swayAt } from './darts.js';

const LEVELS = {
  easy: { aim: 0.07, timing: 110, think: [900, 1800] },
  normal: { aim: 0.04, timing: 60, think: [700, 1400] },
  hard: { aim: 0.022, timing: 30, think: [600, 1100] },
};

const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

/** Where to aim, as a bed: [number, multiple]. */
export function targetFor(view, level) {
  const me = view.you;
  if (view.mode === 'clock') return view.left[me] >= 21 ? [25, 1] : [view.left[me], 1];
  const left = view.left[me];
  if (left === 50) return [25, 2];
  if (left <= 40 && left % 2 === 0) return [left / 2, 2];
  if (level === 'easy') return left > 60 ? [20, 3] : [Math.min(20, left - 2 > 0 ? Math.floor((left - 2) / 2) : 1), 1];
  // Odd or too big for a double: a single to leave a good double (32, 16, 40…), else the treble 20.
  if (left <= 60) {
    for (const leave of [32, 40, 16, 24, 36, 20, 8, 12, 4, 2]) {
      const n = left - leave;
      if (n >= 1 && n <= 20) return [n, 1];
    }
    return [left % 2 ? 1 : 2, 1];
  }
  if (left <= 100 && left > 60 && level === 'hard') {
    // A treble to leave a double: 61-100 → T(n) leaving 32 or 40 when it can.
    for (const leave of [32, 40, 36, 24, 16]) {
      const r = left - leave;
      if (r % 3 === 0 && r / 3 >= 1 && r / 3 <= 20) return [r / 3, 3];
    }
  }
  return [20, 3];
}

export function dartsBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const cfg = LEVELS[level];
  if (!cfg || !view || view.phase !== 'aim' || view.turn !== view.you) return null;
  const key = view.leg + ':' + view.t0;
  if (!memory.dart || memory.dart.key !== key) {
    const [n, mult] = targetFor(view, level);
    const bed = bedAt(n, mult);
    memory.dart = { key, x: Math.round((bed.x + gauss(rng) * cfg.aim) * 1000) / 1000, y: Math.round((bed.y + gauss(rng) * cfg.aim) * 1000) / 1000 };
  }
  const plan = memory.dart;
  if (Math.abs(view.aim.x - plan.x) > 0.002 || Math.abs(view.aim.y - plan.y) > 0.002) {
    return { type: 'aim', x: plan.x, y: plan.y, botDelayMs: 300 + rng() * 400, botFor: 'a' + key };
  }
  // The steadiest moment in the next couple of seconds (before the sway starts growing), then its timing error.
  const seed = view.seeds[view.you];
  const from = view.now + cfg.think[0] + rng() * (cfg.think[1] - cfg.think[0]);
  let best = from;
  let bestD = Infinity;
  for (let t = from; t < from + 1600 && t < view.t0 + TIMING.dartMs - 300; t += 10) {
    const [dx, dy] = swayAt(t, view.t0, seed);
    const d = Math.hypot(dx, dy);
    if (d < bestD) { bestD = d; best = t; }
  }
  const at = best + gauss(rng) * cfg.timing;
  return { type: 'throw', botDelayMs: Math.max(50, at - view.now), botFor: 't' + key };
}
