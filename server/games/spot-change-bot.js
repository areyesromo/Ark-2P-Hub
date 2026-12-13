/**
 * The computer for Spot the Change (see `bot` in index.js). It compares the two pictures square by
 * square, but takes a person's time to "spot" each change, and sometimes taps a wrong square:
 *   easy:   about one change every 9½ seconds, a wrong tap now and then;
 *   normal: about one every 8 seconds, the odd slip;
 *   hard:   about one every 7 seconds, hardly ever wrong.
 */
import { CELLS } from './spot-change.js';

const LEVELS = { easy: [9500, 0.12], normal: [8000, 0.06], hard: [6800, 0.03] };

/** Squares where the two pictures differ and nobody has found it yet. */
export function unfound(view) {
  const same = (a, b) => (!a && !b) || (a && b && a.shape === b.shape && a.colour === b.colour && a.big === b.big);
  const found = new Set(view.changes.map((c) => c.cell));
  return view.left.map((o, i) => i).filter((i) => !found.has(i) && !same(view.left[i], view.right[i]));
}

export function spotChangeBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  if (!view || view.phase !== 'play' || !Array.isArray(view.left) || !LEVELS[level]) return null;
  const hidden = unfound(view);
  if (!hidden.length) return null;
  const [pace, slip] = LEVELS[level];
  const me = view.you;
  // It keeps to the change it's looking at until it taps it, or the other player finds it first.
  let plan = memory.plan;
  const stale = !plan || plan.round !== view.round || plan.misses !== view.misses[me] || (!plan.slip && !hidden.includes(plan.cell));
  if (stale) {
    plan = { round: view.round, misses: view.misses[me], cell: hidden[Math.floor(rng() * hidden.length)], slip: false };
    if (rng() < slip) {
      // A wrong square: one that isn't a change (found or not).
      const taken = new Set(hidden.concat(view.changes.map((c) => c.cell)));
      const others = [...Array(CELLS).keys()].filter((c) => !taken.has(c));
      plan.cell = others[Math.floor(rng() * others.length)];
      plan.slip = true;
    }
    plan.wait = view.lockLeftMs[me] + pace * (0.3 + rng() * 1.4);
    memory.plan = plan;
  }
  return { type: 'tap', cell: plan.cell, botDelayMs: plan.wait, botFor: plan.round + ':' + plan.cell + ':' + plan.misses };
}
