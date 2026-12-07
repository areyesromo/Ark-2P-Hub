/**
 * The computer for Property Deal (see `bot` in index.js). It sees its hand and the table.
 *   easy:   lays its properties, banks its money, and now and then charges rent or plays a
 *           Bonus Draw; it says No Deal only (sometimes) to a Set Grab.
 *   normal: also grabs full sets, swipes for the colours it's collecting, charges the best rent,
 *           collects debts, builds houses, and says No Deal to the big ones.
 *   hard:   also swaps, doubles its rent, pays without handing you the property that finishes
 *           your set, and keeps its No Deals for what really costs it.
 */
import { cardInfo, valueOf, COLOURS, COLOUR_LIST, NO_BUILD } from './property-deal-cards.js';
import { isFull, rentFor, autoPay } from './property-deal.js';

const pace = (rng) => 1300 + rng() * 1500;
const has = (hand, kind) => hand.find((id) => id.startsWith(kind));
const assets = (v, s) => v.banks[s].reduce((t, id) => t + valueOf(id), 0) + COLOUR_LIST.reduce((t, c) => t + v.props[s][c].reduce((u, id) => u + valueOf(id), 0) + v.builds[s][c].reduce((u, id) => u + valueOf(id), 0), 0);
const missing = (props, c) => COLOURS[c].size - props[c].length;

/** How much it wants a property of colour c (closer to a full set: more). */
function want(props, c) {
  if (isFull(props, c)) return 0;
  const left = missing(props, c);
  return 10 - left * 2 + (props[c].length ? 2 : 0) + COLOURS[c].value * 0.3;
}

