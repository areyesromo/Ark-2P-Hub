/**
 * The computer partner for Heist (see `bot` in index.js), in either role.
 *
 * As the thief it sees what a thief sees (the plan, the guards and cameras near it, the markers). It
 * takes the shortest way to the loot and then out, waits at a shut door for the hacker, stops on a
 * ✋ marker, heads for a ➜ one, and won't step where a guard it can see would spot it.
 *   easy: sometimes forgets to look before it steps;  normal: looks;  hard: also keeps out of the
 *   cameras it can see and thinks two steps ahead about the guards.
 *
 * As the hacker it sees the whole building. It opens the doors on the thief's way just before the
 * thief gets there, loops the cameras that would see the thief's next steps, and puts down ✋ when a
 * guard is about to spot the thief (and ➜ to the next door or turn).
 *   easy: opens doors only once the thief is waiting at them, loops cameras now and then, and plans
 *   only a few steps ahead;  normal: opens and loops ahead, and plans further;  hard: plans the
 *   thief's whole way against every guard's beat and camera, and marks it.
 */
import { DIRS, COST, SIGHT, CAM_RANGE } from './heist.js';

const LEVELS = {
  easy: { careless: 0.2, cams: false, ahead: 1, loopChance: 0.6, plan: 3, early: false },
  normal: { careless: 0, cams: false, ahead: 1, loopChance: 1, plan: 12, early: true },
  hard: { careless: 0, cams: true, ahead: 2, loopChance: 1, plan: 60, early: true },
};

const key = (p) => p[0] + ',' + p[1];

/** The cell rules, from a view. */
function grid(view) {
  const cell = (x, y) => (x < 0 || y < 0 || x >= view.w || y >= view.h ? '#' : view.rows[y][x]);
  const doorAt = (x, y) => view.doors.findIndex((d) => d.x === x && d.y === y);
  const clear = (x, y) => {
    const c = cell(x, y);
    if (c === '#') return false;
    if (c === 'D' || c === 'V') return view.open[doorAt(x, y)];
    return true;
  };
  return { cell, doorAt, clear };
}

/** The shortest way from a to b, shut doors allowed (the hacker opens them). Cells after a. */
function route(view, a, b) {
  const { cell } = grid(view);
  const prev = new Map([[key(a), null]]);
  const queue = [a];
  while (queue.length) {
    const c = queue.shift();
    if (c[0] === b[0] && c[1] === b[1]) break;
    for (const [dx, dy] of DIRS) {
      const n = [c[0] + dx, c[1] + dy];
      if (cell(...n) === '#' || prev.has(key(n))) continue;
      prev.set(key(n), c);
      queue.push(n);
    }
  }
  if (!prev.has(key(b))) return [];
  const path = [];
  for (let c = b; c && key(c) !== key(a); c = prev.get(key(c))) path.unshift(c);
  return path;
}

function sees(view, clear, g, d, p) {
  if (Math.abs(g[0] - p[0]) + Math.abs(g[1] - p[1]) <= 1) return true;
  if (d < 0) return false;
  const [dx, dy] = DIRS[d];
  for (let k = 1; k <= SIGHT; k++) {
    const x = g[0] + dx * k;
    const y = g[1] + dy * k;
    if (!clear(x, y)) return false;
    if (x === p[0] && y === p[1]) return true;
  }
  return false;
}

function camSees(clear, c, d, p) {
  const [dx, dy] = DIRS[d];
  const fwd = (p[0] - c.x) * dx + (p[1] - c.y) * dy;
  const side = Math.abs((p[0] - c.x) * dy - (p[1] - c.y) * dx);
  if (!(fwd >= 1 && fwd <= CAM_RANGE && side <= fwd)) return false;
  const n = Math.max(Math.abs(p[0] - c.x), Math.abs(p[1] - c.y));
  for (let k = 1; k < n; k++) if (!clear(Math.round(c.x + ((p[0] - c.x) * k) / n), Math.round(c.y + ((p[1] - c.y) * k) / n))) return false;
  return true;
}

const target = (view) => (view.loot ? view.exit : view.lootAt);
const dirTo = (a, b) => DIRS.findIndex(([dx, dy]) => a[0] + dx === b[0] && a[1] + dy === b[1]);

// ---- the thief ----

function thief(view, cfg, rng) {
  const { clear } = grid(view);
  const me = view.pos;
  const wait = { type: 'wait', botDelayMs: 650, botAnticipate: true };
  // A ✋ on (or next to) it: stay put.
  if (view.pings.some((p) => p.kind === 'wait' && Math.abs(p.x - me[0]) + Math.abs(p.y - me[1]) <= 1)) return wait;
  const go = view.pings.find((p) => p.kind === 'go');
  const goal = go ? [go.x, go.y] : target(view);
  const path = route(view, me, goal);
  if (!path.length) return wait;
  const next = path[0];
  if (!clear(...next)) return wait; // a shut door: the hacker's job
  // Where the guards it can see will be: a step on the way they face (or where they are, if blocked).
  const guardSpots = (steps) => view.guards.map((g) => {
    let p = [g.x, g.y];
    for (let k = 0; k < steps; k++) {
      const n = [p[0] + DIRS[g.face][0], p[1] + DIRS[g.face][1]];
      if (g.face >= 0 && clear(...n)) p = n;
    }
    return { p, face: g.face };
  });
  const risky = (cell) => {
    for (let s = 0; s <= cfg.ahead; s++) if (guardSpots(s).some((g) => sees(view, clear, g.p, g.face, cell))) return true;
    if (cfg.cams && view.cameras.some((c) => !c.looped && camSees(clear, c, c.face, cell))) return true;
    return false;
  };
  if (rng() < cfg.careless || !risky(next)) return { type: 'move', dir: dirTo(me, next), botDelayMs: 650, botAnticipate: true };
  if (!risky(me)) return wait;
  // Nowhere safe to stand: any step that is.
  for (let d = 0; d < 4; d++) {
    const n = [me[0] + DIRS[d][0], me[1] + DIRS[d][1]];
    if (clear(...n) && !risky(n)) return { type: 'move', dir: d, botDelayMs: 650 };
  }
  return { type: 'move', dir: dirTo(me, next), botDelayMs: 650 };
}

