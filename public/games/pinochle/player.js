(function () {
  Ark.loadCss('/games/blackjack/style.css');
  Ark.loadCss('/games/pinochle/style.css');
  const ready = Ark.loadScript('/games/blackjack/table.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;

  const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const card = (c) => ArkBJ.card(c ? c.slice(0, -1) : null);
  const myGo = (v) => v.turn === v.you && (v.phase === 'play' || v.phase === 'meld');

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'handEnd') return 'This hand: you +' + v.result.gained[me] + ' · them +' + v.result.gained[1 - me];
    if (v.phase === 'trick' && v.lastTrick) return v.lastTrick.winner === me ? '<span class="won">You take it</span>' : '<span class="lost">They take it</span>';
    if (v.turn !== me) return v.phase === 'meld' ? 'They may meld…' : 'Their card…';
    if (v.phase === 'meld') return '<strong>You took it: lay down a meld?</strong>';
    if (v.trick.length) return '<strong>' + (v.strict ? 'Follow suit, and win it if you can' : 'Your card (any will do)') + '</strong>';
    return '<strong>Your lead</strong>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const me = v.you;
    let html = '<div class="pn-ptop"><span>You <b>' + v.scores[me] + '</b></span><span>Trumps <b>' + SUIT[v.trump] + '</b> · stock ' + v.stock + '</span><span>Them <b>' + v.scores[1 - me] + '</b></span></div>';
    html += '<div class="pn-pinfo">Melds this hand: you <b>' + v.meldPts[me] + '</b> · them <b>' + v.meldPts[1 - me] + '</b></div>';
    const shown = v.phase === 'trick' && v.lastTrick ? v.lastTrick.cards : v.trick;
    if (shown.length) html += '<div class="pn-ptrick">' + shown.map(function (t) { return card(t.card); }).join('') + '</div>';
    html += '<p class="pn-msg">' + message(v) + '</p>';
    if (v.phase === 'meld' && v.options) {
      html += '<div class="pn-options">' + v.options.map(function (m, i) {
        return '<button type="button" data-meld="' + i + '"><span><b>' + esc(m.name) + '</b> +' + m.points + '</span><span class="bj-cards">' + m.cards.map(card).join('') + '</span></button>';
      }).join('') + '<button type="button" data-meld="-1">No meld</button></div>';
    }
    if (v.hand) {
      const melded = v.melded[me];
      html += '<div class="pn-phand">' + v.hand.map(function (c) {
        const ok = v.legal && v.legal.includes(c);
        return '<button type="button" class="pn-pcard' + (ok ? ' ok' : '') + (melded.includes(c) ? ' melded' : '') + '" data-c="' + c + '"' + (ok ? '' : ' disabled') + '>' + card(c) + '</button>';
      }).join('') + '</div>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'pinochle', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'pn-phone';
      root.addEventListener('click', function (e) {
        if (!view) return;
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        const m = e.target.closest('[data-meld]');
        if (m) { api.send({ type: 'meld', i: Number(m.getAttribute('data-meld')) }); api.vibrate(15); return; }
        const c = e.target.closest('[data-c]');
        if (c && !c.disabled) { api.send({ type: 'play', card: c.getAttribute('data-c') }); api.vibrate(10); }
      });
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(30);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; },
  });
})();
