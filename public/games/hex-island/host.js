// Hex Island on the TV (server/games/hex-island.js): the island with everyone's roads, villages and
// towns, the dice, and how each player is doing (points on the board, how many cards and scrolls:
// what's in them stays on the phones). At the end, the scrolls are shown and the points counted.
(function () {
  Ark.loadCss('/games/hex-island/style.css');
  const ready = Ark.loadScript('/games/hex-island/island.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  const DOING = {
    settle: (v) => (v.placing === 'village' ? ' sets out a village' : ' lays a road beside it'),
    roll: () => ' rolls',
    bandit: () => ' moves the bandit',
    build: () => ' builds',
    roads: () => ' lays free roads',
    harvest: () => ' takes two cards',
    market: () => ' corners the market',
  };

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const I = window.ArkHexIsle;
    const who = function (s) { return nameOf(v, s); };
    const side = function (s) {
      return '<div class="hx-player' + (v.turn === s && v.phase !== 'over' ? ' turn' : '') + '"><div class="hx-pname">' + nameOf(v, s) + '</div><b>' + v.points[s] + '</b>' +
        '<div class="hx-pstats">' + I.stats(v, s) + '</div>' +
        (v.reveal ? '<div class="hx-reveal">' + (v.reveal[s].map(function (k) { return I.SCROLL[k][0]; }).join(' ') || 'no scrolls') + '</div>' : '') + '</div>';
    };
    let say;
    if (v.phase === 'over') {
      say = v.winner === null ? '<span class="ark-result draw">A draw!</span>' : '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins! 🏆</span>';
    } else {
      const secs = v.timed ? ' · <span class="hx-secs">' + Math.ceil(Math.max(0, v.timeLeftMs - (Date.now() - gotAt)) / 1000) + 's</span>' : '';
      say = nameOf(v, v.turn) + DOING[v.phase](v) + secs;
    }
    root.innerHTML = '<div class="hx-boardbox">' + I.board(v) + '</div>' +
      '<div class="hx-panel">' + side(0) + side(1) +
      '<div class="hx-goal muted">First to ' + v.goal + ' points</div>' +
      '<div class="hx-say">' + say + '</div>' +
      (v.dice ? '<div class="hx-roll">' + I.dice(v, who) + '</div>' : '') +
      '<div class="hx-log">' + v.log.slice().reverse().map(function (l) { return '<div>' + I.logLine(v, l, who) + '</div>'; }).join('') + '</div>' +
      I.costs() +
      '</div>';
  }

  const built = (v) => Object.keys(v.buildings).length + Object.values(v.buildings).filter((b) => b.town).length + Object.keys(v.roads).length;

  Ark.register('host', 'hex-island', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.dice && (!prev.dice || prev.phase === 'roll')) return [v.dice.n === 7 ? 'boom' : 'drop'];
      if (v.bandit !== prev.bandit) return ['whoosh'];
      if (v.points[0] + v.points[1] > prev.points[0] + prev.points[1]) return ['point'];
      if (built(v) > built(prev)) return ['knock'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'hx-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (!root || !view || !view.timed || view.phase === 'over') return;
        const s = Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000);
        root.querySelectorAll('.hx-secs').forEach(function (c) { c.textContent = s + 's'; });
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
    },
  });
})();
