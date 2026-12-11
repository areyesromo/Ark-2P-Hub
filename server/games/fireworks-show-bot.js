/**
 * The computer teammate for Fireworks Show (see `bot` in index.js). It plays a card only when it
 * has worked out that the card fits (from your hints, and on Hard from counting every card it can
 * see), hints you towards cards that fit, warns you off throwing away the last copy of a card, and
 * otherwise throws away its oldest card nobody's told it about. You can play with it the same way:
 * hint it until it knows a card fits, and it will play it.
 *   easy:   now and then forgets to hint, plays a hunch, and never warns you;
 *   normal: careful, but doesn't count the cards it can see;
 *   hard:   counts every card, and takes a sure-enough chance near the end.
 */
import { COPIES, MAX_HINTS } from './fireworks-show.js';

const LEVELS = {
  easy: { count: false, saves: false, focus: false, forget: true, lazy: 0.3, hunch: 0.55 },
  normal: { count: false, saves: true, focus: true, forget: false, lazy: 0, hunch: 1 },
  hard: { count: true, saves: true, focus: true, forget: false, lazy: 0, hunch: 0.8 },
};

/** How many of each card are still unseen by `me`: not on a firework, not thrown away, not in the visible hand. */
function unseenCounts(view, visible) {
  const left = {};
  for (const c of view.colours) COPIES.forEach((k, i) => { left[c + (i + 1)] = k; });
  for (const c of view.colours) for (let v = 1; v <= view.fireworks[c]; v++) left[c + v]--;
  for (const d of view.discards) left[d.c + d.v]--;
  for (const d of visible || []) left[d.c + d.v]--;
  return left;
}

/** Every (colour, number) a card could be, given what its owner knows (weighted by copies left). */
function possible(view, k, left) {
  const out = [];
  for (const c of view.colours) {
    if (k.c && k.c !== c) continue;
    if (k.nc.includes(c)) continue;
    for (let v = 1; v <= 5; v++) {
      if (k.v && k.v !== v) continue;
      if (k.nv.includes(v)) continue;
      const n = left ? left[c + v] : COPIES[v - 1];
      if (n > 0) out.push({ c, v, n });
    }
  }
  return out;
}

const fits = (view, c, v) => view.fireworks[c] === v - 1;
/** Already up, or can never go up (every copy of a lower number is gone). */
function dead(view, c, v) {
  if (view.fireworks[c] >= v) return true;
  for (let w = view.fireworks[c] + 1; w < v; w++) if (view.discards.filter((d) => d.c === c && d.v === w).length >= COPIES[w - 1]) return true;
  return false;
}
/** The last copy of a card the show still needs. */
function critical(view, c, v) {
  if (dead(view, c, v)) return false;
  return view.discards.filter((d) => d.c === c && d.v === v).length === COPIES[v - 1] - 1;
}

function chance(options, test) {
  const total = options.reduce((t, o) => t + o.n, 0);
  return total ? options.filter((o) => test(o.c, o.v)).reduce((t, o) => t + o.n, 0) / total : 0;
}

/** The card a player throws away: one known to be useless, else the oldest nobody's hinted. */
function chopOf(view, knows, left) {
  const useless = knows.findIndex((k) => chance(possible(view, k, left), (c, v) => dead(view, c, v)) === 1);
  if (useless !== -1) return useless;
  const fresh = knows.findIndex((k) => !k.c && !k.v);
  return fresh === -1 ? 0 : fresh;
}

