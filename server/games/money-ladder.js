// Money Ladder, a head-to-head quiz climb. You both get the same question at the same time and
// answer in secret on your phones. Right: up a rung. Wrong: you fall to the last safe rung you
// passed and you're out. Not sure? Walk away and keep what you've climbed to. Two lifelines each,
// once a game: 50:50 (two wrong answers go, on your phone only) and Ask the crowd (a poll, on your
// phone only, that's less sure the higher you go). When you're both out, walked or at the top,
// the bigger bank wins (level: the one who climbed highest).

import { settingOf } from './options.js';
import { QUESTIONS } from './quiz-questions.js';

export const TIMING = { countdownMs: 3000, questionMs: 30000, revealMs: 4000 };
/** The ladders: what each rung is worth, and the safe rungs (by index) you can't fall below. */
export const LADDERS = {
  15: { values: [100, 200, 300, 500, 1000, 2000, 4000, 8000, 16000, 32000, 64000, 125000, 250000, 500000, 1000000], safe: [4, 9] },
  10: { values: [100, 200, 500, 1000, 2000, 5000, 10000, 25000, 50000, 100000], safe: [3, 6] },
};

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

export class MoneyLadder {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const rungs = settingOf(ctx, 'rungs', 15);
    this.ladder = LADDERS[rungs] || LADDERS[15];
    this.timer = null;
  }

  start() {
    this.questions = shuffle(this.rng, QUESTIONS).slice(0, this.ladder.values.length).map((q) => deal(this.rng, q));
    this.round = 0;
    // rung: rungs climbed; state: 'in', 'walked', 'out' (a wrong answer) or 'top'.
    this.players = [0, 1].map(() => ({ rung: 0, peak: 0, state: 'in', bank: 0, lifelines: { half: true, crowd: true } }));
    this.picks = [null, null];
    this.helps = [{}, {}];
    this.winner = null;
    this.runPhase('countdown', TIMING.countdownMs, 'nextQuestion');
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

  /** What a rung is worth (0 at the bottom). */
  valueAt(rung) {
    return rung > 0 ? this.ladder.values[rung - 1] : 0;
  }

  /** Where a wrong answer drops you: the highest safe rung you've passed. */
  safeFor(rung) {
    let best = 0;
    for (const s of this.ladder.safe) if (rung >= s + 1) best = s + 1;
    return best;
  }

  nextQuestion() {
    if (!this.players.some((p) => p.state === 'in')) return this.finish();
    this.round++;
    this.picks = [null, null];
    this.helps = [{}, {}];
    this.runPhase('question', TIMING.questionMs, 'reveal');
  }

  get question() {
    return this.questions[this.round - 1];
  }

  /** Everyone still climbing has answered or walked. */
  allIn() {
    return this.players.every((p, i) => p.state !== 'in' || this.picks[i] !== null);
  }

  reveal() {
    const q = this.question;
    this.players.forEach((p, i) => {
      if (p.state !== 'in') return;
      const pick = this.picks[i];
      if (pick === null || pick === 'walk') {
        // (time up without an answer counts as walking away)
        p.state = 'walked';
        p.bank = this.valueAt(p.rung);
        if (pick === null) this.picks[i] = 'walk';
      } else if (pick === q.correct) {
        p.rung++;
        p.peak = p.rung;
        p.bank = this.valueAt(p.rung);
        if (p.rung === this.ladder.values.length) p.state = 'top';
      } else {
        p.state = 'out';
        p.rung = this.safeFor(p.rung);
        p.bank = this.valueAt(p.rung);
      }
    });
    this.runPhase('reveal', TIMING.revealMs, 'nextQuestion');
  }

  finish() {
    this.clearTimer();
    // The bigger bank; level, the one who climbed higher before stopping.
    const [a, b] = this.players.map((p) => p.bank * 100 + p.peak);
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.after = null;
    this.ctx.update();
  }

  /** A poll for the crowd lifeline: the higher the rung, the less often the crowd is right. */
  crowdPoll(slot) {
    const q = this.question;
    const sure = Math.max(0.35, 0.85 - this.players[slot].rung * 0.035);
    const out = this.helps[slot].half || [];
    const open = [0, 1, 2, 3].filter((i) => !out.includes(i));
    const top = this.rng() < sure ? q.correct : open.filter((i) => i !== q.correct)[Math.floor(this.rng() * (open.length - 1))];
    const raw = [0, 1, 2, 3].map((i) => (out.includes(i) ? 0 : 5 + this.rng() * 20 + (i === top ? 40 + this.rng() * 30 : 0)));
    const sum = raw.reduce((s, x) => s + x, 0);
    const pct = raw.map((x) => Math.round((x / sum) * 100));
    pct[top] += 100 - pct.reduce((s, x) => s + x, 0); // (adds up to 100)
    return pct;
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'question') return;
    const p = this.players[slot];
    if (p.state !== 'in' || this.picks[slot] !== null) return;
    if (input.type === 'answer') {
      const n = input.choice;
      if (!Number.isInteger(n) || n < 0 || n > 3) return;
      if ((this.helps[slot].half || []).includes(n)) return;
      this.picks[slot] = n;
    } else if (input.type === 'walk') {
      this.picks[slot] = 'walk';
    } else if (input.type === 'lifeline') {
      if (input.which === 'half' && p.lifelines.half) {
        p.lifelines.half = false;
        const q = this.question;
        // (two wrong answers go: not ones the crowd already ruled out, if it was asked first)
        this.helps[slot].half = shuffle(this.rng, [0, 1, 2, 3].filter((i) => i !== q.correct)).slice(0, 2);
        if (this.helps[slot].crowd) this.helps[slot].crowd = this.helps[slot].crowd.map((v, i) => (this.helps[slot].half.includes(i) ? 0 : v));
      } else if (input.which === 'crowd' && p.lifelines.crowd) {
        p.lifelines.crowd = false;
        this.helps[slot].crowd = this.crowdPoll(slot);
      } else return;
      return this.ctx.update();
    } else return;
    if (this.allIn()) return this.reveal();
    this.ctx.update();
  }

  view() {
    const q = this.question;
    const shown = (this.phase === 'question' || this.phase === 'reveal') && q;
    const revealed = this.phase === 'reveal' || this.phase === 'over';
    return {
      phase: this.phase,
      round: this.round,
      values: this.ladder.values,
      safe: this.ladder.safe,
      climbers: this.players.map((p, i) => ({
        rung: p.rung, peak: p.peak, state: p.state, bank: p.bank,
        lifelines: { ...p.lifelines },
        answered: this.picks[i] !== null,
      })),
      question: shown ? { cat: q.cat, q: q.q, answers: q.answers, correct: this.phase === 'reveal' ? q.correct : null } : null,
      // What each picked stays secret until the reveal.
      picks: revealed ? this.picks : null,
      leftMs: this.phase === 'over' ? 0 : Math.max(0, this.due - this.ctx.now()),
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    const p = this.players[slot];
    return Object.assign(this.view(), {
      you: slot,
      myPick: this.picks[slot],
      half: this.helps[slot].half || null,
      crowd: this.helps[slot].crowd || null,
      walkValue: this.valueAt(p.rung),
      fallValue: this.valueAt(this.safeFor(p.rung)),
    });
  }
}

export default {
  id: 'money-ladder',
  phoneOnly: true, // (your answers and lifelines are secret)
  music: 'thinking',
  name: 'Money Ladder',
  tagline: 'Climb the ladder one question at a time: answer, use a lifeline, or walk away with what you have.',
  create: (ctx) => new MoneyLadder(ctx),
};
