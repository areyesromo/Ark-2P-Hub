// Castles & Roads on the TV (server/games/castles-roads.js): the whole map, the tile in hand, the
// scores and the followers each has left. A player on a controller lays their tile from here.
(function () {
  Ark.loadCss('/games/castles-roads/style.css');
  const ready = Ark.loadScript('/games/castles-roads/tiles.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;
  const pads = {}; // a controller player's choice: { key, rot, mark: [x, y], pick }

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  /** The places the tile fits turned rot times. */
  function spotsFor(v, rot) {
    return v.legal.filter(function (l) { return l[2] === rot; }).map(function (l) { return [l[0], l[1]]; });
  }

  function padFor(v, slot) {
    const key = v.phase + ':' + v.bagLeft;
    let pad = pads[slot];
    if (!pad || pad.key !== key) {
      pad = pads[slot] = { key: key, rot: 0, mark: null, pick: null };
      if (v.phase === 'place') {
        for (let r = 0; r < 4; r++) if (spotsFor(v, r).length) { pad.rot = r; break; }
        pad.mark = spotsFor(v, pad.rot)[0] || null;
      }
      if (v.phase === 'claim') pad.pick = v.claimable[0];
    }
    return pad;
  }

  function line(v, l) {
    if (l.ev === 'discard') return 'A tile fitted nowhere: back in the box';
    const who = l.who.map(function (s) { return nameOf(v, s); }).join(' and ');
    const what = l.kind === 'cloister' ? 'a cloister' : 'a ' + l.kind + ' (' + l.tiles + ' tiles)';
    return who + ' +' + l.pts + ' for ' + what;
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const A = window.ArkCastles;
    const p = v.players[v.turn];
    const local = v.phase !== 'over' && p && p.local && !p.bot;
    const opts = {};
    let rot = 0;
    if (local) {
      const pad = padFor(v, v.turn);
      if (v.phase === 'place') {
        rot = pad.rot;
        opts.spots = spotsFor(v, rot);
        if (pad.mark) { opts.mark = pad.mark; opts.ghost = { x: pad.mark[0], y: pad.mark[1], type: v.tile, rot: rot }; }
      } else if (v.phase === 'claim') {
        opts.claim = v.claimable;
        opts.pick = pad.pick;
      }
    } else if (v.phase === 'place') {
      opts.spots = v.legal.map(function (l) { return [l[0], l[1]]; });
    } else if (v.phase === 'claim') {
      opts.claim = v.claimable;
    }
    const side = function (s) {
      let men = '';
      for (let i = 0; i < 7; i++) men += '<svg class="cr-man' + (i < v.left[s] ? '' : ' out') + '" viewBox="-16 -24 32 40">' + A.meeple(0, 0, 'p' + (s + 1)) + '</svg>';
      return '<div class="cr-player' + (v.turn === s && v.phase !== 'over' ? ' turn' : '') + '"><div>' + nameOf(v, s) + '</div><b>' + v.scores[s] + '</b><div class="cr-men">' + men + '</div></div>';
    };
    let say;
    if (v.phase === 'over') {
      say = v.winner === null ? '<span class="ark-result draw">A draw!</span>' : '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins!</span>';
    } else {
      const secs = v.timed ? ' · <span class="cr-secs">' + Math.ceil(Math.max(0, v.timeLeftMs - (Date.now() - gotAt)) / 1000) + 's</span>' : '';
      say = nameOf(v, v.turn) + (v.phase === 'place' ? ' lays a tile' : ' may put down a follower') + secs;
    }
    const hand = v.tile ? '<svg class="cr-hand" viewBox="0 0 100 100">' + A.tile(v.tile, rot, v.types) + '</svg>' : '<div class="cr-hand empty"></div>';
    const help = local ? (v.phase === 'place' ? '✚ choose a place · B turn it · A lay it' : '◀ ▶ choose · A put it there (or no follower)') : '';
    const claimPick = local && v.phase === 'claim'
      ? '<div class="cr-picks">' + v.claimable.concat([-1]).map(function (f) {
        const t = v.board.find(function (b) { return b.x === v.placed.x && b.y === v.placed.y; });
        return '<span class="cr-pick' + (padFor(v, v.turn).pick === f ? ' on' : '') + '">' + (f < 0 ? 'No follower' : A.featLabel(t.type, f, v.types)) + '</span>';
      }).join('') + '</div>'
      : '';
    root.innerHTML = '<div class="cr-map">' + A.board(v, opts) + '</div>' +
      '<div class="cr-panel">' + side(0) + side(1) +
      '<div class="cr-say">' + say + '</div>' +
      '<div class="cr-handbox">' + hand + '<div><b>' + v.bagLeft + '</b> tiles left' + (help ? '<small>' + help + '</small>' : '') + '</div></div>' + claimPick +
      '<div class="cr-log">' + v.log.slice().reverse().map(function (l) { return '<div>' + line(v, l) + '</div>'; }).join('') + '</div></div>';
  }

  /** The nearest open place from the cursor in a direction. */
  function step(spots, from, dx, dy) {
    let best = null;
    let bestD = Infinity;
    spots.forEach(function (s) {
      const ex = s[0] - from[0];
      const ey = s[1] - from[1];
      const along = ex * dx + ey * dy;
      if (along <= 0) return;
      const d = along + 2 * Math.abs(ex * dy - ey * dx);
      if (d < bestD) { bestD = d; best = s; }
    });
    return best;
  }

  Ark.register('host', 'castles-roads', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.scores[0] + v.scores[1] > prev.scores[0] + prev.scores[1]) return ['point'];
      if (v.board.length > prev.board.length) return ['drop'];
      if (v.followers.length > prev.followers.length) return ['knock'];
      return [];
    },
    padHint: '✚ choose a place · B (or Y) turns the tile · A lays it, then ◀ ▶ and A for a follower',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.turn !== slot) return null;
      const pad = padFor(v, slot);
      if (v.phase === 'place') {
        if (btn === 'B' || btn === 'Y' || btn === 'X') {
          // Turn it to the next way that fits somewhere, keeping the cursor if it still fits there.
          for (let i = 1; i <= 4; i++) {
            const r = (pad.rot + i) % 4;
            const spots = spotsFor(v, r);
            if (!spots.length) continue;
            pad.rot = r;
            if (!pad.mark || !spots.some(function (s) { return s[0] === pad.mark[0] && s[1] === pad.mark[1]; })) pad.mark = spots[0];
            break;
          }
        } else if (btn === 'A' && pad.mark) {
          return { type: 'place', x: pad.mark[0], y: pad.mark[1], rot: pad.rot };
        } else {
          const dir = { LEFT: [-1, 0], RIGHT: [1, 0], UP: [0, -1], DOWN: [0, 1] }[btn];
          if (dir && pad.mark) pad.mark = step(spotsFor(v, pad.rot), pad.mark, dir[0], dir[1]) || pad.mark;
        }
      } else if (v.phase === 'claim') {
        const opts = v.claimable.concat([-1]);
        const i = opts.indexOf(pad.pick);
        if (btn === 'A') return { type: 'claim', f: pad.pick };
        if (btn === 'LEFT' || btn === 'UP') pad.pick = opts[(i + opts.length - 1) % opts.length];
        if (btn === 'RIGHT' || btn === 'DOWN') pad.pick = opts[(i + 1) % opts.length];
      }
      render();
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'cr-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (!root || !view || !view.timed || view.phase === 'over') return;
        const s = Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000);
        root.querySelectorAll('.cr-secs').forEach(function (c) { c.textContent = s + 's'; });
      }, 250);
    },
    update: function (v) {
      view = v;
      gotAt = Date.now();
      render();
    },
    unmount: function () {
      clearInterval(tick);
      root = view = null;
      delete pads[0];
      delete pads[1];
    },
  });
})();
