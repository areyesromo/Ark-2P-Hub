/**
 * The computer player for Money Ladder (see `bot` in index.js). It knows some answers and not
 * others, like a person (fewer as it climbs). Knowing, it answers after a moment's thought. Not
 * knowing, it reaches for a lifeline if it has one left, then weighs it up: a guess that could
 * drop it to the safe rung against walking away with what it has.
 *   easy:   knows about half, and often guesses rather than walk;
 *   normal: knows more, and walks when the guess isn't worth the fall;
 *   hard:   knows the most, and watches the other: it walks once it's sure to win, and keeps
 *           going when walking would lose.
 */
import { QUESTIONS } from './quiz-questions.js';
import { TIMING } from './money-ladder.js';

export const LEVELS = {
  easy: { knows: 0.5, drop: 0.02, from: 6000, to: 14000, rash: 0.35 },
  normal: { knows: 0.68, drop: 0.015, from: 4000, to: 11000, rash: 0 },
  hard: { knows: 0.85, drop: 0.012, from: 3000, to: 9000, rash: 0 },
};

function rightOf(q, answers) {
  const found = QUESTIONS.find((x) => x.q === q.q);
  return found ? answers.indexOf(found.a[0]) : -1;
}

export function moneyLadderBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const cfg = LEVELS[level];
  if (!cfg || !view || view.phase !== 'question' || !view.question) return null;
  const me = view.you;
  const mine = view.climbers[me];
  if (mine.state !== 'in' || view.myPick !== null) return null;
  const q = view.question;
  const elapsed = TIMING.questionMs - view.leftMs;
  const later = (at) => Math.max(400, at - elapsed);
  const key = 'r' + view.round;
  // One plan a question (it knows it or it doesn't), kept between looks.
  if (!memory.ml || memory.ml.key !== key) {
    memory.ml = { key, knows: rng() < cfg.knows - cfg.drop * mine.rung, at: cfg.from + rng() * (cfg.to - cfg.from), rash: rng() < cfg.rash, pick: rng() };
  }
  const plan = memory.ml;
  const right = rightOf(q, q.answers);
  const tag = (s) => key + s + (view.half ? 'h' : '') + (view.crowd ? 'c' : '');
  if (plan.knows && right !== -1) return { type: 'answer', choice: right, botDelayMs: later(plan.at), botFor: tag('a') };

  // Not sure: a lifeline first, if one's left.
  if (!view.half && mine.lifelines.half) return { type: 'lifeline', which: 'half', botDelayMs: later(2500 + rng() * 2000), botFor: tag('h') };
  if (!view.crowd && mine.lifelines.crowd) return { type: 'lifeline', which: 'crowd', botDelayMs: later(2500 + rng() * 2000), botFor: tag('c') };

  const open = [0, 1, 2, 3].filter((i) => !(view.half || []).includes(i));
  let guess = open[Math.floor(plan.pick * open.length)];
  let sure = 1 / open.length;
  if (view.crowd) {
    guess = open.reduce((b, i) => (view.crowd[i] > view.crowd[b] ? i : b), open[0]);
    sure = Math.max(sure, 0.4 + 0.004 * view.crowd[guess]); // (a strong poll is worth more)
  }
  const keep = view.walkValue;
  const next = view.values[mine.rung];
  const fall = view.fallValue;
  let walk = sure * (next - keep) < (1 - sure) * (keep - fall);
  if (level === 'hard') {
    const them = view.climbers[1 - me];
    if (them.state !== 'in') {
      if (keep > them.bank) walk = true; // (already ahead of their final bank: take the win)
      else if (fall <= them.bank) walk = false; // (walking loses anyway: go for it)
    }
  }
  if (plan.rash || keep === 0) walk = false;
  if (walk) return { type: 'walk', botDelayMs: later(plan.at + 2000), botFor: tag('w') };
  return { type: 'answer', choice: guess, botDelayMs: later(plan.at + 2000), botFor: tag('g') };
}
