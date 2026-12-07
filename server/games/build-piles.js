// Build Piles: be the first to empty your stock pile. A deck of 162: twelve each of 1 to 12 and 18
// wilds (a wild is any number). You each get a stock pile (20 cards, or 10, or 30) with its top card
// face up, and five cards in hand (refilled to five at the start of your turn). In the middle are four
// shared build piles: each starts at 1 and goes up one at a time to 12, then it's cleared away. On your
// turn play as many cards as you like onto the build piles, from your hand, the top of your stock or
// the top of one of your four discard piles; empty your hand and you draw five more. End your turn by
// putting a card from your hand on one of your discard piles. When the deck runs out, the cleared
// piles are shuffled in (or, with none, the discard piles, all but their top cards). Out of time: your first card goes on
// your first discard pile. A game that runs to 300 turns goes to the smaller stock.

import { settingOf } from './options.js';

export const WILD = 0;
export const STOCK = 20;
export const HAND = 5;
export const MAX_TURNS = 300;
export const TIMING = { turnMs: 45000 };

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Can card c go on a build pile holding n cards (its top is n)? */
export const fits = (c, n) => n < 12 && (c === WILD || c === n + 1);

export class BuildPiles {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.stockSize = settingOf(ctx, 'stock', STOCK);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.starter = 1;
  }

  start() {
    this.clearTimer();
    const deck = [];
    for (let v = 1; v <= 12; v++) for (let i = 0; i < 12; i++) deck.push(v);
    for (let i = 0; i < 18; i++) deck.push(WILD);
    this.deck = shuffle(deck, this.rng);
    this.cleared = []; // finished build piles, shuffled back in when the deck runs out
    this.stocks = [this.deck.splice(-this.stockSize), this.deck.splice(-this.stockSize)];
    this.hands = [[], []];
    this.discards = [[[], [], [], []], [[], [], [], []]];
    this.builds = [[], [], [], []];
    this.turns = 0;
    this.n = 0;
    this.lastMove = null;
    this.winner = null;
    this.draw = false;
    this.starter = 1 - this.starter; // take turns to start, match to match
    this.turn = this.starter;
    this.phase = 'play';
    this.refill(1 - this.turn);
    this.beginTurn();
  }

  /** Top up a hand to five. */
  refill(s) {
    while (this.hands[s].length < HAND) {
      if (!this.deck.length) {
        // Nothing cleared yet either: the discard piles go back in, all but their top cards.
        if (!this.cleared.length) {
          for (const mine of this.discards) for (const p of mine) this.cleared.push(...p.splice(0, Math.max(0, p.length - 1)));
        }
        if (!this.cleared.length) break;
        this.deck = shuffle(this.cleared, this.rng);
        this.cleared = [];
      }
      this.hands[s].push(this.deck.pop());
    }
  }

  beginTurn() {
    this.refill(this.turn);
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  /** Out of time: your first card on your first discard pile. */
  turnTimeUp() {
    const s = this.turn;
    if (this.hands[s].length) this.discardCard(s, 0, 0, true);
    else this.endTurn(true);
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  /** A card onto build pile `to`, from 'hand' (index i), 'stock' or 'discard' (pile i). */
  play(s, from, i, to) {
    let card;
    if (from === 'hand') card = this.hands[s][i];
    else if (from === 'stock') card = this.stocks[s][this.stocks[s].length - 1];
    else card = this.discards[s][i][this.discards[s][i].length - 1];
    const pile = this.builds[to];
    if (card === undefined || !fits(card, pile.length)) return false;
    if (from === 'hand') this.hands[s].splice(i, 1);
    else if (from === 'stock') this.stocks[s].pop();
    else this.discards[s][i].pop();
    pile.push(card);
    const move = { by: s, kind: 'play', from, i, to, card, value: pile.length };
    if (pile.length === 12) {
      // Done: cleared away.
      this.cleared.push(...pile);
      this.builds[to] = [];
      move.done = true;
    }
    this.log(move);
    if (!this.stocks[s].length) return this.finish(s);
    if (!this.hands[s].length) this.refill(s);
    this.ctx.update();
    return true;
  }

  discardCard(s, i, to, late) {
    const card = this.hands[s][i];
    this.hands[s].splice(i, 1);
    this.discards[s][to].push(card);
    this.log({ by: s, kind: 'discard', i, to, card, late: !!late });
    this.endTurn();
  }

  endTurn() {
    this.turns++;
    if (this.turns >= MAX_TURNS) {
      // A long game goes to the smaller stock.
      const [a, b] = this.stocks.map((x) => x.length);
      if (a === b) return this.finish(null);
      return this.finish(a < b ? 0 : 1);
    }
    this.turn = 1 - this.turn;
    this.beginTurn();
  }

  finish(w) {
    this.clearTimer();
    this.deadline = null;
    this.phase = 'over';
    this.winner = w;
    this.draw = w === null;
    this.turn = null;
    this.ctx.update();
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.ctx.update();
    if (!this.clock) return;
    this.due = this.ctx.now() + ms;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after || !this.clock) return;
    if (this.deadline) this.deadline += downMs;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'play' || slot !== this.turn) return;
    const okIndex = (x, n) => Number.isInteger(x) && x >= 0 && x < n;
    if (input.type === 'play') {
      if (!okIndex(input.to, 4)) return;
      if (input.from === 'hand' && okIndex(input.i, this.hands[slot].length)) this.play(slot, 'hand', input.i, input.to);
      else if (input.from === 'stock') this.play(slot, 'stock', 0, input.to);
      else if (input.from === 'discard' && okIndex(input.i, 4)) this.play(slot, 'discard', input.i, input.to);
    } else if (input.type === 'discard') {
      if (okIndex(input.i, this.hands[slot].length) && okIndex(input.to, 4)) this.discardCard(slot, input.i, input.to);
    }
  }

  view(viewer) {
    return {
      phase: this.phase,
      n: this.n,
      turns: this.turns,
      hand: viewer === null ? null : this.hands[viewer],
      handSizes: this.hands.map((h) => h.length),
      // Only the top of each stock shows.
      stockTops: this.stocks.map((x) => (x.length ? x[x.length - 1] : null)),
      stockLeft: this.stocks.map((x) => x.length),
      stockSize: this.stockSize,
      discards: this.discards,
      // Each build pile: how high it's got, and the card on top (a wild shows as one).
      builds: this.builds.map((p) => ({ n: p.length, top: p.length ? p[p.length - 1] : null })),
      deck: this.deck.length + this.cleared.length,
      turn: this.turn,
      lastMove: this.lastMove,
      timeLeftMs: this.deadline ? Math.max(0, this.deadline - this.ctx.now()) : 0,
      timed: this.clock,
      winner: this.winner,
      draw: this.draw,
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
  id: 'build-piles',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'casual',
  name: 'Build Piles',
  tagline: 'Count up from 1 to 12 on four shared piles, with wilds, and be the first to empty your stock.',
  create: (ctx) => new BuildPiles(ctx),
};
