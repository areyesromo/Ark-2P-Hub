/**
 * The computer for Pinochle (see `bot` in index.js). It sees its own hand, what's on the table, and
 * the tricks as they're played.
 *   easy:   lays down its biggest meld, but plays any of its cheaper cards without a plan.
 *   normal: lays down its biggest meld; while there's stock it takes tricks with aces, tens or kings
 *           in them cheaply and throws its lowest card otherwise; at the end it plays its lowest.
 *   hard:   as Normal, but it holds on to the cards it could still meld with, and at the end it
 *           leads its side aces first and saves its trumps.
 */
import { meldKinds, powerOf, suitOf, faceOf, counts, trickWinner } from './pinochle.js';

const pace = (rng) => 900 + rng() * 1300;

/** Cards worth keeping for a meld still to come: part of a meld kind it holds half or more of. */
function meldHopes(hand, trump) {
  const keep = new Set();
  for (const k of meldKinds(trump)) {
    if (k.id === 'dix') continue;
    const have = k.need.map((w) => hand.find((c) => c.slice(0, -1) === w)).filter(Boolean);
    if (have.length >= Math.ceil(k.need.length / 2) && have.length < k.need.length + 1) have.forEach((c) => keep.add(c));
  }
  return keep;
}

export function pinochleBot(view, level, rng = Math.random) {
  if (!view || view.turn !== view.you || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.n + ':' + view.phase });
  if (view.phase === 'meld') {
    const o = view.options || [];
    if (!o.length) return say({ type: 'meld', i: -1 });
    let best = 0;
    o.forEach((m, i) => { if (m.points > o[best].points) best = i; });
    return say({ type: 'meld', i: best });
  }
  if (view.phase !== 'play' || !view.legal || !view.legal.length) return null;
  const legal = view.legal;
  const trump = view.trump;
  const keep = level === 'hard' ? meldHopes(view.hand, trump) : new Set();
  // What a card costs to give up: its strength, more if it scores, more again if it's a trump or a meld hope.
  const cost = (c) => powerOf(c) + (counts(c) ? 3 : 0) + (suitOf(c) === trump ? 4 : 0) + (keep.has(c) ? 6 : 0);
  const cheapest = (list) => list.slice().sort((a, b) => cost(a) - cost(b))[0];
  if (level === 'easy') {
    const low = legal.slice().sort((a, b) => cost(a) - cost(b)).slice(0, Math.ceil(legal.length / 2));
    return say({ type: 'play', card: low[Math.floor(rng() * low.length)] });
  }
  const lead = view.trick.length ? view.trick[0].card : null;
  if (lead) {
    const winners = legal.filter((c) => trickWinner(lead, c, trump) === 1);
    const worth = counts(lead) || view.strict;
    if (winners.length && (worth || (level === 'hard' && winners.some((c) => !counts(c) && suitOf(c) !== trump && !keep.has(c))))) return say({ type: 'play', card: cheapest(winners) });
    return say({ type: 'play', card: cheapest(legal) });
  }
  if (view.strict && level === 'hard') {
    // The last tricks: side aces first, then low cards; keep the trumps for later.
    const aces = legal.filter((c) => faceOf(c) === 'A' && suitOf(c) !== trump);
    if (aces.length) return say({ type: 'play', card: aces[0] });
  }
  return say({ type: 'play', card: cheapest(legal) });
}
