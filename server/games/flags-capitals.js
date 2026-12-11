// Flags and Capitals, a fast geography quiz for two. Each question shows a flag (name the country),
// a country (name its capital) or a capital (name its country), with four answers, A B X Y. First
// right answer takes the point; a wrong answer locks you out of that question, and the other can
// still take it. 10 seconds a question. Most points after the last question wins.

import { settingOf } from './options.js';
import { COUNTRIES } from './flags-capitals-data.js';

export const TIMING = { countdownMs: 2500, questionMs: 10000, revealMs: 2800 };
export const QUIZZES = ['mix', 'flags', 'capitals'];

/** Three wrong answers from the same part of the world (topped up from anywhere if it runs short). */
function wrongOnes(rng, answer, field) {
  const seen = new Set([answer[field]]);
  const near = COUNTRIES.filter((c) => c.cont === answer.cont && c !== answer);
  const far = COUNTRIES.filter((c) => c.cont !== answer.cont);
  const out = [];
  for (const pool of [near, far]) {
    const left = pool.slice();
    while (out.length < 3 && left.length) {
      const c = left.splice(Math.floor(rng() * left.length), 1)[0];
      if (!seen.has(c[field])) { seen.add(c[field]); out.push(c[field]); }
    }
  }
  return out;
}

/** One question: kind is 'flag' (which country?), 'capital' (its capital?) or 'country' (whose capital?). */
export function makeQuestion(rng, country, kind) {
  const field = kind === 'capital' ? 'capital' : 'name';
  const options = [country[field], ...wrongOnes(rng, country, field)];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return {
    kind,
    flag: kind === 'flag' ? country.code : null,
    prompt: kind === 'flag' ? 'Which country\'s flag is this?' : kind === 'capital' ? 'What is the capital of ' + country.name + '?' : 'Which country has the capital ' + country.capital + '?',
    subject: kind === 'capital' ? country.name : kind === 'country' ? country.capital : null,
    options,
    correct: options.indexOf(country[field]),
  };
}

export class FlagsCapitals {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const quiz = settingOf(ctx, 'quiz', 'mix');
    this.quiz = QUIZZES.includes(quiz) ? quiz : 'mix';
    const n = settingOf(ctx, 'questions', 10);
    this.total = [10, 15, 20].includes(n) ? n : 10;
    this.timer = null;
  }

  start() {
    this.scores = [0, 0];
    this.index = -1;
    this.history = [];
    this.questions = this.pick();
    this.winner = null;
    this.runPhase('countdown', TIMING.countdownMs, 'ask');
  }

  /** The match's questions: no country twice. */
  pick() {
    const flagged = COUNTRIES.filter((c) => c.flag);
    const sayable = COUNTRIES.filter((c) => c.capital !== c.name); // (not "the capital of Singapore")
    const used = new Set();
    const out = [];
    for (let i = 0; i < this.total; i++) {
      let kind;
      if (this.quiz === 'flags') kind = 'flag';
      else if (this.quiz === 'capitals') kind = this.rng() < 0.6 ? 'capital' : 'country';
      else { const r = this.rng(); kind = r < 0.5 ? 'flag' : r < 0.8 ? 'capital' : 'country'; }
      const pool = (kind === 'flag' ? flagged : sayable).filter((c) => !used.has(c.code));
      const country = pool[Math.floor(this.rng() * pool.length)];
      used.add(country.code);
      out.push(makeQuestion(this.rng, country, kind));
    }
    return out;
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

  ask() {
    this.index++;
    this.locked = [false, false];
    this.wrong = [null, null];
    this.by = null;
    this.runPhase('question', TIMING.questionMs, 'reveal');
  }

  reveal() {
    const q = this.questions[this.index];
    this.history.push({ by: this.by, answer: q.options[q.correct], flag: q.flag, subject: q.subject, kind: q.kind });
    const last = this.index >= this.questions.length - 1;
    this.runPhase('reveal', TIMING.revealMs, last ? 'finish' : 'ask');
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
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'answer' || this.phase !== 'question' || this.locked[slot]) return;
    const choice = input.choice;
    if (!Number.isInteger(choice) || choice < 0 || choice > 3 || this.wrong.includes(choice)) return;
    const q = this.questions[this.index];
    this.locked[slot] = true;
    if (choice === q.correct) {
      this.by = slot;
      this.scores[slot]++;
      return this.reveal();
    }
    this.wrong[slot] = choice;
    // Both wrong: nobody takes it.
    if (this.locked[0] && this.locked[1]) return this.reveal();
    this.ctx.update();
  }

  view() {
    const q = this.questions[this.index];
    const showing = q && (this.phase === 'question' || this.phase === 'reveal');
    return {
      phase: this.phase,
      quiz: this.quiz,
      index: this.index,
      total: this.total,
      scores: this.scores,
      // The question (its answer only once it's revealed).
      q: showing ? { kind: q.kind, flag: q.flag, prompt: q.prompt, subject: q.subject, options: q.options } : null,
      answer: this.phase === 'reveal' ? q.correct : null,
      locked: this.locked || [false, false],
      wrong: this.wrong || [null, null],
      by: this.phase === 'reveal' ? this.by : null,
      leftMs: this.phase === 'over' ? 0 : Math.max(0, this.due - this.ctx.now()),
      history: this.phase === 'over' ? this.history : undefined,
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(), { you: slot });
  }
}

export default {
  id: 'flags-capitals',
  music: 'quiz',
  name: 'Flags and Capitals',
  tagline: 'A fast geography quiz: name the flag, the capital or the country. First right answer takes the point.',
  create: (ctx) => new FlagsCapitals(ctx),
};
