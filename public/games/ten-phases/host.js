(function () {
  Ark.loadCss('/games/ten-phases/style.css');
  const ready = Ark.loadScript('/games/ten-phases/phases.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function seat(v, s) {
    const P = ArkPhases;
    const p = v.list[Math.min(v.at[s], v.list.length - 1)];
    const done = v.at[s] >= v.list.length;
    const ladder = v.list.map(function (_, k) { return '<i class="' + (k < v.at[s] ? 'done' : k === v.at[s] ? 'now' : '') + '"></i>'; }).join('');
    const backs = Array.from({ length: v.handSizes[s] }, function () { return P.card('', 'back'); }).join('');
    const on = v.turn === s && v.phase === 'play';
    return '<section class="tp-seat p' + (s + 1) + (on ? ' turn' : '') + '"><header>' + nameOf(v, s) + '<span>' + v.totals[s] + ' pts</span></header>' +
      '<div class="ph">' + (done ? 'All phases done!' : 'Phase ' + (p + 1) + ' <em>' + P.phaseText(p) + '</em>') + (v.laid[s] ? ' ✅' : '') + '</div>' +
      '<div class="tp-ladder">' + ladder + '</div>' +
      '<div class="back-row">' + backs + (on && v.timed && v.timeLeftMs ? '<span style="margin-left:auto">⏱ <span class="tp-clock">' + secsLeft() + 's</span></span>' : '') + '</div></section>';
  }

  function laid(v, s) {
    const P = ArkPhases;
    const gs = v.groups.filter(function (g) { return g.owner === s; });
    if (!gs.length) return '<div class="tp-laid"><span class="none">' + nameOf(v, s) + '’s phase isn’t down yet</span></div>';
    return '<div class="tp-laid">' + gs.map(function (g) {
      return '<div class="tp-group"><header>' + P.groupLabel(g) + '</header><div class="cards">' + g.cards.map(function (c) { return P.card(c); }).join('') + '</div></div>';
    }).join('') + '</div>';
  }

  function say(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins the match!</span>';
    if (v.phase === 'handEnd') return v.result.out === null ? 'Nobody went out' : nameOf(v, v.result.out) + ' went out!';
    const m = v.lastMove;
    if (!m) return nameOf(v, v.turn) + ' starts';
    const who = nameOf(v, m.by);
    if (m.kind === 'draw') return who + (m.from === 'discard' ? ' takes the discard' : ' draws from the deck');
    if (m.kind === 'lay') return who + ' lays down phase ' + (m.phase + 1) + '!';
    if (m.kind === 'hit') return who + ' adds a card to ' + (m.owner === m.by ? 'their' : nameOf(v, m.owner) + '’s') + ' group';
    if (m.skip) return who + ' skips ' + nameOf(v, 1 - m.by) + '! (and goes again)';
    return who + ' throws away a card' + (m.late ? ' (out of time)' : '');
  }

  function scores(v) {
    const r = v.result.rows;
    const cell = function (s) { return '<td>' + (r[s].laid ? '✅ phase ' + (r[s].phase + 1) : '❌ phase ' + (r[s].phase + 1)) + '</td>'; };
    return '<table class="tp-scores"><tr><th></th><th>' + nameOf(v, 0) + '</th><th>' + nameOf(v, 1) + '</th></tr>' +
      '<tr><td>Phase</td>' + cell(0) + cell(1) + '</tr>' +
      '<tr><td>Cards left</td><td>' + r[0].points + '</td><td>' + r[1].points + '</td></tr>' +
      '<tr><td><b>Total</b></td><td><b>' + v.totals[0] + '</b></td><td><b>' + v.totals[1] + '</b></td></tr></table>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const P = ArkPhases;
    let mid = '<div class="tp-mid">';
    if (v.result && (v.phase === 'handEnd' || v.phase === 'over')) mid += scores(v);
    else {
      const top = v.discardTop;
      mid += '<div class="piles"><div>' + P.card('', 'back') + '<span>Deck ' + v.deck + '</span></div>' +
        '<div>' + (top ? P.card(top, v.lastMove && v.lastMove.kind === 'discard' ? 'new' : '') : '') + '<span>Discard</span></div></div>';
    }
    mid += '<div style="opacity:.8">Hand ' + v.round + (v.list.length < 10 ? ' · quick game' : '') + '</div></div>';
    root.innerHTML = '<div class="tp-table"><div class="tp-seats">' + seat(v, 0) + seat(v, 1) + '</div>' +
      '<div class="tp-board">' + laid(v, 0) + mid + laid(v, 1) + '</div>' +
      '<div class="tp-say">' + say(v) + '</div></div>';
  }

  Ark.register('host', 'ten-phases', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'handEnd' && prev.phase !== 'handEnd') return ['reveal'];
      if (v.n > prev.n && v.lastMove) {
        const k = v.lastMove.kind;
        if (k === 'lay') return ['correct'];
        if (v.lastMove.skip) return ['wrong'];
        return ['drop'];
      }
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'tp-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.tp-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
