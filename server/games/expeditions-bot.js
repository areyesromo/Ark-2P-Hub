/**
 * The computer for Expeditions (see `bot` in index.js). It sees its own hand, both players' rows
 * and the discard piles.
 *   easy:   plays on any colour it holds three good cards of (often a card too high, skipping
 *           ones it could have played), throws away whatever's left, and always draws from the deck.
 *   normal: starts an expedition only when its cards there could beat the 20 it costs, plays the
 *           lowest card that fits (so the higher ones still fit later), and throws away what's no
 *           use to it, not what you could use. It picks up a discard it can play.
 *   hard:   also counts the cards still out there (the higher ones it might yet draw), and uses
 *           the deck as a clock: ahead near the end, it draws from the deck to finish the round;
 *           behind, it takes discards to make it last.
 */
import { COLOURS, colourOf, valueOf, canPlay, expeditionScore, fullDeck } from './expeditions.js';

const pace = (rng) => 1300 + rng() * 1700;
const top = (row) => (row.length ? valueOf(row[row.length - 1]) : 1);

export function expeditionsBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const me = view.you;
  const rows = view.rows[me];
  const theirs = view.rows[1 - me];
  const hand = view.hand;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.n });
  const byColour = {};
  for (const col of COLOURS) byColour[col] = hand.filter((c) => colourOf(c) === col);

  // Cards no one has seen yet (Hard): in the deck or the other's hand.
  const seen = new Set([...hand, ...COLOURS.flatMap((col) => [...rows[col], ...theirs[col], ...view.discards[col]])]);
  const unseen = fullDeck().filter((c) => !seen.has(c));
  /** What an expedition might come to: the cards we hold that fit, and (Hard) a share of those still out. */
  const outlook = (col) => {
    const row = rows[col];
    const mine = byColour[col].filter((c) => valueOf(c) > top(row));
    let sum = row.reduce((t, c) => t + valueOf(c), 0) + mine.reduce((t, c) => t + valueOf(c), 0);
    if (level === 'hard') {
      const later = unseen.filter((c) => colourOf(c) === col && valueOf(c) > top(row));
      sum += later.reduce((t, c) => t + valueOf(c), 0) * Math.min(0.5, view.deck / 60);
    }
    return sum;
  };
  const started = (col) => rows[col].length > 0;
  const worthStarting = (col) => {
    if (level === 'easy') return byColour[col].length >= 3 && byColour[col].reduce((t, c) => t + valueOf(c), 0) >= 20 && view.deck >= 20;
    const need = level === 'hard' ? 20 + Math.max(0, 10 - view.deck / 4) : 24;
    return outlook(col) >= need && view.deck >= 8;
  };

  if (view.stage === 'play') {
    // Plays onto our rows: the lowest card that fits, in a colour we've started or should start.
    let best = null;
    for (const col of COLOURS) {
      if (!started(col) && !worthStarting(col)) continue;
      const fits = byColour[col].filter((c) => canPlay(rows[col], c)).sort((a, b) => valueOf(a) - valueOf(b));
      if (!fits.length) continue;
      let card = fits[0];
      // A wager only at the start, and only on a strong colour.
      if (valueOf(card) === 0 && (outlook(col) < 32 || view.deck < 20)) {
        card = fits.find((c) => valueOf(c) > 0);
        if (!card) continue;
      }
      const gap = valueOf(card) - top(rows[col]) - 1; // cards skipped over
      const value = (started(col) ? 4 : 0) - gap * (level === 'easy' ? 0.6 : 1);
      if (!best || value > best[0]) best = [value, card];
    }
    const playOk = best && best[0] > (level === 'easy' ? -7 : -4);
    if (playOk) return say({ type: 'play', card: best[1], to: 'row' });
    // Throw away the least useful card: one that no longer fits our row, in a colour we won't
    // play, and (Normal and Hard) not one that fits a row of theirs.
    let pick = null;
    for (const c of hand) {
      const col = colourOf(c);
      let cost = 0;
      if (started(col) && canPlay(rows[col], c)) cost += 5 + valueOf(c);
      else if (!started(col) && worthStarting(col)) cost += 3 + valueOf(c) / 2;
      if (level !== 'easy' && theirs[col].length && canPlay(theirs[col], c)) cost += 4 + valueOf(c);
      if (level === 'easy') cost = rng() * 3 + (started(col) ? 4 : 0);
      if (!pick || cost < pick[0]) pick = [cost, c];
    }
    return say({ type: 'play', card: pick[1], to: 'discard' });
  }

  if (view.stage !== 'draw') return null;
  const justThrown = view.played && view.played.to === 'discard' ? colourOf(view.played.card) : null;
  if (level !== 'easy') {
    const lead = COLOURS.reduce((t, col) => t + expeditionScore(rows[col]) - expeditionScore(theirs[col]), 0);
    let take = null;
    for (const col of COLOURS) {
      const pile = view.discards[col];
      if (!pile.length || col === justThrown) continue;
      const c = pile[pile.length - 1];
      const useful = (started(col) && canPlay(rows[col], c) && valueOf(c) - top(rows[col]) <= 4) || (!started(col) && valueOf(c) >= 7 && byColour[col].length >= 2);
      // Hard, behind near the end: any card will do, to keep the deck from running out.
      const stall = level === 'hard' && lead < 0 && view.deck <= 8;
      if (useful || stall) take = col;
    }
    // Hard, ahead near the end: draw from the deck to finish.
    if (take && !(level === 'hard' && view.deck <= 6 && COLOURS.reduce((t, col) => t + expeditionScore(rows[col]) - expeditionScore(theirs[col]), 0) > 0)) return say({ type: 'draw', from: take });
  }
  return say({ type: 'draw', from: 'deck' });
}
