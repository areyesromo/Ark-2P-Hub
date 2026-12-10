// Pinochle for two. A 48-card deck: two each of 9, J, Q, K, 10 and A in four suits (in that order,
// low to high: the 10 beats the King). 12 cards each; the next is turned up for trumps (a 9 there:
// 10 points to the dealer) and the rest is the stock.
//   - While there's stock: play tricks without having to follow suit. Whoever takes a trick may lay
//     down one meld (it stays in their hand, and can still be played), then the winner draws from
//     the stock and the other draws after (the last card is the turned-up trump).
//   - Melds: trump run (A 10 K Q J) 150; royal marriage (trump K Q) 40; marriage (K Q) 20; pinochle
//     (Q♠ J♦) 40, double pinochle 300; aces round (one each suit) 100, kings 80, queens 60, jacks 40;
//     dix (trump 9) 10, swapped for the turned-up trump while it's there. Each meld needs a card from
//     your hand, and a melded card can go in another kind of meld but not the same kind again.
//   - The last 12 tricks: follow suit and win the trick if you can; if you can't follow, trump if you can.
//   - Taken in tricks: each A, 10 and K is 10, and the last trick 10 more (250 a hand).
// Melds and tricks add to your score; first to 1000 (or 500) at the end of a hand wins.

import { settingOf } from './options.js';

export const TARGET = 1000;
export const MAX_HANDS = 16; // then the higher score wins (level: one more hand)
export const TIMING = { turnMs: 25000, meldMs: 20000, trickMs: 1300, handEndMs: 8000 };
export const FACES = ['9', 'J', 'Q', 'K', '10', 'A']; // low to high
export const SUITS = ['S', 'H', 'D', 'C'];
export const faceOf = (c) => c.slice(0, -2);
export const suitOf = (c) => c.slice(-2, -1);
export const powerOf = (c) => FACES.indexOf(faceOf(c));
export const counts = (c) => ['A', '10', 'K'].includes(faceOf(c));
const order = (a, b) => SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)) || powerOf(b) - powerOf(a) || (a < b ? -1 : 1);

/** Who takes a trick of two cards (the first led): the higher trump, else the higher of the led suit; a tie, the leader. */
export function trickWinner(first, second, trump) {
  if (suitOf(second) === suitOf(first)) return powerOf(second) > powerOf(first) ? 1 : 0;
  return suitOf(second) === trump ? 1 : 0;
}

/** The cards `hand` may play. Leading, or while there's stock: any. The last 12: follow and beat if you can, else trump. */
export function legalPlays(hand, lead, trump, strict) {
  if (!lead || !strict) return hand.slice();
  const follow = hand.filter((c) => suitOf(c) === suitOf(lead));
  if (follow.length) {
    const higher = follow.filter((c) => powerOf(c) > powerOf(lead));
    return higher.length ? higher : follow;
  }
  const trumps = hand.filter((c) => suitOf(c) === trump);
  return trumps.length ? trumps : hand.slice();
}

// The kinds of meld: name, class (a card can't be in two melds of the same class), points, faces needed.
export function meldKinds(trump) {
  const kinds = [
    { id: 'run', name: 'Trump run', cls: 'A', points: 150, need: ['A', '10', 'K', 'Q', 'J'].map((f) => f + trump) },
    { id: 'royal', name: 'Royal marriage', cls: 'A', points: 40, need: ['K' + trump, 'Q' + trump] },
  ];
  for (const s of SUITS) if (s !== trump) kinds.push({ id: 'marriage' + s, name: 'Marriage', cls: 'A', points: 20, need: ['K' + s, 'Q' + s] });
  kinds.push({ id: 'double', name: 'Double pinochle', cls: 'B', points: 300, need: ['QS', 'QS', 'JD', 'JD'] });
  kinds.push({ id: 'pinochle', name: 'Pinochle', cls: 'B', points: 40, need: ['QS', 'JD'] });
  kinds.push({ id: 'aces', name: 'Aces round', cls: 'C', points: 100, need: SUITS.map((s) => 'A' + s) });
  kinds.push({ id: 'kings', name: 'Kings round', cls: 'C', points: 80, need: SUITS.map((s) => 'K' + s) });
  kinds.push({ id: 'queens', name: 'Queens round', cls: 'C', points: 60, need: SUITS.map((s) => 'Q' + s) });
  kinds.push({ id: 'jacks', name: 'Jacks round', cls: 'C', points: 40, need: SUITS.map((s) => 'J' + s) });
  kinds.push({ id: 'dix', name: 'Dix', cls: 'D', points: 10, need: ['9' + trump] });
  return kinds;
}

