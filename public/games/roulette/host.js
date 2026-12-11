(function () {
  Ark.loadCss('/games/roulette/style.css');
  const ready = Ark.loadScript('/games/roulette/table.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let angle = 0; // the wheel's turn so far (degrees)
  let spunFor = '';

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  /** The wheel as an SVG: 37 pockets round a circle, 0 at the top. */
  function wheelSvg() {
    const R = window.ArkRoulette;
    const step = 360 / 37;
    let out = '<svg viewBox="-100 -100 200 200"><circle r="99" fill="#5a3a18" stroke="#c8a24a" stroke-width="2"/>';
    R.WHEEL.forEach(function (n, i) {
      const a0 = ((i - 0.5) * step - 90) * Math.PI / 180;
      const a1 = ((i + 0.5) * step - 90) * Math.PI / 180;
      const p = function (r, a) { return (r * Math.cos(a)).toFixed(2) + ' ' + (r * Math.sin(a)).toFixed(2); };
      const fill = { red: '#c9302c', black: '#22252e', green: '#1b8a45' }[R.colour(n)];
      out += '<path d="M ' + p(60, a0) + ' L ' + p(94, a0) + ' A 94 94 0 0 1 ' + p(94, a1) + ' L ' + p(60, a1) + ' A 60 60 0 0 0 ' + p(60, a0) + ' Z" fill="' + fill + '" stroke="#c8a24a" stroke-width="0.6"/>';
      const mid = i * step;
      out += '<text x="0" y="-82" transform="rotate(' + mid.toFixed(2) + ')" text-anchor="middle" dominant-baseline="middle" fill="#fff" font-size="8" font-weight="800">' + n + '</text>';
    });
    return out + '<circle r="60" fill="#3a2a14"/></svg>';
  }

  function player(v, s) {
    let body = '';
    if (v.phase === 'bet') body = '<span class="state">' + (v.done[s] ? '✓ Bets down' : '🪙 Placing bets…') + (v.betCount[s] ? ' (' + v.betCount[s] + (v.betCount[s] === 1 ? ' bet)' : ' bets)') : '') + '</span>';
    else if (v.result) {
      const r = v.result;
      const bets = Object.keys(r.bets[s]).map(function (spot) {
        const win = r.won[s] && v.phase === 'paid' && betWins(spot, r.n);
        return '<span class="rl-bet' + (win ? ' win' : '') + '">' + esc(window.ArkRoulette.name(spot)) + ' · ' + r.bets[s][spot] + '</span>';
      }).join('');
      const net = r.net[s];
      body = '<div class="rl-bets">' + (bets || '<span class="state">No bets this spin</span>') + '</div>' +
        (v.phase === 'paid' && r.staked[s] ? '<span class="net ' + (net >= 0 ? 'up' : 'down') + '">' + (net >= 0 ? '+' : '−') + Math.abs(net) + '</span>' : '');
    }
    return '<div class="rl-player"><header>' + nameOf(v, s) + '</header><span class="chips">🪙 ' + v.chips[s] + '</span>' + body + '</div>';
  }

  // (Only to light up the winning bets; the server pays.)
  function betWins(spot, n) {
    const R = window.ArkRoulette;
    if (spot[0] === 'n') return Number(spot.slice(1)) === n;
    if (n === 0) return false;
    const red = R.REDS.indexOf(n) >= 0;
    return { red: red, black: !red, odd: n % 2 === 1, even: n % 2 === 0, low: n <= 18, high: n >= 19, d1: n <= 12, d2: n > 12 && n <= 24, d3: n > 24, c1: n % 3 === 1, c2: n % 3 === 2, c3: n % 3 === 0 }[spot];
  }

  function render() {
    if (!root || !view || !window.ArkRoulette) return;
    const v = view;
    const R = window.ArkRoulette;
    if (!root.querySelector('svg')) root.querySelector('.rl-wheel').innerHTML = wheelSvg();
    const wheel = root.querySelector('.rl-wheel');
    const hub = root.querySelector('.rl-hub');
    // Spin the wheel to bring the number under the pointer (a few whole turns first).
    if (v.result && spunFor !== v.spin + ':' + v.result.n) {
      spunFor = v.spin + ':' + v.result.n;
      const step = 360 / 37;
      const want = -R.WHEEL.indexOf(v.result.n) * step;
      let next = angle - 360 * 5;
      next -= ((next - want) % 360 + 360) % 360;
      angle = next;
      wheel.classList.toggle('turn', v.phase === 'spin');
      wheel.style.transform = 'rotate(' + angle + 'deg)';
    }
    const shown = v.phase === 'paid' || v.phase === 'over' ? (v.result ? v.result.n : null) : null;
    hub.className = 'rl-hub' + (shown === null ? '' : ' ' + R.colour(shown));
    hub.textContent = shown === null ? '' : shown;
    const left = Math.max(0, v.timeLeftMs - (Date.now() - gotAt));
    let say = '';
    if (v.phase === 'bet') say = 'Place your bets' + (left > 0 ? ' · ⏱ ' + Math.ceil(left / 1000) + ' s' : '');
    else if (v.phase === 'spin') say = 'No more bets!';
    else if (v.phase === 'paid') say = v.result.n + ' ' + { red: 'red', black: 'black', green: '(zero)' }[R.colour(v.result.n)];
    else if (v.phase === 'over') say = v.winner === null ? '<span class="ark-result draw">Level on chips: a draw!</span>' : '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    const hist = v.history.map(function (n) { return '<span class="rl-num ' + R.colour(n) + '">' + n + '</span>'; }).join('');
    root.querySelector('.rl-side').innerHTML = '<div class="rl-top"><span>Spin <b>' + v.spin + '</b> of ' + v.spins + '</span></div>' +
      '<div class="rl-players">' + player(v, 0) + player(v, 1) + '</div>' +
      '<div class="rl-say">' + say + '</div>' +
      '<div class="rl-history">' + (hist ? 'Last numbers: ' + hist : '') + '</div>';
  }

  Ark.register('host', 'roulette', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'spin' && prev.phase !== 'spin') return ['whoosh'];
      if (v.phase === 'paid' && prev.phase !== 'paid') return [v.result.won[0] + v.result.won[1] > 0 ? 'coin' : 'drop'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'rl-host';
      root.innerHTML = '<div class="rl-wheelbox"><div class="rl-pointer"></div><div class="rl-wheel"></div><div class="rl-hub"></div></div><div class="rl-side"></div>';
      el.appendChild(root);
      tick = setInterval(render, 1000);
      ready.then(render);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; spunFor = ''; angle = 0; },
  });
})();
