/**
 * The computer for Price Guess (see `bot` in index.js). It knows the shop's price ranges, as someone
 * who shops a lot would, so its feel for a price is the middle of the item's range, and the levels
 * differ in how good that feel is and how they use the first guess.
 *   easy:   a rough guess (up to 40% out either way), and it pays no mind to yours.
 *   normal: a fair guess, shaded a bit low; second, it goes one above yours when yours looks a little low.
 *   hard:   a good guess, shaded low enough to stay under most times; second, it weighs the odds:
 *           one above yours if the price is more likely above it, otherwise well under it.
 */
import { ITEMS } from './price-guess-items.js';

const pace = (rng) => 1800 + rng() * 2600;

/** The item's spread of prices: the middle (mean) and how far it strays (standard deviation). */
export function spread(item) {
  const row = ITEMS.find((r) => r[0] === item.name);
  if (!row) return null;
  const parts = [[row[2], row[3]], ...item.extras.map((e) => { const x = row[4].find((p) => p[0] === e); return x ? [x[1], x[2]] : [0, 0]; })];
  const mean = parts.reduce((t, [l, h]) => t + (l + h) / 2, 0);
  const sd = Math.sqrt(parts.reduce((t, [l, h]) => t + ((h - l + 1) ** 2 - 1) / 12, 0));
  const lo = parts.reduce((t, [l]) => t + l, 0);
  return { mean, sd, lo };
}

// The chance a normal guess lands below x (a close enough fit for a sum of three ranges).
function below(x, mean, sd) {
  const z = (x - mean) / (sd * Math.SQRT2 || 1);
  // erf, Abramowitz and Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(z));
  const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return 0.5 * (1 + (z < 0 ? -e : e));
}

export function priceGuessBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'guess' || view.turn !== view.you || !['easy', 'normal', 'hard'].includes(level)) return null;
  const s = spread(view.item);
  if (!s) return null;
  const say = (amount) => {
    let n = Math.max(1, Math.round(amount));
    const theirs = view.guesses[1 - view.you];
    if (n === theirs) n += 1;
    return { type: 'guess', amount: n, botDelayMs: pace(rng), botFor: view.round + ':' + view.you };
  };
  const theirs = view.guesses[1 - view.you];
  const noisy = (pct) => s.mean * (1 + (rng() * 2 - 1) * pct);
  if (level === 'easy') return say(noisy(0.4));
  if (level === 'normal') {
    const mine = noisy(0.15) * 0.92;
    if (theirs !== null && theirs < mine && mine - theirs < mine * 0.3) return say(theirs + 1);
    return say(mine);
  }
  const mine = s.mean - 0.5 * s.sd;
  if (theirs === null) return say(mine);
  if (1 - below(theirs + 0.5, s.mean, s.sd) >= 0.5) return say(theirs + 1);
  // Under theirs: the guess that's most likely to be under the price yet over everything below it.
  return say(Math.max(s.lo, Math.min(mine, theirs - 1, s.mean - s.sd)));
}
