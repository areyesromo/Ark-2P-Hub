// Higher or Lower Stats. Each round shows one thing with its number (India: 1,430 million people)
// and another without (Brazil: ?). Is the second one's number higher or lower? You both pick in
// secret; a right pick scores 100, plus up to 100 more the quicker you were. Then both numbers show.
// A new category every round (population, area, mountains, rivers, tall buildings, top speeds,
// planets); most points after the last round wins.

import { settingOf } from './options.js';
import { CATEGORIES } from './higher-lower-stats-facts.js';

export const TIMING = { countdownMs: 3000, guessMs: 10000, revealMs: 3500 };
export const ROUNDS = [10, 5, 15];
export const BASE = 100;
export const SPEED = 100;
/** Two numbers closer than this (the bigger over the smaller) are never paired. */
export const MIN_RATIO = 1.12;

export class HigherLowerStats {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const rounds = settingOf(ctx, 'rounds', 10);
    this.rounds = ROUNDS.includes(rounds) ? rounds : 10;
    this.timer = null;
  }

  start() {
    this.round = 0;
    this.scores = [0, 0];
    this.used = [];
    this.lastCat = null;
    this.pair = null;
    this.picks = [null, null];
    this.winner = null;
    this.runPhase('countdown', TIMING.countdownMs, 'nextRound');
  }

  runPhase(phase, ms, then) {
    this.clearTimer();
    this.phase = phase;
    this.after = then;
    this.due = this.ctx.now() + ms;
    this.ctx.update();
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    this.due += downMs;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, Math.max(0, this.due - this.ctx.now()));
  }

  /** Two things from one category (not the last round's), not seen yet this game, not too close. */
  deal() {
    const cats = CATEGORIES.map((c, i) => i).filter((i) => i !== this.lastCat);
    for (let tries = 0; tries < 200; tries++) {
      const ci = cats[Math.floor(this.rng() * cats.length)];
      const items = CATEGORIES[ci].items.filter(([name]) => !this.used.includes(ci + ':' + name));
      if (items.length < 2) continue;
      const a = items[Math.floor(this.rng() * items.length)];
      const b = items[Math.floor(this.rng() * items.length)];
      if (a === b || Math.max(a[1], b[1]) / Math.min(a[1], b[1]) < MIN_RATIO) continue;
      this.lastCat = ci;
      this.used.push(ci + ':' + a[0], ci + ':' + b[0]);
      return { cat: ci, a: { name: a[0], value: a[1] }, b: { name: b[0], value: b[1] }, higher: b[1] > a[1] };
    }
    this.used = []; // (ran out: start the facts over)
    return this.deal();
  }

  nextRound() {
    if (this.round >= this.rounds) return this.finish();
    this.round++;
    this.pair = this.deal();
    this.picks = [null, null];
    this.gained = [0, 0];
    this.started = this.ctx.now();
    this.runPhase('guess', TIMING.guessMs, 'reveal');
  }

  reveal() {
    this.picks.forEach((p, i) => {
      if (p && p.higher === this.pair.higher) {
        this.gained[i] = BASE + Math.round(SPEED * Math.max(0, 1 - p.ms / TIMING.guessMs));
        this.scores[i] += this.gained[i];
      }
    });
    this.runPhase('reveal', TIMING.revealMs, 'nextRound');
  }

  finish() {
    this.clearTimer();
    const [a, b] = this.scores;
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.after = null;
    this.ctx.update();
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'pick' || this.phase !== 'guess' || this.picks[slot]) return;
    if (input.higher !== true && input.higher !== false) return;
    this.picks[slot] = { higher: input.higher, ms: this.ctx.now() - this.started };
    if (this.picks.every(Boolean)) return this.reveal();
    this.ctx.update();
  }

  view() {
    const p = this.pair;
    const c = p && CATEGORIES[p.cat];
    const shown = this.phase === 'reveal';
    return {
      phase: this.phase,
      round: this.round,
      rounds: this.rounds,
      scores: this.scores,
      pair: p && this.phase !== 'countdown' ? {
        cat: c.name, icon: c.icon, ask: c.ask, unit: c.unit,
        a: p.a,
        b: { name: p.b.name, value: shown || this.phase === 'over' ? p.b.value : null },
        higher: shown || this.phase === 'over' ? p.higher : null,
      } : null,
      // Who has picked shows straight away; what they picked, at the reveal.
      picked: this.picks.map(Boolean),
      picks: shown ? this.picks.map((x) => (x ? x.higher : null)) : null,
      gained: shown ? this.gained : null,
      leftMs: this.phase === 'over' ? 0 : Math.max(0, this.due - this.ctx.now()),
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    const mine = this.picks[slot];
    return Object.assign(this.view(), { you: slot, myPick: mine ? mine.higher : null });
  }
}

export default {
  id: 'higher-lower-stats',
  music: 'thinking',
  name: 'Higher or Lower Stats',
  tagline: 'One number shown, one hidden: is it higher or lower? Populations, mountains, rivers, planets and more.',
  create: (ctx) => new HigherLowerStats(ctx),
};
