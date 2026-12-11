/**
 * The computer for Timeline (see `bot` in index.js). It has a rough idea when each thing happened,
 * like a person: its guess at the year is off by a few years, more on the easier levels, and it
 * puts the card where that guess goes in the row.
 *   easy:   its guess is often 25 years or more out;
 *   normal: usually within 10;
 *   hard:   usually within 4.
 */
import { EVENTS } from './timeline-events.js';

const LEVELS = { easy: 25, normal: 10, hard: 4 };

/** A bell-curve wobble (mean 0, spread 1). */
function wobble(rng) {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

export function timelineBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'place' || view.turn !== view.you || !view.card || !LEVELS[level]) return null;
  const guess = EVENTS[view.card.id].year + wobble(rng) * LEVELS[level];
  let at = 0;
  while (at < view.row.length && view.row[at].year < guess) at++;
  return { type: 'place', at, botDelayMs: 3000 + rng() * 5000, botFor: view.round + ':' + view.row.length };
}
