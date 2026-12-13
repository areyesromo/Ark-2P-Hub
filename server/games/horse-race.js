// Horse Race Bets for two. Six horses line up each race with odds on the board, and you each have
// 500 coins and two whispers from the stables: how a couple of the horses have been training this
// week (flying, nothing special, or a bit lame). The odds only know a horse's record, not this
// week's form, so a good tip is worth backing. Each of you puts one secret bet on a horse to win;
// the race runs and a winning bet pays its odds (the stake back included). Most coins after the
// last race wins; run out of coins and the other wins there and then.
//
// The race is decided as it starts (each horse's chance is its record plus its form, with luck on
// top) and the screens animate it from the plan: everyone sees the same race.

import { settingOf } from './options.js';

export const TIMING = { betMs: 30000, raceMs: 12000, resultMs: 5000 };
export const START = 500;
export const FIELD = 6;
export const RACES = [6, 4, 8];
export const TIPS = 2; // whispers each, each race
export const FORM_PULL = 1.5; // how much this week's form moves a horse's chances
const MARGIN = 0.85; // the bookie's share: odds pay a little under the true chance
const NAMES = [
  'Thunder Biscuit', 'Lady Luck', 'Midnight Muffin', 'Galloping Gran', 'Sir Trots-a-Lot', 'Hay Fever',
  'Neigh Sayer', 'Pony Express', 'Mane Event', 'Saddle Up Sally', 'Oats McGee', 'Clip Clop',
  'Rapid Radish', 'Velvet Hoof', 'Dusty Boots', 'Lightning Lou', 'Carrot Cake', 'Whinny Pooh',
  'Brave Bramble', 'Gallant Gus', 'Spotty Dotty', 'Turbo Turnip', 'Silver Sock', 'Bumble Bolt',
  'Haystack Hero', 'Puddle Jumper', 'Captain Canter', 'Sunny Side', 'Rosie Rocket', 'Lucky Clover',
];
// The jockeys' silks: the colours are the silks themselves.
export const SILKS = ['#ef4444', '#3b82f6', '#facc15', '#22c55e', '#a855f7', '#f97316'];
export const FORMS = { '1': 'flying in training 🔥', '0': 'nothing special 😐', '-1': 'a bit lame 🤕' };

