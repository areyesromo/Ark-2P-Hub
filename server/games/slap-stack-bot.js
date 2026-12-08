/**
 * The computer for Slap Stack (see `bot` in index.js). It sees the pile like you do; the levels are
 * how quick its hand is.
 *   easy:   slow to slap (a second or more), and now and then slaps a pile that only looks right.
 *   normal: about as quick as a person who's watching.
 *   hard:   quick: a slap in under half a second.
 */
import { slappable, rank } from './slap-stack.js';

const SLAP = { easy: [1000, 700], normal: [560, 300], hard: [330, 180] }; // [fastest, spread] in ms
const FLIP = { easy: [900, 600], normal: [650, 400], hard: [450, 300] };
const near = { 2: '3', 3: '4', 4: '5', 5: '6', 6: '7', 7: '8', 8: '9', 9: '10', 10: 'J', J: 'Q', Q: 'K', K: 'A', A: '2' };

export function slapStackBot(view, level, rng = Math.random) {
  if (!view || !['easy', 'normal', 'hard'].includes(level) || (view.phase !== 'play' && view.phase !== 'claim')) return null;
  const say = (move, [lo, spread]) => ({ ...move, botDelayMs: lo + rng() * spread, botFor: view.n });
  const pile = view.top;
  if (slappable(pile, view.rule)) return say({ type: 'slap', n: view.n }, SLAP[level]);
  // Easy is fooled now and then by two cards next to each other.
  const k = pile.length;
  if (level === 'easy' && k >= 2 && near[rank(pile[k - 2])] === rank(pile[k - 1]) && rng() < 0.15) return say({ type: 'slap', n: view.n }, SLAP.easy);
  if (view.phase === 'play' && view.turn === view.you && view.counts[view.you]) return say({ type: 'flip' }, FLIP[level]);
  return null;
}
