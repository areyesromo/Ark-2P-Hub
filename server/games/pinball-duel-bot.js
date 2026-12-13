/**
 * The computer opponent for Pinball Duel (see `bot` in index.js). It watches the ball come down
 * its end and flips the flipper the ball is about to reach, then lets go. It sees the table a
 * reaction late (the room steers it: `steers` in index.js), so it works out where the ball has got
 * to since (by its speed and the slope) and flips for that.
 *   easy:   allows for hardly any of that lateness (it often flips too late), and now and then
 *           doesn't flip at all.
 *   normal: allows for most of it, and misses the odd one.
 *   hard:   allows for all of it, and flips a touch early, so the ball comes off the flipper's
 *           sweet spot.
 * Its misses come from the count of hits in the view, not a coin flip each look, so it doesn't
 * change its mind from one look to the next.
 */
import { TABLE, PHYSICS } from './pinball-duel.js';
import { REACTION } from './bot-human.js';

// see: how much of its lateness it allows for (0 to 1); lead: how far ahead (s) it flips;
// missEvery: lets 1 ball in this many by (0: never); reach: how close (units) the ball must come.
const LEVEL = {
  easy: { see: 0.25, lead: 0.02, missEvery: 3, reach: 0.3 },
  normal: { see: 0.75, lead: 0.03, missEvery: 5, reach: 0.4 },
  hard: { see: 1, lead: 0.045, missEvery: 10, reach: 0.5 },
};
const HOLD_S = 0.22; // how long it keeps a flipper up after flipping

export function pinballDuelBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const L = LEVEL[level];
  if (!view || !L || !view.flippers) return null;
  const me = view.you;
  const mine = view.flippers[me];
  const release = (i) => (mine[i].held ? { type: 'flip', side: i === 0 ? 'left' : 'right', down: false } : null);
  if (view.phase !== 'play' || !view.ball) return release(0) || release(1);

  const lag = ((REACTION[level] || REACTION.normal).median / 1000) * L.see;
  const t = lag + L.lead;
  const b = view.ball;
  const half = TABLE.w / 2;
  const ax = (b.x < half ? -1 : 1) * PHYSICS.gravity;
  const at = { x: b.x + b.vx * t + 0.5 * ax * t * t, y: b.y + b.vy * t };
  const mySide = me === 0 ? at.x < half : at.x > half;
  const comingIn = me === 0 ? b.vx < 2 : b.vx > -2; // (heading for our end, or hardly moving away)

  // Letting this one go? (one ball in missEvery, counted by the hits so far)
  const misses = L.missEvery && (view.hits + view.scores[0] + view.scores[1]) % L.missEvery === L.missEvery - 1;

  const end = TABLE.ends[me];
  for (let i = 0; i < 2; i++) {
    const f = end.flippers[i];
    const tip = { x: f.pivot.x + Math.cos(f.rest) * TABLE.flipperLen, y: f.pivot.y + Math.sin(f.rest) * TABLE.flipperLen };
    const d = distToSegment(at, f.pivot, tip);
    const near = d < TABLE.ballR + TABLE.flipperR + L.reach;
    if (mySide && comingIn && near && !misses) {
      memory['until' + i] = { key: view.hits, x: b.x };
      if (!mine[i].held) return { type: 'flip', side: i === 0 ? 'left' : 'right', down: true };
    }
  }
  // Let go once the ball's away (or it's been up long enough).
  for (let i = 0; i < 2; i++) {
    if (!mine[i].held) continue;
    const u = memory['until' + i];
    const away = Math.abs(b.x - (me === 0 ? 0 : TABLE.w)) > 4 || !u || Math.abs(b.x - u.x) > PHYSICS.maxSpeed * HOLD_S;
    if (away) return release(i);
  }
  return null;
}

function distToSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}
