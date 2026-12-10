// Canasta for two: two decks and four jokers, fifteen cards each. Jokers and 2s are wild.
//   - On your turn draw two from the stock, or take the whole discard pile (see below). Then lay down
//     melds if you like, and throw one card away.
//   - A meld is three or more of a rank (4 to Ace), at least two of them natural, at most three wilds.
//     Seven or more is a canasta: 500 with no wilds (natural), 300 with (mixed). You add to your
//     melds as you go; a rank only ever has one meld on your side.
//   - Your first meld of the hand must be worth enough: 50 points of cards (15 when you're below 0,
//     90 from 1500, 120 from 3000). Cards are worth: joker 50, 2 and Ace 20, 8 to King 10, 4 to 7 and
//     black 3s 5.
//   - Red 3s go down by themselves (and you draw another): 100 each, 800 for all four, but they count
//     against you if you've laid no melds.
//   - Taking the pile: use its top card in a meld right away, with two of your cards (a natural one
//     and a wild will do) or, once you've laid down, on a meld you have. The pile is frozen while a
//     wild is in it and before your first meld: then only a natural pair of the top card takes it. A
//     black 3 or a wild on top: nobody can take it. Before your first meld, the meld you make with
//     the top card has to be worth enough on its own.
//   - Go out (your last card melded or thrown away) once you have two canastas: 100 more.
//   - Scoring: your melds' cards, canasta bonuses and red 3s, minus what's left in your hand.
//     First to 5000 (or 2500) wins. A hand ends too when the stock runs out.

import { settingOf } from './options.js';

export const HAND = 15;
export const WILD_MAX = 3;
export const CANASTA = 7;
export const BONUS = { natural: 500, mixed: 300, out: 100, red3: 100, allRed3: 800 };
export const NEED_CANASTAS = 2; // to go out (two players)
export const MAX_TURNS = 240; // a hand that goes nowhere ends
export const TIMING = { turnMs: 60000, playedMs: 900, handEndMs: 12000 };

export const isJoker = (c) => c === 'X';
export const rankOf = (c) => (isJoker(c) ? 0 : Number(c.slice(0, -1)));
export const suitOf = (c) => (isJoker(c) ? null : c.slice(-1));
export const isWild = (c) => isJoker(c) || rankOf(c) === 2;
export const isRed3 = (c) => rankOf(c) === 3 && (suitOf(c) === 'h' || suitOf(c) === 'd');
export const isBlack3 = (c) => rankOf(c) === 3 && (suitOf(c) === 's' || suitOf(c) === 'c');
export function value(c) {
  if (isJoker(c)) return 50;
  const r = rankOf(c);
  if (r === 2 || r === 1) return 20;
  if (r === 3) return isRed3(c) ? 100 : 5;
  return r >= 8 ? 10 : 5;
}
/** The count your first meld of a hand needs, from your score. */
export const openingNeed = (score) => (score < 0 ? 15 : score < 1500 ? 50 : score < 3000 ? 90 : 120);
/** Can these cards (natural ones of one rank, and wilds) be a meld of that rank? */
export function meldOk(rank, cards) {
  if (rank === 3 || rank === 2 || rank < 1 || rank > 13) return false;
  let nat = 0;
  let wild = 0;
  for (const c of cards) {
    if (isWild(c)) wild++;
    else if (rankOf(c) === rank) nat++;
    else return false;
  }
  return cards.length >= 3 && nat >= 2 && wild <= WILD_MAX;
}
/** The rank a group of cards makes (its natural cards' rank), or null. */
export function rankFor(cards) {
  const nat = cards.filter((c) => !isWild(c));
  if (!nat.length) return null;
  const r = rankOf(nat[0]);
  return nat.every((c) => rankOf(c) === r) ? r : null;
}
export const isCanasta = (m) => m.cards.length >= CANASTA;
export const isNatural = (m) => !m.cards.some(isWild);
export const meldPoints = (m) => m.cards.reduce((t, c) => t + value(c), 0) + (isCanasta(m) ? (isNatural(m) ? BONUS.natural : BONUS.mixed) : 0);

