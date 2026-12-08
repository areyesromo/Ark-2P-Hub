/**
 * The computer for Bluff Court (see `bot` in index.js). It sees its own cards, the face-up ones and
 * what each of you has claimed, and works out the chance you hold a role from the cards it hasn't seen.
 *   easy:   tells the truth, blocks only with a card it holds, and calls a bluff only when it's sure.
 *   normal: also bluffs the Banker now and then, calls a claim that's unlikely, and bluffs the Lady
 *           when the Rogue would take its last card.
 *   hard:   also believes the roles you keep claiming, picks the action worth most (an Overthrow
 *           when it can, the Rogue when you've shown no Lady), calls bluffs harder when more is at
 *           stake, and keeps the cards that back its own claims.
 */
import { ROLES, CLAIM } from './bluff-court.js';

const pace = (rng) => 1300 + rng() * 1500;
const WORTH = { banker: 5, lady: 4, rogue: 3, pirate: 2, envoy: 1 }; // which cards it'd rather keep

function choose(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

export function bluffCourtBot(view, level, rng = Math.random) {
  if (!view || view.waiting !== view.you || !['easy', 'normal', 'hard'].includes(level)) return null;
  const me = view.you;
  const o = 1 - me;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.hand + ':' + view.n + ':' + view.phase });
  const mine = view.cards[me].filter((c) => !c.up).map((c) => c.role);
  const has = (r) => mine.includes(r);
  const theirLive = view.cards[o].filter((c) => !c.up).length;
  const coins = view.coins[me];
  const theirCoins = view.coins[o];
  const hard = level === 'hard';
  const easy = level === 'easy';

  // The cards it hasn't seen: three of each role, less its own and every face-up one.
  const left = Object.fromEntries(ROLES.map((r) => [r, 3]));
  for (const r of mine) left[r]--;
  for (const cs of view.cards) for (const c of cs) if (c.up) left[c.role]--;
  const unseen = ROLES.reduce((t, r) => t + Math.max(0, left[r]), 0);
  /** The chance they hold role r (Normal and Hard lean towards a role they keep claiming). */
  const pHas = (r) => {
    const n = Math.max(0, left[r]);
    let p = n ? 1 - choose(unseen - n, theirLive) / choose(unseen, theirLive) : 0;
    if (p > 0 && !easy && view.claims[o].includes(r)) p += (1 - p) * (hard ? 0.5 : 0.25);
    return p;
  };

  if (view.phase === 'action') {
    if (coins >= 7) return say({ type: 'action', kind: 'coup' });
    const opts = [];
    if (has('banker')) opts.push('tax');
    if (has('rogue') && coins >= 3 && !(hard && pHas('lady') > 0.6)) opts.push('rogue');
    // (Not a steal they've blocked before: a Pirate against a Pirate gets nowhere.)
    const guarded = view.claims[o].includes('pirate') || view.claims[o].includes('envoy');
    if (has('pirate') && theirCoins >= 2 && !guarded && !(hard && Math.max(pHas('pirate'), pHas('envoy')) > 0.7)) opts.push('steal');
    if (hard && opts[0] === 'tax' && coins >= 3 && has('rogue') && pHas('lady') < 0.4) return say({ type: 'action', kind: 'rogue' });
    if (opts.length) return say({ type: 'action', kind: opts[0] });
    if (!easy) {
      // A bluff: the Banker, now and then (Hard: more when they've lost a card and dare not call).
      const bluff = hard ? (theirLive === 1 ? 0.6 : 0.35) : 0.3;
      if (rng() < bluff) return say({ type: 'action', kind: 'tax' });
      if (has('envoy') && rng() < 0.5) return say({ type: 'action', kind: 'exchange' });
    }
    // Aid, unless they've claimed the Banker (then Income).
    const banker = view.claims[o].includes('banker') ? 1 : easy ? 0.5 : pHas('banker');
    return say({ type: 'action', kind: banker > 0.55 ? 'income' : rng() < 0.6 ? 'aid' : 'income' });
  }

  if (view.phase === 'respond') {
    const act = view.act;
    const role = CLAIM[act.kind];
    const lastCard = mine.length === 1;
    const deadly = act.kind === 'rogue';
    // An honest block first.
    for (const b of view.blockWith) if (has(b)) return say({ type: 'respond', answer: 'block', role: b });
    if (role && view.canChallenge) {
      const p = pHas(role);
      // How sure it must be that they're lying: surer when a wrong call would cost its last card.
      let call = easy ? 0 : hard ? 0.3 : 0.2;
      if (hard && deadly) call = lastCard ? 0.55 : 0.45; // the Rogue takes a card anyway: worth a try
      if (hard && act.kind === 'tax' && view.coins[o] + 3 >= 7) call += 0.15; // about to Overthrow
      if (hard && lastCard && !deadly) call -= 0.1;
      if (p <= call) return say({ type: 'respond', answer: 'challenge' });
    }
    // A bluffed Lady, when the Rogue would take its last card (Hard: now and then otherwise too).
    if (!easy && deadly && view.blockWith.includes('lady') && (lastCard || (hard && rng() < 0.4))) {
      return say({ type: 'respond', answer: 'block', role: 'lady' });
    }
    if (hard && act.kind === 'steal' && view.blockWith.length && coins >= 2 && rng() < 0.3) {
      return say({ type: 'respond', answer: 'block', role: 'envoy' });
    }
    return say({ type: 'respond', answer: 'allow' });
  }

  if (view.phase === 'blockRespond') {
    const p = pHas(view.block.role);
    let call = easy ? 0 : hard ? 0.35 : 0.2;
    if (mine.length === 1) call -= 0.1;
    if (hard && view.act.kind === 'rogue' && theirLive === 1) call += 0.2; // it'd win the hand
    return say({ type: 'blockRespond', answer: p <= call ? 'challenge' : 'accept' });
  }

  if (view.phase === 'lose') {
    // Give up the card it values least (Hard: keep the roles it has been claiming).
    const live = view.cards[me].map((c, i) => ({ ...c, i })).filter((c) => !c.up);
    const value = (c) => WORTH[c.role] + (hard && view.claims[me].includes(c.role) ? 3 : 0) + (easy ? rng() * 4 : 0);
    live.sort((a, b) => value(a) - value(b));
    return say({ type: 'lose', i: live[0].i });
  }

  if (view.phase === 'exchange' && view.drawn) {
    const pool = [...mine, ...view.drawn];
    const order = pool.map((r, i) => ({ r, i })).sort((a, b) => WORTH[b.r] - WORTH[a.r]);
    const keep = [];
    for (const x of order) {
      // Two different roles beat two of the same.
      if (keep.length < mine.length && !(keep.length && pool[keep[0]] === x.r && order.some((y) => y.r !== x.r && !keep.includes(y.i)))) keep.push(x.i);
    }
    for (const x of order) if (keep.length < mine.length && !keep.includes(x.i)) keep.push(x.i);
    return say({ type: 'exchange', keep });
  }
  return null;
}
