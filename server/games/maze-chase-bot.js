/**
 * The computer player for Maze Chase (see `bot` in index.js). It plays by steering (the room shows
 * it the maze a reaction time late), so it first works out where it really is by now, then picks
 * its way at the next turning, and presses it early as a person does.
 *   As the runner it heads for the nearest dots, keeping clear of the ghost: a way is risky if the
 *   ghost can get there about as soon as it can. Scared ghost close by? It goes after it.
 *   As the ghost it takes the shortest way to the runner, and runs off while it's blue.
 *   easy:   only minds a ghost close by, and as the ghost often takes a wrong turn.
 *   normal: keeps a few cells clear and heads for a power pellet when chased; as the ghost it
 *           chases, with a wrong turn now and then.
 *   hard:   also checks the ghost can't get round to the far end of a corridor first, flees towards
 *           open space, and as the ghost heads for where the runner is going, not where it is.
 */
import { W, DIRS, OPPOSITE, openAt, stepFrom, distances } from './maze-chase.js';
import { REACTION } from './bot-human.js';

const LEVELS = {
  easy: { safe: 2, mind: 5, corridor: false, wrong: 0.3, power: false, ahead: 0, space: false },
  normal: { safe: 3, mind: 6, corridor: false, wrong: 0.12, power: true, ahead: 0, space: false },
  hard: { safe: 4, mind: 14, corridor: true, wrong: 0, power: true, ahead: 4, space: true },
};

export function mazeChaseBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const L = LEVELS[level];
  if (!L || !view || !view.maze || (view.phase !== 'play' && view.phase !== 'countdown')) return null;
  const maze = view.maze;
  const runner = view.role === 'runner';
  const me = runner ? view.runner : view.ghost;
  const them = runner ? view.ghost : view.runner;
  if (!runner && (me.state === 'eyes' || me.state === 'home') && view.phase === 'play') return null;
  const can = (x, y, dir) => openAt(maze, x + DIRS[dir][0], y + DIRS[dir][1]);
  const exits = (x, y, from) => Object.keys(DIRS).filter((d) => d !== OPPOSITE[from] && can(x, y, d));

  // Where I am by now: a reaction's worth of cells on along the corridor.
  let lag = view.phase === 'play' && me.moving ? Math.round((REACTION[level].median * (me.speed || 7)) / 1000) : 0;
  let [x, y, dir] = [me.x, me.y, me.dir];
  for (; lag > 0; lag--) {
    if (!can(x, y, dir)) {
      const ways = exits(x, y, dir);
      if (ways.length !== 1) break;
      dir = ways[0];
    }
    [x, y] = stepFrom(x, y, dir);
  }
  // The next turning from there: the corridor's corners turn by themselves.
  let jx = x;
  let jy = y;
  let jdir = dir;
  let steps = 0;
  for (; steps < 40; steps++) {
    const ways = exits(jx, jy, jdir);
    if (ways.length !== 1) break;
    jdir = ways[0];
    [jx, jy] = stepFrom(jx, jy, jdir);
  }

  const theirDist = distances(maze, them.x, them.y);
  // (and the ghost's way round to each cell, not through the runner: where it could cut it off)
  const around = runner ? distances(maze, them.x, them.y, y * W + x) : null;
  const value = runner ? runnerValue(view, L, theirDist, maze, around) : ghostValue(view, L, maze, rng);
  const options = exits(jx, jy, jdir).map((d) => ({ d, n: stepFrom(jx, jy, d), at: steps + 1 }));
  // Turning back takes effect at once, but it sees that a reaction late: so not again for a moment
  // (or it would dither), and the runner only turns back to get away.
  const back = memory.back && memory.back.round === view.round ? memory.back : null;
  const fresh = back && back.at - view.leftMs < 600; // (turned round just now: its view hasn't caught up)
  const settled = view.phase === 'play' && !fresh;
  if (settled && can(x, y, OPPOSITE[dir])) options.push({ d: OPPOSITE[dir], n: stepFrom(x, y, OPPOSITE[dir]), at: 1, back: true });
  if (!options.length) return null;
  // The corridor each way leads down, to the next turning (the ghost may come the other way).
  for (const o of options) {
    o.path = [o.n];
    let [cx, cy] = o.n;
    let cd = o.d;
    for (let i = 0; i < 14; i++) {
      const ways = exits(cx, cy, cd);
      if (ways.length !== 1) break;
      cd = ways[0];
      [cx, cy] = stepFrom(cx, cy, cd);
      o.path.push([cx, cy]);
    }
  }
  for (const o of options) o.v = value(o.n[0], o.n[1], o.at, o.path) + (o.back ? (runner ? -15 : -2) : 0) + rng() * 0.01;
  let best = options.reduce((a, b) => (b.v > a.v ? b : a));
  if (best.back) memory.back = { round: view.round, at: view.leftMs, dir: best.d };
  // (a turn past a corner that's the way back from here would turn it round now: wait for the corner)
  if (!best.back && best.d === OPPOSITE[me.dir]) return null;
  if (fresh && best.d === OPPOSITE[back.dir]) return null;
  if (!runner && L.wrong && rng() < L.wrong) best = options[Math.floor(rng() * options.length)];
  return { type: 'turn', dir: best.d };
}

