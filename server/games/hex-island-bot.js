/**
 * The computer opponent for Hex Island (see `bot` in index.js). It picks from the moves the view
 * lists (`actions`):
 *   easy:   sets out on good numbers, builds whatever it can pay for, and trades 4 for 1 only when
 *           it holds a lot.
 *   normal: also picks corners with a spread of resources, saves for its next village or town,
 *           builds roads towards the best open corner and trades for what it's short of.
 *   hard:   sets out on the very best corners, heads for corners a little further off, leans
 *           towards towns, plays its Knights to free its own lands and win the most Knights, builds
 *           on for the longest road, buys scrolls once its towns are going, and spends down before
 *           ending a turn holding more than 7 (the bandit).
 */
import { GEO, PIPS, RES } from './hex-island-board.js';
import { COSTS } from './hex-island.js';

const thinkMs = { easy: 1300, normal: 1000, hard: 800 };

const pips = (view, h) => (h === view.bandit ? 0 : PIPS[view.nums[h]] || 0);

/** A corner a village may go on: empty, and nothing on a corner next to it. */
function open(view, v) {
  return !view.buildings[v] && GEO.verts[v].adj.every((u) => !view.buildings[u]);
}

/** How good a corner looks to this player: its dots, and (not easy) a spread of kinds. */
function spotValue(view, v, me, level) {
  const held = new Set();
  for (const [u, b] of Object.entries(view.buildings)) {
    if (b.slot === me) for (const h of GEO.verts[u].hexes) if (view.lands[h] !== 'desert') held.add(view.lands[h]);
  }
  let val = 0;
  const kinds = new Set();
  for (const h of GEO.verts[v].hexes) {
    const land = view.lands[h];
    if (land === 'desert') continue;
    let p = PIPS[view.nums[h]] || 0;
    if (h === view.bandit) p *= 0.5;
    val += p;
    if (level !== 'easy') {
      if (!kinds.has(land) && !held.has(land)) val += 1.5;
      kinds.add(land);
    }
  }
  return val;
}

/** From this player's network, the open corners it could reach and the first road towards each. */
function reach(view, me) {
  const dist = new Map();
  const first = new Map();
  const queue = [];
  const start = new Set();
  for (const [e, s] of Object.entries(view.roads)) {
    if (s !== me) continue;
    start.add(GEO.edges[e].a);
    start.add(GEO.edges[e].b);
  }
  for (const [v, b] of Object.entries(view.buildings)) if (b.slot === me) start.add(Number(v));
  for (const v of start) {
    const b = view.buildings[v];
    if (b && b.slot !== me) continue;
    dist.set(v, 0);
    queue.push(v);
  }
  while (queue.length) {
    const v = queue.shift();
    const d = dist.get(v);
    if (d >= 4) continue;
    const b = view.buildings[v];
    if (d > 0 && b && b.slot !== me) continue;
    for (const e of GEO.verts[v].edges) {
      if (view.roads[e] !== undefined) continue;
      const ed = GEO.edges[e];
      const u = ed.a === v ? ed.b : ed.a;
      if (dist.has(u)) continue;
      dist.set(u, d + 1);
      first.set(u, d === 0 ? e : first.get(v));
      queue.push(u);
    }
  }
  return { dist, first };
}

/** The best open corner to head for, and the road to build first (null if it's already reached). */
function target(view, me, level) {
  const { dist, first } = reach(view, me);
  let best = null;
  for (const [v, d] of dist) {
    if (!open(view, v)) continue;
    const score = spotValue(view, v, me, level) / (1 + d * (level === 'hard' ? 0.7 : 1));
    if (!best || score > best.score) best = { v, d, road: d > 0 ? first.get(v) : null, score };
  }
  return best;
}

function missing(hand, cost) {
  const out = {};
  for (const [r, n] of Object.entries(cost)) if ((hand[r] || 0) < n) out[r] = n - (hand[r] || 0);
  return out;
}

const total = (hand) => RES.reduce((a, r) => a + (hand[r] || 0), 0);

