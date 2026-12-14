/**
 * The computer player for Table Football (see `bot` in index.js; it steers, so the room shows it
 * each view a reaction time late). Each of its rods puts a man where the ball will cross that rod
 * (where it's rolling now, or where it is if it's coming the other way), and kicks when the ball's
 * at a foot.
 *   easy:   lines up roughly, kicks straight, and lets some chances go by;
 *   normal: closer, and angles its shots towards your goal;
 *   hard:   the same with a steady hand: its man is where the ball will be, and it never lets a
 *           chance go by.
 */
import { FIELD, PHYSICS, RODS, rodsOf, menOf } from './table-football.js';

const LEVEL = {
  easy: { wobble: 0.45, kick: 0.55, aim: 0 },
  normal: { wobble: 0.3, kick: 0.8, aim: 0.5 },
  hard: { wobble: 0.05, kick: 1, aim: 0.5 },
};

const MID = FIELD.h / 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Where the ball will cross x (bouncing off the side walls), or its own y if it isn't going there. */
function crossAt(b, x) {
  if (Math.abs(b.vx) < 0.3 || Math.sign(x - b.x) !== Math.sign(b.vx)) return b.y;
  const t = (x - b.x) / b.vx;
  if (t > 2) return b.y;
  let y = b.y + b.vy * t;
  const lo = FIELD.ballR;
  const hi = FIELD.h - FIELD.ballR;
  for (let k = 0; k < 4 && (y < lo || y > hi); k++) y = y < lo ? 2 * lo - y : 2 * hi - y;
  return y;
}

export function tableFootballBot(view, level, rng = Math.random, _retries = 0, memory = {}) {
  const L = LEVEL[level];
  if (!view || !L || view.phase !== 'play') return null;
  const me = view.you;
  const b = view.ball;
  const toward = me === 0 ? 1 : -1;
  const goalX = me === 0 ? FIELD.w : 0;
  // A fresh wobble each time the ball's struck (it changes direction, fast): its hand is off by a
  // new amount, held till the next strike.
  const dir = Math.abs(b.vx) > 6 ? Math.sign(b.vx) : 0;
  if (!memory.wobble || (dir && dir !== memory.dir)) memory.wobble = [0, 1].map(() => (rng() - 0.5) * 2 * L.wobble);
  if (dir) memory.dir = dir;
  const move = { type: 'move' };
  const ids = rodsOf(me);
  for (let j = 0; j < 2; j++) {
    const i = ids[j];
    const rod = RODS[i];
    const r = view.rods[i];
    const key = j === 0 ? 'back' : 'front';
    const y = crossAt(b, rod.x);
    // The man to use: the one that can get there (the nearest one that can).
    let want = y;
    if (L.aim) {
      // Meet it off-centre on the foot so the kick angles towards their goal.
      const aimY = MID;
      const t = Math.abs(goalX - rod.x) / PHYSICS.kickSpeed;
      const vy = (aimY - y) / t;
      want = y - clamp((vy / PHYSICS.kickAngle) * L.aim, -0.3, 0.3);
    }
    want += memory.wobble[j];
    const men = rod.men;
    let best = null;
    for (const m of men) {
      const off = clamp(want - MID - m, -rod.slide, rod.slide);
      const miss = Math.abs(MID + off + m - want);
      if (!best || miss < best.miss) best = { off, miss };
    }
    move[key] = Math.round((MID + best.off) * 100) / 100;
    // A kick, if the ball's at one of this rod's feet.
    const near = Math.abs(b.x - rod.x) < PHYSICS.reach + FIELD.ballR - 0.08 && menOf(rod, r.offset).some((m) => Math.abs(m - b.y) < 0.55);
    // (in front of the foot, coming back onto it, or sitting still within its swing)
    const coming = (b.x - rod.x) * toward > -0.25 || b.vx * toward < 0 || Math.hypot(b.vx, b.vy) < 1;
    if (near && coming && !r.kicking) {
      // (a chance it let go by comes round again a moment later)
      memory.looks = (memory.looks || 0) + 1;
      const k = 'k' + i + ':' + Math.round(b.x * 2) + ':' + Math.round(b.y * 2) + ':' + Math.floor(memory.looks / 20);
      if (memory.kickKey !== k) {
        memory.kickKey = k;
        memory.kickGo = rng() < L.kick;
      }
      if (memory.kickGo) return { type: 'kick', rod: key };
    }
  }
  return move;
}
