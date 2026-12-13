/**
 * The computer player for Higher or Lower Stats (see `bot` in index.js). It has a feel for the
 * numbers like a person: the further apart the two are, the likelier it knows which is bigger.
 * When it doesn't know, it guesses (a little late).
 *   easy:   a rough idea, picks in 4 to 8 seconds;
 *   normal: a good idea, in 2.5 to 6 seconds;
 *   hard:   knows most of them, in 1.5 to 4 seconds.
 */
import { CATEGORIES } from './higher-lower-stats-facts.js';
import { TIMING } from './higher-lower-stats.js';

export const LEVELS = {
  easy: { base: 0.3, spread: 0.25, from: 4000, to: 8000 },
  normal: { base: 0.5, spread: 0.3, from: 2500, to: 6000 },
  hard: { base: 0.72, spread: 0.25, from: 1500, to: 4000 },
};

/** The hidden number (the bot looks it up, then decides whether it "knew" it). */
function valueOf(cat, name) {
  const c = CATEGORIES.find((x) => x.name === cat);
  const item = c && c.items.find(([n]) => n === name);
  return item ? item[1] : null;
}

export function higherLowerStatsBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const cfg = LEVELS[level];
  if (!cfg || !view || view.phase !== 'guess' || !view.pair || view.myPick !== null) return null;
  const p = view.pair;
  const key = 'r' + view.round;
  if (!memory.hl || memory.hl.key !== key) {
    const b = valueOf(p.cat, p.b.name);
    // How far apart, on a log scale: 1.12x apart is hard, 10x apart is easy.
    const apart = b === null ? 0 : Math.min(1, Math.abs(Math.log10(b / p.a.value)));
    const knows = b !== null && rng() < cfg.base + cfg.spread * apart * 2;
    memory.hl = { key, higher: knows ? b > p.a.value : rng() < 0.5, at: cfg.from + rng() * (cfg.to - cfg.from) + (knows ? 0 : 1500) };
  }
  const elapsed = TIMING.guessMs - view.leftMs;
  return { type: 'pick', higher: memory.hl.higher, botDelayMs: Math.max(300, memory.hl.at - elapsed), botFor: key };
}
