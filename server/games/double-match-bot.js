/**
 * The computer for Double Match (see `bot` in index.js). It sees its hand and the row.
 *   easy:   matches the first card in the row it can, one card at a time, and doesn't look for colour.
 *   normal: works out the best set of matches for the whole row: the most cards shed, colour bonuses,
 *           and wilds kept unless they're needed.
 *   hard:   the same, but it knows a colour match is worth a card more (the bonus card goes too),
 *           and a double colour match nearly three (you draw one too); and it holds on to its wilds harder.
 */
import { fits, colourBonus, isWild, numOf } from './double-match.js';

const pace = (rng) => 800 + rng() * 1000;

export function doubleMatchBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.n + ':' + view.step + ':' + view.hand.length });
  const hand = view.hand;
  const easy = level === 'easy';
  const hard = level === 'hard';

  // Into the row: a high card (the most points off its hand), never a wild if it can help it.
  const placeCard = () => {
    const order = hand.map((c, i) => i).sort((a, b) => {
      const ca = hand[a];
      const cb = hand[b];
      if (isWild(ca) !== isWild(cb)) return isWild(ca) ? 1 : -1;
      if (easy) return 0;
      return numOf(cb) - numOf(ca);
    });
    const i = easy ? order[Math.floor(rng() * Math.max(1, order.filter((k) => !isWild(hand[k])).length))] : order[0];
    return say({ type: 'place', i });
  };
  if (view.step === 'bonus') return placeCard();

  // Every way to match each open row card.
  const open = view.row.map((r, slot) => ({ r, slot })).filter((x) => !x.r.by);
  const optionsFor = (card) => {
    const out = [];
    hand.forEach((a, i) => { if (fits(card, [a])) out.push([i]); });
    for (let i = 0; i < hand.length; i++) for (let j = i + 1; j < hand.length; j++) if (fits(card, [hand[i], hand[j]])) out.push([i, j]);
    return out;
  };
  const wildCost = hard ? 12 : 4;
  const value = (card, idx) => {
    const cards = idx.map((i) => hand[i]);
    const wilds = cards.filter(isWild).length;
    const b = colourBonus(card, cards);
    return cards.length * 10 + (b === 2 ? (hard ? 28 : 16) : b === 1 ? (hard ? 13 : 7) : 0) - wilds * wildCost;
  };

  if (easy) {
    for (const { r, slot } of open) {
      const opts = optionsFor(r.card).filter((idx) => view.step !== 'drawn' || idx.includes(view.drew));
      if (opts.length) return say({ type: 'match', slot, cards: opts[Math.floor(rng() * opts.length)] });
    }
  } else {
    // The best set of matches over the open row cards (each hand card used once).
    const per = open.map(({ r, slot }) => ({ slot, opts: optionsFor(r.card).filter((idx) => view.step !== 'drawn' || idx.includes(view.drew)).map((idx) => ({ idx, v: value(r.card, idx) })).sort((a, b) => b.v - a.v).slice(0, 10) }));
    let best = { v: 0, first: null };
    const search = (k, used, v, first) => {
      if (k === per.length) {
        const out = used.size === hand.length ? 1000 : 0; // emptying the hand wins it
        if (v + out > best.v) best = { v: v + out, first };
        return;
      }
      search(k + 1, used, v, first);
      for (const o of per[k].opts) {
        if (o.idx.some((i) => used.has(i)) || o.v <= 0) continue;
        const next = new Set(used);
        o.idx.forEach((i) => next.add(i));
        search(k + 1, next, v + o.v, first || { slot: per[k].slot, cards: o.idx });
      }
    };
    search(0, new Set(), 0, null);
    if (best.first) return say({ type: 'match', ...best.first });
  }

  if (view.step === 'drawn') return placeCard();
  if (view.matched) return say({ type: 'done' });
  return say({ type: 'draw' });
}
