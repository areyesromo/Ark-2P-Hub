/**
 * The computer player for Ramp Roll (see `bot` in index.js). It aims for the 50 cup, or one of the
 * 100 pockets (Hard only, when it's behind or on its last few balls: a pocket's a gamble), and
 * rolls with a person's hand: off a little in aim and in strength.
 *   easy:   a loose hand (often the 30s and 20s);
 *   normal: steadier (the 40s and 50s);
 *   hard:   steady, and goes for the pockets when it needs to.
 */
import { rollFor, POCKETS, BOARD } from './ramp-roll.js';

const LEVELS = {
  easy: { aim: 0.15, power: 0.055, think: [900, 1700] },
  normal: { aim: 0.08, power: 0.03, think: [700, 1300] },
  hard: { aim: 0.05, power: 0.018, think: [600, 1100] },
};

const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

export function rampRollBot(view, level, rng = Math.random, retries = 0, memory = {}) {
  const cfg = LEVELS[level];
  const me = view && view.you;
  if (!cfg || !view || view.phase !== 'play' || view.rolls[me].length >= view.ballsEach) return null;
  const n = view.rolls[me].length;
  if (!memory.ball || memory.ball.n !== n) {
    const left = view.ballsEach - n;
    const behind = view.totals[1 - me] + 30 * (view.rolls[1 - me].length - view.rolls[me].length) > view.totals[me];
    const pocket = level === 'hard' && (behind || left <= 3);
    const [x, y] = pocket ? POCKETS[Math.floor(rng() * 2)] : BOARD.centre;
    const r = rollFor(x, y);
    memory.ball = {
      n,
      aim: Math.round((r.aim + gauss(rng) * cfg.aim) * 1000) / 1000,
      power: Math.round((r.power + gauss(rng) * cfg.power) * 1000) / 1000,
      at: Math.max(view.now, view.readyAt[me]) + cfg.think[0] + rng() * (cfg.think[1] - cfg.think[0]),
    };
  }
  const b = memory.ball;
  return { type: 'roll', aim: b.aim, power: b.power, botDelayMs: Math.max(0, b.at - view.now), botFor: 'b' + n };
}
