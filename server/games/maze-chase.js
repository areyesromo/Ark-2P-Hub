// Maze Chase: one of you runs the maze eating dots, the other is the ghost, and you swap each
// round. The runner scores 10 a dot and 50 a power pellet (the ghost turns blue and slow for a
// while, and eating it is worth 200); clearing every dot is a 500 bonus and ends the round. The
// ghost starts a touch slower than the runner and gets quicker as the round goes on; catching the
// runner ends the round and scores it 300. Each round has a time limit. Both play the same maze as runner (a new one for every pair of rounds); the
// higher total after everyone's runs wins.
//
// Everyone moves one cell at a time on a ticking clock. A turn you press waits for the next
// opening that way (so you can press it early), and a lone corner turns by itself.

import { settingOf } from './options.js';

export const W = 27;
export const H = 15;
export const TIMING = { countdownMs: 3000, roundMs: 50000, resultMs: 3500, tickMs: 50, ghostWaitMs: 3000, scaredMs: 6000, homeMs: 2500 };
export const SPEED = { runner: 7.5, ghost: 7.2, ghostTop: 8.2, scared: 4.5, eyes: 14 }; // cells a second (the ghost speeds up as the round goes on)
export const POINTS = { dot: 10, power: 50, ghost: 200, clear: 500, catch: 300 };
export const RUNS = [2, 1, 3]; // runs each

export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
export const TUNNEL_Y = 7;
export const RUNNER_START = [13, 13];
export const GHOST_HOME = [13, 7];
export const POWERS = [[1, 1], [W - 2, 1], [1, H - 2], [W - 2, H - 2]];

/**
 * A maze mirrored left to right: corridors on the odd cells, a random spanning maze on the left
 * half, then dead ends opened and a few more walls knocked through so there are loops to run
 * round. The middle row runs off both sides (a tunnel). Rows of '#' (wall) and ' ' (open).
 */
export function makeMaze(rng = Math.random) {
  const g = Array.from({ length: H }, () => Array(W).fill('#'));
  const half = (W + 1) / 4; // coarse columns up to the middle one (x = 1, 3, ... 13)
  const rows = (H - 1) / 2;
  const seen = new Set();
  const stack = [[0, 0]];
  seen.add('0,0');
  g[1][1] = ' ';
  while (stack.length) {
    const [c, r] = stack[stack.length - 1];
    const next = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dc, dr]) => [c + dc, r + dr])
      .filter(([nc, nr]) => nc >= 0 && nr >= 0 && nc < half && nr < rows && !seen.has(nc + ',' + nr));
    if (!next.length) { stack.pop(); continue; }
    const [nc, nr] = next[Math.floor(rng() * next.length)];
    seen.add(nc + ',' + nr);
    g[nr * 2 + 1][nc * 2 + 1] = ' ';
    g[r + nr + 1][c + nc + 1] = ' '; // (the wall between: the midpoint of the two cells)
    stack.push([nc, nr]);
  }
  const mid = (W - 1) / 2;
  const mirror = () => { for (let y = 0; y < H; y++) for (let x = mid + 1; x < W; x++) g[y][x] = g[y][W - 1 - x]; };
  // A few extra openings for loops (walls between two corridor cells only, inside the border).
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x <= mid; x++) {
      if ((x + y) % 2 === 1 && g[y][x] === '#' && rng() < 0.18) g[y][x] = ' ';
    }
  }
  mirror();
  // No dead ends: each one gets another way out.
  for (let y = 1; y < H - 1; y += 2) {
    for (let x = 1; x <= mid; x += 2) {
      const walls = Object.values(DIRS).filter(([dx, dy]) => !(x === mid && dx === 1) && g[y + dy][x + dx] === '#' && x + dx * 2 > 0 && x + dx * 2 < W - 1 && y + dy * 2 > 0 && y + dy * 2 < H - 1);
      const shut = walls.length + borderWalls(x, y) + (x === mid && g[y][x + 1] === '#'); // (the middle's east wall mirrors its west one)
      if (4 - shut <= 1 && walls.length) {
        const [dx, dy] = walls[Math.floor(rng() * walls.length)];
        g[y + dy][x + dx] = ' ';
      }
    }
  }
  mirror();
  // The middle stays open round the ghost's home, and the tunnel runs off both sides.
  g[GHOST_HOME[1]][GHOST_HOME[0] - 1] = g[GHOST_HOME[1]][GHOST_HOME[0] + 1] = ' ';
  g[TUNNEL_Y][0] = g[TUNNEL_Y][W - 1] = ' ';
  return g.map((row) => row.join(''));
}

