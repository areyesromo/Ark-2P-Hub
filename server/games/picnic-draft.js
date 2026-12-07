// Picnic Draft: pick a card, pass the rest. A deck of 108 picnic cards. Each round you're both dealt
// ten; at the same time you each keep one (secretly, then both are shown) and swap hands, until the
// cards run out. Three rounds; what you keep scores at the end of each round:
//   Fries (14):          a pair scores 5.
//   Tacos (14):          three score 10.
//   Dumplings (14):      1, 3, 6, 10, 15 for one to five (or more).
//   Pizza (26):          1, 2 or 3 slices: the most slices scores 6, the other 3 (a tie: 3 each).
//   Sandwiches (20):     jam 1, cheese 2, club 3 points.
//   Hot sauce (6):       the next sandwich you keep after it scores three times as much.
//   Cake (10):           kept to the end of the game: the most cakes score 6 (a tie: 3 each).
//   Fork (4):            later, use it to keep two cards in one turn (the fork goes into the hand
//                        you pass on).
// The most points after three rounds wins (a tie: the most cakes). Out of time: the first card of
// your hand is kept for you.

import { settingOf } from './options.js';

export const COUNTS = { fries: 14, taco: 14, dumpling: 14, pizza1: 6, pizza2: 12, pizza3: 8, sand1: 5, sand2: 10, sand3: 5, sauce: 6, cake: 10, fork: 4 };
export const KINDS = Object.keys(COUNTS);
export const ROUNDS = 3;
export const DEAL = 10;
export const DUMPLINGS = [0, 1, 3, 6, 10, 15];
export const TIMING = { pickMs: 30000, revealMs: 1800, roundEndMs: 8000 };

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const slices = (c) => (c.startsWith('pizza') ? Number(c.slice(5)) : 0);
export const sandwich = (c) => (c.startsWith('sand') ? Number(c.slice(4)) : 0);

/** What one table scores (all but pizza, which is scored against the other): { fries, taco, dumpling, sandwich }. */
export function tableScore(table) {
  const n = (k) => table.filter((c) => c === k).length;
  let sauces = 0;
  let sand = 0;
  // Each hot sauce goes with the next sandwich kept after it.
  for (const c of table) {
    if (c === 'sauce') sauces++;
    else if (sandwich(c)) {
      sand += sandwich(c) * (sauces ? 3 : 1);
      if (sauces) sauces--;
    }
  }
  return {
    fries: Math.floor(n('fries') / 2) * 5,
    taco: Math.floor(n('taco') / 3) * 10,
    dumpling: DUMPLINGS[Math.min(5, n('dumpling'))],
    sandwich: sand,
  };
}

/** Most pizza slices: 6, the other 3 (with any); a tie 3 each (none: nothing). */
export function pizzaScores(tables) {
  const s = tables.map((t) => t.reduce((a, c) => a + slices(c), 0));
  if (s[0] === s[1]) return s[0] ? [3, 3] : [0, 0];
  const top = s[0] > s[1] ? 0 : 1;
  const out = [0, 0];
  out[top] = 6;
  out[1 - top] = s[1 - top] ? 3 : 0;
  return out;
}

/** The cakes at the end: the most score 6; a tie 3 each. */
export function cakeScores(cakes) {
  if (cakes[0] === cakes[1]) return cakes[0] ? [3, 3] : [0, 0];
  return cakes[0] > cakes[1] ? [6, 0] : [0, 6];
}

