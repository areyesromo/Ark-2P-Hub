// Road Race: be first to drive exactly 1000 km. A deck of 106: distance cards (25, 50, 75, 100 and
// 200 km), hazards to slow the other down (Red Light, Speed Limit, Empty Tank, Flat Tyre, Crash),
// their fixes (Green Light, End of Limit, Fuel, Spare Tyre, Repair) and four safeties (Emergency
// Vehicle: no Red Lights or limits; Big Tank; Tough Tyres; Ace Driver). You hold six; on your turn
// draw one and play or throw away one.
//   - You need a Green Light to start, and again after fixing a hazard (the Emergency Vehicle needs none).
//   - A hazard goes on the other only while they're rolling, and not past a safety they've played.
//   - Under a Speed Limit only 25 and 50 km cards; no more than two 200s a hand; no going past 1000.
//   - Playing a safety is a free extra turn. Holding it when they play its hazard on you plays it at
//     once: a counter, worth 300 more.
// The hand ends at 1000 km, or when both hands are empty after the deck runs out. Scores: the km
// driven; 100 a safety (300 more for all four); 300 a counter; reaching 1000: 400, and 300 more each
// for doing it after the deck ran out, with no 200s, or while they're still on 0 km. First to 5000
// (or 2500) wins; a tie plays on. Out of time: your first card is thrown away.

import { settingOf } from './options.js';

export const TARGET = 5000;
export const TRIP = 1000;
export const HAND = 6;
export const TIMING = { turnMs: 30000, playedMs: 1300, handEndMs: 9000 };

export const COUNTS = {
  d25: 10, d50: 10, d75: 10, d100: 12, d200: 4,
  stop: 5, limit: 4, gas: 3, flat: 3, crash: 3,
  go: 14, unlimit: 6, fuel: 6, spare: 6, repair: 6,
  sirens: 1, tank: 1, tough: 1, ace: 1,
};
// Each hazard's fix and the safety that guards against it.
export const FIX = { stop: 'go', limit: 'unlimit', gas: 'fuel', flat: 'spare', crash: 'repair' };
export const SAFE = { stop: 'sirens', limit: 'sirens', gas: 'tank', flat: 'tough', crash: 'ace' };
export const HAZARDS = Object.keys(FIX);
export const SAFETIES = ['sirens', 'tank', 'tough', 'ace'];
export const km = (c) => (c[0] === 'd' ? Number(c.slice(1)) : 0);
export const kindOf = (c) => (km(c) ? 'distance' : HAZARDS.includes(c) ? 'hazard' : SAFETIES.includes(c) ? 'safety' : 'remedy');

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** A fresh car: stopped at the start, waiting for a Green Light. */
const newCar = () => ({ km: 0, hazard: null, needGo: true, limit: false, safeties: [], counters: 0, twoHundreds: 0 });

/** Does the safety list guard against this hazard? */
const guarded = (car, h) => car.safeties.includes(SAFE[h]);
const rolling = (car) => !car.hazard && (!car.needGo || car.safeties.includes('sirens'));

/** Can `car` play card c on itself (distance, remedy, safety)? And can c (a hazard) go on `them`? */
export function canPlay(c, car, them) {
  const k = kindOf(c);
  if (k === 'safety') return true;
  if (k === 'distance') {
    const d = km(c);
    if (!rolling(car) || car.km + d > TRIP) return false;
    if (car.limit && !car.safeties.includes('sirens') && d > 50) return false;
    return !(d === 200 && car.twoHundreds >= 2);
  }
  if (k === 'remedy') {
    if (c === 'unlimit') return car.limit;
    if (c === 'go') return car.hazard === 'stop' || (!car.hazard && car.needGo && !car.safeties.includes('sirens'));
    return !!car.hazard && FIX[car.hazard] === c;
  }
  // A hazard on them.
  if (guarded(them, c)) return false;
  if (c === 'limit') return !them.limit;
  return rolling(them);
}