export function hexIslandBot(view, level, rng = Math.random) {
  if (!view || !thinkMs[level] || view.phase === 'over' || view.turn !== view.you || !view.actions || !view.actions.length) return null;
  const me = view.you;
  const acts = view.actions;
  const ids = new Set(acts.map((a) => a.id));
  const go = (id) => ({ type: 'act', id, botDelayMs: thinkMs[level] });
  const of = (kind) => acts.filter((a) => a.id.startsWith(kind + ':')).map((a) => Number(a.id.split(':')[1]));
  const hand = view.hand || {};

  if (view.phase === 'settle') {
    if (view.placing === 'village') {
      const spots = of('village');
      const scored = spots.map((v) => ({ v, s: spotValue(view, v, me, level) + rng() * { easy: 8, normal: 3, hard: 0 }[level] }));
      scored.sort((a, b) => b.s - a.s);
      return go('village:' + scored[0].v);
    }
    // The road: towards the best open corner two steps away.
    const roads = of('road');
    if (level === 'easy') return go('road:' + roads[Math.floor(rng() * roads.length)]);
    let best = roads[0];
    let bestV = -1;
    for (const e of roads) {
      const ed = GEO.edges[e];
      const far = view.buildings[ed.a] ? ed.b : ed.a;
      for (const u of GEO.verts[far].adj) {
        if (!open(view, u)) continue;
        const val = spotValue(view, u, me, level);
        if (val > bestV) { bestV = val; best = e; }
      }
    }
    return go('road:' + best);
  }

  // The bandit: onto the other player's best land, never its own.
  const banditSpot = () => {
    let best = null;
    let bestS = -Infinity;
    view.lands.forEach((l, h) => {
      if (h === view.bandit) return;
      let s = level === 'easy' ? rng() : 0;
      for (const v of GEO.hexes[h].corners) {
        const b = view.buildings[v];
        if (b) s += (b.slot === me ? -1.5 : 1) * (b.town ? 2 : 1) * (PIPS[view.nums[h]] || 0);
      }
      if (s > bestS) { bestS = s; best = h; }
    });
    return best;
  };
  const banditOnMine = GEO.hexes[view.bandit].corners.some((v) => view.buildings[v] && view.buildings[v].slot === me);

  if (view.phase === 'roll') {
    if (ids.has('play:knight') && level !== 'easy' && (banditOnMine || (level === 'hard' && view.knights[me] >= view.knights[1 - me] && view.knights[me] >= 1))) return go('play:knight');
    return go('roll');
  }
  if (view.phase === 'bandit') return go('bandit:' + banditSpot());

  const tgt = target(view, me, level);
  const villages = Object.values(view.buildings).filter((b) => b.slot === me && !b.town).length;
  // What it's saving for: whichever of a town, a village (or the road towards one) is fewest
  // cards away (hard counts a town's double harvest as worth a card).
  const options = [];
  if (villages > 0) options.push({ cost: COSTS.town, bias: level === 'hard' ? -1 : 0 });
  if (tgt && tgt.d === 0) options.push({ cost: COSTS.village, bias: -0.5 });
  else if (tgt) options.push({ cost: COSTS.road, bias: 0.5 });
  options.forEach((o) => { o.away = total(missing(hand, o.cost)) + o.bias; });
  options.sort((a, b) => a.away - b.away);
  const goal = options.length ? options[0].cost : COSTS.scroll;
  const short = missing(hand, goal);

  if (view.phase === 'roads') {
    const roads = of('road');
    if (tgt && tgt.road !== null && roads.includes(tgt.road)) return go('road:' + tgt.road);
    return roads.length ? go('road:' + roads[0]) : go('done');
  }
  if (view.phase === 'harvest') {
    const need = Object.keys(short)[0] || RES.slice().sort((a, b) => (hand[a] || 0) - (hand[b] || 0))[0];
    return go('take:' + need);
  }
  if (view.phase === 'market') {
    // It can't see their hand: take the kind the other player's buildings make most of.
    const make = {};
    for (const [v, b] of Object.entries(view.buildings)) {
      if (b.slot === me) continue;
      for (const h of GEO.verts[v].hexes) if (view.lands[h] !== 'desert') make[view.lands[h]] = (make[view.lands[h]] || 0) + pips(view, h) * (b.town ? 2 : 1);
    }
    const kind = RES.slice().sort((a, b) => (make[b] || 0) - (make[a] || 0))[0];
    return go('corner:' + kind);
  }

  // Building: towns first, then villages on the best corner, then roads towards one.
  const towns = of('town');
  if (towns.length) {
    const best = towns.sort((a, b) => spotValue(view, b, me, 'normal') - spotValue(view, a, me, 'normal'))[0];
    return go('town:' + best);
  }
  const vs = of('village');
  if (vs.length) return go('village:' + vs.sort((a, b) => spotValue(view, b, me, level) - spotValue(view, a, me, level))[0]);

  // Scrolls: hard plays Knights for the bandit or the army, and the others when they help.
  if (level !== 'easy') {
    if (ids.has('play:knight') && (banditOnMine || level === 'hard')) return go('play:knight');
    if (ids.has('play:roads') && tgt && tgt.road !== null) return go('play:roads');
    if (ids.has('play:harvest')) return go('play:harvest');
    if (ids.has('play:market') && view.cardCounts[1 - me] >= 4) return go('play:market');
  } else if (ids.has('play:knight') && banditOnMine) {
    return go('play:knight');
  }

  const wantRoad = tgt && tgt.road !== null && ids.has('road:' + tgt.road);
  // Easy builds any road it can; the others only towards their next village, and only when the
  // road doesn't eat what the next town needs.
  if (level === 'easy') {
    const roads = of('road');
    if (roads.length && rng() < 0.6) return go('road:' + roads[Math.floor(rng() * roads.length)]);
  } else if (wantRoad && (goal === COSTS.road || goal === COSTS.village || (level === 'hard' && view.roadLengths[me] >= 4 && view.longest !== me))) {
    return go('road:' + tgt.road);
  }

  // Trading with the bank, for what the next build is short of, from what it has spare.
  const spare = (r) => (hand[r] || 0) - (goal[r] || 0);
  for (const need of Object.keys(short)) {
    if (level === 'easy' && total(hand) < 10) break;
    const trades = acts.filter((a) => a.id.startsWith('trade:') && a.id.endsWith(':' + need) && spare(a.id.split(':')[1]) >= a.rate);
    if (trades.length) {
      trades.sort((a, b) => a.rate - b.rate || spare(b.id.split(':')[1]) - spare(a.id.split(':')[1]));
      return go(trades[0].id);
    }
  }

  // Scrolls with what's left over, when it's not saving for something close.
  if (ids.has('buy')) {
    const close = total(short) <= 1;
    const myTowns = Object.values(view.buildings).filter((b) => b.slot === me && b.town).length;
    const buyNow = level === 'hard' ? total(hand) > 7 || (!close && (myTowns >= 2 || !tgt))
      : level === 'normal' ? !close && total(hand) >= 5
      : rng() < 0.3;
    if (buyNow) return go('buy');
  }

  // Holding more than 7 invites the bandit: hard spends down first.
  if (level === 'hard' && total(hand) > 7) {
    const roads = of('road');
    if (roads.length) return go('road:' + (wantRoad ? tgt.road : roads[0]));
    if (ids.has('buy')) return go('buy');
  }
  return go('end');
}
