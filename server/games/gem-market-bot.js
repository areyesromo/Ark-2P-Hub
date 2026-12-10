/**
 * The computer for Gem Market (see `bot` in index.js). It sees the table, both players' chips and
 * cards, and its own hand.
 *   easy:   buys whatever it can afford, best points first, and otherwise takes chips towards a card
 *           it picked at random; it only reserves when there's nothing else to do.
 *   normal: values a card by its points, how much its gem saves on the cards about and the patrons
 *           it leads to, aims at the best one for the turns it'd take, and takes the chips for it
 *           (two of a colour when that's all it needs); it reserves a card it can't reach with chips.
 *   hard:   weighs points higher and a gem's discount lower the more gems it owns, takes chips for
 *           its next best cards too, reserves the card you're about to buy when it's worth points to
 *           you, and at the end buys whatever gets it past you.
 */
import { CARDS, PATRONS, COLOURS, GOLD, MAX_CHIPS, MAX_RESERVED, priceFor } from './gem-market.js';

const pace = (rng) => 1100 + rng() * 1300;
const count = (o) => Object.values(o).reduce((t, n) => t + n, 0);

export function gemMarketBot(view, level, rng = Math.random) {
  if (!view || view.turn !== view.you || (view.phase !== 'play' && view.phase !== 'return') || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.n + ':' + view.phase });
  const me = view.you;
  const o = 1 - me;
  const p = view.seats[me];
  const them = view.seats[o];
  const easy = level === 'easy';
  const hard = level === 'hard';

  // Every card it could aim at: on the table, or in its hand.
  const options = [];
  view.rows.forEach((row, tier) => row.forEach((id, slot) => options.push({ id, where: { tier, slot } })));
  p.reserved.forEach((id, k) => { if (id !== null) options.push({ id, where: { reserved: k } }); });

  /** What a card's gem is worth to player q: the cards about that cost that colour, and patrons. */
  const gemWorth = (col, q) => {
    let v = 0.4;
    for (const x of options) v += Math.min(1, (CARDS[x.id].cost[col] || 0) / 4) * 0.12;
    for (const id of view.patrons) {
      const need = PATRONS[id].need[col];
      if (need && q.gems[col] < need) {
        const left = Object.entries(PATRONS[id].need).reduce((t, [c, n]) => t + Math.max(0, n - q.gems[c]), 0);
        v += 3 / Math.max(2, left);
      }
    }
    return v;
  };
  // Hard: a gem's discount matters less once it owns plenty (points matter more towards the end).
  const owned = (q) => COLOURS.reduce((t, c) => t + q.gems[c], 0);
  const value = (id, q) => (hard ? 1.5 : 1) * CARDS[id].points + gemWorth(CARDS[id].colour, q) * (hard ? Math.max(0.15, 1 - owned(q) / 20) : 1);
  /** The chips still missing for card id (after its cards' gems, chips and gold). */
  const missing = (id, q) => {
    const c = CARDS[id];
    const need = {};
    let total = 0;
    for (const [col, n] of Object.entries(c.cost)) {
      const m = Math.max(0, n - q.gems[col] - q.chips[col]);
      if (m) need[col] = m;
      total += m;
    }
    return { need, short: Math.max(0, total - q.chips[GOLD]) };
  };

  // Giving chips back: the colours its aims need least.
  if (view.phase === 'return') {
    const want = {};
    for (const x of options) for (const [c, n] of Object.entries(missing(x.id, p).need)) want[c] = (want[c] || 0) + n * (value(x.id, p) + 1);
    const left = { ...p.chips };
    const out = [];
    for (let k = count(p.chips) - MAX_CHIPS; k > 0; k--) {
      const c = COLOURS.filter((x) => left[x] > 0).sort((a, b) => (want[a] || 0) - (want[b] || 0) || left[b] - left[a])[0] || GOLD;
      left[c]--;
      out.push(c);
    }
    return say({ type: 'return', gems: out });
  }

  const buyMove = (x) => ({ type: 'buy', ...x.where });
  const affordable = options.filter((x) => priceFor(p, CARDS[x.id]));

  // Hard, near the end: a buy that takes it past you (or keeps it ahead once you've reached the target).
  if (hard && affordable.length) {
    const finishing = affordable.filter((x) => p.points + CARDS[x.id].points >= view.target && p.points + CARDS[x.id].points > them.points);
    if (finishing.length) return say(buyMove(finishing.sort((a, b) => CARDS[b.id].points - CARDS[a.id].points)[0]));
  }

  if (affordable.length) {
    let best = null;
    for (const x of affordable) {
      const pr = priceFor(p, CARDS[x.id]);
      // Gold spent is gold gone; Easy only looks at points, give or take.
      const v = easy ? CARDS[x.id].points + rng() * 1.5 : value(x.id, p) - pr.gold * 0.3 - count(pr.pay) * 0.05;
      if (!best || v > best.v) best = { x, v };
    }
    // Normal and Hard skip a poor buy when a far better card is a turn away.
    if (easy || best.v > 0.8 || p.cards.length < 3) return say(buyMove(best.x));
  }

  // Hard: the card you're about to buy, if it's worth points to you, goes into its hand.
  if (hard && p.reserved.length < MAX_RESERVED) {
    const yours = [];
    view.rows.forEach((row, tier) => row.forEach((id, slot) => {
      if (priceFor(them, CARDS[id]) && (CARDS[id].points >= 3 || them.points + CARDS[id].points >= view.target)) yours.push({ id, tier, slot });
    }));
    if (yours.length) {
      const y = yours.sort((a, b) => CARDS[b.id].points - CARDS[a.id].points)[0];
      return say({ type: 'reserve', tier: y.tier, slot: y.slot });
    }
  }

  // Pick a card to aim at: the best value for the turns it'd take.
  let aim = null;
  if (easy) aim = options[Math.floor(rng() * options.length)];
  else {
    let bestV = -Infinity;
    for (const x of options) {
      const turns = Math.ceil(missing(x.id, p).short / 3);
      const v = value(x.id, p) / (1 + turns) + (x.where.reserved !== undefined ? 0.2 : 0);
      if (v > bestV) { bestV = v; aim = x; }
    }
  }

  // Chips for it: its missing colours first, then the next best cards' colours.
  const want = {};
  const add = (id, w) => { for (const [c, n] of Object.entries(missing(id, p).need)) want[c] = (want[c] || 0) + n * w; };
  if (aim) add(aim.id, 10);
  if (hard) for (const x of options) add(x.id, value(x.id, p) / 4); // (the next best cards' colours too)
  const room = MAX_CHIPS - count(p.chips);
  const avail = COLOURS.filter((c) => view.supply[c] > 0);
  const order = avail.slice().sort((a, b) => (want[b] || 0) - (want[a] || 0) || rng() - 0.5);
  const aimNeed = aim ? missing(aim.id, p).need : {};
  const aimCols = Object.keys(aimNeed);
  // Two of a colour, when that's the only one it still needs and there are four.
  if (!easy && aimCols.length === 1 && aimNeed[aimCols[0]] >= 2 && view.supply[aimCols[0]] >= 4 && room >= 1) {
    return say({ type: 'take', gems: [aimCols[0], aimCols[0]] });
  }
  const useful = order.filter((c) => (want[c] || 0) > 0);
  // Nothing useful to take, or no room: reserve the aim for the gold (Normal and Hard).
  const canReserve = p.reserved.length < MAX_RESERVED && aim && aim.where.reserved === undefined;
  if (!easy && canReserve && (useful.length === 0 || room <= 0 || (aimCols.length && aimCols.every((c) => !view.supply[c])))) {
    return say({ type: 'reserve', tier: aim.where.tier, slot: aim.where.slot });
  }
  const gems = order.slice(0, 3);
  if (gems.length) return say({ type: 'take', gems });
  if (canReserve) return say({ type: 'reserve', tier: aim.where.tier, slot: aim.where.slot });
  if (affordable.length) return say(buyMove(affordable[0]));
  return say({ type: 'pass' });
}
