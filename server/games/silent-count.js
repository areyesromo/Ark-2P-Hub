// Silent Count, a co-op game for two: no talking. Each level deals you as many cards as the level
// (level 3: three each) from 1 to 100, secret on your phone. Together you play every card onto one
// pile in rising order, but nobody takes turns: you play your lowest card whenever it feels like
// its moment. If one of you plays a card while the other still holds a lower one, you lose a life,
// and those lower cards are thrown away. Clear the level and you go on; a bonus life after levels
// 3, 6 and 9. Lose your last life and it's over. Stars for how far you got.

import { settingOf } from './options.js';

export const TIMING = { levelMs: 3500 };
export const START_LIVES = 3;
export const MAX_LIVES = 5;
export const BONUS_AT = [3, 6, 9];

export function starsFor(cleared, levels) {
  if (cleared >= levels) return 3;
  if (cleared >= Math.ceil((levels * 2) / 3)) return 2;
  if (cleared >= Math.ceil(levels / 3)) return 1;
  return 0;
}

export class SilentCount {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const levels = settingOf(ctx, 'levels', 10);
    this.levels = [6, 8, 10, 12].includes(levels) ? levels : 10;
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.lives = START_LIVES;
    this.level = 0;
    this.cleared = 0;
    this.mistakes = [];
    this.nextLevel();
  }

  nextLevel() {
    this.level++;
    if (BONUS_AT.includes(this.level - 1)) this.lives = Math.min(MAX_LIVES, this.lives + 1);
    const deck = Array.from({ length: 100 }, (_, i) => i + 1);
    const deal = () => Array.from({ length: this.level }, () => deck.splice(Math.floor(this.rng() * deck.length), 1)[0]).sort((a, b) => a - b);
    this.hands = [deal(), deal()];
    this.pile = [];
    this.thrown = [];
    this.last = null;
    this.ready = [false, false];
    this.phase = 'ready';
    this.clearTimer();
    this.ctx.update();
  }

  afterLevel() {
    if (this.level >= this.levels) return this.finish();
    this.nextLevel();
  }

  finish() {
    this.phase = 'over';
    this.clearTimer();
    this.ctx.update();
  }

  /** A card's gone down: the other's lower cards are a mistake (and are thrown away). */
  play(slot) {
    const card = this.hands[slot].shift();
    this.pile.push({ card, by: slot });
    this.lastAt = this.ctx.now();
    const other = this.hands[1 - slot];
    const missed = other.filter((c) => c < card);
    this.last = { card, by: slot, missed, n: this.pile.length };
    if (missed.length) {
      this.hands[1 - slot] = other.filter((c) => c > card);
      this.thrown.push(...missed);
      this.lives--;
      this.mistakes.push({ level: this.level, card, missed });
      if (this.lives <= 0) return this.finish();
    }
    if (!this.hands[0].length && !this.hands[1].length) {
      this.cleared = this.level;
      this.phase = 'levelDone';
      return this.arm(TIMING.levelMs, 'afterLevel');
    }
    this.ctx.update();
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.due = this.ctx.now() + ms;
    this.ctx.update();
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
    this.after = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase !== 'levelDone' || !this.after) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type === 'ready' && this.phase === 'ready') {
      if (this.ready[slot]) return;
      this.ready[slot] = true;
      // Both hands up: concentrate, and go.
      if (this.ready[0] && this.ready[1]) {
        this.phase = 'play';
        this.lastAt = this.ctx.now();
      }
      return this.ctx.update();
    }
    if (input.type === 'play' && this.phase === 'play' && this.hands[slot].length) this.play(slot);
  }

  view() {
    const won = this.phase === 'over' && this.cleared >= this.levels;
    return {
      phase: this.phase,
      level: this.level,
      levels: this.levels,
      lives: this.lives,
      cleared: this.cleared,
      ready: this.ready,
      counts: this.hands.map((h) => h.length),
      pile: this.pile,
      top: this.pile.length ? this.pile[this.pile.length - 1].card : 0,
      thrown: this.thrown,
      last: this.last,
      won,
      // For the room's history (a co-op game: the team's stars).
      stars: this.phase === 'over' ? starsFor(this.cleared, this.levels) : 0,
      maxStars: 3,
      // (Co-op: nobody wins against the other.)
      winner: null,
      // Everyone's cards once it's over.
      hands: this.phase === 'over' ? this.hands : undefined,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    // (sinceMs: how long since the last card went down, so the computer counts from then.)
    return Object.assign(this.view(), { you: slot, hand: this.hands[slot], sinceMs: this.phase === 'play' ? this.ctx.now() - this.lastAt : 0 });
  }
}

export default {
  id: 'silent-count',
  category: 'casual',
  phoneOnly: true, // (your cards are secret, even from your partner)
  music: 'thinking',
  name: 'Silent Count',
  tagline: 'Co-op, no talking: play all your cards onto one pile in rising order, without taking turns. Feel the moment.',
  create: (ctx) => new SilentCount(ctx),
};
