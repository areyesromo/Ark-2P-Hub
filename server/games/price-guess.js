// Price Guess. A made-up shop item and its extras (a skateboard with LED wheels and a carry bag): what
// does it cost? Each round one of you guesses first; the other sees that guess, then guesses too (not
// the same number). The nearest without going over takes the round: a point, two if you're within 10%.
// Both over: nobody scores. Who goes first swaps each round. Eight rounds (or 6 or 10); most points
// wins, and a tie is a draw. Out of time: no guess (and no point) that round.

import { settingOf } from './options.js';
import { makeItem } from './price-guess-items.js';

export const ROUNDS = 8;
export const MAX = 999999;
export const TIMING = { guessMs: 25000, revealMs: 5000 };

/** Who takes a round: the nearest guess without going over (null: neither). */
export function roundWinner(price, guesses) {
  const ok = [0, 1].filter((s) => Number.isInteger(guesses[s]) && guesses[s] <= price);
  if (!ok.length) return null;
  if (ok.length === 1) return ok[0];
  return guesses[0] > guesses[1] ? 0 : 1; // they can't be the same
}

export class PriceGuess {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.rounds = [6, 8, 10].includes(settingOf(ctx, 'rounds', ROUNDS)) ? settingOf(ctx, 'rounds', ROUNDS) : ROUNDS;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.scores = [0, 0];
    this.round = 0;
    this.history = []; // { name, emoji, price, guesses, won, points }
    this.used = [];
    this.winner = null;
    this.first = Math.floor(this.rng() * 2);
    this.newRound();
  }

  newRound() {
    this.round++;
    this.item = makeItem(this.rng, this.used);
    this.used.push(this.item.index);
    this.guesses = [null, null];
    this.order = this.round % 2 ? [this.first, 1 - this.first] : [1 - this.first, this.first];
    this.turn = this.order[0];
    this.result = null;
    this.ask();
  }

  ask() {
    this.phase = 'guess';
    this.deadline = this.clock ? this.ctx.now() + TIMING.guessMs : null;
    this.arm(TIMING.guessMs, 'guessTimeUp');
  }

  guessTimeUp() {
    this.next();
  }

  next() {
    if (this.turn === this.order[0]) {
      this.turn = this.order[1];
      return this.ask();
    }
    this.reveal();
  }

  reveal() {
    const price = this.item.price;
    const won = roundWinner(price, this.guesses);
    const points = won === null ? 0 : price - this.guesses[won] <= price * 0.1 ? 2 : 1;
    if (won !== null) this.scores[won] += points;
    this.result = { price, won, points, prices: this.item.prices.slice() };
    this.history.push({ name: this.item.name, emoji: this.item.emoji, price, guesses: this.guesses.slice(), won, points });
    this.phase = 'reveal';
    this.deadline = null;
    this.arm(TIMING.revealMs, 'afterReveal');
  }

  afterReveal() {
    if (this.round >= this.rounds) return this.finish();
    this.newRound();
  }

  finish() {
    this.clearTimer();
    const [a, b] = this.scores;
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.ctx.update();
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
    if (input.type !== 'guess' || this.phase !== 'guess' || slot !== this.turn) return;
    const n = input.amount;
    if (!Number.isInteger(n) || n < 1 || n > MAX || n === this.guesses[1 - slot]) return;
    this.guesses[slot] = n;
    this.next();
  }

  view() {
    const it = this.item;
    const shown = this.phase === 'reveal' || this.phase === 'over';
    return {
      phase: this.phase,
      round: this.round,
      rounds: this.rounds,
      turn: this.turn,
      order: this.order,
      item: { name: it.name, emoji: it.emoji, extras: it.extras },
      guesses: this.guesses,
      // The price (and what each part cost) only once both have guessed.
      result: shown ? this.result : null,
      scores: this.scores,
      history: this.history,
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
  id: 'price-guess',
  handheld: true,
  music: 'thinking',
  name: 'Price Guess',
  tagline: 'A made-up shop item and its extras: what does it cost? Nearest without going over takes the round.',
  create: (ctx) => new PriceGuess(ctx),
};
