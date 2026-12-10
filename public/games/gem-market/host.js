(function () {
  Ark.loadCss('/games/gem-market/style.css');
  const ready = Ark.loadScript('/games/gem-market/gems.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function wealth(q) {
    const G = ArkGems;
    return '<div class="gm-wealth">' + G.COLOURS.concat('gold').map(function (c) {
      const own = c === 'gold' ? 0 : q.gems[c];
      return '<div><span class="owned c-' + c + (own ? '' : ' zero') + '">' + own + '</span>' + G.chip(c, q.chips[c], q.chips[c] ? '' : 'zero') + '</div>';
    }).join('') + '</div>';
  }

  function seat(v, s) {
    const G = ArkGems;
    const q = v.seats[s];
    const on = v.turn === s && (v.phase === 'play' || v.phase === 'return');
    const total = G.COLOURS.concat('gold').reduce(function (t, c) { return t + q.chips[c]; }, 0);
    return '<section class="gm-seat p' + (s + 1) + (on ? ' turn' : '') + '"><header>' + nameOf(v, s) + '<span class="pts">' + q.points + '</span></header>' +
      '<div>' + q.cards + (q.cards === 1 ? ' card · ' : ' cards · ') + total + ' chips' + (on && v.timed && v.timeLeftMs ? ' · ⏱ <span class="gm-clock">' + secsLeft() + 's</span>' : '') + '</div>' +
      wealth(q) +
      '<div class="hand">' + q.reserved.map(function (id) { return G.card(id); }).join('') + '</div>' +
      (q.patrons.length ? '<div class="won">' + q.patrons.map(function (id) { return G.patron(id); }).join('') + '</div>' : '') +
      '<div class="gm-say">' + say(v, s) + '</div></section>';
  }

  function say(v, s) {
    const G = ArkGems;
    if (v.phase === 'over') return v.winner === s ? '<span class="ark-result won">🏆 Wins!</span>' : '';
    const m = v.lastMove;
    if (!m || m.by !== s) return v.turn === s && v.phase === 'return' ? 'Over ten chips: giving some back…' : '';
    let t;
    if (m.kind === 'take') t = 'Takes ' + m.gems.map(function (c) { return G.NAMES[c]; }).join(', ');
    else if (m.kind === 'buy') t = 'Buys a card' + (G.CARDS[m.card].points ? ' (' + G.CARDS[m.card].points + ' pts)' : '');
    else if (m.kind === 'reserve') t = 'Reserves a card' + (m.gold ? ' and takes a gold' : '');
    else t = 'Passes';
    if (m.late) t += ' (out of time)';
    if (m.returned) t += '<br>Gives back ' + m.returned.length;
    if (m.patron !== undefined) t += '<br>👑 A patron visits! +3';
    return t;
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const G = ArkGems;
    let market = '<div class="gm-market"><div class="gm-patrons">' + v.patrons.map(function (id) { return G.patron(id); }).join('') + '</div>';
    for (let t = 2; t >= 0; t--) {
      market += '<div class="gm-row"><span class="deck">' + G.card(null) + '<span class="n">' + v.decks[t] + '</span></span>' +
        v.rows[t].map(function (id) { return G.card(id); }).join('') + '</div>';
    }
    market += '<div class="gm-supply">' + G.COLOURS.concat('gold').map(function (c) { return G.chip(c, v.supply[c]); }).join('') + '</div>';
    market += '<div style="text-align:center;font-weight:800;color:#fff">' + (v.lastRound ? '🏁 Last round!' : 'First to ' + v.target + ' points') + '</div></div>';
    root.innerHTML = seat(v, 0) + market + seat(v, 1);
  }

  Ark.register('host', 'gem-market', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.n > prev.n && v.lastMove) {
        const m = v.lastMove;
        if (m.patron !== undefined) return ['correct'];
        if (m.kind === 'buy') return ['point'];
        if (m.kind === 'take') return ['chalk'];
        return ['drop'];
      }
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'gm-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.gm-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