/** How many of a cell's four sides are the outer wall. */
function borderWalls(x, y) {
  return (x === 1) + (x === W - 2) + (y === 1) + (y === H - 2);
}

/** Is (x, y) open? Off the sides counts only on the tunnel row (it wraps). */
export function openAt(maze, x, y) {
  if (y < 0 || y >= H) return false;
  if (x < 0 || x >= W) return y === TUNNEL_Y;
  return maze[y][x] !== '#';
}

/** One step from (x, y) going `dir`, wrapping through the tunnel. */
export function stepFrom(x, y, dir) {
  const [dx, dy] = DIRS[dir];
  return [(x + dx + W) % W, y + dy];
}

/** Steps from (x, y) to every open cell (-1: can't get there), through the tunnel too, and not through cell `block`. */
export function distances(maze, x, y, block = -1) {
  const dist = new Int16Array(W * H).fill(-1);
  dist[y * W + x] = 0;
  const queue = [y * W + x];
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q];
    const cx = k % W;
    const cy = (k - cx) / W;
    for (const dir of Object.keys(DIRS)) {
      const [dx, dy] = DIRS[dir];
      if (!openAt(maze, cx + dx, cy + dy)) continue;
      const [nx, ny] = stepFrom(cx, cy, dir);
      const j = ny * W + nx;
      if (dist[j] !== -1 || j === block) continue;
      dist[j] = dist[k] + 1;
      queue.push(j);
    }
  }
  return dist;
}

