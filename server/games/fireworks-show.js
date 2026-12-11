// Fireworks Show, a co-op card game for two: you can see your partner's cards but never your own.
// Together you build a firework in each colour, 1 then 2, 3, 4 and 5, from cards played in order.
// On your turn you do one thing: give your partner a hint (all their cards of one colour, or of one
// number: costs a 💡), throw a card away (gets a 💡 back, at most 8), or play a card. A card that
// doesn't fit its firework goes off with a bang: 💥 one of your three fuses. Finishing a colour's 5
// gives a 💡 back. The show ends when every firework is done, the last fuse burns, or the deck runs
// out (then you each get one more turn). Your score is how many cards went up; stars for it.

import { settingOf } from './options.js';

export const COLOURS = ['red', 'yellow', 'green', 'blue', 'white'];
export const COPIES = [3, 2, 2, 2, 1]; // how many 1s, 2s … 5s there are of each colour
export const HAND = 5;
export const MAX_HINTS = 8;
export const FUSES = 3;

/** Stars for the show: the share of the cards that went up. */
export function starsFor(score, max) {
  if (score >= max) return 3;
  if (score >= Math.round(max * 0.72)) return 2;
  if (score >= Math.round(max * 0.44)) return 1;
  return 0;
}

export class FireworksShow {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const n = settingOf(ctx, 'colours', 5);
    this.colours = COLOURS.slice(0, n === 4 ? 4 : 5);
  }

  start() {
    this.deck = [];
    let id = 0;
    for (const c of this.colours) COPIES.forEach((k, i) => { for (let j = 0; j < k; j++) this.deck.push({ id: id++, c, v: i + 1 }); });
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
    this.hands = [[], []];
    for (let i = 0; i < HAND; i++) for (const s of [0, 1]) this.draw(s);
    this.fireworks = Object.fromEntries(this.colours.map((c) => [c, 0]));
    this.discards = [];
    this.hints = MAX_HINTS;
    this.fuses = FUSES;
    this.turn = Math.floor(this.rng() * 2);
    this.finalTurns = null;
    this.last = null;
    this.moveNo = 0;
    this.phase = 'play';
    this.ctx.update();
  }

  /** A new card on the right of the hand; what its owner knows about it starts empty. */
  draw(slot) {
    const card = this.deck.pop();
    if (!card) return;
    card.k = { c: null, v: null, nc: [], nv: [] };
    this.hands[slot].push(card);
    // The deck's run out: one more turn each, starting with the other player.
    if (!this.deck.length && this.finalTurns === null) this.finalTurns = 3;
  }

  score() {
    return this.colours.reduce((t, c) => t + this.fireworks[c], 0);
  }

  maxScore() {
    return this.colours.length * 5;
  }

  play(slot, index) {
    const [card] = this.hands[slot].splice(index, 1);
    const ok = this.fireworks[card.c] === card.v - 1;
    if (ok) {
      this.fireworks[card.c] = card.v;
      if (card.v === 5 && this.hints < MAX_HINTS) this.hints++;
    } else {
      this.discards.push({ c: card.c, v: card.v });
      this.fuses--;
    }
    this.last = { by: slot, type: 'play', card: { c: card.c, v: card.v }, ok, index };
    this.draw(slot);
    this.endTurn();
  }

  discard(slot, index) {
    const [card] = this.hands[slot].splice(index, 1);
    this.discards.push({ c: card.c, v: card.v });
    this.hints++;
    this.last = { by: slot, type: 'discard', card: { c: card.c, v: card.v }, index };
    this.draw(slot);
    this.endTurn();
  }

  /** A hint names every card of that colour (or number) in the partner's hand, and rules the rest out. */
  hint(slot, kind, value) {
    const hand = this.hands[1 - slot];
    const touched = [];
    hand.forEach((card, i) => {
      const hit = kind === 'colour' ? card.c === value : card.v === value;
      if (hit) {
        touched.push(i);
        if (kind === 'colour') card.k.c = value;
        else card.k.v = value;
      } else if (kind === 'colour') {
        if (!card.k.nc.includes(value)) card.k.nc.push(value);
      } else if (!card.k.nv.includes(value)) card.k.nv.push(value);
    });
    this.hints--;
    this.last = { by: slot, type: 'hint', kind, value, touched };
    this.endTurn();
  }

  endTurn() {
    this.moveNo++;
    if (this.finalTurns !== null) this.finalTurns--;
    if (this.fuses <= 0 || this.score() >= this.maxScore() || this.finalTurns === 0) {
      this.phase = 'over';
      return this.ctx.update();
    }
    this.turn = 1 - this.turn;
    this.ctx.update();
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'play' || slot !== this.turn) return;
    const index = input.index;
    const inHand = Number.isInteger(index) && index >= 0 && index < this.hands[slot].length;
    if (input.type === 'play' && inHand) return this.play(slot, index);
    if (input.type === 'discard' && inHand && this.hints < MAX_HINTS) return this.discard(slot, index);
    if (input.type === 'hint' && this.hints > 0) {
      const { kind, value } = input;
      const ok = (kind === 'colour' && this.colours.includes(value)) || (kind === 'value' && Number.isInteger(value) && value >= 1 && value <= 5);
      // (A hint has to point at at least one card.)
      if (ok && this.hands[1 - slot].some((c) => (kind === 'colour' ? c.c === value : c.v === value))) this.hint(slot, kind, value);
    }
  }

  view() {
    const over = this.phase === 'over';
    const score = this.score();
    return {
      phase: this.phase,
      colours: this.colours,
      fireworks: this.fireworks,
      discards: this.discards,
      hints: this.hints,
      maxHints: MAX_HINTS,
      fuses: this.fuses,
      maxFuses: FUSES,
      deckLeft: this.deck.length,
      finalTurns: this.finalTurns,
      turn: this.turn,
      last: this.last,
      moveNo: this.moveNo,
      // What each of you knows about your own cards (everyone heard the hints).
      known: this.hands.map((h) => h.map((c) => c.k)),
      score,
      maxScore: this.maxScore(),
      // For the room's history (a co-op game: the team's stars).
      stars: over ? starsFor(score, this.maxScore()) : 0,
      maxStars: 3,
      winner: null,
      // Everyone's cards once the show's over.
      hands: over ? this.hands.map((h) => h.map((c) => ({ c: c.c, v: c.v }))) : undefined,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  /** Your phone shows your partner's cards, never your own. */
  playerView(slot) {
    return Object.assign(this.view(), { you: slot, partner: this.hands[1 - slot].map((c) => ({ c: c.c, v: c.v })) });
  }
}

export default {
  id: 'fireworks-show',
  category: 'casual',
  phoneOnly: true, // (your partner's cards are on your phone, and yours on theirs)
  music: 'thinking',
  name: 'Fireworks Show',
  tagline: 'Co-op: you see your partner\'s cards but never your own. Hint, and play the colours in order, 1 to 5.',
  create: (ctx) => new FireworksShow(ctx),
};
