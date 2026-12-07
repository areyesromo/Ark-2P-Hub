// Cheat: be first to get rid of your cards, lying when you have to. A shuffled 52-card deck: you
// each get 20 (secret, on your phone) and 12 go aside unseen, so neither of you can work out the
// other's hand. On your turn lay one to four cards face down and say what they are: all the same
// rank, and the rank on the pile or one either side of it (an Ace sits next to the King and the
// Two). An empty pile takes any rank. Then it's the other's turn: they either call "Cheat!" on what
// you just laid, or play on (and let it stand). A call turns your cards over: if any isn't what
// you said, you pick up the whole pile; if they were all true, the caller picks it up. Whoever was
// right starts the next pile. Lay your last cards and the other gets a last chance to call: get
// away with it and you win the round (a round that runs to 150 lays goes to the smaller hand). Out of time: a card is laid for you (or, at the end, it stands).

import { settingOf } from './options.js';

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUITS = ['S', 'H', 'D', 'C'];
export const DEAL = 20;
export const MAX_LAYS = 150; // a round this long goes to the smaller hand
export const WINS = 2;
export const TIMING = { turnMs: 30000, revealMs: 3500, roundEndMs: 6000 };

export const rankOf = (c) => c.slice(0, -1);
const rankIndex = (r) => RANKS.indexOf(r);

/** The ranks you may say next: any on an empty pile, else the pile's rank or one either side. */
export function claimsAfter(rank) {
  if (!rank) return RANKS.slice();
  const i = rankIndex(rank);
  return [RANKS[(i + 12) % 13], rank, RANKS[(i + 1) % 13]];
}

