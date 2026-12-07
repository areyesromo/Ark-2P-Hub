/**
 * The computer for Market Trade (see `bot` in index.js). It sees its hand, its herd, the market and
 * the token piles, and weighs each move by the coins it earns now, what its hand could sell for
 * later, its herd, and (Normal and Hard) what it leaves in the market for you.
 *   easy:   grabs the dearest good in sight or the camels, and sells a set as soon as it has one.
 *   normal: weighs every take, camel grab, sale and small swap; minds what it leaves you.
 *   hard:   also swaps three or more cards at once, holds out for the bigger bonuses while the
 *           good's tokens last, and races for the camel bonus and the end of the round when ahead.
 */
import { GOODS, PRECIOUS, HAND_MAX, BONUS, CAMEL_BONUS, checkMove } from './market-trade.js';

const pace = (rng) => 1400 + rng() * 1800;
const count = (list, kind) => list.filter((c) => c === kind).length;
const mean = (a) => a.reduce((t, x) => t + x, 0) / a.length;
const BONUS_AVG = { 3: mean(BONUS[3]), 4: mean(BONUS[4]), 5: mean(BONUS[5]) };

/** Every move worth looking at (swaps limited for the lower levels). */
function moves(view, big) {
  const { market, hand } = view;
  const herd = view.herds[view.you];
  const out = [];
  const seen = new Set();
  market.forEach((c, at) => {
    if (c !== 'camel' && !seen.has(c)) { seen.add(c); out.push({ type: 'take', at }); }
  });
  if (market.includes('camel')) out.push({ type: 'camels' });
  for (const g of GOODS) {
    const n = count(hand, g);
    for (let k = PRECIOUS.has(g) ? 2 : 1; k <= n; k++) if (k === n || big) out.push({ type: 'sell', good: g, count: k });
  }
  // Swaps: pairs (and, for Hard, threes) of market goods, paid with camels and our least useful cards.
  const goods = market.map((c, i) => [c, i]).filter(([c]) => c !== 'camel');
  const sets = [];
  for (let a = 0; a < goods.length; a++) {
    for (let b = a + 1; b < goods.length; b++) {
      sets.push([goods[a], goods[b]]);
      if (big) for (let c = b + 1; c < goods.length; c++) sets.push([goods[a], goods[b], goods[c]]);
    }
  }
  for (const set of sets) {
    const take = set.map(([, i]) => i);
    const kinds = new Set(set.map(([c]) => c));
    const spare = hand.filter((g) => !kinds.has(g));
    for (let camels = 0; camels <= Math.min(herd, take.length); camels++) {
      const need = take.length - camels;
      if (spare.length < need) continue;
      // The goods we give: the ones we hold fewest of (so the sets we're building stay).
      const give = spare.slice().sort((x, y) => count(hand, x) - count(hand, y) || GOODS.indexOf(y) - GOODS.indexOf(x)).slice(0, need);
      const move = { type: 'swap', take, give, camels };
      if (checkMove(move, hand, herd, market) === null) out.push(move);
    }
  }
  return out;
}

/** What a hand could sell for, roughly, with these tokens left. */
function handWorth(hand, tokens, level) {
  let worth = 0;
  for (const g of GOODS) {
    const n = count(hand, g);
    if (!n) continue;
    const pile = tokens[g];
    let w = pile.slice(0, n).reduce((t, x) => t + x, 0);
    if (n >= 3) w += BONUS_AVG[Math.min(5, n)] * (level === 'hard' ? 0.9 : 0.6);
    if (PRECIOUS.has(g) && n === 1) w *= 0.6; // can't sell a lone one
    worth += w * (pile.length >= n ? 0.75 : 0.4);
  }
  if (hand.length >= HAND_MAX) worth -= 2;
  return worth;
}

/** What the market offers the other player: the best single good, or a camel haul. */
function offer(market, tokens) {
  let best = 0;
  for (const c of market) if (c !== 'camel' && tokens[c].length) best = Math.max(best, tokens[c][0] * 0.6);
  return Math.max(best, count(market, 'camel') * 0.8);
}