/**
 * The melds a player could lay down now: { id, name, points, cards }. `melded` maps each card on
 * the table to the classes it's already been used in.
 */
export function meldOptions(hand, melded, trump) {
  const out = [];
  for (const k of meldKinds(trump)) {
    const chosen = [];
    let ok = true;
    for (const want of k.need) {
      // A card already on the table (not yet in this class) first, then one from the hand.
      const free = hand.filter((c) => c.slice(0, -1) === want && !chosen.includes(c) && !(melded[c] || []).includes(k.cls));
      free.sort((a, b) => (melded[a] ? 0 : 1) - (melded[b] ? 0 : 1));
      if (!free.length) { ok = false; break; }
      chosen.push(free[0]);
    }
    if (!ok) continue;
    if (!chosen.some((c) => !melded[c])) {
      // All from the table: swap one for a copy that's still in the hand, if there is one.
      const i = chosen.findIndex((c) => hand.some((h) => h !== c && h.slice(0, -1) === c.slice(0, -1) && !melded[h] && !chosen.includes(h)));
      if (i < 0) continue;
      chosen[i] = hand.find((h) => h.slice(0, -1) === chosen[i].slice(0, -1) && !melded[h] && !chosen.includes(h));
    }
    out.push({ id: k.id, name: k.name, points: k.points, cards: chosen, cls: k.cls });
  }
  // Double pinochle takes the place of a single one when it's there.
  return out.some((m) => m.id === 'double') ? out.filter((m) => m.id !== 'pinochle') : out;
}

