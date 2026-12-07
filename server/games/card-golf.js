// Card Golf: the lowest score wins, as in golf. A shuffled 52-card deck; you each get six cards face
// down in two rows of three, and turn two of them up to start (you don't know the rest either). On
// your turn take the top card of the discard pile or draw from the deck: swap it for one of your six
// (the old card goes on the discard pile, face up), or, if you drew it from the deck, throw it away
// and turn up one of your face-down cards instead. When all six of yours are face up, the other gets
// one last turn; then every card turns up and the hole is scored: Ace 1, 2 is minus 2, 3 to 10 their
// number, Jack and Queen 10, King 0, and a pair of the same rank in a column scores 0. Lowest total
// after the holes wins (a tie plays one more). A hole that runs to 20 turns each ends there.
// Out of time: you draw from the deck and throw it away (turning a card up).

import { settingOf } from './options.js';

export const SUITS = ['S', 'H', 'D', 'C'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const HOLES = 5;
export const MAX_TURNS = 40; // both players' turns in a hole
export const TIMING = { flipMs: 20000, turnMs: 30000, holeEndMs: 7000 };

export const rankOf = (c) => c.slice(0, -1);
/** What a card scores. */
export function value(c) {
  const r = rankOf(c);
  return r === 'A' ? 1 : r === '2' ? -2 : r === 'K' ? 0 : r === 'J' || r === 'Q' ? 10 : Number(r);
}
/** A grid's score (all six cards known): pairs in a column cancel. */
export function gridScore(cards) {
  let t = 0;
  for (let c = 0; c < 3; c++) {
    const a = cards[c];
    const b = cards[c + 3];
    if (rankOf(a) !== rankOf(b)) t += value(a) + value(b);
  }
  return t;
}

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class CardGolf {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.holes = settingOf(ctx, 'holes', HOLES);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.totals = [0, 0];
    this.cards = [];
    this.hole = 0;
    this.starter = 1;
    this.winner = null;
    this.newHole();
  }

  newHole() {
    this.clearTimer();
    this.hole++;
    this.starter = 1 - this.starter;
    const deck = shuffle(SUITS.flatMap((s) => RANKS.map((r) => r + s)), this.rng);
    this.grids = [deck.splice(-6), deck.splice(-6)];
    this.up = [[false, false, false, false, false, false], [false, false, false, false, false, false]];
    this.discard = [deck.pop()];
    this.deck = deck; // the top is the end of the array
    this.held = null; // the card in hand: { card, from: 'deck' | 'discard' }
    this.out = null; // who turned their last card up
    this.turns = 0;
    this.lastMove = null;
    this.n = 0;
    this.result = null;
    this.turn = this.starter;
    this.phase = 'flip';
    this.deadline = this.clock ? this.ctx.now() + TIMING.flipMs : null;
    this.arm(TIMING.flipMs, 'flipTimeUp');
  }

  /** Both turn up two cards at the start; out of time, two are turned for you. */
  flipTimeUp() {
    for (const s of [0, 1]) {
      while (this.up[s].filter(Boolean).length < 2) {
        const down = [0, 1, 2, 3, 4, 5].filter((i) => !this.up[s][i]);
        this.up[s][down[Math.floor(this.rng() * down.length)]] = true;
      }
    }
    this.startPlay();
  }

  startPlay() {
    this.phase = 'draw';
    this.armTurn();
  }

  armTurn() {
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    const s = this.turn;
    if (this.phase === 'draw') this.take(s, 'deck');
    if (this.held.from === 'deck') this.throwAway(s, this.up[s].indexOf(false));
    else this.swap(s, this.up[s].indexOf(false) >= 0 ? this.up[s].indexOf(false) : 0);
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  take(s, from) {
    if (from === 'deck') {
      if (!this.deck.length) {
        // The deck ran out: the discards (bar the top one) are shuffled into a new one.
        const top = this.discard.pop();
        this.deck = shuffle(this.discard, this.rng);
        this.discard = [top];
      }
      this.held = { card: this.deck.pop(), from };
    } else this.held = { card: this.discard.pop(), from };
    this.log({ by: s, kind: 'take', from, card: this.held.card });
    this.phase = 'place';
    this.armTurn();
  }

  swap(s, i) {
    const old = this.grids[s][i];
    this.grids[s][i] = this.held.card;
    this.up[s][i] = true;
    this.discard.push(old);
    this.log({ by: s, kind: 'swap', at: i, card: this.held.card, old });
    this.held = null;
    this.endTurn(s);
  }

  /** A card drawn from the deck goes on the discards, and one of yours turns up (if any are down). */
  throwAway(s, i) {
    this.discard.push(this.held.card);
    if (i >= 0) this.up[s][i] = true;
    this.log({ by: s, kind: 'throw', at: i, card: this.held.card });
    this.held = null;
    this.endTurn(s);
  }

  endTurn(s) {
    this.turns++;
    if (this.out === null && this.up[s].every(Boolean)) this.out = s;
    // Back to whoever went out (they've had their last turn), or the hole has run its length.
    if ((this.out !== null && this.out !== s) || (this.out === s && this.up[1 - s].every(Boolean)) || this.turns >= MAX_TURNS) return this.endHole();
    this.turn = 1 - s;
    this.phase = 'draw';
    this.armTurn();
  }

  endHole() {
    this.clearTimer();
    this.deadline = null;
    this.up = [[true, true, true, true, true, true], [true, true, true, true, true, true]];
    const scores = this.grids.map(gridScore);
    scores.forEach((p, s) => { this.totals[s] += p; });
    this.cards.push(scores);
    this.result = { scores, out: this.out };
    this.turn = null;
    if (this.hole >= this.holes && this.totals[0] !== this.totals[1]) {
      this.winner = this.totals[0] < this.totals[1] ? 0 : 1;
      this.phase = 'over';
      return this.ctx.update();
    }
    this.phase = 'holeEnd';
    this.arm(TIMING.holeEndMs, 'newHole');
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.ctx.update();
    if (!this.clock && /TimeUp$/.test(then)) return;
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
    if (!this.clock && /TimeUp$/.test(this.after)) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    const i = input.at;
    const okAt = Number.isInteger(i) && i >= 0 && i < 6;
    if (this.phase === 'flip') {
      if (input.type !== 'flip' || !okAt || this.up[slot][i] || this.up[slot].filter(Boolean).length >= 2) return;
      this.up[slot][i] = true;
      if (this.up.every((u) => u.filter(Boolean).length >= 2)) return this.startPlay();
      return this.ctx.update();
    }
    if (slot !== this.turn) return;
    if (this.phase === 'draw') {
      if (input.type === 'take' && (input.from === 'deck' || (input.from === 'discard' && this.discard.length))) this.take(slot, input.from);
      return;
    }
    if (this.phase !== 'place') return;
    if (input.type === 'swap' && okAt) return this.swap(slot, i);
    // Throwing away is for a card from the deck; you turn up a face-down card (if you have one).
    if (input.type === 'throw' && this.held.from === 'deck') {
      const anyDown = this.up[slot].includes(false);
      if (anyDown ? okAt && !this.up[slot][i] : i === undefined || i === -1) this.throwAway(slot, anyDown ? i : -1);
    }
  }

  view() {
    return {
      phase: this.phase,
      hole: this.hole,
      holes: this.holes,
      n: this.n,
      // Each grid's cards, face-down ones hidden from everyone (you don't know yours either).
      grids: this.grids.map((g, s) => g.map((c, i) => (this.up[s][i] ? c : null))),
      flipped: this.up.map((u) => u.filter(Boolean).length),
      discard: this.discard.slice(),
      deck: this.deck.length,
      held: this.held,
      out: this.out,
      turns: this.turns,
      maxTurns: MAX_TURNS,
      turn: this.turn,
      lastMove: this.lastMove,
      result: this.result,
      cards: this.cards,
      totals: this.totals,
      timeLeftMs: this.deadline ? Math.max(0, this.deadline - this.ctx.now()) : 0,
      timed: this.clock,
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(), { you: slot });
  }
}

export default {
  id: 'card-golf',
  category: 'board',
  phoneOnly: true, // (you play your grid from your phone)
  handheld: true,
  music: 'casual',
  name: 'Card Golf',
  tagline: 'Six cards face down: swap and turn them up to get the lowest score. Twos are minus two, pairs in a column cancel.',
  create: (ctx) => new CardGolf(ctx),
};