export function makeDeck() {
  const d = [];
  for (let k = 0; k < 2; k++) {
    for (const s of ['s', 'h', 'd', 'c']) for (let r = 1; r <= 13; r++) d.push(r + s);
    d.push('X', 'X');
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
// In hand: by rank (Aces high), wilds at the end.
const sortKey = (c) => (isJoker(c) ? 200 : rankOf(c) === 2 ? 150 : (rankOf(c) === 1 ? 14 : rankOf(c)) * 8 + ['s', 'h', 'd', 'c'].indexOf(suitOf(c)));
export const sortHand = (h) => h.sort((a, b) => sortKey(a) - sortKey(b));

export class Canasta {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.target = settingOf(ctx, 'target', 5000) === 2500 ? 2500 : 5000;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.scores = [0, 0];
    this.handNo = 0;
    this.starter = 1;
    this.winner = null;
    this.history = [];
    this.newHand();
  }

  newHand() {
    this.clearTimer();
    this.handNo++;
    this.starter = 1 - this.starter;
    this.stock = shuffle(makeDeck(), this.rng);
    this.hands = [this.stock.splice(-HAND), this.stock.splice(-HAND)];
    this.melds = [[], []]; // { rank, cards }
    this.red3s = [[], []];
    this.need = this.scores.map(openingNeed);
    this.opened = [false, false];
    this.lastMove = null;
    this.n = 0;
    this.turns = 0;
    this.result = null;
    for (const s of [0, 1]) this.layRed3s(s, true);
    // The first card up: a wild or a red 3 goes under another, and freezes the pile.
    this.pile = [this.stock.pop()];
    this.frozen = false;
    while (isWild(this.top()) || isRed3(this.top())) {
      this.frozen = true;
      this.pile.push(this.stock.pop());
    }
    this.turn = this.starter;
    this.beginTurn();
  }

  top() {
    return this.pile.length ? this.pile[this.pile.length - 1] : null;
  }

  // Red 3s go down at once (and from the stock you draw another).
  layRed3s(s, replace) {
    const h = this.hands[s];
    for (let i = h.length - 1; i >= 0; i--) {
      if (!isRed3(h[i])) continue;
      this.red3s[s].push(h.splice(i, 1)[0]);
      if (replace && this.stock.length) h.push(this.stock.pop());
      i = h.length; // (look again: the new card might be one too)
    }
    sortHand(h);
  }

  beginTurn() {
    this.phase = 'play';
    this.step = 'draw';
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    const s = this.turn;
    if (this.step === 'draw') this.drawStock(s);
    if (this.phase !== 'play' || this.turn !== s) return;
    const h = this.hands[s];
    if (!h.length) return this.endHand(s);
    // Throw away the cheapest card that isn't wild.
    let best = h.length - 1;
    h.forEach((c, i) => { if (!isWild(c) && (isWild(h[best]) || value(c) < value(h[best]))) best = i; });
    if (h.length === 1 && this.canastas(s) < NEED_CANASTAS) return this.endHand(null);
    this.discard(s, best, true);
  }

  canastas(s) {
    return this.melds[s].filter(isCanasta).length;
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  drawStock(s) {
    if (!this.stock.length) return this.endHand(null);
    const h = this.hands[s];
    for (let k = 0; k < 2 && this.stock.length; k++) h.push(this.stock.pop());
    const red = this.red3s[s].length;
    this.layRed3s(s, true);
    this.step = 'meld';
    this.log({ by: s, kind: 'draw', red3: this.red3s[s].length - red });
    this.ctx.update();
  }

  takePile(s, idx) {
    const top = this.top();
    if (!top || isWild(top) || isBlack3(top)) return;
    const h = this.hands[s];
    const cards = idx.map((i) => h[i]);
    const r = rankOf(top);
    const frozen = this.frozen || !this.opened[s];
    const mine = this.melds[s].find((m) => m.rank === r);
    if (frozen && cards.filter((c) => !isWild(c) && rankOf(c) === r).length < 2) return;
    if (!cards.length) {
      if (!mine) return;
    } else {
      const all = mine ? [...mine.cards, top, ...cards] : [top, ...cards];
      if (!meldOk(r, all)) return;
    }
    if (!this.opened[s] && [top, ...cards].reduce((t, c) => t + value(c), 0) < this.need[s]) return;
    // Keep a card to throw away, as when melding.
    const made = mine ? [] : [{ cards: [top, ...cards] }];
    const rest = this.pile.length - 1 - this.pile.filter(isRed3).length; // (red 3s in it go straight down)
    if (!this.leavesOk(s, h.length - idx.length + rest, made, mine, 1 + cards.length)) return;
    // Lay the meld, then the rest of the pile into your hand.
    if (mine) mine.cards.push(top, ...cards);
    else this.melds[s].push({ rank: r, cards: [top, ...cards] });
    for (const i of [...idx].sort((a, b) => b - a)) h.splice(i, 1);
    this.pile.pop();
    const got = this.pile.length;
    h.push(...this.pile);
    this.pile = [];
    this.frozen = false;
    this.opened[s] = true;
    this.layRed3s(s, false);
    this.step = 'meld';
    this.log({ by: s, kind: 'pile', top, got: got + 1 });
    if (!h.length) return this.endHand(s);
    this.ctx.update();
  }

  meld(s, groups) {
    const h = this.hands[s];
    const used = new Set();
    const made = [];
    for (const g of groups) {
      if (!Array.isArray(g) || !g.length) return;
      for (const i of g) {
        if (!Number.isInteger(i) || i < 0 || i >= h.length || used.has(i)) return;
        used.add(i);
      }
      const cards = g.map((i) => h[i]);
      const r = rankFor(cards);
      if (r === null || !meldOk(r, cards) || this.melds[s].some((m) => m.rank === r) || made.some((m) => m.rank === r)) return;
      made.push({ rank: r, cards });
    }
    if (!this.opened[s] && made.reduce((t, m) => t + m.cards.reduce((u, c) => u + value(c), 0), 0) < this.need[s]) return;
    if (!this.leavesOk(s, h.length - used.size, made)) return;
    this.melds[s].push(...made);
    for (const i of [...used].sort((a, b) => b - a)) h.splice(i, 1);
    this.opened[s] = true;
    this.log({ by: s, kind: 'meld', ranks: made.map((m) => m.rank) });
    if (!h.length) return this.endHand(s);
    this.ctx.update();
  }

  add(s, rank, idx) {
    const m = this.melds[s].find((x) => x.rank === rank);
    const h = this.hands[s];
    if (!m || !idx.length || new Set(idx).size !== idx.length) return;
    if (!idx.every((i) => Number.isInteger(i) && i >= 0 && i < h.length)) return;
    const cards = idx.map((i) => h[i]);
    if (!meldOk(rank, [...m.cards, ...cards])) return;
    const was = isCanasta(m);
    if (!this.leavesOk(s, h.length - idx.length, [], m, cards.length)) return;
    m.cards.push(...cards);
    for (const i of [...idx].sort((a, b) => b - a)) h.splice(i, 1);
    this.log({ by: s, kind: 'add', rank, canasta: !was && isCanasta(m) });
    if (!h.length) return this.endHand(s);
    this.ctx.update();
  }

  // You must keep a card to throw away (two, so throwing one isn't going out) unless you can go out.
  leavesOk(s, left, made, grown, more) {
    const canastas = this.canastas(s) + made.filter(isCanasta).length + (grown && !isCanasta(grown) && grown.cards.length + more >= CANASTA ? 1 : 0);
    return canastas >= NEED_CANASTAS ? left >= 0 : left >= 2;
  }

  discard(s, i, late) {
    const h = this.hands[s];
    if (h.length === 1 && this.canastas(s) < NEED_CANASTAS) {
      // Stuck with one card and nothing left to draw (red 3s took the last of it): the hand ends.
      if (!this.stock.length) this.endHand(null);
      return;
    }
    const c = h.splice(i, 1)[0];
    this.pile.push(c);
    if (isWild(c)) this.frozen = true;
    this.log({ by: s, kind: 'discard', card: c, late: !!late });
    if (!h.length) return this.endHand(s);
    if (++this.turns >= MAX_TURNS) return this.endHand(null);
    this.turn = 1 - s;
    this.phase = 'played';
    this.step = null;
    this.deadline = null;
    this.arm(TIMING.playedMs, 'beginTurn');
  }

  endHand(out) {
    this.clearTimer();
    this.deadline = null;
    this.step = null;
    const rows = [0, 1].map((s) => {
      const melds = this.melds[s].reduce((t, m) => t + m.cards.reduce((u, c) => u + value(c), 0), 0);
      const bonus = this.melds[s].reduce((t, m) => t + (isCanasta(m) ? (isNatural(m) ? BONUS.natural : BONUS.mixed) : 0), 0);
      const n3 = this.red3s[s].length;
      const red3 = (n3 === 4 ? BONUS.allRed3 : n3 * BONUS.red3) * (this.melds[s].length ? 1 : -1);
      const left = this.hands[s].reduce((t, c) => t + value(c), 0);
      const outBonus = out === s ? BONUS.out : 0;
      return { melds, bonus, red3, out: outBonus, left, total: melds + bonus + red3 + outBonus - left, hand: this.hands[s].slice() };
    });
    rows.forEach((r, s) => { this.scores[s] += r.total; });
    this.history.push(rows.map((r) => r.total));
    this.result = { out, rows };
    this.turn = null;
    const [a, b] = this.scores;
    if (a >= this.target || b >= this.target) {
      this.winner = a !== b ? (a > b ? 0 : 1) : out !== null ? out : this.starter;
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
    const indices = (a) => Array.isArray(a) && a.length <= h.length && a.every((i) => Number.isInteger(i) && i >= 0 && i < h.length) && new Set(a).size === a.length;
    if (this.step === 'draw') {
      if (input.type === 'draw') return this.drawStock(slot);
      if (input.type === 'pile' && indices(input.cards)) return this.takePile(slot, input.cards);
      return;
    }
    if (this.step !== 'meld') return;
    if (input.type === 'meld' && Array.isArray(input.groups) && input.groups.length >= 1 && input.groups.length <= 6) return this.meld(slot, input.groups);
    if (input.type === 'add' && Number.isInteger(input.rank) && indices(input.cards)) return this.add(slot, input.rank, input.cards);
    if (input.type === 'discard' && Number.isInteger(input.i) && input.i >= 0 && input.i < h.length) return this.discard(slot, input.i);
  }

  view(viewer) {
    return {
      phase: this.phase,
      step: this.step,
      hand: viewer === null ? null : this.hands[viewer],
      handNo: this.handNo,
      handSizes: this.hands.map((h) => h.length),
      melds: this.melds.map((ms) => ms.map((m) => ({ rank: m.rank, cards: m.cards }))),
      red3s: this.red3s,
      opened: this.opened,
      need: this.need,
      canastas: [0, 1].map((s) => this.canastas(s)),
      top: this.top(),
      pileSize: this.pile.length,
      frozen: this.frozen,
      stock: this.stock.length,
      turn: this.turn,
      n: this.n,
      lastMove: this.lastMove,
      result: this.result,
      scores: this.scores,
      history: this.history,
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
  id: 'canasta',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'thinking',
  name: 'Canasta',
  tagline: 'Meld your cards by rank, build canastas of seven, and take the pile when it pays.',
  create: (ctx) => new Canasta(ctx),
};
