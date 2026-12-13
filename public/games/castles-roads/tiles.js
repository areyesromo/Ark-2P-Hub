// Castles & Roads' tiles and map, drawn for the TV and the phones (server/games/castles-roads.js):
// window.ArkCastles = { tile(type, rot, types), board(view, opts), anchor(type, rot, f, types), featLabel }
(function () {
  const C = 100; // a tile's size in the drawings
  // The land's colours are the land itself (green fields, sandy roads, stone cities).
  const FIELD = '#5f9e47';
  const CITY = '#c9a46c';
  const WALL = '#7a5530';
  const MID = [[50, 0], [100, 50], [50, 100], [0, 50]]; // the middle of each side, N E S W

  /** A point turned rot quarter-turns clockwise round the tile's middle. */
  function turn(p, rot) {
    let [x, y] = p;
    for (let i = 0; i < rot; i++) [x, y] = [C - y, x];
    return [x, y];
  }

  function rotated(body, side) {
    return side ? '<g transform="rotate(' + side * 90 + ' 50 50)">' + body + '</g>' : body;
  }

  function cityShape(edges) {
    const fill = ' fill="' + CITY + '" stroke="' + WALL + '" stroke-width="3"';
    if (edges.length === 1) return rotated('<path d="M0 0 L100 0 Q50 68 0 0 Z"' + fill + '/>', edges[0]);
    if (edges.length === 4) return '<rect width="100" height="100"' + fill + '/>';
    if (edges.length === 3) {
      const gap = [0, 1, 2, 3].find((s) => edges.indexOf(s) < 0);
      // The whole tile, with the open side's field bitten out.
      return '<rect width="100" height="100" fill="' + CITY + '"/>' +
        rotated('<path d="M0 0 L100 0 Q50 42 0 0 Z" fill="' + FIELD + '" stroke="' + WALL + '" stroke-width="3"/>', gap);
    }
    const [a, b] = edges.slice().sort((p, q) => p - q);
    if (b - a === 2) {
      // A band across the tile, side a to side b.
      return rotated('<path d="M0 0 Q50 28 100 0 L100 100 Q50 72 0 100 Z"' + fill + '/>', a === 1 ? 0 : 1);
    }
    // Two sides that meet: the corner between them, walled along the diagonal.
    const first = b - a === 1 ? a : b; // (3 and 0 meet at the north-west corner)
    return rotated('<path d="M0 0 L100 0 L100 100 Q38 62 0 0 Z"' + fill + '/>', first);
  }

  /** Where a feature's follower stands (in the tile's own drawing, turned). */
  function anchor(type, rot, f, types) {
    const ft = types[type].feats[f];
    let p;
    if (ft.kind === 'cloister') p = [50, 50];
    else if (ft.kind === 'road') {
      if (ft.edges.length === 2) {
        const a = MID[ft.edges[0]];
        const b = MID[ft.edges[1]];
        p = [0.25 * a[0] + 0.5 * 50 + 0.25 * b[0], 0.25 * a[1] + 0.5 * 50 + 0.25 * b[1]];
      } else {
        const a = MID[ft.edges[0]];
        p = [a[0] * 0.65 + 50 * 0.35, a[1] * 0.65 + 50 * 0.35];
      }
    } else if (ft.edges.length === 1) {
      const a = MID[ft.edges[0]];
      p = [a[0] * 0.78 + 50 * 0.22, a[1] * 0.78 + 50 * 0.22];
    } else if (ft.edges.length >= 3) {
      p = [50, 50];
    } else {
      const a = MID[ft.edges[0]];
      const b = MID[ft.edges[1]];
      p = [(a[0] + b[0]) / 2 * 0.7 + 15, (a[1] + b[1]) / 2 * 0.7 + 15];
    }
    return turn(p, rot);
  }

  /** One tile, drawn in a 100 × 100 box, turned rot quarter-turns clockwise. */
  function tile(type, rot, types) {
    const t = types[type];
    let out = '<rect width="100" height="100" fill="' + FIELD + '"/>';
    const cityEdges = [];
    t.feats.forEach(function (ft) { if (ft.kind === 'city') { out += cityShape(ft.edges); cityEdges.push.apply(cityEdges, ft.edges); } });
    const roads = t.feats.filter(function (ft) { return ft.kind === 'road'; });
    const bigCity = t.feats.some(function (ft) { return ft.kind === 'city' && ft.edges.length >= 3; });
    let roadPath = '';
    roads.forEach(function (ft) {
      const a = MID[ft.edges[0]];
      if (ft.edges.length === 2) {
        const b = MID[ft.edges[1]];
        roadPath += 'M' + a[0] + ' ' + a[1] + ' Q50 50 ' + b[0] + ' ' + b[1] + ' ';
      } else {
        // A road that stops: at the village in the middle, at the cloister, or at the city's gate.
        const stop = bigCity ? 0.45 : t.feats.some(function (o) { return o.kind === 'cloister'; }) ? 0.6 : 1;
        roadPath += 'M' + a[0] + ' ' + a[1] + ' L' + (a[0] + (50 - a[0]) * stop) + ' ' + (a[1] + (50 - a[1]) * stop) + ' ';
      }
    });
    if (roadPath) {
      out += '<path d="' + roadPath + '" fill="none" stroke="#6b5a3a" stroke-width="15" stroke-linecap="butt"/>' +
        '<path d="' + roadPath + '" fill="none" stroke="#efe6cc" stroke-width="9" stroke-linecap="butt"/>';
    }
    if (roads.length >= 3) out += '<rect x="40" y="38" width="20" height="18" fill="#b45309" stroke="#5b2a0a" stroke-width="2"/><path d="M37 40 L50 29 L63 40 Z" fill="#7f1d1d"/>';
    if (t.feats.some(function (ft) { return ft.kind === 'cloister'; })) {
      out += '<rect x="33" y="40" width="34" height="28" fill="#e7d3b0" stroke="#5b4630" stroke-width="2.5"/><path d="M29 42 L50 24 L71 42 Z" fill="#b91c1c" stroke="#5b4630" stroke-width="2.5"/><rect x="46" y="53" width="8" height="15" fill="#5b4630"/>';
    }
    t.feats.forEach(function (ft, f) {
      if (!ft.shield) return;
      const p = anchor(type, 0, f, types);
      const x = p[0] + (ft.edges.length >= 3 ? 14 : 12);
      const y = p[1] - 4;
      out += '<path d="M' + (x - 7) + ' ' + (y - 8) + ' h14 v7 q0 8 -7 11 q-7 -3 -7 -11 Z" fill="#2563eb" stroke="#fff" stroke-width="2"/>';
    });
    return rotated(out, rot);
  }

  const LABEL = { road: '🛤️ the road', city: '🏰 the city', cloister: '⛪ the cloister' };
  function featLabel(type, f, types) {
    return LABEL[types[type].feats[f].kind];
  }

  /**
   * The map. opts: spots ([x, y] places to show as open, tappable), mark ([x, y] the cursor's
   * place), ghost ({ x, y, type, rot } the tile about to go down), claim ([f...] on the placed tile),
   * pick (the claim the cursor is on), win ({ x0, y0, w, h } to show only part of it).
   */
  function board(v, opts) {
    opts = opts || {};
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const grow = function (x, y) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    v.board.forEach(function (t) { grow(t.x - 1, t.y - 1); grow(t.x + 1, t.y + 1); });
    if (opts.win) { x0 = opts.win.x0; y0 = opts.win.y0; x1 = x0 + opts.win.w - 1; y1 = y0 + opts.win.h - 1; }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const at = function (x, y) { return 'translate(' + (x - x0) * C + ' ' + (y - y0) * C + ')'; };
    const inside = function (x, y) { return x >= x0 && x <= x1 && y >= y0 && y <= y1; };
    let out = '<svg class="cr-board" viewBox="0 0 ' + w * C + ' ' + h * C + '" data-x0="' + x0 + '" data-y0="' + y0 + '" data-w="' + w + '" data-h="' + h + '">';
    v.board.forEach(function (t) {
      if (!inside(t.x, t.y)) return;
      out += '<g transform="' + at(t.x, t.y) + '">' + tile(t.type, t.rot, v.types) + '</g>';
    });
    (opts.spots || []).forEach(function (s) {
      if (!inside(s[0], s[1])) return;
      out += '<rect class="cr-spot" data-x="' + s[0] + '" data-y="' + s[1] + '" x="' + ((s[0] - x0) * C + 6) + '" y="' + ((s[1] - y0) * C + 6) + '" width="88" height="88" rx="10"/>';
    });
    if (opts.ghost && inside(opts.ghost.x, opts.ghost.y)) out += '<g class="cr-ghost" transform="' + at(opts.ghost.x, opts.ghost.y) + '">' + tile(opts.ghost.type, opts.ghost.rot, v.types) + '</g>';
    if (opts.mark && inside(opts.mark[0], opts.mark[1])) out += '<rect class="cr-mark" x="' + (opts.mark[0] - x0) * C + '" y="' + (opts.mark[1] - y0) * C + '" width="100" height="100" rx="6"/>';
    // The tile just laid.
    const last = v.last ? v.last.split(',').map(Number) : null;
    if (last && inside(last[0], last[1]) && v.board.length > 1) out += '<rect class="cr-last" x="' + ((last[0] - x0) * C + 2) + '" y="' + ((last[1] - y0) * C + 2) + '" width="96" height="96"/>';
    v.followers.forEach(function (m) {
      if (!inside(m.x, m.y)) return;
      const t = v.board.find(function (b) { return b.x === m.x && b.y === m.y; });
      const p = anchor(t.type, t.rot, m.f, v.types);
      out += meeple((m.x - x0) * C + p[0], (m.y - y0) * C + p[1], 'p' + (m.slot + 1));
    });
    // The places a follower could go on the tile just laid.
    if (opts.claim && v.placed) {
      const t = v.board.find(function (b) { return b.x === v.placed.x && b.y === v.placed.y; });
      opts.claim.forEach(function (f) {
        const p = anchor(t.type, t.rot, f, v.types);
        out += '<circle class="cr-claim' + (opts.pick === f ? ' on' : '') + '" data-f="' + f + '" cx="' + ((v.placed.x - x0) * C + p[0]) + '" cy="' + ((v.placed.y - y0) * C + p[1]) + '" r="17"/>';
      });
    }
    return out + '</svg>';
  }

  function meeple(x, y, cls) {
    return '<path class="cr-meeple ' + cls + '" transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')" d="M0 -16 a6 6 0 1 1 0.1 0 Z M-5 -9 h10 l9 6 -2 4 -6 -2 4 13 h-7 l-3 -7 -3 7 h-7 l4 -13 -6 2 -2 -4 Z"/>';
  }

  window.ArkCastles = { tile: tile, board: board, anchor: anchor, featLabel: featLabel, meeple: meeple };
})();