export class RoadRace {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.target = settingOf(ctx, 'target', TARGET);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.totals = [0, 0];
    this.round = 0;
    this.starter = 1;
    this.winner = null;
    this.newHand();
  }

  newHand() {
    this.clearTimer();
    this.round++;
    this.starter = 1 - this.starter;
    const deck = [];
    for (const [c, n] of Object.entries(COUNTS)) for (let i = 0; i < n; i++) deck.push(c);
    this.deck = shuffle(deck, this.rng);
    this.hands = [this.deck.splice(-HAND), this.deck.splice(-HAND)];
    this.cars = [newCar(), newCar()];
    this.discard = [];
    this.turn = this.starter;
    this.lastMove = null;
    this.n = 0;
    this.result = null;
    this.deckOutAt = null;
    this.beginTurn();
  }

  beginTurn() {
    const s = this.turn;
    if (this.deck.length) this.hands[s].push(this.deck.pop());
    else if (this.deckOutAt === null) this.deckOutAt = this.n;
    if (!this.hands[0].length && !this.hands[1].length) return this.endHand(null);
    if (!this.hands[s].length) return this.pass();
    this.phase = 'play';
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  /** Nothing in hand (the deck's run out): the turn goes by. */
  pass() {
    this.turn = 1 - this.turn;
    this.beginTurn();
  }

  turnTimeUp() {
    this.throwAway(this.turn, 0, true);
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  play(s, i) {
    const o = 1 - s;
    const c = this.hands[s][i];
    const me = this.cars[s];
    const them = this.cars[o];
    if (!canPlay(c, me, them)) return;
    this.hands[s].splice(i, 1);
    const k = kindOf(c);
    const move = { by: s, kind: k, card: c };
    let again = false;
    if (k === 'distance') {
      me.km += km(c);
      if (km(c) === 200) me.twoHundreds++;
      this.discard.push(c);
    } else if (k === 'remedy') {
      if (c === 'unlimit') me.limit = false;
      else if (c === 'go') { me.hazard = null; me.needGo = false; }
      else { me.hazard = null; me.needGo = true; }
      this.discard.push(c);
    } else if (k === 'safety') {
      this.addSafety(me, c);
      again = true; // a free extra turn
    } else {
      // A hazard on them, unless they hold its safety: then they play it at once (a counter).
      const counter = this.hands[o].indexOf(SAFE[c]);
      if (counter >= 0) {
        this.hands[o].splice(counter, 1);
        this.addSafety(them, SAFE[c]);
        them.counters++;
        this.discard.push(c);
        move.countered = SAFE[c];
        if (this.deck.length) this.hands[o].push(this.deck.pop());
      } else if (c === 'limit') them.limit = true;
      else them.hazard = c;
    }
    this.log(move);
    if (me.km === TRIP) return this.endHand(s);
    this.next(again ? s : o);
  }

  addSafety(car, c) {
    car.safeties.push(c);
    if (c === 'sirens') {
      car.limit = false;
      if (car.hazard === 'stop') car.hazard = null;
    } else if (car.hazard && SAFE[car.hazard] === c) car.hazard = null;
  }

  throwAway(s, i, late) {
    const c = this.hands[s][i];
    this.hands[s].splice(i, 1);
    this.discard.push(c);
    this.log({ by: s, kind: 'discard', card: c, late: !!late });
    this.next(1 - s);
  }

  /** A short pause on the play, then `s` is on. */
  next(s) {
    this.turn = s;
    this.phase = 'played';
    this.deadline = null;
    this.arm(TIMING.playedMs, 'beginTurn');
  }

  /** The hand's scores. `w`: who reached 1000 (or null). */
  endHand(w) {
    this.clearTimer();
    this.deadline = null;
    const rows = this.cars.map((car, s) => {
      const r = { km: car.km, safeties: car.safeties.length * 100 + (car.safeties.length === 4 ? 300 : 0), counters: car.counters * 300, trip: 0, late: 0, safe: 0, shutout: 0 };
      if (s === w) {
        r.trip = 400;
        if (this.deckOutAt !== null) r.late = 300;
        if (!car.twoHundreds) r.safe = 300;
        if (!this.cars[1 - s].km) r.shutout = 500;
      }
      r.total = r.km + r.safeties + r.counters + r.trip + r.late + r.safe + r.shutout;
      return r;
    });
    rows.forEach((r, s) => { this.totals[s] += r.total; });
    this.result = { finisher: w, rows };
    const [a, b] = this.totals;
    if ((a >= this.target || b >= this.target) && a !== b) {
      this.winner = a > b ? 0 : 1;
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
    const i = input.i;
    if (!Number.isInteger(i) || i < 0 || i >= this.hands[slot].length) return;
    if (input.type === 'play') this.play(slot, i);
    else if (input.type === 'discard') this.throwAway(slot, i);
  }

  view(viewer) {
    return {
      phase: this.phase,
      round: this.round,
      n: this.n,
      hand: viewer === null ? null : this.hands[viewer],
      handSizes: this.hands.map((h) => h.length),
      cars: this.cars,
      deck: this.deck.length,
      discardTop: this.discard.length ? this.discard[this.discard.length - 1] : null,
      turn: this.turn,
      lastMove: this.lastMove,
      result: this.result,
      totals: this.totals,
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
  id: 'road-race',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'action',
  name: 'Road Race',
  tagline: 'Drive exactly 1000 km first. Hit them with red lights, flat tyres and empty tanks, and keep a safety up your sleeve.',
  create: (ctx) => new RoadRace(ctx),
};
