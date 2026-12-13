/**
 * The computer opponent for Dodgeball (see `bot` in index.js). It reads the court the TV shows,
 * a reaction late (the room steers it: `steers` in index.js), so it looks ahead by about that much.
 *   With the ball: it walks up towards the centre line and throws once it's close enough, leading
 *   you (bending the throw to where you're heading).
 *   Ball loose on its side: it fetches it.
 *   Ball coming at it: it steps out of the way, or presses catch as it arrives.
 *   Otherwise: it hangs back and sways up and down so it's harder to hit.
 *   easy:   slow to move off a throw's line, rarely tries a catch, throws from far back.
 *   normal: dodges in time, catches now and then, throws from closer and leads a little.
 *   hard:   dodges early, catches often (pressing on time), throws close up and leads you.
 * Its choices (catch or dodge, which way to sway) come from the throw count and the clock in the
 * view, not a coin flip each look, so it doesn't change its mind from one look to the next.
 */
import { FIELD, PHYSICS, TIMING, bounds } from './dodgeball.js';
import { REACTION } from './bot-human.js';

// see: how far ahead (s) it reacts to a throw; catchEvery: tries a catch on 1 throw in this many
// (0: never); throwX: how far from the centre line it throws from; lead: how much it allows for
// your movement (0 to 1); wait: how long (ms) it holds the ball before it starts to walk up.
const LEVEL = {
  easy: { see: 0.32, catchEvery: 0, throwX: 5.2, lead: 0, wait: 1400, sway: 0.45 },
  normal: { see: 0.55, catchEvery: 3, throwX: 3.2, lead: 0.5, wait: 700, sway: 0.75 },
  hard: { see: 0.8, catchEvery: 2, throwX: 1.6, lead: 1, wait: 300, sway: 1 },
};

const HALF = FIELD.w / 2;

export function dodgeballBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const L = LEVEL[level];
  if (!view || !L || view.phase !== 'play' || !view.dodgers || !view.ball) return null;
  const me = view.you;
  const foeSlot = 1 - me;
  const you = view.dodgers[me];
  const foe = view.dodgers[foeSlot];
  const ball = view.ball;
  const b = bounds(me);
  const fwd = me === 0 ? 1 : -1;
  const lag = (REACTION[level] || REACTION.normal).median / 1000; // (what it sees is about this old)
  const go = (tx, ty, mag = 1) => {
    const dx = tx - you.x;
    const dy = ty - you.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.12) return { type: 'move', x: 0, y: 0 };
    const k = Math.min(1, d / 0.6) * mag; // (eases in, so it doesn't jitter round the spot)
    return { type: 'move', x: Math.round((dx / d) * k * 100) / 100, y: Math.round((dy / d) * k * 100) / 100 };
  };

  // Where the foe was last look: how it's moving, for leading the throw.
  const prev = memory.foe;
  memory.foe = { x: foe.x, y: foe.y };
  const foeVy = prev ? clampV((foe.y - prev.y) * 30) : 0; // (views come ~30 a second)

  // A ball flying at us: catch or dodge.
  if (ball.state === 'flying' && ball.thrower === foeSlot) {
    const bx = ball.x + ball.vx * lag; // (where it is now, about)
    const by = ball.y + ball.vy * lag;
    const rx = you.x - bx;
    const ry = you.y - by;
    const v2 = ball.vx * ball.vx + ball.vy * ball.vy;
    const t = (rx * ball.vx + ry * ball.vy) / v2; // seconds to its closest point
    const miss = Math.abs(rx * ball.vy - ry * ball.vx) / Math.sqrt(v2);
    const near = FIELD.playerR + FIELD.ballR + 0.3;
    const dodging = memory.dodge && memory.dodge.throws === view.throws ? memory.dodge : null;
    if (t > -0.05 && t < L.see && (miss < near || dodging)) {
      const tries = L.catchEvery && view.throws % L.catchEvery === 0;
      if (!dodging && tries && you.ready && t < TIMING.catchMs / 1000 * 0.7) return { type: 'act' };
      if (!dodging && tries && (you.ready || you.catching)) return { type: 'move', x: 0, y: 0 }; // (wait for it)
      // Step across its line, to the side with more room, and keep going that way till it's by
      // (stepping back towards its spot too soon walks it into the ball).
      if (dodging) return miss < near + 0.6 ? { type: 'move', x: dodging.x, y: dodging.y } : { type: 'move', x: 0, y: 0 };
      const side = (rx * ball.vy - ry * ball.vx) >= 0 ? 1 : -1;
      const ax = (ball.vy / Math.sqrt(v2)) * side;
      let ay = (-ball.vx / Math.sqrt(v2)) * side;
      if (you.y + ay * 1.2 < b.y0 || you.y + ay * 1.2 > b.y1) ay = -ay;
      memory.dodge = { throws: view.throws, x: Math.round(ax * 30) / 100, y: Math.sign(ay) || 1 };
      return { type: 'move', x: memory.dodge.x, y: memory.dodge.y };
    }
  }

  // Holding the ball: walk up, then throw.
  if (ball.state === 'held' && ball.owner === me) {
    // (it sees the court a moment late: once it has thrown, a look that still shows the ball in
    // hand mustn't press again, or that press would start a catch it then can't use)
    if (memory.threw === view.throws) return { type: 'move', x: 0, y: 0 };
    const heldFor = TIMING.holdMs - view.holdLeftMs;
    const tx = HALF - fwd * (L.throwX + FIELD.playerR);
    if (heldFor < L.wait) return go(you.x, you.y + (foe.y - you.y) * 0.2, 0.6);
    const close = Math.abs(you.x - tx) < 0.5 || view.holdLeftMs < 1500;
    if (!close) return go(tx, clamp(foe.y, b.y0, b.y1));
    // Lead: where the foe will be when the ball gets there, turned into the stick's bend.
    const dist = Math.hypot(foe.x - you.x, foe.y - you.y);
    const flight = dist / PHYSICS.throwSpeed + lag;
    const aheadY = foe.y + foeVy * flight * L.lead;
    const want = Math.atan2(aheadY - you.y, foe.x - you.x) - Math.atan2(foe.y - you.y, foe.x - you.x);
    const aim = clamp((want / PHYSICS.aimBend) * fwd, -1, 1);
    memory.threw = view.throws;
    return { type: 'act', aim: Math.round(aim * 100) / 100 };
  }

  // A loose ball on our side: fetch it.
  if (ball.state === 'loose' && (ball.x < HALF ? 0 : 1) === me) return go(ball.x, ball.y);

  // Otherwise hang back from the line and sway up and down (out of step with the foe's aim).
  const backX = me === 0 ? b.x0 + 2 : b.x1 - 2;
  const phase = (view.timeLeft + view.throws * 3) % 6;
  const sway = (phase < 3 ? -1 : 1) * L.sway * (FIELD.h / 2 - 1.2);
  return go(backX, FIELD.h / 2 + sway, 0.85);
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function clampV(v) {
  return clamp(v, -PHYSICS.speed, PHYSICS.speed);
}
