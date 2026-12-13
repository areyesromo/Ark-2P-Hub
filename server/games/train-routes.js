// Train Routes: claim railway routes across a made-up country to link the towns on your secret tickets.
//
// The map (train-routes-map.js) has 19 towns and 43 routes, each 1 to 6 spaces long and one colour
// (or grey, which takes any one colour). The cards: 12 of each of 8 colours and 14 rainbow wilds;
// five lie face up. You each start with 4 cards and 30 trains, and pick tickets: 3 dealt, keep at
// least 2. A ticket names two towns and is worth the shortest line between them.
// On your turn, do one thing:
//   draw 2 cards, face up or from the deck (a face-up wild is your whole draw; not as the second);
//   claim a route: pay as many cards of its colour as it is long (wilds count as any colour) and
//     put your trains on it: 1 point for 1 space, 2 for 2, 4 for 3, 7 for 4, 10 for 5, 15 for 6;
//   or draw 3 tickets and keep at least 1.
// Three wilds face up at once are swept away and five new cards dealt. When a player is down to 2
// trains or fewer, each of you has one more turn. Then every ticket you linked with your own routes
// scores its points, and every one you didn't loses them, and the longest unbroken line of routes
// scores 10 more (both, on a tie). Most points wins.
// With the timer on, a turn is 60 seconds (choosing tickets too): when it runs out you draw from the
// deck (or keep the tickets you must).
//
// Hidden: your cards and your tickets (the other player and the TV only see how many), until the end.

import { settingOf } from './options.js';
import { CITIES, COLOURS, ROUTES, TICKETS } from './train-routes-map.js';

export const TRAINS = 30;
export const POINTS = [0, 1, 2, 4, 7, 10, 15];
export const LONGEST = 10;
export const TIMING = { turnMs: 60000 };
const WILD = 'wild';

/** The towns linked by a player's routes (a list of route indices): a find for each town. */
export function linked(routes, a, b) {
  const seen = new Set([a]);
  const stack = [a];
  while (stack.length) {
    const u = stack.pop();
    if (u === b) return true;
    for (const r of routes) {
      const [p, q] = ROUTES[r];
      const v = p === u ? q : q === u ? p : null;
      if (v && !seen.has(v)) { seen.add(v); stack.push(v); }
    }
  }
  return false;
}

/** The longest unbroken line of routes (each route used once), in spaces. */
export function longestLine(routes) {
  let best = 0;
  const used = new Set();
  const walk = (u, len) => {
    if (len > best) best = len;
    for (const r of routes) {
      if (used.has(r)) continue;
      const [p, q, n] = ROUTES[r];
      const v = p === u ? q : q === u ? p : null;
      if (!v) continue;
      used.add(r);
      walk(v, len + n);
      used.delete(r);
    }
  };
  const towns = new Set(routes.flatMap((r) => [ROUTES[r][0], ROUTES[r][1]]));
  for (const t of towns) walk(t, 0);
  return best;
}

/**
 * How to pay for a route from a hand ({ colour: count }): the colour to pay in and how many wilds,
 * or null if the hand can't. For grey, `colour` picks which; a coloured route ignores it.
 */
export function payment(hand, route, colour) {
  const [, , len, rc] = ROUTES[route];
  const c = rc === 'grey' ? colour : rc;
  if (!COLOURS.includes(c) && !(rc === 'grey' && c === WILD)) return null;
  if (c === WILD) return (hand[WILD] || 0) >= len ? { colour: WILD, n: 0, wilds: len } : null;
  const n = Math.min(hand[c] || 0, len);
  const wilds = len - n;
  return (hand[WILD] || 0) >= wilds ? { colour: c, n, wilds } : null;
}