export const sortHand = (h) => h.sort((a, b) => rankIndex(rankOf(a)) - rankIndex(rankOf(b)) || SUITS.indexOf(a.slice(-1)) - SUITS.indexOf(b.slice(-1)));

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class Cheat {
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
    const deck = shuffle(SUITS.flatMap((s) => RANKS.map((r) => r + s)), this.rng);
    this.hands = [sortHand(deck.splice(-DEAL)), sortHand(deck.splice(-DEAL))];
    this.aside = deck; // never seen
    this.pile = []; // every card laid since the pile was last picked up
    this.mine = [[], []]; // the cards each of you laid on this pile (yours to know)
    this.rank = null; // the rank last said
    this.prevRank = null; // the rank said before that (what the last lay had to follow)
    this.last = null; // { by, claim, count, cards }: the last lay, while it can still be called
    this.reveal = null; // { by, caller, claim, cards, lie, taker, n }: the last call, face up
    this.lays = 0;
    this.taken = [0, 0]; // piles each of you has picked up this round
    // Cards each of you knows went into the other's hand: the ones turned over in a call they
    // picked up. (Kept until a call shows them again or you pick them up.)
    this.known = [[], []];
    this.lastMove = null;
    this.n = 0;
    this.result = null;
    this.turn = this.starter;
    this.phase = 'play';
    this.armTurn();
  }

  armTurn() {
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    if (this.phase === 'last') return this.accept(this.turn);
    // A card is laid for you: a true one if you have one, else your first card as the pile's rank.
    const s = this.turn;
    const ok = claimsAfter(this.rank);
    const hand = this.hands[s];
    const card = hand.find((c) => ok.includes(rankOf(c))) || hand[0];
    const claim = ok.includes(rankOf(card)) ? rankOf(card) : this.rank || rankOf(card);
    this.lay(s, [card], claim, true);
  }

  lay(s, cards, claim, late) {
    const hand = this.hands[s];
    this.hands[s] = hand.filter((c) => !cards.includes(c));
    this.pile.push(...cards);
    this.mine[s].push(...cards);
    this.prevRank = this.rank;
    this.rank = claim;
    this.last = { by: s, claim, count: cards.length, cards };
    this.lastMove = { by: s, kind: 'lay', claim, count: cards.length, late: !!late, n: ++this.n };
    this.turn = 1 - s;
    if (++this.lays >= MAX_LAYS && this.hands[s].length) {
      const [a, b] = this.hands.map((h) => h.length);
      if (a !== b) return this.endRound(a < b ? 0 : 1, true);
    }
    // Your last cards: the other gets one chance to call.
    this.phase = this.hands[s].length ? 'play' : 'last';
    this.armTurn();
  }

  /** The other lets your last cards stand: you win the round. */
  accept(s) {
    this.lastMove = { by: s, kind: 'accept', n: ++this.n };
    this.endRound(1 - s);
  }

  call(s) {
    const l = this.last;
    const lie = l.cards.some((c) => rankOf(c) !== l.claim);
    const taker = lie ? l.by : s;
    this.reveal = { by: l.by, caller: s, claim: l.claim, cards: l.cards, lie, taker, n: this.n + 1 };
    this.lastMove = { by: s, kind: 'call', lie, n: ++this.n };
    const other = 1 - taker;
    const shown = new Set(l.cards);
    this.known[other] = [...this.known[other].filter((c) => !shown.has(c)), ...shown];
    this.known[taker] = this.known[taker].filter((c) => !l.cards.includes(c) && !this.pile.includes(c));
    this.hands[taker] = sortHand([...this.hands[taker], ...this.pile]);
    this.taken[taker]++;
    this.pile = [];
    this.mine = [[], []];
    this.rank = null;
    this.prevRank = null;
    this.last = null;
    this.wentOut = this.phase === 'last' && !lie ? l.by : null;
    this.turn = 1 - taker; // whoever was right starts the next pile
    this.phase = 'reveal';
    this.deadline = null;
    this.arm(TIMING.revealMs, 'afterReveal');
  }

  afterReveal() {
    if (this.wentOut !== null) return this.endRound(this.wentOut);
    this.phase = 'play';
    this.armTurn();
  }

  endRound(w, long) {
    this.clearTimer();
    this.deadline = null;
    this.scores[w]++;
    this.result = { winner: w, long: !!long };
    this.turn = null;
    this.last = null;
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
    if (slot !== this.turn) return;
    const canCall = this.last && this.last.by !== slot;
    if (this.phase === 'last') {
      if (input.type === 'call') return this.call(slot);
      if (input.type === 'accept') return this.accept(slot);
      return;
    }
    if (this.phase !== 'play') return;
    if (input.type === 'call' && canCall) return this.call(slot);
    if (input.type !== 'lay' || !Array.isArray(input.cards) || typeof input.claim !== 'string') return;
    const cards = input.cards;
    if (cards.length < 1 || cards.length > 4 || new Set(cards).size !== cards.length) return;
    if (!cards.every((c) => typeof c === 'string' && this.hands[slot].includes(c))) return;
    if (!claimsAfter(this.rank).includes(input.claim)) return;
    this.lay(slot, cards, input.claim);
  }

  view(viewer) {
    return {
      phase: this.phase,
      round: this.round,
      n: this.n,
      hand: viewer === null ? null : this.hands[viewer],
      handSizes: this.hands.map((h) => h.length),
      pile: this.pile.length,
      // What you laid on this pile (you know your own cards): yours alone.
      mine: viewer === null ? null : this.mine[viewer],
      // Cards you know are in their hand (or that they've laid since): yours alone.
      known: viewer === null ? null : this.known[viewer],
      aside: this.aside.length,
      rank: this.rank,
      prevRank: this.prevRank,
      claims: claimsAfter(this.rank),
      last: this.last && { by: this.last.by, claim: this.last.claim, count: this.last.count },
      reveal: this.reveal,
      taken: this.taken,
      lays: this.lays,
      maxLays: MAX_LAYS,
      turn: this.turn,
      lastMove: this.lastMove,
      result: this.result,
      // The hands are shown when the round ends.
      hands: this.phase === 'roundEnd' || this.phase === 'over' ? this.hands : null,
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
  id: 'cheat',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'sneaky',
  name: 'Cheat',
  tagline: 'Lay cards face down and say what they are. Lie when you must, call "Cheat!" when they do. First to empty their hand wins.',
  create: (ctx) => new Cheat(ctx),
};
