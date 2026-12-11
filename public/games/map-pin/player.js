(function () {
  Ark.loadCss('/games/map-pin/style.css');
  const ready = Ark.loadScript('/games/map-pin/world.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let api = null;
  let view = null;
  let pin = null; // where you've put yours this round
  let key = '';

  function pinMark(W, p, cls, r) {
    const q = W.toXY(p.lat, p.lon);
    return '<circle cx="' + q.x + '" cy="' + q.y + '" r="' + r + '" class="' + cls + '"/>';
  }

  function draw() {
    const v = view;
    const W = window.ArkWorld;
    if (!v || !root || !W) return;
    const me = v.you;
    let html = '<div class="mp-ptop"><span>You <b>' + v.scores[me] + '</b></span><span class="muted">' + (v.round ? v.round + ' / ' + v.rounds : '') + '</span><span>Them <b>' + v.scores[1 - me] + '</b></span></div>';
    if (v.phase === 'over') {
      html += v.winner === null ? '<div class="mp-big ark-result draw">A draw!</div>' : v.winner === me ? '<div class="mp-big ark-result won">You win! 🏆</div>' : '<div class="mp-big ark-result lost">You lose</div>';
      root.innerHTML = html + '<button class="primary rematch">Rematch</button>';
      return;
    }
    if (!v.place) {
      root.innerHTML = html + '<div class="mp-big">🌍 Get ready!</div><p class="muted">Tap the map where the place is (scroll it sideways), then lock in. Nearer pin takes the round.</p>';
      return;
    }
    const locked = v.locked[me];
    let marks = '';
    if (v.phase === 'reveal') {
      if (v.pins[me]) marks += pinMark(W, v.pins[me], 'mp-pin me', 9);
      marks += pinMark(W, v.answer, 'mp-star', 10);
    } else if (pin) marks = pinMark(W, pin, 'mp-pin me', 9);
    let msg = locked ? '📍 Locked in. Waiting for the other pin…' : pin ? 'Tap again to move it, or lock in' : 'Tap the map to drop your pin';
    if (v.phase === 'reveal') {
      const d = v.dist[me];
      msg = (v.by === me ? '<span class="good">You take it!</span> ' : v.by === null ? 'Nobody takes it. ' : '<span class="bad">They were nearer.</span> ') + (d === null ? 'No pin' : d.toLocaleString('en') + ' km off');
    }
    html += '<div class="mp-pplace"><b>' + esc(v.place.name) + '</b><br><span class="muted">' + esc(v.place.country) + '</span></div>' +
      '<div class="mp-scroll"><svg class="mp-pmap' + (locked || v.phase !== 'aim' ? ' done' : '') + '" viewBox="0 0 ' + W.W + ' ' + W.H + '"><path d="' + W.LAND + '" class="mp-land"/>' + marks + '</svg></div>' +
      '<p class="mp-pmsg">' + msg + '</p>' +
      (v.phase === 'aim' && !locked ? '<button class="primary mp-lock"' + (pin ? '' : ' disabled') + '>📍 Lock in</button>' : '');
    const scroller = root.querySelector('.mp-scroll');
    const left = scroller ? scroller.scrollLeft : null;
    root.innerHTML = html;
    if (left !== null && root.querySelector('.mp-scroll')) root.querySelector('.mp-scroll').scrollLeft = left;
  }

  Ark.register('player', 'map-pin', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'mp-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (!view) return;
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        if (e.target.closest('.mp-lock')) { api.send({ type: 'lock' }); if (api.vibrate) api.vibrate(15); return; }
        const svg = e.target.closest('.mp-pmap');
        if (!svg || svg.classList.contains('done') || view.phase !== 'aim') return;
        const r = svg.getBoundingClientRect();
        const W = window.ArkWorld;
        const at = W.toLonLat(((e.clientX - r.left) / r.width) * W.W, ((e.clientY - r.top) / r.height) * W.H);
        pin = { lat: Math.max(-58, Math.min(84, at.lat)), lon: Math.max(-180, Math.min(180, at.lon)) };
        api.send({ type: 'pin', lat: pin.lat, lon: pin.lon });
        if (api.vibrate) api.vibrate(8);
        draw();
      });
      ready.then(function () {
        draw();
        // (start the map on the Atlantic: the Americas, Europe and Africa in view)
        const s = root && root.querySelector('.mp-scroll');
        if (s) s.scrollLeft = s.scrollWidth * 0.22;
      });
    },
    update: function (v) {
      if (!view || view.round !== v.round) pin = null;
      view = v;
      if (!pin && v.mine) pin = v.mine; // (back after a reload)
      const k = JSON.stringify([v.phase, v.round, v.locked, v.scores]);
      if (k === key) return;
      key = k;
      draw();
      // At the reveal, bring the real spot into view.
      const s = root && root.querySelector('.mp-scroll');
      if (s && v.phase === 'reveal' && v.answer && window.ArkWorld) {
        const x = (window.ArkWorld.toXY(v.answer.lat, v.answer.lon).x / window.ArkWorld.W) * s.scrollWidth;
        s.scrollLeft = x - s.clientWidth / 2;
      }
    },
    unmount: function () { root = view = pin = null; key = ''; },
  });
})();
