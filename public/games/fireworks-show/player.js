(function () {
  Ark.loadCss('/games/fireworks-show/style.css');
  const ready = Ark.loadScript('/games/fireworks-show/cards.js');

  let root = null;
  let api = null;
  let view = null;
  let pick = null; // the card of yours you've tapped
  let hint = null; // { kind, value } you're about to give
  let seen = -1;

  function touches(v, h) {
    return v.partner.map(function (c) { return h && (h.kind === 'colour' ? c.c === h.value : c.v === h.value); });
  }

  function draw() {
    const v = view;
    const F = window.ArkFireworks;
    if (!v || !root || !F) return;
    const me = v.you;
    const mine = v.turn === me && v.phase === 'play';
    const over = v.phase === 'over';
    if (!mine) { pick = null; hint = null; }
    const hit = touches(v, hint);
    let html = '<div class="fw-ptop"><span>🎆 <b>' + v.score + '</b>/' + v.maxScore + '</span><span>💡 ' + v.hints + '</span><span>' + F.fuses(v) + '</span><span>🂠 ' + v.deckLeft + '</span></div>';
    html += '<div class="fw-pshows">' + v.colours.map(function (c) { return v.fireworks[c] ? F.face(c, v.fireworks[c], 'mini') : '<div class="fw-card mini fw-empty fw-' + c + '"><i>' + F.ICONS[c] + '</i></div>'; }).join('') + '</div>';
    if (over) {
      html += '<div class="fw-big ark-result ' + (v.score >= v.maxScore ? 'won' : v.stars ? 'draw' : 'lost') + '">' + v.score + ' of ' + v.maxScore + ' ' + (v.stars ? F.stars(v.stars) : '') + '</div>' +
        '<div class="fw-label">Your cards were</div><div class="fw-hand">' + v.hands[me].map(function (c) { return F.face(c.c, c.v); }).join('') + '</div>' +
        '<button class="primary rematch">Play again</button>';
      root.innerHTML = html;
      return;
    }
    html += '<p class="fw-pmsg">' + (mine ? '<b>Your turn:</b> hint, throw away, or play' : 'Your partner\'s turn…') + '</p>';
    html += '<div class="fw-label">Your partner\'s cards <span class="muted">(what they know is underneath)</span></div>';
    html += '<div class="fw-hand partner">' + v.partner.map(function (c, i) {
      return '<div class="fw-slot">' + F.face(c.c, c.v, hit[i] ? 'hit' : '') + F.back(v.known[1 - me][i], 'tiny') + '</div>';
    }).join('') + '</div>';
    if (mine && v.hints > 0) {
      const has = function (kind, value) { return v.partner.some(function (c) { return kind === 'colour' ? c.c === value : c.v === value; }); };
      const btn = function (kind, value, label, cls) {
        const on = hint && hint.kind === kind && hint.value === value;
        return '<button class="fw-hbtn ' + cls + (on ? ' on' : '') + '" data-hk="' + kind + '" data-hv="' + value + '"' + (has(kind, value) ? '' : ' disabled') + '>' + label + '</button>';
      };
      html += '<div class="fw-hints">' + v.colours.map(function (c) { return btn('colour', c, F.ICONS[c], 'fw-' + c); }).join('') + '</div>';
      html += '<div class="fw-hints">' + [1, 2, 3, 4, 5].map(function (n) { return btn('value', n, n, ''); }).join('') + '</div>';
      if (hint) html += '<button class="primary fw-act" data-act="hint">💡 Point out ' + (hint.kind === 'colour' ? 'the ' + F.NAMES[hint.value] : 'the ' + hint.value + 's') + '</button>';
    } else if (mine) html += '<p class="muted">No 💡 left: throw a card away to get one back.</p>';
    html += '<div class="fw-label">Your cards <span class="muted">(you can\'t see them)</span></div>';
    html += '<div class="fw-hand">' + v.known[me].map(function (k, i) { return '<div class="fw-slot" data-pick="' + i + '">' + F.back(k, pick === i ? 'picked' : '') + '</div>'; }).join('') + '</div>';
    if (mine && pick !== null) {
      html += '<div class="fw-acts"><button class="primary fw-act" data-act="play">🎆 Play it</button>' +
        (v.hints < v.maxHints ? '<button class="fw-act" data-act="discard">🗑 Throw away</button>' : '') + '</div>';
    } else if (mine) html += '<p class="muted fw-tip">Tap one of your cards to play it or throw it away.</p>';
    html += '<p class="fw-said">' + F.said(v, function (s) { return s === me ? 'You' : 'Your partner'; }) + '</p>';
    root.innerHTML = html;
  }

  Ark.register('player', 'fireworks-show', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'fw-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (!view) return;
        const b = e.target.closest('button, [data-pick]');
        if (!b) return;
        if (b.classList.contains('rematch')) return api.send({ type: 'rematch' });
        if (b.hasAttribute('data-pick')) { const i = Number(b.getAttribute('data-pick')); pick = pick === i ? null : i; hint = null; return draw(); }
        if (b.hasAttribute('data-hk')) {
          const kind = b.getAttribute('data-hk');
          const value = kind === 'colour' ? b.getAttribute('data-hv') : Number(b.getAttribute('data-hv'));
          hint = hint && hint.kind === kind && hint.value === value ? null : { kind: kind, value: value };
          pick = null;
          return draw();
        }
        const act = b.getAttribute('data-act');
        if (act === 'hint' && hint) api.send({ type: 'hint', kind: hint.kind, value: hint.value });
        else if ((act === 'play' || act === 'discard') && pick !== null) api.send({ type: act, index: pick });
        else return;
        api.vibrate(12);
        pick = null;
        hint = null;
      });
      ready.then(draw);
    },
    update: function (v) {
      view = v;
      if (v.moveNo !== seen) { seen = v.moveNo; pick = null; hint = null; }
      draw();
    },
    unmount: function () { root = view = null; pick = hint = null; seen = -1; },
  });
})();
