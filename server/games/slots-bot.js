/**
 * The computer for Slots Duel (see `bot` in index.js). Everything's on show, so it's all about the
 * hold.
 *   easy:   collects any win; otherwise spins again, now and then holding a reel for no good reason.
 *   normal: collects any win; otherwise holds a pair, or its cherries, and spins the rest.
 *   hard:   works out what every hold is worth from the reel strips, and takes the best (it will
 *           spin away a lone cherry for a likely three).
 */
import { REELS, pays, isBonus, BONUS } from './slots.js';

const pace = (rng) => 700 + rng() * 900;
const BONUS_WORTH = BONUS.reduce((a, b) => a + b, 0) / BONUS.length;
const worth = (line) => (isBonus(line) ? BONUS_WORTH : pays(line));

/** What holding these reels and spinning the rest is worth, on average. */
export function holdWorth(line, held) {
  let total = 0;
  let count = 0;
  const walk = (r, cur) => {
    if (r === 3) { total += worth(cur); count++; return; }
    if (held[r]) return walk(r + 1, [...cur, line[r]]);
    for (const x of REELS[r]) walk(r + 1, [...cur, x]);
  };
  walk(0, []);
  return total / count;
}

export function slotsBot(view, level, rng = Math.random) {
  if (!view || view.turn !== view.you || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.n + ':' + view.phase });
  if (view.phase === 'pull') return say({ type: 'pull' });
  if (view.phase === 'bonus') return say({ type: 'box', i: Math.floor(rng() * 3) });
  if (view.phase !== 'hold') return null;
  const line = view.line;
  const now = worth(line);
  if (level === 'easy') {
    if (now > 0) return say({ type: 'collect' });
    const r = Math.floor(rng() * 6);
    return say({ type: 'respin', held: [r === 0, r === 1, r === 2] });
  }
  if (level === 'normal') {
    if (now > 0) return say({ type: 'collect' });
    const held = [false, false, false];
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (line[i] === line[j]) held[i] = held[j] = true;
    if (!held.some(Boolean)) line.forEach((x, i) => { if (x === 'C') held[i] = true; });
    if (held.every(Boolean)) return say({ type: 'collect' });
    return say({ type: 'respin', held });
  }
  let best = { v: now, held: null };
  for (let m = 0; m < 7; m++) {
    const held = [!!(m & 1), !!(m & 2), !!(m & 4)];
    const v = holdWorth(line, held);
    if (v > best.v) best = { v, held };
  }
  return say(best.held ? { type: 'respin', held: best.held } : { type: 'collect' });
}
