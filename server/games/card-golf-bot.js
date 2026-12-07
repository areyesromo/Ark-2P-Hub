/**
 * The computer for Card Golf (see `bot` in index.js). Everything it sees is on the table.
 *   easy:   takes a low discard, keeps a low drawn card in place of its worst, and otherwise throws
 *           the card away; it doesn't look for pairs.
 *   normal: scores each place a card could go (a face-down card counts as the average of the cards
 *           it hasn't seen) and makes pairs in a column.
 *   hard:   works out its face-down cards from the cards still unseen (pairs and all), weighs the
 *           discard against what the deck is likely to give, races to go out while it's ahead,
 *           holds back while it's behind, and won't throw away a card that pairs one of yours.
 */
import { value, rankOf, RANKS, SUITS } from './card-golf.js';

const RACE = 3; // Hard turns cards up rather than make a saving smaller than this, while ahead
const pace = (rng) => 1200 + rng() * 1400;
const ALL = SUITS.flatMap((s) => RANKS.map((r) => r + s));

/** A grid's expected score: face-down cards count `guess`; a pair in a column (both up) is 0. */
function estimate(grid, guess, pairs = true) {
  let t = 0;
  for (let c = 0; c < 3; c++) {
    const a = grid[c];
    const b = grid[c + 3];
    if (pairs && a && b && rankOf(a) === rankOf(b)) continue;
    t += (a ? value(a) : guess) + (b ? value(b) : guess);
  }
  return t;
}

/** Hard's estimate: a face-down card's column worked out over the cards it hasn't seen (a pair is 0). */
function estimateExact(grid, unseen) {
  const n = unseen.length || 1;
  const avg = unseen.reduce((t, c) => t + value(c), 0) / n;
  let t = 0;
  for (let c = 0; c < 3; c++) {
    const a = grid[c];
    const b = grid[c + 3];
    if (a && b) t += rankOf(a) === rankOf(b) ? 0 : value(a) + value(b);
    else if (a || b) {
      const k = a || b;
      t += unseen.reduce((u, x) => u + (rankOf(x) === rankOf(k) ? 0 : value(k) + value(x)), 0) / n;
    } else t += 2 * avg;
  }
  return t;
}

