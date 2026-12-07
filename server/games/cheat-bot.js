/**
 * The computer for Cheat (see `bot` in index.js). It sees its hand, the cards it saw turned over
 * in a call, and the cards it laid itself.
 *   easy:   lays a few true cards at a time, bluffs now and then for fun, and calls "Cheat!" at a
 *           whim (it doesn't always spot a lie it could be sure of).
 *   normal: lays every true card of a rank at once, bluffs a single card when it must, calls a lie
 *           it can be sure of from its hand, and weighs the odds of the rest: could they have laid
 *           something true here, and how likely were they to hold what they said?
 *   hard:   also counts the cards it laid on the pile, and weighs the size of the pile it would
 *           pick up if it's wrong (bolder as they near the end).
 */
import { RANKS, rankOf, claimsAfter } from './cheat.js';

const pace = (rng) => 1400 + rng() * 1800;
const count = (list, r) => list.filter((c) => rankOf(c) === r).length;

/** The chance a hand of h cards from u unknown cards (k of them the rank) holds at least `need`. */
function chanceAtLeast(u, k, h, need) {
  const choose = (n, r) => {
    if (r < 0 || r > n) return 0;
    let x = 1;
    for (let i = 0; i < r; i++) x = (x * (n - i)) / (i + 1);
    return x;
  };
  const all = choose(u, h);
  if (!all) return 0;
  let p = 0;
  for (let x = need; x <= Math.min(k, h); x++) p += (choose(k, x) * choose(u - k, h - x)) / all;
  return p;
}

export function cheatBot(view, level, rng = Math.random) {
  if (!view || !view.hand || view.turn !== view.you || !['easy', 'normal', 'hard'].includes(level)) return null;
  if (view.phase !== 'play' && view.phase !== 'last') return null;
  const me = view.you;
  const them = 1 - me;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.n });
  const hand = view.hand;
  const hard = level === 'hard';
  const last = view.last && view.last.by === them ? view.last : null;

  // Call or let it stand?
  if (last) {
    const mineOf = hard ? count(view.mine || [], last.claim) : 0;
    const left = 4 - count(hand, last.claim) - mineOf; // how many of that rank they could have
    const sure = last.count > left;
    if (view.phase === 'last') {
      // Going out: calling costs nothing (a true lay wins either way).
      return say({ type: level === 'easy' && !sure && rng() < 0.2 ? 'accept' : 'call' });
    }
    if (level === 'easy') {
      if ((sure && rng() < 0.6) || rng() < 0.06) return say({ type: 'call' });
    } else if (sure) return say({ type: 'call' });
    else {
      // What it saw go into their hand counts for them. A claim is usually what they could lay
      // truly, so weigh the chance they had nothing true to lay (a bluff) against the chance the
      // claim is true.
      const known = view.known || [];
      const pileMine = hard ? view.mine || [] : [];
      const unknown = 52 - hand.length - known.length - pileMine.length;
      const held = Math.max(0, view.handSizes[them] + last.count - known.length);
      const free = (r) => Math.max(0, 4 - count(hand, r) - count(pileMine, r) - count(known, r));
      const need = last.count - count(known, last.claim);
      const truth = need <= 0 ? 1 : chanceAtLeast(unknown, free(last.claim), held, need);
      const before = claimsAfter(view.prevRank); // what they could have said
      const anyTrue = before.some((r) => count(known, r)) ? 0 : 1 - chanceAtLeast(unknown, before.reduce((t, r) => t + free(r), 0), held, 1);
      // (A bluff of two or more cards is rare: mostly when there was nothing true to lay.)
      const bluff = (anyTrue / before.length) * (last.count === 1 ? 1 : 0.3);
      const lie = bluff / (bluff + truth / before.length || 1);
      // Hard weighs the pile it would pick up if it's wrong, and gets bolder as they near the end.
      const risk = hard ? 0.5 + Math.min(0.4, view.pile / 25) - (view.handSizes[them] <= 3 ? 0.15 : 0) : 0.5;
      if (lie > risk) return say({ type: 'call' });
    }
  }
  if (view.phase !== 'play') return null;

  const ok = view.claims || claimsAfter(view.rank);
  // The ranks it can lay truly, most cards first.
  const truths = ok.map((r) => ({ r, cards: hand.filter((c) => rankOf(c) === r) })).filter((t) => t.cards.length).sort((a, b) => b.cards.length - a.cards.length || RANKS.indexOf(a.r) - RANKS.indexOf(b.r));
  // A card it would gladly be rid of: one of the rank it holds fewest of.
  const spareOf = (avoid) => {
    const pool = hand.filter((c) => !avoid.includes(c));
    if (!pool.length) return null;
    return pool.reduce((a, b) => (count(hand, rankOf(b)) < count(hand, rankOf(a)) ? b : a));
  };

  if (level === 'easy') {
    if (truths.length && rng() > 0.15) {
      const t = truths[Math.floor(rng() * truths.length)];
      return say({ type: 'lay', cards: t.cards.slice(0, 1 + Math.floor(rng() * 3)), claim: t.r });
    }
    const card = hand[Math.floor(rng() * hand.length)];
    return say({ type: 'lay', cards: [card], claim: ok[Math.floor(rng() * ok.length)] });
  }

  if (truths.length) {
    const t = truths[0];
    return say({ type: 'lay', cards: t.cards.slice(), claim: t.r });
  }
  // A bluff: one card it would gladly be rid of, said to be the pile's rank (or one it holds none of).
  const card = spareOf([]);
  const claim = ok.slice().sort((a, b) => count(hand, a) - count(hand, b) || (a === view.rank ? -1 : 1))[0];
  return say({ type: 'lay', cards: [card], claim });
}
