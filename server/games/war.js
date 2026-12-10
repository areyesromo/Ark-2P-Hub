// War: a deck of 52 split between you. Both turn over a card; the higher (Ace high) takes both, to
// the bottom of their pile. A tie is a war: each puts three cards face down, then turns another,
// and the winner takes the lot (a tie again: war again).
//   - Classic: you turn over the top card of your pile.
//   - Pick from three: you hold the top three of your pile and choose which to play.
//   - Out of cards, you lose. The quick game stops after 60 turns: most cards wins.
// (Short of cards for a war, you put down what you can and keep one to play.)

import { settingOf } from './options.js';

export const SUITS = ['s', 'h', 'd', 'c'];
export const WAR_DOWN = 3;
export const QUICK_TURNS = 60;
export const MAX_TURNS = 600; // a game that goes on and on: most cards wins
export const TIMING = { turnMs: 12000, showMs: 1600, warMs: 1200 };

export const rankOf = (c) => Number(c.slice(0, -1)); // 2..14 (Ace 14)

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class War {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.pick = settingOf(ctx, 'mode', 'classic') === 'pick';
    this.quick = settingOf(ctx, 'length', 'quick') === 'quick';
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    const deck = [];
    for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push(r + s);
    shuffle(deck, this.rng);
    // Your pile: index 0 is the top. In pick mode the top three are your hand.
    this.piles = [deck.filter((_, i) => i % 2 === 0), deck.filter((_, i) => i % 2 === 1)];
    this.pot = []; // the cards face down in a war
    this.played = [null, null];
    this.chosen = [null, null];
    this.wars = 0;
    this.turns = 0;
    this.winner = null;
    this.last = null; // the last turn: { cards, wonBy, got, war }
    this.n = 0;
    this.beginTurn();
  }

  handSize(s) {
    return Math.min(this.pick ? 3 : 1, this.piles[s].length);
  }

  beginTurn() {
    if (this.piles[0].length === 0 || this.piles[1].length === 0) return this.finish();
    this.phase = 'choose';
    this.chosen = [null, null];
    this.played = [null, null];
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    for (const s of [0, 1]) if (this.chosen[s] === null) this.chosen[s] = Math.floor(this.rng() * this.handSize(s));
    this.reveal();
  }

  choose(s, i) {
    this.chosen[s] = i;
    if (this.chosen[0] !== null && this.chosen[1] !== null) return this.reveal();
    this.ctx.update();
  }

  reveal() {
    this.clearTimer();
    this.deadline = null;
    this.played = [0, 1].map((s) => this.piles[s].splice(this.chosen[s], 1)[0]);
    const [a, b] = this.played.map(rankOf);
    this.n++;
    this.phase = 'show';
    if (a === b) {
      // War: three down each (keeping one to play), then turn again.
      this.pot.push(...this.played);
      for (const s of [0, 1]) {
        const p = this.piles[s];
        const down = Math.min(WAR_DOWN, Math.max(0, p.length - 1)); // (keep one to play)
        // (Classic: the next ones off the top. Picking: the ones under your three, as far as they go.)
        const at = this.pick ? Math.max(1, Math.min(this.handSize(s), p.length - down)) : 0;
        this.pot.push(...p.splice(at, down));
      }
      this.wars++;
      this.last = { cards: this.played.slice(), war: true, wonBy: null, got: 0 };
      if (this.piles[0].length === 0 || this.piles[1].length === 0) return this.arm(TIMING.showMs, 'finish');
      return this.arm(TIMING.warMs, 'beginTurn');
    }
    const w = a > b ? 0 : 1;
    const won = [...this.played, ...this.pot];
    shuffle(won, this.rng); // (they go under in any order)
    this.piles[w].push(...won);
    this.last = { cards: this.played.slice(), war: false, wonBy: w, got: won.length, wars: this.wars };
    this.pot = [];
    this.wars = 0;
    this.turns++;
    if (this.piles[1 - w].length === 0) return this.arm(TIMING.showMs, 'finish');
    if ((this.quick && this.turns >= QUICK_TURNS) || this.turns >= MAX_TURNS) return this.arm(TIMING.showMs, 'finish');
    this.arm(TIMING.showMs, 'beginTurn');
  }

  finish() {
    this.clearTimer();
    this.deadline = null;
    const [a, b] = this.piles.map((p) => p.length);
    this.winner = a !== b ? (a > b ? 0 : 1) : this.last && this.last.wonBy !== null ? this.last.wonBy : 0;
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
    if (this.phase !== 'choose' || this.chosen[slot] !== null) return;
    if (input.type !== 'play') return;
    const i = input.i === undefined ? 0 : input.i;
    if (Number.isInteger(i) && i >= 0 && i < this.handSize(slot)) this.choose(slot, i);
  }

  view(viewer) {
    return {
      phase: this.phase,
      pick: this.pick,
      quick: this.quick,
      turns: this.turns,
      turnsLeft: this.quick ? QUICK_TURNS - this.turns : null,
      counts: this.piles.map((p) => p.length),
      // Your hand (pick mode): the top three of your pile. Classic: nothing to see before it turns.
      hand: viewer !== null && this.pick ? this.piles[viewer].slice(0, this.handSize(viewer)) : null,
      ready: this.chosen.map((c) => c !== null),
      played: this.phase === 'show' || this.phase === 'over' ? this.played : [null, null],
      pot: this.pot.length,
      wars: this.wars,
      last: this.last,
      n: this.n,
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
  id: 'war',
  category: 'board',
  handheld: true,
  music: 'thinking',
  name: 'War',
  tagline: 'Turn over a card, the higher takes both. A tie is war! Win every card to win.',
  create: (ctx) => new War(ctx),
};