/** How good a cell `at` steps away is for the runner (higher is better). */
function runnerValue(view, L, ghostDist, maze, around) {
  const ghost = view.ghost;
  const dotDist = spread(maze, view.dots, '.o');
  const powerDist = L.power ? spread(maze, view.dots, 'o') : null;
  const chasing = ghost.state === 'chase' || ghost.state === 'home';
  const speed = view.runner.speed || 7;
  const ratio = speed / (view.ghost.speed || 7.6);
  return (x, y, at, path) => {
    const k = y * W + x;
    const gd = ghostDist[k] < 0 ? 99 : ghostDist[k];
    // A blue ghost near enough to catch while it's still blue: go and eat it.
    if (ghost.state === 'scared' && (gd * 1000) / speed < view.scaredMs - 1000) {
      return 200 - gd * 4;
    }
    let v = -(dotDist[k] < 0 ? 60 : dotDist[k]);
    if (!chasing) return v;
    let margin = gd * ratio - at;
    if (L.corridor) {
      path.forEach(([px, py], i) => {
        const d = around[py * W + px];
        if (d >= 0) margin = Math.min(margin, d * ratio - (at + i));
      });
    }
    const here = ghostDist[view.runner.y * W + view.runner.x];
    if (here > L.mind) return v; // (it isn't watching a ghost that far off)
    // Chased close: a power pellet near, and reachable first, turns the tables.
    if (powerDist && here <= 5 && margin >= 1 && powerDist[k] >= 0 && powerDist[k] < 6) v += 14 - powerDist[k] * 2;
    if (margin < L.safe) {
      v -= 40 * (L.safe - margin) + 20;
      if (L.space) v += room(maze, x, y, ghostDist) * 0.4;
    }
    return v;
  };
}

/** How good a cell is for the ghost: nearer the runner (or where it's heading), or away while blue. */
function ghostValue(view, L, maze) {
  const r = view.runner;
  let tx = r.x;
  let ty = r.y;
  if (L.ahead && r.moving) {
    for (let i = 0; i < L.ahead && openAt(maze, tx + DIRS[r.dir][0], ty + DIRS[r.dir][1]); i++) [tx, ty] = stepFrom(tx, ty, r.dir);
  }
  const target = distances(maze, tx, ty);
  const direct = L.ahead ? distances(maze, r.x, r.y) : target;
  const scared = view.ghost.state === 'scared';
  return (x, y) => {
    const k = y * W + x;
    const d = target[k] < 0 ? 99 : target[k];
    if (scared) return direct[k];
    // Right next to the runner, go for it; further off, cut it off.
    return direct[k] >= 0 && direct[k] <= 3 ? -direct[k] : -d;
  };
}

/** Steps from each cell to the nearest dot (any of `kinds`), or -1. */
function spread(maze, dots, kinds) {
  const dist = new Int16Array(W * maze.length).fill(-1);
  const queue = [];
  dots.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (kinds.includes(row[x])) { dist[y * W + x] = 0; queue.push(y * W + x); }
  });
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q];
    const cx = k % W;
    const cy = (k - cx) / W;
    for (const dir of Object.keys(DIRS)) {
      if (!openAt(maze, cx + DIRS[dir][0], cy + DIRS[dir][1])) continue;
      const [nx, ny] = stepFrom(cx, cy, dir);
      const j = ny * W + nx;
      if (dist[j] !== -1) continue;
      dist[j] = dist[k] + 1;
      queue.push(j);
    }
  }
  return dist;
}

/** Cells nearer this one than the ghost (somewhere to run to). */
function room(maze, x, y, ghostDist) {
  const mine = distances(maze, x, y);
  let n = 0;
  for (let k = 0; k < mine.length; k++) if (mine[k] >= 0 && (ghostDist[k] < 0 || mine[k] + 1 < ghostDist[k])) n++;
  return n;
}
