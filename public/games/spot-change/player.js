// Spot the Change on the phone (server/games/spot-change.js): both pictures, one above the other;
// tap a change on either. A wrong tap makes you wait 2 seconds.
(function () {
  Ark.loadCss('/games/spot-change/style.css');
  const ready = Ark.loadScript('/games/spot-change/pictures.js');

  let root = null;
  let api = null;
  let view = null;
  let prev = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;

  const lockLeft = () => (view && view.phase === 'play' ? Math.max(0, view.lockLeftMs[view.you] - (Date.now() - gotAt)) : 0);

  function head(v) {
    const me = v.you;
    if (v.phase === 'over') {
      const won = v.winner === me;
      return '<div class="sc-big ark-result ' + (won ? 'won' : 'lost') + '">' + (won ? 'You win! 🏆' : 'You lose') + '</div>';
    }
    if (v.phase === 'between') {
      const w = v.result.winner;
      return '<div class="sc-big">' + (w === null ? 'Level round' : w === me ? 'Your round!' : 'Their round') + '</div>';
    }
    if (v.phase === 'ready') return '<div class="sc-big">Get ready…</div>';
    const wait = lockLeft();
    if (wait > 0) return '<div class="sc-big sc-wait">✗ Not there: wait ' + Math.ceil(wait / 1000) + 's</div>';
    const n = window.ArkSpot.left(v);
    const secs = v.timed ? ' · ' + Math.ceil(Math.max(0, v.timeLeftMs - (Date.now() - gotAt)) / 1000) + 's' : '';
    return '<div class="sc-big">Tap the changes: ' + n + ' left' + secs + '</div>';
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const me = v.you;
    const opts = { locked: lockLeft() > 0 ? [me] : [] };
    root.innerHTML = head(v) +
      '<div class="sc-tally"><span>You <b>' + v.found[me] + '</b></span><span class="muted">Them <b>' + v.found[1 - me] + '</b></span>' +
      (v.need > 1 ? '<span class="muted">Rounds ' + v.wins[me] + '–' + v.wins[1 - me] + '</span>' : '') + '</div>' +
      '<div class="sc-phone-pics' + (opts.locked.length ? ' locked' : '') + '">' + window.ArkSpot.svg(v, 'left', opts) +
      (v.phase === 'ready' ? '<div class="sc-hidden">The copy shows in a moment</div>' : window.ArkSpot.svg(v, 'right', opts)) + '</div>' +
      (v.phase === 'over' ? '<button class="primary rematch">Rematch</button>' : '');
  }

  Ark.register('player', 'spot-change', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'sc-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        const pic = e.target.closest('.sc-pic');
        if (!pic || !view || view.phase !== 'play' || lockLeft() > 0) return;
        const cell = window.ArkSpot.cellAt(pic, e, view);
        if (cell < 0) return;
        api.send({ type: 'tap', cell: cell });
        api.vibrate(8);
      });
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () { if (view && view.phase === 'play') render(); }, 250);
    },
    update: function (v) {
      if (prev && v.misses[v.you] > prev.misses[v.you]) api.vibrate([60, 40, 60]);
      prev = view = v;
      gotAt = Date.now();
      render();
    },
    unmount: function () {
      clearInterval(tick);
      root = view = prev = null;
    },
  });
})();