export function cardGolfBot(view, level, rng = Math.random) {
  if (!view || !view.grids || !['easy', 'normal', 'hard'].includes(level)) return null;
  const me = view.you;
  const them = 1 - me;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.hole + ':' + view.n + ':' + view.phase });
  const mine = view.grids[me];
  const theirs = view.grids[them];
  const down = [0, 1, 2, 3, 4, 5].filter((i) => !mine[i]);

  if (view.phase === 'flip') {
    if (view.flipped[me] >= 2) return null;
    // Two in the same column (a pair would show) for Normal and Hard; anywhere for Easy.
    const pick = level === 'easy' ? down[Math.floor(rng() * down.length)] : mine[0] ? 3 : 0;
    return say({ type: 'flip', at: mine[pick] ? down[0] : pick });
  }
  if (view.turn !== me) return null;
  const easy = level === 'easy';
  const hard = level === 'hard';

  // The average of the cards it hasn't seen: what a face-down card is likely to be.
  const seen = new Set([...view.grids.flat().filter(Boolean), ...view.discard, ...(view.held ? [view.held.card] : [])]);
  const unseen = ALL.filter((c) => !seen.has(c));
  const guess = unseen.length ? unseen.reduce((t, c) => t + value(c), 0) / unseen.length : 5;
  const est = (g) => (hard ? estimateExact(g, unseen) : estimate(g, guess, !easy));
  const now = est(mine);
  const theirNow = est(theirs);

  /** The best place for card x: { at, gain, goesOut }. */
  const bestPlace = (x) => {
    let best = null;
    for (let i = 0; i < 6; i++) {
      const g = mine.slice();
      g[i] = x;
      const after = est(g);
      const goesOut = g.every(Boolean);
      // Going out while behind hands them the hole: Normal and Hard won't (unless it's not far off).
      const bad = hard && goesOut && after > theirNow && !(view.out !== null);
      const gain = now - after - (bad ? 50 : 0);
      if (!best || gain > best.gain) best = { at: i, gain, goesOut };
    }
    return best;
  };

  if (view.phase === 'draw') {
    const top = view.discard[view.discard.length - 1];
    if (!top) return say({ type: 'take', from: 'deck' });
    if (easy) return say({ type: 'take', from: value(top) <= 3 ? 'discard' : 'deck' });
    const p = bestPlace(top);
    if (hard) {
      // What a card from the deck is worth on average (kept where it does most good, or thrown away).
      const deck = unseen.reduce((t, c) => t + Math.max(0, bestPlace(c).gain), 0) / (unseen.length || 1);
      return say({ type: 'take', from: p.gain > deck ? 'discard' : 'deck' });
    }
    // A sure thing from the discards beats a gamble on the deck.
    return say({ type: 'take', from: p.gain >= 2.5 ? 'discard' : 'deck' });
  }
  if (view.phase !== 'place' || !view.held) return null;
  const x = view.held.card;
  const fromDeck = view.held.from === 'deck';

  if (easy) {
    if (!fromDeck || value(x) <= 5) {
      // In place of its worst face-up card, or a face-down one.
      const ups = [0, 1, 2, 3, 4, 5].filter((i) => mine[i]);
      const worst = ups.reduce((a, b) => (a === undefined || value(mine[b]) > value(mine[a]) ? b : a), undefined);
      const at = worst !== undefined && value(mine[worst]) > value(x) ? worst : down.length ? down[Math.floor(rng() * down.length)] : worst;
      return say({ type: 'swap', at });
    }
    return say({ type: 'throw', at: down.length ? down[Math.floor(rng() * down.length)] : -1 });
  }

  const p = bestPlace(x);
  // Throwing it away: turn up the face-down card whose column is worth finding out about.
  const throwAt = () => {
    if (!down.length) return -1;
    let pick = down[0];
    let bestScore = -Infinity;
    for (const i of down) {
      const g = mine.slice();
      g[i] = 'X';
      // Turning up the last card ends it: not while behind.
      const last = down.length === 1;
      const partner = mine[i < 3 ? i + 3 : i - 3];
      const s = (partner ? -value(partner) : 0) - (hard && last && now > theirNow ? 50 : 0);
      if (s > bestScore) { bestScore = s; pick = i; }
    }
    return bestScore <= -50 ? null : pick;
  };
  // Hard won't hand them a card that pairs one of their columns.
  const feeds = (c) => [0, 1, 2].some((col) => {
    const a = theirs[col];
    const b = theirs[col + 3];
    return (a && !b && rankOf(a) === rankOf(c) && value(c) > 0) || (b && !a && rankOf(b) === rankOf(c) && value(c) > 0);
  });
  if (!fromDeck) return say({ type: 'swap', at: p.at });
  let keep = p.gain > (hard ? (feeds(x) ? -1 : 0) : 0.5);
  const t = throwAt();
  // Hard, when ahead: race to go out (turning cards up) rather than make a small saving.
  if (hard && keep && p.gain < RACE && t !== null && now < theirNow && down.length > 1) keep = false;
  if (!keep && t === null) keep = true; // nothing to turn up but the last card while behind: swap instead
  if (keep) {
    // Hard, when they're about to go out: whatever cuts the most now.
    if (hard && view.out === null && theirs.filter((c) => !c).length <= 1 && p.gain < 0) {
      const up = [0, 1, 2, 3, 4, 5].filter((i) => mine[i]).reduce((a, b) => (value(mine[b]) > value(mine[a]) ? b : a), mine.findIndex(Boolean));
      if (up >= 0 && value(mine[up]) > value(x)) return say({ type: 'swap', at: up });
    }
    // If the best place would take its last face-down card while behind, use a face-up slot.
    if (p.goesOut && p.gain < -40) {
      const up = [0, 1, 2, 3, 4, 5].filter((i) => mine[i]).reduce((a, b) => (value(mine[b]) > value(mine[a]) ? b : a), mine.findIndex(Boolean));
      return say({ type: 'swap', at: up });
    }
    return say({ type: 'swap', at: p.at });
  }
  return say({ type: 'throw', at: t });
}
