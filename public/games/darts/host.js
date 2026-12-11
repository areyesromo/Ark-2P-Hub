(function () {
  Ark.loadCss('/games/darts/style.css');
  const ready = Ark.loadScript('/games/darts/board.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let viewAt = 0;
  let raf = 0;

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }
  function dartsLine(list) {
    return list.map(function (d) { return '<span class="dt-chip' + (d.good ? ' good' : d.score === 0 ? ' miss' : '') + '">' + d.label + '</span>'; }).join('');
  }
  function leftOf(v, s) {
    if (v.mode !== 'clock') return v.left[s];
    return v.left[s] > 21 ? '✓' : v.left[s] === 21 ? 'Bull' : v.left[s];
  }

  function side(v, s) {
    const turn = v.turn === s && v.phase !== 'over';
    return '<div class="dt-side' + (turn ? ' on p' + (s + 1) : '') + '"><div class="dt-name">' + nameOf(v, s) + '</div>' +
      '<div class="dt-left">' + leftOf(v, s) + '</div>' +
      '<div class="muted">' + (v.mode === 'clock' ? 'next' : 'to go') + (v.legsToWin > 1 ? ' · legs ' + v.legsWon[s] + '/' + v.legsToWin : '') + '</div>' +
      '<div class="dt-darts">' + dartsLine(turn ? v.darts : v.last[s]) + '</div></div>';
  }

  function hand() {
    raf = 0;
    const v = view;
    const el = root && root.querySelector('.dt-hand');
    if (!el || !v || !window.ArkDartboard) return;
    if (v.phase === 'aim') {
      const t = v.now + (performance.now() - viewAt);
      const s = window.ArkDartboard.swayAt(t, v.t0, v.seeds[v.turn]);
      el.setAttribute('transform', 'translate(' + (v.aim.x + s[0]).toFixed(4) + ' ' + (v.aim.y + s[1]).toFixed(4) + ')');
      el.style.display = '';
      const clk = root.querySelector('.dt-clock');
      if (clk) clk.textContent = Math.ceil(Math.max(0, v.leftMs - (performance.now() - viewAt)) / 1000) + ' s';
      raf = requestAnimationFrame(hand);
    } else el.style.display = 'none';
  }

  function draw() {
    const v = view;
    const B = window.ArkDartboard;
    if (!v || !root || !B) return;
    const t = v.turn;
    let say = '';
    if (v.phase === 'countdown') say = 'Leg ' + v.leg + ': ' + nameOf(v, t) + ' throws first' + (v.mode === 'clock' ? ' · hit 1 to 20, then the bull' : ' · finish on a double');
    else if (v.phase === 'aim' || v.phase === 'land') say = nameOf(v, t) + ' · dart ' + Math.min(3, v.darts.length + (v.phase === 'aim' ? 1 : 0)) + ' of 3 <span class="dt-clock muted"></span>';
    if (v.bust) say = nameOf(v, t) + ' <span class="bad">BUST!</span> The turn doesn\'t count';
    if (v.phase === 'turnOver' && !v.bust) say = nameOf(v, t) + ' scored ' + v.darts.reduce(function (a, d) { return a + (v.mode === 'clock' ? (d.good ? 1 : 0) : d.score); }, 0) + (v.mode === 'clock' ? ' numbers' : '');
    if (v.phase === 'legOver') say = nameOf(v, v.legWinner) + ' wins the leg! 🎯';
    if (v.phase === 'over') say = v.winner === null ? '<span class="ark-result draw">A draw</span>' : '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins! 🏆</span> <small class="muted">Rematch from a phone or with A</small>';
    const darts = v.darts.map(function (d) { return '<g transform="translate(' + d.x + ' ' + d.y + ')"><circle r="0.04" class="dt-dart p' + (t + 1) + '"/></g>'; }).join('');
    const aim = v.phase === 'aim' ? '<g transform="translate(' + v.aim.x + ' ' + v.aim.y + ')" class="dt-aim p' + (t + 1) + '"><circle r="0.06"/><path d="M-0.1 0H-0.03M0.03 0H0.1M0 -0.1V-0.03M0 0.03V0.1"/></g>' : '';
    root.innerHTML = '<div class="dt-row">' + side(v, 0) +
      '<svg class="dt-board" viewBox="-1.35 -1.35 2.7 2.7">' + B.boardSvg() + aim + darts +
      '<g class="dt-hand" style="display:none"><circle r="0.035" class="dt-tip p' + (t + 1) + '"/><path d="M0.02 0.02L0.16 0.16" class="dt-flight"/></g></svg>' +
      side(v, 1) + '</div><div class="dt-say">' + say + '</div>';
    if (!raf) hand();
  }

  Ark.register('host', 'darts', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'legOver' && prev.phase !== 'legOver') return ['point'];
      if (v.bust && !prev.bust) return ['wrong'];
      if (v.darts.length > prev.darts.length) return ['knock'];
      return [];
    },
    padHint: 'D-pad moves your aim · A throws (time it with the sway)',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.phase !== 'aim' || v.turn !== slot) return null;
      if (btn === 'A') return { type: 'throw' };
      const step = 0.035;
      const d = { UP: [0, -step], DOWN: [0, step], LEFT: [-step, 0], RIGHT: [step, 0] }[btn];
      return d ? { type: 'aim', x: v.aim.x + d[0], y: v.aim.y + d[1] } : null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'dt-host';
      el.appendChild(root);
      ready.then(draw);
    },
    update: function (v) {
      view = v;
      viewAt = performance.now();
      draw();
    },
    unmount: function () { cancelAnimationFrame(raf); raf = 0; root = view = null; },
  });
})();