export class PicnicDraft {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.rounds = settingOf(ctx, 'rounds', ROUNDS);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    const deck = [];
    for (const k of KINDS) for (let i = 0; i < COUNTS[k]; i++) deck.push(k);
    this.deck = shuffle(deck, this.rng);
    this.round = 0;
    this.totals = [0, 0];
    this.cakes = [0, 0];
    this.history = []; // each round's scores
    this.winner = null;
    this.draw = false;
    this.final = null;
    this.n = 0;
    this.newRound();
  }

  newRound() {
    this.clearTimer();
    this.round++;
    this.hands = [this.deck.splice(-DEAL), this.deck.splice(-DEAL)];
    this.tables = [[], []];
    this.turn = 0; // picks made this round
    this.known = false; // after the first swap, you know the hand the other holds
    this.result = null;
    this.lastPicks = null;
    this.beginPick();
  }

  beginPick() {
    this.picks = [null, null];
    this.phase = 'pick';
    // The last card: kept straight away.
    if (this.hands[0].length === 1 && this.hands[1].length === 1) {
      this.picks = [[0], [0]];
      return this.reveal();
    }
    this.deadline = this.clock ? this.ctx.now() + TIMING.pickMs : null;
    this.arm(TIMING.pickMs, 'pickTimeUp');
  }

  /** Out of time: the first card is kept for whoever hasn't picked. */
  pickTimeUp() {
    for (const s of [0, 1]) if (!this.picks[s]) this.picks[s] = [0];
    this.reveal();
  }

  /** Can this player use a fork now? */
  canFork(s) {
    return this.tables[s].includes('fork') && this.hands[s].length >= 2;
  }

  reveal() {
    this.deadline = null;
    const kept = [[], []];
    for (const s of [0, 1]) {
      const idx = this.picks[s];
      const hand = this.hands[s];
      for (const i of idx) kept[s].push(hand[i]);
      this.hands[s] = hand.filter((_, i) => !idx.includes(i));
      this.tables[s].push(...kept[s]);
      if (idx.length === 2) {
        // The fork goes back into the hand being passed on.
        this.tables[s].splice(this.tables[s].indexOf('fork'), 1);
        this.hands[s].push('fork');
      }
    }
    for (const s of [0, 1]) this.cakes[s] += kept[s].filter((c) => c === 'cake').length;
    this.lastPicks = kept.map((k, s) => ({ cards: k, fork: this.picks[s].length === 2 }));
    this.n++;
    this.turn++;
    // Pass the hands.
    this.hands = [this.hands[1], this.hands[0]];
    this.known = true;
    this.phase = 'reveal';
    this.arm(TIMING.revealMs, this.hands[0].length ? 'beginPick' : 'endRound');
  }

  endRound() {
    const pizza = pizzaScores(this.tables);
    const rows = this.tables.map((t, s) => {
      const r = tableScore(t);
      r.pizza = pizza[s];
      r.total = r.fries + r.taco + r.dumpling + r.sandwich + r.pizza;
      return r;
    });
    let cake = null;
    if (this.round >= this.rounds) {
      cake = cakeScores(this.cakes);
      rows.forEach((r, s) => { r.cake = cake[s]; r.total += cake[s]; });
    }
    rows.forEach((r, s) => { this.totals[s] += r.total; });
    this.history.push(rows.map((r) => r.total));
    this.result = rows;
    if (this.round >= this.rounds) {
      const [a, b] = this.totals;
      let w = a === b ? null : a > b ? 0 : 1;
      if (w === null && this.cakes[0] !== this.cakes[1]) w = this.cakes[0] > this.cakes[1] ? 0 : 1;
      this.winner = w;
      this.draw = w === null;
      this.phase = 'over';
      this.clearTimer();
      return this.ctx.update();
    }
    this.phase = 'roundEnd';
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
    if (this.phase !== 'pick' || this.picks[slot] || input.type !== 'pick') return;
    const n = this.hands[slot].length;
    const ok = (x) => Number.isInteger(x) && x >= 0 && x < n;
    if (!ok(input.i)) return;
    let pick = [input.i];
    if (input.j !== undefined && input.j !== null) {
      // Two cards with the fork.
      if (!ok(input.j) || input.j === input.i || !this.canFork(slot)) return;
      pick = [input.i, input.j];
    }
    this.picks[slot] = pick;
    if (this.picks[0] && this.picks[1]) return this.reveal();
    this.ctx.update();
  }

  view(viewer) {
    const showPick = this.phase !== 'pick';
    return {
      phase: this.phase,
      round: this.round,
      rounds: this.rounds,
      turn: this.turn,
      n: this.n,
      hand: viewer === null ? null : this.hands[viewer],
      // Once the hands have been passed, you know what the other holds (you held it).
      theirHand: viewer === null || !this.known ? null : this.hands[1 - viewer],
      handSizes: this.hands.map((h) => h.length),
      tables: this.tables,
      picked: this.picks.map(Boolean),
      myPick: viewer === null ? null : this.picks[viewer],
      canFork: viewer === null ? false : this.phase === 'pick' && this.canFork(viewer),
      lastPicks: showPick ? this.lastPicks : null,
      cakes: this.cakes,
      totals: this.totals,
      history: this.history,
      result: this.result,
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
  id: 'picnic-draft',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'casual',
  name: 'Picnic Draft',
  tagline: 'Keep one card, pass the rest. Pair the fries, stack the dumplings, grab the most pizza and save some cake for the end.',
  create: (ctx) => new PicnicDraft(ctx),
};