/** Win chances from strengths (a softmax, which the race's luck matches exactly). */
export function chances(strengths) {
  const top = Math.max(...strengths);
  const e = strengths.map((s) => Math.exp(s - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / sum);
}

export class HorseRace {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const races = settingOf(ctx, 'races', RACES[0]);
    this.races = RACES.includes(races) ? races : RACES[0];
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.coins = [START, START];
    this.race = 0;
    this.winner = null;
    this.nextRace();
  }

  nextRace() {
    this.race++;
    const names = NAMES.slice();
    this.horses = [];
    for (let i = 0; i < FIELD; i++) {
      const name = names.splice(Math.floor(this.rng() * names.length), 1)[0];
      const record = Math.round((this.rng() * 1.8 - 0.4) * 100) / 100; // its record: what the odds know
      const r = this.rng();
      const form = r < 0.28 ? 1 : r < 0.72 ? 0 : -1; // this week's form: only the tips know
      this.horses.push({ name, silk: SILKS[i], record, form });
    }
    const p = chances(this.horses.map((h) => h.record));
    this.horses.forEach((h, i) => { h.odds = Math.max(1.5, Math.round((MARGIN / p[i]) * 2) / 2); });
    // Two different horses whispered about to each of you (you may hear about the same one).
    this.tips = [0, 1].map(() => {
      const pool = [...Array(FIELD).keys()];
      const out = [];
      for (let k = 0; k < TIPS; k++) out.push(pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
      return out.sort((a, b) => a - b).map((i) => ({ horse: i, form: this.horses[i].form }));
    });
    this.bets = [null, null];
    this.done = [false, false];
    this.result = null;
    this.plan = null;
    this.phase = 'bet';
    this.arm(TIMING.betMs, 'betTimeUp');
  }

  betTimeUp() {
    this.run();
  }

  /** The gates open: the finishing order is decided now (strength plus luck), and the run is planned. */
  run() {
    const strengths = this.horses.map((h) => h.record + FORM_PULL * h.form);
    // Gumbel luck on each: the winner comes out with exactly the chances above.
    const scores = strengths.map((s) => s - Math.log(-Math.log(Math.max(1e-9, Math.min(1 - 1e-9, this.rng())))));
    const order = scores.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]).map(([, i]) => i);
    // Each horse's time at each sixth of the course: they bunch, surge and fade, but finish in order.
    const finish = [];
    order.forEach((h, place) => { finish[h] = 0.9 + place * (0.012 + this.rng() * 0.012); });
    const plan = this.horses.map((_, i) => {
      const marks = [];
      let t = 0;
      const pace = finish[i] / 6;
      for (let k = 1; k <= 6; k++) {
        t += pace * (0.8 + this.rng() * 0.4);
        marks.push(t);
      }
      const k = finish[i] / marks[5]; // (stretched so the line comes at its finishing time)
      return marks.map((m) => Math.round(m * k * 10000) / 10000);
    });
    const won = this.bets.map((b) => (b && b.horse === order[0] ? Math.round(b.amount * this.horses[b.horse].odds) : 0));
    const staked = this.bets.map((b) => (b ? b.amount : 0));
    this.result = { order, bets: this.bets, won, net: [won[0] - staked[0], won[1] - staked[1]], forms: this.horses.map((h) => h.form) };
    this.plan = plan;
    this.phase = 'race';
    this.arm(TIMING.raceMs, 'pay');
  }

  pay() {
    this.coins = this.coins.map((c, s) => c + this.result.net[s]);
    this.phase = 'result';
    this.arm(TIMING.resultMs, 'afterPay');
  }

  afterPay() {
    const broke = this.coins.map((c) => c < 10);
    if (this.race < this.races && !broke[0] && !broke[1]) return this.nextRace();
    const [a, b] = this.coins;
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.clearTimer();
    this.ctx.update();
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.due = null;
    if (this.clock || !/TimeUp$/.test(then)) {
      this.due = this.ctx.now() + ms;
      this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
    }
    this.ctx.update(); // (after the deadline is set, so the view has the right clock)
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
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'bet' || this.done[slot]) return;
    if (input.type === 'bet') {
      // One bet a race, in tens, on one horse (bet again to change it).
      const { horse, amount } = input;
      if (!Number.isInteger(horse) || horse < 0 || horse >= FIELD) return;
      if (!Number.isInteger(amount) || amount < 10 || amount % 10 || amount > this.coins[slot]) return;
      this.bets[slot] = { horse, amount };
      return this.ctx.update();
    }
    if (input.type === 'clear') {
      if (!this.bets[slot]) return;
      this.bets[slot] = null;
      return this.ctx.update();
    }
    if (input.type === 'done') {
      this.done[slot] = true;
      if (this.done[0] && this.done[1]) return this.run();
      this.ctx.update();
    }
  }

  view() {
    return {
      phase: this.phase,
      race: this.race,
      races: this.races,
      coins: this.coins,
      done: this.done,
      // The field as the board shows it: names, silks and odds (not this week's form).
      horses: this.horses.map((h) => ({ name: h.name, silk: h.silk, odds: h.odds })),
      // Whether each has a bet down (not which horse or how much: that's secret until the off).
      betDown: this.bets.map((b) => !!b),
      plan: this.plan,
      raceMs: TIMING.raceMs,
      raceLeftMs: this.phase === 'race' && this.due ? Math.max(0, this.due - this.ctx.now()) : 0,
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
    return Object.assign(this.view(), { you: slot, myBet: this.bets[slot], tips: this.tips[slot] });
  }
}

export default {
  id: 'horse-race',
  category: 'board',
  phoneOnly: true, // (your tips and your bet are secret)
  music: 'casual',
  name: 'Horse Race Bets',
  tagline: 'Read the odds, trust your stable tips, and back a horse. Most coins after six races wins.',
  create: (ctx) => new HorseRace(ctx),
};
