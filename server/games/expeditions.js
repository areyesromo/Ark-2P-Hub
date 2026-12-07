// Expeditions: a card game for two. Five expeditions (Desert, Jungle, Ocean, Peaks, Volcano), each
// with cards 2 to 10 and three wager cards: 60 cards. You each hold 8 (secret, on your phone). On
// your turn play one card: onto your own row for its colour (each card higher than the one before;
// wagers only before any number), or face up on that colour's discard pile. Then draw one: from the
// deck, or the top card of any discard pile (not the one you just threw away). When the last card
// is drawn from the deck the round ends and each expedition you started scores: its cards added
// up, less 20 (starting costs!), times one more than its wagers; 8 cards or more scores 20 more.
// Expeditions you never started score nothing. Three rounds (or one); the higher total wins.
// Out of time: you throw away a card and draw from the deck.

import { settingOf } from './options.js';

export const COLOURS = ['Y', 'G', 'B', 'W', 'R']; // Desert, Jungle, Ocean, Peaks, Volcano
export const NAMES = { Y: 'Desert', G: 'Jungle', B: 'Ocean', W: 'Peaks', R: 'Volcano' };
export const HAND = 8;
export const ROUNDS = 3;
export const TIMING = { turnMs: 40000, showMs: 900, roundEndMs: 7000 };

/** A card: its colour letter, then its value (0 for a wager), then a, b or c for wagers: 'Y7', 'R0b'. */
export const colourOf = (c) => c[0];
export const valueOf = (c) => parseInt(c.slice(1), 10);

export function fullDeck() {
  const out = [];
  for (const col of COLOURS) {
    for (const w of ['a', 'b', 'c']) out.push(col + '0' + w);
    for (let v = 2; v <= 10; v++) out.push(col + v);
  }
  return out;
}

/** What one expedition (its cards in order) scores. */
export function expeditionScore(cards) {
  if (!cards.length) return 0;
  const wagers = cards.filter((c) => valueOf(c) === 0).length;
  const sum = cards.reduce((t, c) => t + valueOf(c), 0);
  return (sum - 20) * (1 + wagers) + (cards.length >= 8 ? 20 : 0);
}

/** May `card` go on top of this expedition (its cards so far)? */
export function canPlay(row, card) {
  if (!row.length) return true;
  const top = valueOf(row[row.length - 1]);
  const v = valueOf(card);
  return v === 0 ? top === 0 : v > top;
}

export class Expeditions {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.rounds = settingOf(ctx, 'rounds', ROUNDS);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.totals = [0, 0];
    this.round = 0;
    this.starter = 1;
    this.winner = null;
    this.history = []; // each round's scores
    this.newRound();
  }

  newRound() {
    this.clearTimer();
    this.round++;
    this.starter = 1 - this.starter;
    const deck = fullDeck();
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    this.deck = deck;
    this.hands = [deck.splice(-HAND), deck.splice(-HAND)];
    this.sortHands();
    this.rows = [{}, {}];
    for (const s of [0, 1]) for (const col of COLOURS) this.rows[s][col] = [];
    this.discards = {};
    for (const col of COLOURS) this.discards[col] = [];
    this.lastMove = null; // { by, card, to: 'row' | 'discard', drew: 'deck' | colour, n }
    this.n = 0;
    this.result = null;
    this.turn = this.starter;
    this.stage = 'play'; // 'play' a card, then 'draw' one
    this.played = null; // this turn's card { card, to }
    this.phase = 'play';
    this.armTurn();
  }

  sortHands() {
    for (const h of this.hands) h.sort((a, b) => COLOURS.indexOf(colourOf(a)) - COLOURS.indexOf(colourOf(b)) || valueOf(a) - valueOf(b) || (a < b ? -1 : 1));
  }

  armTurn() {
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  /** Out of time: your first card goes on its discard pile (if you hadn't played yet) and you draw from the deck. */
  turnTimeUp() {
    const s = this.turn;
    if (this.stage === 'play') this.playCard(s, this.hands[s][0], 'discard');
    this.draw(s, 'deck');
  }

  playCard(s, card, to) {
    this.hands[s].splice(this.hands[s].indexOf(card), 1);
    if (to === 'row') this.rows[s][colourOf(card)].push(card);
    else this.discards[colourOf(card)].push(card);
    this.played = { card, to };
    this.stage = 'draw';
    this.n++;
    this.ctx.update();
  }

  draw(s, from) {
    const card = from === 'deck' ? this.deck.pop() : this.discards[from].pop();
    this.hands[s].push(card);
    this.sortHands();
    this.lastMove = { by: s, card: this.played.card, to: this.played.to, drew: from, drawn: from === 'deck' ? null : card, n: ++this.n };
    this.played = null;
    if (!this.deck.length) return this.endRound();
    this.stage = 'play';
    this.turn = 1 - s;
    this.armTurn();
  }

  endRound() {
    this.clearTimer();
    this.deadline = null;
    const scores = [0, 1].map((s) => COLOURS.reduce((t, col) => t + expeditionScore(this.rows[s][col]), 0));
    for (const s of [0, 1]) this.totals[s] += scores[s];
    this.history.push(scores);
    this.result = { scores, byColour: [0, 1].map((s) => COLOURS.map((col) => expeditionScore(this.rows[s][col]))) };
    this.turn = null;
    if (this.round >= this.rounds && this.totals[0] !== this.totals[1]) {
      this.winner = this.totals[0] > this.totals[1] ? 0 : 1;
      this.phase = 'over';
      return this.ctx.update();
    }
    this.phase = 'roundEnd'; // (level after the last round: one more)
    this.arm(TIMING.roundEndMs, 'newRound');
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
    if (this.phase !== 'play' || slot !== this.turn) return;
    if (input.type === 'play' && this.stage === 'play') {
      const { card, to } = input;
      if (typeof card !== 'string' || !this.hands[slot].includes(card) || (to !== 'row' && to !== 'discard')) return;
      if (to === 'row' && !canPlay(this.rows[slot][colourOf(card)], card)) return;
      return this.playCard(slot, card, to);
    }
    if (input.type === 'draw' && this.stage === 'draw') {
      const from = input.from;
      if (from === 'deck') return this.draw(slot, 'deck');
      if (!COLOURS.includes(from) || !this.discards[from].length) return;
      // Not the card you've just thrown away.
      if (this.played.to === 'discard' && colourOf(this.played.card) === from) return;
      this.draw(slot, from);
    }
  }

  view(viewer) {
    return {
      phase: this.phase,
      round: this.round,
      rounds: this.rounds,
      n: this.n,
      hand: viewer === null ? null : this.hands[viewer],
      handSizes: this.hands.map((h) => h.length),
      rows: this.rows,
      discards: this.discards,
      deck: this.deck.length,
      turn: this.turn,
      stage: this.stage,
      played: this.played,
      lastMove: this.lastMove,
      // Each expedition's score as it stands (for the TV and phones).
      running: [0, 1].map((s) => COLOURS.map((col) => expeditionScore(this.rows[s][col]))),
      totals: this.totals,
      history: this.history,
      result: this.result,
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
  id: 'expeditions',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'thinking',
  name: 'Expeditions',
  tagline: 'Five expeditions, rising numbers, risky wagers. Start too many and the costs sink you; three rounds, highest total wins.',
  create: (ctx) => new Expeditions(ctx),
};
