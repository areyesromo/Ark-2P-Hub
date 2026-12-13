/**
 * The computer opponent for Hex Island Duel (see `bot` in index.js). It picks from the moves the
 * view lists (`actions`), scoring each:
 *   easy:   builds what it can pay for (towns and villages first, then whatever's cheapest in the
 *           market), picks the resource it has least of, and only trades with the bank when stuck.
 *   normal: also works towards the next village or town: it picks and trades for what that's short
 *           of, builds a road ahead of a village, and buys points and boosters.
 *   hard:   picks the resource that lets it build the most, rates a Chapel, Library or Guildhall (a
 *           point for three resources) above a village, plays the banners (it buys the heroes or
 *           trade halls that take a banner from you, or keep you from taking one), gets a Market
 *           early, and spends down before it ends its turn when it holds more than 7 (the bandits).
 */
import { CARDS, COSTS, BANNER_MIN } from './hex-island-duel.js';

const thinkMs = { easy: 1300, normal: 1000, hard: 800 };

export function hexIslandDuelBot(view, level) {
  if (!view || !thinkMs[level] || view.phase === 'over' || view.turn !== view.you || !view.actions || !view.actions.length) return null;
  const me = view.you;
  const mine = view.realms[me];
  const theirs = view.realms[1 - me];
  const acts = view.actions;
  const pick = (a) => ({ type: 'act', id: a.id, botDelayMs: thinkMs[level] });
  const find = (id) => acts.find((a) => a.id === id);

  if (view.phase === 'roll') return pick(acts[0]);

  // What it's saving for next, and what's missing for it.
  const want = goal(view, me);
  const short = want ? missing(mine.held, want.cost) : {};

  // The free pick: easy takes what it has least of; normal what its next build is short of; hard
  // what lets it build the most valuable thing (trying each).
  if (view.phase === 'pick') {
    const picks = acts.filter((a) => a.id.startsWith('pick:'));
    if (level === 'easy') return pick(picks.slice().sort((a, b) => mine.held[a.res] - mine.held[b.res])[0]);
    if (level === 'hard') {
      let top = picks[0];
      let topV = -1;
      for (const a of picks) {
        const v = bestBuild(view, me, { ...mine.held, [a.res]: mine.held[a.res] + 1 }) * 10 + (short[a.res] ? 5 : 0) - mine.held[a.res];
        if (v > topV) {
          top = a;
          topV = v;
        }
      }
      return pick(top);
    }
    return pick(picks.find((a) => short[a.res]) || picks.slice().sort((a, b) => mine.held[a.res] - mine.held[b.res])[0]);
  }

  // Halfway through a bank trade: take what it's shortest of (or anything it has room for).
  if (view.trading) {
    const gets = acts.filter((a) => a.id.startsWith('get:'));
    const need = gets.find((a) => short[a.res]) || gets.find((a) => a.res !== view.trading);
    return pick(need || find('cancel'));
  }

  let best = null;
  let bestScore = 0;
  for (const a of acts) {
    const s = score(a, view, me, level, want, short, theirs);
    if (s > bestScore) {
      best = a;
      bestScore = s;
    }
  }
  if (best) return pick(best);
  return pick(find('end'));
}

