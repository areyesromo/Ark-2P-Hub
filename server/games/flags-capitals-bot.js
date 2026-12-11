/**
 * The computer player for Flags and Capitals (see `bot` in index.js). It knows some answers and not
 * others, like a person: when it knows, it answers after a moment's thought; when it doesn't, it waits
 * until late and guesses (or lets you lock yourself out first and picks from what's left). Now and
 * then even an answer it knows takes it a while to remember.
 *   easy:   knows about half, and takes 3.5 to 7.5 seconds;
 *   normal: knows about 3 in 4, in 2.5 to 5.5 seconds;
 *   hard:   knows nearly all of them, mostly in 1.5 to 3.5 seconds.
 */
import { COUNTRIES } from './flags-capitals-data.js';
import { TIMING } from './flags-capitals.js';

const LEVELS = {
  easy: { knows: 0.5, from: 3500, to: 7500, slow: 0 },
  normal: { knows: 0.75, from: 2500, to: 5500, slow: 0.2 },
  hard: { knows: 0.9, from: 1500, to: 3500, slow: 0.3 },
};

/** The right answer, looked up the way a person would remember it. */
function rightAnswer(q) {
  const c = q.kind === 'flag' ? COUNTRIES.find((x) => x.code === q.flag)
    : q.kind === 'capital' ? COUNTRIES.find((x) => x.name === q.subject)
      : COUNTRIES.find((x) => x.capital === q.subject);
  if (!c) return -1;
  return q.options.indexOf(q.kind === 'capital' ? c.capital : c.name);
}

export function flagsCapitalsBot(view, level, rng = Math.random) {
  const cfg = LEVELS[level];
  if (!cfg || !view) return null;
  if (view.phase !== 'question' || !view.q || view.locked[view.you]) return null;
  const elapsed = TIMING.questionMs - view.leftMs;
  const open = [0, 1, 2, 3].filter((i) => !view.wrong.includes(i));
  const right = rightAnswer(view.q);
  const knows = rng() < cfg.knows && right !== -1;
  let choice;
  let at;
  if (knows) {
    choice = right;
    at = cfg.from + rng() * (cfg.to - cfg.from) + (rng() < cfg.slow ? 3500 : 0);
  } else {
    // A guess, late (sooner once the other's wrong answer has cut the choices down).
    choice = open[Math.floor(rng() * open.length)];
    at = open.length < 4 ? cfg.from + rng() * 1500 : 7500 + rng() * 1800;
  }
  return { type: 'answer', choice, botDelayMs: Math.max(300, at - elapsed), botFor: 'q' + view.index + ':' + open.length };
}
