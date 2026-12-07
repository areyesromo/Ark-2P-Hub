/**
 * The computer for Bomb Cards (see `bot` in index.js). It sees its own hand and what it knows of
 * the deck (from its peeks, and where it put the bomb back).
 *   easy:   plays a card now and then for the fun of it, steals with pairs, and otherwise draws;
 *           it forgets what it peeked, and hides the bomb anywhere.
 *   normal: dodges a bomb it knows is on top, peeks or skips when the odds get bad without a
 *           Defuse, steals with pairs and favours, and hides the bomb near the top.
 *   hard:   expects the bomb on top just after you hide it, hands you a known bomb with an Attack, keeps its Skips for when they count, and
 *           puts the bomb right on top for you (or second when it has another turn to take).
 */
import { ODD } from './bomb-cards.js';

const pace = (rng) => 1100 + rng() * 1500;
const count = (list, k) => list.filter((c) => c === k).length;
// The cards it would rather give away first.
const CHEAP = ['sock', 'duck', 'pizza', 'hat', 'shuffle', 'favour', 'peek', 'skip', 'attack', 'defuse'];

export function bombCardsBot(view, level, rng = Math.random) {
  if (!view || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const me = view.you;
  const hand = view.hand;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.n });
  const has = (c) => hand.includes(c);

  if (view.phase === 'favour' && view.turn !== me) {
    if (level === 'easy') {
      const spare = hand.filter((c) => c !== 'defuse');
      const pool = spare.length ? spare : hand;
      return say({ type: 'give', card: pool[Math.floor(rng() * pool.length)] });
    }
    // The least useful card: a lone odd card, then the weaker actions; never a Defuse if it can help it.
    const lone = hand.find((c) => ODD.includes(c) && count(hand, c) === 1);
    return say({ type: 'give', card: lone || CHEAP.find((c) => has(c)) });
  }
  if (view.turn !== me) return null;

  if (view.phase === 'defuse') {
    if (level === 'easy') return say({ type: 'place', at: Math.floor(rng() * (view.deck + 1)) });
    if (level === 'normal') return say({ type: 'place', at: Math.floor(rng() * Math.min(view.deck + 1, 5)) });
    // Hard: straight to the other player's next draw.
    return say({ type: 'place', at: view.turnsLeft > 1 ? Math.min(1, view.deck) : 0 });
  }
  if (view.phase !== 'play') return null;

  const pairOf = ODD.find((c) => count(hand, c) >= 2);
  const theirs = view.handSizes[1 - me];
  if (level === 'easy') {
    // It does see a bomb it has just peeked at.
    if (view.know && view.know[0] === 'bomb') for (const c of ['skip', 'attack', 'shuffle']) if (has(c)) return say({ type: 'play', card: c });
    if (pairOf && theirs && rng() < 0.5) return say({ type: 'pair', kind: pairOf });
    const acts = hand.filter((c) => ['skip', 'attack', 'peek', 'shuffle', 'favour'].includes(c));
    if (acts.length && rng() < 0.2) return say({ type: 'play', card: acts[Math.floor(rng() * acts.length)] });
    return say({ type: 'draw' });
  }

  const know = view.know || [];
  const bombAt = know.indexOf('bomb');
  // How likely the top card is the bomb.
  let danger;
  if (know[0] !== undefined && know[0] !== null) danger = know[0] === 'bomb' ? 1 : 0;
  else if (bombAt > 0) danger = 0;
  else danger = 1 / Math.max(1, view.deck - know.filter((c) => c && c !== 'bomb').length);
  const defused = has('defuse');
  const hard = level === 'hard';
  // Hard: the other player has just hidden the bomb, most likely right on top.
  const m = view.lastMove;
  if (hard && danger > 0 && danger < 1 && m && m.kind === 'placed' && m.by !== me && know[0] == null) danger = Math.max(danger, 0.6);

  if (danger === 1) {
    // Hard: the other player takes the bomb (and two turns). Otherwise anything that dodges it.
    for (const c of hard ? ['attack', 'skip', 'shuffle'] : ['skip', 'attack', 'shuffle']) if (has(c)) return say({ type: 'play', card: c });
    return say({ type: 'draw' });
  }
  if (pairOf && theirs) return say({ type: 'pair', kind: pairOf });
  if (has('favour') && theirs >= (hard ? 1 : 2)) return say({ type: 'play', card: 'favour' });
  if (danger > 0 && know[0] == null && has('peek') && (!defused || hard) && danger >= (hard ? 0.08 : 0.15)) return say({ type: 'play', card: 'peek' });
  const risky = defused ? (hard ? 0.34 : 0.5) : hard ? 0.12 : 0.25;
  if (danger >= risky) {
    for (const c of hard ? ['skip', 'attack', 'shuffle'] : ['skip', 'attack']) if (has(c)) return say({ type: 'play', card: c });
  }
  return say({ type: 'draw' });
}
