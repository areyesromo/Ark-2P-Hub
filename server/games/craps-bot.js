/**
 * The computer for Craps (see `bot` in index.js). Every line bet loses a little in the long run and
 * the odds are fair, so the skill is in how much to risk against the other player's chips (it sees
 * their count, not their bet):
 *   easy:   bets on a whim, Pass or Don't, and only sometimes sits out while it's ahead;
 *   normal: holds a lead, and when behind bets enough to catch up over the rounds left;
 *   hard:   the same, betting Don't (a touch better) and backing it with odds when it must catch up;
 *           and with a lead it bets Pass about what the other needs to catch up, so a roll that
 *           helps them (most people bet Pass) helps it too.
 */
import { AMOUNTS } from './craps.js';

const LEVELS = ['easy', 'normal', 'hard'];

/** The smallest bet that's at least `want`, or the biggest it can afford. */
function sized(want, chips) {
  const ok = AMOUNTS.filter((a) => a <= chips);
  if (!ok.length) return 0;
  return ok.find((a) => a >= want) || ok[ok.length - 1];
}

export function crapsBot(view, level, rng = Math.random) {
  if (!view || !LEVELS.includes(level)) return null;
  const me = view.you;
  const botFor = view.phase + view.round + ':' + view.rollNo;
  const say = (m, ms) => Object.assign(m, { botDelayMs: ms + rng() * 900, botFor });
  const mine = view.chips[me];
  const lead = mine - view.chips[1 - me];
  const left = view.rounds - view.round + 1; // rounds left, this one too

  if ((view.phase === 'comeout' || view.phase === 'point') && view.shooter === me) return say({ type: 'roll' }, 900);

  if (view.phase === 'bet' && !view.locked[me]) {
    if (level === 'easy') {
      if (lead > 0 && rng() < 0.6) return say({ type: 'bet', amount: 0 }, 1500);
      return say({ type: 'bet', side: rng() < 0.6 ? 'pass' : 'dont', amount: sized(AMOUNTS[Math.floor(rng() * 3)], mine) }, 1500);
    }
    if (lead > 0) {
      if (level !== 'hard') return say({ type: 'bet', amount: 0 }, 1200);
      // (Covering the chase: their likely bet, on the side most people take.)
      const theirs = sized((lead + AMOUNTS[0]) / Math.min(left, 3), view.chips[1 - me]);
      return say({ type: 'bet', side: 'pass', amount: sized(theirs, mine) }, 1200);
    }
    // Behind (or level): enough to catch up over the rounds left, all of it in the last.
    const need = -lead + AMOUNTS[0];
    const want = need / Math.min(left, 3);
    return say({ type: 'bet', side: level === 'hard' ? 'dont' : 'pass', amount: sized(want, mine) }, 1200);
  }

  if (view.phase === 'odds' && !view.locked[me]) {
    const bet = view.mine;
    if (!bet) return null;
    const afford = (t) => bet.amount * (1 + t) <= mine;
    let times = 0;
    if (level === 'easy') times = rng() < 0.3 ? 1 : 0;
    else if (lead < 0 && level === 'normal') times = 1;
    else if (lead < 0) times = -lead > bet.amount ? 2 : 1;
    while (times > 0 && !afford(times)) times--;
    return say({ type: 'odds', times }, 1100);
  }
  return null;
}