/** How good a hint is for the partner: cards it lets them play, cards it saves, new facts about useful cards. */
function rateHint(view, kind, value, cfg) {
  const hand = view.partner;
  const touched = hand.map((c) => (kind === 'colour' ? c.c === value : c.v === value));
  if (!touched.some(Boolean)) return -Infinity;
  const before = view.known[1 - view.you];
  const after = before.map((k, i) => {
    const n = { c: k.c, v: k.v, nc: k.nc.slice(), nv: k.nv.slice() };
    if (touched[i]) { if (kind === 'colour') n.c = value; else n.v = value; }
    else if (kind === 'colour') n.nc.push(value);
    else n.nv.push(value);
    return n;
  });
  let score = 0;
  hand.forEach((card, i) => {
    // (What the partner can prove about this card, from the hints alone.)
    const was = chance(possible(view, before[i], null), (c, v) => fits(view, c, v));
    const now = chance(possible(view, after[i], null), (c, v) => fits(view, c, v));
    const playable = fits(view, card.c, card.v);
    if (now === 1 && was < 1) score += playable ? 10 : -50; // (a hint that makes a wrong card look sure is a disaster)
    if (touched[i] && playable && now < 1) score += 3;
    if (touched[i] && !playable && !dead(view, card.c, card.v)) score += 0.5;
    if (touched[i] && dead(view, card.c, card.v) && now < 1) score -= 1;
  });
  // (A hint on one card reads as "play this": don't give one on a card that doesn't fit, unless it's a 5.)
  const ones = touched.filter(Boolean).length;
  if (cfg.focus && ones === 1 && !(kind === 'value' && value === 5)) {
    const i = touched.indexOf(true);
    const looks = chance(possible(view, after[i], null), (c, v) => fits(view, c, v));
    if (!fits(view, hand[i].c, hand[i].v) && looks > 0) return -Infinity;
    if (fits(view, hand[i].c, hand[i].v)) score += 7;
  }
  if (cfg.saves) {
    const chop = chopOf(view, before, null);
    const c = hand[chop];
    if (touched[chop] && (critical(view, c.c, c.v) || c.v === 5) && !fits(view, c.c, c.v)) score += 8;
  }
  return score;
}

export function fireworksShowBot(view, level, rng = Math.random) {
  const cfg = LEVELS[level];
  if (!cfg || !view || view.phase !== 'play' || view.turn !== view.you) return null;
  const botFor = 'm' + view.moveNo;
  const delay = () => 1400 + rng() * 1200;
  const say = (m) => Object.assign(m, { botDelayMs: delay(), botFor });
  const mine = view.known[view.you];
  const left = cfg.count ? unseenCounts(view, view.partner) : null;
  // (Easy forgets what it was told a card isn't.)
  const options = mine.map((k) => possible(view, cfg.forget ? { c: k.c, v: k.v, nc: [], nv: [] } : k, left));

  // 1a. A hint on just one of its cards (not a 5): its teammate means "play this".
  const last = view.last;
  if (cfg.focus && last && last.type === 'hint' && last.by !== view.you && last.touched.length === 1 && !(last.kind === 'value' && last.value === 5)) {
    const i = last.touched[0];
    if (i < options.length && chance(options[i], (c, v) => fits(view, c, v)) > 0) return say({ type: 'play', index: i });
  }

  // 1. A card it knows fits.
  let best = -1;
  let bestP = 0;
  options.forEach((o, i) => {
    const p = chance(o, (c, v) => fits(view, c, v));
    if (p > bestP || (p === bestP && best !== -1 && Math.min(...o.map((x) => x.v)) < Math.min(...options[best].map((x) => x.v)))) { best = i; bestP = p; }
  });
  if (bestP === 1) return say({ type: 'play', index: best });

  // 2. A hint that helps (Easy sometimes doesn't bother).
  if (view.hints > 0 && rng() >= cfg.lazy) {
    let hint = null;
    let rate = 0.99;
    for (const c of view.colours) { const r = rateHint(view, 'colour', c, cfg); if (r > rate) { rate = r; hint = { kind: 'colour', value: c }; } }
    for (let v = 1; v <= 5; v++) { const r = rateHint(view, 'value', v, cfg); if (r > rate) { rate = r; hint = { kind: 'value', value: v }; } }
    if (hint && (rate >= 3 || view.hints >= MAX_HINTS - 1)) return say({ type: 'hint', ...hint });
  }

  // 3. A good hunch (Hard only with fuses to spare, near the end).
  const lateEnough = level !== 'hard' || view.deckLeft <= 6;
  if (bestP >= cfg.hunch && view.fuses >= 2 && lateEnough) return say({ type: 'play', index: best });

  // 4. Throw one away for a 💡.
  if (view.hints < MAX_HINTS) return say({ type: 'discard', index: chopOf(view, mine, left) });

  // 5. Hints full and nothing better: any hint that touches something.
  for (let v = 1; v <= 5; v++) if (view.partner.some((c) => c.v === v)) return say({ type: 'hint', kind: 'value', value: v });
  return null;
}
