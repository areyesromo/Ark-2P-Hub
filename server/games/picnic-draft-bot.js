/**
 * The computer for Picnic Draft (see `bot` in index.js). It sees its hand, both tables and, after the
 * first pass, the hand you hold (it held it).
 *   easy:   keeps the card that adds most to its table, give or take a few points, and never uses
 *           the fork.
 *   normal: weighs what each card adds to its table with the turns left in the round: a half-made
 *           pair of fries or set of tacos, hot sauce before a sandwich, the pizza race, cake for later,
 *           and uses the fork when two cards are both worth it.
 *   hard:   also looks at the hand it passes you, and takes away the card you'd score most with.
 */
import { pizzaScores, slices, sandwich } from './picnic-draft.js';

const NOISE = 4; // Easy's chance (points either way)
const DENY = 0.6; // how much Hard weighs what you'd score with the card it passes you
const pace = (rng) => 1200 + rng() * 1600;

const count = (t, k) => t.filter((c) => c === k).length;

/**
 * What card c adds to `table` (with `left` turns still to come in this round, counting this one).
 * `other` is the other table (the pizza race); `cakes` the cakes kept so far; `last` the last round.
 */
function worth(c, table, other, left, cakes, me, last) {
  const later = left - 1; // picks still to come after this one
  const sauces = count(table, 'sauce') - table.filter((x, i) => sandwich(x) && table.slice(0, i).includes('sauce')).length;
  if (c === 'fries') return count(table, 'fries') % 2 ? 5 : later >= 1 ? 2.2 : 0;
  if (c === 'taco') {
    const m = count(table, 'taco') % 3;
    return m === 2 ? 10 : m === 1 ? (later >= 1 ? 4.5 : 0) : later >= 2 ? 2.5 : 0;
  }
  if (c === 'dumpling') {
    const n = Math.min(5, count(table, 'dumpling'));
    return [1, 2, 3, 4, 5, 0][n] + (n < 4 && later >= 1 ? 0.6 : 0);
  }
  if (slices(c)) {
    const before = pizzaScores([table, other])[0];
    const after = pizzaScores([[...table, c], other])[0];
    // The race isn't over: a slice is worth a little whatever happens now.
    return after - before + slices(c) * (later >= 1 ? 0.7 : 0.3);
  }
  if (sandwich(c)) return sandwich(c) * (Math.max(0, sauces) > 0 ? 3 : 1);
  if (c === 'sauce') return later >= 2 ? 3.2 : later >= 1 ? 1.5 : 0;
  if (c === 'cake') {
    // Worth more the closer the cake race is, and in the last round.
    const gap = cakes[me] - cakes[1 - me];
    return (Math.abs(gap) <= 1 ? 3 : 1.5) + (last ? 1 : 0);
  }
  if (c === 'fork') return later >= 3 ? 2 : 0;
  return 0;
}

export function picnicDraftBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'pick' || view.picked[view.you] || !view.hand || !view.hand.length || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.turn });
  const me = view.you;
  const hand = view.hand;
  const mine = view.tables[me];
  const theirs = view.tables[1 - me];
  const left = hand.length;
  const last = view.round >= view.rounds;
  const cakes = view.cakes;

  if (level === 'easy') {
    // What each card adds, give or take a few points.
    const v = hand.map((c) => worth(c, mine, theirs, left, cakes, me, last) + rng() * NOISE);
    return say({ type: 'pick', i: v.indexOf(Math.max(...v)) });
  }

  const gain = hand.map((c) => worth(c, mine, theirs, left, cakes, me, last) + rng() * 0.2);
  // Hard: what the hand it passes would give you (your best card in it).
  const theirBest = (without) => {
    const rest = hand.filter((_, k) => !without.includes(k));
    let top = 0;
    for (const c of rest) top = Math.max(top, worth(c, theirs, mine, left - 1, cakes, 1 - me, last));
    return top;
  };
  const value = (idx) => idx.reduce((a, k) => a + gain[k], 0) - (level === 'hard' ? DENY * theirBest(idx) : 0);

  let best = [0];
  let bestV = -Infinity;
  for (let i = 0; i < hand.length; i++) {
    const v = value([i]);
    if (v > bestV) { bestV = v; best = [i]; }
  }
  if (view.canFork) {
    // Two at once, when the second card is worth the fork it gives back.
    for (let i = 0; i < hand.length; i++) {
      for (let j = i + 1; j < hand.length; j++) {
        const t = [...mine, hand[i]];
        const second = worth(hand[j], t, theirs, left - 1, cakes, me, last);
        const v = gain[i] + second - 2 - (level === 'hard' ? DENY * theirBest([i, j]) : 0);
        if (v > bestV + 1.5) { bestV = v; best = [i, j]; }
      }
    }
  }
  return say(best.length === 2 ? { type: 'pick', i: best[0], j: best[1] } : { type: 'pick', i: best[0] });
}
