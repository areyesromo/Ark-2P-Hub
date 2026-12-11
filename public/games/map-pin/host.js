(function () {
  Ark.loadCss('/games/map-pin/style.css');
  const ready = Ark.loadScript('/games/map-pin/world.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let viewAt = 0;
  let tick = null;

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }
  function km(n) { return n === null ? 'no pin' : n.toLocaleString('en') + ' km'; }

  function marks(v) {
    const W = window.ArkWorld;
    if (!v.answer) return '';
    const a = W.toXY(v.answer.lat, v.answer.lon);
    let out = '';
    v.pins.forEach(function (p, s) {
      if (!p) return;
      const q = W.toXY(p.lat, p.lon);
      out += '<line x1="' + q.x + '" y1="' + q.y + '" x2="' + a.x + '" y2="' + a.y + '" class="mp-line p' + (s + 1) + '"/>' +
        '<circle cx="' + q.x + '" cy="' + q.y + '" r="7" class="mp-pin p' + (s + 1) + '"/>';
    });
    return out + '<circle cx="' + a.x + '" cy="' + a.y + '" r="9" class="mp-star"/><circle cx="' + a.x + '" cy="' + a.y + '" r="3" class="mp-dot"/>';
  }

  function clock() {
    const el = root && root.querySelector('.mp-clock');
    if (el && view) el.textContent = view.phase === 'aim' ? Math.ceil(Math.max(0, view.leftMs - (performance.now() - viewAt)) / 1000) + ' s' : '';
  }

  function draw() {
    const v = view;
    const W = window.ArkWorld;
    if (!v || !root || !W) return;
    const top = '<div class="mp-top"><span>' + nameOf(v, 0) + ' <b>' + v.scores[0] + '</b>' + (v.phase === 'aim' && v.locked[0] ? ' <small class="mp-ok">📍 locked in</small>' : '') + '</span>' +
      '<span class="muted">' + (v.round ? 'Place ' + v.round + ' / ' + v.rounds : '') + ' <span class="mp-clock"></span></span>' +
      '<span>' + (v.phase === 'aim' && v.locked[1] ? '<small class="mp-ok">📍 locked in</small> ' : '') + nameOf(v, 1) + ' <b>' + v.scores[1] + '</b></span></div>';
    if (v.phase === 'over') {
      root.innerHTML = top + (v.winner === null ? '<div class="mp-big ark-result draw">A draw!</div>' : '<div class="mp-big ark-result won">' + nameOf(v, v.winner) + ' wins!</div>') +
        '<table class="mp-recap"><tr><td></td><td>' + nameOf(v, 0) + '</td><td>' + nameOf(v, 1) + '</td></tr>' + v.history.map(function (h) {
          return '<tr><td>' + esc(h.name) + '</td>' + [0, 1].map(function (s) { return '<td class="' + (h.by === s ? 'best' : '') + '">' + km(h.dist[s]) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</table><p class="muted">Play again from a phone or with A.</p>';
      return;
    }
    let head = '<div class="mp-big">🌍 Get ready!</div>';
    if (v.place) {
      head = '<div class="mp-place"><b>' + esc(v.place.name) + '</b> <span class="muted">' + (v.place.kind === 'landmark' ? '🏛 ' : '🏙 ') + esc(v.place.country) + '</span></div>';
    }
    let say = v.phase === 'aim' ? 'Drop your pin on your phone' : '';
    if (v.phase === 'reveal') {
      say = (v.by === null ? 'Nobody takes it' : nameOf(v, v.by) + ' takes it!') + ' <span class="muted">' + [0, 1].map(function (s) { return esc(v.players[s].name) + ' ' + km(v.dist[s]); }).join(' · ') + '</span>';
    }
    root.innerHTML = top + head +
      '<svg class="mp-map" viewBox="0 0 ' + W.W + ' ' + W.H + '"><path d="' + W.LAND + '" class="mp-land"/>' + marks(v) + '</svg>' +
      '<div class="mp-say">' + say + '</div>';
    clock();
  }

  Ark.register('host', 'map-pin', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'reveal' && prev.phase !== 'reveal') return ['reveal'];
      if (v.phase === 'aim' && prev.phase !== 'aim') return ['whoosh'];
      if (JSON.stringify(v.locked) !== JSON.stringify(prev.locked)) return ['lock'];
      return [];
    },
    padHint: 'Drop your pin on your phone (it\'s secret until you both lock in)',
    pad: function (btn, v) {
      return v.phase === 'over' && (btn === 'A' || btn === 'START') ? { type: 'rematch' } : null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'mp-host';
      el.appendChild(root);
      tick = setInterval(clock, 250);
      ready.then(draw);
    },
    update: function (v) {
      const same = view && view.phase === v.phase && view.round === v.round && JSON.stringify(view.locked) === JSON.stringify(v.locked);
      view = v;
      viewAt = performance.now();
      if (!same) draw();
    },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
