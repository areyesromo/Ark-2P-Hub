// Bomb Cards: don't draw the bomb. One bomb hides in the deck. You each start with a Defuse kit and
// five more cards (secret, on your phone). On your turn play as many cards as you like, then draw
// one from the deck to end your turn. Draw the bomb with a Defuse in hand and you use it, then put
// the bomb back in the deck anywhere you like, in secret; without one, you lose the round.
//   Skip: end your turn without drawing.       Attack: end your turn without drawing; the other
//   Peek: see the top three cards.               player takes two turns in a row.
//   Shuffle: shuffle the deck.                  Favour: the other player gives you a card of their choice.
//   A pair of the same odd card (sock, duck, pizza, hat): take a card at random from the other's hand.
// First to win two rounds (or one, or three) wins. Out of time: you draw (or, putting the bomb
// back or giving a card, a random choice is made for you).

import { settingOf } from './options.js';

export const ACTIONS = ['skip', 'attack', 'peek', 'shuffle', 'favour'];
export const ODD = ['sock', 'duck', 'pizza', 'hat'];
export const COUNTS = { skip: 4, attack: 3, peek: 4, shuffle: 3, favour: 3, sock: 4, duck: 4, pizza: 4, hat: 4 };
export const DECK_DEFUSES = 1; // besides the one each player starts with
export const DEAL = 5;
export const WINS = 2;
export const TIMING = { turnMs: 30000, defuseMs: 20000, favourMs: 15000, roundEndMs: 6000 };
const ORDER = ['defuse', ...ACTIONS, ...ODD];

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class BombCards {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.winsNeeded = settingOf(ctx, 'wins', WINS);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.scores = [0, 0];
    this.round = 0;
    this.starter = 1;
    this.winner = null;
    this.newRound();
  }

  newRound() {
    this.clearTimer();
    this.round++;
    this.starter = 1 - this.starter;
    const deck = [];
    for (const [kind, n] of Object.entries(COUNTS)) for (let i = 0; i < n; i++) deck.push(kind);
    shuffle(deck, this.rng);
    this.hands = [['defuse', ...deck.splice(-DEAL)], ['defuse', ...deck.splice(-DEAL)]];
    for (let i = 0; i < DECK_DEFUSES; i++) deck.push('defuse');
    deck.push('bomb');
    shuffle(deck, this.rng);
    this.deck = deck; // the top is the end of the array
    this.sortHands();
    // What each player knows of the deck, from the top down (null: unknown).
    this.know = [[], []];
    this.used = [0, 0]; // defuses each has used (public)
    this.turn = this.starter;
    this.turnsLeft = 1;
    this.lastMove = null;
    this.got = [null, null]; // the card you last took from the other (yours to see)
    this.discard = null; // the last card played (face up)
    this.n = 0;
    this.result = null;
    this.phase = 'play';
    this.armTurn();
  }

  sortHands() {
    for (const h of this.hands) h.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  }

  armTurn() {
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    if (this.phase === 'play') this.draw(this.turn);
    else if (this.phase === 'defuse') this.place(this.turn, Math.floor(this.rng() * (this.deck.length + 1)));
    else if (this.phase === 'favour') {
      const h = this.hands[1 - this.turn];
      this.give(1 - this.turn, h[Math.floor(this.rng() * h.length)]);
    }
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  /** The top card is drawn: everyone's knowledge shifts down one. */
  shift() {
    for (const k of this.know) k.shift();
  }

  /** End one of your turns; when they're all done, it's the other's go. */
  endTurn(s) {
    this.turnsLeft--;
    if (this.turnsLeft <= 0) {
      this.turn = 1 - s;
      this.turnsLeft = 1;
    }
    this.phase = 'play';
    this.armTurn();
  }

  draw(s) {
    const card = this.deck.pop();
    this.shift();
    if (card === 'bomb') {
      const i = this.hands[s].indexOf('defuse');
      if (i < 0) {
        this.log({ by: s, kind: 'boom' });
        return this.endRound(1 - s);
      }
      this.hands[s].splice(i, 1);
      this.used[s]++;
      this.log({ by: s, kind: 'defuse' });
      this.phase = 'defuse';
      this.deadline = this.clock ? this.ctx.now() + TIMING.defuseMs : null;
      return this.arm(TIMING.defuseMs, 'turnTimeUp');
    }
    this.hands[s].push(card);
    this.sortHands();
    this.got[s] = null;
    this.log({ by: s, kind: 'draw' });
    this.endTurn(s);
  }

  /** The defused bomb goes back `at` cards from the top (0: on top). */
  place(s, at) {
    this.deck.splice(this.deck.length - at, 0, 'bomb');
    for (const t of [0, 1]) {
      const k = this.know[t];
      if (t === s) {
        while (k.length < at) k.push(null);
        k.splice(at, 0, 'bomb');
      } else if (k.length > at) k.splice(at, 0, null);
    }
    this.log({ by: s, kind: 'placed' });
    this.endTurn(s);
  }

  give(from, card) {
    const to = 1 - from;
    this.hands[from].splice(this.hands[from].indexOf(card), 1);
    this.hands[to].push(card);
    this.sortHands();
    this.got[to] = { card, n: this.n + 1 };
    this.log({ by: from, kind: 'gave' });
    this.phase = 'play';
    this.armTurn();
  }

  playCard(s, card) {
    const hand = this.hands[s];
    hand.splice(hand.indexOf(card), 1);
    this.discard = card;
    this.log({ by: s, kind: 'play', card });
    if (card === 'skip') return this.endTurn(s);
    if (card === 'attack') {
      this.turn = 1 - s;
      this.turnsLeft = 2;
      this.phase = 'play';
      return this.armTurn();
    }
    if (card === 'peek') {
      const k = this.know[s];
      for (let i = 0; i < Math.min(3, this.deck.length); i++) k[i] = this.deck[this.deck.length - 1 - i];
    } else if (card === 'shuffle') {
      shuffle(this.deck, this.rng);
      this.know = [[], []];
    } else if (card === 'favour') {
      if (!this.hands[1 - s].length) return this.ctx.update();
      this.phase = 'favour';
      this.deadline = this.clock ? this.ctx.now() + TIMING.favourMs : null;
      return this.arm(TIMING.favourMs, 'turnTimeUp');
    }
    this.ctx.update();
  }

  pair(s, kind) {
    const hand = this.hands[s];
    for (let i = 0; i < 2; i++) hand.splice(hand.indexOf(kind), 1);
    this.discard = kind;
    const theirs = this.hands[1 - s];
    let card = null;
    if (theirs.length) {
      card = theirs.splice(Math.floor(this.rng() * theirs.length), 1)[0];
      hand.push(card);
      this.sortHands();
    }
    this.got[s] = card ? { card, n: this.n + 1 } : null;
    this.log({ by: s, kind: 'pair', card: kind, took: !!card });
  }

  endRound(w) {
    this.clearTimer();
    this.deadline = null;
    this.scores[w]++;
    this.result = { winner: w, bomb: 1 - w };
    if (this.scores[w] >= this.winsNeeded) {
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
    if (this.phase === 'favour') {
      if (slot !== 1 - this.turn || input.type !== 'give' || !this.hands[slot].includes(input.card)) return;
      return this.give(slot, input.card);
    }
    if (slot !== this.turn) return;
    if (this.phase === 'defuse') {
      if (input.type !== 'place' || !Number.isInteger(input.at) || input.at < 0 || input.at > this.deck.length) return;
      return this.place(slot, input.at);
    }
    if (this.phase !== 'play') return;
    if (input.type === 'draw') return this.draw(slot);
    if (input.type === 'play' && ACTIONS.includes(input.card) && this.hands[slot].includes(input.card)) return this.playCard(slot, input.card);
    if (input.type === 'pair' && ODD.includes(input.kind) && this.hands[slot].filter((c) => c === input.kind).length >= 2) {
      this.pair(slot, input.kind);
      return this.ctx.update();
    }
  }

  view(viewer) {
    return {
      phase: this.phase,
      round: this.round,
      n: this.n,
      deck: this.deck.length,
      hand: viewer === null ? null : this.hands[viewer],
      handSizes: this.hands.map((h) => h.length),
      // What you know of the deck, from the top down (null: unknown): yours alone.
      know: viewer === null ? null : this.know[viewer].slice(0, this.deck.length),
      got: viewer === null ? null : this.got[viewer],
      used: this.used,
      discard: this.discard,
      turn: this.turn,
      turnsLeft: this.turnsLeft,
      lastMove: this.lastMove,
      result: this.result,
      scores: this.scores,
      winsNeeded: this.winsNeeded,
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
  id: 'bomb-cards',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'tense',
  name: 'Bomb Cards',
  tagline: "One bomb hides in the deck. Skip, attack, peek and steal so it's the other player who draws it without a Defuse.",
  create: (ctx) => new BombCards(ctx),
};
