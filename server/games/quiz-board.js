// Quiz Board, a quiz show for two. The board has a column for each category and a clue for each
// value, 100 to 400 (bigger numbers count for more). Whoever's turn it is picks a clue; then you
// both race to answer it (A B X Y). First answer counts: right wins the value and the next pick;
// wrong loses the value, and the other gets a go at it (the steal) with the wrong answer crossed off.
// When the board is empty comes the final clue: you each secretly wager up to your score, then
// answer secretly. Right adds your wager, wrong takes it off. Higher score wins.

import { settingOf } from './options.js';
import { QUESTIONS } from './quiz-questions.js';

export const TIMING = { countdownMs: 2500, pickMs: 15000, clueMs: 12000, stealMs: 8000, revealMs: 3000, wagerMs: 20000, finalMs: 20000, finalRevealMs: 6000 };
export const VALUES = [100, 200, 300, 400];
/** Board sizes: categories across. */
export const SIZES = [4, 5, 3];

function shuffle(rng, list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A question with its answers in a random order; `correct` says which one is right. */
function deal(rng, q) {
  const order = shuffle(rng, [0, 1, 2, 3]);
  return { cat: q.cat, q: q.q, answers: order.map((i) => q.a[i]), correct: order.indexOf(0) };
}

export class QuizBoard {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const size = settingOf(ctx, 'size', 4);
    this.size = SIZES.includes(size) ? size : 4;
    this.timer = null;
  }

  start() {
    const cats = shuffle(this.rng, [...new Set(QUESTIONS.map((q) => q.cat))]);
    const board = cats.slice(0, this.size);
    this.cats = board.map((cat) => {
      const qs = shuffle(this.rng, QUESTIONS.filter((q) => q.cat === cat));
      return { name: cat, cells: VALUES.map((value, i) => ({ value, used: false, by: null, q: deal(this.rng, qs[i]) })) };
    });
    // The final clue comes from a category that wasn't on the board.
    const finalCat = cats[this.size % cats.length];
    const pool = QUESTIONS.filter((q) => q.cat === finalCat);
    this.finalQ = deal(this.rng, pool[Math.floor(this.rng() * pool.length)]);
    this.scores = [0, 0];
    this.picker = Math.floor(this.rng() * 2);
    this.winner = null;
    this.clue = null;
    this.wagers = [null, null];
    this.finals = [null, null];
    this.runPhase('countdown', TIMING.countdownMs, 'nextPick');
  }

  runPhase(phase, ms, then) {
    this.clearTimer();
    this.phase = phase;
    this.after = then;
    this.due = this.ctx.now() + ms;
    this.ctx.update();
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    this.due += downMs;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, Math.max(0, this.due - this.ctx.now()));
  }

  cellsLeft() {
    const out = [];
    this.cats.forEach((c, col) => c.cells.forEach((cell, row) => { if (!cell.used) out.push([col, row]); }));
    return out;
  }

  nextPick() {
    this.clue = null;
    if (!this.cellsLeft().length) return this.startWager();
    this.runPhase('pick', TIMING.pickMs, 'pickForThem');
  }

  /** Time's up for the picker: the board picks the cheapest clue left. */
  pickForThem() {
    const [col, row] = this.cellsLeft().sort((a, b) => a[1] - b[1])[0];
    this.open(col, row);
  }

  open(col, row) {
    const cell = this.cats[col].cells[row];
    cell.used = true;
    // first: who answered first and what; out: the answers crossed off.
    this.clue = { col, row, value: cell.value, first: null, steal: null, out: [] };
    this.runPhase('clue', TIMING.clueMs, 'showAnswer');
  }

  showAnswer() {
    const cell = this.cats[this.clue.col].cells[this.clue.row];
    const right = [this.clue.first, this.clue.steal].find((a) => a && a.right);
    cell.by = right ? right.slot : null;
    if (right) this.picker = right.slot;
    this.runPhase('reveal', TIMING.revealMs, 'nextPick');
  }

  maxWager(slot) {
    return Math.max(0, this.scores[slot]);
  }

  startWager() {
    // Nothing to wager: that's settled already.
    this.wagers = [0, 1].map((s) => (this.maxWager(s) === 0 ? 0 : null));
    this.finals = [null, null];
    if (this.wagers[0] !== null && this.wagers[1] !== null) return this.runPhase('final', TIMING.finalMs, 'finalReveal');
    this.runPhase('wager', TIMING.wagerMs, 'wagerTimeUp');
  }

  wagerTimeUp() {
    this.wagers = this.wagers.map((w) => (w === null ? 0 : w));
    this.runPhase('final', TIMING.finalMs, 'finalReveal');
  }

  finalReveal() {
    this.finalRight = this.finals.map((a) => a === this.finalQ.correct);
    this.scores = this.scores.map((s, i) => s + (this.finalRight[i] ? this.wagers[i] : -this.wagers[i]));
    this.runPhase('finalReveal', TIMING.finalRevealMs, 'finish');
  }

  finish() {
    this.clearTimer();
    const [a, b] = this.scores;
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.after = null;
    this.ctx.update();
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    const n = input.choice;
    const choice = Number.isInteger(n) && n >= 0 && n <= 3 ? n : null;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type === 'pick' && this.phase === 'pick' && slot === this.picker) {
      const { col, row } = input;
      if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= this.cats.length || row < 0 || row >= VALUES.length) return;
      if (this.cats[col].cells[row].used) return;
      return this.open(col, row);
    }
    if (input.type !== 'answer' && input.type !== 'wager') return;
    if (input.type === 'answer' && choice === null) return;
    const c = this.clue;
    if (this.phase === 'clue' && input.type === 'answer' && !c.first) {
      const q = this.cats[c.col].cells[c.row].q;
      const right = choice === q.correct;
      c.first = { slot, choice, right };
      this.scores[slot] += right ? c.value : -c.value;
      if (right) return this.showAnswer();
      c.out.push(choice);
      return this.runPhase('steal', TIMING.stealMs, 'showAnswer');
    }
    if (this.phase === 'steal' && input.type === 'answer' && slot !== c.first.slot && !c.out.includes(choice)) {
      const q = this.cats[c.col].cells[c.row].q;
      const right = choice === q.correct;
      c.steal = { slot, choice, right };
      if (right) this.scores[slot] += c.value; // (a wrong steal costs nothing)
      return this.showAnswer();
    }
    if (this.phase === 'wager' && input.type === 'wager' && this.wagers[slot] === null) {
      const amount = input.amount;
      if (!Number.isInteger(amount) || amount < 0 || amount > this.maxWager(slot)) return;
      this.wagers[slot] = amount;
      if (this.wagers[1 - slot] !== null) return this.runPhase('final', TIMING.finalMs, 'finalReveal');
      return this.ctx.update();
    }
    if (this.phase === 'final' && input.type === 'answer' && this.finals[slot] === null) {
      this.finals[slot] = choice;
      if (this.finals[1 - slot] !== null) return this.finalReveal();
      this.ctx.update();
    }
  }

  view() {
    const c = this.clue;
    const q = c && this.cats[c.col].cells[c.row].q;
    const shown = this.phase === 'clue' || this.phase === 'steal' || this.phase === 'reveal';
    const finalOn = this.phase === 'final' || this.phase === 'finalReveal';
    const done = this.phase === 'finalReveal' || this.phase === 'over';
    return {
      phase: this.phase,
      scores: this.scores,
      picker: this.picker,
      board: this.cats.map((cat) => ({ name: cat.name, cells: cat.cells.map((cell) => ({ value: cell.value, used: cell.used, by: cell.by })) })),
      clue: shown && c ? {
        cat: q.cat, value: c.value, col: c.col, row: c.row, q: q.q, answers: q.answers, out: c.out,
        first: c.first, steal: c.steal,
        correct: this.phase === 'reveal' ? q.correct : null,
      } : null,
      final: this.phase === 'wager' || finalOn || this.phase === 'over' ? {
        cat: this.finalQ.cat,
        q: finalOn || this.phase === 'over' ? this.finalQ.q : null,
        answers: finalOn || this.phase === 'over' ? this.finalQ.answers : null,
        // Wagers and answers stay secret till the end; the TV only sees who's in.
        wagered: this.wagers.map((w) => w !== null),
        answered: this.finals.map((a) => a !== null),
        wagers: done ? this.wagers : null,
        picks: done ? this.finals : null,
        correct: done ? this.finalQ.correct : null,
      } : null,
      leftMs: this.phase === 'over' ? 0 : Math.max(0, this.due - this.ctx.now()),
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(), {
      you: slot,
      maxWager: this.maxWager(slot),
      myWager: this.wagers[slot],
      myFinal: this.finals[slot],
    });
  }
}

export default {
  id: 'quiz-board',
  phoneOnly: true, // (your final wager and answer are secret)
  music: 'thinking',
  name: 'Quiz Board',
  tagline: 'Pick a clue from the board, answer first, steal their misses, then wager it all on the final.',
  create: (ctx) => new QuizBoard(ctx),
};
