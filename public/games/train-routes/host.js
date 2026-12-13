// Train Routes on the TV (server/games/train-routes.js): the map with everyone's trains on it, the
// five face-up cards, and how each player is doing (points, trains left, how many cards and tickets:
// what's in them stays on the phones). At the end, everyone's tickets and the final count.
(function () {
  Ark.loadCss('/games/train-routes/style.css');
  const ready = Ark.loadScript('/games/train-routes/map.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';
  const town = (v, k) => esc(v.cities[k].name);

  function line(v, l) {
    if (l.ev === 'draw') return nameOf(v, l.slot) + ' draws ' + (l.card ? window.ArkTrains.cardHtml(l.card, undefined, 'tiny') : 'from the deck');
    if (l.ev === 'claim') {
      const r = v.routes[l.route];
      return nameOf(v, l.slot) + ' claims ' + town(v, r[0]) + '–' + town(v, r[1]) + ' (+' + l.pts + ')';
    }
    return nameOf(v, l.slot) + ' keeps ' + l.n + (l.n === 1 ? ' new ticket' : ' new tickets');
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const T = window.ArkTrains;
    const side = function (s) {
      return '<div class="tr-player' + (v.turn === s && v.phase === 'play' ? ' turn' : '') + '"><div class="tr-pname">' + nameOf(v, s) + '</div><b>' + v.points[s] + '</b>' +
        '<div class="tr-pstats">🚂 ' + v.trains[s] + ' · 🃏 ' + v.handSizes[s] + ' · 🎫 ' + v.ticketCounts[s] + '</div></div>';
    };
    let say;
    let extra = '';
    if (v.phase === 'over') {
      const r = v.result;
      say = v.winner === null ? '<span class="ark-result draw">A draw!</span>' : '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins!</span>';
      extra = '<div class="tr-final">' + [0, 1].map(function (s) {
        return '<div><h3>' + nameOf(v, s) + ' <b>' + r.total[s] + '</b></h3><div>Routes ' + r.routes[s] + ' · Tickets ' + (r.ticketPts[s] >= 0 ? '+' : '') + r.ticketPts[s] +
          (r.bonus[s] ? ' · Longest line +' + r.bonus[s] : '') + '</div>' +
          r.tickets[s].map(function (t) { return '<div class="tr-tix ' + (t.done ? 'done' : 'miss') + '">' + (t.done ? '✓' : '✗') + ' ' + town(v, t.a) + ' – ' + town(v, t.b) + ' <b>' + (t.done ? '+' : '−') + t.pts + '</b></div>'; }).join('') + '</div>';
      }).join('') + '</div>';
    } else if (v.phase === 'tickets') {
      say = 'Choosing tickets…';
    } else {
      const secs = v.timed ? ' · <span class="tr-secs">' + Math.ceil(Math.max(0, v.timeLeftMs - (Date.now() - gotAt)) / 1000) + 's</span>' : '';
      const doing = v.phase === 'keep' ? ' picks tickets' : v.drawn ? ' draws a second card' : '\'s turn';
      say = nameOf(v, v.turn) + doing + secs + (v.lastTurns !== null ? '<div class="tr-last">Last turns!</div>' : '');
    }
    root.innerHTML = '<div class="tr-mapbox">' + T.map(v) + '</div>' +
      '<div class="tr-panel">' + side(0) + side(1) + '<div class="tr-say">' + say + '</div>' +
      (v.phase === 'over' ? extra : '<div class="tr-market">' + v.market.map(function (c) { return T.cardHtml(c); }).join('') +
        '<span class="tr-deck">🂠<small>' + v.deckLeft + '</small></span></div>' +
        '<div class="tr-log">' + v.log.slice().reverse().map(function (l) { return '<div>' + line(v, l) + '</div>'; }).join('') + '</div>') +
      '</div>';
  }

  Ark.register('host', 'train-routes', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.points[0] + v.points[1] > prev.points[0] + prev.points[1]) return ['point'];
      if (v.handSizes[0] + v.handSizes[1] > prev.handSizes[0] + prev.handSizes[1]) return ['drop'];
      if (v.phase === 'play' && prev.phase === 'tickets') return ['start'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'tr-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (!root || !view || !view.timed || view.phase === 'over') return;
        const s = Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000);
        root.querySelectorAll('.tr-secs').forEach(function (c) { c.textContent = s + 's'; });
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
