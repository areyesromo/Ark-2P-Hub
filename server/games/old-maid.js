// Old Maid: a deck of 52 and one Old Maid card, all dealt out. Pairs (two of a rank) go down at once.
//   - Take turns taking a card, face down, from the other's hand. Make a pair with it and it goes down.
//   - The card you take goes to the right-hand end of your hand, where everyone can see it land. If they
//     took your Old Maid, your phone shows where it went. Shuffle your hand (while it's their turn to
//     take) to hide it again.
//   - Whoever's left holding the Old Maid loses. One game, or best of three.

import { settingOf } from './options.js';

export const MAID = 'M';
export const TIMING = { turnMs: 20000, playedMs: 1100, roundEndMs: 6000 };
export const MAX_SHUFFLES = 3; // a turn, so the other can still take

export const rankOf = (c) => (c === MAID ? 0 : Number(c.slice(0, -1)));

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class OldMaid {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.need = settingOf(ctx, 'games', 1) === 3 ? 2 : 1; // wins to take the match
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.wins = [0, 0];
    this.round = 0;
    this.starter = 1;
    this.winner = null;
    this.newRound();
  }

  newRound() {
    this.clearTimer();
    this.round++;
    this.starter = 1 - this.starter;
    this.nextId = 1;
    const deck = [MAID];
    for (const s of ['s', 'h', 'd', 'c']) for (let r = 1; r <= 13; r++) deck.push(r + s);
    shuffle(deck, this.rng);
    // Each card in a hand has an id: the back everyone sees. Shuffling gives new ones.
    this.hands = [[], []];
    deck.forEach((c, i) => this.hands[(i + this.starter) % 2].push({ id: this.nextId++, c }));
    this.pairs = [[], []]; // the ranks each has put down
    for (const s of [0, 1]) this.dropPairs(s);
    this.turn = this.starter;
    this.loser = null;
    this.maidFrom = null; // who the Old Maid was last taken from (they saw where it went)
    this.maidId = null;
    this.lastMove = null;
    this.n = 0;
    this.beginTurn();
  }

  // Put down every pair in a hand.
  dropPairs(s) {
    const h = this.hands[s];
    const made = [];
    for (let i = 0; i < h.length; i++) {
      if (h[i].c === MAID) continue;
      const j = h.findIndex((x, k) => k > i && x.c !== MAID && rankOf(x.c) === rankOf(h[i].c));
      if (j < 0) continue;
      made.push([h[i].c, h[j].c]);
      h.splice(j, 1);
      h.splice(i, 1);
      i--;
    }
    for (const p of made) this.pairs[s].push(p);
    return made;
  }

  beginTurn() {
    if (this.hands[0].length + this.hands[1].length <= 1) return this.endRound();
    // With nothing in your hand you're safe: the other is the one taking.
    if (!this.hands[1 - this.turn].length) this.turn = 1 - this.turn;
    this.phase = 'play';
    this.point = null;
    this.shuffles = 0;
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    const from = this.hands[1 - this.turn];
    const pick = this.point !== null && from.some((x) => x.id === this.point) ? this.point : from[Math.floor(this.rng() * from.length)].id;
    this.take(this.turn, pick, true);
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  take(s, id, late) {
    const from = this.hands[1 - s];
    const i = from.findIndex((x) => x.id === id);
    if (i < 0) return;
    const card = from.splice(i, 1)[0];
    if (card.c === MAID) {
      this.maidFrom = 1 - s;
      this.maidId = id;
    }
    this.hands[s].push(card);
    const made = this.dropPairs(s);
    this.log({ by: s, kind: 'take', id, pair: made.length ? made[0] : null, late: !!late });
    this.turn = 1 - s;
    if (this.hands[0].length + this.hands[1].length <= 1) return this.endRound();
    this.phase = 'played';
    this.deadline = null;
    this.arm(TIMING.playedMs, 'beginTurn');
  }

  endRound() {
    this.clearTimer();
    this.deadline = null;
    this.loser = this.hands[0].some((x) => x.c === MAID) ? 0 : 1;
    const w = 1 - this.loser;
    this.wins[w]++;
    this.turn = null;
    if (this.wins[w] >= this.need) {
      this.winner = w;
      this.phase = 'over';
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
    if (this.phase !== 'play') return;
    const from = this.hands[1 - this.turn];
    const has = (id) => Number.isInteger(id) && from.some((x) => x.id === id);
    if (slot === this.turn && input.type === 'point' && has(input.id)) {
      this.point = input.id;
      return this.ctx.update();
    }
    if (slot === this.turn && input.type === 'take' && has(input.id)) return this.take(slot, input.id);
    if (slot !== this.turn && input.type === 'shuffle' && this.shuffles < MAX_SHUFFLES && from.length > 1) {
      shuffle(from, this.rng);
      for (const x of from) x.id = this.nextId++;
      this.shuffles++;
      this.point = null;
      this.log({ by: slot, kind: 'shuffle' });
      this.ctx.update();
    }
  }

  view(viewer) {
    return {
      phase: this.phase,
      round: this.round,
      need: this.need,
      wins: this.wins,
      turn: this.turn,
      // The backs everyone sees, in order; your own hand face up.
      backs: this.hands.map((h) => h.map((x) => x.id)),
      hand: viewer === null ? null : this.hands[viewer].map((x) => ({ ...x })),
      pairs: this.pairs.map((p) => p.length),
      point: this.point,
      // Where your Old Maid went when they took it (until they shuffle).
      maidAt: viewer !== null && viewer === this.maidFrom && this.hands[1 - viewer].some((x) => x.id === this.maidId) ? this.maidId : null,
      // You took their Old Maid, so they know where it is in your hand (until you shuffle).
      maidKnown: viewer !== null && viewer !== this.maidFrom && this.maidFrom !== null && this.hands[viewer].some((x) => x.id === this.maidId),
      shuffles: this.shuffles,
      n: this.n,
      lastMove: this.lastMove,
      loser: this.loser,
      // The last card, shown once it's over.
      maid: this.loser !== null ? MAID : null,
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
  id: 'old-maid',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'thinking',
  name: 'Old Maid',
  tagline: 'Pair off and take turns pulling a card from each other. Don’t get stuck with the Old Maid!',
  create: (ctx) => new OldMaid(ctx),
};