/** How much it wants move `a` (0: not at all). */
function score(a, view, me, level, want, short, theirs) {
  const [what, arg] = a.id.split(':');
  const mine = view.realms[me];
  const held = Object.values(mine.held).reduce((x, y) => x + y, 0);
  if (what === 'town') return 100;
  if (what === 'village') return 95;
  if (what === 'end') return 1;
  if (what === 'road') return want && want.kind === 'village' && level !== 'easy' ? 70 : 20;
  if (what === 'buy') {
    const c = CARDS[a.card];
    // (don't spend what the next village or town needs on a card that scores nothing, unless it's hard and flush)
    const clashes = want && Object.keys(c.cost).some((r) => (want.cost[r] || 0) > 0 && mine.held[r] - c.cost[r] < want.cost[r]);
    if (level === 'easy') return 30 - Object.values(c.cost).reduce((x, y) => x + y, 0); // (cheapest first)
    let v = 0;
    // (a point for three resources: hard sees that's cheaper than a village)
    if (c.pts) v = level === 'hard' ? 97 : 80;
    else if (c.boost) v = boostValue(view, me, c.boost);
    else if (c.market) v = level === 'hard' ? 55 : 35;
    else if (c.strength || c.trade) v = 25;
    if (level === 'hard') {
      v = Math.max(v, bannerValue(view, me, c, theirs));
      if (held > 7 && !view.realms[me].villages.some((vl) => vl.slots.some((k) => k && CARDS[k].watch))) v += 15;
      if (c.watch && held > 6) v = Math.max(v, 45);
    }
    return clashes && v < 80 && !(level === 'hard' && held > 7) ? Math.min(v, 12) : v;
  }
  if (what === 'give') {
    if (!want) return 0;
    // (easy only trades when it's stuck: a pile of one thing and nothing else it can do)
    if (level === 'easy') return view.actions.every((x) => /^(give|end)/.test(x.id)) && mine.held[arg] >= a.rate + 1 && !want.cost[arg] ? 5 : 0;
    const res = arg;
    const keep = (want.cost[res] || 0) + a.rate;
    const needs = Object.keys(short).length > 0;
    // A trade that turns spare into something it's short of.
    if (needs && mine.held[res] >= keep && !short[res]) return 60;
    if (level === 'hard' && held > 7 && needs && mine.held[res] >= a.rate && !short[res]) return 50;
    return 0;
  }
  return 0;
}

/** The next big build: a town if it has a village to upgrade, else a village (with its road). */
function goal(view, me) {
  const r = view.realms[me];
  const villageCost = r.roads > 0 ? COSTS.village : addCost(COSTS.village, COSTS.road);
  const canTown = r.villages.some((v) => !v.town);
  const options = [];
  if (canTown) options.push({ kind: 'town', cost: COSTS.town });
  if (r.villages.length < 6) options.push({ kind: 'village', cost: villageCost });
  if (!options.length) return null;
  // The one it's closest to.
  options.sort((a, b) => sum(missing(r.held, a.cost)) - sum(missing(r.held, b.cost)));
  return options[0];
}

/** For hard's pick: the best it could build holding `held` (100 town, 97 a point card, 95 village, 0 nothing). */
function bestBuild(view, me, held) {
  const r = view.realms[me];
  const can = (cost) => Object.entries(cost).every(([res, n]) => (held[res] || 0) >= n);
  const free = r.villages.some((v) => v.slots.includes(null));
  if (r.villages.some((v) => !v.town) && can(COSTS.town)) return 100;
  if (free && view.market.some((k) => CARDS[k].pts && can(CARDS[k].cost))) return 97;
  if (r.roads > 0 && can(COSTS.village)) return 95;
  if (free && view.market.some((k) => (CARDS[k].strength || CARDS[k].trade) && can(CARDS[k].cost))) return 60;
  if (r.roads === 0 && can(COSTS.road)) return 40;
  return 0;
}

function boostValue(view, me, res) {
  // Worth it with two or more lands of that kind.
  const lands = view.realms[me].villages.flatMap((v) => v.lands).filter((l) => l.res === res).length;
  return lands >= 2 ? 45 : 15;
}

/** For hard: what a hero or trade hall is worth for the banners. */
function bannerValue(view, me, c, theirs) {
  let v = 0;
  for (const [banner, key] of [['strength', 'strength'], ['trade', 'trade']]) {
    if (!c[key]) continue;
    const mineNow = view.realms[me][key];
    const after = mineNow + c[key];
    const holder = view.banners[banner];
    const theirsNow = theirs[key];
    if (holder !== me && after >= BANNER_MIN && after > theirsNow) v = Math.max(v, 85); // (takes it: a point, and one off them)
    else if (holder === me && theirsNow >= mineNow - 1) v = Math.max(v, 50); // (keeps it out of reach)
    else if (holder !== me && after >= BANNER_MIN - 1) v = Math.max(v, 40);
  }
  return v;
}

function missing(held, cost) {
  const out = {};
  for (const [res, n] of Object.entries(cost)) if ((held[res] || 0) < n) out[res] = n - (held[res] || 0);
  return out;
}

function addCost(a, b) {
  const out = { ...a };
  for (const [res, n] of Object.entries(b)) out[res] = (out[res] || 0) + n;
  return out;
}

function sum(o) {
  return Object.values(o).reduce((a, b) => a + b, 0);
}

