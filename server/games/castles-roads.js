// Castles & Roads: lay land tiles to build a map together, and claim its roads, cities and cloisters.
//
// The bag holds 71 square land tiles (and one more starts the map). Each edge of a tile is field,
// road or city. On your turn you draw a tile (both of you see it), turn it as you like and lay it
// next to the map so every edge it touches matches (road to road, city to city, field to field).
// A tile that fits nowhere goes back in the box and you draw again. Then you may put one of your
// 7 followers on a road, city or cloister of the tile you just laid, as long as nobody already
// has a follower anywhere on that road or city.
// A road is finished when both ends stop (at a crossing, a village, a city or a cloister); a city
// when its walls close all the way round; a cloister when all eight squares round it are filled.
// When a road or city is finished, whoever has the most followers on it scores it (both, on a tie):
// a road 1 point a tile, a city 2 a tile and 2 a shield. A finished cloister scores 9. Followers
// on a finished feature come home. When the bag is empty, every unfinished feature scores for its
// followers at the lower rate: a road or city 1 a tile (and 1 a shield), a cloister 1 for itself and
// 1 for each tile round it. Most points wins. With the timer on, a turn is 60 seconds: when it runs
// out the tile goes in the first place it fits and no follower goes down.
//
// Everything is on the table, so there is nothing hidden: the bag's order is the only secret.

import { settingOf } from './options.js';

export const FOLLOWERS = 7;
export const TIMING = { turnMs: 60000 };
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W

// The tile types: edges (N E S W: f field, r road, c city), the features on the tile (the edges each
// joins), whether it has a shield, and how many are in the bag.
export const TILES = {
  cloister: { edges: 'ffff', feats: [{ kind: 'cloister', edges: [] }], n: 4 },
  cloisterRoad: { edges: 'ffrf', feats: [{ kind: 'cloister', edges: [] }, { kind: 'road', edges: [2] }], n: 2 },
  city4: { edges: 'cccc', feats: [{ kind: 'city', edges: [0, 1, 2, 3], shield: true }], n: 1 },
  city3: { edges: 'ccfc', feats: [{ kind: 'city', edges: [0, 1, 3] }], n: 3 },
  city3s: { edges: 'ccfc', feats: [{ kind: 'city', edges: [0, 1, 3], shield: true }], n: 1 },
  city3Road: { edges: 'ccrc', feats: [{ kind: 'city', edges: [0, 1, 3] }, { kind: 'road', edges: [2] }], n: 1 },
  city3Roads: { edges: 'ccrc', feats: [{ kind: 'city', edges: [0, 1, 3], shield: true }, { kind: 'road', edges: [2] }], n: 2 },
  city2: { edges: 'ccff', feats: [{ kind: 'city', edges: [0, 1] }], n: 3 },
  city2s: { edges: 'ccff', feats: [{ kind: 'city', edges: [0, 1], shield: true }], n: 2 },
  city2Road: { edges: 'ccrr', feats: [{ kind: 'city', edges: [0, 1] }, { kind: 'road', edges: [2, 3] }], n: 3 },
  city2Roads: { edges: 'ccrr', feats: [{ kind: 'city', edges: [0, 1], shield: true }, { kind: 'road', edges: [2, 3] }], n: 2 },
  cityBand: { edges: 'fcfc', feats: [{ kind: 'city', edges: [1, 3] }], n: 1 },
  cityBands: { edges: 'fcfc', feats: [{ kind: 'city', edges: [1, 3], shield: true }], n: 2 },
  capsCorner: { edges: 'ccff', feats: [{ kind: 'city', edges: [0] }, { kind: 'city', edges: [1] }], n: 2 },
  capsOpposite: { edges: 'cfcf', feats: [{ kind: 'city', edges: [0] }, { kind: 'city', edges: [2] }], n: 3 },
  cap: { edges: 'cfff', feats: [{ kind: 'city', edges: [0] }], n: 5 },
  capStraight: { edges: 'crfr', feats: [{ kind: 'city', edges: [0] }, { kind: 'road', edges: [1, 3] }], n: 4 },
  capLeft: { edges: 'cfrr', feats: [{ kind: 'city', edges: [0] }, { kind: 'road', edges: [2, 3] }], n: 3 },
  capRight: { edges: 'crrf', feats: [{ kind: 'city', edges: [0] }, { kind: 'road', edges: [1, 2] }], n: 3 },
  capCross: { edges: 'crrr', feats: [{ kind: 'city', edges: [0] }, { kind: 'road', edges: [1] }, { kind: 'road', edges: [2] }, { kind: 'road', edges: [3] }], n: 3 },
  straight: { edges: 'rfrf', feats: [{ kind: 'road', edges: [0, 2] }], n: 8 },
  curve: { edges: 'ffrr', feats: [{ kind: 'road', edges: [2, 3] }], n: 9 },
  tee: { edges: 'frrr', feats: [{ kind: 'road', edges: [1] }, { kind: 'road', edges: [2] }, { kind: 'road', edges: [3] }], n: 4 },
  cross: { edges: 'rrrr', feats: [{ kind: 'road', edges: [0] }, { kind: 'road', edges: [1] }, { kind: 'road', edges: [2] }, { kind: 'road', edges: [3] }], n: 1 },
};
export const START_TILE = 'capStraight';