export class TrainRoutes {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.firstNext = null;
  }

  shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  start() {
    this.deck = [];
    for (const c of COLOURS) for (let i = 0; i < 12; i++) this.deck.push(c);
    for (let i = 0; i < 14; i++) this.deck.push(WILD);
    this.shuffle(this.deck);
    this.discard = [];
    this.tickets = this.shuffle(TICKETS.map((t, i) => i));
    this.hands = [{}, {}];
    for (const s of [0, 1]) for (let i = 0; i < 4; i++) this.give(s, this.deck.pop());
    this.market = [];
    this.refill();
    this.owner = ROUTES.map(() => null);
    this.trains = [TRAINS, TRAINS];
    this.points = [0, 0]; // from routes, as you go
    this.held = [[], []]; // ticket indices
    this.offer = [this.tickets.splice(-3), this.tickets.splice(-3)];
    this.need = [2, 2];
    this.turn = this.firstNext === null ? (this.rng() < 0.5 ? 0 : 1) : this.firstNext;
    this.firstNext = 1 - this.turn;
    this.drawn = 0; // cards drawn so far this turn
    this.lastTurns = null; // turns left once someone is down to 2 trains
    this.log = [];
    this.result = null;
    this.winner = null;
    this.phase = 'tickets';
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  give(slot, card) {
    if (card) this.hands[slot][card] = (this.hands[slot][card] || 0) + 1;
  }

  pull() {
    if (!this.deck.length && this.discard.length) {
      this.deck = this.shuffle(this.discard);
      this.discard = [];
    }
    return this.deck.pop() || null;
  }

  /** Fill the five face-up cards; three wilds at once are swept away (unless that's all there is). */
  refill() {
    for (let tries = 0; tries < 5; tries++) {
      while (this.market.length < 5) {
        const c = this.pull();
        if (!c) break;
        this.market.push(c);
      }
      if (this.market.filter((c) => c === WILD).length < 3 || this.deck.length + this.discard.length < 5) return;
      this.discard.push(...this.market);
      this.market = [];
    }
  }

  handSize(s) {
    return Object.values(this.hands[s]).reduce((a, n) => a + n, 0);
  }

  // ---- turns ----

  turnTimeUp() {
    if (this.phase === 'tickets') {
      for (const s of [0, 1]) if (this.offer[s]) this.keep(s, this.offer[s].map((t, i) => i < this.need[s]));
      return;
    }
    if (this.phase === 'keep') return this.keep(this.turn, this.offer[this.turn].map((t, i) => i < this.need[this.turn]));
    // Out of time: a draw from the deck (or two).
    const s = this.turn;
    for (let n = this.drawn; n < 2 && this.turn === s && this.phase === 'play'; n++) {
      if (!this.drawCard(s, -1)) break;
    }
    if (this.phase === 'play' && this.turn === s) this.endTurn();
  }

  drawCard(s, i) {
    let card;
    if (i >= 0) {
      card = this.market[i];
      if (!card || (card === WILD && this.drawn > 0)) return false;
      this.market.splice(i, 1);
      this.refill();
    } else {
      card = this.pull();
      if (!card) return false;
    }
    this.give(s, card);
    this.drawn += card === WILD && i >= 0 ? 2 : 1;
    this.note({ ev: 'draw', slot: s, card: i >= 0 ? card : null });
    if (this.drawn >= 2 || !this.canDrawMore()) this.endTurn();
    else this.ctx.update();
    return true;
  }

  /** Whether a second card can still be drawn (anything but a face-up wild). */
  canDrawMore() {
    return this.deck.length + this.discard.length > 0 || this.market.some((c) => c !== WILD);
  }

  claim(s, r, colour) {
    const pay = payment(this.hands[s], r, colour);
    const len = ROUTES[r][2];
    if (!pay || this.owner[r] !== null || this.trains[s] < len) return false;
    if (pay.n) this.hands[s][pay.colour] -= pay.n;
    if (pay.wilds) this.hands[s][WILD] -= pay.wilds;
    for (let i = 0; i < pay.n; i++) this.discard.push(pay.colour);
    for (let i = 0; i < pay.wilds; i++) this.discard.push(WILD);
    this.owner[r] = s;
    this.trains[s] -= len;
    this.points[s] += POINTS[len];
    this.note({ ev: 'claim', slot: s, route: r, pts: POINTS[len] });
    this.endTurn();
    return true;
  }

  drawTickets(s) {
    if (!this.tickets.length) return false;
    this.offer[s] = this.tickets.splice(-3);
    this.need[s] = 1;
    this.phase = 'keep';
    this.arm(TIMING.turnMs, 'turnTimeUp');
    return true;
  }

  keep(s, picks) {
    const offer = this.offer[s];
    const kept = offer.filter((t, i) => picks[i]);
    this.held[s].push(...kept);
    this.tickets.unshift(...offer.filter((t, i) => !picks[i])); // the rest go under the pile
    this.offer[s] = null;
    if (this.phase === 'tickets') {
      if (this.offer[0] || this.offer[1]) return this.ctx.update();
      this.phase = 'play';
      return this.arm(TIMING.turnMs, 'turnTimeUp');
    }
    this.note({ ev: 'tickets', slot: s, n: kept.length });
    this.phase = 'play';
    this.endTurn();
  }

  endTurn() {
    this.drawn = 0;
    if (this.lastTurns !== null) {
      this.lastTurns--;
      if (this.lastTurns <= 0) return this.endGame();
    } else if (this.trains[this.turn] <= 2) {
      this.lastTurns = 2; // one more each
    }
    this.turn = 1 - this.turn;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  endGame() {
    const routes = [0, 1].map((s) => this.owner.map((o, r) => (o === s ? r : -1)).filter((r) => r >= 0));
    const tickets = [0, 1].map((s) => this.held[s].map((t) => ({ ...TICKETS[t], id: t, done: linked(routes[s], TICKETS[t].a, TICKETS[t].b) })));
    const lines = routes.map((rs) => longestLine(rs));
    const best = Math.max(...lines);
    const bonus = lines.map((n) => (n === best && n > 0 ? LONGEST : 0));
    const ticketPts = tickets.map((ts) => ts.reduce((a, t) => a + (t.done ? t.pts : -t.pts), 0));
    const total = [0, 1].map((s) => this.points[s] + ticketPts[s] + bonus[s]);
    this.result = { routes: this.points.slice(), tickets, ticketPts, lines, bonus, total };
    this.winner = total[0] === total[1] ? null : total[0] > total[1] ? 0 : 1;
    this.phase = 'over';
    this.clearTimer();
    this.after = null;
    this.ctx.update();
  }

  note(line) {
    this.log.push(line);
    if (this.log.length > 5) this.log.shift();
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.due = null;
    if (this.clock) {
      this.due = this.ctx.now() + ms;
      this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
    }
    this.ctx.update();
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after || !this.clock) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type === 'keep' && (this.phase === 'tickets' || (this.phase === 'keep' && slot === this.turn))) {
      const offer = this.offer[slot];
      const picks = input.keep;
      if (!offer || !Array.isArray(picks) || picks.length !== offer.length || !picks.every((p) => typeof p === 'boolean')) return;
      if (picks.filter(Boolean).length < Math.min(this.need[slot], offer.length)) return;
      return this.keep(slot, picks);
    }
    if (this.phase !== 'play' || slot !== this.turn) return;
    if (input.type === 'draw') {
      const i = input.i;
      if (!Number.isInteger(i) || i < -1 || i >= this.market.length) return;
      return this.drawCard(slot, i);
    }
    if (this.drawn > 0) return; // after one card, only a second card
    if (input.type === 'claim') {
      const r = input.route;
      if (!Number.isInteger(r) || r < 0 || r >= ROUTES.length) return;
      if (input.colour !== undefined && typeof input.colour !== 'string') return;
      return this.claim(slot, r, input.colour);
    }
    if (input.type === 'tickets') return this.drawTickets(slot);
  }

  view() {
    const over = this.phase === 'over';
    return {
      phase: this.phase,
      turn: this.turn,
      drawn: this.drawn,
      market: this.market.slice(),
      deckLeft: this.deck.length + this.discard.length,
      ticketsLeft: this.tickets.length,
      owner: this.owner.slice(),
      trains: this.trains.slice(),
      points: this.points.slice(),
      handSizes: [0, 1].map((s) => this.handSize(s)),
      ticketCounts: [0, 1].map((s) => this.held[s].length),
      choosing: [0, 1].map((s) => !!this.offer[s]),
      lastTurns: this.lastTurns,
      log: this.log, // (a card drawn from the deck isn't named)
      cities: CITIES,
      routes: ROUTES,
      timed: this.clock,
      timeLeftMs: this.due ? Math.max(0, this.due - this.ctx.now()) : 0,
      result: over ? this.result : null,
      winner: this.winner,
    };
  }

  hostView() {
    return { ...this.view(), players: this.ctx.players };
  }

  playerView(slot) {
    const routes = this.owner.map((o, r) => (o === slot ? r : -1)).filter((r) => r >= 0);
    return {
      ...this.view(),
      you: slot,
      hand: { ...this.hands[slot] },
      tickets: this.held[slot].map((t) => ({ ...TICKETS[t], id: t, done: linked(routes, TICKETS[t].a, TICKETS[t].b) })),
      offer: this.offer[slot] ? this.offer[slot].map((t) => ({ ...TICKETS[t], id: t })) : null,
      need: this.need[slot],
    };
  }
}

export default {
  id: 'train-routes',
  name: 'Train Routes',
  tagline: 'Collect coloured cards, claim railway routes, link the towns on your secret tickets.',
  category: 'board',
  phoneOnly: true, // (your cards and tickets are secret)
  music: 'casual',
  create: (ctx) => new TrainRoutes(ctx),
};
