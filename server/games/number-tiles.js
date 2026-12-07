// Number Tiles: be first to lay down all your tiles. 106 tiles (1 to 13 in four colours, twice
// over, and two jokers); you each draw 14 (secret, on your phone). On your turn lay tiles on the
// table in sets: groups (one number in three or four colours) and runs (three or more in a row in
// one colour), a joker standing in for any tile. Your first meld must come from your own tiles and
// be worth 30 or more; after that you may add to the sets on the table and rearrange them however
// you like, as long as every set is whole when you finish and you laid at least one tile. Can't (or
// won't) play? Draw a tile instead. Empty your rack to win. If the pool runs dry, the lower rack
// (jokers count 30) wins. Out of time: you draw.

import { settingOf } from './options.js';
import { allTiles, checkPlay, rackValue, colourOf, numberOf, isJoker, COLOURS } from './number-tiles-rules.js';

export const RACK = 14;
export const MELD = 30;
export const WINS = 1;
export const TIMING = { turnMs: 90000, playedMs: 1500, gameEndMs: 8000 };

export const sortRack = (rack) => rack.sort((a, b) => (isJoker(a) ? 1 : 0) - (isJoker(b) ? 1 : 0) || COLOURS.indexOf(colourOf(a)) - COLOURS.indexOf(colourOf(b)) || numberOf(a) - numberOf(b) || (a < b ? -1 : 1));

export class NumberTiles {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.winsNeeded = settingOf(ctx, 'wins', WINS);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.scores = [0, 0];
    this.round = 0;
    this.starter = 1;
    this.winner = null;
    this.newRound();
  }

  newRound() {
    this.clearTimer();
    this.round++;
    this.starter = 1 - this.starter;
    const pool = allTiles();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    this.pool = pool;
    this.racks = [sortRack(pool.splice(-RACK)), sortRack(pool.splice(-RACK))];
    this.table = [];
    this.melded = [false, false];
    this.lastMove = null; // { by, kind: 'play' | 'draw', tiles (laid), n }
    this.rejected = [null, null]; // { reason, n }: your last play that didn't go (yours alone)
    this.drawn = [null, null]; // the tile you last drew (yours alone)
    this.n = 0;
    this.result = null;
    this.turn = this.starter;
    this.phase = 'play';
    this.armTurn();
  }

  armTurn() {
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    this.draw(this.turn, true);
  }

  play(s, table) {
    const res = checkPlay(this.table, this.racks[s], table, this.melded[s], MELD);
    if (res.error) {
      if (res.error !== 'bad') this.rejected[s] = { reason: res.error, n: ++this.n };
      return this.ctx.update();
    }
    this.table = res.table;
    this.racks[s] = this.racks[s].filter((t) => !res.used.includes(t));
    this.melded[s] = true;
    this.rejected[s] = null;
    this.lastMove = { by: s, kind: 'play', tiles: res.used, n: ++this.n };
    if (!this.racks[s].length) return this.finish(s);
    this.next(s);
  }

  draw(s, late) {
    if (!this.pool.length) return this.finish(null);
    const t = this.pool.pop();
    this.racks[s].push(t);
    sortRack(this.racks[s]);
    this.drawn[s] = t;
    this.rejected[s] = null;
    this.lastMove = { by: s, kind: 'draw', late: !!late, n: ++this.n };
    this.next(s);
  }

  next(s) {
    this.turn = 1 - s;
    this.phase = 'played';
    this.deadline = null;
    this.arm(TIMING.playedMs, 'resume');
  }

  resume() {
    this.phase = 'play';
    this.armTurn();
  }

  /** The end: `out` emptied their rack (or null: the pool ran dry, and the lower rack wins). */
  finish(out) {
    this.clearTimer();
    this.deadline = null;
    const left = this.racks.map(rackValue);
    let w = out;
    if (w === null) w = left[0] === left[1] ? null : left[0] < left[1] ? 0 : 1;
    if (w !== null) this.scores[w]++;
    this.result = { winner: w, left, out };
    this.turn = null;
    if (w !== null && this.scores[w] >= this.winsNeeded) {
      this.winner = w;
      this.phase = 'over';
      return this.ctx.update();
    }
    this.phase = 'roundEnd';
    this.arm(TIMING.gameEndMs, 'newRound');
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
    if (input.type === 'draw') return this.draw(slot);
    if (input.type === 'play') return this.play(slot, input.table);
  }

  view(viewer) {
    return {
      phase: this.phase,
      round: this.round,
      n: this.n,
      table: this.table,
      rack: viewer === null ? null : this.racks[viewer],
      rackSizes: this.racks.map((r) => r.length),
      pool: this.pool.length,
      melded: this.melded,
      lastMove: this.lastMove,
      rejected: viewer === null ? null : this.rejected[viewer],
      drawn: viewer === null ? null : this.drawn[viewer],
      turn: this.turn,
      result: this.result,
      // The racks are shown when the game ends.
      racks: this.phase === 'roundEnd' || this.phase === 'over' ? this.racks : null,
      scores: this.scores,
      winsNeeded: this.winsNeeded,
      meld: MELD,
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
  id: 'number-tiles',
  category: 'board',
  phoneOnly: true, // (your rack is secret)
  handheld: true,
  music: 'thinking',
  name: 'Number Tiles',
  tagline: 'Lay your numbered tiles in runs and groups, rearranging the table as you go. First to empty their rack wins.',
  create: (ctx) => new NumberTiles(ctx),
};
