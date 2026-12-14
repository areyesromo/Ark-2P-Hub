/**
 * The computer crewmate for Starship Crew (see `bot` in index.js), in either seat. It sees the
 * field the TV shows, a reaction time late (the room steers it: `steers` in index.js).
 *
 * As the pilot it keeps away from what's coming: every foe, rock and shot pushes it off, harder the
 * closer and the sooner it would hit, and the middle of the field pulls it back. It Dashes out of
 * the way of something about to hit.
 *   easy: only minds what's close and never Dashes;  normal: looks further, Dashes;  hard: also
 *   judges where things are heading, and Dashes earlier.
 *
 * As the gunner it aims at the nearest danger (a drone closing in first), leading its shots on
 * Normal and Hard, and fires once lined up. It fixes what's broken when nothing is close.
 *   easy: aims loosely, fixes whatever it notices first;  normal: leads its shots, fixes the gun
 *   and shield first;  hard: aims tight, and fixes only in a lull (the gun straight away).
 */
import { FIELD, GUN, FOES, SYSTEMS } from './starship-crew.js';

const LEVELS = {
  easy: { look: 1.5, ahead: 0, dash: 0, aim: 0.3, lead: false, calm: 2.5 },
  normal: { look: 3.2, ahead: 0.5, dash: 0.3, aim: 0.1, lead: true, calm: 3 },
  hard: { look: 4, ahead: 0.8, dash: 0.45, aim: 0.05, lead: true, calm: 3.6 },
};

const r2 = (n) => Math.round(n * 100) / 100;

export function starshipCrewBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const L = LEVELS[level];
  if (!view || !L || !view.ship || view.phase === 'over') return null;
  return view.role === 'pilot' ? pilot(view, L) : gunner(view, L, rng, memory);
}

/** Everything that can hurt the ship: foes and their shots. */
function threats(view) {
  return [
    ...view.foes.map((f) => ({ x: f.x, y: f.y, vx: f.vx, vy: f.vy, r: f.r, kind: f.kind })),
    ...view.foeShots.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, r: b.r, kind: 'shot' })),
  ];
}

function pilot(view, L) {
  const s = view.ship;
  let px = 0;
  let py = 0;
  let soonest = Infinity;
  let away = null;
  for (const t of threats(view)) {
    // Where it will be a moment from now (Hard looks further ahead).
    const ex = t.x + t.vx * L.ahead;
    const ey = t.y + t.vy * L.ahead;
    for (const [x, y] of L.ahead ? [[t.x, t.y], [ex, ey]] : [[t.x, t.y]]) {
      const dx = s.x - x;
      const dy = s.y - y;
      const d = Math.hypot(dx, dy) || 0.01;
      if (d > L.look + t.r) continue;
      const push = (L.look + t.r - d) / L.look;
      px += (dx / d) * push * push * 3;
      py += (dy / d) * push * push * 3;
    }
    // When would it hit (on its course, against the ship standing still)?
    const rx = s.x - t.x;
    const ry = s.y - t.y;
    const vx = t.vx - s.vx;
    const vy = t.vy - s.vy;
    const v2 = vx * vx + vy * vy || 1e-9;
    const when = (rx * vx + ry * vy) / v2;
    if (when > 0 && Math.hypot(rx - vx * when, ry - vy * when) < t.r + s.r + 0.1 && when < soonest) {
      soonest = when;
      // Out of its path: sideways to its course, the way that's already further.
      const side = rx * vy - ry * vx >= 0 ? 1 : -1;
      const n = Math.hypot(vx, vy) || 1;
      away = [(-vy / n) * side, (vx / n) * side];
    }
  }
  if (L.dash && view.dash && soonest < L.dash && away) {
    return { type: 'dash', botDelayMs: 0, botFor: 'dash' };
  }
  if (away && soonest < 1) {
    px += away[0] * 1.5;
    py += away[1] * 1.5;
  }
  // The middle pulls (corners are traps), and the walls push.
  px += ((FIELD.w / 2 - s.x) / FIELD.w) * 1.2;
  py += ((FIELD.h / 2 - s.y) / FIELD.h) * 1.2;
  if (s.x < 1.2) px += 1.2 - s.x;
  if (s.x > FIELD.w - 1.2) px -= s.x - (FIELD.w - 1.2);
  if (s.y < 1.2) py += 1.2 - s.y;
  if (s.y > FIELD.h - 1.2) py -= s.y - (FIELD.h - 1.2);
  const d = Math.hypot(px, py);
  const k = d < 0.15 ? 0 : d > 1 ? 1 / d : 1;
  return { type: 'move', x: r2(px * k), y: r2(py * k), botDelayMs: 0 };
}

function gunner(view, L, rng, memory) {
  const s = view.ship;
  const foes = view.foes.filter((f) => f.hp > 0 && f.x > -0.5 && f.y > -0.5 && f.x < FIELD.w + 0.5 && f.y < FIELD.h + 0.5);
  const near = foes.length ? Math.min(...foes.map((f) => Math.hypot(f.x - s.x, f.y - s.y))) : Infinity;
  // Fixing: the gun at once (on Normal and Hard), the rest in a lull.
  const broken = SYSTEMS.filter((k) => view.broken[k]);
  if (broken.length && !view.fixing) {
    const order = L.lead ? ['gun', 'shield', 'engine'].filter((k) => view.broken[k]) : broken;
    const sys = order[0];
    if ((sys === 'gun' && L.lead) || near > L.calm || view.phase !== 'play') return { type: 'fix', sys, botDelayMs: 0, botFor: 'fix' };
  }
  if (view.fixing) {
    // Hard drops a fix when something closes in fast (it can't shoot meanwhile).
    if (L.calm > 3.5 && near < 1.6 && view.fixing.left > 600 && view.fixing.sys !== 'gun') return { type: 'unfix', botDelayMs: 0, botFor: 'fix' };
    return null;
  }
  if (!foes.length) return { type: 'move', x: r2(Math.cos(s.turret)), y: r2(Math.sin(s.turret)), fire: false, botDelayMs: 0 };
  // The target: whatever gets to us soonest (a drone heading in counts as closer).
  let best = null;
  let bestScore = Infinity;
  for (const f of foes) {
    const d = Math.hypot(f.x - s.x, f.y - s.y);
    const score = d - (f.kind === 'drone' ? 1.2 : 0) - (f.kind === 'gunship' ? 0.4 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = f;
    }
  }
  let tx = best.x - s.x;
  let ty = best.y - s.y;
  if (L.lead) {
    const t = Math.hypot(tx, ty) / GUN.speed;
    tx += (best.vx - s.vx) * t;
    ty += (best.vy - s.vy) * t;
  }
  if (memory.ssTarget !== best.id) {
    memory.ssTarget = best.id;
    memory.ssWobble = (rng() * 2 - 1) * L.aim;
  }
  const want = Math.atan2(ty, tx) + memory.ssWobble;
  const off = Math.abs(Math.atan2(Math.sin(want - s.turret), Math.cos(want - s.turret)));
  const d = Math.hypot(tx, ty);
  const width = Math.atan2(FOES[best.kind].r, d);
  const fire = off < Math.max(0.08, width) && d < GUN.speed * GUN.lifeMs / 1000;
  return { type: 'move', x: r2(Math.cos(want)), y: r2(Math.sin(want)), fire, botDelayMs: 0 };
}
