// Double Match: shed your hand onto a row of cards in the middle. Numbers 1 to 10 in four colours
// (two of each) and eight wild stars (any number, in their own colour). Seven cards each, and two
// cards face up in the row.
//   - On your turn match each card in the row at most once: one card of the same number, or two
//     cards that add up to it. Wilds are any number (a wild in the row takes any one card, or any two
//     that add up to 10 or less).
//   - Colour bonus: when your card (or both your cards) are the row card's colour, put one more card
//     from your hand into the row at the end of your turn. Two of the colour (a double colour match)
//     also makes the other player draw a card.
//   - No match? Draw a card, and match with it if you can (that ends your turn). Still nothing? Put a
//     card into the row.
//   - The matched cards go away and the row fills back up to two.
//   - Empty your hand to win the hand, and score what's left in the other's (a number its value, a
//     wild 20). First to 100 points (or 50) wins.

import { settingOf } from './options.js';

export const COLOURS = ['r', 'b', 'g', 'y'];
export const HAND = 7;
export const ROW = 2;
export const WILD_POINTS = 20;
export const MAX_TURNS = 150; // a hand that goes nowhere ends (fewer points left wins it)
export const TIMING = { turnMs: 40000, playedMs: 900, handEndMs: 8000 };

// Cards are strings: 'r7' (red 7), 'g*' (a green wild).
export const isWild = (c) => c[1] === '*';
export const colourOf = (c) => c[0];
export const numOf = (c) => (isWild(c) ? 0 : Number(c.slice(1)));
export const points = (c) => (isWild(c) ? WILD_POINTS : numOf(c));

/** Can these one or two cards match the row card? */
export function fits(row, cards) {
  if (cards.length === 1) return isWild(row) || isWild(cards[0]) || numOf(cards[0]) === numOf(row);
  if (cards.length !== 2) return false;
  const [a, b] = cards;
  const wilds = (isWild(a) ? 1 : 0) + (isWild(b) ? 1 : 0);
  if (isWild(row)) return wilds > 0 || numOf(a) + numOf(b) <= 10;
  const t = numOf(row);
  if (wilds === 2) return t >= 2;
  if (wilds === 1) return numOf(isWild(a) ? b : a) < t;
  return numOf(a) + numOf(b) === t;
}
/** The colour bonus: 0 none, 1 single, 2 double (the other draws). */
export const colourBonus = (row, cards) => (cards.every((c) => colourOf(c) === colourOf(row)) ? cards.length : 0);

export function makeDeck() {
  const d = [];
  for (const c of COLOURS) {
    for (let n = 1; n <= 10; n++) d.push(c + n, c + n);
    d.push(c + '*', c + '*');
  }
  return d;
}

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const sortKey = (c) => (isWild(c) ? 100 : numOf(c) * 4) + COLOURS.indexOf(colourOf(c));
const sortHand = (h) => h.sort((a, b) => sortKey(a) - sortKey(b));