export const key = (x, y) => x + ',' + y;

/** A tile's edge on side d (0..3) once turned rot quarter-turns clockwise. */
export function edgeOf(type, rot, d) {
  return TILES[type].edges[(d - rot + 4) % 4];
}

/** The sides a feature of a turned tile touches. */
export function featEdges(type, rot, f) {
  return TILES[type].feats[f].edges.map((e) => (e + rot) % 4);
}

/** Every place and turn a tile fits on a board ({ 'x,y': { type, rot } }): [x, y, rot]. */
export function legalOn(board, type) {
  const out = [];
  const spots = new Set();
  for (const k of Object.keys(board)) {
    const [x, y] = k.split(',').map(Number);
    for (const [dx, dy] of DIRS) if (!board[key(x + dx, y + dy)]) spots.add(key(x + dx, y + dy));
  }
  for (const s of spots) {
    const [x, y] = s.split(',').map(Number);
    for (let rot = 0; rot < 4; rot++) {
      let ok = true;
      for (let d = 0; d < 4 && ok; d++) {
        const n = board[key(x + DIRS[d][0], y + DIRS[d][1])];
        if (n && edgeOf(n.type, n.rot, (d + 2) % 4) !== edgeOf(type, rot, d)) ok = false;
      }
      if (ok) out.push([x, y, rot]);
    }
  }
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2]);
}

/**
 * The road or city a feature belongs to, followed across the map: its tiles, the followers on it,
 * its shields, and whether it's finished (no side left open). `parts` are its 'x,y:f' pieces.
 */
export function groupOn(board, followers, x, y, f) {
  const seen = new Set();
  const tiles = new Set();
  let open = 0;
  let shields = 0;
  const stack = [[x, y, f]];
  while (stack.length) {
    const [cx, cy, cf] = stack.pop();
    const id = key(cx, cy) + ':' + cf;
    if (seen.has(id)) continue;
    seen.add(id);
    tiles.add(key(cx, cy));
    const t = board[key(cx, cy)];
    if (TILES[t.type].feats[cf].shield) shields++;
    for (const d of featEdges(t.type, t.rot, cf)) {
      const nx = cx + DIRS[d][0];
      const ny = cy + DIRS[d][1];
      const n = board[key(nx, ny)];
      if (!n) { open++; continue; }
      const back = (d + 2) % 4;
      const nf = TILES[n.type].feats.findIndex((ft, i) => featEdges(n.type, n.rot, i).includes(back));
      if (nf >= 0) stack.push([nx, ny, nf]);
    }
  }
  const kind = TILES[board[key(x, y)].type].feats[f].kind;
  const on = followers.filter((m) => seen.has(key(m.x, m.y) + ':' + m.f));
  return { kind, tiles: tiles.size, shields, open, done: open === 0, on, parts: seen };
}

