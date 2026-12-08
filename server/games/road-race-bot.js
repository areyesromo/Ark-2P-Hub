/**
 * The computer for Road Race (see `bot` in index.js). It sees its hand and both cars.
 *   easy:   drives the biggest card it can, fixes what's wrong, sometimes hits you with a hazard, and
 *           throws away a card at random.
 *   normal: fixes first, drives when it can and hits you when it can't, keeps its safeties for a
 *           counter, and throws away the card it needs least (fixes for safeties it has, distance
 *           that won't fit).
 *   hard:   hits you first whenever it can (a hazard only goes on while you're rolling), counts the
 *           hazards still to come to choose which fixes to keep, holds a 200 back for a no-200s trip,
 *           and plays its safeties once the deck runs low (100 each, before the hand ends).
 */
import { COUNTS, FIX, SAFE, HAZARDS, TRIP, canPlay, kindOf, km } from './road-race.js';

const pace = (rng) => 1100 + rng() * 1300;

export function roadRaceBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.hand || !view.hand.length || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.n });
  const me = view.cars[view.you];
  const them = view.cars[1 - view.you];
  const hand = view.hand;
  const ok = hand.map((c) => canPlay(c, me, them));
  const hard = level === 'hard';
  const easy = level === 'easy';

  // How many of each hazard it hasn't seen yet (Hard: decides which fixes are worth keeping).
  const seen = {};
  for (const c of [...hand, view.discardTop].filter(Boolean)) seen[c] = (seen[c] || 0) + 1;
  const hazardsLeft = (h) => Math.max(0, COUNTS[h] - (seen[h] || 0));

  const score = (c, i) => {
    if (!ok[i]) return -Infinity;
    const k = kindOf(c);
    if (k === 'remedy') return 100; // fixing comes first
    if (k === 'safety') {
      if (me.hazard && SAFE[me.hazard] === c) return 110;
      if (c === 'sirens' && (me.limit || me.needGo)) return 105;
      if (easy) return 5;
      // Kept for a counter, unless the hand's nearly done.
      return hard && view.deck < 12 ? 90 : -1;
    }
    if (k === 'hazard') {
      if (easy) return rng() < 0.5 ? 60 : 1;
      let v = c === 'stop' ? 70 : c === 'limit' ? (TRIP - them.km <= 200 ? 30 : 45) : 80;
      // Hard hits you before anything else, even before fixing its own car: a hazard can only go
      // on while you're rolling. The closer you are, the more it matters.
      if (hard) v += 50 + Math.floor(them.km / 100);
      return v;
    }
    // Distance: as far as it'll go (Hard: no 200 if a safe trip is still on and it's not needed).
    let v = 50 + km(c) / 10;
    if (level === 'normal') v += 40; // Normal drives first and hits you when it can't
    return v;
  };

  let best = -1;
  let bestV = -Infinity;
  hand.forEach((c, i) => {
    const v = score(c, i);
    if (v > bestV) { bestV = v; best = i; }
  });
  if (best >= 0 && bestV > 0) return say({ type: 'play', i: best });

  // Throw away what it needs least.
  if (easy) return say({ type: 'discard', i: Math.floor(rng() * hand.length) });
  const keep = (c) => {
    const k = kindOf(c);
    if (k === 'safety') return 1000;
    if (k === 'distance') {
      if (me.km + km(c) > TRIP) return -10;
      return km(c) / 10;
    }
    if (k === 'remedy') {
      const h = HAZARDS.find((x) => FIX[x] === c);
      if (me.safeties.includes(SAFE[h])) return -20; // guarded already
      const dup = hand.filter((x) => x === c).length > 1 ? -6 : 0;
      return 12 + dup + (hard ? hazardsLeft(h) * 2 : 0);
    }
    // A hazard they're guarded against is no use.
    if (them.safeties.includes(SAFE[c])) return -20;
    return 15;
  };
  let worst = 0;
  hand.forEach((c, i) => { if (keep(c) < keep(hand[worst])) worst = i; });
  return say({ type: 'discard', i: worst });
}
