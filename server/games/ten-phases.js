// Ten Phases: be first through all ten phases. A deck of 108: the numbers 1 to 12 in four colours
// (two of each), 8 wilds and 4 skips. Ten cards each; on your turn draw (the deck, or the discard
// unless it's a skip), then lay down this hand's phase if you can, add cards to any group on the
// table once yours is down, and end by throwing away a card. Throwing away a skip makes them miss a
// turn (you go again).
//   - A set is cards of one number, a run is numbers in a row (1 to 12, no wrapping), a colour group is
//     cards of one colour. A wild stands in for any card; each group needs at least one real card.
//   - The hand ends when one of you runs out of cards. Whoever laid their phase moves on to the next;
//     cards left in hand cost points (1-9: 5, 10-12: 10, skip: 15, wild: 25).
//   - Finish phase ten first to win (both in the same hand: fewer points wins, then whoever went out).
// The quick game plays five of the phases.

import { settingOf } from './options.js';

export const HAND = 10;
export const TIMING = { turnMs: 45000, playedMs: 1100, handEndMs: 9000 };
export const MAX_TURNS = 300; // a hand that goes nowhere ends (nobody went out)
export const COLOURS = ['r', 'b', 'g', 'y'];

// Each phase: its groups (kind and size).
const set = (n) => ({ kind: 'set', n });
const run = (n) => ({ kind: 'run', n });
const colour = (n) => ({ kind: 'colour', n });
export const PHASES = [
  [set(3), set(3)],
  [set(3), run(4)],
  [set(4), run(4)],
  [run(7)],
  [run(8)],
  [run(9)],
  [set(4), set(4)],
  [colour(7)],
  [set(5), set(2)],
  [set(5), set(3)],
];
export const QUICK = [0, 1, 2, 6, 9]; // the phases a quick game plays

export const isWild = (c) => c === 'W';
export const isSkip = (c) => c === 'S';
export const num = (c) => (isWild(c) || isSkip(c) ? 0 : Number(c.slice(1)));
export const col = (c) => (isWild(c) || isSkip(c) ? null : c[0]);
export const points = (c) => (isWild(c) ? 25 : isSkip(c) ? 15 : num(c) >= 10 ? 10 : 5);
/** Hand order: by number, then colour; wilds and skips last. */
export const order = (c) => (isWild(c) ? 200 : isSkip(c) ? 300 : num(c) * 10 + COLOURS.indexOf(col(c)));
const sortHand = (h) => h.sort((a, b) => order(a) - order(b));

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** The targets one group could aim at: a number (set), the lowest number (run), a colour. */
function targets(g) {
  if (g.kind === 'set') return Array.from({ length: 12 }, (_, k) => k + 1);
  if (g.kind === 'run') return Array.from({ length: 13 - g.n }, (_, k) => k + 1);
  return COLOURS;
}
/** Does real card c fit group spec g aimed at target t? */
const fits = (c, g, t) => (g.kind === 'set' ? num(c) === t : g.kind === 'run' ? num(c) >= t && num(c) < t + g.n : col(c) === t);

/**
 * The best go at a phase with these cards: for every choice of targets, give each group the real
 * cards that fit (a run one of each number), and wilds for the gaps. Returns
 * { need, groups } (need: cards still missing once the wilds are used; groups: indices into cards,
 * only when need is 0). Skips never count.
 */
export function solve(cards, phase) {
  const wilds = cards.map((c, i) => (isWild(c) ? i : -1)).filter((i) => i >= 0);
  let best = { need: Infinity, groups: null };
  const tryTargets = (ts) => {
    const used = new Set();
    const groups = [];
    let need = 0;
    phase.forEach((g, k) => {
      const got = [];
      const nums = new Set();
      cards.forEach((c, i) => {
        if (got.length >= g.n || used.has(i) || isWild(c) || isSkip(c) || !fits(c, g, ts[k])) return;
        if (g.kind === 'run') {
          if (nums.has(num(c))) return;
          nums.add(num(c));
        }
        got.push(i);
        used.add(i);
      });
      need += g.n - got.length;
      groups.push(got);
    });
    // Every group needs a real card (a group of wilds alone counts as one card short).
    const empty = groups.some((x) => !x.length);
    const left = Math.max(0, need - wilds.length) + (empty ? 1 : 0);
    if (left < best.need) {
      const ws = [...wilds];
      best = { need: left, groups: left ? null : groups.map((x, k) => [...x, ...ws.splice(0, phase[k].n - x.length)]) };
    }
  };
  const ts0 = targets(phase[0]);
  if (phase.length === 1) for (const a of ts0) tryTargets([a]);
  else for (const a of ts0) for (const b of targets(phase[1])) tryTargets([a, b]);
  return best;
}

