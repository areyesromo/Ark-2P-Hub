/**
 * The computer partner for Silent Count (see `bot` in index.js). It counts up from the last card
 * on the pile, at a steady beat, and plays its lowest card when the count gets there, so a person
 * can learn its rhythm. The levels differ in how steady that beat is:
 *   easy:   about 3 a second, and its timing wanders a lot;
 *   normal: about 4 a second, fairly steady;
 *   hard:   about 4 a second, very steady.
 */
const LEVELS = { easy: [330, 1.4], normal: [250, 0.8], hard: [250, 0.4] };

export function silentCountBot(view, level, rng = Math.random) {
  if (!view || !LEVELS[level]) return null;
  const me = view.you;
  if (view.phase === 'ready') {
    if (view.ready[me]) return null;
    return { type: 'ready', botDelayMs: 1200 + rng() * 1200, botFor: 'ready' + view.level };
  }
  if (view.phase !== 'play' || !view.hand || !view.hand.length) return null;
  const [beat, wobble] = LEVELS[level];
  const gap = view.hand[0] - view.top;
  // Its count drifts more the further it has to count (but not in step with it).
  const drift = beat * wobble * Math.sqrt(gap) * (rng() + rng() + rng() - 1.5) * 1.4;
  const wait = Math.max(400, gap * beat + drift - (view.sinceMs || 0));
  return { type: 'play', botDelayMs: wait, botFor: view.level + ':' + view.pile.length + ':' + view.hand.length };
}
