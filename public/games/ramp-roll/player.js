// Ramp Roll on the phone: swipe up to roll (the swipe's angle aims, its speed is how hard), with
// the target board drawn above so you know where the 50 and the 100s are.
(function () {
  Ark.loadCss('/games/ramp-roll/style.css');

  const MAX_ANGLE = 0.32; // radians of swipe = a full aim
  const FULL_SPEED = 3.6; // pad heights a second = full power

  let root = null;
  let api = null;
  let view = null;
  let viewAt = 0;
  let key = '';
  let pts = null;
  let wake = 0;

  function targetSvg(v) {
    const cy = 1 - v.board.centre[1];
    let rings = '';
    const cols = ['#facc15', '#f97316', '#ef4444', '#a855f7'];
    for (let i = v.rings.length - 1; i >= 0; i--) rings += '<circle cx="0" cy="' + cy + '" r="' + v.rings[i][0] + '" fill="none" stroke="' + cols[i] + '" stroke-width="0.02"/><text x="0" y="' + (cy - v.rings[i][0] + 0.06) + '" class="rr-num">' + v.rings[i][1] + '</text>';
    const pockets = v.pockets.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + (1 - p[1]) + '" r="' + v.pocketR + '" fill="#020617" stroke="#fde047" stroke-width="0.015"/><text x="' + p[0] + '" y="' + (1 - p[1] - v.pocketR - 0.02) + '" class="rr-num">100</text>'; }).join('');
    return '<svg class="target" viewBox="-0.55 -0.08 1.1 1.12"><rect x="-0.5" y="0" width="1" height="1" rx="0.05" fill="#1f2937"/>' + rings + pockets + '<text x="0" y="0.97" class="rr-num">10</text></svg>';
  }

  /** A swipe up: its angle and speed (as Curling's). */
  function swipe(list, h) {
    const end = list[list.length - 1];
    let i = list.length - 1;
    while (i > 0 && end.t - list[i - 1].t < 140) i--;
    const a = list[i];
    const dx = end.x - list[0].x;
    const dy = end.y - list[0].y;
    if (-dy < h * 0.12 || Math.hypot(dx, dy) < 40) return null;
    const speed = Math.hypot(end.x - a.x, end.y - a.y) / Math.max(16, end.t - a.t);
    const r3 = function (n) { return Math.round(n * 1000) / 1000; };
    return { type: 'roll', aim: r3(Math.max(-1, Math.min(1, Math.atan2(dx, -dy) / MAX_ANGLE))), power: r3(Math.max(0, Math.min(1, (speed * 1000) / (h * FULL_SPEED)))) };
  }

  function canRoll(v) {
    const me = v.you;
    return v.phase === 'play' && v.rolls[me].length < v.ballsEach && v.now + (performance.now() - viewAt) >= v.readyAt[me];
  }

  function draw() {
    const v = view;
    if (!v || !root) return;
    const me = v.you;
    const top = '<div class="top"><span>You <b>' + v.totals[me] + '</b></span><span class="muted">' + (v.ballsEach - v.rolls[me].length) + ' balls left</span><span>Them <b>' + v.totals[1 - me] + '</b></span></div>';
    if (v.phase === 'over') {
      root.innerHTML = top + (v.winner === null ? '<div class="msg ark-result draw">A draw</div>' : v.winner === me ? '<div class="msg ark-result won">You win! 🏆</div>' : '<div class="msg ark-result lost">You lose</div>') + '<button class="primary rematch">Rematch</button>';
      return;
    }
    const last = v.rolls[me][v.rolls[me].length - 1];
    let msg = v.phase === 'countdown' ? 'Get ready…' : v.rolls[me].length >= v.ballsEach ? 'All rolled! Watch the TV' : 'Swipe up to roll';
    if (last && last.pts !== null && v.phase === 'play') msg = (last.pts === 0 ? 'Too soft!' : '+' + last.pts + (last.pts === 100 ? ' 🔥' : '')) + ' · ' + msg;
    root.innerHTML = top + '<div class="msg">' + msg + '</div><div class="rr-pad' + (canRoll(v) ? '' : ' waiting') + '">' + targetSvg(v) + '<span class="ball"></span><span class="hint">⬆️ Swipe up · angle aims, speed is power</span></div>';
  }

  Ark.register('player', 'ramp-roll', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'rr-phone';
      el.appendChild(root);
      const at = function (e, pad) { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }; };
      root.addEventListener('pointerdown', function (e) {
        const pad = e.target.closest('.rr-pad');
        if (!pad || !view || !canRoll(view)) return;
        pad.setPointerCapture(e.pointerId);
        pts = { pad: pad, list: [at(e, pad)] };
      });
      root.addEventListener('pointermove', function (e) {
        if (!pts) return;
        pts.list.push(at(e, pts.pad));
        if (pts.list.length > 80) pts.list.shift();
      });
      const up = function () {
        if (!pts) return;
        const p = pts;
        pts = null;
        const m = p.list.length > 2 && swipe(p.list, p.pad.clientHeight);
        if (!m) return;
        api.send(m);
        if (api.vibrate) api.vibrate(20);
      };
      root.addEventListener('pointerup', up);
      root.addEventListener('pointercancel', function () { pts = null; });
      root.addEventListener('click', function (e) {
        if (e.target.closest('.rematch')) api.send({ type: 'rematch' });
      });
    },
    update: function (v) {
      view = v;
      viewAt = performance.now();
      const me = v.you;
      const k = JSON.stringify([v.phase, v.totals, v.rolls[me].length, v.rolls[me].map(function (r) { return r.pts; }), v.readyAt[me] > v.now]);
      // (the pad wakes when your next ball is ready, with no update from the server)
      clearTimeout(wake);
      if (v.phase === 'play' && v.readyAt[me] > v.now) wake = setTimeout(draw, v.readyAt[me] - v.now + 20);
      if (k === key) return;
      key = k;
      draw();
    },
    unmount: function () { clearTimeout(wake); root = view = null; key = ''; pts = null; },
  });
})();