export class DoubleMatch {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.target = settingOf(ctx, 'target', 100) === 50 ? 50 : 100;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.scores = [0, 0];
    this.hand = 0;
    this.starter = 1;
    this.winner = null;
    this.newHand();
  }

  newHand() {
    this.clearTimer();
    this.hand++;
    this.starter = 1 - this.starter;
    this.deck = shuffle(makeDeck(), this.rng);
    this.discard = [];
    this.hands = [sortHand(this.deck.splice(-HAND)), sortHand(this.deck.splice(-HAND))];
    this.row = this.deck.splice(-ROW).map((card) => ({ card, by: null }));
    this.turn = this.starter;
    this.result = null;
    this.lastMove = null;
    this.n = 0;
    this.turns = 0;
    this.beginTurn();
  }

  beginTurn() {
    this.phase = 'play';
    this.step = 'match'; // match | drawn (drew, nothing matched yet) | bonus (putting cards into the row)
    this.matched = 0;
    this.bonus = 0;
    this.drew = null;
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    const s = this.turn;
    if (this.step === 'match' && !this.matched) this.drawFor(s);
    if (this.step === 'drawn') return this.place(s, this.hands[s].length - 1, true);
    if (this.step === 'match') this.endTurn(s, true);
    while (this.phase === 'play' && this.step === 'bonus') this.place(s, this.hands[s].length - 1, true);
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  takeCard() {
    if (!this.deck.length) this.deck = shuffle(this.discard.splice(0), this.rng);
    return this.deck.pop() || null;
  }

  give(s, k) {
    let got = 0;
    for (let i = 0; i < k; i++) {
      const c = this.takeCard();
      if (!c) break;
      this.hands[s].push(c);
      got++;
    }
    sortHand(this.hands[s]);
    return got;
  }

  match(s, slot, idx) {
    const spot = this.row[slot];
    if (!spot || spot.by) return;
    const h = this.hands[s];
    const cards = idx.map((i) => h[i]);
    if (!fits(spot.card, cards)) return;
    const bonus = colourBonus(spot.card, cards);
    const afterDraw = this.step === 'drawn';
    spot.by = cards;
    for (const i of [...idx].sort((a, b) => b - a)) h.splice(i, 1);
    this.matched++;
    if (bonus) this.bonus++;
    let made = 0;
    if (bonus === 2) made = this.give(1 - s, 1);
    this.step = 'match';
    this.drew = null;
    this.log({ by: s, kind: 'match', slot, row: spot.card, cards, bonus, made });
    if (!h.length || afterDraw) return this.endTurn(s);
    this.ctx.update();
  }

  drawFor(s) {
    const c = this.takeCard();
    if (c) {
      this.hands[s].push(c);
      sortHand(this.hands[s]);
    }
    this.drew = c ? this.hands[s].indexOf(c) : null;
    this.step = 'drawn';
    this.log({ by: s, kind: 'draw' });
    this.ctx.update();
  }

  // A card into the row: the bonus, or because nothing matched.
  place(s, i, late) {
    const h = this.hands[s];
    const c = h.splice(i, 1)[0];
    this.row.push({ card: c, by: null });
    this.log({ by: s, kind: 'place', card: c, late: !!late });
    if (this.step === 'drawn') return this.endTurn(s, late);
    if (--this.bonus <= 0 || !h.length) return this.endTurn(s, late, true);
    this.ctx.update();
  }

  // Done: the bonus first, then the matched cards go and the row fills back up.
  endTurn(s, late, placed) {
    if (!placed && this.bonus > 0 && this.hands[s].length) {
      this.step = 'bonus';
      return this.ctx.update();
    }
    for (const spot of this.row) if (spot.by) this.discard.push(spot.card, ...spot.by);
    this.row = this.row.filter((spot) => !spot.by);
    while (this.row.length < ROW) {
      const c = this.takeCard();
      if (!c) break;
      this.row.push({ card: c, by: null });
    }
    if (!this.hands[s].length) return this.endHand(s);
    if (++this.turns >= MAX_TURNS) {
      const left = this.hands.map((h) => h.reduce((t, c) => t + points(c), 0));
      return this.endHand(left[0] === left[1] ? s : left[0] < left[1] ? 0 : 1);
    }
    this.turn = 1 - s;
    this.phase = 'played';
    this.step = null;
    this.deadline = null;
    this.arm(TIMING.playedMs, 'beginTurn');
  }

  endHand(w) {
    this.clearTimer();
    this.deadline = null;
    this.step = null;
    const gain = this.hands[1 - w].reduce((t, c) => t + points(c), 0);
    this.scores[w] += gain;
    this.result = { winner: w, gain, hands: this.hands.map((h) => h.slice()) };
    this.turn = null;
    if (this.scores[w] >= this.target) {
      this.winner = w;
      this.phase = 'over';
      return this.ctx.update();
    }
    this.phase = 'handEnd';
    this.arm(TIMING.handEndMs, 'newHand');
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
    const h = this.hands[slot];
    const okIndex = (i) => Number.isInteger(i) && i >= 0 && i < h.length;
    if (input.type === 'match' && (this.step === 'match' || this.step === 'drawn')) {
      const idx = input.cards;
      if (!Array.isArray(idx) || idx.length < 1 || idx.length > 2 || !idx.every(okIndex) || new Set(idx).size !== idx.length) return;
      if (!Number.isInteger(input.slot)) return;
      if (this.step === 'drawn' && !idx.includes(this.drew)) return; // after drawing, only with the drawn card
      return this.match(slot, input.slot, idx);
    }
    if (input.type === 'draw' && this.step === 'match' && !this.matched) return this.drawFor(slot);
    if (input.type === 'place' && (this.step === 'drawn' || this.step === 'bonus') && okIndex(input.i)) return this.place(slot, input.i);
    if (input.type === 'done' && this.step === 'match' && this.matched) return this.endTurn(slot);
  }

  view(viewer) {
    return {
      phase: this.phase,
      step: this.step,
      hand: viewer === null ? null : this.hands[viewer],
      handNo: this.hand,
      handSizes: this.hands.map((h) => h.length),
      row: this.row.map((r) => ({ card: r.card, by: r.by })),
      deck: this.deck.length,
      turn: this.turn,
      matched: this.matched,
      bonus: this.bonus,
      drew: viewer !== null && viewer === this.turn ? this.drew : null,
      n: this.n,
      lastMove: this.lastMove,
      result: this.result,
      scores: this.scores,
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
  id: 'double-match',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'thinking',
  name: 'Double Match',
  tagline: 'Match the cards in the row by number, or two that add up to one. Same colour? Bonus.',
  create: (ctx) => new DoubleMatch(ctx),
};
