/**
 * The computer opponent for Property Tycoon (see `bot` in index.js). It picks from the moves the
 * view lists (`actions`):
 *   easy:   buys about half of what it lands on, builds now and then, never buys out, and rolls its way out
 *           of Jail.
 *   normal: buys while it keeps 200 back, buys out a set's last street with 300 to spare, builds
 *           evenly on its sets keeping 300 back, and pays its way out of Jail early in the game.
 *   hard:   always buys a street that finishes a set (its own or yours), buys out as soon as it can
 *           spare it, builds to three houses on
 *           its best set first, keeps back half what your houses could charge it on the next roll,
 *           stays in Jail once your board gets dangerous, and pays off mortgages when it can spare it.
 * In debt they all mortgage what they need least first and sell houses only when they must.
 */
import { SPACES, GROUPS, SETS, OWNABLE, JAIL_FINE } from './property-tycoon-board.js';

const thinkMs = { easy: 1100, normal: 900, hard: 700 };

/** The most the other player could charge on the next roll (houses and sets), from where it stands. */
function danger(view, me) {
  let worst = 0;
  for (let n = 2; n <= 12; n++) {
    const i = (view.pos[me] + n) % 40;
    const sp = SPACES[i];
    if (view.owner[i] !== 1 - me || view.mortgaged[i] || sp.kind !== 'street') continue;
    const h = view.houses[i];
    const full = SETS[sp.group].every((j) => view.owner[j] === 1 - me);
    worst = Math.max(worst, h ? sp.rent[h] : sp.rent[0] * (full ? 2 : 1));
  }
  return worst;
}

/** Whether buying space i would finish a set for this player (or stop the other finishing it). */
function setStake(view, me, i) {
  const sp = SPACES[i];
  if (sp.kind !== 'street') return { mine: false, theirs: false };
  const others = SETS[sp.group].filter((j) => j !== i);
  return {
    mine: others.every((j) => view.owner[j] === me),
    theirs: others.every((j) => view.owner[j] === 1 - me),
  };
}

export function propertyTycoonBot(view, level, rng = Math.random) {
  if (!view || !thinkMs[level] || view.phase === 'over' || view.turn !== view.you || !view.actions || !view.actions.length) return null;
  const me = view.you;
  const acts = view.actions;
  const ids = new Set(acts.map((a) => a.id));
  const go = (id) => ({ type: 'act', id, botDelayMs: thinkMs[level] });
  const of = (kind) => acts.filter((a) => a.id.startsWith(kind + ':')).map((a) => Number(a.id.split(':')[1]));
  const cash = view.cash[me];
  const unowned = OWNABLE.filter((i) => view.owner[i] === null).length;
  const reserve = level === 'hard' ? Math.min(250, Math.max(50, danger(view, me) / 2)) : level === 'normal' ? 300 : 50;

  // In debt: mortgage what matters least (not part of a set it holds), then sell houses, cheapest first.
  if (view.phase === 'debt') {
    const ms = of('mortgage').sort((a, b) => {
      const sa = SPACES[a].kind === 'street' && SETS[SPACES[a].group].every((j) => view.owner[j] === me) ? 1 : 0;
      const sb = SPACES[b].kind === 'street' && SETS[SPACES[b].group].every((j) => view.owner[j] === me) ? 1 : 0;
      return sa - sb || SPACES[a].price - SPACES[b].price;
    });
    const loose = ms.find((i) => !(SPACES[i].kind === 'street' && SETS[SPACES[i].group].every((j) => view.owner[j] === me)));
    if (loose !== undefined) return go('mortgage:' + loose);
    const sells = of('sell').sort((a, b) => GROUPS[SPACES[a].group].house - GROUPS[SPACES[b].group].house);
    if (sells.length) return go('sell:' + sells[0]);
    return go(ms.length ? 'mortgage:' + ms[0] : acts[0].id);
  }

  if (view.phase === 'buy') {
    const i = view.pos[me];
    const price = SPACES[i].price;
    if (!ids.has('buy')) {
      // Hard mortgages something loose to afford a set-finisher.
      const stake = setStake(view, me, i);
      if (level === 'hard' && (stake.mine || stake.theirs)) {
        const loose = of('mortgage').filter((j) => SPACES[j].kind !== 'street' || !SETS[SPACES[j].group].every((k) => view.owner[k] === me)).sort((a, b) => SPACES[a].price - SPACES[b].price);
        const spare = loose.reduce((t, j) => t + SPACES[j].price / 2, 0);
        if (loose.length && cash + spare >= price) return go('mortgage:' + loose[0]);
      }
      return go('pass');
    }
    let buy;
    if (level === 'easy') buy = rng() < 0.5;
    else if (level === 'normal') buy = cash - price >= 200;
    else {
      const stake = setStake(view, me, i);
      const late = unowned < 8;
      buy = stake.mine || stake.theirs || cash - price >= (late ? reserve : 60);
      if (SPACES[i].kind === 'works' && late && !stake.mine) buy = cash - price >= reserve + 200;
    }
    return go(buy ? 'buy' : 'pass');
  }

  // Before rolling, or with the turn done: buy out the last street of a set, build, pay off
  // mortgages, then roll or end.
  const outs = of('buyout');
  if (outs.length && level !== 'easy') {
    const i = outs.sort((a, b) => SPACES[a].price - SPACES[b].price)[0];
    const keep = level === 'hard' ? reserve : 300;
    if (cash - SPACES[i].price * 2 >= keep) return go('buyout:' + i);
  }
  const builds = of('build');
  if (builds.length) {
    let pick = null;
    if (level === 'easy') {
      if (rng() < 0.15) pick = builds[0];
    } else if (level === 'normal') {
      pick = builds.sort((a, b) => view.houses[a] - view.houses[b] || GROUPS[SPACES[a].group].house - GROUPS[SPACES[b].group].house)[0];
    } else {
      // Hard: three houses first (the big jump in rent), on the set that gains the most for the money.
      const gain = (i) => {
        const sp = SPACES[i];
        const h = view.houses[i];
        const before = h ? sp.rent[h] : sp.rent[0] * 2;
        return ((sp.rent[h + 1] - before) / GROUPS[sp.group].house) * (h < 3 ? 2 : 1);
      };
      pick = builds.sort((a, b) => gain(b) - gain(a))[0];
    }
    if (pick !== null && cash - GROUPS[SPACES[pick].group].house >= reserve) return go('build:' + pick);
  }
  if (level !== 'easy') {
    const un = of('unmortgage').filter((i) => cash - Math.ceil((SPACES[i].price / 2) * 1.1) >= reserve + 100);
    // (pay off a set's street first: it brings the set's rents back)
    un.sort((a, b) => Number(SPACES[b].kind === 'street') - Number(SPACES[a].kind === 'street'));
    if (un.length) return go('unmortgage:' + un[0]);
  }
  if (view.phase === 'roll') {
    if (view.inJail[me]) {
      const stay = level === 'easy' || (level === 'hard' && (unowned < 10 || danger(view, me) > 150));
      if (!stay && ids.has('free')) return go('free');
      if (!stay && ids.has('fine') && cash - JAIL_FINE >= reserve) return go('fine');
    }
    return go('roll');
  }
  return go('end');
}
