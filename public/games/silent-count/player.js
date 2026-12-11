(function () {
  Ark.loadCss('/games/silent-count/style.css');

  let root = null;
  let api = null;
  let key = '';

  function hearts(n) { return n > 0 ? new Array(n + 1).join('❤️') : '💔'; }

  function draw(v) {
    const me = v.you;
    const hand = v.hand || [];
    let msg;
    if (v.phase === 'over') msg = '<div class="ark-result ' + (v.won ? 'won' : 'lost') + '">' + (v.won ? 'All ' + v.levels + ' levels!' : v.cleared + ' of ' + v.levels + ' levels') + ' ' + (v.stars ? new Array(v.stars + 1).join('⭐') : '') + '</div>';
    else if (v.phase === 'levelDone') msg = '<div class="good">Level cleared! 🎉</div>';
    else if (v.phase === 'ready') msg = v.ready[me] ? 'Waiting for your partner…' : 'No talking! Press Ready when you\'re focused.';
    else if (v.last && v.last.missed.length) msg = '<span class="bad">Oops: ' + v.last.missed.join(', ') + ' thrown away</span>';
    else msg = 'Your partner holds ' + v.counts[1 - me] + (v.counts[1 - me] === 1 ? ' card' : ' cards');
    let button = '';
    if (v.phase === 'ready' && !v.ready[me]) button = '<button class="primary sc-go" data-act="ready">✋ Ready</button>';
    else if (v.phase === 'play' && hand.length) button = '<button class="primary sc-go sc-play" data-act="play">Play ' + hand[0] + '</button>';
    else if (v.phase === 'play') button = '<p class="muted">Your hand is empty. Wait for your partner.</p>';
    root.innerHTML =
      '<div class="sc-ptop"><span>Level ' + v.level + ' / ' + v.levels + '</span><span>' + hearts(v.lives) + '</span></div>' +
      '<div class="sc-ptop-pile">Top of the pile <b>' + v.top + '</b></div>' +
      '<div class="sc-hand">' + (hand.length ? hand.map(function (c, i) { return '<div class="sc-card' + (i === 0 ? ' top' : '') + '">' + c + '</div>'; }).join('') : '') + '</div>' +
      '<p class="sc-msg">' + msg + '</p>' + button +
      '<button class="primary rematch"' + (v.phase === 'over' ? '' : ' style="display:none"') + '>Play again</button>';
  }

  Ark.register('player', 'silent-count', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'sc-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.classList.contains('rematch')) return api.send({ type: 'rematch' });
        const act = b.getAttribute('data-act');
        if (act) { api.send({ type: act }); api.vibrate(15); }
      });
    },
    update: function (v) {
      const k = JSON.stringify([v.phase, v.level, v.lives, v.ready, v.hand, v.counts, v.top, v.last]);
      if (k === key) return;
      key = k;
      draw(v);
    },
    unmount: function () { root = null; key = ''; },
  });
})();
