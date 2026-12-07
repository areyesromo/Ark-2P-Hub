// Palace Letters: get your letter to the Princess. A tiny deck of 16 cards: one is set aside unseen
// and three more face up (for two players), and you each get one card (secret, on your phone). On
// your turn draw a card, then play one of your two; the other stays in your hand. Each card does
// something when you play it:
//   1 Guard (5):    name a card (not a Guard): if they hold it, they're out.
//   2 Seer (2):     look at their card.
//   3 Duelist (2):  compare cards in secret; the lower is out (a tie, nothing).
//   4 Healer (2):   nothing can touch you until your next turn.
//   5 Wizard (2):   a player (you or them) throws away their card and draws another.
//   6 King (1):     swap cards with them.
//   7 Duchess (1):  nothing, but you must play her if your other card is the King or a Wizard.
//   8 Princess (1): if you ever play or throw her away, you're out.
// A card aimed at a player under the Healer does nothing. The round ends when one of you is out, or
// the deck runs dry: then the higher card wins (a tie: the higher total played). Win a round, take
// a token; first to five tokens (or three, or seven) wins. Out of time: one of your cards is played
// for you, at random.

import { settingOf } from './options.js';

export const KINDS = ['guard', 'seer', 'duelist', 'healer', 'wizard', 'king', 'duchess', 'princess'];
export const COUNTS = { guard: 5, seer: 2, duelist: 2, healer: 2, wizard: 2, king: 1, duchess: 1, princess: 1 };
export const WINS = 5;
export const TIMING = { turnMs: 30000, playedMs: 2200, roundEndMs: 6000 };

/** A card's kind and number: 'wizard:2' -> 'wizard', 5. */
export const kindOf = (c) => c.split(':')[0];
export const rankOf = (c) => KINDS.indexOf(kindOf(c)) + 1;

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Must the Duchess be played from this hand? */
export const mustDuchess = (hand) => hand.some((c) => kindOf(c) === 'duchess') && hand.some((c) => kindOf(c) === 'king' || kindOf(c) === 'wizard');

