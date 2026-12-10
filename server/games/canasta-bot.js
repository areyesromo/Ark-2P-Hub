/**
 * The computer for Canasta (see `bot` in index.js). It sees its hand and the table.
 *   easy:   takes the pile only now and then, melds three of a kind, and throws away any card.
 *   normal: takes the pile when it can, opens with wilds if it must, adds its wilds to finish
 *           canastas, and won't throw you a card for a meld you have.
 *   hard:   the same, but it leaves a small pile alone (mostly cards it doesn't want), throws a black
 *           3 to stop you taking a big one, throws safe cards (the rank you just threw), and lays
 *           everything down once it can go out.
 */
import { isWild, isBlack3, rankOf, value, meldOk, CANASTA, WILD_MAX, NEED_CANASTAS } from './canasta.js';

const pace = (rng) => 900 + rng() * 1100;

export function canastaBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const me = view.you;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.n + ':' + view.step + ':' + view.hand.length });
  const easy = level === 'easy';
  const hard = level === 'hard';
  const hand = view.hand;
  const mine = view.melds[me];
  const theirs = view.melds[1 - me];
  const opened = view.opened[me];
  const need = view.need[me];
  const sum = (cards) => cards.reduce((t, c) => t + value(c), 0);
  // Hand indices by rank (natural cards), and the wilds.
  const byRank = new Map();
  const wilds = [];
  hand.forEach((c, i) => {
    if (isWild(c)) wilds.push(i);
    else if (!isBlack3(c)) {
      const r = rankOf(c);
      if (!byRank.has(r)) byRank.set(r, []);
      byRank.get(r).push(i);
    }
  });
  const meldOf = (r) => mine.find((m) => m.rank === r);
  const canastas = view.canastas[me];

  if (view.step === 'draw') {
    const top = view.top;
    if (top && !isWild(top) && !isBlack3(top) && (!easy || (view.pileSize >= 4 && rng() < 0.5))) {
      const r = rankOf(top);
      const nat = byRank.get(r) || [];
      const frozen = view.frozen || !opened;
      let cards = null;
      if (!frozen && meldOf(r)) cards = [];
      else if (nat.length >= 2) cards = nat.slice();
      else if (!frozen && nat.length === 1 && wilds.length && view.pileSize >= 5) cards = [nat[0], wilds[0]];
      if (cards && cards.length && meldOf(r) && !meldOk(r, [...meldOf(r).cards, top, ...cards.map((i) => hand[i])])) cards = null;
      if (cards && !opened && sum([top, ...cards.map((i) => hand[i])]) < need) cards = null;
      const worth = view.pileSize >= (hard ? 5 : 2); // (a small pile is mostly cards it doesn't want)
      if (cards && worth) return say({ type: 'pile', cards });
    }
    return say({ type: 'draw' });
  }

  // Laying down. Keep two cards to throw away, unless it can go out.
  const left = hand.length;
  const keeps = (k, extraCanastas = 0) => canastas + extraCanastas >= NEED_CANASTAS || left - k >= 2;
  if (!opened) {
    const groups = [];
    let total = 0;
    let used = 0;
    const natural = [...byRank.entries()].filter(([, ix]) => ix.length >= 3).sort((a, b) => sum(b[1].map((i) => hand[i])) - sum(a[1].map((i) => hand[i])));
    for (const [, ix] of natural) {
      groups.push(ix.slice());
      total += sum(ix.map((i) => hand[i]));
      used += ix.length;
    }
    if (total < need && !easy) {
      const spare = wilds.slice();
      const pairs = [...byRank.entries()].filter(([, ix]) => ix.length === 2).sort((a, b) => value(hand[b[1][0]]) - value(hand[a[1][0]]));
      for (const [, ix] of pairs) {
        if (total >= need || !spare.length) break;
        const w = spare.shift();
        groups.push([...ix, w]);
        total += sum(ix.map((i) => hand[i])) + value(hand[w]);
        used += 3;
      }
    }
    if (groups.length && total >= need && keeps(used)) return say({ type: 'meld', groups });
  } else {
    // New melds of three or more natural cards.
    const fresh = [...byRank.entries()].filter(([r, ix]) => ix.length >= 3 && !meldOf(r)).map(([, ix]) => ix);
    if (fresh.length) {
      const groups = [];
      let used = 0;
      for (const ix of fresh) {
        if (!keeps(used + ix.length)) break;
        groups.push(ix);
        used += ix.length;
      }
      if (groups.length) return say({ type: 'meld', groups });
    }
    // Natural cards onto its melds.
    for (const [r, ix] of byRank) {
      const m = meldOf(r);
      if (!m) continue;
      const grows = !(m.cards.length >= CANASTA) && m.cards.length + ix.length >= CANASTA ? 1 : 0;
      const take = keeps(ix.length, grows) ? ix : ix.slice(0, Math.max(0, left - 2));
      if (take.length) return say({ type: 'add', rank: r, cards: take });
    }
    // Wilds to finish a canasta.
    if (!easy && wilds.length) {
      for (const m of mine) {
        const w = m.cards.filter(isWild).length;
        const short = CANASTA - m.cards.length;
        if (short > 0 && short <= wilds.length && w + short <= WILD_MAX && keeps(short, 1)) return say({ type: 'add', rank: m.rank, cards: wilds.slice(0, short) });
      }
    }
    // A pair and a wild make a new meld (Hard, when it can go out: everything goes down).
    if (!easy && wilds.length && (hard ? true : wilds.length >= 2)) {
      for (const [r, ix] of byRank) {
        if (ix.length === 2 && !meldOf(r) && keeps(3)) return say({ type: 'meld', groups: [[...ix, wilds[0]]] });
      }
    }
    if (hard && canastas >= NEED_CANASTAS && wilds.length) {
      const m = mine.find((x) => x.cards.filter(isWild).length < WILD_MAX);
      if (m) return say({ type: 'add', rank: m.rank, cards: [wilds[0]] });
    }
  }

  // Throwing away.
  if (hand.length === 1) return say({ type: 'discard', i: 0 });
  const options = hand.map((c, i) => i).filter((i) => !isWild(hand[i]));
  if (!options.length) return say({ type: 'discard', i: 0 });
  if (easy) return say({ type: 'discard', i: options[Math.floor(rng() * options.length)] });
  const theirRanks = new Set(theirs.map((m) => m.rank));
  const score = (i) => {
    const c = hand[i];
    if (isBlack3(c)) return hard && view.pileSize >= 4 ? -100 : -20;
    const r = rankOf(c);
    let v = (byRank.get(r) || []).length * 30 + value(c);
    if (meldOf(r)) v += 60;
    if (theirRanks.has(r) && !view.frozen) v += 80;
    if (hard && view.top && rankOf(view.top) === r) v -= 25; // you just threw it: you're not keeping them
    return v;
  };
  options.sort((a, b) => score(a) - score(b));
  return say({ type: 'discard', i: options[0] });
}
