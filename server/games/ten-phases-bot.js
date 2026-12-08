/**
 * The computer for Ten Phases (see `bot` in index.js). It sees its hand, the table and the discard.
 *   easy:   takes a wild off the discard and otherwise draws from the deck, lays its phase when it can,
 *           and throws away a card it doesn't need about half the time (any card the rest).
 *   normal: takes the discard when it brings the phase closer, throws away the card it needs least
 *           (a skip first, then the costliest), and adds every card it can once its phase is down.
 *   hard:   also takes a card off the discard it can add to the table, never throws away a card you
 *           could add to your groups, and keeps a skip back until you're close to going out.
 */
import { PHASES, solve, canHit, isWild, isSkip, points } from './ten-phases.js';

const pace = (rng) => 1000 + rng() * 1200;

export function tenPhasesBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.n });
  const me = view.you;
  const hand = view.hand;
  const phase = PHASES[view.list[view.at[me]]];
  const laid = view.laid[me];
  const easy = level === 'easy';
  const hard = level === 'hard';
  const need = (cards) => (laid ? 0 : solve(cards, phase).need);
  const fitsTable = (c, owner) => view.groups.some((g) => (owner === undefined || g.owner === owner) && canHit(c, g));

  if (view.step === 'draw') {
    const top = view.discardTop;
    let take = false;
    if (top && !isSkip(top)) {
      if (isWild(top)) take = true;
      else if (!easy && !laid) take = solve([...hand, top], phase).need < need(hand);
      else if (hard && laid) take = fitsTable(top);
    }
    return say({ type: 'draw', from: take ? 'discard' : 'deck' });
  }

  if (!laid) {
    const sol = solve(hand, phase);
    if (!sol.need && sol.groups) return say({ type: 'lay', cards: sol.groups.flat() });
  } else {
    const i = hand.findIndex((c) => fitsTable(c));
    if (i >= 0) {
      const g = view.groups.findIndex((x) => canHit(hand[i], x));
      return say({ type: 'hit', i, g });
    }
  }

  // Throw away a card.
  if (easy && rng() < 0.5) {
    const pool = hand.map((c, i) => i).filter((i) => !isWild(hand[i]));
    if (pool.length) return say({ type: 'discard', i: pool[Math.floor(rng() * pool.length)] });
  }
  const o = 1 - me;
  const theyClose = view.laid[o] || view.handSizes[o] <= 3;
  let best = 0;
  let bestV = Infinity;
  hand.forEach((c, i) => {
    const rest = hand.filter((_, k) => k !== i);
    let v = need(rest) * 100;
    if (isSkip(c)) v += hard && !theyClose && hand.length > 2 ? 60 : -60; // Hard saves it for later
    else if (isWild(c)) v += 80;
    v -= points(c);
    if (hard && view.laid[o] && fitsTable(c, o)) v += 70; // it'd help them go out
    if (easy) v += rng() * 30;
    if (v < bestV) { bestV = v; best = i; }
  });
  return say({ type: 'discard', i: best });
}
