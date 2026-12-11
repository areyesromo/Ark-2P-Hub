// Craps for two. You take turns as the shooter, but you both bet on every roll of the same dice, each
// with your own 1000 chips. Before the come-out roll you bet secretly: Pass (with the dice) or Don't
// Pass (against them), or sit the round out. Come-out: 7 or 11 wins for Pass, 2, 3 or 12 wins for
// Don't (12 is a tie for Don't). Any other number becomes the point: then you can back your bet
// with odds (up to twice it), which pay fair: 2 to 1 on 4 and 10, 3 to 2 on 5 and 9, 6 to 5 on 6
// and 8 (Don't gets the other way round). The shooter rolls until the point comes again (Pass wins)
// or a 7 (Don't wins). After the last round, more chips wins; run short of chips and it's over.

import { settingOf } from './options.js';

export const TIMING = { betMs: 25000, rollMs: 12000, rollingMs: 1300, oddsMs: 15000, roundMs: 3800 };
export const START = 1000;
export const AMOUNTS = [20, 50, 100, 200];
export const MIN_BET = AMOUNTS[0];

/** What odds pay on a point, for Pass ([win, stake]); Don't is the other way round. */
export const ODDS = { 4: [2, 1], 10: [2, 1], 5: [3, 2], 9: [3, 2], 6: [6, 5], 8: [6, 5] };

/** A bet's result in chips (+ won, - lost, 0 a tie): line is the bet, odds what backs it. */
export function settle(bet, total, point) {
  if (!bet) return 0;
  const pass = bet.side === 'pass';
  let passWins;
  if (point === null) {
    if (total === 7 || total === 11) passWins = true;
    else if (total === 2 || total === 3) passWins = false;
    else if (total === 12) {
      if (!pass) return 0;
      passWins = false;
    } else return 0; // (a point's set: nothing settles yet)
  } else if (total === point) passWins = true;
  else if (total === 7) passWins = false;
  else return 0;
  const won = pass === passWins;
  let oddsPay = 0;
  if (bet.odds && point !== null) {
    const [a, b] = ODDS[point];
    oddsPay = won ? Math.floor(pass ? (bet.odds * a) / b : (bet.odds * b) / a) : -bet.odds;
  }
  return (won ? bet.amount : -bet.amount) + oddsPay;
}

export class Craps {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const rounds = settingOf(ctx, 'rounds', 10);
    this.rounds = [6, 10, 14].includes(rounds) ? rounds : 10;
    this.timer = null;
  }

  start() {
    this.chips = [START, START];
    this.round = 0;
    this.shooter = Math.floor(this.rng() * 2);
    this.dice = null;
    this.rollNo = 0;
    this.winner = null;
    this.nextRound();
  }

  nextRound() {
    if (this.round >= this.rounds || this.chips.some((c) => c < MIN_BET)) return this.finish();
    this.round++;
    if (this.round > 1) this.shooter = 1 - this.shooter;
    this.point = null;
    this.bets = [null, null];
    this.locked = [false, false];
    this.rolls = [];
    this.result = null;
    this.runPhase('bet', TIMING.betMs, 'betTimeUp');
  }

  runPhase(phase, ms, then) {
    this.clearTimer();
    this.phase = phase;
    this.after = then;
    this.due = this.ctx.now() + ms;
    this.ctx.update();
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    this.due += downMs;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, Math.max(0, this.due - this.ctx.now()));
  }

  /** Time's up for betting: anyone who hasn't bet sits this round out. */
  betTimeUp() {
    this.locked = [true, true];
    this.toRoll();
  }

  toRoll() {
    this.runPhase(this.point === null ? 'comeout' : 'point', TIMING.rollMs, 'roll');
  }

  roll() {
    this.dice = [1 + Math.floor(this.rng() * 6), 1 + Math.floor(this.rng() * 6)];
    this.rollNo++;
    this.runPhase('rolling', TIMING.rollingMs, 'afterRoll');
  }

  afterRoll() {
    const total = this.dice[0] + this.dice[1];
    this.rolls.push(total);
    const done = this.point === null ? [2, 3, 7, 11, 12].includes(total) : total === this.point || total === 7;
    if (done) {
      const delta = this.bets.map((b) => settle(b, total, this.point));
      this.chips = this.chips.map((c, i) => c + delta[i]);
      this.result = { total, delta, passWins: this.point === null ? total === 7 || total === 11 : total === this.point };
      return this.runPhase('roundOver', TIMING.roundMs, 'nextRound');
    }
    if (this.point === null) {
      // A point: time to back your bet with odds (if you can afford any).
      this.point = total;
      this.locked = this.bets.map((b, i) => !b || this.chips[i] - b.amount < b.amount);
      if (this.locked.every(Boolean)) return this.toRoll();
      return this.runPhase('odds', TIMING.oddsMs, 'oddsTimeUp');
    }
    this.toRoll();
  }

  oddsTimeUp() {
    this.locked = [true, true];
    this.toRoll();
  }

  finish() {
    this.clearTimer();
    const [a, b] = this.chips;
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.after = null;
    this.ctx.update();
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type === 'bet' && this.phase === 'bet' && !this.locked[slot]) {
      const { side, amount } = input;
      if (amount === 0) this.bets[slot] = null;
      else if ((side === 'pass' || side === 'dont') && AMOUNTS.includes(amount) && amount <= this.chips[slot]) this.bets[slot] = { side, amount, odds: 0 };
      else return;
      this.locked[slot] = true;
      if (this.locked.every(Boolean)) return this.toRoll();
      return this.ctx.update();
    }
    if (input.type === 'odds' && this.phase === 'odds' && !this.locked[slot]) {
      const times = input.times;
      const bet = this.bets[slot];
      if (![0, 1, 2].includes(times) || !bet || bet.amount * (1 + times) > this.chips[slot]) return;
      bet.odds = bet.amount * times;
      this.locked[slot] = true;
      if (this.locked.every(Boolean)) return this.toRoll();
      return this.ctx.update();
    }
    if (input.type === 'roll' && slot === this.shooter && (this.phase === 'comeout' || this.phase === 'point')) this.roll();
  }

  view() {
    // Bets are secret while you're choosing them (the TV shows only who's locked in).
    const secret = this.phase === 'bet' || this.phase === 'odds';
    return {
      phase: this.phase,
      round: this.round,
      rounds: this.rounds,
      shooter: this.shooter,
      chips: this.chips,
      dice: this.dice,
      rollNo: this.rollNo,
      point: this.point,
      rolls: this.rolls,
      locked: this.locked,
      bets: secret ? null : this.bets,
      result: this.result,
      leftMs: this.phase === 'over' ? 0 : Math.max(0, this.due - this.ctx.now()),
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(), { you: slot, mine: this.bets[slot] });
  }
}

export default {
  id: 'craps',
  phoneOnly: true, // (your bets are secret until the betting closes)
  music: 'casual',
  name: 'Craps',
  tagline: 'Take turns with the dice and bet on every roll: Pass or Don\'t Pass, then back it with odds. More chips wins.',
  create: (ctx) => new Craps(ctx),
};
