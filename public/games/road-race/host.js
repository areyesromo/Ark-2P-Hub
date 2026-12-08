(function () {
  Ark.loadCss('/games/road-race/style.css');
  const ready = Ark.loadScript('/games/road-race/road.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, slot) => '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';

  function lane(v, s) {
    const R = ArkRoad;
    const car = v.cars[s];
    const pct = Math.min(94, 3 + car.km / 1000 * 88);
    const safes = car.safeties.map(function (c) { return R.card(c); }).join('');
    return '<section class="rr-lane p' + (s + 1) + (v.turn === s && v.phase === 'play' ? ' turn' : '') + '"><div class="rr-who"><header>' + nameOf(v, s) + '</header>' +
      '<div>' + v.totals[s] + ' pts · ' + v.handSizes[s] + ' cards' + (v.turn === s && v.phase === 'play' && v.timed && v.timeLeftMs ? ' · ⏱ <span class="rr-clock">' + secsLeft() + 's</span>' : '') + '</div>' +
      '<div class="state">' + R.status(car) + '</div><div class="safes">' + safes + '</div></div>' +
      '<div class="rr-road"><div class="dash"></div><span class="car" style="left:' + pct + '%">' + (s === 0 ? '🚗' : '🚙') + '</span>' +
      '<span class="kmtag p' + (s + 1) + '-text" style="left:' + pct + '%">' + car.km + ' km</span></div></section>';
  }

  function say(v) {
    const R = ArkRoad;
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins, ' + v.totals[v.winner] + ' to ' + v.totals[1 - v.winner] + '</span>';
    if (v.phase === 'handEnd') return v.result.finisher === null ? 'The cards ran out!' : nameOf(v, v.result.finisher) + ' reaches 1000 km!';
    const m = v.lastMove;
    if (!m) return nameOf(v, v.turn) + ' starts: a Green Light first';
    const who = nameOf(v, m.by);
    const name = R.INFO[m.card].name;
    if (m.kind === 'discard') return who + ' throws away ' + name + (m.late ? ' (out of time)' : '');
    if (m.kind === 'distance') return who + ' drives ' + name;
    if (m.kind === 'hazard') return m.countered ? who + ' plays ' + name + '… ' + nameOf(v, 1 - m.by) + ' counters with the ' + R.INFO[m.countered].name + '!' : who + ' hits ' + nameOf(v, 1 - m.by) + ' with ' + name + '!';
    if (m.kind === 'safety') return who + ' plays the ' + name + ' (and goes again)';
    return who + ' plays ' + name;
  }

  function scores(v) {
    const r = v.result.rows;
    const rows = [['Distance', 'km'], ['Safeties', 'safeties'], ['Counters', 'counters'], ['Trip done', 'trip'], ['After the deck ran out', 'late'], ['No 200s', 'safe'], ['Shutout', 'shutout']];
    return '<table class="rr-scores"><tr><th></th><th>' + nameOf(v, 0) + '</th><th>' + nameOf(v, 1) + '</th></tr>' +
      rows.filter(function (x) { return r[0][x[1]] || r[1][x[1]]; }).map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + r[0][x[1]] + '</td><td>' + r[1][x[1]] + '</td></tr>'; }).join('') +
      '<tr class="total"><td>This hand</td><td>' + r[0].total + '</td><td>' + r[1].total + '</td></tr>' +
      '<tr class="total"><td>Total</td><td>' + v.totals[0] + '</td><td>' + v.totals[1] + '</td></tr></table>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const R = ArkRoad;
    const m = v.lastMove;
    let mid = '<div class="rr-mid"><div class="deck">' + '<span class="rr-card" style="--k:#555;background:#2b4a7a;color:#fff"><i>🛣️</i></span><span>Deck ' + v.deck + '</span></div>';
    if (v.result && (v.phase === 'handEnd' || v.phase === 'over')) mid += scores(v);
    else if (m) mid += R.card(m.card, 'new');
    mid += '<div class="rr-say">' + say(v) + '<div style="font-size:1rem;opacity:.8;margin-top:.3rem">Hand ' + v.round + ' · first to ' + v.target + '</div></div></div>';
    root.innerHTML = '<div class="rr-table">' + lane(v, 0) + mid + lane(v, 1) + '</div>';
  }

  Ark.register('host', 'road-race', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'handEnd' && prev.phase !== 'handEnd') return ['reveal'];
      if (v.n > prev.n && v.lastMove) {
        const k = v.lastMove.kind;
        if (k === 'hazard') return [v.lastMove.countered ? 'correct' : 'crash'];
        if (k === 'distance') return ['go'];
        return ['drop'];
      }
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'rr-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.rr-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
