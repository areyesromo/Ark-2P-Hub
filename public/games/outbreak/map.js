// Outbreak's shared drawing for the TV and phones (window.ArkOutbreak): the world map with its
// routes, cubes, labs and the two of you, the cards, the move labels and the news of the last turn.
// (The city list mirrors server/games/outbreak-map.js.)
(function () {
  const esc = Ark.escapeHtml;
  const NAMES = ['Teal', 'Amber', 'Violet', 'Crimson'];
  // The strains' own colours (the colour is the disease, so it stays the same in every theme).
  const COLOURS = ['#14b8a6', '#f59e0b', '#a855f7', '#ef4444'];
  const CITIES = [
    ['Vancouver', 0, 10, 26], ['Los Angeles', 0, 11, 38], ['Chicago', 0, 21, 29], ['New York', 0, 28, 31], ['Mexico City', 0, 18, 45], ['Bogotá', 0, 26, 55],
    ['Lima', 1, 23, 66], ['São Paulo', 1, 34, 71], ['Buenos Aires', 1, 30, 82], ['Lagos', 1, 49, 53], ['Kinshasa', 1, 54, 62], ['Johannesburg', 1, 56, 78],
    ['London', 2, 44, 22], ['Paris', 2, 49, 30], ['Madrid', 2, 43, 36], ['Berlin', 2, 54, 25], ['Moscow', 2, 62, 18], ['Cairo', 2, 57, 41],
    ['Mumbai', 3, 68, 49], ['Delhi', 3, 70, 38], ['Beijing', 3, 81, 30], ['Tokyo', 3, 90, 34], ['Jakarta', 3, 81, 61], ['Sydney', 3, 91, 80],
  ];
  const ROUTES = [[0, 1], [0, 2], [0, 21], [1, 2], [1, 4], [1, 23], [2, 3], [2, 4], [3, 12], [3, 14], [3, 5], [4, 5], [4, 6], [5, 6], [5, 7], [6, 8], [7, 8], [7, 9], [7, 14],
    [8, 11], [9, 10], [9, 17], [9, 14], [10, 11], [10, 17], [11, 18], [12, 13], [12, 15], [12, 14], [13, 14], [13, 15], [13, 17], [15, 16], [16, 17], [16, 19], [17, 18],
    [18, 19], [18, 22], [19, 20], [20, 21], [20, 22], [21, 22], [22, 23]];
  const WRAPS = [[0, 21], [1, 23]];
  // A rough outline of the land, for the look of it.
  const LAND = [
    'M4,20 L20,14 L34,18 L32,30 L26,40 L20,50 L24,50 L30,56 L36,62 L38,70 L32,88 L27,88 L22,70 L18,52 L10,42 L6,30 Z',
    'M40,18 L56,12 L72,12 L92,18 L96,30 L90,40 L82,44 L76,56 L72,52 L66,52 L62,44 L60,58 L58,82 L52,82 L48,64 L42,56 L42,44 L46,38 L40,32 Z',
    'M77,59 L86,58 L88,62 L80,64 Z', 'M84,72 L92,70 L97,76 L95,86 L86,86 L83,79 Z',
  ];

  const name = (c) => CITIES[c][0];
  const strainOf = (c) => CITIES[c][1];

  /** The map as SVG. opts.mark: a city to ring (a pad's choice). */
  function map(v, opts) {
    opts = opts || {};
    let s = '<svg class="ob-map" viewBox="0 10 100 80" preserveAspectRatio="xMidYMid meet">';
    s += '<rect x="0" y="10" width="100" height="80" class="ob-sea"/>';
    LAND.forEach(function (d) { s += '<path d="' + d + '" class="ob-land"/>'; });
    ROUTES.forEach(function (r) {
      const a = CITIES[r[0]];
      const b = CITIES[r[1]];
      const wrap = WRAPS.some(function (w) { return w[0] === r[0] && w[1] === r[1]; });
      if (wrap) {
        s += '<line x1="' + a[2] + '" y1="' + a[3] + '" x2="0" y2="' + (a[3] + b[3]) / 2 + '" class="ob-route"/>';
        s += '<line x1="' + b[2] + '" y1="' + b[3] + '" x2="100" y2="' + (a[3] + b[3]) / 2 + '" class="ob-route"/>';
      } else s += '<line x1="' + a[2] + '" y1="' + a[3] + '" x2="' + b[2] + '" y2="' + b[3] + '" class="ob-route"/>';
    });
    const hot = {};
    (v.news || []).forEach(function (n) { if (n.kind === 'outbreak' || n.kind === 'epidemic') hot[n.city] = n.kind; });
    CITIES.forEach(function (c, i) {
      const x = c[2];
      const y = c[3];
      if (hot[i]) s += '<circle cx="' + x + '" cy="' + y + '" r="4" class="ob-hot"/>';
      if (opts.mark === i) s += '<circle cx="' + x + '" cy="' + y + '" r="3.2" class="ob-mark"/>';
      if (v.labs.indexOf(i) !== -1) s += '<rect x="' + (x - 2.1) + '" y="' + (y - 2.1) + '" width="4.2" height="4.2" rx="0.8" class="ob-lab"/>';
      s += '<circle cx="' + x + '" cy="' + y + '" r="1.5" fill="' + COLOURS[c[1]] + '" class="ob-city"/>';
      s += '<text x="' + x + '" y="' + (y + 4) + '" class="ob-name">' + esc(c[0]) + '</text>';
      // The cubes, in a little row above the city.
      const cubes = [];
      v.cubes[i].forEach(function (n, k) { for (let j = 0; j < n; j++) cubes.push(k); });
      cubes.forEach(function (k, j) {
        s += '<rect x="' + (x - cubes.length * 0.9 + j * 1.8) + '" y="' + (y - 4.4) + '" width="1.5" height="1.5" fill="' + COLOURS[k] + '" class="ob-cube"/>';
      });
    });
    // The two of you: pawns beside the city, Player 1 left and Player 2 right.
    [0, 1].forEach(function (p) {
      const c = CITIES[v.pos[p]];
      const x = c[2] + (p ? 2.4 : -2.4);
      s += '<g class="ob-pawn p' + (p + 1) + (v.turn === p && v.phase !== 'over' ? ' turn' : '') + '"><circle cx="' + x + '" cy="' + (c[3] - 0.6) + '" r="1.4"/><text x="' + x + '" y="' + (c[3] - 0.1) + '">' + (p + 1) + '</text></g>';
    });
    return s + '</svg>';
  }

  function card(c, extra) {
    return '<span class="ob-card" style="--c:' + COLOURS[strainOf(c)] + '"' + (extra || '') + '>' + esc(name(c)) + '</span>';
  }

  function strain(k) {
    return '<b style="color:' + COLOURS[k] + '">' + NAMES[k] + '</b>';
  }

  /** A move in words. */
  function action(a, v) {
    const p = a.id.split(':');
    const n = Number(p[1]);
    const here = name(v.pos[v.phase === 'discard' ? v.discarder : v.turn]);
    switch (p[0]) {
      case 'drive': return '🚗 Drive to ' + esc(name(n));
      case 'shuttle': return '🔁 Shuttle to the lab in ' + esc(name(n));
      case 'fly': return '✈️ Fly to ' + esc(name(n)) + ' (its card)';
      case 'charter': return '🛩️ Charter to ' + esc(name(n)) + ' (the ' + esc(here) + ' card)';
      case 'treat': return '💊 Treat ' + strain(n);
      case 'lab': return '🏥 Build a lab here (the ' + esc(here) + ' card)';
      case 'cure': return '🧪 Cure ' + strain(n) + '!';
      case 'give': return '🤝 Give the ' + esc(here) + ' card';
      case 'take': return '🤝 Take the ' + esc(here) + ' card';
      case 'pass': return '⏭ End my actions';
      case 'drop': return '🗑 Throw away ' + esc(name(v.hands[v.discarder][n]));
      default: return esc(a.id);
    }
  }

  // The order moves are listed in: what matters most first, the long list of charters last.
  const ORDER = ['cure', 'treat', 'lab', 'give', 'take', 'drive', 'shuttle', 'fly', 'charter', 'pass', 'drop'];
  function sorted(actions) {
    return actions.slice().sort(function (a, b) { return ORDER.indexOf(a.id.split(':')[0]) - ORDER.indexOf(b.id.split(':')[0]); });
  }

  /** What the last turn's end brought, in short lines. */
  function news(v) {
    const out = [];
    (v.news || []).forEach(function (n) {
      if (n.kind === 'epidemic') out.push('☣️ Epidemic in ' + esc(name(n.city)) + '!');
      else if (n.kind === 'outbreak') out.push('💥 Outbreak in ' + esc(name(n.city)));
      else if (n.kind === 'infect') out.push('🦠 ' + esc(name(n.city)) + (n.held ? ' (held off)' : ''));
    });
    return out;
  }

  /** The cures, outbreaks and spread as a row of badges. */
  function status(v) {
    let s = '<div class="ob-status"><div class="ob-cures" title="Cured ✓, wiped out ✨, otherwise the cubes left">' + [0, 1, 2, 3].map(function (k) {
      return '<span class="ob-cure' + (v.cured[k] ? ' done' : '') + '" style="--c:' + COLOURS[k] + '" title="' + NAMES[k] + '">' +
        (v.wiped[k] ? '✨' : v.cured[k] ? '✓' : v.supply[k] + '<small>left</small>') + '</span>';
    }).join('') + '</div>';
    s += '<div class="ob-meter"><span>💥 ' + v.outbreaks + ' / ' + v.maxOutbreaks + '</span><span>🦠 ' + v.rate + ' a turn</span><span>🂠 ' + v.deckLeft + ' (☣️ ' + v.epidemicsLeft + ')</span></div></div>';
    return s;
  }

  function overLine(v) {
    if (v.won) return '<span class="ark-result won">The world is saved! 🌍</span>';
    const why = { outbreaks: 'Eight outbreaks: the world panics.', cubes: (v.lost.strain !== undefined ? NAMES[v.lost.strain] : 'A strain') + ' ran out of cubes: it spread everywhere.', cards: 'Out of time: the city cards ran out.' }[v.lost.why];
    return '<span class="ark-result lost">Lost</span><div class="muted">' + why + '</div>';
  }

  window.ArkOutbreak = { map: map, card: card, strain: strain, action: action, sorted: sorted, news: news, status: status, overLine: overLine, name: name, COLOURS: COLOURS, NAMES: NAMES, ROLES: { medic: '🩺 Medic', scientist: '🔬 Scientist' } };
})();