export function propertyDealBot(view, level, rng = Math.random) {
  if (!view || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const me = view.you;
  const them = 1 - me;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.n });
  const hand = view.hand;
  const mine = view.props[me];
  const theirs = view.props[them];
  const p = view.pending;
  const noCard = has(hand, 'A:no:');
  const hard = level === 'hard';

  // Answering an action played on us.
  if (view.phase === 'respond' && p && p.to === me) {
    let worth;
    if (p.kind === 'grab') worth = 10;
    else if (p.kind === 'swipe' || p.kind === 'swap') {
      const c = p.colour;
      // Losing it breaks a set we nearly have, or finishes one of theirs.
      worth = (mine[c].length >= COLOURS[c].size - 1 ? 5 : 2) + (theirs[c] && missing(theirs, c) === 1 ? 4 : 0);
    } else {
      worth = Math.min(p.amount, assets(view, me));
      // Hard: a payment the bank covers isn't worth a No Deal; one that costs properties is.
      if (hard) worth = view.banks[me].reduce((t, id) => t + valueOf(id), 0) >= p.amount ? Math.min(worth, 3) : worth + 2;
    }
    const threshold = level === 'easy' ? 99 : 5;
    if (noCard && (worth >= threshold || (level === 'easy' && p.kind === 'grab' && rng() < 0.5))) return say({ type: 'no' });
    if (p.kind === 'rent' || p.kind === 'debt' || p.kind === 'party') {
      let pay = autoPay(view.banks[me], mine, view.builds[me], p.amount);
      if (hard) {
        // Don't hand over the card that finishes one of their sets, if something else will do.
        const harmful = (id) => {
          const c = COLOUR_LIST.find((col) => mine[col].includes(id));
          return c && missing(theirs, c) === 1;
        };
        if (pay.some(harmful)) {
          const others = autoPay(view.banks[me], Object.fromEntries(COLOUR_LIST.map((c) => [c, mine[c].filter((id) => !harmful(id))])), view.builds[me], p.amount);
          const sum = others.reduce((t, id) => t + valueOf(id), 0);
          if (sum >= p.amount) pay = others;
        }
      }
      return say({ type: 'pay', cards: pay });
    }
    return say({ type: 'accept' });
  }
  // Our action was refused with a No Deal: answer it with ours?
  if (view.phase === 'counter' && p && p.from === me) {
    const big = p.kind === 'grab' || (p.amount || 0) >= (hard ? 4 : 6) || (p.kind !== 'debt' && p.kind !== 'party' && p.kind !== 'rent' && hard);
    return say(noCard && level !== 'easy' && big ? { type: 'no' } : { type: 'accept' });
  }
  if (view.turn !== me) return null;
  if (view.phase === 'discard') {
    const extra = hand.length - 7;
    const keep = (id) => (id.startsWith('A:no:') ? 10 : cardInfo(id).type === 'wild' || cardInfo(id).type === 'prop' ? 8 : valueOf(id));
    return say({ type: 'discard', cards: hand.slice().sort((a, b) => keep(a) - keep(b)).slice(0, extra) });
  }
  if (view.phase !== 'play') return null;

  const end = say({ type: 'end' });
  const theyHave = assets(view, them);

  // 1. Properties: into the colour we're closest to finishing.
  for (const id of hand) {
    const info = cardInfo(id);
    if (info.type !== 'prop' && info.type !== 'wild') continue;
    let colours = info.colours;
    if (info.any) colours = colours.filter((c) => mine[c].length && !isFull(mine, c));
    if (!colours.length) continue;
    const c = colours.reduce((a, b) => (want(mine, b) > want(mine, a) ? b : a));
    return say({ type: 'property', card: id, colour: c });
  }
  // 2. Set Grab.
  const grab = has(hand, 'A:grab:');
  const theirFull = COLOUR_LIST.filter((c) => isFull(theirs, c));
  if (grab && theirFull.length && (level !== 'easy' || rng() < 0.5)) {
    const c = theirFull.reduce((a, b) => (theirs[b].length * COLOURS[b].value > theirs[a].length * COLOURS[a].value ? b : a));
    return say({ type: 'action', card: grab, colour: c });
  }
  if (level !== 'easy') {
    // 3. Swipe and Swap: for the colour we want most (Hard: or the one they nearly have).
    const loose = COLOUR_LIST.filter((c) => !isFull(theirs, c)).flatMap((c) => theirs[c].map((id) => ({ id, c })));
    const score = ({ c }) => want(mine, c) + (hard && missing(theirs, c) === 1 ? 2 : 0);
    const swipe = has(hand, 'A:swipe:');
    if (swipe && loose.length) {
      const t = loose.reduce((a, b) => (score(b) > score(a) ? b : a));
      return say({ type: 'action', card: swipe, target: t.id });
    }
    const swap = has(hand, 'A:swap:');
    const myLoose = COLOUR_LIST.filter((c) => !isFull(mine, c)).flatMap((c) => mine[c].map((id) => ({ id, c })));
    if (hard && swap && loose.length && myLoose.length) {
      const t = loose.reduce((a, b) => (score(b) > score(a) ? b : a));
      const g = myLoose.reduce((a, b) => (want(mine, b.c) < want(mine, a.c) ? b : a));
      if (t.c !== g.c && score(t) > want(mine, g.c) + 1) return say({ type: 'action', card: swap, target: t.id, give: g.id });
    }
  }
  // 4. Rent: the best colour we can charge for (Hard doubles a good one).
  if (theyHave > 0) {
    let best = null;
    for (const id of hand) {
      const info = cardInfo(id);
      if (info.type !== 'rent') continue;
      for (const c of info.colours) {
        const amt = mine[c].length ? rentFor(mine, view.builds[me], c) : 0;
        if (amt && (!best || amt > best.amt)) best = { id, c, amt };
      }
    }
    if (best && (level !== 'easy' || rng() < 0.5)) {
      const dbl = has(hand, 'A:double:');
      const double = hard && dbl && view.plays >= 2 && best.amt >= 3 ? dbl : undefined;
      if (best.amt >= 2 || level === 'easy' || view.plays === 1) return say({ type: 'rent', card: best.id, colour: best.c, ...(double ? { double } : {}) });
    }
    if (level !== 'easy') {
      const debt = has(hand, 'A:debt:');
      if (debt) return say({ type: 'action', card: debt });
      const party = has(hand, 'A:party:');
      if (party) return say({ type: 'action', card: party });
    }
  }
  // 5. Houses and hotels.
  if (level !== 'easy') {
    for (const kind of ['house', 'hotel']) {
      const b = has(hand, 'A:' + kind + ':');
      if (!b) continue;
      const c = COLOUR_LIST.find((col) => isFull(mine, col) && !NO_BUILD.has(col) && (kind === 'house' ? !view.builds[me][col].some((x) => x.startsWith('A:house')) : view.builds[me][col].some((x) => x.startsWith('A:house')) && !view.builds[me][col].some((x) => x.startsWith('A:hotel'))));
      if (c) return say({ type: 'build', card: b, colour: c });
    }
  }
  // 6. Bonus Draw, then money into the bank.
  const bonus = has(hand, 'A:bonus:');
  if (bonus) return say({ type: 'action', card: bonus });
  const money = hand.filter((id) => id[0] === 'M').sort((a, b) => valueOf(b) - valueOf(a));
  if (money.length) return say({ type: 'bank', card: money[0] });
  // Spare action cards go in the bank when the bank is thin (never a No Deal, from Normal up).
  const bankTotal = view.banks[me].reduce((t, id) => t + valueOf(id), 0);
  if (bankTotal < (hard ? 6 : 4) || hand.length > 7) {
    const spare = hand.filter((id) => id[0] === 'A' || id[0] === 'R').filter((id) => level === 'easy' || !id.startsWith('A:no:')).sort((a, b) => valueOf(b) - valueOf(a));
    if (spare.length) return say({ type: 'bank', card: spare[0] });
  }
  return end;
}
