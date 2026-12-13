/**
 * The computer for Castles & Roads (see `bot` in index.js). For every place the tile fits, and each
 * follower it could put down there, it adds up what it would gain: points it would score now, its
 * own roads and cities grown, the other player's grown or finished for them, cloisters filled in,
 * and what a follower is likely to bring back (worth less as it runs short of them).
 *   easy:   looks at the points on the table now and grabs things, picking loosely;
 *   normal: weighs most of it, with a little slack;
 *   hard:   weighs all of it, keeps followers for the good spots and stays off yours.
 */
import { TILES, key, legalOn, groupOn, aroundOn } from './castles-roads.js';

const SLACK = { easy: 6, normal: 3, hard: 0 };

function boardOf(view) {
  const board = {};
  for (const t of view.board) board[key(t.x, t.y)] = { type: t.type, rot: t.rot };
  return board;
}

/** What a finished (or still open) road or city is worth to whoever holds it. */
function worth(g, level) {
  if (g.kind === 'city') return g.done ? g.tiles * 2 + g.shields * 2 : g.tiles * (level === 'hard' ? 1.4 : 1.2) + g.shields * 1.4 - g.open * 0.3;
  return g.done ? g.tiles : g.tiles * 0.9 - (g.open > 1 ? 0.3 : 0);
}

function holder(g, me) {
  const mine = g.on.filter((m) => m.slot === me).length;
  const theirs = g.on.length - mine;
  return mine > theirs ? 'me' : theirs > mine ? 'them' : mine ? 'both' : 'none';
}

/** The value of laying the tile at x, y, rot and then claiming feature f (-1: none). */
export function score(view, board, x, y, rot, f, level) {
  const me = view.you;
  const b = { ...board, [key(x, y)]: { type: view.tile, rot } };
  const followers = view.followers.slice();
  if (f >= 0) followers.push({ x, y, f, slot: me });
  const feats = TILES[view.tile].feats;
  let v = 0;
  const seen = new Set();
  feats.forEach((ft, i) => {
    if (ft.kind === 'cloister') return;
    const g = groupOn(b, followers, x, y, i);
    const id = [...g.parts].sort()[0];
    if (seen.has(id)) return;
    seen.add(id);
    const h = holder(g, me);
    const w = worth(g, level);
    if (g.done) {
      // Points now, and the followers come home.
      if (h === 'me') v += w + (level === 'easy' ? 0 : 1);
      else if (h === 'them') v -= level === 'easy' ? w * 0.3 : w;
    } else if (h === 'me') {
      v += level === 'easy' ? 0.5 : w * 0.35;
    } else if (h === 'them' && level !== 'easy') {
      // Growing their road or city is a gift (a bigger one for a city).
      v -= w * (level === 'hard' ? 0.4 : 0.3);
    }
  });
  // Cloisters round the spot: each tile laid next to one counts for whoever holds it.
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const t = b[key(x + dx, y + dy)];
      if (!t || (!dx && !dy)) continue;
      TILES[t.type].feats.forEach((ft, i) => {
        if (ft.kind !== 'cloister') return;
        const m = followers.find((o) => o.x === x + dx && o.y === y + dy && o.f === i);
        if (!m) return;
        const full = aroundOn(b, x + dx, y + dy) === 8;
        const gain = full ? 3 : 1;
        v += m.slot === me ? gain : level === 'easy' ? 0 : -gain;
      });
    }
  }
  // What the follower is likely to bring back.
  if (f >= 0) {
    const left = view.left[me] - 1;
    const ft = feats[f];
    let expect;
    if (ft.kind === 'cloister') {
      const n = aroundOn(b, x, y);
      expect = 1 + n + (8 - n) * (view.bagLeft > 20 ? 0.75 : 0.4);
    } else {
      const g = groupOn(b, followers, x, y, f);
      if (g.done) expect = 0; // already counted above
      else expect = worth(g, level) * (g.open <= 1 ? 1.1 : g.open === 2 ? 0.8 : 0.55) + (g.kind === 'city' ? 1.5 : 0.5);
    }
    // A follower tied up on a long job costs the chances it misses; dearer when few are left.
    const cost = level === 'easy' ? 1 : (level === 'hard' ? 1.6 : 2) * (left <= 1 ? 2 : left <= 3 ? 1.4 : 1) * (view.bagLeft < 8 ? 0.3 : 1);
    v += expect - cost;
  }
  return v;
}

export function castlesRoadsBot(view, level, rng = Math.random) {
  if (!view || view.phase === 'over' || view.turn !== view.you || !(level in SLACK)) return null;
  const board = boardOf(view);
  if (view.phase === 'claim') {
    // Its place was chosen with the follower in mind: go with what it planned (or decide afresh).
    const { x, y } = view.placed;
    const t = board[key(x, y)];
    const at = { ...view, tile: t.type };
    delete board[key(x, y)];
    let best = -1;
    let bestV = score(at, board, x, y, t.rot, -1, level);
    for (const f of view.claimable) {
      const v = score(at, board, x, y, t.rot, f, level);
      if (v > bestV) { best = f; bestV = v; }
    }
    return { type: 'claim', f: best };
  }
  if (view.phase !== 'place' || !view.tile) return null;
  const legal = view.legal && view.legal.length ? view.legal : legalOn(board, view.tile);
  const options = [];
  for (const [x, y, rot] of legal) {
    let v = score(view, board, x, y, rot, -1, level);
    // The best follower it could put there (claimable: a cloister, or a road or city nobody holds).
    if (view.left[view.you] > 0) {
      TILES[view.tile].feats.forEach((ft, f) => {
        const b = { ...board, [key(x, y)]: { type: view.tile, rot } };
        if (ft.kind !== 'cloister' && groupOn(b, view.followers, x, y, f).on.length) return;
        v = Math.max(v, score(view, board, x, y, rot, f, level));
      });
    }
    options.push({ x, y, rot, v: v + rng() * SLACK[level] });
  }
  options.sort((a, b) => b.v - a.v);
  const o = options[0];
  return { type: 'place', x: o.x, y: o.y, rot: o.rot };
}

