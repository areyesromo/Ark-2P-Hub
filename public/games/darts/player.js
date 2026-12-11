(function () {
  Ark.loadCss('/games/darts/style.css');
  const ready = Ark.loadScript('/games/darts/board.js');

  let root = null;
  let api = null;
  let view = null;
  let viewAt = 0;
  let raf = 0;
  let aim = null; // (your aim while you drag, ahead of the server)
  let sentAt = 0;
  let key = '';

  function hand() {
    raf = 0;
    const v = view;
    const el = root && root.querySelector('.dt-hand');
    if (!el || !v || v.phase !== 'aim' || !window.ArkDartboard) return;
    const a = aim || v.aim;
    const t = v.now + (performance.now() - viewAt);
    const s = window.ArkDartboard.swayAt(t, v.t0, v.seeds[v.turn]);
    el.setAttribute('transform', 'translate(' + (a.x + s[0]).toFixed(4) + ' ' + (a.y + s[1]).toFixed(4) + ')');
    raf = requestAnimationFrame(hand);
  }

  function leftOf(v, s) {
    if (v.mode !== 'clock') return v.left[s];
    return v.left[s] > 21 ? '✓' : v.left[s] === 21 ? 'Bull' : v.left[s];
  }

  function draw() {
    const v = view;
    const B = window.ArkDartboard;
    if (!v || !root || !B) return;
    const me = v.you;
    const mine = v.turn === me && v.phase === 'aim';
    let html = '<div class="dt-ptop"><span>You <b>' + leftOf(v, me) + '</b></span><span class="muted">' + (v.mode === 'clock' ? 'Round the Clock' : v.mode) + '</span><span>Them <b>' + leftOf(v, 1 - me) + '</b></span></div>';
    if (v.phase === 'over') {
      html += v.winner === me ? '<div class="dt-big ark-result won">You win! 🏆</div>' : '<div class="dt-big ark-result lost">You lose</div>';
      root.innerHTML = html + '<button class="primary rematch">Rematch</button>';
      return;
    }
    let msg = v.turn === me ? 'Your turn' : 'Their turn: watch the TV';
    if (mine) msg = 'Dart ' + (v.darts.length + 1) + ': tap or drag to aim, then throw as the hand swings through';
    if (v.bust && v.turn === me) msg = '<span class="bad">Bust!</span>';
    const a = aim || v.aim;
    const darts = v.turn === me ? v.darts.map(function (d) { return '<circle cx="' + d.x + '" cy="' + d.y + '" r="0.035" class="dt-dart me"/>'; }).join('') : '';
    html += '<svg class="dt-pboard' + (mine ? ' live' : '') + '" viewBox="-1.35 -1.35 2.7 2.7">' + B.boardSvg() + darts +
      (mine ? '<g transform="translate(' + a.x + ' ' + a.y + ')" class="dt-aim me"><circle r="0.06"/><path d="M-0.1 0H-0.03M0.03 0H0.1M0 -0.1V-0.03M0 0.03V0.1"/></g><g class="dt-hand"><circle r="0.035" class="dt-tip me"/></g>' : '') +
      '</svg><p class="dt-pmsg">' + msg + '</p>' +
      (mine ? '<button class="primary dt-throw">🎯 Throw</button>' : '');
    root.innerHTML = html;
    if (mine && !raf) hand();
  }

  function aimFrom(e) {
    const svg = root.querySelector('.dt-pboard.live');
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2.7 - 1.35;
    const y = ((e.clientY - r.top) / r.height) * 2.7 - 1.35;
    aim = { x: Math.max(-1.25, Math.min(1.25, x)), y: Math.max(-1.25, Math.min(1.25, y)) };
    const g = root.querySelector('.dt-aim');
    if (g) g.setAttribute('transform', 'translate(' + aim.x + ' ' + aim.y + ')');
    if (performance.now() - sentAt > 60) { sentAt = performance.now(); api.send({ type: 'aim', x: aim.x, y: aim.y }); }
  }

  Ark.register('player', 'darts', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'dt-phone';
      el.appendChild(root);
      let dragging = false;
      root.addEventListener('pointerdown', function (e) {
        if (!e.target.closest('.dt-pboard.live')) return;
        dragging = true;
        e.preventDefault();
        aimFrom(e);
      });
      root.addEventListener('pointermove', function (e) { if (dragging) aimFrom(e); });
      const up = function () {
        if (!dragging) return;
        dragging = false;
        if (aim) api.send({ type: 'aim', x: aim.x, y: aim.y });
      };
      root.addEventListener('pointerup', up);
      root.addEventListener('pointercancel', up);
      root.addEventListener('click', function (e) {
        const b = e.target.closest('button');
        if (!b || !view) return;
        if (b.classList.contains('rematch')) return api.send({ type: 'rematch' });
        if (b.classList.contains('dt-throw')) {
          if (aim) api.send({ type: 'aim', x: aim.x, y: aim.y });
          api.send({ type: 'throw' });
          if (api.vibrate) api.vibrate(20);
        }
      });
      ready.then(draw);
    },
    update: function (v) {
      const k = JSON.stringify([v.phase, v.turn, v.darts.length, v.left, v.leg, v.t0, v.bust]);
      if (!view || view.turn !== v.turn || view.leg !== v.leg) aim = null;
      view = v;
      viewAt = performance.now();
      if (k === key) return;
      key = k;
      draw();
    },
    unmount: function () { cancelAnimationFrame(raf); raf = 0; root = view = null; key = ''; },
  });
})();
