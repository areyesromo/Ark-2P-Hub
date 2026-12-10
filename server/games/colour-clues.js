// Colour Clues. A grid of 160 colours. Each round one of you is dealt a secret colour and gives a
// one-word clue for it ("pumpkin", "sky", "darkgreen"); the other picks the colour they think it is.
// Spot on: 3 points to the guesser; one step away: 2; two steps: 1. The clue scores too, the same
// way, by how near the word sits to the secret colour on the hub's own colour chart (a word the hub
// doesn't know scores what the guess scored). So a sharp clue pays you, and a sharp eye pays them.
// Then you swap. Three clues each (or 2 or 4); most points wins, a tie is a draw. Out of time on the
// clue: no clue (and no points for it), and they pick blind; out of time on the guess: no points.

import { settingOf } from './options.js';
import { COLS, ROWS, WORDS, distance, readClue } from './colour-clues-words.js';

export const ROUNDS = 3; // clues each
export const TIMING = { clueMs: 40000, guessMs: 30000, revealMs: 5000 };
export const POINTS = [3, 2, 1]; // by distance
const CLUE = /^[a-z]{2,16}$/;

export class ColourClues {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const n = settingOf(ctx, 'rounds', ROUNDS);
    this.each = [2, 3, 4].includes(n) ? n : ROUNDS;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.scores = [0, 0];
    this.round = 0;
    this.history = []; // { giver, target, clue, guess, points: [p0, p1] }
    this.winner = null;
    this.giver = Math.floor(this.rng() * 2);
    this.newRound();
  }

  newRound() {
    this.round++;
    if (this.round > 1) this.giver = 1 - this.giver;
    // Not the same colour twice in a match.
    let t;
    do t = [Math.floor(this.rng() * COLS), Math.floor(this.rng() * ROWS)];
    while (this.history.some((h) => h.target[0] === t[0] && h.target[1] === t[1]));
    this.target = t;
    this.clue = null;
    this.guess = null;
    this.result = null;
    this.suggest = this.suggestions(t);
    this.phase = 'clue';
    this.deadline = this.clock ? this.ctx.now() + TIMING.clueMs : null;
    this.arm(TIMING.clueMs, 'clueTimeUp');
  }

  /** Eight words for the clue-giver to tap: the nearest colour words to the secret one, and a few more. */
  suggestions(t) {
    const all = Object.keys(WORDS).map((w) => ({ w, d: distance(WORDS[w], t), r: this.rng() }));
    all.sort((a, b) => a.d - b.d || a.r - b.r);
    const near = all.slice(0, 5).map((x) => x.w);
    const rest = all.slice(5).sort((a, b) => a.r - b.r).slice(0, 3).map((x) => x.w);
    return near.concat(rest).sort();
  }

  clueTimeUp() {
    this.giveClue(null);
  }

  giveClue(word) {
    this.clue = word;
    this.phase = 'guess';
    this.deadline = this.clock ? this.ctx.now() + TIMING.guessMs : null;
    this.arm(TIMING.guessMs, 'guessTimeUp');
  }

  guessTimeUp() {
    this.reveal();
  }

  reveal() {
    const g = this.guess;
    const d = g ? distance(g, this.target) : null;
    const points = [0, 0];
    const guesser = 1 - this.giver;
    if (d !== null && d < POINTS.length) points[guesser] = POINTS[d];
    // The clue: where the word sits on the chart, if the hub knows it.
    const at = this.clue ? readClue(this.clue) : null;
    const cd = !this.clue ? null : at ? distance(at, this.target) : d;
    if (cd !== null && cd < POINTS.length) points[this.giver] = POINTS[cd];
    this.scores[0] += points[0];
    this.scores[1] += points[1];
    this.result = { target: this.target.slice(), distance: d, clueAt: at, clueDistance: cd, points };
    this.history.push({ giver: this.giver, target: this.target.slice(), clue: this.clue, guess: g, points });
    this.phase = 'reveal';
    this.deadline = null;
    this.arm(TIMING.revealMs, 'afterReveal');
  }

  afterReveal() {
    if (this.round >= this.each * 2) return this.finish();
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
    if (this.phase === 'clue' && input.type === 'clue' && slot === this.giver && typeof input.word === 'string') {
      const w = input.word.trim().toLowerCase();
      if (CLUE.test(w)) this.giveClue(w);
      return;
    }
    if (this.phase === 'guess' && input.type === 'guess' && slot === 1 - this.giver) {
      const { c, r } = input;
      if (!Number.isInteger(c) || !Number.isInteger(r) || c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
      this.guess = [c, r];
      this.reveal();
    }
  }

  view() {
    return {
      phase: this.phase,
      round: this.round,
      rounds: this.each * 2,
      giver: this.giver,
      clue: this.clue,
      guess: this.guess,
      result: this.result,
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
    const v = Object.assign(this.view(), { you: slot });
    // Only the clue-giver sees the secret colour (and the words for it) before the reveal.
    if (slot === this.giver && this.phase !== 'over') {
      v.target = this.target;
      if (this.phase === 'clue') v.suggest = this.suggest;
    }
    return v;
  }
}

export default {
  id: 'colour-clues',
  phoneOnly: true,
  music: 'thinking',
  name: 'Colour Clues',
  tagline: 'One word for a secret colour; the other picks it from 160. A sharp clue and a sharp eye both score.',
  create: (ctx) => new ColourClues(ctx),
};
