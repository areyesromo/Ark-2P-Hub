// Hex Island's drawing, shared by the TV and the phones (server/games/hex-island.js): the island as
// an SVG (lands, numbers with their dots, harbours, the bandit, roads, villages and towns), and the
// words and labels for the moves. The shape is worked out the same way as on the server
// (hex-island-board.js), so the corner and side numbers match.
(function () {
  const SQ3 = Math.sqrt(3);
  const R = 60; // hex size in the SVG
  const EMOJI = { timber: '🪵', brick: '🧱', wool: '🐑', grain: '🌾', ore: '⛰️', any: '❓', desert: '🏜️' };
  const NAME = { timber: 'timber', brick: 'brick', wool: 'wool', grain: 'grain', ore: 'ore' };
  const PIPS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
  const SCROLL = {
    knight: ['⚔️', 'Knight', 'Move the bandit (and take a card)'],
    point: ['⭐', 'Point', 'Worth a point, kept secret'],
    roads: ['🛤️', 'Road Crew', 'Build 2 roads free'],
    harvest: ['🧺', 'Bumper Harvest', 'Take any 2 cards'],
    market: ['💰', 'Corner the Market', 'Take all their cards of one kind'],
  };
  const RES = ['timber', 'brick', 'wool', 'grain', 'ore'];

  const GEO = (function () {
    const hexes = [];
    for (let r = -2; r <= 2; r++) for (let q = -2; q <= 2; q++) if (Math.abs(q + r) <= 2) hexes.push({ q, r, x: SQ3 * (q + r / 2), y: 1.5 * r });
    const verts = [];
    const vkey = new Map();
    const corner = function (h, i) {
      const a = (Math.PI / 180) * (60 * i - 90);
      const x = h.x + Math.cos(a);
      const y = h.y + Math.sin(a);
      const k = Math.round(x * 100) + ',' + Math.round(y * 100);
      if (!vkey.has(k)) { vkey.set(k, verts.length); verts.push({ x, y }); }
      return vkey.get(k);
    };
    const edges = [];
    const ekey = new Map();
    hexes.forEach(function (h) {
      h.corners = [];
      for (let i = 0; i < 6; i++) h.corners.push(corner(h, i));
      for (let i = 0; i < 6; i++) {
        const a = h.corners[i];
        const b = h.corners[(i + 1) % 6];
        const k = Math.min(a, b) + '-' + Math.max(a, b);
        if (!ekey.has(k)) { ekey.set(k, edges.length); edges.push({ a: Math.min(a, b), b: Math.max(a, b) }); }
      }
    });
    return { hexes, verts, edges };
  })();

  const P = function (x, y) { return (x * R).toFixed(1) + ',' + (y * R).toFixed(1); };

  function hexPath(h, scale) {
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 90);
      pts.push(P(h.x + Math.cos(a) * scale, h.y + Math.sin(a) * scale));
    }
    return pts.join(' ');
  }

  function house(x, y, town) {
    // A little house, or a bigger town with a tower.
    const X = x * R;
    const Y = y * R;
    const w = town ? 15 : 11;
    if (town) {
      return 'M' + (X - w) + ',' + (Y + 10) + ' V' + (Y - 2) + ' H' + (X - 2) + ' V' + (Y - 12) + ' L' + (X + 5) + ',' + (Y - 19) + ' L' + (X + 12) + ',' + (Y - 12) + ' V' + (Y + 10) + ' Z';
    }
    return 'M' + (X - w) + ',' + (Y + 9) + ' V' + (Y - 3) + ' L' + X + ',' + (Y - 13) + ' L' + (X + w) + ',' + (Y - 3) + ' V' + (Y + 9) + ' Z';
  }

  /**
   * The island. opts.pick: the move ids (village:v, town:v, road:e, bandit:h) to light up as taps.
   */
  function board(v, opts) {
    opts = opts || {};
    const pick = new Set(opts.pick || []);
    const out = [];
    const minX = -5.2;
    const minY = -4.8;
    out.push('<svg class="hx-board" viewBox="' + (minX * R) + ' ' + (minY * R) + ' ' + (-2 * minX * R) + ' ' + (-2 * minY * R) + '" xmlns="http://www.w3.org/2000/svg">');
    // The sea, a hexagon round the island.
    const sea = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i);
      sea.push(P(Math.cos(a) * 5.15, Math.sin(a) * 5.15));
    }
    out.push('<polygon class="hx-sea" points="' + sea.join(' ') + '"/>');
    // Harbours: a jetty from the coast to a little flag.
    v.harbours.forEach(function (hb) {
      const e = GEO.edges[hb.edge];
      const a = GEO.verts[e.a];
      const b = GEO.verts[e.b];
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const len = Math.hypot(mx, my);
      const fx = mx + (mx / len) * 0.62;
      const fy = my + (my / len) * 0.62;
      out.push('<line class="hx-jetty" x1="' + a.x * R + '" y1="' + a.y * R + '" x2="' + fx * R + '" y2="' + fy * R + '"/>');
      out.push('<line class="hx-jetty" x1="' + b.x * R + '" y1="' + b.y * R + '" x2="' + fx * R + '" y2="' + fy * R + '"/>');
      out.push('<circle class="hx-port" cx="' + fx * R + '" cy="' + fy * R + '" r="22"/>');
      out.push('<text class="hx-port-t" x="' + fx * R + '" y="' + (fy * R - 2) + '">' + EMOJI[hb.kind] + '</text>');
      out.push('<text class="hx-port-n" x="' + fx * R + '" y="' + (fy * R + 15) + '">' + (hb.kind === 'any' ? '3:1' : '2:1') + '</text>');
    });
    // The lands.
    GEO.hexes.forEach(function (h, i) {
      const land = v.lands[i];
      const id = 'bandit:' + i;
      out.push('<g class="hx-land ' + land + (pick.has(id) ? ' pick" data-id="' + id : '') + '">');
      out.push('<polygon points="' + hexPath(h, 0.98) + '"/>');
      out.push('<text class="hx-land-e" x="' + h.x * R + '" y="' + (h.y * R - 26) + '">' + EMOJI[land] + '</text>');
      const n = v.nums[i];
      if (n) {
        const hot = n === 6 || n === 8;
        out.push('<circle class="hx-token" cx="' + h.x * R + '" cy="' + (h.y * R + 8) + '" r="19"/>');
        out.push('<text class="hx-num' + (hot ? ' hot' : '') + '" x="' + h.x * R + '" y="' + (h.y * R + 9) + '">' + n + '</text>');
        const dots = PIPS[n];
        for (let d = 0; d < dots; d++) out.push('<circle class="hx-dot' + (hot ? ' hot' : '') + '" cx="' + (h.x * R + (d - (dots - 1) / 2) * 5) + '" cy="' + (h.y * R + 21) + '" r="1.8"/>');
      }
      if (i === v.bandit) {
        out.push('<g class="hx-bandit"><circle cx="' + (h.x * R + 24) + '" cy="' + (h.y * R - 4) + '" r="9"/><path d="M' + (h.x * R + 13) + ',' + (h.y * R + 24) + ' Q' + (h.x * R + 24) + ',' + (h.y * R - 6) + ' ' + (h.x * R + 35) + ',' + (h.y * R + 24) + ' Z"/></g>');
      }
      out.push('</g>');
    });
    // Roads.
    GEO.edges.forEach(function (e, i) {
      const a = GEO.verts[e.a];
      const b = GEO.verts[e.b];
      const s = v.roads[i];
      const id = 'road:' + i;
      const x1 = a.x + (b.x - a.x) * 0.18;
      const y1 = a.y + (b.y - a.y) * 0.18;
      const x2 = a.x + (b.x - a.x) * 0.82;
      const y2 = a.y + (b.y - a.y) * 0.82;
      const line = 'x1="' + x1 * R + '" y1="' + y1 * R + '" x2="' + x2 * R + '" y2="' + y2 * R + '"';
      if (s !== undefined) out.push('<line class="hx-road p' + (s + 1) + '" ' + line + '/>');
      else if (pick.has(id)) out.push('<g class="hx-spot" data-id="' + id + '"><line class="hx-road-hit" ' + line + '/><line class="hx-road-pick" ' + line + '/></g>');
    });
    // Villages and towns, and the corners you could build on.
    GEO.verts.forEach(function (p, i) {
      const b = v.buildings[i];
      const up = pick.has('town:' + i);
      if (b) {
        out.push('<path class="hx-house p' + (b.slot + 1) + (up ? ' pick' : '') + '"' + (up ? ' data-id="town:' + i + '"' : '') + ' d="' + house(p.x, p.y, b.town) + '"/>');
      } else if (pick.has('village:' + i)) {
        out.push('<g class="hx-spot" data-id="village:' + i + '"><circle class="hx-corner-hit" cx="' + p.x * R + '" cy="' + p.y * R + '" r="20"/><circle class="hx-corner" cx="' + p.x * R + '" cy="' + p.y * R + '" r="9"/></g>');
      }
    });
    out.push('</svg>');
    return out.join('');
  }

  /** Cards in a hand, as emoji and counts. */
  function hand(h) {
    return RES.map(function (r) {
      const n = (h && h[r]) || 0;
      return '<span class="hx-card' + (n ? '' : ' none') + '" title="' + NAME[r] + '">' + EMOJI[r] + '<b>' + n + '</b></span>';
    }).join('');
  }

  /** A move's label (the ones that aren't taps on the island). */
  function action(a) {
    const p = a.id.split(':');
    if (p[0] === 'roll') return '🎲 Roll the dice';
    if (p[0] === 'end') return 'End turn ➡️';
    if (p[0] === 'done') return 'No more roads';
    if (p[0] === 'buy') return '📜 Buy a scroll <small>🐑🌾⛰️</small>';
    if (p[0] === 'play') return SCROLL[p[1]][0] + ' Play ' + SCROLL[p[1]][1];
    if (p[0] === 'take') return 'Take ' + EMOJI[p[1]];
    if (p[0] === 'corner') return 'All their ' + EMOJI[p[1]];
    if (p[0] === 'trade') return a.rate + EMOJI[p[1]] + ' → ' + EMOJI[p[2]];
    return a.id;
  }

  /** What the dice did, in words. */
  function dice(v, nameOf) {
    if (!v.dice) return '';
    const d = v.dice;
    const faces = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    let s = '<span class="hx-dice">' + faces[d.d[0]] + faces[d.d[1]] + '</span> <b>' + d.n + '</b>';
    if (d.n === 7) {
      s += ' · the bandit!';
      [0, 1].forEach(function (k) { if (d.lost[k]) s += ' ' + nameOf(k) + ' lose' + (nameOf(k) === 'You' ? '' : 's') + ' ' + d.lost[k] + '.'; });
      return s;
    }
    const got = [0, 1].map(function (k) {
      const g = d.got[k];
      const bits = RES.filter(function (r) { return g[r]; }).map(function (r) { return g[r] + EMOJI[r]; });
      return bits.length ? nameOf(k) + ' ' + bits.join(' ') : '';
    }).filter(Boolean);
    return s + (got.length ? ' · ' + got.join(' · ') : ' · nothing');
  }

  function logLine(v, l, nameOf) {
    const who = nameOf(l.slot);
    if (l.ev === 'village') return who + ' built a village';
    if (l.ev === 'town') return who + ' built a town';
    if (l.ev === 'buy') return who + ' bought a scroll';
    if (l.ev === 'play') return who + ' played ' + SCROLL[l.kind][0] + ' ' + SCROLL[l.kind][1];
    if (l.ev === 'corner') return who + ' cornered the market: ' + l.n + ' ' + EMOJI[l.res];
    if (l.ev === 'bandit') return who + ' moved the bandit' + (l.stole ? ' and took a card' : '');
    return '';
  }

  /** A player's line of public numbers: points, cards, scrolls, knights, road. */
  function stats(v, s) {
    return '<span title="cards">🃏 ' + v.cardCounts[s] + '</span><span title="scrolls">📜 ' + v.scrollCounts[s] + '</span>' +
      '<span title="knights" class="' + (v.army === s ? 'hx-badge' : '') + '">⚔️ ' + v.knights[s] + '</span>' +
      '<span title="longest road" class="' + (v.longest === s ? 'hx-badge' : '') + '">🛤️ ' + v.roadLengths[s] + '</span>';
  }

  /** What things cost. */
  function costs() {
    return '<div class="muted hx-costs"><span>Road</span><span>🪵🧱</span><span>Village</span><span>🪵🧱🐑🌾</span>' +
      '<span>Town</span><span>🌾🌾⛰️⛰️⛰️</span><span>Scroll</span><span>🐑🌾⛰️</span></div>';
  }

  window.ArkHexIsle = { GEO, EMOJI, SCROLL, RES, board, hand, action, dice, logLine, stats, costs };
})();
