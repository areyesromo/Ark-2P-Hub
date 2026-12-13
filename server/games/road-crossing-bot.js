/**
 * The computer player for Road Crossing Race (see `bot` in index.js). It watches the lanes and
 * hops when the next row will be safe as it lands, and safe for a moment after (a car can't be
 * about to arrive, a log has to stay under it). If going on isn't safe it waits, and if where it
 * sits is about to go wrong (a car coming, a log about to carry it off the side) it steps aside.
 *   easy:   slow to hop, only checks the moment it lands, and now and then hops anyway.
 *   normal: quicker, and checks a little while ahead.
 *   hard:   quick, checks further ahead, and keeps off the ends of logs near the edge.
 */
import { RoadCrossing } from './road-crossing.js';

const LEVELS = {
  easy: { think: [420, 720], hold: 0.12, rash: 0.12, edge: 0 },
  normal: { think: [340, 560], hold: 0.3, rash: 0.04, edge: 1 },
  hard: { think: [140, 210], hold: 0.35, rash: 0, edge: 2 },
};
const MOVES = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export function roadCrossingBot(view, level, rng = Math.random) {
  const L = LEVELS[level];
  if (!L || !view || view.phase !== 'play' || !view.frogs) return null;
  const f = view.frogs[view.you];
  if (!f || f.state !== 'ok') return null;
  const delay = L.think[0] + rng() * (L.think[1] - L.think[0]);
  const sec = delay / 1000;
  const pace = view.pace || 1;
  // Where it'll be when the hop happens (a log carries it on meanwhile).
  const here = view.lanes.find((l) => l.row === f.row);
  const drift = here && here.kind === 'river' ? here.dir * here.speed * pace * sec : 0;
  const fx = f.x + drift;
  const land = view.t + pace * sec; // the lanes' clock as it lands
  const window = pace * (L.hold + 0.1);

  const options = [];
  for (const [dir, [dx, dy]] of Object.entries(MOVES)) {
    const row = f.row + dy;
    if (row < 0 || row > view.h - 1) continue;
    const x = dy ? Math.round(fx) : Math.round(fx) + dx;
    if (x < 0 || x > view.w - 1) continue;
    const safe = safeFor(view, x, row, land, window, L.edge);
    const v = (dy < 0 ? 10 : dy > 0 ? -6 : 0) + (safe ? 100 : 0) - Math.abs(x - (view.w - 1) / 2) * 0.05;
    options.push({ dir, v, safe });
  }
  // Staying put is a choice too: fine unless this spot goes bad before it could move again.
  const stay = safeFor(view, fx, f.row, land, window, L.edge);
  const best = options.reduce((a, b) => (b.v > a.v ? b : a), { v: -Infinity });
  let move = null;
  if (best.safe && best.dir === 'up') move = 'up';
  else if (!stay && best.safe) move = best.dir;
  else if (!stay && options.length) move = options.reduce((a, b) => (b.v > a.v ? b : a)).dir; // nothing safe: hope
  else if (stay) {
    // Waiting: edge along towards the middle (more room, and a fresh gap to aim for).
    const side = fx < view.w / 2 - 1.5 ? 'right' : fx > view.w / 2 + 0.5 ? 'left' : null;
    const o = side && options.find((p) => p.dir === side);
    if (o && o.safe) move = side;
  }
  // (Easy sometimes just goes: now and then by the lanes' clock, so it sticks to it while it waits to hop)
  if (!move && L.rash && ((Math.floor(view.t * 2) * 7919 + f.row * 31) % 100) / 100 < L.rash) move = 'up';
  if (!move) return null;
  return { type: 'hop', dir: move, botDelayMs: delay, botFor: f.row + ':' + f.state + ':' + (view.frogs[view.you].death ? view.frogs[view.you].death.n : 0) };
}

/** Is cell (x, row) safe from lane-clock `t` for `span` more (a road with no car, a river with a log)? */
function safeFor(view, x, row, t, span, edge) {
  const lane = view.lanes.find((l) => l.row === row);
  if (!lane) return true; // banks, verge and start
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const tt = t + (span * i) / steps;
    // On a log it rides along with it.
    const fx = lane.kind === 'river' ? x + (lane.dir * lane.speed * (tt - t)) : x;
    const margin = lane.kind === 'river' ? edge * 0.5 : 0; // (Hard keeps off a log's last stretch before the side)
    if (fx < -0.3 + margin || fx > view.w - 0.7 - margin) return false;
    const over = RoadCrossing.positions(lane, tt).some((p) => fx + 0.85 > p && fx + 0.15 < p + lane.len);
    if (lane.kind === 'road' ? over : !over) return false;
  }
  return true;
}
