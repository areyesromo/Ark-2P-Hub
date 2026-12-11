/**
 * The computer player for Bubble Duel (see `bot` in index.js). It tries the angles across the
 * launcher's range on a copy of its board and fires at the best one: the most bubbles popped and
 * dropped (dropped ones count double, they land on your board), else a bubble beside its own colour.
 *   easy:   looks at a few angles, aims a bit off, and takes its time;
 *   normal: looks at more, aims closer and fires sooner;
 *   hard:   looks at every angle, aims true, fires quickly, and plays for drops.
 */
import { Bubbles } from '../solo/games/bubbles.js';

const LEVELS = {
  easy: { step: 6, miss: 3.5, from: 2200, to: 3800, dropWeight: 1 },
  normal: { step: 2.5, miss: 1.2, from: 1300, to: 2400, dropWeight: 2 },
  hard: { step: 1, miss: 0.2, from: 800, to: 1500, dropWeight: 3 },
};

/** What a shot at `angle` would do on board view `b`: a score for it. */
export function judge(view, b, angle, dropWeight) {
  const sim = new Bubbles({ update() {} });
  sim.parity = b.parity;
  sim.grid = b.grid.map((row) => row.slice());
  while (sim.grid.length < view.deathRow + 2) sim.grid.push(Array(sim.width(sim.grid.length)).fill(-1));
  sim.current = b.current;
  const { r, c } = sim.fly(angle);
  sim.grid[r][c] = b.current;
  const same = sim.group(r, c, (v) => v === b.current);
  if (same.length < 3) {
    // No pop: better beside its own colour, and high up rather than low.
    return (same.length === 2 ? 2 : 0) - r * 0.15 - (r >= view.deathRow - 1 ? 50 : 0);
  }
  for (const [rr, cc] of same) sim.grid[rr][cc] = -1;
  const held = new Set();
  for (let cc = 0; cc < sim.grid[0].length; cc++) {
    if (sim.grid[0][cc] >= 0) for (const [rr, c2] of sim.group(0, cc, (v) => v >= 0)) held.add(rr + ',' + c2);
  }
  let dropped = 0;
  sim.grid.forEach((row, rr) => row.forEach((v, c2) => { if (v >= 0 && !held.has(rr + ',' + c2)) dropped++; }));
  return 10 + same.length * 2 + dropped * 2 * dropWeight;
}

export function bubbleDuelBot(view, level, rng = Math.random) {
  const cfg = LEVELS[level];
  if (!cfg || !view || view.phase !== 'play') return null;
  const b = view.boards[view.you];
  let best = 0;
  let bestScore = -Infinity;
  const start = -view.maxAngle + rng() * cfg.step;
  for (let a = start; a <= view.maxAngle; a += cfg.step) {
    const s = judge(view, b, a, cfg.dropWeight) + rng() * 0.5;
    if (s > bestScore) { bestScore = s; best = a; }
  }
  const angle = Math.max(-view.maxAngle, Math.min(view.maxAngle, best + (rng() * 2 - 1) * cfg.miss));
  const wait = cfg.from + rng() * (cfg.to - cfg.from);
  return {
    type: 'shoot',
    angle: Math.round(angle * 10) / 10,
    botDelayMs: Math.max(300, Math.min(wait, (b.fireMs || 8000) - 300)),
    botFor: b.shots + ':' + (b.incoming ? b.incoming.n : 0) + ':' + view.round,
  };
}
