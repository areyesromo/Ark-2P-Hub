/**
 * The computer player for Basketball 1v1 (see `bot` in index.js). It reads the court a reaction
 * late (the room steers it: `steers` in index.js).
 *   With the ball: takes it back past the arc if it has to, then for each trip either drives at
 *   the basket round you or pulls up for a jump shot once it has room; it always shoots before
 *   the shot clock runs out. Its release on the meter wobbles by its level.
 *   Defending: stays between you and the basket, jumps at your shot when it's close, and now and
 *   then reaches for the ball.
 *   Loose ball: goes and gets it. A shot in the air: heads in for the rebound.
 *   easy:   slower about the court, a loose release, sags off you and rarely jumps at a shot.
 *   normal: quicker, a steadier release, guards closer and jumps at some shots.
 *   hard:   full speed, a sure release, picks its shots and jumps at most shots it's close to.
 * Its choices for a trip (drive or pull up, which side) come from the view's counts, not a coin
 * each look, so it doesn't change its mind from one look to the next.
 */
import { COURT, SWEET } from './basketball.js';

const LEVEL = {
  easy: { layup: 0, speed: 0.75, release: 0.17, guard: 1.9, block: 0.12, reach: 0.004, open: 2.4, drive: 0.6 },
  normal: { layup: 0.8, speed: 0.92, release: 0.06, guard: 1.35, block: 0.55, reach: 0.01, open: 2.0, drive: 0.5 },
  hard: { layup: 1.1, speed: 1, release: 0.03, guard: 1.1, block: 0.8, reach: 0.016, open: 1.7, drive: 0.45 },
};

const H = COURT.hoop;

/** A seeded number in 0..1 from a few integers (the same each look for one trip). */
function hash(...n) {
  let h = 2166136261;
  for (const v of n) h = Math.imul(h ^ (v | 0), 16777619) ^ (h >>> 13);
  return ((h >>> 0) % 10000) / 10000;
}

export function basketballBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const L = LEVEL[level];
  if (!view || !L || view.phase !== 'play' || !view.ballers) return null;
  const me = view.you;
  const you = view.ballers[me];
  const foe = view.ballers[1 - me];
  const b = view.ball;
  const go = (tx, ty, mag = 1) => {
    const dx = tx - you.x;
    const dy = ty - you.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.12) return { type: 'move', x: 0, y: 0 };
    const k = Math.min(1, d / 0.5) * mag * L.speed;
    return { type: 'move', x: Math.round((dx / d) * k * 100) / 100, y: Math.round((dy / d) * k * 100) / 100 };
  };
  const dHoop = (p) => Math.hypot(p.x - H.x, p.y - H.y);
  const trip = view.shots * 7 + (view.lastEvent ? view.lastEvent.n : 0) * 3 + view.scores[0] + view.scores[1];

  // With the ball.
  if (b.state === 'held' && b.owner === me) {
    const d = dHoop(you);
    if (!view.cleared) {
      // Back past the arc, the short way.
      const ax = you.x - H.x;
      const ay = Math.max(0.6, you.y - H.y);
      const al = Math.hypot(ax, ay);
      return go(H.x + (ax / al) * (COURT.arc + 0.9), H.y + (ay / al) * (COURT.arc + 0.9));
    }
    const gap = Math.hypot(foe.x - you.x, foe.y - you.y);
    const drive = hash(trip, me, 1) < L.drive;
    const late = view.shotClock !== null && view.shotClock <= 2;
    const open = gap > L.open && d < 7.2 && !(drive && d > 2);
    if (memory.shot !== view.shots && ((d < 1.5 && gap > L.layup) || open || late)) {
      memory.shot = view.shots;
      // (a normal-ish wobble round the sweet spot of the meter)
      const wobble = (rng() + rng() + rng() - 1.5) * L.release * 1.4;
      return { type: 'shoot', power: Math.round(Math.max(0, Math.min(1, SWEET + wobble)) * 1000) / 1000 };
    }
    // Where to: the basket on a drive, a spot on the arc's inside for a jumper; either way round the
    // defender, on the side it's picked for this trip.
    const side = hash(trip, me, 2) < 0.5 ? -1 : 1;
    let tx;
    let ty;
    if (drive) {
      tx = H.x;
      ty = H.y + 0.9;
    } else {
      const ang = Math.PI / 2 + side * (0.4 + hash(trip, me, 3) * 0.6);
      const r = COURT.arc - 1.2;
      tx = H.x + Math.cos(ang) * r;
      ty = H.y + Math.sin(ang) * r;
    }
    // A defender in the way: step round it.
    const dx = tx - you.x;
    const dy = ty - you.y;
    const dl = Math.hypot(dx, dy) || 1;
    const fx = foe.x - you.x;
    const fy = foe.y - you.y;
    const ahead = (fx * dx + fy * dy) / dl;
    const across = (fx * dy - fy * dx) / dl;
    if (ahead > 0 && ahead < 2.2 && Math.abs(across) < 1.3) {
      const away = across >= 0 ? -1 : 1;
      return go(you.x + (dx / dl) * 0.6 + (dy / dl) * away * 1.4, you.y + (dy / dl) * 0.6 - (dx / dl) * away * 1.4);
    }
    return go(tx, ty);
  }

  // A shot in the air: a defender close to the shooter jumps at it; otherwise in for the rebound.
  if (b.state === 'air') {
    if (b.by !== me) {
      const s = view.ballers[b.by];
      const d = Math.hypot(s.x - you.x, s.y - you.y);
      if (memory.jumped !== view.shots && d < 1.7 && b.ago < 350) {
        memory.jumped = view.shots;
        if (hash(view.shots, me, 4) < L.block) return { type: 'jump' };
      }
    }
    return go(H.x + (you.x - H.x) * 0.3, H.y + 1.6, 0.9);
  }

  // Loose: get it (a little ahead of where it's rolling).
  if (b.state === 'loose') return go(b.x + (b.vx || 0) * 0.25, b.y + (b.vy || 0) * 0.25);

  // Defending: between them and the basket.
  if (b.state === 'held' && b.owner !== me) {
    const ax = H.x - foe.x;
    const ay = H.y - foe.y;
    const al = Math.hypot(ax, ay) || 1;
    const gap = view.cleared ? L.guard : Math.max(L.guard, 2.2);
    const close = Math.hypot(foe.x - you.x, foe.y - you.y) < 1.4;
    if (close && view.cleared && rng() < L.reach) return { type: 'jump' };
    return go(foe.x + (ax / al) * gap, foe.y + (ay / al) * gap);
  }
  return { type: 'move', x: 0, y: 0 };
}
