/**
 * The computer for Lineup (see `bot` in index.js). It sees its hand and the board, and weighs each
 * space by the runs of five through it: how close each run gets to five for it, and how close for you.
 *   easy:   goes for its own lines and hardly blocks, plays a card at random now and then, and
 *           spends Jacks freely.
 *   normal: also blocks your runs, swaps dead cards, and keeps its Jacks for a good use.
 *   hard:   weighs a run of three or four higher, blocks as much as it builds and always stops a four,
 *           builds where its other cards can follow, sees which runs can't make a new line (they'd
 *           share two chips with one it has), and takes your chip off the run that's closest to five.
 */
import { BOARD, FREE, WINDOWS_AT, spotsFor, isWildJack, isRemoveJack } from './lineup.js';

const pace = (rng) => 1000 + rng() * 1300;
// A run of five with k of yours in it (Normal weighs a three or four less).
const WN = [0, 1, 4, 14, 60, 2000];
const W_NORMAL = [0, 1, 3, 6, 20, 2000];

export function lineupBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.n + ':' + view.hand.length + ':' + view.swapped });
  const me = view.you;
  const o = 1 - me;
  const chips = view.chips;
  const easy = level === 'easy';
  const hard = level === 'hard';
  const hand = view.hand;
  const spots = hand.map((c) => spotsFor(c, chips, view.locked, me));

  // A dead card first (Normal and Hard), or any card when nothing can be played.
  const stuck = spots.every((x) => !x.length);
  const dead = spots.findIndex((x) => !x.length);
  if (dead >= 0 && (stuck || (!easy && !view.swapped))) return say({ type: 'swap', i: dead });

  const W = level === 'normal' ? W_NORMAL : WN;
  const own = (i, s) => BOARD[i] === FREE || chips[i] === s;
  // Hard: a run sharing two chips with a line already made can't be another line.
  const usable = (w, s) => !hard || view.lineCells[s].every((l) => l.filter((k) => w.includes(k)).length <= 1);
  // Hard: the empty spaces its other cards could fill (a run it can finish is worth more).
  const canFill = new Set();
  if (hard) hand.forEach((c, i) => { if (!isWildJack(c) && !isRemoveJack(c)) for (const x of spots[i]) canFill.add(x); });
  /** What a chip of s at cell adds to s's runs. */
  const build = (cell, s) => {
    let v = 0;
    for (const w of WINDOWS_AT[cell]) {
      if (w.some((i) => chips[i] === 1 - s) || !usable(w, s)) continue;
      const k = w.filter((i) => own(i, s)).length;
      let gain = W[k + 1] - W[k];
      if (hard && s === me) gain *= 1 + w.filter((i) => i !== cell && chips[i] === -1 && canFill.has(i)).length;
      v += gain;
    }
    return v;
  };
  /** What a chip at cell takes away from s's runs (it blocks them). */
  const block = (cell, s) => {
    let v = 0;
    for (const w of WINDOWS_AT[cell]) {
      if (w.some((i) => chips[i] === 1 - s) || !usable(w, s)) continue;
      const k = w.filter((i) => own(i, s)).length;
      v += W[k];
      if (hard && k === 4) v += 800; // one away from a line: stop it, whatever else
    }
    return v;
  };
  /** Taking their chip off cell: what they lose. */
  const unpick = (cell) => {
    let v = 0;
    for (const w of WINDOWS_AT[cell]) {
      if (w.some((i) => chips[i] === me) || !usable(w, o)) continue;
      const k = w.filter((i) => own(i, o)).length;
      v += W[k] - W[k - 1];
    }
    return v;
  };

  // Easy: now and then any card, anywhere.
  if (easy && rng() < 0.35) {
    const ok = hand.map((c, i) => i).filter((i) => spots[i].length && !isRemoveJack(hand[i]));
    if (ok.length) {
      const i = ok[Math.floor(rng() * ok.length)];
      return say({ type: 'play', i, cell: spots[i][Math.floor(rng() * spots[i].length)] });
    }
  }
  const DEF = easy ? 0.1 : hard ? 1.05 : 0.8;
  const jackCost = easy ? 0 : 12;
  let best = null;
  hand.forEach((c, i) => {
    for (const cell of spots[i]) {
      let v;
      if (isRemoveJack(c)) v = unpick(cell) * (easy ? 0.5 : 1) - jackCost;
      else v = build(cell, me) + DEF * block(cell, o) - (isWildJack(c) ? jackCost : 0);
      if (easy) v += rng() * 8;
      else v += rng() * 0.5;
      if (!best || v > best.v) best = { v, i, cell };
    }
  });
  if (!best) return say({ type: 'swap', i: 0 });
  return say({ type: 'play', i: best.i, cell: best.cell });
}
