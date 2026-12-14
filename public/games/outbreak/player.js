// Outbreak on the phone (server/games/outbreak.js): the cures and the danger, the map, your cards
// and your partner's, and on your turn a button for each move: treat, cure, build a lab and swap
// cards first, then the cities you can drive or fly to, with the long list of charters folded away.
(function () {
  Ark.loadCss('/games/outbreak/style.css');
  const ready = Ark.loadScript('/games/outbreak/map.js');

  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;
  let charters = false; // the charter list unfolded

  function secsLeft() {
    if (!view || !view.timed || !view.timeLeftMs || view.phase === 'over') return null;
    return Math.max(0, Math.ceil((view.timeLeftMs - (Date.now() - gotAt)) / 1000));
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const O = window.ArkOutbreak;
    const me = v.you;
    const them = 1 - me;
    const mover = v.phase === 'discard' ? v.discarder : v.turn;
    const mine = mover === me && v.phase !== 'over';
    let head;
    if (v.phase === 'over') head = '<div class="ob-big">' + O.overLine(v) + '</div>';
    else {
      const secs = secsLeft();
      head = '<div class="ob-phone-turn' + (mine ? ' mine' : '') + '">' +
        (v.phase === 'discard' ? (mine ? 'Too many cards: throw one away' : 'Your partner is throwing a card away') : mine ? 'Your turn · ' + v.left + (v.left === 1 ? ' action' : ' actions') + ' left' : 'Your partner\'s turn…') +
        (secs !== null ? ' · <span class="ob-secs">' + secs + 's</span>' : '') + '</div>';
    }
    const acts = mine ? O.sorted(v.actions) : [];
    const kind = function (a) { return a.id.split(':')[0]; };
    const btn = function (a, cls) { return '<button class="' + (cls || '') + '" data-id="' + a.id + '">' + O.action(a, v) + '</button>'; };
    const main = acts.filter(function (a) { return /^(cure|treat|lab|give|take|drop)$/.test(kind(a)); });
    const go = acts.filter(function (a) { return /^(drive|shuttle|fly)$/.test(kind(a)); });
    const far = acts.filter(function (a) { return kind(a) === 'charter'; });
    const pass = acts.filter(function (a) { return kind(a) === 'pass'; });
    const lines = O.news(v);
    root.innerHTML = head + O.status(v) +
      '<div class="ob-phone-map">' + O.map(v) + '</div>' +
      (main.length ? '<div class="ob-btns">' + main.map(function (a) { return btn(a, kind(a) === 'cure' ? 'primary' : ''); }).join('') + '</div>' : '') +
      (go.length ? '<div class="muted ob-label">Go to</div><div class="ob-btns go">' + go.map(function (a) { return btn(a); }).join('') + '</div>' : '') +
      (far.length ? '<button class="ob-fold">' + (charters ? '▾' : '▸') + ' Charter a flight anywhere (' + far.length + ')</button>' +
        (charters ? '<div class="ob-btns go">' + far.map(function (a) { return btn(a); }).join('') + '</div>' : '') : '') +
      (pass.length ? '<div class="ob-btns">' + btn(pass[0]) + '</div>' : '') +
      '<div class="ob-label muted">You · ' + O.ROLES[v.roles[me]] + ' · in ' + Ark.escapeHtml(O.name(v.pos[me])) + '</div>' +
      '<div class="ob-cards">' + v.hands[me].slice().sort(function (a, b) { return a - b; }).map(function (c) { return O.card(c); }).join('') + '</div>' +
      '<div class="ob-label muted">Your partner · ' + O.ROLES[v.roles[them]] + ' · in ' + Ark.escapeHtml(O.name(v.pos[them])) + '</div>' +
      '<div class="ob-cards">' + v.hands[them].slice().sort(function (a, b) { return a - b; }).map(function (c) { return O.card(c); }).join('') + '</div>' +
      (lines.length ? '<div class="ob-news muted">' + lines.join(' · ') + '</div>' : '') +
      (v.phase === 'over' ? '<button class="primary rematch">Play again</button>' : '');
  }

  Ark.register('player', 'outbreak', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'ob-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        if (e.target.closest('.ob-fold')) {
          charters = !charters;
          return render();
        }
        const b = e.target.closest('[data-id]');
        if (!b || !view) return;
        api.send({ type: 'act', id: b.getAttribute('data-id') });
        api.vibrate(8);
      });
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        const s = secsLeft();
        if (root && s !== null) root.querySelectorAll('.ob-secs').forEach(function (c) { c.textContent = s + 's'; });
      }, 250);
    },
    update: function (v) {
      if (view && v.turnNo !== view.turnNo) charters = false;
      view = v;
      gotAt = Date.now();
      const top = root ? root.scrollTop : 0;
      render();
      if (root) root.scrollTop = top;
    },
    unmount: function () {
      clearInterval(tick);
      root = view = null;
      charters = false;
    },
  });
})();
