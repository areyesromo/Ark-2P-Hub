(function () {
  Ark.loadCss('/games/wild-crowns/style.css');
  const ready = Ark.loadScript('/games/wild-crowns/crowns.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let sel = null; // the card picked to throw away (hand index)

  const myGo = (v) => v.phase === 'play' && v.turn === v.you && v.hand;

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!myGo(v)) return;
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.from) return api.send({ type: 'draw', from: b.dataset.from });
    if (v.step !== 'discard') return;
    if (b.dataset.i !== undefined) {
      sel = Number(b.dataset.i);
      api.vibrate(6);
      return render();
    }
    if (b.classList.contains('toss') && sel !== null) {
      api.send({ type: 'discard', i: sel });
      sel = null;
      api.vibrate(14);
    }
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'roundEnd') {
      const r = v.result;
      return (r.out === me ? 'You went out! 👑 0 points' : '+' + r.rows[me].points + ' points this hand') + ' · next hand soon';
    }
    const last = v.out !== null && v.out !== me;
    if (!myGo(v)) return v.out === me ? 'You’re out! 👑 Their last turn…' : 'Their turn…';
    if (v.step === 'draw') return (last ? '<strong>They went out: last turn!</strong> ' : '<strong>Your turn:</strong> ') + 'draw a card';
    if (v.goOut.length) return '<strong>Throw away a ✓ card to go out!</strong>';
    return last ? 'Lay what you can, then throw one away' : 'Pick a card to throw away';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const C = ArkCrowns;
    const me = v.you;
    const go = myGo(v);
    let html = '<div class="wc-ptop"><span>Hand <b>' + v.round + '</b>/' + v.rounds + ' · <b>👑 ' + C.rankText(v.wild) + '</b> wild</span><span>You <b>' + v.totals[me] + '</b></span><span>Them <b>' + v.totals[1 - me] + '</b></span></div>';
    html += '<p class="wc-msg">' + message(v) + '</p>';
    if (go && v.step === 'draw') {
      const top = v.discardTop;
      html += '<div class="wc-draw"><button type="button" class="primary" data-from="deck">' + C.card('') + 'Deck</button>' +
        '<button type="button" data-from="discard"' + (top ? '' : ' disabled') + '>' + (top ? C.card(top, v.wild) : '') + 'Take it</button></div>';
    }
    if (v.hand && v.layout) {
      const pick = go && v.step === 'discard';
      const btn = function (i) {
        const cls = (sel === i ? 'on' : '') + (v.drew === i ? ' drew' : '') + (pick && v.goOut.includes(i) ? ' out' : '');
        return '<button type="button" data-i="' + i + '" class="' + cls + '"' + (pick ? '' : ' tabindex="-1"') + '>' + C.card(v.hand[i], v.wild) + '</button>';
      };
      html += '<div class="wc-hand">' + v.layout.groups.map(function (g) { return '<span class="wc-group good">' + g.map(btn).join('') + '</span>'; }).join('') +
        (v.layout.loose.length ? '<span class="loose">' + v.layout.loose.map(btn).join('') + '</span>' : '') + '</div>';
      html += '<p class="wc-help">Green boxes are sets and runs already made · ' + v.layout.dead + ' points left over</p>';
      if (pick) html += '<button type="button" class="primary wc-toss toss"' + (sel === null ? ' disabled' : '') + '>🗑️ Throw away' + (sel !== null && v.goOut.includes(sel) ? ' and go out 👑' : '') + '</button>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'wild-crowns', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'wc-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!myGo(v) || !prev || prev.n !== v.n) sel = null;
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; sel = null; },
  });
})();