/** A group laid on the table, from its spec and cards: works out its number, colour or run ends. */
export function makeGroup(owner, spec, cards) {
  const real = cards.filter((c) => !isWild(c));
  const g = { owner, kind: spec.kind, cards: [...cards] };
  if (spec.kind === 'set') g.v = num(real[0]);
  else if (spec.kind === 'colour') g.c = col(real[0]);
  else {
    const ns = real.map(num);
    const lo = Math.min(Math.min(...ns), 13 - cards.length); // the wilds go on top where they can
    g.lo = lo;
    g.hi = lo + cards.length - 1;
    // In order, a wild in each gap.
    const wilds = cards.filter(isWild);
    g.cards = [];
    for (let v = lo; v <= g.hi; v++) g.cards.push(real.find((c) => num(c) === v) || wilds.pop());
  }
  return g;
}

/** Can card c go on group g? (Runs grow at either end; a wild goes on top, or below at 12.) */
export function canHit(c, g) {
  if (isSkip(c)) return false;
  if (g.kind === 'set') return isWild(c) || num(c) === g.v;
  if (g.kind === 'colour') return isWild(c) || col(c) === g.c;
  if (isWild(c)) return g.hi < 12 || g.lo > 1;
  return num(c) === g.hi + 1 || num(c) === g.lo - 1;
}

