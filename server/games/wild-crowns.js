// Wild Crowns: rummy over eleven hands. Two decks of five suits (♠ ♥ ♦ ♣ ★) from 3 to King, and six
// jokers. The first hand deals 3 cards and 3s are wild, the next 4 cards and 4s wild, and so on up
// to 13 cards with Kings wild. Jokers are always wild.
//   - On your turn draw (the deck or the discard), then throw one away.
//   - Go out by throwing away your last spare card when the rest make sets (three or more of a rank)
//     and runs (three or more in a row in one suit), wilds filling in. You go out by yourself: your
//     hand is checked as you throw away.
//   - Then the other has one last turn, lays what they can and scores what's left over: the card's
//     number (Jack 11, Queen 12, King 13), 20 for a wild of the hand's rank, 50 for a joker.
//   - Lowest total after all the hands wins (the quick game plays six).

import { settingOf } from './options.js';

export const SUITS = ['s', 'h', 'd', 'c', 't']; // (t: stars)
export const LOW = 3;
export const HIGH = 13;
export const ROUNDS = 11;
export const JOKERS = 6;
export const TIMING = { turnMs: 30000, playedMs: 900, roundEndMs: 10000 };
export const MAX_TURNS = 120; // a hand that goes nowhere ends (both score what's left)

export const isJoker = (c) => c === 'X';
export const rankOf = (c) => (isJoker(c) ? 0 : Number(c.slice(0, -1)));
export const suitOf = (c) => (isJoker(c) ? null : c.slice(-1));
export const isWild = (c, wild) => isJoker(c) || rankOf(c) === wild;
export const points = (c, wild) => (isJoker(c) ? 50 : rankOf(c) === wild ? 20 : rankOf(c));
const sortKey = (c, wild) => (isWild(c, wild) ? 1000 + (isJoker(c) ? 1 : 0) : rankOf(c) * 10 + SUITS.indexOf(suitOf(c)));
export const sortHand = (h, wild) => h.sort((a, b) => sortKey(a, wild) - sortKey(b, wild));

/**
 * The best way to lay a hand down: sets and runs (wilds fill in) leaving the fewest points over.
 * Returns { dead, groups: [[index...]], loose: [index...] } (indices into `hand`).
 */
