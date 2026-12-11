/**
 * The computer player for Quiz Board (see `bot` in index.js). It knows some answers and not others,
 * like a person. When it knows, it buzzes in after a moment's thought; when it doesn't, it guesses
 * late (Normal and Hard would rather wait and steal than lose the points). Picking, Hard goes for
 * the big clues; at the final it wagers to stay ahead if it's leading and goes all in if it's behind.
 *   easy:   knows about 4 in 10, answers in 5 to 10 seconds, wagers on a whim (up to half);
 *   normal: knows about 6 in 10, in 3.5 to 8 seconds;
 *   hard:   knows about 8 in 10, in 2.5 to 6 seconds.
 */
import { QUESTIONS } from './quiz-questions.js';
import { TIMING } from './quiz-board.js';

const LEVELS = {
  easy: { knows: 0.45, from: 5000, to: 10000, guess: 0.3 },
  normal: { knows: 0.6, from: 3500, to: 8000, guess: 0.4 },
  hard: { knows: 0.8, from: 2500, to: 6000, guess: 0.15 },
};

const PHASE_MS = { pick: TIMING.pickMs, clue: TIMING.clueMs, steal: TIMING.stealMs, wager: TIMING.wagerMs, final: TIMING.finalMs };

function rightOf(q, answers) {
  const found = QUESTIONS.find((x) => x.q === q);
  return found ? answers.indexOf(found.a[0]) : -1;
}

export function quizBoardBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const cfg = LEVELS[level];
  if (!cfg || !view || !(view.phase in PHASE_MS)) return null;
  const me = view.you;
  const elapsed = PHASE_MS[view.phase] - view.leftMs;
  const later = (at) => Math.max(300, at - elapsed);

  if (view.phase === 'pick') {
    if (view.picker !== me) return null;
    const open = [];
    view.board.forEach((c, col) => c.cells.forEach((cell, row) => { if (!cell.used) open.push({ col, row }); }));
    if (!open.length) return null;
    // Hard and Normal take the biggest clue left; Easy anything.
    const pick = level === 'easy' ? open[Math.floor(rng() * open.length)] : open.sort((a, b) => b.row - a.row || a.col - b.col)[0];
    return { type: 'pick', col: pick.col, row: pick.row, botDelayMs: later(1500 + rng() * 1500), botFor: 'p' + open.length };
  }

  if (view.phase === 'clue' || view.phase === 'steal') {
    const c = view.clue;
    if (!c || (view.phase === 'steal' && c.first.slot === me)) return null;
    // One plan a clue (it knows it or it doesn't), kept between looks.
    const key = c.col + ':' + c.row;
    if (!memory.qb || memory.qb.key !== key) {
      const right = rightOf(c.q, c.answers);
      memory.qb = { key, knows: right !== -1 && rng() < cfg.knows, right, at: cfg.from + rng() * (cfg.to - cfg.from), guess: rng() < cfg.guess };
    }
    const plan = memory.qb;
    const open = [0, 1, 2, 3].filter((i) => !c.out.includes(i));
    if (view.phase === 'steal') {
      const choice = plan.knows ? plan.right : open[Math.floor(rng() * open.length)];
      return { type: 'answer', choice, botDelayMs: later((plan.knows ? 1500 : 3000) + rng() * 2500), botFor: 's' + key };
    }
    if (plan.knows) return { type: 'answer', choice: plan.right, botDelayMs: later(plan.at), botFor: 'c' + key };
    // Not sure: a wrong first answer costs the points, so only now and then a late guess.
    if (!plan.guess || view.scores[me] < c.value) return null; // (and never into the red)
    return { type: 'answer', choice: open[Math.floor(rng() * open.length)], botDelayMs: later(9000 + rng() * 2000), botFor: 'c' + key };
  }

  const f = view.final;
  if (view.phase === 'wager') {
    if (!f || f.wagered[me]) return null;
    const mine = view.scores[me];
    const theirs = view.scores[1 - me];
    let amount;
    if (level === 'easy') amount = Math.round((rng() * view.maxWager) / 200) * 100;
    else if (mine <= theirs) amount = view.maxWager; // (behind: all in)
    else if (level === 'normal') amount = mine / 4;
    // Hard, ahead: if it's out of reach even when they double up, nothing; else enough to stay
    // ahead of their doubled score if it's right.
    else amount = mine > 2 * theirs ? 0 : 2 * theirs - mine + 100;
    amount = Math.max(0, Math.min(view.maxWager, Math.round(amount)));
    return { type: 'wager', amount, botDelayMs: later(2500 + rng() * 4000), botFor: 'w' };
  }

  if (view.phase === 'final') {
    if (!f || f.answered[me] || !f.answers) return null;
    const right = rightOf(f.q, f.answers);
    const choice = rng() < cfg.knows && right !== -1 ? right : Math.floor(rng() * 4);
    return { type: 'answer', choice, botDelayMs: later(4000 + rng() * 8000), botFor: 'f' };
  }
  return null;
}