export class MazeChase {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.runs = settingOf(ctx, 'runs', RUNS[0]);
    this.timer = null;
  }

  start() {
    this.scores = [0, 0];
    this.round = 0;
    this.rounds = this.runs * 2;
    this.winner = null;
    this.nextRound();
  }

  nextRound() {
    this.round++;
    // Player 1 runs first; the pair of rounds after that share one maze.
    if (this.round % 2 === 1) this.maze = makeMaze(this.rng);
    this.runnerSlot = (this.round - 1) % 2;
    this.dots = this.maze.map((row, y) => row.split('').map((ch, x) => {
      if (ch === '#' || x === 0 || x === W - 1) return ' ';
      if (POWERS.some(([px, py]) => px === x && py === y)) return 'o';
      if ((x === RUNNER_START[0] && y === RUNNER_START[1]) || (x === GHOST_HOME[0] && y === GHOST_HOME[1])) return ' ';
      return '.';
    }).join(''));
    this.dotsLeft = this.dots.join('').replace(/ /g, '').length;
    this.runner = { x: RUNNER_START[0], y: RUNNER_START[1], dir: 'left', want: null, moving: false, acc: 0 };
    this.ghost = { x: GHOST_HOME[0], y: GHOST_HOME[1], dir: 'up', want: null, moving: false, acc: 0, state: 'home', until: TIMING.ghostWaitMs };
    this.roundPts = 0;
    this.ghostPts = 0;
    this.eaten = 0;
    this.scaredMs = 0;
    this.result = null;
    this.runPhase('countdown', TIMING.countdownMs, 'countStep', 1000);
  }

  /** Enter a phase that ends at `ms` from now, checking in on `method` every `every` ms. */
  runPhase(phase, ms, method, every = ms) {
    this.phase = phase;
    this.phaseEnds = this.ctx.now() + ms;
    this.arm(method, Math.min(every, ms));
    this.ctx.update();
  }

  arm(method, ms) {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = this.ctx.setTimeout(() => {
      this.timer = null;
      this[method]();
    }, ms);
  }

  countStep() {
    const left = this.phaseEnds - this.ctx.now();
    if (left > 0) {
      this.ctx.update();
      return this.arm('countStep', Math.min(1000, left));
    }
    this.phase = 'play';
    this.playMs = 0;
    this.phaseEnds = this.ctx.now() + TIMING.roundMs;
    this.ctx.update();
    this.arm('tick', TIMING.tickMs);
  }

  tick() {
    const dt = TIMING.tickMs;
    this.playMs += dt;
    let changed = false;
    const g = this.ghost;
    if (this.scaredMs > 0) {
      this.scaredMs = Math.max(0, this.scaredMs - dt);
      if (!this.scaredMs && g.state === 'scared') g.state = 'chase';
      changed = true;
    }
    if (g.state === 'home') {
      g.until -= dt;
      if (g.until <= 0) {
        g.state = 'chase';
        changed = true;
      }
    }
    // Each moves as many cells as its speed has built up (at most one a tick).
    this.runner.from = this.ghost.from = null;
    for (const who of ['runner', 'ghost']) {
      const m = this[who];
      if (who === 'ghost' && g.state === 'home') continue;
      const speed = who === 'runner' ? SPEED.runner : this.ghostSpeed();
      m.acc += (speed * dt) / 1000;
      if (m.acc < 1) continue;
      m.acc -= 1;
      m.from = [m.x, m.y];
      if (who === 'ghost' && g.state === 'eyes') this.eyesStep();
      else this.step(m);
      changed = true;
      if (this.contact()) return;
    }
    if (this.eat()) return;
    if (this.ctx.now() >= this.phaseEnds) return this.endRound('time');
    if (changed) this.ctx.update();
    this.arm('tick', dt);
  }

  /** The ghost's speed now: quicker as the round goes on, slow while blue, quick as eyes. */
  ghostSpeed() {
    const g = this.ghost;
    if (g.state === 'scared' || g.state === 'eyes') return SPEED[g.state];
    if (g.state === 'home') return 0;
    return SPEED.ghost + (SPEED.ghostTop - SPEED.ghost) * Math.min(1, (this.playMs || 0) / TIMING.roundMs);
  }

  /** One cell on: the turn asked for if that way's open, else straight on, else a lone corner. */
  step(m) {
    const can = (dir) => openAt(this.maze, m.x + DIRS[dir][0], m.y + DIRS[dir][1]);
    if (m.want && can(m.want)) {
      m.dir = m.want;
      m.want = null;
    } else if (!can(m.dir)) {
      const ways = Object.keys(DIRS).filter((d) => d !== OPPOSITE[m.dir] && can(d));
      if (ways.length !== 1) {
        m.moving = false;
        m.acc = 0;
        return;
      }
      m.dir = ways[0];
      if (m.want === m.dir) m.want = null; // (a turn back still counts: round the corner and straight back)
    }
    [m.x, m.y] = stepFrom(m.x, m.y, m.dir);
    m.moving = true;
  }

  /** Eaten: the eyes find their own way home, then the ghost waits a moment and chases again. */
  eyesStep() {
    const g = this.ghost;
    const home = distances(this.maze, GHOST_HOME[0], GHOST_HOME[1]);
    let best = null;
    for (const dir of Object.keys(DIRS)) {
      if (!openAt(this.maze, g.x + DIRS[dir][0], g.y + DIRS[dir][1])) continue;
      const [nx, ny] = stepFrom(g.x, g.y, dir);
      const d = home[ny * W + nx];
      if (d >= 0 && (!best || d < best.d)) best = { dir, d, nx, ny };
    }
    if (best) {
      g.dir = best.dir;
      g.x = best.nx;
      g.y = best.ny;
    }
    if (g.x === GHOST_HOME[0] && g.y === GHOST_HOME[1]) {
      g.state = 'home';
      g.until = TIMING.homeMs;
      g.want = null;
      g.acc = 0;
    }
  }

  /** Runner and ghost on one cell, or passing through each other. True if the round ended. */
  contact() {
    const r = this.runner;
    const g = this.ghost;
    if (g.state === 'home' || g.state === 'eyes') return false;
    const same = r.x === g.x && r.y === g.y;
    const crossed = r.from && g.from && r.from[0] === g.x && r.from[1] === g.y && g.from[0] === r.x && g.from[1] === r.y;
    if (!same && !crossed) return false;
    if (g.state === 'scared') {
      this.roundPts += POINTS.ghost;
      this.eaten++;
      g.state = 'eyes';
      g.acc = 0;
      return false;
    }
    this.ghostPts += POINTS.catch;
    this.endRound('caught');
    return true;
  }

  /** The runner eats what's on its cell. True if that was the last dot (the round ends). */
  eat() {
    const r = this.runner;
    const ch = this.dots[r.y][r.x];
    if (ch === ' ') return false;
    this.dots[r.y] = this.dots[r.y].slice(0, r.x) + ' ' + this.dots[r.y].slice(r.x + 1);
    this.dotsLeft--;
    if (ch === 'o') {
      this.roundPts += POINTS.power;
      this.scaredMs = TIMING.scaredMs;
      const g = this.ghost;
      if (g.state === 'chase') {
        g.state = 'scared';
        g.want = null;
        g.acc = 0;
      }
    } else this.roundPts += POINTS.dot;
    if (this.dotsLeft > 0) return false;
    this.roundPts += POINTS.clear;
    this.endRound('clear');
    return true;
  }

  endRound(how) {
    const runner = this.runnerSlot;
    this.scores[runner] += this.roundPts;
    this.scores[1 - runner] += this.ghostPts;
    this.result = { how, runner, pts: this.roundPts, ghostPts: this.ghostPts, eaten: this.eaten };
    this.runner.moving = this.ghost.moving = false;
    if (this.round >= this.rounds) {
      if (this.timer) this.ctx.clearTimeout(this.timer);
      this.timer = null;
      this.winner = this.scores[0] === this.scores[1] ? null : this.scores[0] > this.scores[1] ? 0 : 1;
      this.phase = 'over';
      this.phaseEnds = null;
      this.ctx.update();
      return;
    }
    this.runPhase('result', TIMING.resultMs, 'nextRound');
  }

  onInput(slot, input) {
    if (!input || typeof input !== 'object') return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'turn' || !Object.hasOwn(DIRS, input.dir)) return;
    if (this.phase !== 'play' && this.phase !== 'countdown') return;
    if (slot !== 0 && slot !== 1) return;
    const m = slot === this.runnerSlot ? this.runner : this.ghost;
    if (m === this.ghost && this.ghost.state === 'eyes') return;
    const before = m.dir + m.want;
    const open = openAt(this.maze, m.x + DIRS[input.dir][0], m.y + DIRS[input.dir][1]);
    if (input.dir === m.dir) m.want = null; // (straight on: forget an earlier turn)
    else if (input.dir === OPPOSITE[m.dir] || (!m.moving && open)) {
      // Turning back, or setting off from a standstill: straight away.
      m.dir = input.dir;
      m.want = null;
    } else m.want = input.dir; // otherwise at the next opening that way
    if (this.phase === 'countdown' && m.dir + m.want !== before) this.ctx.update();
  }

  countdown() {
    return this.phase === 'countdown' ? Math.max(0, Math.ceil((this.phaseEnds - this.ctx.now()) / 1000)) : 0;
  }

  view() {
    const mover = (m) => ({ x: m.x, y: m.y, dir: m.dir, moving: m.moving });
    return {
      phase: this.phase,
      round: this.round,
      rounds: this.rounds,
      scores: this.scores,
      runnerSlot: this.runnerSlot,
      maze: this.maze,
      dots: this.dots,
      dotsLeft: this.dotsLeft,
      runner: { ...mover(this.runner), speed: SPEED.runner },
      ghost: { ...mover(this.ghost), state: this.ghost.state, speed: this.ghostSpeed() },
      scaredMs: this.scaredMs,
      roundPts: this.roundPts,
      ghostPts: this.ghostPts,
      leftMs: this.phase === 'play' ? Math.max(0, this.phaseEnds - this.ctx.now()) : this.phase === 'countdown' ? TIMING.roundMs : 0,
      countdown: this.countdown(),
      result: this.result,
      winner: this.winner,
    };
  }

  hostView() {
    return { ...this.view(), players: this.ctx.players };
  }

  // Nothing is hidden: the phone shows the whole maze too.
  playerView(slot) {
    return { ...this.view(), you: slot, role: slot === this.runnerSlot ? 'runner' : 'ghost' };
  }
}

export default {
  id: 'maze-chase',
  handheld: true, // the phone shows the whole maze too
  music: 'action',
  name: 'Maze Chase',
  tagline: 'One eats the dots, the other is the ghost, then swap. Power pellets turn the tables.',
  create: (ctx) => new MazeChase(ctx),
};