export function arrange(hand, wild) {
  const nat = [];
  const wilds = [];
  hand.forEach((c, i) => (isWild(c, wild) ? wilds : nat).push(i));
  wilds.sort((a, b) => points(hand[b], wild) - points(hand[a], wild)); // the costly ones go in first
  nat.sort((a, b) => rankOf(hand[a]) - rankOf(hand[b]) || SUITS.indexOf(suitOf(hand[a])) - SUITS.indexOf(suitOf(hand[b])));
  const n = nat.length;
  const memo = new Map();
  // f(mask, w, g): the fewest points left with these naturals used, w wilds left, g: a group made.
  const f = (mask, w, g) => {
    const key = mask * 64 + w * 2 + (g ? 1 : 0);
    if (memo.has(key)) return memo.get(key);
    let i = 0;
    while (i < n && mask & (1 << i)) i++;
    let best;
    if (i === n) {
      // Spare wilds join a group (or make one of their own, three or more).
      if (!w || g || w >= 3) best = { dead: 0, plan: [] };
      else {
        let dead = 0;
        for (let k = wilds.length - w; k < wilds.length; k++) dead += points(hand[wilds[k]], wild);
        best = { dead, plan: [] };
      }
      memo.set(key, best);
      return best;
    }
    const c = hand[nat[i]];
    const r = rankOf(c);
    const s = suitOf(c);
    const m1 = mask | (1 << i);
    // Left over.
    const rest = f(m1, w, g);
    best = { dead: rest.dead + points(c, wild), plan: rest.plan };
    const tryGroup = (used, wildsUsed) => {
      if (wildsUsed > w) return;
      let m = m1;
      for (const j of used) m |= 1 << j;
      const sub = f(m, w - wildsUsed, true);
      if (sub.dead < best.dead) best = { dead: sub.dead, plan: [{ nat: [i, ...used], wilds: wildsUsed }, ...sub.plan] };
    };
    // A set: any of the other free cards of its rank, wilds to make three.
    const same = [];
    for (let j = i + 1; j < n; j++) if (!(mask & (1 << j)) && rankOf(hand[nat[j]]) === r) same.push(j);
    for (let sub = 0; sub < 1 << same.length; sub++) {
      const used = same.filter((_, k) => sub & (1 << k));
      tryGroup(used, Math.max(0, 3 - 1 - used.length));
    }
    // A run up from it in its suit: one card of each higher rank (or a wild in the gap).
    const higher = []; // for each rank above: the first free card of that suit and rank
    for (let rr = r + 1; rr <= HIGH; rr++) {
      let found = -1;
      for (let j = i + 1; j < n; j++) if (!(mask & (1 << j)) && rankOf(hand[nat[j]]) === rr && suitOf(hand[nat[j]]) === s) { found = j; break; }
      higher.push(found);
    }
    const walk = (k, used, gaps) => {
      // The run so far ends at rank r + k; at least three long (wilds can sit below it too).
      const len = k + 1;
      if (len >= 3 || len + (w - gaps) >= 3) tryGroup(used, gaps + Math.max(0, 3 - len));
      if (k >= higher.length || gaps > w) return;
      const j = higher[k];
      if (j >= 0) walk(k + 1, [...used, j], gaps);
      walk(k + 1, used, gaps + 1);
    };
    walk(0, [], 0);
    memo.set(key, best);
    return best;
  };
  const res = f(0, wilds.length, false);
  // Turn the plan into groups of hand indices.
  const usedW = [...wilds];
  const groups = res.plan.map((p) => [...p.nat.map((k) => nat[k]), ...usedW.splice(0, p.wilds)]);
  const inGroup = new Set(groups.flat());
  const looseNat = nat.filter((k) => !inGroup.has(k));
  // Spare wilds: onto a group, or a group of their own, or loose.
  if (usedW.length && groups.length) groups[0].push(...usedW.splice(0));
  else if (usedW.length >= 3) groups.push(usedW.splice(0));
  return { dead: res.dead, groups, loose: [...looseNat, ...usedW] };
}

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class WildCrowns {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.rounds = settingOf(ctx, 'length', 'full') === 'quick' ? 6 : ROUNDS;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.round = 0;
    this.totals = [0, 0];
    this.history = [];
    this.starter = 1;
    this.winner = null;
    this.newRound();
  }

  get wild() {
    return this.round + 2; // hand 1: 3s
  }

  newRound() {
    this.clearTimer();
    this.round++;
    this.starter = 1 - this.starter;
    const deck = [];
    for (let k = 0; k < 2; k++) for (const s of SUITS) for (let r = LOW; r <= HIGH; r++) deck.push(r + s);
    for (let k = 0; k < JOKERS; k++) deck.push('X');
    this.deck = shuffle(deck, this.rng);
    const size = this.round + 2;
    this.hands = [sortHand(this.deck.splice(-size), this.wild), sortHand(this.deck.splice(-size), this.wild)];
    this.discard = [this.deck.pop()];
    this.turn = this.starter;
    this.out = null; // who went out
    this.took = [null, null]; // the card each last took off the discard (everyone saw it)
    this.result = null;
    this.lastMove = null;
    this.n = 0;
    this.turns = 0;
    this.beginTurn();
  }

  beginTurn() {
    this.phase = 'play';
    this.step = 'draw';
    this.drew = null;
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    const s = this.turn;
    if (this.step === 'draw') this.draw(s, 'deck');
    const h = this.hands[s];
    this.throwAway(s, this.drew !== null && this.drew < h.length ? this.drew : h.length - 1, true);
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  draw(s, from) {
    let c;
    if (from === 'discard') {
      if (!this.discard.length) return;
      c = this.discard.pop();
    } else {
      if (!this.deck.length) {
        const top = this.discard.pop();
        this.deck = shuffle(this.discard, this.rng);
        this.discard = top ? [top] : [];
      }
      if (!this.deck.length) return;
      c = this.deck.pop();
    }
    const h = this.hands[s];
    h.push(c);
    sortHand(h, this.wild);
    this.drew = h.indexOf(c);
    this.step = 'discard';
    this.took[s] = from === 'discard' ? c : null;
    this.log({ by: s, kind: 'draw', from, card: from === 'discard' ? c : null });
    this.ctx.update();
  }

  throwAway(s, i, late) {
    const c = this.hands[s].splice(i, 1)[0];
    this.discard.push(c);
    this.drew = null;
    const goesOut = this.out === null && arrange(this.hands[s], this.wild).dead === 0;
    this.log({ by: s, kind: 'discard', card: c, late: !!late, out: goesOut });
    if (this.out !== null) return this.endRound(); // that was the last turn
    if (goesOut) this.out = s;
    if (++this.turns >= MAX_TURNS) return this.endRound();
    this.turn = 1 - s;
    this.phase = 'played';
    this.step = null;
    this.deadline = null;
    this.arm(TIMING.playedMs, 'beginTurn');
  }

  endRound() {
    this.clearTimer();
    this.deadline = null;
    this.step = null;
    const rows = [0, 1].map((s) => {
      const a = arrange(this.hands[s], this.wild);
      return { hand: this.hands[s].slice(), groups: a.groups, loose: a.loose, points: s === this.out ? 0 : a.dead };
    });
    rows.forEach((r, s) => { this.totals[s] += r.points; });
    this.history.push(rows.map((r) => r.points));
    this.result = { out: this.out, wild: this.wild, rows };
    if (this.round >= this.rounds) {
      const [a, b] = this.totals;
      this.winner = a !== b ? (a < b ? 0 : 1) : this.out !== null ? this.out : this.starter;
      this.phase = 'over';
      this.turn = null;
      return this.ctx.update();
    }
    this.phase = 'roundEnd';
    this.turn = null;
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
    if (this.phase !== 'play' || slot !== this.turn) return;
    if (input.type === 'draw' && this.step === 'draw' && (input.from === 'deck' || input.from === 'discard')) return this.draw(slot, input.from);
    if (input.type === 'discard' && this.step === 'discard') {
      const i = input.i;
      if (Number.isInteger(i) && i >= 0 && i < this.hands[slot].length) this.throwAway(slot, i);
    }
  }

  view(viewer) {
    const mine = viewer === null ? null : this.hands[viewer];
    return {
      phase: this.phase,
      step: this.step,
      round: this.round,
      rounds: this.rounds,
      wild: this.wild,
      n: this.n,
      hand: mine,
      // Your hand laid out at its best.
      layout: mine ? arrange(mine, this.wild) : null,
      // Throwing one of these away goes out.
      goOut: mine && viewer === this.turn && this.step === 'discard' && this.out === null ? mine.map((_, i) => i).filter((i) => arrange(mine.filter((_, k) => k !== i), this.wild).dead === 0) : [],
      drew: viewer !== null && viewer === this.turn ? this.drew : null,
      handSizes: this.hands.map((h) => h.length),
      deck: this.deck.length,
      discardTop: this.discard.length ? this.discard[this.discard.length - 1] : null,
      turn: this.turn,
      out: this.out,
      lastMove: this.lastMove,
      took: this.took,
      result: this.result,
      totals: this.totals,
      history: this.history,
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
  id: 'wild-crowns',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'thinking',
  name: 'Wild Crowns',
  tagline: 'Rummy over eleven hands, one card more each time, and the wild card moves up with them.',
  create: (ctx) => new WildCrowns(ctx),
};
