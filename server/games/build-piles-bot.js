/**
 * The computer for Build Piles (see `bot` in index.js). It sees its hand, both stock tops and all the
 * discard piles.
 *   easy:   plays its stock card when it fits (with a wild to bridge one gap), then any card from
 *           its hand or discard piles that fits (and a spare wild when it's stuck), and throws its highest card on a discard pile.
 *   normal: searches the chains of plays (hand, stock, discard piles and wilds) for the shortest that
 *           gets its stock card out, and otherwise holds back (every card played helps you too); it
 *           stacks its discards downwards so they play out in a run later.
 *   hard:   also won't leave a build pile one below your stock card, and keeps the cards that lead
 *           up to its own.
 */
import { WILD, fits } from './build-piles.js';

const LIMIT = 20000; // positions searched per move
const pace = (rng) => 700 + rng() * 900;

/** The best chain of plays from here: { score, first }. */
function search(view, hard) {
  const me = view.you;
  const theirTop = view.stockTops[1 - me];
  let nodes = 0;
  let best = { score: -Infinity, first: null };
  const discards = view.discards[me].map((p) => p.slice());
  const builds = view.builds.map((b) => b.n);
  const hand = view.hand.slice();
  const stock = { top: view.stockTops[me], played: false };
  const used = { wild: 0, hand: 0 };

  // Every card played moves the shared piles along for them too, so a chain is only worth it if it
  // gets the stock card out; the shortest such chain, keeping the wilds where it can.
  const score = () => {
    let s = stock.played ? 1000 : -6 * used.wild;
    s -= used.hand;
    if (hard && theirTop !== null && theirTop !== WILD) {
      // A build pile one below their stock card hands it to them.
      for (const n of builds) if (fits(theirTop, n)) s -= 150;
    }
    return s;
  };

  const walk = (first) => {
    if (++nodes > LIMIT) return;
    const s = score();
    if (s > best.score) best = { score: s, first };
    // Stop once the stock card's out or the hand is empty: what comes next isn't known yet.
    if (stock.played || !hand.length) return;
    const tried = new Set();
    for (let to = 0; to < 4; to++) {
      const n = builds[to];
      if (tried.has(n)) continue; // two piles at the same height are the same move
      tried.add(n);
      const go = (move, take, put) => {
        take();
        builds[to] = n + 1 === 12 ? 0 : n + 1;
        walk(first || move);
        builds[to] = n;
        put();
      };
      if (stock.top !== null && fits(stock.top, n)) {
        go({ type: 'play', from: 'stock', to }, () => { stock.played = true; if (stock.top === WILD) used.wild++; }, () => { stock.played = false; if (stock.top === WILD) used.wild--; });
      }
      for (let d = 0; d < 4; d++) {
        const pile = discards[d];
        const c = pile[pile.length - 1];
        if (c === undefined || !fits(c, n)) continue;
        go({ type: 'play', from: 'discard', i: d, to }, () => { pile.pop(); if (c === WILD) used.wild++; }, () => { pile.push(c); if (c === WILD) used.wild--; });
      }
      const seen = new Set();
      for (let i = 0; i < hand.length; i++) {
        const c = hand[i];
        if (seen.has(c) || !fits(c, n)) continue;
        seen.add(c);
        go({ type: 'play', from: 'hand', i, to }, () => { hand.splice(i, 1); used.hand++; if (c === WILD) used.wild++; }, () => { hand.splice(i, 0, c); used.hand--; if (c === WILD) used.wild--; });
      }
    }
  };
  walk(null);
  return best;
}

/** Where to end the turn: { i, to }. */
function discardOf(view, level, rng) {
  const me = view.you;
  const hand = view.hand;
  const piles = view.discards[me];
  if (level === 'easy') {
    let i = 0;
    for (let k = 1; k < hand.length; k++) if (hand[k] !== WILD && (hand[i] === WILD || hand[k] > hand[i])) i = k;
    return { i, to: Math.floor(rng() * 4) };
  }
  const mine = view.stockTops[me];
  const low = Math.min(...view.builds.map((b) => b.n)) + 1;
  let best = null;
  for (let i = 0; i < hand.length; i++) {
    const c = hand[i];
    for (let to = 0; to < 4; to++) {
      const pile = piles[to];
      const top = pile[pile.length - 1];
      let s = c === WILD ? -100 : c * 0.3;
      if (top === undefined) s += 4;
      else if (top === c + 1) s += 10; // downwards: they play out in a run
      else if (top === c) s += 8;
      else if (top === WILD) s -= 8;
      else if (top > c) s += 3 - (top - c) * 0.3;
      else s -= 5 + (c - top) * 0.2; // buries a lower card
      // Hard keeps the cards that lead up to its stock card.
      if (level === 'hard' && mine !== null && mine !== WILD && c >= low && c < mine) s -= 4;
      if (!best || s > best.s) best = { i, to, s };
    }
  }
  return { i: best.i, to: best.to };
}

export function buildPilesBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.turns + ':' + view.n });
  const me = view.you;
  if (level === 'easy') {
    const top = view.stockTops[me];
    for (let to = 0; to < 4; to++) {
      if (top !== null && fits(top, view.builds[to].n)) return say({ type: 'play', from: 'stock', to });
    }
    for (let to = 0; to < 4; to++) {
      const n = view.builds[to].n;
      // A wild when it lets the stock card go next.
      const w = view.hand.indexOf(WILD);
      if (w >= 0 && top !== null && top !== WILD && fits(top, n + 1)) return say({ type: 'play', from: 'hand', i: w, to });
      for (let i = 0; i < view.hand.length; i++) {
        if (view.hand[i] !== WILD && fits(view.hand[i], n)) return say({ type: 'play', from: 'hand', i, to });
      }
      for (let d = 0; d < 4; d++) {
        const pile = view.discards[me][d];
        const c = pile[pile.length - 1];
        if (c !== undefined && c !== WILD && fits(c, n)) return say({ type: 'play', from: 'discard', i: d, to });
      }
    }
    // Nothing else: a spare wild (it keeps one) on the highest pile, to clear it.
    const wilds = view.hand.filter((c) => c === WILD).length;
    const high = view.builds.reduce((a, b, k) => (b.n > view.builds[a].n ? k : a), 0);
    if (wilds >= 2) return say({ type: 'play', from: 'hand', i: view.hand.indexOf(WILD), to: high });
  } else {
    const best = search(view, level === 'hard');
    if (best.first) {
      return say(best.first);
    }
  }
  if (!view.hand.length) return null;
  return say({ type: 'discard', ...discardOf(view, level, rng) });
}
