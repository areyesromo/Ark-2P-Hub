/**
 * The computer for War (see `bot` in index.js). In the classic game there's nothing to choose: it
 * turns its card over. Picking from three:
 *   easy:   plays any of its three.
 *   normal, hard: play their highest. (That's as good as it gets: neither of you knows the other's
 *           three, and a card you keep by winning comes round again. War is mostly luck.)
 */
import { rankOf } from './war.js';

const pace = (rng) => 700 + rng() * 900;

export function warBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'choose' || view.ready[view.you] || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (i) => ({ type: 'play', i, botDelayMs: pace(rng), botFor: view.n });
  if (!view.pick || !view.hand || view.hand.length < 2) return say(0);
  if (level === 'easy') return say(Math.floor(rng() * view.hand.length));
  const ranks = view.hand.map(rankOf);
  return say(ranks.indexOf(Math.max(...ranks)));
}
