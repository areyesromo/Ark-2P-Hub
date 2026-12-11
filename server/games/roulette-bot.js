/**
 * The computer for Roulette (see `bot` in index.js). Every bet loses a little in the long run, so
 * the skill is in how much to risk against the other player's chips (it sees their count, not
 * their bets):
 *   easy:   bets on a whim (even chances, now and then a single number), and mostly sits
 *           out while it's ahead;
 *   normal: holds a lead, and when behind bets on even chances to catch up over the spins left;
 *   hard:   the same, without holding back, and on the last spin whatever it takes (a single
 *           number if evens can't do it).
 */
const LEVELS = ['easy', 'normal', 'hard'];
const EVEN = ['red', 'black', 'odd', 'even', 'low', 'high'];

/** What it wants on the table this spin: { spot, amount } or null to hold. */
export function planFor(view, level, rng) {
  const me = view.you;
  const mine = view.chips[me];
  const lead = mine - view.chips[1 - me];
  const left = view.spins - view.spin + 1; // spins left, this one too
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  if (level === 'easy') {
    if (lead > 0 && rng() < 0.8) return null;
    if (rng() < 0.2) return { spot: 'n' + Math.floor(rng() * 37), amount: 10 * (1 + Math.floor(rng() * 3)) };
    return { spot: pick(EVEN), amount: 50 * (1 + Math.floor(rng() * 3)) };
  }
  if (level === 'normal') {
    if (lead > 0) return null;
    // Behind: enough on even chances to catch up over the spins left (up to a quarter of its chips).
    return { spot: pick(EVEN), amount: Math.max(10, Math.min(Math.ceil((-lead + 10) / left / 10) * 10, Math.floor(mine / 40) * 10)) };
  }
  if (lead > 0) return null;
  const need = -lead + 10;
  if (left === 1) {
    // The last spin: enough to pass them, on a single number if evens can't do it.
    if (need <= mine) return { spot: pick(EVEN), amount: Math.ceil(need / 10) * 10 };
    return { spot: 'n' + Math.floor(rng() * 37), amount: Math.min(mine, Math.ceil(need / 35 / 10) * 10 || 10) };
  }
  return { spot: pick(EVEN), amount: Math.min(mine, Math.max(10, Math.ceil(need / left / 10) * 10)) };
}

export function rouletteBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'bet' || view.done[view.you] || !view.myBets || !LEVELS.includes(level)) return null;
  const botFor = view.spin + ':' + Object.keys(view.myBets).length;
  const staked = Object.values(view.myBets).reduce((a, b) => a + b, 0);
  const plan = planFor(view, level, rng);
  if (!plan || staked > 0) return { type: 'done', botDelayMs: 2000 + rng() * 3000, botFor };
  const amount = Math.min(plan.amount, Math.floor(view.chips[view.you] / 10) * 10);
  if (amount < 10) return { type: 'done', botDelayMs: 1500, botFor };
  return { type: 'bet', spot: plan.spot, amount, botDelayMs: 1500 + rng() * 2000, botFor };
}
