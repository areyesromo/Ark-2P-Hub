(function () {
  Ark.loadCss('/games/war/style.css');
  const ready = Ark.loadScript('/games/war/cards.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;

  const myGo = (v) => v.phase === 'choose' && !v.ready[v.you] && v.counts[v.you] > 0;

  function onClick(e) {
    if (!view) return;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    const b = e.target.closest('button');
    if (!b || b.disabled || !myGo(view)) return;
    api.vibrate(16);
    api.send({ type: 'play', i: b.dataset.i ? Number(b.dataset.i) : 0 });
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    const l = v.last;
    if (v.phase === 'show' && l) return l.war ? '<b>WAR!</b> Three cards down…' : l.wonBy === me ? '<span class="won">You take ' + l.got + '!</span>' : '<span class="lost">They take ' + l.got + '</span>';
    if (!myGo(v)) return 'Waiting for them…';
    return v.pick ? 'Pick one of your three' : 'Tap to turn your card over!';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const W = ArkWar;
    const me = v.you;
    const go = myGo(v);
    let html = '<div class="wr-ptop"><span>You <b>' + v.counts[me] + '</b></span>' + (v.quick && v.phase !== 'over' ? '<span><b>' + v.turnsLeft + '</b> turns left</span>' : '') + '<span>Them <b>' + v.counts[1 - me] + '</b></span></div>';
    html += '<p class="wr-msg">' + message(v) + '</p>';
    if (v.phase === 'show' || v.phase === 'over') {
      html += '<div class="wr-shown">' + (v.played[me] ? W.card(v.played[me]) : '') + '<span style="font-weight:900">vs</span>' + (v.played[1 - me] ? W.card(v.played[1 - me]) : '') + '</div>';
    } else if (v.pick && v.hand) {
      html += '<div class="wr-three">' + v.hand.map(function (c, i) { return '<button type="button" data-i="' + i + '"' + (go ? '' : ' disabled') + '>' + W.card(c) + '</button>'; }).join('') + '</div>';
    } else {
      html += '<button type="button" class="wr-flip"' + (go ? '' : ' disabled') + '>' + (go ? 'Flip!' : '✓') + '</button>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'war', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'wr-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(20);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; },
  });
})();
