/**
 * The computer player for Pool (see `bot` in index.js). For each ball it may hit and each pocket
 * it works out the cut (where the cue ball must strike it to send it at the pocket) and keeps the
 * shots with a clear path and a cut that isn't too thin, the easiest first. It shows its aim, then
 * shoots, a little off by its level.
 *   Ball in hand: it puts the cue ball behind its easiest shot, dead straight.
 *   No pot on: it plays the legal ball straight on, so at least it's no foul.
 *   easy:   takes the shot that looks easiest; a shaky aim (misses most long or thin ones).
 *   normal: tries its few best shots out first and plays one that pots; a steadier aim.
 *   hard:   tries many out, wants the cue ball safe and a good leave; a sure aim.
 * Its plan for a shot is made once (kept in memory), so it doesn't change its mind while it waits.
 */
import { TABLE, POCKETS, HEAD_X, simulate, canPlace, legalTargets, groupOf } from './pool.js';

const LEVEL = {
  easy: { aim: 0.03, power: 0.14, tries: 0, place: false },
  normal: { aim: 0.011, power: 0.08, tries: 4, place: true },
  hard: { aim: 0.0035, power: 0.04, tries: 12, place: true },
};

const R = TABLE.r;

/** Distance from point p to the segment a-b. */
function segDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

const clearPath = (balls, a, b, skip) => balls.every((o) => o.down || skip.includes(o.n) || segDist(o, a, b) >= 2 * R + 0.002);

/** Every pot on from the cue ball at `cue`: [{ angle, power, ease, target, pocket }], easiest first. */
export function shotsFrom(balls, cue, targets) {
  const out = [];
  for (const t of balls) {
    if (t.down || !targets.includes(t.n)) continue;
    for (const p of POCKETS) {
      // Aim a little inside the pocket's mouth.
      const px = p.x + (p.x === 0 ? 0.02 : p.x === TABLE.w ? -0.02 : 0);
      const py = p.y + (p.y <= 0 ? 0.02 : -0.02);
      const ux = px - t.x;
      const uy = py - t.y;
      const ul = Math.hypot(ux, uy);
      const nx = ux / ul;
      const ny = uy / ul;
      if (p.x === TABLE.w / 2 && Math.abs(ny) < 0.45) continue; // (too shallow for a side pocket)
      const ghost = { x: t.x - nx * 2 * R, y: t.y - ny * 2 * R };
      const vx = ghost.x - cue.x;
      const vy = ghost.y - cue.y;
      const vl = Math.hypot(vx, vy);
      if (vl < 1e-6) continue;
      const cos = (vx * nx + vy * ny) / vl;
      if (cos < 0.3) continue;
      if (!clearPath(balls, cue, ghost, [0, t.n]) || !clearPath(balls, t, { x: px, y: py }, [0, t.n])) continue;
      const travel = vl + ul / (cos * cos);
      const ease = cos * cos / (0.4 + vl + 1.6 * ul);
      out.push({ angle: Math.atan2(vy, vx), power: Math.max(0.22, Math.min(0.85, 0.18 + travel * 0.28)), ease, target: t.n, pocket: POCKETS.indexOf(p) });
    }
  }
  return out.sort((a, b) => b.ease - a.ease);
}

/** Where to put the cue ball in hand: straight behind the easiest pot (or the head spot). */
function placement(view, targets, rng) {
  const balls = view.balls;
  if (view.kitchen) {
    const y = TABLE.h / 2 + (rng() - 0.5) * 0.2;
    return { x: HEAD_X * 0.6, y };
  }
  let best = null;
  for (const t of balls) {
    if (t.down || !targets.includes(t.n)) continue;
    for (const p of POCKETS) {
      const ux = p.x - t.x;
      const uy = p.y - t.y;
      const ul = Math.hypot(ux, uy);
      for (const back of [0.2, 0.35, 0.12]) {
        const x = t.x - (ux / ul) * (2 * R + back);
        const y = t.y - (uy / ul) * (2 * R + back);
        if (!canPlace(balls, x, y, false)) continue;
        const shots = shotsFrom(balls.map((b) => (b.n === 0 ? { ...b, x, y } : b)), { x, y }, targets);
        const s = shots.find((q) => q.target === t.n);
        if (s && (!best || s.ease > best.ease)) best = { x, y, ease: s.ease };
        if (s) break;
      }
    }
  }
  return best || null;
}

