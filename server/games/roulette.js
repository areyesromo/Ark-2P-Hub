// Roulette for two. One wheel (European: 0 to 36), one ball, and you both bet on the same spin with
// your own 1000 chips. Bets are secret until the betting closes, so you can't just copy. Straight
// up on a number pays 35 to 1; a dozen or a column 2 to 1; red or black, odd or even, 1-18 or 19-36
// pay evens (and lose on 0). After the last spin, whoever has more chips wins; run out of chips and
// the other wins there and then. The wheel is the same for both, so the game is how you bet: hold a
// lead, or chase one.

import { settingOf } from './options.js';

export const TIMING = { betMs: 30000, spinMs: 6000, payMs: 4500 };
export const START = 1000;
export const CHIPS = [10, 50, 100, 500];
export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const REDS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];

/** The spots you can bet on: n0..n36 and the outside bets. */
export const SPOTS = [...Array(37).keys()].map((n) => 'n' + n).concat(['red', 'black', 'odd', 'even', 'low', 'high', 'd1', 'd2', 'd3', 'c1', 'c2', 'c3']);

/** What a spot pays (as well as the stake back) when n comes up; 0 when it loses. */
export function payOf(spot, n) {
  if (spot[0] === 'n' && spot !== 'n') return Number(spot.slice(1)) === n ? 35 : 0;
  if (n === 0) return 0;
  switch (spot) {
    case 'red': return REDS.includes(n) ? 1 : 0;
    case 'black': return REDS.includes(n) ? 0 : 1;
    case 'odd': return n % 2 === 1 ? 1 : 0;
    case 'even': return n % 2 === 0 ? 1 : 0;
    case 'low': return n <= 18 ? 1 : 0;
    case 'high': return n >= 19 ? 1 : 0;
    case 'd1': case 'd2': case 'd3': return Math.ceil(n / 12) === Number(spot[1]) ? 2 : 0;
    case 'c1': case 'c2': case 'c3': return ((n - 1) % 3) + 1 === Number(spot[1]) ? 2 : 0;
    default: return 0;
  }
}

const total = (bets) => Object.values(bets).reduce((a, b) => a + b, 0);

export class Roulette {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const spins = settingOf(ctx, 'spins', 10);
    this.spins = [5, 10, 15].includes(spins) ? spins : 10;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.chips = [START, START];
    this.spin = 0;
    this.history = [];
    this.lastBets = [{}, {}];
    this.winner = null;
    this.result = null;
    this.nextSpin();
  }

  nextSpin() {
    this.spin++;
    this.bets = [{}, {}];
    this.done = [false, false];
    this.result = null;
    this.phase = 'bet';
    this.arm(TIMING.betMs, 'betTimeUp');
  }

  betTimeUp() {
    this.roll();
  }

  /** No more bets: the ball goes round. */
  roll() {
    const n = WHEEL[Math.floor(this.rng() * WHEEL.length)];
    const won = this.bets.map((b) => Object.entries(b).reduce((sum, [spot, amt]) => sum + (payOf(spot, n) ? amt * (payOf(spot, n) + 1) : 0), 0));
    const staked = this.bets.map(total);
    this.result = { n, bets: this.bets, staked, won, net: [won[0] - staked[0], won[1] - staked[1]] };
    this.lastBets = this.bets.map((b) => (total(b) ? b : {}));
    this.phase = 'spin';
    this.arm(TIMING.spinMs, 'pay');
  }

  pay() {
    const r = this.result;
    this.chips = this.chips.map((c, s) => c + r.net[s]);
    this.history.unshift(r.n);
    if (this.history.length > 12) this.history.pop();
    this.phase = 'paid';
    this.arm(TIMING.payMs, 'afterPay');
  }

  afterPay() {
    const broke = this.chips.map((c) => c <= 0);
    if (this.spin < this.spins && !broke[0] && !broke[1]) return this.nextSpin();
    const [a, b] = this.chips;
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.clearTimer();
    this.ctx.update();
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.due = null;
    // (The deadline is set before the update goes out, so the screens get the new time left.)
    if (this.clock || !/TimeUp$/.test(then)) {
      this.due = this.ctx.now() + ms;
      this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
    }
    this.ctx.update();
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    if (!this.clock && /TimeUp$/.test(this.after)) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'bet' || this.done[slot]) return;
    const bets = this.bets[slot];
    if (input.type === 'bet') {
      // Any amount in tens (the phone's chips are 10, 50, 100 and 500).
      if (!SPOTS.includes(input.spot) || !Number.isInteger(input.amount) || input.amount < 10 || input.amount % 10) return;
      if (total(bets) + input.amount > this.chips[slot]) return;
      bets[input.spot] = (bets[input.spot] || 0) + input.amount;
      return this.ctx.update();
    }
    if (input.type === 'clear') {
      if (!total(bets)) return;
      this.bets[slot] = {};
      return this.ctx.update();
    }
    if (input.type === 'rebet') {
      // The same bets as last spin, if you can cover them.
      const last = this.lastBets[slot];
      if (!total(last) || total(last) > this.chips[slot]) return;
      this.bets[slot] = Object.assign({}, last);
      return this.ctx.update();
    }
    if (input.type === 'done') {
      this.done[slot] = true;
      if (this.done[0] && this.done[1]) return this.roll();
      this.ctx.update();
    }
  }

  view() {
    return {
      phase: this.phase,
      spin: this.spin,
      spins: this.spins,
      chips: this.chips,
      done: this.done,
      // How many bets each has down (not where or how much: that's secret until the ball rolls).
      betCount: this.bets.map((b) => Object.keys(b).length),
      history: this.history,
      // The bets stay secret until the ball's rolling (then they're in result).
      result: this.result,
      timed: this.clock,
      timeLeftMs: this.phase === 'bet' && this.timer && this.due ? Math.max(0, this.due - this.ctx.now()) : 0,
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(), { you: slot, myBets: this.bets[slot], lastBets: this.lastBets[slot] });
  }
}

export default {
  id: 'roulette',
  category: 'board',
  phoneOnly: true, // (your bets are secret until the ball rolls)
  music: 'thinking',
  name: 'Roulette',
  tagline: 'One wheel, both betting on the same spin, in secret. Most chips after ten spins wins.',
  create: (ctx) => new Roulette(ctx),
};
