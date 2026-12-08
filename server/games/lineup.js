// Lineup: a 10 by 10 board of playing cards (two of every card but the Jacks, and a free corner
// in each corner). Seven cards each from two shuffled decks; on your turn play a card and put a chip
// on one of its two spaces, then draw. Five chips in a row (a free corner counts for both) make a
// line; two lines win (or one, in the quick game). Two lines may share one chip.
//   - A two-eyed Jack (♦, ♣) is wild: a chip on any empty space.
//   - A one-eyed Jack (♥, ♠) takes one of their chips off, but not one in a finished line.
//   - A card whose two spaces are both taken is dead: swap it for a new one (once a turn), then play.
//     (A one-eyed Jack with nothing to take off swaps too.)
//   - Out of time: your first card is thrown away and you draw.

import { settingOf } from './options.js';

export const SIZE = 10;
export const HAND = 7;
export const TIMING = { turnMs: 30000, playedMs: 900 };
export const MAX_TURNS = 400; // a game that goes nowhere ends on lines, then chips
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Q', 'K'];
export const SUITS = ['s', 'h', 'd', 'c'];
export const FREE = 'free';
export const CORNERS = [0, SIZE - 1, SIZE * (SIZE - 1), SIZE * SIZE - 1];

export const isWildJack = (c) => c === 'Jd' || c === 'Jc';
export const isRemoveJack = (c) => c === 'Jh' || c === 'Js';

/** The board: always the same, so you learn where the cards are (a fixed shuffle). */
export const BOARD = (() => {
  const cards = [];
  for (let k = 0; k < 2; k++) for (const s of SUITS) for (const r of RANKS) cards.push(r + s);
  let x = 20240611;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  const b = [];
  for (let i = 0; i < SIZE * SIZE; i++) b.push(CORNERS.includes(i) ? FREE : cards.pop());
  return b;
})();
/** The spaces of each card. */
export const SPACES = BOARD.reduce((m, c, i) => {
  if (c !== FREE) (m[c] = m[c] || []).push(i);
  return m;
}, {});

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

/** Every run of five spaces in a row, as lists of cells (the bot and the line check use them). */
export const WINDOWS = (() => {
  const out = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      for (const [dr, dc] of DIRS) {
        const er = r + dr * 4;
        const ec = c + dc * 4;
        if (er < 0 || er >= SIZE || ec < 0 || ec >= SIZE) continue;
        out.push([0, 1, 2, 3, 4].map((k) => (r + dr * k) * SIZE + c + dc * k));
      }
    }
  }
  return out;
})();
export const WINDOWS_AT = Array.from({ length: SIZE * SIZE }, (_, i) => WINDOWS.filter((w) => w.includes(i)));

