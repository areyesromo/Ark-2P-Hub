// Hex Island Duel on the phone (server/games/hex-island-duel.js): your realm, the moves you can
// make this turn (one button each), the market, and how the other realm's doing.
(function () {
  Ark.loadCss('/games/hex-island-duel/style.css');
  const ready = Ark.loadScript('/games/hex-island-duel/realm.js');

  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;

  function secsLeft() {
    if (!view || !view.timed || !view.timeLeftMs) return null;
    return Math.max(0, Math.ceil((view.timeLeftMs - (Date.now() - gotAt)) / 1000));
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const I = window.ArkIsland;
    const me = v.you;
    const them = 1 - me;
    const mine = v.turn === me && v.phase !== 'over';
    const nameOf = function (s) { return s === me ? 'You' : 'They'; };
    let head;
    if (v.phase === 'over') {
      head = '<div class="hi-big ark-result ' + (v.winner === null ? 'draw' : v.winner === me ? 'won' : 'lost') + '">' +
        (v.winner === null ? 'A draw!' : v.winner === me ? 'You win! 🏆' : 'You lose') + '</div>';
    } else {
      const secs = secsLeft();
      const what = v.phase === 'roll' ? 'Roll the dice' : v.phase === 'pick' ? 'Take one resource, any kind' : v.trading ? 'What do you want for it?' : 'Build, trade, or end your turn';
      head = '<div class="hi-phone-turn' + (mine ? ' mine' : '') + '">' + (mine ? what : 'Their turn…') + (secs !== null ? ' · <span class="hi-secs">' + secs + 's</span>' : '') + '</div>';
    }
    const event = I.event(v, nameOf);
    const moves = mine ? '<div class="hi-phone-moves">' + v.actions.map(function (a) {
      return '<button class="' + (a.id === 'end' || a.id === 'roll' ? 'primary' : '') + '" data-id="' + Ark.escapeHtml(a.id) + '">' + I.action(a) + '</button>';
    }).join('') + '</div>' : '';
    root.innerHTML = head +
      '<div class="hi-phone-stats"><span>You</span> ' + I.stats(v, me) + '<span class="hi-them">Them ' + I.stats(v, them) + '</span></div>' +
      (event ? '<div class="hi-event">' + event + '</div>' : '') +
      moves +
      '<div class="hi-phone-realm">' + I.realm(v, me, { compact: true }) + '</div>' +
      (v.phase !== 'over' ? '<div class="muted hi-label">Market</div><div class="hi-market small">' + v.market.map(function (k) { return I.card(v, k); }).join('') + '</div>' : '') +
      (v.phase === 'over' ? '<button class="primary rematch">Rematch</button>' : '');
  }

  Ark.register('player', 'hex-island-duel', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'hi-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        const b = e.target.closest('[data-id]');
        if (!b || !view) return;
        api.send({ type: 'act', id: b.getAttribute('data-id') });
        api.vibrate(8);
      });
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        const s = secsLeft();
        if (root && s !== null) root.querySelectorAll('.hi-secs').forEach(function (c) { c.textContent = s + 's'; });
      }, 250);
    },
    update: function (v) {
      view = v;
      gotAt = Date.now();
      render();
    },
    unmount: function () {
      clearInterval(tick);
      root = view = null;
    },
  });
})();
