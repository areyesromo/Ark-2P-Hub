/**
 * The computer for Palace Letters (see `bot` in index.js). It sees its hand, the cards on the table
 * and what it learned with a Seer, a duel or a swap.
 *   easy:   plays the lower of its two cards (never the Princess, and not a Duelist with nothing to
 *           back it), names any card still about with a Guard, and aims the Wizard at you.
 *   normal: also counts the cards played to name the likeliest one with a Guard, and uses what it
 *           knows of your card: a Guard to name it, a Duelist that beats it, a Wizard at a Princess.
 *   hard:   also reads your plays (you most likely kept the higher card), plays a Seer before its
 *           Guard, duels when the odds are good, throws away a likely Princess, and gets rid of a
 *           card you've seen.
 */
import { KINDS, COUNTS, kindOf, rankOf, mustDuchess } from './palace-letters.js';

const READ = 0.35; // how much less likely a card below the one they just played is (they kept the higher)
const DUEL = 0.3; // how far the odds must favour Hard before it duels
const pace = (rng) => 1300 + rng() * 1500;

/**
 * The chance they hold each kind: what's left unseen, or the card it knows they hold. `read`:
 * people mostly keep the higher card, so what they kept is likely no lower than what they played.
 */
function odds(view, hand, read) {
  if (view.known) return Object.fromEntries(KINDS.map((k) => [k, k === kindOf(view.known) ? 1 : 0]));
  const left = { ...COUNTS };
  for (const c of [...hand, ...view.played[0], ...view.played[1], ...view.faceUp]) left[kindOf(c)]--;
  const theirs = view.played[1 - view.you];
  const last = read && theirs.length ? rankOf(theirs[theirs.length - 1]) : 0;
  const w = (k) => Math.max(0, left[k]) * (KINDS.indexOf(k) + 1 >= last ? 1 : READ);
  const total = KINDS.reduce((t, k) => t + w(k), 0) || 1;
  return Object.fromEntries(KINDS.map((k) => [k, w(k) / total]));
}

export function palaceLettersBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.hand || view.hand.length < 2 || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.n });
  const hand = view.hand;
  const safe = view.safe[1 - view.you];
  let legal = hand.filter((c) => kindOf(c) !== 'princess');
  if (mustDuchess(hand)) legal = hand.filter((c) => kindOf(c) === 'duchess');
  if (!legal.length) legal = hand.slice(0, 1);
  const p = odds(view, hand, level === 'hard');
  // The likeliest card (Hard, on a tie: the higher, as people keep their higher card).
  const guessOf = () => {
    const kinds = KINDS.filter((k) => k !== 'guard' && p[k] > 0);
    if (level === 'easy' || !kinds.length) return kinds.length ? kinds[Math.floor(rng() * kinds.length)] : 'princess';
    const top = Math.max(...kinds.map((k) => p[k]));
    const best = kinds.filter((k) => p[k] >= top - 1e-9);
    return level === 'hard' ? best[best.length - 1] : best[Math.floor(rng() * best.length)];
  };
  const move = (card) => {
    const k = kindOf(card);
    if (k === 'guard') return { type: 'play', card, guess: guessOf() };
    // The Wizard at them, unless they're under the Healer (then it has to be itself).
    if (k === 'wizard') return { type: 'play', card, target: safe ? 'me' : 'them' };
    return { type: 'play', card };
  };
  if (legal.length === 1) return say(move(legal[0]));

  const sorted = legal.slice().sort((a, b) => rankOf(a) - rankOf(b));
  const find = (kind) => legal.find((x) => kindOf(x) === kind);
  const other = (x) => hand.find((y) => y !== x) || x;
  if (level !== 'easy') {
    // What it knows of yours makes some plays a sure thing.
    const k = view.known && !safe ? kindOf(view.known) : null;
    if (k && k !== 'guard' && find('guard')) return say(move(find('guard')));
    if (k && find('duelist') && rankOf(other(find('duelist'))) > rankOf(view.known)) return say(move(find('duelist')));
    if (k === 'princess' && find('wizard')) return say(move(find('wizard')));
    if (level === 'hard' && !safe && !k) {
      // A Seer now, then the Guard next turn.
      if (find('seer') && find('guard')) return say(move(find('seer')));
      // A duel the odds favour.
      const d = find('duelist');
      if (d) {
        const r = rankOf(other(d));
        let edge = 0;
        for (const x of KINDS) edge += p[x] * Math.sign(r - (KINDS.indexOf(x) + 1));
        if (edge > DUEL) return say(move(d));
      }
      // Their Princess, likely enough, thrown away.
      if (find('wizard') && p.princess > 0.3) return say(move(find('wizard')));
    }
    // Hard: a card they've seen is the one to be rid of (not near the end, when the higher counts).
    if (level === 'hard' && view.exposed && legal.includes(view.exposed) && view.deck > 2) return say(move(view.exposed));
  }
  // Otherwise the lower card (not a Duelist with nothing to back it).
  const low = sorted[0];
  return say(move(kindOf(low) === 'duelist' && rankOf(other(low)) <= 4 && sorted[1] ? sorted[1] : low));
}