export function marketTradeBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const me = view.you;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.n });
  const { market, hand, tokens } = view;
  const herd = view.herds[me];

  if (level === 'easy') {
    // A set of two or more (or three cheap ones) sells straight away.
    for (const g of GOODS) {
      const n = count(hand, g);
      if (n >= 2 && (PRECIOUS.has(g) || n >= 3 || hand.length >= 6) && tokens[g].length) return say({ type: 'sell', good: g, count: n });
    }
    const camels = count(market, 'camel');
    if (camels >= 3 || (camels && hand.length >= HAND_MAX)) return say({ type: 'camels' });
    if (hand.length < HAND_MAX) {
      let at = -1;
      market.forEach((c, i) => {
        if (c !== 'camel' && tokens[c].length && (at < 0 || tokens[c][0] + rng() * 2 > tokens[market[at]][0])) at = i;
      });
      if (at >= 0) return say({ type: 'take', at });
    }
    if (camels) return say({ type: 'camels' });
    let best = null;
    for (const g of GOODS) {
      const n = count(hand, g);
      if (n >= (PRECIOUS.has(g) ? 2 : 1) && (!best || n > best[1])) best = [g, n];
    }
    if (best) return say({ type: 'sell', good: best[0], count: best[1] });
    return say({ type: 'take', at: market.findIndex((c) => c !== 'camel') });
  }

  const hard = level === 'hard';
  const lead = view.coins[me] - view.coins[1 - me];
  const herdGap = herd - view.herds[1 - me];
  const nearEnd = view.deck <= 6 || GOODS.filter((g) => !tokens[g].length).length >= 2;
  const score = (m) => {
    let h = hand.slice();
    let mk = market.slice();
    let myHerd = herd;
    let now = 0;
    const toks = { ...tokens };
    if (m.type === 'take') { h.push(mk[m.at]); mk.splice(m.at, 1); }
    else if (m.type === 'camels') { myHerd += count(mk, 'camel'); mk = mk.filter((c) => c !== 'camel'); }
    else if (m.type === 'swap') {
      const took = m.take.map((i) => mk[i]);
      mk = mk.filter((_, i) => !m.take.includes(i));
      for (const g of m.give) h.splice(h.indexOf(g), 1);
      h.push(...took);
      myHerd -= m.camels;
      mk.push(...m.give, ...new Array(m.camels).fill('camel'));
    } else {
      const got = tokens[m.good].slice(0, m.count);
      now += got.reduce((t, x) => t + x, 0);
      if (m.count >= 3) now += BONUS_AVG[Math.min(5, m.count)];
      for (let i = 0; i < m.count; i++) h.splice(h.indexOf(m.good), 1);
      toks[m.good] = tokens[m.good].slice(m.count);
      // Hard: the pile is shrinking; sell before the other gets the good tokens.
      if (hard && tokens[m.good].length <= m.count + 1) now += 1.5;
    }
    let v = now + handWorth(h, toks, level);
    // Camels: spare cards for swaps, and the herd bonus.
    const gapAfter = myHerd - view.herds[1 - me];
    v += Math.min(myHerd, 5) * 0.5 + (gapAfter > 0 ? CAMEL_BONUS * (hard && nearEnd ? 0.8 : 0.3) : 0);
    // What we leave behind (new cards come from the deck: unknown).
    const left = offer(mk, toks);
    v -= left * (hard ? 1 : 0.6);
    // Hard: ahead near the end, a sale that empties a third pile ends the round.
    if (hard && m.type === 'sell' && !toks[m.good].length && GOODS.filter((g) => !toks[g].length).length >= 3) v += lead + now > 0 ? 20 : -20;
    if (hard && herdGap < 0 && m.type === 'camels') v += 1;
    return v + rng() * 0.3;
  };
  let best = null;
  for (const m of moves(view, hard)) {
    const s = score(m);
    if (!best || s > best[0]) best = [s, m];
  }
  return say(best[1]);
}