export class Pinochle {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.target = settingOf(ctx, 'target', TARGET) === 500 ? 500 : TARGET;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.scores = [0, 0];
    this.dealer = 1;
    this.handNo = 0;
    this.winner = null;
    this.newHand();
  }

  newHand() {
    this.clearTimer();
    this.handNo++;
    this.dealer = 1 - this.dealer;
    const cards = [];
    for (const s of SUITS) for (const f of FACES) for (const copy of [1, 2]) cards.push(f + s + copy);
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    this.hands = [cards.slice(0, 12).sort(order), cards.slice(12, 24).sort(order)];
    this.trumpCard = cards[24];
    this.trump = suitOf(this.trumpCard);
    this.stock = cards.slice(25);
    this.melded = [{}, {}]; // card → classes it's been melded in
    this.meldLog = []; // { by, name, points }
    this.meldPts = [0, 0];
    this.taken = [[], []]; // cards won in tricks (face down: only counted at the end)
    this.tricks = [0, 0];
    this.trick = []; // { by, card }
    this.lastTrick = null;
    this.result = null;
    this.n = 0;
    // A 9 turned up for trumps: 10 to the dealer.
    if (faceOf(this.trumpCard) === '9') {
      this.meldPts[this.dealer] += 10;
      this.meldLog.push({ by: this.dealer, name: 'Dix turned up', points: 10 });
    }
    this.phase = 'play';
    this.turn = 1 - this.dealer;
    this.armClock(TIMING.turnMs, 'turnTimeUp');
  }

  /** The last 12 tricks: stock and turned-up trump both gone. */
  get strict() {
    return !this.stock.length && !this.trumpCard;
  }

  legal(s) {
    const lead = this.trick.length ? this.trick[0].card : null;
    return legalPlays(this.hands[s], lead, this.trump, this.strict);
  }

  turnTimeUp() {
    const ok = this.legal(this.turn).sort((a, b) => powerOf(a) - powerOf(b) || (suitOf(a) === this.trump) - (suitOf(b) === this.trump));
    this.play(this.turn, ok[0]);
  }

  play(s, card) {
    this.hands[s] = this.hands[s].filter((c) => c !== card);
    delete this.melded[s][card];
    this.trick.push({ by: s, card });
    this.n++;
    if (this.trick.length < 2) {
      this.turn = 1 - s;
      return this.armClock(TIMING.turnMs, 'turnTimeUp');
    }
    const w = this.trick[trickWinner(this.trick[0].card, this.trick[1].card, this.trump)].by;
    this.tricks[w]++;
    this.taken[w].push(this.trick[0].card, this.trick[1].card);
    this.lastTrick = { cards: this.trick.slice(), winner: w };
    this.turn = null;
    this.phase = 'trick';
    this.nextLeader = w;
    this.deadline = null;
    this.arm(TIMING.trickMs, 'afterTrick');
  }

  afterTrick() {
    this.trick = [];
    const w = this.nextLeader;
    if (this.strict) {
      if (!this.hands[0].length) return this.scoreHand();
      this.phase = 'play';
      this.turn = w;
      return this.armClock(TIMING.turnMs, 'turnTimeUp');
    }
    if (meldOptions(this.hands[w], this.melded[w], this.trump).length) {
      this.phase = 'meld';
      this.turn = w;
      return this.armClock(TIMING.meldMs, 'meldTimeUp');
    }
    this.drawUp();
  }

  meldTimeUp() {
    this.drawUp();
  }

  meld(s, option) {
    for (const c of option.cards) this.melded[s][c] = [...(this.melded[s][c] || []), option.cls];
    this.meldPts[s] += option.points;
    this.meldLog.push({ by: s, name: option.name, points: option.points });
    // The dix is swapped for the turned-up trump while it's still there (and isn't a 9 itself).
    if (option.id === 'dix' && this.trumpCard && faceOf(this.trumpCard) !== '9') {
      const nine = option.cards[0];
      this.hands[s] = this.hands[s].filter((c) => c !== nine).concat(this.trumpCard).sort(order);
      delete this.melded[s][nine];
      this.trumpCard = nine;
    }
    this.n++;
    this.drawUp();
  }

  /** After a trick while there's stock: the winner draws, then the other (the last card is the turned-up trump). */
  drawUp() {
    const w = this.nextLeader;
    for (const s of [w, 1 - w]) {
      if (this.stock.length) this.hands[s].push(this.stock.pop());
      else if (this.trumpCard) { this.hands[s].push(this.trumpCard); this.trumpCard = null; }
      this.hands[s].sort(order);
    }
    this.phase = 'play';
    this.turn = w;
    this.armClock(TIMING.turnMs, 'turnTimeUp');
  }

  scoreHand() {
    const won = [0, 1].map((s) => this.taken[s].filter(counts).length * 10 + (this.lastTrick.winner === s ? 10 : 0));
    const gained = [0, 1].map((s) => this.meldPts[s] + won[s]);
    this.scores[0] += gained[0];
    this.scores[1] += gained[1];
    this.result = { melds: this.meldPts.slice(), tricks: won, gained };
    const [a, b] = this.scores;
    this.turn = null;
    this.deadline = null;
    if ((a >= this.target || b >= this.target || this.handNo >= MAX_HANDS) && a !== b) {
      this.winner = a > b ? 0 : 1;
      this.phase = 'over';
      this.clearTimer();
      return this.ctx.update();
    }
    this.phase = 'handEnd';
    this.arm(TIMING.handEndMs, 'newHand');
  }

  armClock(ms, then) {
    this.deadline = this.clock ? this.ctx.now() + ms : null;
    this.arm(ms, then);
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
    if (input.type === 'play' && this.phase === 'play' && typeof input.card === 'string') {
      if (this.legal(slot).includes(input.card)) this.play(slot, input.card);
      return;
    }
    if (input.type === 'meld' && this.phase === 'meld' && Number.isInteger(input.i)) {
      if (input.i === -1) return this.drawUp();
      const options = meldOptions(this.hands[slot], this.melded[slot], this.trump);
      if (input.i >= 0 && input.i < options.length) this.meld(slot, options[input.i]);
    }
  }

  view(viewer) {
    const mine = viewer !== null && viewer === this.turn;
    return {
      phase: this.phase,
      hand: viewer === null ? null : this.hands[viewer],
      handCounts: this.hands.map((h) => h.length),
      // What's been melded is on the table for both to see.
      melded: this.melded.map((m) => Object.keys(m).sort(order)),
      meldPts: this.meldPts,
      meldLog: this.meldLog,
      trump: this.trump,
      trumpCard: this.trumpCard,
      stock: this.stock.length + (this.trumpCard ? 1 : 0),
      strict: this.strict,
      dealer: this.dealer,
      tricks: this.tricks,
      trick: this.trick,
      lastTrick: this.lastTrick,
      legal: mine && this.phase === 'play' ? this.legal(viewer) : null,
      options: mine && this.phase === 'meld' ? meldOptions(this.hands[viewer], this.melded[viewer], this.trump).map(({ id, name, points, cards }) => ({ id, name, points, cards })) : null,
      turn: this.turn,
      n: this.n,
      scores: this.scores,
      target: this.target,
      deal: this.handNo,
      result: this.result,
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
  id: 'pinochle',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'thinking',
  name: 'Pinochle',
  tagline: 'The two-handed classic: take tricks to lay down melds while the stock lasts, then fight for the aces, tens and kings. First to 1000.',
  create: (ctx) => new Pinochle(ctx),
};