export class TenPhases {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.list = settingOf(ctx, 'length', 'full') === 'quick' ? QUICK : PHASES.map((_, k) => k);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.at = [0, 0]; // how far through the list each is
    this.totals = [0, 0];
    this.round = 0;
    this.starter = 1;
    this.winner = null;
    this.newHand();
  }

  phaseOf(s) {
    return PHASES[this.list[this.at[s]]];
  }

  newHand() {
    this.clearTimer();
    this.round++;
    this.starter = 1 - this.starter;
    const deck = ['W', 'W', 'W', 'W', 'W', 'W', 'W', 'W', 'S', 'S', 'S', 'S'];
    for (const c of COLOURS) for (let v = 1; v <= 12; v++) deck.push(c + v, c + v);
    this.deck = shuffle(deck, this.rng);
    this.hands = [sortHand(this.deck.splice(-HAND)), sortHand(this.deck.splice(-HAND))];
    this.discard = [this.deck.pop()];
    this.groups = [];
    this.laid = [false, false];
    this.turn = this.starter;
    this.lastMove = null;
    this.drew = null;
    this.n = 0;
    this.turns = 0;
    this.result = null;
    this.beginTurn();
  }

  beginTurn() {
    if (++this.turns > MAX_TURNS) return this.endHand(null);
    this.phase = 'play';
    this.step = 'draw';
    this.drew = null;
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  /** Out of time: draw from the deck if you haven't, then throw away the card you drew (or your last). */
  turnTimeUp() {
    const s = this.turn;
    if (this.step === 'draw') this.draw(s, 'deck');
    const h = this.hands[s];
    const i = this.drew !== null && this.drew < h.length ? this.drew : h.length - 1;
    this.throwAway(s, i, true);
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  draw(s, from) {
    if (from === 'discard') {
      const top = this.discard[this.discard.length - 1];
      if (!top || isSkip(top)) return;
      this.discard.pop();
      this.take(s, top, 'discard');
      return;
    }
    if (!this.deck.length) {
      // Shuffle the discards (all but the top) into a new deck.
      const top = this.discard.pop();
      this.deck = shuffle(this.discard, this.rng);
      this.discard = top ? [top] : [];
      if (!this.deck.length) return this.endHand(null);
    }
    this.take(s, this.deck.pop(), 'deck');
  }

  take(s, c, from) {
    const h = this.hands[s];
    h.push(c);
    sortHand(h);
    this.drew = h.indexOf(c);
    this.step = 'act';
    this.log({ by: s, kind: 'draw', from, card: from === 'discard' ? c : null });
    this.ctx.update();
  }

  /** Lay down this hand's phase with the picked cards (extras that fit go on the new groups). */
  lay(s, idx) {
    const h = this.hands[s];
    const cards = idx.map((i) => h[i]);
    const phase = this.phaseOf(s);
    const sol = solve(cards, phase);
    if (sol.need || !sol.groups) return;
    const groups = sol.groups.map((g, k) => makeGroup(s, phase[k], g.map((i) => cards[i])));
    const usedAll = new Set(sol.groups.flat());
    for (let i = 0; i < cards.length; i++) {
      if (usedAll.has(i)) continue;
      const g = groups.find((x) => canHit(cards[i], x));
      if (!g) return; // a card that doesn't fit: nothing happens
      this.addTo(g, cards[i]);
    }
    this.groups.push(...groups);
    this.laid[s] = true;
    const gone = new Set(idx);
    this.hands[s] = h.filter((_, i) => !gone.has(i));
    this.drew = null;
    this.log({ by: s, kind: 'lay', phase: this.list[this.at[s]] });
    if (!this.hands[s].length) return this.endHand(s);
    this.ctx.update();
  }

  addTo(g, c) {
    if (g.kind !== 'run') g.cards.push(c);
    else if (isWild(c) ? g.hi < 12 : num(c) === g.hi + 1) { g.cards.push(c); g.hi++; }
    else { g.cards.unshift(c); g.lo--; }
  }

  hit(s, i, gi) {
    const c = this.hands[s][i];
    const g = this.groups[gi];
    if (!canHit(c, g)) return;
    this.addTo(g, c);
    this.hands[s].splice(i, 1);
    this.drew = null;
    this.log({ by: s, kind: 'hit', card: c, owner: g.owner });
    if (!this.hands[s].length) return this.endHand(s);
    this.ctx.update();
  }

  throwAway(s, i, late) {
    const c = this.hands[s][i];
    this.hands[s].splice(i, 1);
    this.discard.push(c);
    this.drew = null;
    this.log({ by: s, kind: 'discard', card: c, late: !!late, skip: isSkip(c) });
    if (!this.hands[s].length) return this.endHand(s);
    // A skip: they miss their turn, so it's you again.
    this.turn = isSkip(c) ? s : 1 - s;
    this.phase = 'played';
    this.step = null;
    this.deadline = null;
    this.arm(TIMING.playedMs, 'beginTurn');
  }

  /** The hand's over (`out`: who went out, or null). */
  endHand(out) {
    this.clearTimer();
    this.deadline = null;
    this.step = null;
    const last = this.list.length;
    const rows = [0, 1].map((s) => {
      const left = this.hands[s].reduce((t, c) => t + points(c), 0);
      return { phase: this.list[this.at[s]], laid: this.laid[s], points: left };
    });
    rows.forEach((r, s) => {
      this.totals[s] += r.points;
      if (r.laid) this.at[s]++;
    });
    this.result = { out, rows };
    const done = [0, 1].filter((s) => this.at[s] >= last);
    if (done.length) {
      if (done.length === 1) this.winner = done[0];
      else if (this.totals[0] !== this.totals[1]) this.winner = this.totals[0] < this.totals[1] ? 0 : 1;
      else this.winner = out === null ? this.starter : out;
      this.phase = 'over';
      this.turn = null;
      return this.ctx.update();
    }
    this.phase = 'handEnd';
    this.turn = null;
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
    const okI = (i) => Number.isInteger(i) && i >= 0 && i < h.length;
    if (input.type === 'draw') {
      if (this.step === 'draw' && (input.from === 'deck' || input.from === 'discard')) this.draw(slot, input.from);
      return;
    }
    if (this.step !== 'act') return;
    if (input.type === 'lay') {
      const idx = input.cards;
      if (this.laid[slot] || !Array.isArray(idx) || !idx.length || idx.length > h.length || !idx.every(okI) || new Set(idx).size !== idx.length) return;
      this.lay(slot, idx);
    } else if (input.type === 'hit') {
      if (!this.laid[slot] || !okI(input.i) || !Number.isInteger(input.g) || input.g < 0 || input.g >= this.groups.length) return;
      this.hit(slot, input.i, input.g);
    } else if (input.type === 'discard') {
      if (okI(input.i)) this.throwAway(slot, input.i);
    }
  }

  view(viewer) {
    return {
      phase: this.phase,
      step: this.step,
      round: this.round,
      n: this.n,
      list: this.list,
      at: this.at,
      laid: this.laid,
      hand: viewer === null ? null : this.hands[viewer],
      drew: viewer !== null && viewer === this.turn ? this.drew : null,
      handSizes: this.hands.map((h) => h.length),
      groups: this.groups,
      deck: this.deck.length,
      discardTop: this.discard.length ? this.discard[this.discard.length - 1] : null,
      turn: this.turn,
      lastMove: this.lastMove,
      result: this.result,
      totals: this.totals,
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
  id: 'ten-phases',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'thinking',
  name: 'Ten Phases',
  tagline: 'Sets, runs and a colour: lay down each hand\'s phase and be first through all ten.',
  create: (ctx) => new TenPhases(ctx),
};
