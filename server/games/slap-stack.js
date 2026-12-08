// Slap Stack: the deck dealt face down, 26 each. Take turns flipping your top card onto the pile in
// the middle; win the cards by slapping first, and hold all 52 to win.
//   - Slap a double (the top two the same rank) or a sandwich (the top and the third the same) and
//     the pile is yours. A wrong slap costs a card from your stack, under the pile.
//   - A face card or Ace is a challenge: the other must flip a face card or Ace within 1 card (Jack),
//     2 (Queen), 3 (King) or 4 (Ace), or the pile goes to whoever played it (a slap still beats that).
//   - Out of cards you're still in while the pile is up: slap your way back. Once the pile goes to
//     the other with your stack empty, it's over.
//   - Timed: a card flips itself after 4 s. A long game ends at 600 flips: more cards wins.

import { settingOf } from './options.js';

export const TIMING = { flipMs: 4000, claimMs: 1500, takenMs: 1000, badMs: 1000 };
export const MAX_FLIPS = 600;
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const SUITS = ['s', 'h', 'd', 'c'];
export const CHANCES = { J: 1, Q: 2, K: 3, A: 4 };

export const rank = (c) => c.slice(0, -1);

/** Can the pile be slapped? (Returns 'double', 'sandwich' or null.) */
export function slappable(pile, rule = 'both') {
  const n = pile.length;
  if (n >= 2 && rank(pile[n - 1]) === rank(pile[n - 2])) return 'double';
  if (rule === 'both' && n >= 3 && rank(pile[n - 1]) === rank(pile[n - 3])) return 'sandwich';
  return null;
}

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class SlapStack {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.rule = settingOf(ctx, 'slaps', 'both');
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.starter = 1;
  }

  start() {
    this.clearTimer();
    this.starter = 1 - this.starter;
    const deck = [];
    for (const s of SUITS) for (const r of RANKS) deck.push(r + s);
    shuffle(deck, this.rng);
    this.stacks = [deck.slice(0, 26), deck.slice(26)]; // (the top of a stack is its end)
    this.pile = [];
    this.burned = 0; // cards slid under the pile for wrong slaps
    this.turn = this.starter;
    this.challenge = null; // { by, left }
    this.claimer = null;
    this.blockUntil = [0, 0]; // a wrong slap: no more slapping for a moment
    this.winner = null;
    this.lastMove = null;
    this.n = 0; // every flip and take (a slap names the pile it saw)
    this.flips = 0;
    this.toPlay();
  }

  log(move) {
    this.lastMove = { ...move, at: this.n };
  }

  /** Someone to flip: the one on turn, unless their stack is empty. */
  toPlay() {
    const s = this.turn;
    const o = 1 - s;
    if (!this.stacks[s].length) {
      // Out of cards: a challenge on them is lost; otherwise the other flips again.
      if (this.challenge && this.challenge.by === o) return this.claim(o);
      if (!this.stacks[o].length) return this.finish(null);
      this.turn = o;
    }
    this.phase = 'play';
    this.deadline = this.clock ? this.ctx.now() + TIMING.flipMs : null;
    this.arm(TIMING.flipMs, 'flipTimeUp');
  }

  flipTimeUp() {
    this.flip(this.turn, true);
  }

  flip(s, late) {
    const c = this.stacks[s].pop();
    this.pile.push(c);
    this.n++;
    this.flips++;
    this.log({ by: s, kind: 'flip', card: c, late: !!late });
    if (this.flips >= MAX_FLIPS) return this.finish(null);
    const o = 1 - s;
    if (CHANCES[rank(c)]) {
      this.challenge = { by: s, left: CHANCES[rank(c)] };
      this.turn = o;
      // Nobody to answer it: the pile is theirs, unless someone slaps first.
      if (!this.stacks[o].length) return this.claim(s);
    } else if (this.challenge) {
      if (--this.challenge.left <= 0) return this.claim(this.challenge.by);
    } else this.turn = o;
    this.toPlay();
  }

  /** A challenge won: the pile goes to `s` in a moment (a slap can still take it first). */
  claim(s) {
    this.phase = 'claim';
    this.claimer = s;
    this.deadline = null;
    this.arm(TIMING.claimMs, 'collect');
  }

  collect() {
    this.take(this.claimer, 'collect');
  }

  /** s takes the pile (under their stack) and flips next. */
  take(s, kind, why) {
    this.stacks[s].unshift(...this.pile);
    const got = this.pile.length;
    this.pile = [];
    this.burned = 0;
    this.challenge = null;
    this.claimer = null;
    this.n++;
    this.log({ by: s, kind, why, got });
    if (!this.stacks[1 - s].length) return this.finish(s);
    this.turn = s;
    this.phase = 'taken';
    this.deadline = null;
    this.arm(TIMING.takenMs, 'toPlay');
  }

  slap(s, n) {
    if (n !== this.n || this.ctx.now() < this.blockUntil[s]) return; // (a slap at a pile that's gone)
    const why = slappable(this.pile, this.rule);
    if (why) return this.take(s, 'slap', why);
    // A wrong slap: a card under the pile, if there's one to give.
    this.blockUntil[s] = this.ctx.now() + TIMING.badMs;
    if (this.stacks[s].length) {
      this.pile.unshift(this.stacks[s].pop());
      this.burned++;
    }
    this.lastMove = { by: s, kind: 'bad', at: this.n };
    // Their last card under the pile, with nothing to come: if the other can't flip either, it's over.
    if (!this.stacks[0].length && !this.stacks[1].length && this.phase === 'play') return this.finish(null);
    if (this.phase === 'play' && !this.stacks[this.turn].length) return this.toPlay();
    this.ctx.update();
  }

  /** The end (w: the winner, or null when it went on too long: more cards wins). */
  finish(w) {
    this.clearTimer();
    this.deadline = null;
    if (w === null) {
      const [a, b] = this.stacks.map((x) => x.length);
      w = a !== b ? (a > b ? 0 : 1) : this.starter;
    }
    this.winner = w;
    this.phase = 'over';
    this.turn = null;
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
    this.blockUntil = [0, 0];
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
    if (input.type === 'slap') {
      if ((this.phase === 'play' || this.phase === 'claim') && Number.isInteger(input.n)) this.slap(slot, input.n);
      return;
    }
    if (input.type === 'flip' && this.phase === 'play' && slot === this.turn && this.stacks[slot].length) this.flip(slot);
  }

  view() {
    return {
      phase: this.phase,
      n: this.n,
      top: this.pile.slice(-3),
      pileSize: this.pile.length,
      burned: this.burned,
      counts: this.stacks.map((x) => x.length),
      turn: this.turn,
      challenge: this.challenge,
      claimer: this.claimer,
      lastMove: this.lastMove,
      rule: this.rule,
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
  id: 'slap-stack',
  category: 'board',
  phoneOnly: true, // (the slap button is on your phone)
  handheld: true,
  music: 'action',
  name: 'Slap Stack',
  tagline: 'Flip in turn, slap a double or a sandwich first, and win every card in the deck.',
  create: (ctx) => new SlapStack(ctx),
};
