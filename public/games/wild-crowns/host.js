(function () {
  Ark.loadCss('/games/wild-crowns/style.css');
  const ready = Ark.loadScript('/games/wild-crowns/crowns.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';
  const wildName = (w) => ArkCrowns.rankText(w) + (w === 6 ? 'es' : 's');

  function seat(v, s) {
    const C = ArkCrowns;
    const on = v.turn === s && v.phase === 'play';
    const backs = Array.from({ length: v.handSizes[s] }, function () { return C.card(''); }).join('');
    return '<section class="wc-seat p' + (s + 1) + (on ? ' turn' : '') + '"><header>' + nameOf(v, s) + '<span>' + v.totals[s] + ' pts</span></header>' +
      '<div class="back-row">' + backs + (v.out === s && v.phase === 'play' ? '<span class="out" style="margin-left:1rem">Out! 👑</span>' : '') +
      (on && v.timed && v.timeLeftMs ? '<span style="margin-left:auto">⏱ <span class="wc-clock">' + secsLeft() + 's</span></span>' : '') + '</div></section>';
  }

  function say(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins the match!</span>';
    if (v.phase === 'roundEnd') return v.result.out === null ? 'Nobody went out' : nameOf(v, v.result.out) + ' went out! Next hand soon…';
    const m = v.lastMove;
    if (!m) return nameOf(v, v.turn) + ' starts';
    const who = nameOf(v, m.by);
    if (m.kind === 'draw') return who + (m.from === 'discard' ? ' takes the discard' : ' draws from the deck');
    if (m.out) return who + ' goes out! 👑 ' + nameOf(v, 1 - m.by) + ' has one last turn';
    return who + ' throws away a card' + (m.late ? ' (out of time)' : '');
  }

  function reveal(v) {
    const C = ArkCrowns;
    const r = v.result;
    const side = function (s) {
      const row = r.rows[s];
      const groups = row.groups.map(function (g) { return '<span class="wc-group">' + g.map(function (i) { return C.card(row.hand[i], r.wild); }).join('') + '</span>'; }).join('');
      const loose = row.loose.length ? '<span class="loose">' + row.loose.map(function (i) { return C.card(row.hand[i], r.wild); }).join('') + '</span>' : '';
      return '<section><header>' + nameOf(v, s) + '<span>' + (r.out === s ? 'Out! 0' : '+' + row.points) + '</span></header><div class="cards">' + groups + loose + '</div></section>';
    };
    return '<div class="wc-reveal">' + side(0) + side(1) + '</div>';
  }

  function history(v) {
    const cols = v.history.map(function (_, k) { return '<th>' + (k + 1) + '</th>'; }).join('');
    const row = function (s) { return '<tr><td>' + nameOf(v, s) + '</td>' + v.history.map(function (h) { return '<td>' + h[s] + '</td>'; }).join('') + '<td><b>' + v.totals[s] + '</b></td></tr>'; };
    return '<table class="wc-history"><tr><th></th>' + cols + '<th>Total</th></tr>' + row(0) + row(1) + '</table>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const C = ArkCrowns;
    let mid = '<div class="wc-mid">';
    mid += '<div class="wc-wild">Hand ' + v.round + ' of ' + v.rounds + ' · <span>👑 ' + wildName(v.wild) + ' are wild</span></div>';
    if (v.result && (v.phase === 'roundEnd' || v.phase === 'over')) mid += reveal(v) + history(v);
    else {
      const top = v.discardTop;
      mid += '<div class="wc-piles"><div>' + C.card('') + '<span>Deck ' + v.deck + '</span></div>' +
        '<div>' + (top ? C.card(top, v.wild, v.lastMove && v.lastMove.kind === 'discard' ? 'new' : '') : '') + '<span>Discard</span></div></div>';
      mid += '<div style="opacity:.75">Sets of a rank, runs in one suit, three cards or more. Lowest total wins.</div>';
    }
    mid += '</div>';
    root.innerHTML = '<div class="wc-table"><div class="wc-seats">' + seat(v, 0) + seat(v, 1) + '</div>' + mid + '<div class="wc-say">' + say(v) + '</div></div>';
  }

  Ark.register('host', 'wild-crowns', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') return ['reveal'];
      if (v.n > prev.n && v.lastMove) return [v.lastMove.out ? 'correct' : 'drop'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'wc-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.wc-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