// ---- the hacker ----

/** Where guard g stands, and faces, t ticks from now (the hacker knows the beats). */
function guardThen(g, t) {
  const n = g.beat.length;
  const a = g.beat[(g.step + t) % n];
  const b = g.beat[(g.step + t + 1) % n];
  return { p: a, face: DIRS.findIndex(([dx, dy]) => dx === Math.sign(b[0] - a[0]) && dy === Math.sign(b[1] - a[1])) };
}

/**
 * The thief's best first step towards the goal, waiting where it must: a search over cells and ticks
 * (up to `horizon` ticks) that never puts the thief where a guard sees it. Gives the next cell, or
 * 'wait', or null when it finds no way.
 */
function planStep(view, clear, horizon) {
  const goal = target(view);
  const { cell } = grid(view);
  // (a camera counts too, unless it's looped for long enough)
  const seen = (c, t) => view.guards.some((g) => {
    const s = guardThen(g, t);
    return sees(view, clear, s.p, s.face, c);
  }) || view.cameras.some((cam) => cam.looped <= t && camSees(clear, cam, cam.dirs[Math.floor((view.tick + t) / 3) % cam.dirs.length], c));
  // Steps to the goal from every cell (the real walking distance, not as the crow flies).
  const far = new Map([[key(goal), 0]]);
  const todo = [goal];
  while (todo.length) {
    const c = todo.shift();
    for (const [dx, dy] of DIRS) {
      const n = [c[0] + dx, c[1] + dy];
      if (cell(...n) === '#' || far.has(key(n))) continue;
      far.set(key(n), far.get(key(c)) + 1);
      todo.push(n);
    }
  }
  const start = view.pos;
  const queue = [[start, 0, null]];
  const visited = new Set([key(start) + '@0']);
  let best = null;
  let bestD = Infinity;
  while (queue.length) {
    const [c, t, first] = queue.shift();
    const d = far.has(key(c)) ? far.get(key(c)) : Infinity;
    if (first && d < bestD) { bestD = d; best = first; }
    if (d === 0) return first;
    if (t >= horizon) continue;
    for (let k = -1; k < 4; k++) {
      const n = k < 0 ? c : [c[0] + DIRS[k][0], c[1] + DIRS[k][1]];
      const ch = cell(...n);
      if (ch === '#') continue;
      // (a shut door is fine to plan through: the hacker will open it)
      if (k >= 0 && seen(n, t)) continue;
      if (seen(n, t + 1)) continue;
      const v = key(n) + '@' + (t + 1);
      if (visited.has(v)) continue;
      visited.add(v);
      queue.push([n, t + 1, first || (k < 0 ? 'wait' : n)]);
    }
  }
  return best;
}

function hacker(view, cfg, rng, memory) {
  const { clear, doorAt } = grid(view);
  const me = view.pos;
  const path = route(view, me, target(view));
  const say = (input) => ({ ...input, botDelayMs: 150 });
  // Doors on the way: open the next one when the thief is close (easy: only once it's waiting there).
  const step = cfg.plan ? planStep(view, clear, cfg.plan) : null;
  const ahead = [...(Array.isArray(step) ? [step] : []), ...path.slice(0, cfg.early ? 4 : 1)];
  const door = ahead.find((c) => !clear(...c) && doorAt(...c) >= 0);
  if (door) {
    const d = view.doors[doorAt(...door)];
    if (view.power >= (d.vault ? COST.vault : COST.door)) return say({ type: 'open', x: door[0], y: door[1] });
    return null; // (saving up for it)
  }
  // Cameras that would see the next few steps.
  const soon = [me, ...path.slice(0, 4)];
  for (const c of view.cameras) {
    if (c.looped || view.power < COST.loop) continue;
    const t = memory.camTry && memory.camTry[c.i] === view.tick;
    if (t) continue;
    const faces = c.dirs || [c.face];
    if (soon.some((p) => faces.some((f) => camSees(clear, c, f, p)))) {
      (memory.camTry = memory.camTry || {})[c.i] = view.tick;
      if (rng() < cfg.loopChance) return say({ type: 'loop', cam: c.i });
    }
  }
  // Guards: plan the thief's next steps against every guard's beat, and say wait or go.
  if (cfg.plan) {
    const waiting = view.pings.find((p) => p.kind === 'wait' && p.x === me[0] && p.y === me[1]);
    if (step === 'wait') return waiting ? null : say({ type: 'ping', x: me[0], y: me[1], kind: 'wait' });
    if (waiting) return say({ type: 'unping' });
    if (step && path[0] && key(step) !== key(path[0]) && !view.pings.some((p) => p.kind === 'go' && p.x === step[0] && p.y === step[1])) {
      return say({ type: 'ping', x: step[0], y: step[1], kind: 'go' });
    }
  }
  return null;
}

export function heistBot(view, level, rng, retries, memory = {}) {
  const cfg = LEVELS[level];
  if (!cfg || view.phase !== 'play') return null;
  if (view.you === view.thief) return thief(view, cfg, rng);
  return hacker(view, cfg, rng, memory);
}
