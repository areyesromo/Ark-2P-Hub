/**
 * The computer for Numbers Round (see `bot` in index.js). It finds the closest it can get using at
 * most so many of the six numbers, then works it out a step at a time, at a person's pace:
 *   easy:   up to three numbers, a step every 9 seconds or so;
 *   normal: up to four, a step every 6;
 *   hard:   all six if it needs them, a step every 4.
 * When it's the one to pick, it takes one or two big numbers.
 */
import { reachable, stepsOf } from './numbers-round.js';

const LEVELS = { easy: [3, 9000], normal: [4, 6000], hard: [6, 4000] };
const cache = new Map();

/** The steps (values) of the closest way with at most `most` numbers; fewer numbers wins a tie. */
export function planFor(numbers, target, most) {
  const key = numbers.join(',') + '>' + target + '/' + most;
  if (cache.has(key)) return cache.get(key);
  const reach = reachable(numbers);
  let best = null;
  let bestOff = Infinity;
  let bestBits = 9;
  for (let mask = 1; mask < 64; mask++) {
    let b = 0;
    for (let m = mask; m; m &= m - 1) b++;
    if (b > most) continue;
    for (const node of reach[mask].values()) {
      const off = Math.abs(node.v - target);
      if (off < bestOff || (off === bestOff && b < bestBits)) {
        best = node;
        bestOff = off;
        bestBits = b;
      }
    }
  }
  const plan = stepsOf(best);
  if (cache.size > 200) cache.clear();
  cache.set(key, plan);
  return plan;
}

export function numbersRoundBot(view, level, rng = Math.random) {
  if (!view || !LEVELS[level]) return null;
  const [most, pace] = LEVELS[level];
  if (view.phase === 'pick') {
    if (view.chooser !== view.you) return null;
    return { type: 'big', n: rng() < 0.5 ? 1 : 2, botDelayMs: 1500 + rng() * 1500, botFor: 'pick' + view.round };
  }
  if (view.phase !== 'play' || view.done[view.you] || !view.tiles) return null;
  const plan = planFor(view.numbers, view.target, most);
  const k = view.steps.length;
  const botFor = view.round + ':' + k;
  // Off its plan somehow (it never is): start again.
  const onPlan = view.steps.every((s, i) => plan[i] && s.a === plan[i].a && s.b === plan[i].b && s.op === plan[i].op);
  if (!onPlan) return { type: 'reset', botDelayMs: 1000, botFor };
  if (k >= plan.length) return { type: 'done', botDelayMs: 1200 + rng() * 1500, botFor };
  const step = plan[k];
  const a = view.tiles.indexOf(step.a);
  const b = view.tiles.findIndex((v, i) => v === step.b && i !== a);
  if (a < 0 || b < 0) return { type: 'reset', botDelayMs: 1000, botFor };
  return { type: 'op', a, b, op: step.op, botDelayMs: pace * (0.6 + rng() * 0.8), botFor };
}
