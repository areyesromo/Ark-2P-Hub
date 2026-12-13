/**
 * The computer for Train Routes (see `bot` in index.js). It plans the cheapest line for each of its
 * tickets over the routes still open (or its own), claims the routes on those lines when it holds
 * the cards, and otherwise draws the colours it needs. With its tickets done it takes more, or
 * spends its trains on long routes for points.
 *   easy:   keeps whatever tickets come first, and often claims any route it can pay for;
 *   normal: keeps tickets that look doable and plans a line for each; it grabs a face-up wild (a
 *           whole draw) and now and then draws blind when the colour it wants is face up;
 *   hard:   plans its lines together so they share track, takes the cards it needs, watches your
 *           trains for the end and spends its own before then.
 */
import { ROUTES, COLOURS } from './train-routes-map.js';
import { payment } from './train-routes.js';

const WILD = 'wild';

/** The cheapest line between two towns: the open routes it uses (its own are free), or null. */
export function plan(view, a, b, extraMine = []) {
  const me = view.you;
  const mineSet = new Set(extraMine);
  const dist = { [a]: 0 };
  const via = {};
  const todo = new Set(Object.keys(view.cities));
  while (todo.size) {
    let u = null;
    for (const c of todo) if (dist[c] !== undefined && (u === null || dist[c] < dist[u])) u = c;
    if (u === null) return null;
    todo.delete(u);
    if (u === b) break;
    ROUTES.forEach(([p, q, len], r) => {
      const v = p === u ? q : q === u ? p : null;
      if (!v || !todo.has(v)) return;
      const o = view.owner[r];
      if (o !== null && o !== me) return;
      const cost = o === me || mineSet.has(r) ? 0 : len + 0.5;
      if (dist[v] === undefined || dist[u] + cost < dist[v]) { dist[v] = dist[u] + cost; via[v] = r; }
    });
  }
  if (dist[b] === undefined) return null;
  const routes = [];
  for (let c = b; c !== a; ) {
    const r = via[c];
    if (view.owner[r] !== me) routes.push(r);
    c = ROUTES[r][0] === c ? ROUTES[r][1] : ROUTES[r][0];
  }
  return routes;
}

/** The trains still needed for a set of tickets, planned together (lines that share routes share them). */
function cost(view, tickets, together = true) {
  const chosen = new Set();
  let ok = true;
  for (const t of tickets) {
    const p = plan(view, t.a, t.b, together ? [...chosen] : []);
    if (!p) { ok = false; continue; }
    p.forEach((r) => chosen.add(r));
  }
  let trains = 0;
  for (const r of chosen) trains += ROUTES[r][2];
  return { trains, ok, routes: chosen };
}

function choose(view, level, rng) {
  const offer = view.offer;
  const need = Math.min(view.need, offer.length);
  if (level === 'easy') return offer.map((t, i) => i < need);
  const held = (view.tickets || []).filter((t) => !t.done);
  let best = null;
  for (let mask = 1; mask < 1 << offer.length; mask++) {
    const pick = offer.filter((t, i) => mask & (1 << i));
    if (pick.length < need) continue;
    const c = cost(view, held.concat(pick));
    const pts = pick.reduce((a, t) => a + t.pts, 0);
    const room = view.trains[view.you] * (level === 'hard' ? 0.85 : 0.75);
    // Points for the tickets, less a lot if the lines won't fit in the trains left.
    const v = (c.ok ? pts : -pts) - Math.max(0, c.trains - room) * (level === 'hard' ? 3 : 2) - (level === 'normal' ? pick.length * 1.5 : 0);
    if (!best || v > best.v + rng() * 0.01) best = { v, mask };
  }
  return offer.map((t, i) => !!(best.mask & (1 << i)));
}

/** The best way this hand pays for a route (the colour that leaves most wilds), or null. */
function payFor(hand, r) {
  if (ROUTES[r][3] !== 'grey') return payment(hand, r) ? { colour: undefined } : null;
  let best = null;
  for (const c of COLOURS.concat([WILD])) {
    const p = payment(hand, r, c);
    if (p && (!best || p.wilds < best.wilds)) best = { colour: c, wilds: p.wilds };
  }
  return best;
}

export function trainRoutesBot(view, level, rng = Math.random) {
  if (!view || !['easy', 'normal', 'hard'].includes(level)) return null;
  if ((view.phase === 'tickets' || view.phase === 'keep') && view.offer) return { type: 'keep', keep: choose(view, level, rng) };
  if (view.phase !== 'play' || view.turn !== view.you) return null;
  const me = view.you;
  const hand = view.hand;
  const open = (view.tickets || []).filter((t) => !t.done);
  const wanted = cost(view, open, level === 'hard').routes;
  const affordable = (r) => view.owner[r] === null && ROUTES[r][2] <= view.trains[me] && payFor(hand, r);
  const draw = () => {
    // The colours its planned routes still need, most first.
    const need = {};
    for (const r of wanted) {
      const c = ROUTES[r][3];
      if (c !== 'grey') need[c] = (need[c] || 0) + Math.max(0, ROUTES[r][2] - (hand[c] || 0));
    }
    const order = Object.keys(need).filter((c) => need[c] > 0).sort((p, q) => need[q] - need[p]);
    // (Normal sometimes just takes its chances on the deck.)
    const look = level === 'hard' || rng() < 0.7;
    for (const c of look ? order : []) {
      const i = view.market.indexOf(c);
      if (i >= 0) return { type: 'draw', i };
    }
    const wild = view.market.indexOf(WILD);
    if (wild >= 0 && view.drawn === 0 && level === 'normal' && order.length) return { type: 'draw', i: wild };
    if (view.deckLeft > 0) return { type: 'draw', i: -1 };
    const any = view.market.findIndex((c) => c !== WILD || view.drawn === 0);
    return any >= 0 ? { type: 'draw', i: any } : null;
  };
  if (view.drawn > 0) return draw();
  // The end is near: someone's nearly out of trains (Hard watches theirs too).
  const ending = view.lastTurns !== null || view.trains[me] <= 6 || (level === 'hard' && view.trains[1 - me] <= 7);
  // Claim a planned route it can pay for: the longest (hard: the one with fewest ways round first).
  const ready = [...wanted].filter(affordable);
  if (level === 'easy' && rng() < 0.35) {
    const any = ROUTES.map((x, r) => r).filter(affordable);
    if (any.length) {
      const r = any[Math.floor(rng() * any.length)];
      return { type: 'claim', route: r, colour: payFor(hand, r).colour };
    }
  }
  if (ready.length) {
    ready.sort((p, q) => ROUTES[q][2] - ROUTES[p][2]);
    const r = ready[0];
    return { type: 'claim', route: r, colour: payFor(hand, r).colour };
  }
  if (!open.length || ending) {
    // Tickets done: more tickets while there's time, else points from long routes.
    if (!ending && level !== 'easy' && view.ticketsLeft > 0 && view.trains[me] >= (level === 'hard' ? 18 : 14)) return { type: 'tickets' };
    const any = ROUTES.map((x, r) => r).filter(affordable).sort((p, q) => ROUTES[q][2] - ROUTES[p][2]);
    const min = ending ? 1 : 3;
    if (any.length && ROUTES[any[0]][2] >= min) return { type: 'claim', route: any[0], colour: payFor(hand, any[0]).colour };
  }
  return draw() || { type: 'tickets' };
}
