// Property Deal: be first to own three full property sets. You each start with five cards (secret,
// on your phone). Each turn draw two (five if your hand is empty) and play up to three cards: put
// money (or an action, as money) in your bank, lay a property in its colour, or play an action:
//   Rent (for a colour you own; Double Rent doubles it, as a second play), Collect Debt (5),
//   Party (2): the other player pays from their bank and properties (no change given; if they
//   can't cover it, they hand over everything they have). Bonus Draw: draw two more.
//   Swipe: take a property that isn't in a full set. Swap: trade one of yours for one of theirs
//   (neither in a full set). Set Grab: take a whole full set. House and Hotel: on a full set, more rent.
//   No Deal: cancel an action played on you (and a No Deal cancels a No Deal).
// Hold seven cards at most at the end of your turn. First to three full sets of different colours
// wins. The Cutthroat deck has more steals, debts and rent cards.
// Out of time: your turn ends (spare cards are thrown away); asked to pay, the smallest cards that
// cover it go; asked about an action, you let it happen.

import { settingOf } from './options.js';
import { buildDeck, cardInfo, valueOf, isProperty, COLOURS, COLOUR_LIST, NO_BUILD, HOUSE_RENT, HOTEL_RENT, DEBT, PARTY } from './property-deal-cards.js';

export const START_HAND = 5;
export const PLAYS = 3;
export const HAND_MAX = 7;
export const SETS_TO_WIN = 3;
export const WINS = 1;
export const TIMING = { turnMs: 60000, respondMs: 25000, roundEndMs: 8000 };

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const PAYMENT = new Set(['rent', 'debt', 'party']);

/** Is this colour pile a full set? */
export const isFull = (props, c) => (props[c] || []).length >= COLOURS[c].size;
export const fullSets = (props) => COLOUR_LIST.filter((c) => isFull(props, c));

/** The rent for one colour: by how many you have (up to a full set), plus a house and hotel. */
export function rentFor(props, builds, c) {
  const n = Math.min((props[c] || []).length, COLOURS[c].size);
  if (!n) return 0;
  const b = builds[c] || [];
  return COLOURS[c].rent[n - 1] + (isFull(props, c) ? (b.some((x) => x.startsWith('A:house')) ? HOUSE_RENT : 0) + (b.some((x) => x.startsWith('A:hotel')) ? HOTEL_RENT : 0) : 0);
}

/** The cheapest payment that covers `amount` (money first, then properties outside full sets). */
export function autoPay(bank, props, builds, amount) {
  const money = bank.slice().sort((a, b) => valueOf(a) - valueOf(b));
  const loose = COLOUR_LIST.filter((c) => !isFull(props, c)).flatMap((c) => props[c]).filter((id) => valueOf(id) > 0).sort((a, b) => valueOf(a) - valueOf(b));
  const rest = [...COLOUR_LIST.flatMap((c) => builds[c] || []), ...COLOUR_LIST.filter((c) => isFull(props, c)).flatMap((c) => props[c]).filter((id) => valueOf(id) > 0)];
  const out = [];
  let sum = 0;
  // The one card that covers it alone, if there's money like that, else the smallest first.
  const single = money.find((id) => valueOf(id) >= amount);
  if (single && money.filter((id) => valueOf(id) < amount).reduce((t, id) => t + valueOf(id), 0) < amount) return [single];
  for (const id of [...money, ...loose, ...rest]) {
    if (sum >= amount) break;
    out.push(id);
    sum += valueOf(id);
  }
  return out;
}

