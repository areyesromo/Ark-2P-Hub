/**
 * The computer teammate for Outbreak (see `bot` in index.js). It picks from the moves the view lists
 * (`actions`), in this order: cure when it can; treat where it stands when the city is in danger;
 * carry a full set of cards to a lab (building one on the way if none is near); swap cards with you
 * when you're in the same city; head for the city closest to breaking out; otherwise treat the worst
 * city near it. It throws away cards of the colour it holds fewest of.
 *   easy:   now and then wanders off to the wrong city, never swaps cards, and treats only 3-cube cities.
 *   normal: as above, with swaps.
 *   hard:   also flies to a city about to break out with a card it can spare, and when you hold
 *           more of a colour than it does, meets you to hand them over.
 */
import { CITIES, LINKS, STRAINS, DIST } from './outbreak-map.js';
import { HAND } from './outbreak.js';

const LEVELS = {
  easy: { wander: 0.3, share: false, fly: false, meet: false, treatAt: 3, team: false, labAt: 2, supply: false },
  normal: { wander: 0, share: true, fly: false, meet: false, treatAt: 2, team: false, labAt: 2, supply: false },
  hard: { wander: 0, share: true, fly: true, meet: true, treatAt: 2, team: true, labAt: 2, supply: true },
};

const strainOf = (c) => STRAINS.indexOf(CITIES[c].strain);

/** How many cards of each strain a hand holds. */
function counts(hand) {
  const n = [0, 0, 0, 0];
  for (const c of hand) n[strainOf(c)]++;
  return n;
}

/** The next city on a shortest drive from `at` to `to`. */
function hop(at, to) {
  return LINKS[at].find((n) => DIST[n][to] === DIST[at][to] - 1);
}

/** The card it can spare most: a cured strain's, else one of the strain it holds fewest of. */
function spare(view, hand, partner) {
  const n = counts(hand);
  // (Hard counts the partner's cards too: the team's colour.)
  if (partner) counts(partner).forEach((k, i) => { n[i] -= k * 0.5; });
  let best = 0;
  const worth = (c) => (view.cured[strainOf(c)] ? -1 : n[strainOf(c)]);
  hand.forEach((c, i) => { if (worth(c) < worth(hand[best])) best = i; });
  return best;
}

export function outbreakBot(view, level, rng) {
  const cfg = LEVELS[level];
  if (!cfg) return null;
  const me = view.you;
  const has = (id) => view.actions.some((a) => a.id === id);
  // (Anything it picks that isn't on the list falls back to ending its actions.)
  const say = (id) => ({ type: 'act', id: has(id) ? id : view.actions[view.actions.length - 1].id, botDelayMs: 700 });
  if (view.phase === 'discard') return view.discarder === me ? say('drop:' + spare(view, view.hands[me], cfg.team ? view.hands[1 - me] : null)) : null;
  if (view.phase !== 'act' || view.turn !== me) return null;
  const at = view.pos[me];
  const hand = view.hands[me];
  const need = view.roles[me] === 'scientist' ? 4 : 5;
  const mine = counts(hand);
  const theirs = counts(view.hands[1 - me]);
  const medic = view.roles[me] === 'medic';

  // 1. Cure.
  for (let k = 0; k < 4; k++) if (has('cure:' + k)) return say('cure:' + k);

  // 2. Treat here when the city is in danger (any cube for the Medic, who clears them all at once).
  const here = view.cubes[at];
  const worst = here.indexOf(Math.max(...here));
  if (here[worst] >= cfg.treatAt || (here[worst] && (medic || view.cured[worst]))) return say('treat:' + worst);

  if (cfg.wander && rng() < cfg.wander) {
    const drives = view.actions.filter((a) => a.id.startsWith('drive:'));
    return say(drives[Math.floor(rng() * drives.length)].id);
  }

  // 3. A full set: take it to a lab (or build one here if there's none near).
  const ready = [0, 1, 2, 3].find((k) => !view.cured[k] && mine[k] >= need);
  if (ready !== undefined) {
    const lab = view.labs.reduce((a, l) => (DIST[at][l] < DIST[at][a] ? l : a), view.labs[0]);
    const spareHere = hand.includes(at) && (strainOf(at) !== ready || mine[ready] > need);
    if (DIST[at][lab] > cfg.labAt && spareHere && has('lab')) return say('lab');
    if (view.labs.includes(at)) return say('pass'); // (can't happen: the cure would have come first)
    // Hard flies straight to a far lab with a card it can spare.
    if (cfg.fly && DIST[at][lab] >= 2) {
      const extra = (c) => strainOf(c) !== ready || mine[ready] > need;
      const to = view.labs.find((l) => hand.includes(l) && extra(l));
      if (to !== undefined && has('fly:' + to)) return say('fly:' + to);
      if (hand.includes(at) && extra(at) && has('charter:' + lab)) return say('charter:' + lab);
    }
    return say('drive:' + hop(at, lab));
  }

  // 4. Swap cards with the partner standing here: the card goes to whoever collects its colour.
  if (cfg.share && view.pos[1 - me] === at) {
    const k = strainOf(at);
    if (!view.cured[k]) {
      if (has('give') && theirs[k] > mine[k]) return say('give');
      if (has('take') && mine[k] >= theirs[k] && hand.length < HAND) return say('take');
    }
  }

  // 5. Head for the city nearest to breaking out (3 cubes), or else the most cubes, close by.
  const danger = (c) => Math.max(...view.cubes[c]);
  let target = null;
  let best = -Infinity;
  for (let c = 0; c < CITIES.length; c++) {
    const d = danger(c);
    if (!d) continue;
    // (Hard also minds a strain running short of cubes: where it runs out, the game is lost.)
    const k = view.cubes[c].indexOf(Math.max(...view.cubes[c]));
    const score = d * d * 3 - DIST[at][c] * 2 + (cfg.supply && view.supply[k] < 7 ? (7 - view.supply[k]) * 2 : 0);
    if (score > best) { best = score; target = c; }
  }
  // Hard: hand over a colour the partner is collecting by going to meet them.
  if (cfg.meet) {
    const k = [0, 1, 2, 3].find((s) => !view.cured[s] && theirs[s] >= need - 2 && hand.includes(view.pos[1 - me]) && strainOf(view.pos[1 - me]) === s && theirs[s] > mine[s]);
    if (k !== undefined && DIST[at][view.pos[1 - me]] <= view.left - 1 && (target === null || danger(target) < 3)) {
      return say('drive:' + hop(at, view.pos[1 - me]));
    }
  }
  if (target !== null && target !== at) {
    // Hard flies there with a card it can spare when the drive is long.
    if (cfg.fly && danger(target) >= 3 && DIST[at][target] > view.left - 1) {
      const n = counts(hand);
      if (hand.includes(target) && !(n[strainOf(target)] >= need - 1)) return say('fly:' + target);
    }
    const lab = view.labs.includes(at) && view.labs.find((l) => DIST[l][target] < DIST[at][target] - 1);
    if (lab !== undefined && lab !== false && has('shuttle:' + lab)) return say('shuttle:' + lab);
    return say('drive:' + hop(at, target));
  }
  if (here[worst]) return say('treat:' + worst);
  return say('pass');
}
