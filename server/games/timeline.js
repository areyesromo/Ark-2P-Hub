// Timeline. A row of cards, oldest on the left, each showing the year it happened. Take turns: you
// get a new card (what happened, not when) and put it where it belongs in the row. Right, and it
// stays (its year shows) and it's the other's go with a new card; wrong, and the round is theirs.
// The row grows, the gaps get narrower, and the round goes on until someone slips. Two cards from
// the same year can go either way round. First to win so many rounds takes the match.

import { settingOf } from './options.js';
import { EVENTS } from './timeline-events.js';

export const TIMING = { turnMs: 30000, showMs: 2500, roundMs: 6000 };

export class Timeline {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const wins = settingOf(ctx, 'wins', 3);
    this.need = [1, 2, 3, 5].includes(wins) ? wins : 3;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.used = [];
  }

  start() {
    this.clearTimer();
    this.wins = [0, 0];
    this.round = 0;
    this.winner = null;
    this.nextRound();
  }

  /** A card nobody's seen lately (the pack is reshuffled once it runs low). */
  draw() {
    let left = EVENTS.filter((e) => !this.used.includes(e.id));
    if (left.length < 10) {
      this.used = this.row ? this.row.map((e) => e.id) : [];
      left = EVENTS.filter((e) => !this.used.includes(e.id));
    }
    const e = left[Math.floor(this.rng() * left.length)];
    this.used.push(e.id);
    return e.id;
  }

  nextRound() {
    this.round++;
    this.row = [];
    this.row = [this.draw()];
    this.turn = (this.round - 1) % 2;
    this.placed = [0, 0];
    this.last = null;
    this.roundWinner = null;
    this.deal();
  }

  deal() {
    this.card = this.draw();
    this.phase = 'place';
    this.arm(TIMING.turnMs, 'placeTimeUp');
  }

  placeTimeUp() {
    this.place(this.turn, null);
  }

  /** Does the card fit at that gap (0 = before the first card)? Ties fit either side. */
  fits(id, slot) {
    const y = EVENTS[id].year;
    const before = slot > 0 ? EVENTS[this.row[slot - 1]].year : -Infinity;
    const after = slot < this.row.length ? EVENTS[this.row[slot]].year : Infinity;
    return before <= y && y <= after;
  }

  place(slot, at) {
    const id = this.card;
    const ok = at !== null && this.fits(id, at);
    // Where it really goes (for a wrong one, the first gap that fits).
    let right = at;
    if (!ok) {
      right = 0;
      while (right < this.row.length && EVENTS[this.row[right]].year < EVENTS[id].year) right++;
    }
    this.row.splice(right, 0, id);
    this.card = null;
    this.last = { by: slot, id, ok, at: right, timeUp: at === null };
    if (ok) {
      this.placed[slot]++;
      this.phase = 'show';
      return this.arm(TIMING.showMs, 'nextTurn');
    }
    const w = 1 - slot;
    this.wins[w]++;
    this.roundWinner = w;
    if (this.wins[w] >= this.need) {
      this.winner = w;
      this.phase = 'over';
      this.clearTimer();
      return this.ctx.update();
    }
    this.phase = 'roundOver';
    this.arm(TIMING.roundMs, 'nextRound');
  }

  nextTurn() {
    this.turn = 1 - this.turn;
    this.deal();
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
    if (!this.clock && /TimeUp$/.test(this.after)) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'place' || this.phase !== 'place' || slot !== this.turn) return;
    const at = input.at;
    if (!Number.isInteger(at) || at < 0 || at > this.row.length) return;
    this.place(slot, at);
  }

  view() {
    const card = (id) => ({ id, text: EVENTS[id].text, year: EVENTS[id].year });
    return {
      phase: this.phase,
      round: this.round,
      need: this.need,
      wins: this.wins,
      turn: this.turn,
      row: this.row.map(card),
      // The card to place: what happened, never when.
      card: this.card === null ? null : { id: this.card, text: EVENTS[this.card].text },
      placed: this.placed,
      last: this.last && Object.assign({}, this.last, { card: card(this.last.id) }),
      roundWinner: this.roundWinner,
      timed: this.clock,
      timeLeftMs: this.phase === 'place' && this.timer && this.due ? Math.max(0, this.due - this.ctx.now()) : 0,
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
  id: 'timeline',
  music: 'thinking',
  name: 'Timeline',
  tagline: 'Take turns putting events, inventions and films in order. One in the wrong place and the round is your rival\'s.',
  create: (ctx) => new Timeline(ctx),
};
