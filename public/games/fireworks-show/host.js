(function () {
  Ark.loadCss('/games/fireworks-show/style.css');
  const ready = Ark.loadScript('/games/fireworks-show/cards.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function draw() {
    const v = view;
    const F = window.ArkFireworks;
    if (!v || !root || !F) return;
    const over = v.phase === 'over';
    const shows = v.colours.map(function (c) {
      const n = v.fireworks[c];
      return '<div class="fw-show">' + (n ? F.face(c, n, n === 5 ? 'done' : '') : '<div class="fw-card fw-empty fw-' + c + '"><i>' + F.ICONS[c] + '</i></div>') + '</div>';
    }).join('');
    const hand = function (s) {
      const cards = over ? v.hands[s].map(function (c) { return F.face(c.c, c.v); }) : v.known[s].map(function (k) { return F.back(k); });
      return '<div class="fw-seat p' + (s + 1) + (v.turn === s && !over ? ' turn' : '') + '"><div class="fw-name">' + nameOf(v, s) + (v.turn === s && !over ? ' <span class="muted">· to play</span>' : '') + '</div><div class="fw-hand">' + cards.join('') + '</div></div>';
    };
    const thrown = v.colours.map(function (c) {
      const these = v.discards.filter(function (d) { return d.c === c; }).sort(function (a, b) { return a.v - b.v; });
      return these.length ? '<span class="fw-thrown-row">' + these.map(function (d) { return F.face(d.c, d.v, 'mini'); }).join('') + '</span>' : '';
    }).join('');
    const line = over
      ? '<div class="fw-big ark-result ' + (v.score >= v.maxScore ? 'won' : v.stars ? 'draw' : 'lost') + '">' + v.score + ' of ' + v.maxScore + ' cards went up</div><div class="fw-stars">' + F.stars(v.stars) + '</div>'
      : '<div class="fw-said">' + F.said(v, function (s) { return nameOf(v, s); }) + '</div>' + (v.finalTurns !== null ? '<div class="fw-warn">The deck\'s empty: ' + v.finalTurns + (v.finalTurns === 1 ? ' turn' : ' turns') + ' left!</div>' : '');
    root.innerHTML =
      '<div class="fw-top"><span>🎆 <b>' + v.score + '</b> / ' + v.maxScore + '</span><span>💡 ' + v.hints + ' / ' + v.maxHints + '</span><span>' + F.fuses(v) + '</span><span>🂠 ' + v.deckLeft + ' left</span></div>' +
      '<div class="fw-shows">' + shows + '</div>' +
      '<div class="fw-line">' + line + '</div>' +
      '<div class="fw-seats">' + hand(0) + hand(1) + '</div>' +
      (thrown ? '<div class="fw-thrown"><span class="muted">Thrown away</span>' + thrown + '</div>' : '') +
      (over ? '<p class="muted">Play again from a phone or with A.</p>' : '');
  }

  Ark.register('host', 'fireworks-show', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.moveNo === prev.moveNo || !v.last) return [];
      if (v.last.type === 'play') return v.last.ok ? ['correct'] : ['boom'];
      return v.last.type === 'hint' ? ['reveal'] : ['drop'];
    },
    padHint: 'Play on your phones (your partner\'s cards are on yours)',
    pad: function (btn, v) {
      return v.phase === 'over' && (btn === 'A' || btn === 'START') ? { type: 'rematch' } : null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'fw-host';
      el.appendChild(root);
      ready.then(draw);
    },
    update: function (v) { view = v; draw(); },
    unmount: function () { root = view = null; },
  });
})();