export class PropertyDeal {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.winsNeeded = settingOf(ctx, 'wins', WINS);
    this.deckKind = settingOf(ctx, 'deck', 'classic');
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.scores = [0, 0];
    this.round = 0;
    this.starter = 1;
    this.winner = null;
    this.newRound();
  }

  newRound() {
    this.clearTimer();
    this.round++;
    this.starter = 1 - this.starter;
    this.deck = shuffle(buildDeck(this.deckKind), this.rng);
    this.discard = [];
    this.hands = [this.deck.splice(-START_HAND), this.deck.splice(-START_HAND)];
    this.banks = [[], []];
    this.props = [{}, {}];
    this.builds = [{}, {}];
    for (const s of [0, 1]) for (const c of COLOUR_LIST) { this.props[s][c] = []; this.builds[s][c] = []; }
    this.pending = null;
    this.lastMove = null;
    this.n = 0;
    this.result = null;
    this.startTurn(this.starter);
  }

  draw(s, k) {
    for (let i = 0; i < k; i++) {
      if (!this.deck.length) {
        this.deck = shuffle(this.discard, this.rng);
        this.discard = [];
      }
      if (!this.deck.length) return;
      this.hands[s].push(this.deck.pop());
    }
  }

  startTurn(s) {
    this.turn = s;
    this.draw(s, this.hands[s].length ? 2 : 5);
    this.plays = PLAYS;
    this.phase = 'play';
    this.armClock(TIMING.turnMs);
  }

  armClock(ms) {
    this.deadline = this.clock ? this.ctx.now() + ms : null;
    this.arm(ms, 'timeUp');
  }

  timeUp() {
    if (this.phase === 'play') return this.endTurn(this.turn, true);
    if (this.phase === 'discard') return this.dropExtra(this.turn, null);
    if (this.phase === 'respond') {
      const p = this.pending;
      if (PAYMENT.has(p.kind)) return this.pay(p.to, autoPay(this.banks[p.to], this.props[p.to], this.builds[p.to], p.amount));
      return this.resolve();
    }
    if (this.phase === 'counter') return this.cancelled();
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  /** Where a property sits on the table: its colour pile (or null). */
  pileOf(s, id) {
    return COLOUR_LIST.find((c) => this.props[s][c].includes(id)) || null;
  }

  /** A pile that's no longer full sends its house and hotel to the bank. */
  tidy(s) {
    for (const c of COLOUR_LIST) {
      if (!isFull(this.props[s], c) && this.builds[s][c].length) {
        this.banks[s].push(...this.builds[s][c]);
        this.builds[s][c] = [];
      }
    }
  }

  checkWin() {
    for (const s of [this.turn, 1 - this.turn]) {
      if (fullSets(this.props[s]).length >= SETS_TO_WIN) {
        this.finish(s);
        return true;
      }
    }
    return false;
  }

  /** One play used; out of plays, the turn ends. */
  used(s, k = 1) {
    this.plays -= k;
    if (this.checkWin()) return;
    if (this.plays <= 0) return this.endTurn(s);
    this.ctx.update();
  }

  endTurn(s, late) {
    if (this.hands[s].length > HAND_MAX) {
      if (late) return this.dropExtra(s, null);
      this.phase = 'discard';
      return this.armClock(TIMING.respondMs);
    }
    this.log({ by: s, kind: 'end' });
    this.startTurn(1 - s);
  }

  /** Throw away cards down to seven (`cards`, or the least useful when time's up). */
  dropExtra(s, cards) {
    const hand = this.hands[s];
    const extra = hand.length - HAND_MAX;
    const drop = cards || hand.slice().sort((a, b) => valueOf(a) - valueOf(b)).slice(0, extra);
    for (const id of drop) hand.splice(hand.indexOf(id), 1);
    this.discard.push(...drop);
    this.log({ by: s, kind: 'discard', count: drop.length });
    this.startTurn(1 - s);
  }

  /** An action against the other player: they may answer with No Deal (or pay, or let it happen). */
  ask(s, pending) {
    this.pending = { ...pending, from: s, to: 1 - s, noes: 0 };
    this.phase = 'respond';
    this.log({ by: s, kind: 'action', action: pending.kind, colour: pending.colour, amount: pending.amount, double: pending.double });
    this.armClock(TIMING.respondMs);
  }

  /** A No Deal: the action is off, unless the other answers with one of their own. */
  sayNo(s) {
    const hand = this.hands[s];
    this.discard.push(...hand.splice(hand.findIndex((id) => id.startsWith('A:no:')), 1));
    this.pending.noes++;
    this.log({ by: s, kind: 'no' });
    this.phase = this.phase === 'respond' ? 'counter' : 'respond';
    this.armClock(TIMING.respondMs);
  }

  cancelled() {
    this.pending = null;
    this.phase = 'play';
    this.armClock(TIMING.turnMs);
    this.used(this.turn, 0);
  }

  /** Move a property from one player's table to the other's (into the same colour). */
  moveProp(from, id) {
    const c = this.pileOf(from, id);
    this.props[from][c].splice(this.props[from][c].indexOf(id), 1);
    this.props[1 - from][c].push(id);
  }

  pay(s, cards) {
    const p = this.pending;
    for (const id of cards) {
      const bi = this.banks[s].indexOf(id);
      if (bi >= 0) {
        this.banks[s].splice(bi, 1);
        this.banks[1 - s].push(id);
        continue;
      }
      const c = COLOUR_LIST.find((col) => this.builds[s][col].includes(id));
      if (c) {
        this.builds[s][c].splice(this.builds[s][c].indexOf(id), 1);
        this.banks[1 - s].push(id);
        continue;
      }
      this.moveProp(s, id);
    }
    this.tidy(s);
    this.log({ by: s, kind: 'paid', amount: cards.reduce((t, id) => t + valueOf(id), 0), cards: cards.slice(), asked: p.amount });
    this.pending = null;
    this.phase = 'play';
    this.armClock(TIMING.turnMs);
    this.used(this.turn, 0);
  }

  /** The action happens. */
  resolve() {
    const p = this.pending;
    const { from, to } = p;
    if (p.kind === 'swipe') this.moveProp(to, p.target);
    else if (p.kind === 'swap') {
      const mine = this.pileOf(from, p.give);
      const theirs = this.pileOf(to, p.target);
      if (mine && theirs) {
        this.moveProp(to, p.target);
        this.moveProp(from, p.give);
      }
    } else if (p.kind === 'grab') {
      const c = p.colour;
      this.props[from][c].push(...this.props[to][c]);
      this.props[to][c] = [];
      this.builds[from][c].push(...this.builds[to][c]);
      this.builds[to][c] = [];
    }
    this.tidy(0);
    this.tidy(1);
    this.log({ by: to, kind: 'let', action: p.kind });
    this.pending = null;
    this.phase = 'play';
    this.armClock(TIMING.turnMs);
    this.used(this.turn, 0);
  }

  finish(w) {
    this.clearTimer();
    this.deadline = null;
    this.scores[w]++;
    this.result = { winner: w };
    this.pending = null;
    if (this.scores[w] >= this.winsNeeded) {
      this.winner = w;
      this.phase = 'over';
      return this.ctx.update();
    }
    this.phase = 'roundEnd';
    this.arm(TIMING.roundEndMs, 'newRound');
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.ctx.update();
    if (!this.clock && /Up$/.test(then)) return;
    this.due = this.ctx.now() + ms;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    if (this.deadline) this.deadline += downMs;
    if (!this.clock && /Up$/.test(this.after)) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  /** May this property be taken by Swipe or Swap (it's theirs, and not in a full set)? */
  loose(s, id) {
    const c = typeof id === 'string' ? this.pileOf(s, id) : null;
    return !!c && !isFull(this.props[s], c);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    const p = this.pending;
    if (this.phase === 'respond' && slot === p.to) return this.onRespond(slot, input);
    if (this.phase === 'counter' && slot === p.from) {
      if (input.type === 'no' && this.hands[slot].some((id) => id.startsWith('A:no:'))) return this.sayNo(slot);
      if (input.type === 'accept') return this.cancelled();
      return;
    }
    if (slot !== this.turn) return;
    if (this.phase === 'discard') {
      const cards = input.cards;
      const extra = this.hands[slot].length - HAND_MAX;
      if (input.type !== 'discard' || !Array.isArray(cards) || cards.length !== extra || new Set(cards).size !== extra) return;
      if (!cards.every((id) => this.hands[slot].includes(id))) return;
      return this.dropExtra(slot, cards);
    }
    if (this.phase !== 'play') return;
    if (input.type === 'end') return this.endTurn(slot);
    const card = input.card;
    const hand = this.hands[slot];
    if (typeof card !== 'string' || !hand.includes(card) || this.plays < 1) return;
    const info = cardInfo(card);
    const take = () => {
      hand.splice(hand.indexOf(card), 1);
    };
    if (input.type === 'bank') {
      if (isProperty(card)) return;
      take();
      this.banks[slot].push(card);
      this.log({ by: slot, kind: 'bank', card });
      return this.used(slot);
    }
    if (input.type === 'property') {
      if (!isProperty(card) || !info.colours.includes(input.colour)) return;
      take();
      this.props[slot][input.colour].push(card);
      this.log({ by: slot, kind: 'property', card, colour: input.colour });
      return this.used(slot);
    }
    if (input.type === 'build' && info.type === 'action' && (info.action === 'house' || info.action === 'hotel')) {
      const c = input.colour;
      if (!COLOURS[c] || NO_BUILD.has(c) || !isFull(this.props[slot], c)) return;
      const b = this.builds[slot][c];
      const hasHouse = b.some((x) => x.startsWith('A:house'));
      if (info.action === 'house' ? hasHouse : !hasHouse || b.some((x) => x.startsWith('A:hotel'))) return;
      take();
      b.push(card);
      this.log({ by: slot, kind: 'build', card, colour: c });
      return this.used(slot);
    }
    if (input.type === 'rent' && info.type === 'rent') {
      const c = input.colour;
      if (!info.colours.includes(c) || !this.props[slot][c] || !this.props[slot][c].length) return;
      let double = null;
      if (input.double !== undefined && input.double !== null) {
        double = input.double;
        if (typeof double !== 'string' || !double.startsWith('A:double:') || !hand.includes(double) || this.plays < 2) return;
      }
      take();
      if (double) hand.splice(hand.indexOf(double), 1);
      this.discard.push(card, ...(double ? [double] : []));
      this.plays -= double ? 2 : 1;
      return this.ask(slot, { kind: 'rent', colour: c, amount: rentFor(this.props[slot], this.builds[slot], c) * (double ? 2 : 1), double: !!double, card });
    }
    if (input.type !== 'action' || info.type !== 'action') return;
    const a = info.action;
    const them = 1 - slot;
    if (a === 'bonus') {
      take();
      this.discard.push(card);
      this.draw(slot, 2);
      this.log({ by: slot, kind: 'action', action: 'bonus' });
      return this.used(slot);
    }
    let pending = null;
    if (a === 'debt') pending = { kind: 'debt', amount: DEBT };
    else if (a === 'party') pending = { kind: 'party', amount: PARTY };
    else if (a === 'swipe') {
      if (!this.loose(them, input.target)) return;
      pending = { kind: 'swipe', target: input.target, colour: this.pileOf(them, input.target) };
    } else if (a === 'swap') {
      if (!this.loose(them, input.target) || !this.loose(slot, input.give)) return;
      pending = { kind: 'swap', target: input.target, give: input.give, colour: this.pileOf(them, input.target) };
    } else if (a === 'grab') {
      if (!COLOURS[input.colour] || !isFull(this.props[them], input.colour)) return;
      pending = { kind: 'grab', colour: input.colour };
    }
    if (!pending) return;
    take();
    this.discard.push(card);
    this.plays--;
    this.ask(slot, { ...pending, card });
  }

  onRespond(slot, input) {
    const p = this.pending;
    if (input.type === 'no' && this.hands[slot].some((id) => id.startsWith('A:no:'))) return this.sayNo(slot);
    if (PAYMENT.has(p.kind)) {
      if (input.type !== 'pay' || !Array.isArray(input.cards)) return;
      const cards = input.cards;
      if (new Set(cards).size !== cards.length) return;
      const bank = this.banks[slot];
      const onTable = COLOUR_LIST.flatMap((c) => [...this.props[slot][c], ...this.builds[slot][c]]);
      if (!cards.every((id) => typeof id === 'string' && (bank.includes(id) || onTable.includes(id)) && valueOf(id) > 0)) return;
      const sum = cards.reduce((t, id) => t + valueOf(id), 0);
      const all = [...bank, ...onTable].filter((id) => valueOf(id) > 0);
      // Enough, or everything you have.
      if (sum < p.amount && cards.length < all.length) return;
      return this.pay(slot, cards);
    }
    if (input.type === 'accept') return this.resolve();
  }

  view(viewer) {
    const p = this.pending;
    return {
      phase: this.phase,
      round: this.round,
      n: this.n,
      hand: viewer === null ? null : this.hands[viewer],
      handSizes: this.hands.map((h) => h.length),
      banks: this.banks,
      props: this.props,
      builds: this.builds,
      sets: [0, 1].map((s) => fullSets(this.props[s]).length),
      deck: this.deck.length,
      discardTop: this.discard.length ? this.discard[this.discard.length - 1] : null,
      turn: this.turn,
      plays: this.plays,
      pending: p ? { kind: p.kind, from: p.from, to: p.to, amount: p.amount, colour: p.colour, target: p.target, give: p.give, double: p.double, card: p.card, noes: p.noes } : null,
      lastMove: this.lastMove,
      result: this.result,
      scores: this.scores,
      winsNeeded: this.winsNeeded,
      deckKind: this.deckKind,
      timeLeftMs: this.deadline ? Math.max(0, this.deadline - this.ctx.now()) : 0,
      timed: this.clock,
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(null), { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(slot), { you: slot });
  }
}

export default {
  id: 'property-deal',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'casual',
  name: 'Property Deal',
  tagline: 'Bank money, collect property sets, charge rent and steal deals. First to three full sets wins.',
  create: (ctx) => new PropertyDeal(ctx),
};
