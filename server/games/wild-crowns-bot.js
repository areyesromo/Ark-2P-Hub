/**
 * The computer for Wild Crowns (see `bot` in index.js). It sees its hand and the discard.
 *   easy:   takes the discard only when it's a wild, and throws away its costliest spare card about
 *           half the time (the card that leaves the fewest points the rest).
 *   normal: takes the discard when it leaves fewer points over, and throws away the card that leaves
 *           the fewest points, keeping cards next to others it holds.
 *   hard:   among its throws that leave the fewest points, keeps the hand with the most cards that would help next draw,
 *           and won't give you the card next to the one you just took off the discard.
 */
import { arrange, isWild, rankOf, suitOf, points, SUITS, LOW, HIGH } from './wild-crowns.js';

const pace = (rng) => 900 + rng() * 1100;

export function wildCrownsBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.n });
  const wild = view.wild;
  const hand = view.hand;
  const easy = level === 'easy';
  const hard = level === 'hard';
  const without = (h, i) => h.filter((_, k) => k !== i);
  /** The best throw from hand h: { i, dead }. */
  const bestThrow = (h) => {
    let best = null;
    h.forEach((c, i) => {
      const dead = arrange(without(h, i), wild).dead;
      const v = dead + (isWild(c, wild) ? 1000 : 0);
      if (!best || v < best.v) best = { i, dead, v };
    });
    return best;
  };

  if (view.step === 'draw') {
    const top = view.discardTop;
    let take = top && isWild(top, wild);
    if (!take && top && !easy) take = bestThrow([...hand, top]).dead < arrange(hand, wild).dead;
    return say({ type: 'draw', from: take ? 'discard' : 'deck' });
  }

  // Throwing away.
  const options = hand.map((c, i) => ({ i, c, dead: isWild(c, wild) ? Infinity : arrange(without(hand, i), wild).dead }));
  const min = Math.min(...options.map((o) => o.dead));
  if (easy && rng() < 0.5) {
    const loose = arrange(hand, wild).loose.filter((k) => !isWild(hand[k], wild));
    if (loose.length) return say({ type: 'discard', i: loose.sort((a, b) => points(hand[b], wild) - points(hand[a], wild))[0] });
  }
  // Cards next to others it holds (same rank, or a near neighbour in the suit) are worth keeping.
  const near = (c, h) => h.filter((x) => x !== c && !isWild(x, wild) && (rankOf(x) === rankOf(c) || (suitOf(x) === suitOf(c) && Math.abs(rankOf(x) - rankOf(c)) <= 2))).length;
  let pool = options.filter((o) => o.dead === min);
  if (hard) {
    // Its best few throws: the one whose hand has the most draws that would help.
    if (pool.length > 6) pool = pool.sort((a, b) => near(a.c, hand) - near(b.c, hand)).slice(0, 6);
    const kinds = [];
    for (const s of SUITS) for (let r = LOW; r <= HIGH; r++) if (r !== wild) kinds.push(r + s);
    for (const o of pool) {
      const rest = without(hand, o.i);
      let outs = 0;
      for (const k of kinds) if (bestThrow([...rest, k]).dead < o.dead) outs++;
      o.score = o.dead - outs * 1.2;
      // Not the card next to the one you just took off the discard.
      const m = view.lastMove;
      const yours = m && m.by !== view.you && m.kind === 'draw' && m.from === 'discard' && m.card;
      if (yours && !isWild(yours, wild) && (rankOf(yours) === rankOf(o.c) || (suitOf(yours) === suitOf(o.c) && Math.abs(rankOf(yours) - rankOf(o.c)) <= 2))) o.score += 8;
    }
    pool.sort((a, b) => a.score - b.score);
    return say({ type: 'discard', i: pool[0].i });
  }
  pool.sort((a, b) => near(a.c, hand) - near(b.c, hand) || points(b.c, wild) - points(a.c, wild));
  return say({ type: 'discard', i: pool[0].i });
}