/** A cloister: how many of the eight squares round it are filled. */
export function aroundOn(board, x, y) {
  let n = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && board[key(x + dx, y + dy)]) n++;
  return n;
}

export class CastlesRoads {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.quick = settingOf(ctx, 'tiles', 'full') === 'quick';
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.firstNext = null;
  }

  start() {
    const bag = [];
    for (const [type, t] of Object.entries(TILES)) for (let i = 0; i < t.n - (type === START_TILE ? 1 : 0); i++) bag.push(type);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    this.bag = this.quick ? bag.slice(0, 40) : bag;
    this.board = { [key(0, 0)]: { type: START_TILE, rot: 0 } };
    this.order = [key(0, 0)]; // the order the tiles went down (the last one is marked on the screens)
    this.followers = []; // { x, y, f, slot }
    this.scores = [0, 0];
    this.log = [];
    this.turn = this.firstNext === null ? (this.rng() < 0.5 ? 0 : 1) : this.firstNext;
    this.firstNext = 1 - this.turn;
    this.winner = null;
    this.placed = null;
    this.drawTile();
  }

  // ---- the map ----

  legal(type) {
    return legalOn(this.board, type);
  }

  group(x, y, f) {
    return groupOn(this.board, this.followers, x, y, f);
  }

  around(x, y) {
    return aroundOn(this.board, x, y);
  }

  /** The features of the tile just laid that a follower can go on (index into the tile's feats). */
  claimable() {
    if (!this.placed || this.phase !== 'claim') return [];
    const { x, y } = this.placed;
    if (this.followers.filter((m) => m.slot === this.turn).length >= FOLLOWERS) return [];
    const t = this.board[key(x, y)];
    return TILES[t.type].feats.map((ft, f) => f).filter((f) => {
      if (TILES[t.type].feats[f].kind === 'cloister') return true;
      return this.group(x, y, f).on.length === 0;
    });
  }

  // ---- turns ----

  drawTile() {
    // Draw until a tile fits (one that fits nowhere goes back in the box).
    while (this.bag.length) {
      const type = this.bag.pop();
      if (this.legal(type).length) {
        this.tile = type;
        this.phase = 'place';
        this.placed = null;
        return this.arm(TIMING.turnMs, 'turnTimeUp');
      }
      this.note({ ev: 'discard', type });
    }
    this.endGame();
  }

  turnTimeUp() {
    if (this.phase === 'place') this.place(this.turn, ...this.legal(this.tile)[0]);
    if (this.phase === 'claim') this.claim(this.turn, -1);
  }

  place(slot, x, y, rot) {
    this.board[key(x, y)] = { type: this.tile, rot };
    this.order.push(key(x, y));
    this.placed = { x, y };
    this.tile = null;
    this.phase = 'claim';
    // No follower to put down, or nowhere to put it: straight on to scoring.
    if (!this.claimable().length) return this.claim(slot, -1);
    this.ctx.update();
  }

  claim(slot, f) {
    const { x, y } = this.placed;
    if (f >= 0) this.followers.push({ x, y, f, slot });
    this.scoreFinished(x, y);
    this.turn = 1 - this.turn;
    this.drawTile();
  }

  /** Score what the tile at x, y has just finished, and send those followers home. */
  scoreFinished(x, y) {
    const t = this.board[key(x, y)];
    const done = new Set();
    TILES[t.type].feats.forEach((ft, f) => {
      if (ft.kind === 'cloister') return;
      const g = this.group(x, y, f);
      const id = [...g.parts].sort()[0];
      if (!g.done || done.has(id)) return;
      done.add(id);
      this.award(g, g.kind === 'city' ? g.tiles * 2 + g.shields * 2 : g.tiles);
    });
    // Cloisters on this tile or round it.
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const k = key(x + dx, y + dy);
        const c = this.board[k];
        if (!c) continue;
        TILES[c.type].feats.forEach((ft, f) => {
          if (ft.kind !== 'cloister' || this.around(x + dx, y + dy) < 8) return;
          const on = this.followers.filter((m) => m.x === x + dx && m.y === y + dy && m.f === f);
          if (on.length) this.award({ kind: 'cloister', on, tiles: 9 }, 9);
        });
      }
    }
  }

  /** Points to whoever has the most followers on it, and the followers come home. */
  award(g, pts) {
    if (!g.on.length) return;
    const count = [0, 1].map((s) => g.on.filter((m) => m.slot === s).length);
    const best = Math.max(...count);
    const who = [0, 1].filter((s) => count[s] === best);
    for (const s of who) this.scores[s] += pts;
    this.note({ ev: 'score', kind: g.kind, who, pts, tiles: g.tiles });
    this.followers = this.followers.filter((m) => !g.on.includes(m));
  }

  endGame() {
    // What's still unfinished scores at the lower rate.
    const scored = new Set();
    for (const m of this.followers.slice()) {
      if (!this.followers.includes(m)) continue;
      const t = this.board[key(m.x, m.y)];
      if (TILES[t.type].feats[m.f].kind === 'cloister') {
        this.award({ kind: 'cloister', on: [m], tiles: 1 }, 1 + this.around(m.x, m.y));
        continue;
      }
      const g = this.group(m.x, m.y, m.f);
      const id = [...g.parts].sort()[0];
      if (scored.has(id)) continue;
      scored.add(id);
      this.award(g, g.tiles + (g.kind === 'city' ? g.shields : 0));
    }
    const [a, b] = this.scores;
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.tile = null;
    this.clearTimer();
    this.after = null;
    this.ctx.update();
  }

  note(line) {
    this.log.push(line);
    if (this.log.length > 5) this.log.shift();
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

  /** After a restart: push the turn's deadline back by the time the hub was down, and arm it again. */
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
    if (slot !== this.turn) return;
    if (input.type === 'place' && this.phase === 'place') {
      const { x, y, rot } = input;
      if (![x, y, rot].every(Number.isInteger)) return;
      if (!this.legal(this.tile).some((l) => l[0] === x && l[1] === y && l[2] === rot)) return;
      return this.place(slot, x, y, rot);
    }
    if (input.type === 'claim' && this.phase === 'claim') {
      const f = input.f;
      if (!Number.isInteger(f) || (f !== -1 && !this.claimable().includes(f))) return;
      return this.claim(slot, f);
    }
  }

  view() {
    return {
      phase: this.phase,
      turn: this.turn,
      tile: this.tile,
      legal: this.phase === 'place' ? this.legal(this.tile) : [],
      placed: this.placed,
      claimable: this.claimable(),
      board: Object.entries(this.board).map(([k, t]) => {
        const [x, y] = k.split(',').map(Number);
        return { x, y, type: t.type, rot: t.rot };
      }),
      last: this.order[this.order.length - 1],
      followers: this.followers.map((m) => ({ ...m })),
      left: [0, 1].map((s) => FOLLOWERS - this.followers.filter((m) => m.slot === s).length),
      bagLeft: this.bag.length,
      scores: this.scores,
      log: this.log,
      types: TILES,
      timed: this.clock,
      timeLeftMs: this.due ? Math.max(0, this.due - this.ctx.now()) : 0,
      winner: this.winner,
    };
  }

  hostView() {
    return { ...this.view(), players: this.ctx.players };
  }

  playerView(slot) {
    return { ...this.view(), you: slot };
  }
}

export default {
  id: 'castles-roads',
  name: 'Castles & Roads',
  tagline: 'Lay the land a tile at a time, and claim its roads, cities and cloisters.',
  category: 'board',
  music: 'casual',
  create: (ctx) => new CastlesRoads(ctx),
};