/** Where card c can go on this board (chips: -1 empty, else the slot). */
export function spotsFor(c, chips, locked, me) {
  if (isWildJack(c)) return chips.map((x, i) => (x === -1 && BOARD[i] !== FREE ? i : -1)).filter((i) => i >= 0);
  if (isRemoveJack(c)) return chips.map((x, i) => (x === 1 - me && !locked[i] ? i : -1)).filter((i) => i >= 0);
  return (SPACES[c] || []).filter((i) => chips[i] === -1);
}
export const isDead = (c, chips) => !isWildJack(c) && !isRemoveJack(c) && (SPACES[c] || []).every((i) => chips[i] !== -1);

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class Lineup {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.target = settingOf(ctx, 'lines', 2);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.starter = 1;
  }

  start() {
    this.clearTimer();
    this.starter = 1 - this.starter;
    const deck = [];
    for (let k = 0; k < 2; k++) for (const s of SUITS) for (const r of [...RANKS, 'J']) deck.push(r + s);
    this.deck = shuffle(deck, this.rng);
    this.hands = [this.deck.splice(-HAND), this.deck.splice(-HAND)];
    this.discard = [];
    this.chips = BOARD.map(() => -1);
    this.locked = BOARD.map(() => false);
    this.lines = [[], []]; // each line: its five cells
    this.turn = this.starter;
    this.winner = null;
    this.lastMove = null;
    this.n = 0;
    this.turns = 0;
    this.beginTurn();
  }

  beginTurn() {
    if (++this.turns > MAX_TURNS) return this.finish(null);
    this.phase = 'play';
    this.swapped = false;
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    const s = this.turn;
    this.discard.push(this.hands[s].shift());
    this.draw(s);
    this.log({ by: s, kind: 'late' });
    this.next(1 - s);
  }

  draw(s) {
    if (!this.deck.length) {
      this.deck = shuffle(this.discard, this.rng);
      this.discard = [];
    }
    if (this.deck.length) this.hands[s].push(this.deck.pop());
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  /** Does cell belong to slot s (its chip, or a free corner)? */
  mine(i, s) {
    return BOARD[i] === FREE || this.chips[i] === s;
  }

  /** New lines through cell for s: five in a row, sharing no more than one chip with a line s has. */
  newLines(s, cell) {
    const found = [];
    for (const w of WINDOWS_AT[cell]) {
      if (!w.every((i) => this.mine(i, s))) continue;
      const all = [...this.lines[s], ...found];
      if (all.every((l) => l.filter((i) => w.includes(i)).length <= 1)) found.push(w);
    }
    return found;
  }

  play(s, i, cell) {
    const c = this.hands[s][i];
    if (!spotsFor(c, this.chips, this.locked, s).includes(cell)) return;
    this.hands[s].splice(i, 1);
    this.discard.push(c);
    const move = { by: s, card: c, cell };
    if (isRemoveJack(c)) {
      this.chips[cell] = -1;
      move.kind = 'remove';
    } else {
      this.chips[cell] = s;
      move.kind = 'place';
      const lines = this.newLines(s, cell);
      for (const l of lines) {
        this.lines[s].push(l);
        for (const k of l) this.locked[k] = true;
      }
      if (lines.length) move.lines = lines;
    }
    this.draw(s);
    this.log(move);
    if (this.lines[s].length >= this.target) return this.finish(s);
    this.next(1 - s);
  }

  /** A dead card: swap it for a new one (once a turn, unless nothing in your hand can be played). */
  swap(s, i) {
    const c = this.hands[s][i];
    const can = (x) => spotsFor(x, this.chips, this.locked, s).length > 0;
    if (can(c) || (this.swapped && this.hands[s].some(can))) return;
    this.swapped = true;
    this.hands[s].splice(i, 1);
    this.discard.push(c);
    this.draw(s);
    this.log({ by: s, kind: 'swap', card: c });
    this.ctx.update();
  }

  next(s) {
    this.turn = s;
    this.phase = 'played';
    this.deadline = null;
    this.arm(TIMING.playedMs, 'beginTurn');
  }

  /** The end (w: the winner, or null when the game went on too long: more lines, then chips). */
  finish(w) {
    this.clearTimer();
    this.deadline = null;
    if (w === null) {
      const [a, b] = this.lines.map((l) => l.length);
      const chips = [0, 1].map((s) => this.chips.filter((x) => x === s).length);
      w = a !== b ? (a > b ? 0 : 1) : chips[0] !== chips[1] ? (chips[0] > chips[1] ? 0 : 1) : this.starter;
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
    const i = input.i;
    if (!Number.isInteger(i) || i < 0 || i >= this.hands[slot].length) return;
    if (input.type === 'play') {
      if (Number.isInteger(input.cell) && input.cell >= 0 && input.cell < SIZE * SIZE) this.play(slot, i, input.cell);
    } else if (input.type === 'swap') this.swap(slot, i);
  }

  view(viewer) {
    return {
      phase: this.phase,
      n: this.n,
      board: BOARD,
      chips: this.chips,
      locked: this.locked,
      lines: this.lines.map((l) => l.length),
      lineCells: this.lines,
      hand: viewer === null ? null : this.hands[viewer],
      handSizes: this.hands.map((h) => h.length),
      deck: this.deck.length,
      swapped: this.swapped,
      turn: this.turn,
      lastMove: this.lastMove,
      target: this.target,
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
  id: 'lineup',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'thinking',
  name: 'Lineup',
  tagline: 'Play a card, claim its space on the board. Two lines of five win; Jacks are wild, or wipe a chip away.',
  create: (ctx) => new Lineup(ctx),
};