/** How a tried-out shot came out for `me`: higher is better (fouls and losing the rack are worst). */
function judge(view, me, sim, targets) {
  if (sim.potted.includes(0)) return -10;
  if (sim.first === null || (!view.isBreak && !targets.includes(sim.first))) return -8;
  const objects = sim.potted.filter((n) => n !== 0);
  if (view.rules === '8' && objects.includes(8)) return targets.includes(8) ? 100 : -100;
  if (view.rules === '9' && objects.includes(9)) return 100;
  let g = view.groups[me];
  if (view.rules === '8' && !g) g = groupOf(objects.find((n) => n !== 8)) || null;
  const good = view.rules === '9' ? objects.length : objects.filter((n) => groupOf(n) === g).length;
  if (!good) return 0;
  // A pot; better still with another shot on after it.
  const next = view.rules === '9' ? [Math.min(...sim.balls.filter((b) => b.n && !b.down).map((b) => b.n))] : legalTargets({ rules: view.rules, balls: sim.balls, groups: g ? (me === 0 ? [g, other(g)] : [other(g), g]) : view.groups }, me);
  const cue = sim.balls.find((b) => b.n === 0);
  const leave = shotsFrom(sim.balls, cue, next);
  return 10 + good * 2 + (leave.length ? Math.min(3, leave[0].ease * 30) : 0);
}

const other = (g) => (g === 'solids' ? 'stripes' : 'solids');

/** Box-Muller: a normal draw. */
function gauss(rng) {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

export function poolBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const L = LEVEL[level];
  if (!view || !L || view.phase !== 'aim' || view.turn !== view.you) return null;
  const me = view.you;
  const key = [view.racks.join(), view.shots, view.rackWinner, me].join('|');
  if (memory.key !== key) {
    memory.key = key;
    memory.plan = makePlan(view, L, rng, me);
    memory.step = 0;
  }
  const plan = memory.plan;
  const cue = view.balls[0];
  // Put the cue ball down first (once it's where we want it, aim).
  if (plan.place && (Math.abs(cue.x - plan.place.x) > 1e-4 || Math.abs(cue.y - plan.place.y) > 1e-4) && retries < 2) {
    return { type: 'place', x: plan.place.x, y: plan.place.y, botDelayMs: 700 + rng() * 500, botFor: 'p' + key };
  }
  if (Math.abs(view.aim - plan.angle) > 1e-4 && retries < 2) {
    return { type: 'aim', angle: plan.angle, botDelayMs: 600 + rng() * 600, botFor: 'a' + key };
  }
  return { type: 'shoot', angle: plan.angle, power: plan.power, botDelayMs: 700 + rng() * 700, botFor: 's' + key };
}

function makePlan(view, L, rng, me) {
  const targets = view.targets || legalTargets(view, me);
  let balls = view.balls;
  let place = null;
  if (view.ballInHand && (L.place || view.kitchen)) {
    place = placement(view, targets, rng);
    if (place) balls = balls.map((b) => (b.n === 0 ? { ...b, x: place.x, y: place.y } : b));
  }
  const cue = balls[0];
  let pick = null;
  if (view.isBreak) {
    // The break: hard at the front of the rack.
    const front = balls.filter((b) => b.n !== 0).reduce((a, b) => (b.x < a.x ? b : a));
    pick = { angle: Math.atan2(front.y - cue.y, front.x - cue.x), power: 0.95 };
  } else {
    const shots = shotsFrom(balls, cue, targets);
    if (L.tries) {
      const tryView = { ...view, balls };
      let best = null;
      for (const s of shots.slice(0, L.tries)) {
        const score = judge(tryView, me, simulate(balls, s.angle, s.power), targets);
        if (!best || score > best.score) best = { ...s, score };
      }
      if (best && best.score > 0) pick = best;
    } else if (shots.length) pick = shots[0];
    if (!pick) pick = safety(balls, cue, targets, view, me, L);
  }
  const angle = pick.angle + gauss(rng) * L.aim;
  const power = Math.max(0.1, Math.min(1, pick.power * (1 + gauss(rng) * L.power)));
  return { place, angle: Math.round(angle * 10000) / 10000, power: Math.round(power * 1000) / 1000 };
}

/** No pot on: hit a legal ball (straight at it if the path's clear, else the first angle that does). */
function safety(balls, cue, targets, view, me, L) {
  const legal = balls.filter((b) => !b.down && targets.includes(b.n)).sort((a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y));
  for (const t of legal) {
    if (clearPath(balls, cue, t, [0, t.n])) return { angle: Math.atan2(t.y - cue.y, t.x - cue.x), power: 0.45 };
  }
  // Blocked: try angles round the table for one whose first touch is legal.
  if (L.tries) {
    for (let i = 0; i < 48; i++) {
      const angle = (i / 48) * Math.PI * 2;
      const sim = simulate(balls, angle, 0.55);
      if (sim.first !== null && targets.includes(sim.first) && !sim.potted.includes(0)) return { angle, power: 0.55 };
    }
  }
  const t = legal[0];
  return { angle: Math.atan2(t.y - cue.y, t.x - cue.x), power: 0.5 };
}
