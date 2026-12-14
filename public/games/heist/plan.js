// Heist's floor plan, drawn the same on the TV and both phones (server/games/heist.js): the walls,
// the doors (shut or open), the loot and the way out, the thief, and whatever guards and cameras
// the view holds, each with what it can see. The thief's side is fogged beyond what it can see; the
// hacker's side also shows where each guard is heading. window.ArkHeist.
(function () {
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left
  const SIGHT = 4;
  const SEE = 5;
  const CAM_RANGE = 5;
  const PING = { go: '➜', wait: '✋', danger: '⚠' };

  function grid(v) {
    const cell = function (x, y) { return x < 0 || y < 0 || x >= v.w || y >= v.h ? '#' : v.rows[y][x]; };
    const doorAt = function (x, y) { return v.doors.findIndex(function (d) { return d.x === x && d.y === y; }); };
    const clear = function (x, y) {
      const c = cell(x, y);
      if (c === '#') return false;
      if (c === 'D' || c === 'V') return v.open[doorAt(x, y)];
      return true;
    };
    const lineClear = function (a, b) {
      const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      for (let k = 1; k < n; k++) {
        if (!clear(Math.round(a[0] + ((b[0] - a[0]) * k) / n), Math.round(a[1] + ((b[1] - a[1]) * k) / n))) return false;
      }
      return true;
    };
    const inView = function (x, y) {
      return Math.abs(x - v.pos[0]) <= SEE && Math.abs(y - v.pos[1]) <= SEE && lineClear(v.pos, [x, y]);
    };
    return { cell: cell, doorAt: doorAt, clear: clear, lineClear: lineClear, inView: inView };
  }

  /** The cells a guard sees: straight ahead till a wall or a shut door. */
  function guardCells(g, G) {
    const out = [];
    if (g.face < 0) return out;
    const d = DIRS[g.face];
    for (let k = 1; k <= SIGHT; k++) {
      const x = g.x + d[0] * k;
      const y = g.y + d[1] * k;
      if (!G.clear(x, y)) break;
      out.push([x, y]);
    }
    return out;
  }

  /** The cells a camera sees: a 90-degree cone, 5 deep, that walls and shut doors block. */
  function camCells(c, v, G) {
    const out = [];
    const d = DIRS[c.face];
    for (let y = 0; y < v.h; y++) {
      for (let x = 0; x < v.w; x++) {
        const fwd = (x - c.x) * d[0] + (y - c.y) * d[1];
        const side = Math.abs((x - c.x) * d[1] - (y - c.y) * d[0]);
        if (fwd >= 1 && fwd <= CAM_RANGE && side <= fwd && G.clear(x, y) && G.lineClear([c.x, c.y], [x, y])) out.push([x, y]);
      }
    }
    return out;
  }

  /** The plan as an SVG. opts.sel: a picked cell [x, y] (the hacker's phone). */
  function draw(v, opts) {
    opts = opts || {};
    const G = grid(v);
    const S = 10;
    const parts = [];
    const fog = !v.all;
    const rect = function (x, y, cls, extra) { return '<rect x="' + x * S + '" y="' + y * S + '" width="' + S + '" height="' + S + '" class="' + cls + '"' + (extra || '') + '/>'; };
    const text = function (x, y, t, cls) { return '<text x="' + (x * S + S / 2) + '" y="' + (y * S + S / 2 + 0.5) + '" class="' + (cls || '') + '">' + t + '</text>'; };
    for (let y = 0; y < v.h; y++) {
      for (let x = 0; x < v.w; x++) {
        const c = G.cell(x, y);
        let cls = 'hs-floor';
        if (c === '#') cls = 'hs-wall';
        else if (c === 'D' || c === 'V') cls = (c === 'V' ? 'hs-vault' : 'hs-door') + (v.open[G.doorAt(x, y)] ? ' open' : '');
        else if (c === 'E') cls = 'hs-exit';
        parts.push(rect(x, y, cls, ' data-x="' + x + '" data-y="' + y + '"'));
      }
    }
    // What the guards and cameras see (under everything else).
    v.cameras.forEach(function (c) {
      if (c.looped) return;
      camCells(c, v, G).forEach(function (p) { parts.push(rect(p[0], p[1], 'hs-cone')); });
    });
    v.guards.forEach(function (g) {
      guardCells(g, G).forEach(function (p) { parts.push(rect(p[0], p[1], 'hs-sight')); });
    });
    // Where each guard is heading (the hacker's side).
    v.guards.forEach(function (g) {
      if (!g.next) return;
      g.next.forEach(function (p, k) {
        parts.push('<circle cx="' + (p[0] * S + S / 2) + '" cy="' + (p[1] * S + S / 2) + '" r="' + (1.6 - k * 0.25) + '" class="hs-next"/>');
      });
    });
    // The fog: what the thief can't see right now.
    if (fog) {
      for (let y = 0; y < v.h; y++) {
        for (let x = 0; x < v.w; x++) if (G.cell(x, y) !== '#' && !G.inView(x, y)) parts.push(rect(x, y, 'hs-fog'));
      }
    }
    parts.push(text(v.exit[0], v.exit[1], '🚪'));
    if (!v.loot) parts.push(text(v.lootAt[0], v.lootAt[1], '💰'));
    v.pings.forEach(function (p) { parts.push(text(p.x, p.y, PING[p.kind], 'hs-ping ' + p.kind)); });
    v.cameras.forEach(function (c) {
      const hot = v.flash && v.flash.i === c.i && v.flash.tick === v.tick;
      parts.push('<circle cx="' + (c.x * S + S / 2) + '" cy="' + (c.y * S + S / 2) + '" r="3.6" class="hs-cam' + (c.looped ? ' looped' : '') + (hot ? ' hot' : '') + '" data-x="' + c.x + '" data-y="' + c.y + '"/>');
      parts.push(text(c.x, c.y, c.looped ? '⟲' : '📷', 'hs-cam-icon'));
    });
    v.guards.forEach(function (g) {
      const caught = v.seenBy && v.seenBy.kind === 'guard' && v.seenBy.i === g.i;
      parts.push(text(g.x, g.y, '💂', 'hs-guard' + (caught ? ' hot' : '')));
    });
    parts.push(text(v.pos[0], v.pos[1], v.loot ? '🦹' : '🥷', 'hs-thief'));
    if (opts.sel) parts.push(rect(opts.sel[0], opts.sel[1], 'hs-sel'));
    return '<svg class="hs-map" viewBox="0 0 ' + v.w * S + ' ' + v.h * S + '" preserveAspectRatio="xMidYMid meet">' + parts.join('') + '</svg>';
  }

  /** Power, alarms and the night left. */
  function status(v) {
    let bolts = '';
    for (let i = 0; i < v.maxPower; i++) bolts += '<i class="' + (i < v.power ? 'on' : '') + '"></i>';
    let bells = '';
    for (let i = 0; i < v.maxAlarms; i++) bells += i < v.alarms ? '🚨' : '<span class="hs-off">🚨</span>';
    const left = Math.max(0, v.sunrise - v.tick);
    return '<div class="hs-status">' +
      '<span class="hs-power" title="Hacker power">⚡ <span class="hs-bolts">' + bolts + '</span></span>' +
      '<span>' + bells + '</span>' +
      '<span>' + (v.loot ? '💰 Got it' : '💰 Not yet') + '</span>' +
      '<span>🌙 ' + left + ' steps to sunrise</span>' +
      '</div>';
  }

  function overLine(v) {
    if (v.reason === 'escaped') {
      return '<span class="ark-result won">Got away with it! ' + v.stars + ' of ' + v.maxStars + ' ⭐</span>' +
        '<div class="muted">' + (v.alarms ? 'Out with the loot, but an alarm went off. No alarms for 3 stars.' : 'In and out, and not one alarm.') + '</div>';
    }
    const why = { caught: 'A guard spotted the thief.', lockdown: 'Three alarms: the building locked down.', sunrise: 'The sun came up: the job is off.' }[v.reason] || '';
    return '<span class="ark-result lost">Busted! 0 of ' + v.maxStars + ' ⭐</span><div class="muted">' + why + '</div>';
  }

  window.ArkHeist = { draw: draw, status: status, overLine: overLine, grid: grid, DIRS: DIRS, PING: PING };
})();
