/**
 * The computer for Old Maid (see `bot` in index.js). It sees its hand, the backs, and where its Old
 * Maid went if you took it (as your phone shows you).
 *   easy:   takes any card; it steers round its Old Maid only half the time.
 *   normal: never takes back its Old Maid while it knows where it is.
 *   hard:   the same, and it shuffles its hand when it took the Old Maid off you (you saw where it went).
 */
const pace = (rng) => 900 + rng() * 1200;

export function oldMaidBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || !view.hand || !['easy', 'normal', 'hard'].includes(level)) return null;
  const me = view.you;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.n + ':' + view.turn + ':' + view.shuffles });
  if (view.turn !== me) {
    if (level === 'hard' && view.maidKnown && view.shuffles === 0 && view.hand.length > 1) return say({ type: 'shuffle' });
    return null;
  }
  const backs = view.backs[1 - me];
  let pool = backs;
  if (view.maidAt !== null && backs.length > 1 && (level !== 'easy' || rng() < 0.5)) pool = backs.filter((id) => id !== view.maidAt);
  return say({ type: 'take', id: pool[Math.floor(rng() * pool.length)] });
}
