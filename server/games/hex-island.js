// Hex Island: settle an island of hexes with roads, villages and towns. First to 10 points.
//
// The island (hex-island-board.js) has 19 lands: timber, brick, wool, grain and ore, and a desert.
// Each land but the desert has a number from 2 to 12. Villages and towns go on the corners where
// lands meet, roads on the sides between corners.
// Setting out: you each put down a village and a road beside it, then again in the other order
// (the second player goes twice in the middle); your second village gives you one of each thing its
// lands make.
// On your turn you roll two dice: every land with that number gives 1 to each village beside it
// and 2 to each town, for both of you. A 7 brings the bandit: anyone holding more than 7 cards loses
// half of them (the most plentiful first), and whoever rolled moves the bandit to another land,
// which stops it paying out, and takes a card at random from the other player if they're beside it.
// Then build as much as you can pay for, in any order:
//   Road (🪵🧱): on a side next to your own road or building.
//   Village (🪵🧱🐑🌾): on a corner your road reaches, with no building on any corner next to it. 1 point.
//   Town (🌾🌾⛰️⛰️⛰️): in place of one of your villages. 2 points.
//   Scroll (🐑🌾⛰️): a secret card: a Knight (move the bandit), a Point, Road Crew (2 free roads),
//   Bumper Harvest (take any 2 cards) or Corner the Market (the other player's cards of one kind).
//   You can play one scroll a turn (a Knight even before you roll), but not on the turn you bought it.
// Trade with the bank: 4 of a kind for 1, or 3 with a harbour village, or 2 of the harbour's kind.
// The longest road (at least 5 sides, broken by the other's buildings) and the most Knights played
// (at least 3) are worth 2 points each (a tie leaves them where they are). First to 10 points on
// their own turn wins (or 8 for a quick game). With the timer on, a turn is 90 seconds: when it runs
// out the dice are rolled (if they weren't) and the turn ends.
//
// Hidden: your cards and scrolls (the other player and the TV see how many), until the end.

import { settingOf } from './options.js';
import { GEO, RES, PIPS, makeIsland } from './hex-island-board.js';

export const COSTS = {
  road: { timber: 1, brick: 1 },
  village: { timber: 1, brick: 1, wool: 1, grain: 1 },
  town: { grain: 2, ore: 3 },
  scroll: { wool: 1, grain: 1, ore: 1 },
};
export const PIECES = { road: 15, village: 5, town: 4 };
export const SCROLLS = { knight: 14, point: 5, roads: 2, harvest: 2, market: 2 };
export const TIMING = { turnMs: 90000 };
export const GOAL = 10;
export const MAX_TURNS = 200; // 100 each: then the most points wins

