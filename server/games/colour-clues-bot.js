/**
 * The computer for Colour Clues (see `bot` in index.js). It knows a hundred-odd colour words and
 * where each sits on the grid ("darkgreen" and "palepink" too).
 *   easy:   clues with any word roughly near the colour; reads a clue loosely (a step or two off).
 *   normal: clues with a word within a step; reads a clue a step off now and then.
 *   hard:   clues with the nearest word it knows; reads a clue right where the word sits.
 * A clue it doesn't know (or none): it guesses a middling shade somewhere on the wheel.
 */
import { COLS, ROWS, WORDS, distance, readClue } from './colour-clues-words.js';

const pace = (rng, ms) => ms + rng() * 2500;
const LEVELS = { easy: [3, 2], normal: [1, 1], hard: [0, 0] }; // clue slack, reading slack

export function colourCluesBot(view, level, rng = Math.random) {
  if (!view || !LEVELS[level]) return null;
  const [clueSlack, readSlack] = LEVELS[level];
  if (view.phase === 'clue' && view.giver === view.you && view.target) {
    const words = Object.keys(WORDS).map((w) => ({ w, d: distance(WORDS[w], view.target) }));
    const nearest = Math.min(...words.map((x) => x.d));
    const ok = words.filter((x) => x.d <= Math.max(nearest, clueSlack));
    const pick = ok[Math.floor(rng() * ok.length)].w;
    return { type: 'clue', word: pick, botDelayMs: pace(rng, 2500), botFor: view.round + ':clue' };
  }
  if (view.phase === 'guess' && view.giver !== view.you) {
    let at = readClue(view.clue) || [Math.floor(rng() * COLS), 3 + Math.floor(rng() * 3)];
    if (readSlack && rng() < (level === 'easy' ? 0.85 : 0.5)) {
      const off = () => Math.round((rng() * 2 - 1) * readSlack);
      at = [(at[0] + off() + COLS) % COLS, Math.max(0, Math.min(ROWS - 1, at[1] + off()))];
    }
    return { type: 'guess', c: at[0], r: at[1], botDelayMs: pace(rng, 2000), botFor: view.round + ':guess' };
  }
  return null;
}