export class PalaceLetters {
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
    const deck = [];
    for (const k of KINDS) for (let i = 1; i <= COUNTS[k]; i++) deck.push(k + ':' + i);
    shuffle(deck, this.rng);
    this.aside = deck.pop(); // unseen
    this.faceUp = [deck.pop(), deck.pop(), deck.pop()];
    this.hands = [[deck.pop()], [deck.pop()]];
    this.deck = deck;
    this.played = [[], []]; // each player's cards played and thrown away, in order (public)
    this.safe = [false, false]; // under the Healer
    // What each of you knows of the other's card (a card id), from a Seer, a duel or a swap.
    this.known = [null, null];
    this.seen = [null, null]; // your last private look: { card, why, n }
    this.lastMove = null;
    this.n = 0;
    this.result = null;
    this.turn = this.starter;
    this.beginTurn();
  }

  beginTurn() {
    const s = this.turn;
    this.safe[s] = false;
    if (!this.deck.length) return this.endByDeck();
    this.hands[s].push(this.deck.pop());
    this.phase = 'play';
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  /** Out of time: one of your cards at random (the Duchess if she must go, never the Princess). */
  turnTimeUp() {
    const s = this.turn;
    const hand = this.hands[s];
    let card = mustDuchess(hand) ? hand.find((c) => kindOf(c) === 'duchess') : hand[Math.floor(this.rng() * hand.length)];
    if (kindOf(card) === 'princess') card = hand.find((c) => c !== card);
    const guess = KINDS[1 + Math.floor(this.rng() * 7)];
    this.play(s, card, { guess, target: 'them' }, true);
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  /** Someone's card leaves their hand (on the table, face up); the other's knowledge of it goes. */
  discard(s, card) {
    this.hands[s] = this.hands[s].filter((c) => c !== card);
    this.played[s].push(card);
    if (this.known[1 - s] === card) this.known[1 - s] = null;
  }

  play(s, card, opts, late) {
    const o = 1 - s;
    this.discard(s, card);
    const kind = kindOf(card);
    const blocked = this.safe[o]; // the Healer
    const move = { by: s, kind: 'play', card, late: !!late };
    let out = null;
    if (kind === 'guard') {
      move.guess = opts.guess;
      if (blocked) move.blocked = true;
      else if (kindOf(this.hands[o][0]) === opts.guess) { move.hit = true; out = o; }
      else move.hit = false;
    } else if (kind === 'seer') {
      if (blocked) move.blocked = true;
      else {
        this.known[s] = this.hands[o][0];
        this.seen[s] = { card: this.hands[o][0], why: 'seer', n: this.n + 1 };
      }
    } else if (kind === 'duelist') {
      if (blocked) move.blocked = true;
      else {
        const mine = this.hands[s][0];
        const theirs = this.hands[o][0];
        this.seen[s] = { card: theirs, mine, why: 'duel', n: this.n + 1 };
        this.seen[o] = { card: mine, mine: theirs, why: 'duel', n: this.n + 1 };
        const d = rankOf(mine) - rankOf(theirs);
        if (d > 0) out = o;
        else if (d < 0) out = s;
        else { this.known[s] = theirs; this.known[o] = mine; move.tie = true; }
        if (out !== null) move.loser = out;
      }
    } else if (kind === 'healer') this.safe[s] = true;
    else if (kind === 'wizard') {
      const t = opts.target === 'me' || blocked ? s : o;
      move.target = t;
      if (blocked && opts.target !== 'me') move.blocked = true;
      const old = this.hands[t][0];
      this.discard(t, old);
      move.dropped = old;
      if (kindOf(old) === 'princess') out = t;
      else if (this.deck.length) this.hands[t].push(this.deck.pop());
      else {
        // The deck is dry: the card set aside at the start.
        this.hands[t].push(this.aside);
        this.aside = null;
      }
      if (this.known[1 - t] === old) this.known[1 - t] = null;
    } else if (kind === 'king') {
      if (blocked) move.blocked = true;
      else {
        const mine = this.hands[s][0];
        const theirs = this.hands[o][0];
        this.hands[s] = [theirs];
        this.hands[o] = [mine];
        // You each know what you handed over.
        this.known[s] = mine;
        this.known[o] = theirs;
        this.seen[s] = { card: theirs, why: 'king', n: this.n + 1 };
        this.seen[o] = { card: mine, why: 'king', n: this.n + 1 };
      }
    } else if (kind === 'princess') out = s;
    this.log(move);
    if (out !== null) {
      // The one who's out shows their card.
      for (const c of this.hands[out].slice()) this.discard(out, c);
      return this.endRound(1 - out, 'out');
    }
    this.phase = 'played';
    this.deadline = null;
    this.arm(TIMING.playedMs, 'nextTurn');
  }

  nextTurn() {
    this.turn = 1 - this.turn;
    this.beginTurn();
  }

  /** The deck is dry: the higher card wins (a tie, the higher total played). */
  endByDeck() {
    const r = this.hands.map((h) => rankOf(h[0]));
    let w = r[0] === r[1] ? null : r[0] > r[1] ? 0 : 1;
    if (w === null) {
      const t = this.played.map((p) => p.reduce((a, c) => a + rankOf(c), 0));
      w = t[0] === t[1] ? null : t[0] > t[1] ? 0 : 1;
    }
    this.endRound(w, 'deck');
  }

  endRound(w, how) {
    this.clearTimer();
    this.deadline = null;
    if (w !== null) this.scores[w]++;
    this.result = { winner: w, how };
    this.turn = null;
    if (w !== null) this.starter = w; // the winner starts the next round
    if (w !== null && this.scores[w] >= this.winsNeeded) {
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
    if (this.phase !== 'play' || slot !== this.turn || input.type !== 'play') return;
    const hand = this.hands[slot];
    const card = input.card;
    if (typeof card !== 'string' || !hand.includes(card)) return;
    const kind = kindOf(card);
    if (kind === 'princess') return; // (never on purpose)
    if (mustDuchess(hand) && kind !== 'duchess') return;
    if (kind === 'guard' && (!KINDS.includes(input.guess) || input.guess === 'guard')) return;
    if (kind === 'wizard' && input.target !== 'me' && input.target !== 'them') return;
    this.play(slot, card, { guess: input.guess, target: input.target });
  }

  view(viewer) {
    const ended = this.phase === 'roundEnd' || this.phase === 'over';
    return {
      phase: this.phase,
      round: this.round,
      n: this.n,
      hand: viewer === null ? null : this.hands[viewer],
      handSizes: this.hands.map((h) => h.length),
      // The cards left at the end are shown (and the one set aside).
      hands: ended ? this.hands : null,
      aside: ended ? this.aside : null,
      faceUp: this.faceUp,
      deck: this.deck.length,
      played: this.played,
      safe: this.safe,
      // Their card as you know it (from a Seer, a duel or a swap): yours alone.
      known: viewer === null ? null : this.known[viewer],
      // Your card as they know it (you saw them look): yours alone.
      exposed: viewer === null ? null : this.known[1 - viewer],
      seen: viewer === null ? null : this.seen[viewer],
      turn: this.turn,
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
  id: 'palace-letters',
  category: 'board',
  phoneOnly: true, // (your card is secret)
  handheld: true,
  music: 'sneaky',
  name: 'Palace Letters',
  tagline: 'One card in your hand, sixteen in the deck. Guess, peek, duel and swap to knock the other out, or hold the highest card at the end.',
  create: (ctx) => new PalaceLetters(ctx),
};