export class HexIsland {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.random = settingOf(ctx, 'board', 'fixed') === 'random';
    const goal = settingOf(ctx, 'points', GOAL);
    this.goal = [10, 8, 12].includes(goal) ? goal : GOAL;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.firstNext = null;
  }

  start() {
    const isl = makeIsland(this.random, this.rng);
    this.lands = isl.lands;
    this.nums = isl.nums;
    this.harbours = isl.harbours;
    this.bandit = this.lands.indexOf('desert');
    this.buildings = {}; // corner -> { slot, town }
    this.roads = {}; // side -> slot
    this.hands = [{}, {}];
    this.scrolls = [[], []]; // { kind, fresh } (fresh: bought this turn)
    this.knights = [0, 0];
    this.deck = [];
    for (const [kind, n] of Object.entries(SCROLLS)) for (let i = 0; i < n; i++) this.deck.push(kind);
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
    this.longest = null;
    this.army = null;
    const first = this.firstNext === null ? (this.rng() < 0.5 ? 0 : 1) : this.firstNext;
    this.firstNext = 1 - first;
    this.order = [first, 1 - first, 1 - first, first];
    this.step = 0;
    this.turn = first;
    this.phase = 'settle';
    this.placing = 'village';
    this.lastVillage = null;
    this.dice = null;
    this.played = false; // a scroll played this turn
    this.free = 0; // free roads (Road Crew) or cards to take (Bumper Harvest) left
    this.back = null; // the phase to go back to after the bandit moves
    this.log = [];
    this.turns = 0;
    this.stolen = null;
    this.winner = null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  // ---- what's where ----

  count(s, res) {
    return this.hands[s][res] || 0;
  }

  cards(s) {
    return RES.reduce((a, r) => a + this.count(s, r), 0);
  }

  canPay(s, cost) {
    return Object.entries(cost).every(([r, n]) => this.count(s, r) >= n);
  }

  pay(s, cost) {
    for (const [r, n] of Object.entries(cost)) this.hands[s][r] = this.count(s, r) - n;
  }

  give(s, res, n = 1) {
    this.hands[s][res] = this.count(s, res) + n;
  }

  piecesLeft(s, kind) {
    if (kind === 'road') return PIECES.road - Object.values(this.roads).filter((o) => o === s).length;
    const mine = Object.values(this.buildings).filter((b) => b.slot === s);
    return kind === 'town' ? PIECES.town - mine.filter((b) => b.town).length : PIECES.village - mine.filter((b) => !b.town).length;
  }

  /** A corner a village may go on: empty, and no building on a corner next to it. */
  open(v) {
    return !this.buildings[v] && GEO.verts[v].adj.every((u) => !this.buildings[u]);
  }

  /** Whether a player's road reaches a corner (and the other player's building doesn't block it). */
  reaches(s, v) {
    return GEO.verts[v].edges.some((e) => this.roads[e] === s);
  }

  roadSpots(s) {
    const out = [];
    GEO.edges.forEach((e, i) => {
      if (this.roads[i] !== undefined) return;
      const ok = [e.a, e.b].some((v) => {
        const b = this.buildings[v];
        if (b) return b.slot === s;
        return GEO.verts[v].edges.some((o) => o !== i && this.roads[o] === s);
      });
      if (ok) out.push(i);
    });
    return out;
  }

  villageSpots(s) {
    return GEO.verts.map((v, i) => i).filter((v) => this.open(v) && this.reaches(s, v));
  }

  /** The bank's rate for a resource: 4, 3 with an any-harbour village, 2 with that kind's harbour. */
  rate(s, res) {
    let r = 4;
    for (const h of this.harbours) {
      const e = GEO.edges[h.edge];
      if (![e.a, e.b].some((v) => this.buildings[v] && this.buildings[v].slot === s)) continue;
      if (h.kind === res) r = Math.min(r, 2);
      else if (h.kind === 'any') r = Math.min(r, 3);
    }
    return r;
  }

  /** The longest unbroken road a player has (sides), broken where the other player has a building. */
  roadLength(s) {
    const mine = Object.keys(this.roads).map(Number).filter((e) => this.roads[e] === s);
    let best = 0;
    const used = new Set();
    const walk = (v, len) => {
      if (len > best) best = len;
      const b = this.buildings[v];
      if (len > 0 && b && b.slot !== s) return;
      for (const e of GEO.verts[v].edges) {
        if (this.roads[e] !== s || used.has(e)) continue;
        used.add(e);
        const ed = GEO.edges[e];
        walk(ed.a === v ? ed.b : ed.a, len + 1);
        used.delete(e);
      }
    };
    for (const e of mine) {
      walk(GEO.edges[e].a, 0);
      walk(GEO.edges[e].b, 0);
    }
    return best;
  }

  /** Points: what's on the board and the bonuses; with hidden, the Point scrolls too. */
  points(s, hidden = false) {
    let p = 0;
    for (const b of Object.values(this.buildings)) if (b.slot === s) p += b.town ? 2 : 1;
    if (this.longest === s) p += 2;
    if (this.army === s) p += 2;
    if (hidden) p += this.scrolls[s].filter((c) => c.kind === 'point').length;
    return p;
  }

  updateBonuses() {
    // Longest road: at least 5 sides, and longer than the holder's to take it (a tie keeps it).
    const len = [0, 1].map((s) => this.roadLength(s));
    const h = this.longest;
    if (h === null) {
      for (const s of [0, 1]) if (len[s] >= 5 && len[s] > len[1 - s]) this.longest = s;
    } else if (len[1 - h] >= 5 && len[1 - h] > len[h]) {
      this.longest = 1 - h;
    } else if (len[h] < 5) {
      this.longest = null;
    }
    // Most knights: at least 3, and more than the holder's.
    const a = this.army;
    for (const s of [0, 1]) {
      if (this.knights[s] >= 3 && this.knights[s] > this.knights[1 - s] && a !== s) this.army = s;
    }
  }

  checkWin() {
    this.updateBonuses();
    if (this.points(this.turn, true) >= this.goal) {
      this.winner = this.turn;
      this.phase = 'over';
      this.clearTimer();
      this.after = null;
      return true;
    }
    return false;
  }

  // ---- the moves the player whose turn it is can make ----

  actions() {
    const s = this.turn;
    const out = [];
    if (this.phase === 'settle') {
      if (this.placing === 'village') {
        GEO.verts.forEach((v, i) => { if (this.open(i)) out.push({ id: 'village:' + i }); });
      } else {
        for (const e of GEO.verts[this.lastVillage].edges) if (this.roads[e] === undefined) out.push({ id: 'road:' + e });
      }
      return out;
    }
    const playable = (kind) => !this.played && this.scrolls[s].some((c) => c.kind === kind && !c.fresh);
    if (this.phase === 'roll') {
      out.push({ id: 'roll' });
      if (playable('knight')) out.push({ id: 'play:knight' });
      return out;
    }
    if (this.phase === 'bandit') {
      this.lands.forEach((l, h) => { if (h !== this.bandit) out.push({ id: 'bandit:' + h }); });
      return out;
    }
    if (this.phase === 'roads') {
      if (this.piecesLeft(s, 'road') > 0) for (const e of this.roadSpots(s)) out.push({ id: 'road:' + e });
      out.push({ id: 'done' });
      return out;
    }
    if (this.phase === 'harvest') return RES.map((r) => ({ id: 'take:' + r }));
    if (this.phase === 'market') return RES.map((r) => ({ id: 'corner:' + r }));
    if (this.phase !== 'build') return out;
    if (this.canPay(s, COSTS.town) && this.piecesLeft(s, 'town') > 0) {
      for (const [v, b] of Object.entries(this.buildings)) if (b.slot === s && !b.town) out.push({ id: 'town:' + v });
    }
    if (this.canPay(s, COSTS.village) && this.piecesLeft(s, 'village') > 0) for (const v of this.villageSpots(s)) out.push({ id: 'village:' + v });
    if (this.canPay(s, COSTS.road) && this.piecesLeft(s, 'road') > 0) for (const e of this.roadSpots(s)) out.push({ id: 'road:' + e });
    if (this.canPay(s, COSTS.scroll) && this.deck.length) out.push({ id: 'buy' });
    for (const kind of ['knight', 'roads', 'harvest', 'market']) if (playable(kind)) out.push({ id: 'play:' + kind });
    for (const give of RES) {
      if (this.count(s, give) < this.rate(s, give)) continue;
      for (const get of RES) if (get !== give) out.push({ id: 'trade:' + give + ':' + get, rate: this.rate(s, give) });
    }
    out.push({ id: 'end' });
    return out;
  }

  apply(s, id) {
    const [what, a, b] = id.split(':');
    if (what === 'village') {
      const v = Number(a);
      if (this.phase === 'build') this.pay(s, COSTS.village);
      this.buildings[v] = { slot: s, town: false };
      this.note({ ev: 'village', slot: s });
      if (this.phase === 'settle') {
        this.lastVillage = v;
        this.placing = 'road';
        if (this.step >= 2) for (const h of GEO.verts[v].hexes) if (this.lands[h] !== 'desert') this.give(s, this.lands[h]);
        return;
      }
    } else if (what === 'road') {
      const e = Number(a);
      if (this.phase === 'build') this.pay(s, COSTS.road);
      this.roads[e] = s;
      if (this.phase === 'settle') return this.nextSetup();
      if (this.phase === 'roads') {
        this.free--;
        if (this.free <= 0 || !this.roadSpots(s).length || this.piecesLeft(s, 'road') <= 0) this.phase = 'build';
      }
    } else if (what === 'town') {
      this.pay(s, COSTS.town);
      this.buildings[Number(a)].town = true;
      this.note({ ev: 'town', slot: s });
    } else if (what === 'buy') {
      this.pay(s, COSTS.scroll);
      this.scrolls[s].push({ kind: this.deck.pop(), fresh: true });
      this.note({ ev: 'buy', slot: s });
    } else if (what === 'play') {
      const i = this.scrolls[s].findIndex((c) => c.kind === a && !c.fresh);
      this.scrolls[s].splice(i, 1);
      this.played = true;
      this.note({ ev: 'play', slot: s, kind: a });
      if (a === 'knight') {
        this.knights[s]++;
        this.back = this.phase;
        this.phase = 'bandit';
      } else if (a === 'roads') {
        this.free = 2;
        this.phase = 'roads';
        if (!this.roadSpots(s).length || this.piecesLeft(s, 'road') <= 0) this.phase = 'build';
      } else if (a === 'harvest') {
        this.free = 2;
        this.phase = 'harvest';
      } else {
        this.phase = 'market';
      }
    } else if (what === 'take') {
      this.give(s, a);
      if (--this.free <= 0) this.phase = 'build';
    } else if (what === 'corner') {
      const n = this.count(1 - s, a);
      this.hands[1 - s][a] = 0;
      this.give(s, a, n);
      this.note({ ev: 'corner', slot: s, res: a, n });
      this.phase = 'build';
    } else if (what === 'trade') {
      const r = this.rate(s, a);
      this.hands[s][a] -= r;
      this.give(s, b);
    } else if (what === 'done') {
      this.phase = 'build';
    } else if (what === 'roll') {
      return this.roll();
    } else if (what === 'bandit') {
      return this.moveBandit(s, Number(a));
    } else if (what === 'end') {
      return this.endTurn();
    }
  }

  nextSetup() {
    this.step++;
    this.placing = 'village';
    if (this.step >= this.order.length) {
      this.turn = this.order[0];
      this.phase = 'roll';
      return this.arm(TIMING.turnMs, 'turnTimeUp');
    }
    this.turn = this.order[this.step];
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  roll() {
    const d = [1 + Math.floor(this.rng() * 6), 1 + Math.floor(this.rng() * 6)];
    const n = d[0] + d[1];
    const got = [{}, {}];
    if (n === 7) {
      // Anyone holding more than 7 loses half, from what they have most of.
      const lost = [0, 0];
      for (const s of [0, 1]) {
        let drop = this.cards(s) > 7 ? Math.floor(this.cards(s) / 2) : 0;
        lost[s] = drop;
        while (drop-- > 0) {
          const most = RES.reduce((m, r) => (this.count(s, r) > this.count(s, m) ? r : m), RES[0]);
          this.hands[s][most]--;
        }
      }
      this.dice = { d, n, got, lost };
      this.back = 'build';
      this.phase = 'bandit';
      return this.ctx.update();
    }
    this.nums.forEach((num, h) => {
      if (num !== n || h === this.bandit) return;
      for (const v of GEO.hexes[h].corners) {
        const b = this.buildings[v];
        if (!b) continue;
        const k = b.town ? 2 : 1;
        this.give(b.slot, this.lands[h], k);
        got[b.slot][this.lands[h]] = (got[b.slot][this.lands[h]] || 0) + k;
      }
    });
    this.dice = { d, n, got, lost: [0, 0] };
    this.phase = 'build';
    this.ctx.update();
  }

  moveBandit(s, h) {
    this.bandit = h;
    const other = 1 - s;
    const beside = GEO.hexes[h].corners.some((v) => this.buildings[v] && this.buildings[v].slot === other);
    let stole = null;
    if (beside && this.cards(other) > 0) {
      let k = Math.floor(this.rng() * this.cards(other));
      for (const r of RES) {
        if (k < this.count(other, r)) { stole = r; break; }
        k -= this.count(other, r);
      }
      this.hands[other][stole]--;
      this.give(s, stole);
    }
    this.note({ ev: 'bandit', slot: s, land: h, stole: !!stole });
    this.phase = this.back || 'build';
    this.back = null;
    this.stolen = stole ? { by: s, res: stole } : null;
  }

  endTurn() {
    for (const c of this.scrolls[this.turn]) c.fresh = false;
    this.turns++;
    if (this.turns >= MAX_TURNS) {
      // A very long game: the most points wins.
      this.updateBonuses();
      const [a, b] = [this.points(0, true), this.points(1, true)];
      this.winner = a === b ? null : a > b ? 0 : 1;
      this.phase = 'over';
      this.clearTimer();
      this.after = null;
      return;
    }
    this.turn = 1 - this.turn;
    this.phase = 'roll';
    this.played = false;
    this.dice = null;
    this.stolen = null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  /** Out of time: set out on the best-looking spot, roll if they hadn't, and that's the turn. */
  turnTimeUp() {
    if (this.phase === 'over') return;
    const s = this.turn;
    const step = this.step;
    const settingOut = this.phase === 'settle';
    for (let guard = 0; guard < 8 && this.phase !== 'over'; guard++) {
      if (settingOut && this.step !== step) break;
      if (this.phase === 'build') { this.endTurn(); break; }
      if (this.phase === 'settle' && this.placing === 'village') {
        const spots = this.actions().map((a) => Number(a.id.split(':')[1]));
        this.apply(s, 'village:' + spots.sort((p, q) => this.spotValue(q) - this.spotValue(p))[0]);
      } else if (this.phase === 'roads') {
        this.apply(s, 'done');
      } else if (this.phase === 'bandit') {
        this.apply(s, 'bandit:' + this.banditSpot(s));
      } else {
        this.apply(s, this.actions()[0].id);
        if (this.phase !== 'settle' && this.phase !== 'roll') this.checkWin();
      }
    }
    this.ctx.update();
  }

  /** The land that hurts the other player most: their buildings' dots on it. */
  banditSpot(s) {
    let best = -1;
    let at = this.lands.findIndex((l, h) => h !== this.bandit);
    this.lands.forEach((l, h) => {
      if (h === this.bandit) return;
      let score = 0;
      for (const v of GEO.hexes[h].corners) {
        const b = this.buildings[v];
        if (b) score += (b.slot === s ? -1 : 1) * (b.town ? 2 : 1) * (PIPS[this.nums[h]] || 0);
      }
      if (score > best) { best = score; at = h; }
    });
    return at;
  }

  /** How good a corner looks: the dots on its lands' numbers. */
  spotValue(v) {
    return GEO.verts[v].hexes.reduce((a, h) => a + (PIPS[this.nums[h]] || 0), 0);
  }

  note(line) {
    this.log.push(line);
    if (this.log.length > 6) this.log.shift();
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.due = null;
    if (this.clock) {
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
    if (this.phase === 'over' || !this.after || !this.clock) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'act' || typeof input.id !== 'string' || slot !== this.turn || this.phase === 'over') return;
    if (!this.actions().some((a) => a.id === input.id)) return;
    this.apply(slot, input.id);
    if (this.phase !== 'over' && this.phase !== 'settle' && this.phase !== 'roll') this.checkWin();
    this.ctx.update();
  }

  view() {
    const over = this.phase === 'over';
    return {
      phase: this.phase,
      placing: this.placing,
      turn: this.turn,
      goal: this.goal,
      lands: this.lands,
      nums: this.nums,
      harbours: this.harbours,
      bandit: this.bandit,
      buildings: this.buildings,
      roads: this.roads,
      dice: this.dice,
      points: [0, 1].map((s) => this.points(s, over)),
      cardCounts: [0, 1].map((s) => this.cards(s)),
      scrollCounts: [0, 1].map((s) => this.scrolls[s].length),
      knights: this.knights.slice(),
      roadLengths: [0, 1].map((s) => this.roadLength(s)),
      longest: this.longest,
      army: this.army,
      deckLeft: this.deck.length,
      turns: this.turns,
      log: this.log,
      timed: this.clock,
      timeLeftMs: this.due ? Math.max(0, this.due - this.ctx.now()) : 0,
      // At the end, everyone's scrolls are shown.
      reveal: over ? this.scrolls.map((list) => list.map((c) => c.kind)) : null,
      winner: this.winner,
    };
  }

  hostView() {
    return { ...this.view(), players: this.ctx.players };
  }

  playerView(slot) {
    const mine = slot === this.turn && this.phase !== 'over';
    const turnsLeft = MAX_TURNS - this.turns;
    return {
      ...this.view(),
      you: slot,
      hand: { ...this.hands[slot] },
      scrolls: this.scrolls[slot].map((c) => ({ ...c })),
      myPoints: this.points(slot, true),
      rates: RES.reduce((o, r) => ({ ...o, [r]: this.rate(slot, r) }), {}),
      // Only the two players know which card the bandit took.
      stolen: this.stolen,
      actions: mine ? this.actions() : [],
      turnsLeft,
    };
  }
}

export default {
  id: 'hex-island',
  name: 'Hex Island',
  tagline: 'Settle the island: roll for timber, brick, wool, grain and ore; build roads, villages and towns.',
  category: 'board',
  phoneOnly: true, // (your cards and scrolls are secret)
  music: 'casual',
  create: (ctx) => new HexIsland(ctx),
};
