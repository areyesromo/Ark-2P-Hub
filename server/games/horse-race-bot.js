/**
 * The computer for Horse Race Bets (see `bot` in index.js). The odds pay a little under each
 * horse's real chance, so backing horses blind loses slowly; the edge is in the stable tips. It
 * reads each horse's chance off the odds, moves the ones it has a tip on (up for flying, down for
 * lame), and backs the horse that pays best for its chance:
 *   easy:   often backs a horse it's told is flying, else mostly a favourite on a whim; small stakes.
 *   normal: uses all its tips, backs a horse that's worth it with a stake that grows with the
 *           edge, and sits out a race with nothing worth backing.
 *   hard:   the same, stakes more when the edge is bigger, holds a lead late on, and chases one
 *           on the last race with whatever it takes.
 */
import { FORM_PULL } from './horse-race.js';

const LEVELS = ['easy', 'normal', 'hard'];

/** Each horse's chance as it sees it: the odds' chances, moved by its tips. */
export function guess(view, useTips = true) {
  let p = view.horses.map((h) => 1 / h.odds);
  if (useTips) for (const t of view.tips || []) p[t.horse] *= Math.exp(FORM_PULL * t.form);
  const sum = p.reduce((a, b) => a + b, 0);
  return p.map((x) => x / sum);
}

/** The bet it wants this race: { horse, amount } or null to sit it out. */
export function planFor(view, level, rng) {
  const me = view.you;
  const mine = view.coins[me];
  const lead = mine - view.coins[1 - me];
  const left = view.races - view.race + 1; // races left, this one too
  const tens = (x) => Math.max(10, Math.min(Math.floor(mine / 10) * 10, Math.round(x / 10) * 10));
  if (level === 'easy') {
    // A horse it's told is flying, if any; otherwise now and then a favourite on a whim.
    const hot = (view.tips || []).filter((t) => t.form > 0).map((t) => t.horse);
    if (hot.length && rng() < 0.6) return { horse: hot[Math.floor(rng() * hot.length)], amount: tens(mine * (0.08 + rng() * 0.1)) };
    if (rng() < 0.35) return null;
    const byOdds = view.horses.map((h, i) => i).sort((a, b) => view.horses[a].odds - view.horses[b].odds);
    return { horse: byOdds[Math.floor(rng() * 3)], amount: tens(mine * (0.05 + rng() * 0.08)) };
  }
  const p = guess(view);
  const value = view.horses.map((h, i) => p[i] * h.odds); // what a coin on it is worth back
  const best = value.indexOf(Math.max(...value));
  if (level === 'hard' && left === 1 && lead <= 0) {
    // The last race and behind: back the likeliest horse that can still win it back.
    const need = -lead + 10;
    const options = view.horses.map((h, i) => ({ i, stake: Math.ceil(need / (h.odds - 1) / 10) * 10 })).filter((o) => o.stake <= mine);
    if (options.length) {
      const o = options.reduce((a, b) => (p[b.i] > p[a.i] ? b : a));
      return { horse: o.i, amount: tens(o.stake) };
    }
    return { horse: best, amount: tens(mine) };
  }
  if (level === 'hard' && lead > 0 && left <= 2 && lead > mine * 0.25) return null; // (sit on a good lead)
  if (value[best] < 1.05) return null; // (nothing worth backing: sit it out)
  // Worth it: a share of its coins that grows with the edge (half the Kelly stake for Hard).
  const h = view.horses[best];
  const kelly = (p[best] * h.odds - 1) / (h.odds - 1);
  const share = level === 'hard' ? Math.min(0.4, Math.max(0.06, kelly * 0.5)) : Math.min(0.2, Math.max(0.05, kelly * 0.3));
  return { horse: best, amount: tens(mine * share) };
}

export function horseRaceBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'bet' || view.done[view.you] || !LEVELS.includes(level) || !view.horses) return null;
  const botFor = view.race + ':' + (view.myBet ? view.myBet.horse : '-');
  if (view.myBet) return { type: 'done', botDelayMs: 1200 + rng() * 2000, botFor };
  const plan = planFor(view, level, rng);
  if (!plan) return { type: 'done', botDelayMs: 2500 + rng() * 2500, botFor };
  return { type: 'bet', horse: plan.horse, amount: plan.amount, botDelayMs: 3000 + rng() * 4000, botFor };
}
