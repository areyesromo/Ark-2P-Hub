(function () {
  Ark.loadCss('/games/picnic-draft/style.css');
  const ready = Ark.loadScript('/games/picnic-draft/draft.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let chosen = []; // the card (or two, with the fork) picked, before Keep
  let forking = false;

  const canPick = (v) => v.phase === 'pick' && !v.picked[v.you] && v.hand && v.hand.length;

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!canPick(v)) return;
    const c = e.target.closest('[data-i]');
    if (c) {
      const i = Number(c.getAttribute('data-i'));
      if (chosen.indexOf(i) >= 0) chosen = chosen.filter(function (x) { return x !== i; });
      else if (forking) chosen = chosen.concat(i).slice(-2);
      else chosen = [i];
      api.vibrate(6);
      return render();
    }
    if (e.target.closest('.fork')) {
      forking = !forking;
      if (!forking) chosen = chosen.slice(-1);
      return render();
    }
    if (e.target.closest('.keep') && chosen.length) {
      const move = { type: 'pick', i: chosen[0] };
      if (forking && chosen.length === 2) move.j = chosen[1];
      api.send(move);
      api.vibrate(16);
    }
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') {
      if (v.draw) return '<span class="big ark-result draw">A draw</span>';
      return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    }
    if (v.phase === 'roundEnd') return 'Round ' + v.round + ': you ' + v.result[me].total + ', them ' + v.result[1 - me].total;
    if (v.phase === 'reveal') return 'Passing the hands…';
    if (v.picked[me]) return 'Kept! Waiting for them…';
    if (forking) return '<strong>Pick two cards</strong> to keep with the fork';
    return '<strong>Keep one card</strong>, pass the rest';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const D = ArkDraft;
    const me = v.you;
    const go = canPick(v);
    let html = '<div class="pd-ptop"><span>Round <b>' + v.round + '/' + v.rounds + '</b></span><span>You <b>' + v.totals[me] + '</b></span><span>Them <b>' + v.totals[1 - me] + '</b></span></div>' +
      '<p class="pd-msg">' + message(v) + '</p>';
    const hand = v.hand || [];
    if (hand.length && v.phase !== 'over') {
      const mine = v.myPick || [];
      html += '<div class="pd-cards' + (go ? '' : ' done') + '">' + hand.map(function (c, i) {
        const on = go ? chosen.indexOf(i) >= 0 : mine.indexOf(i) >= 0;
        return '<button type="button" data-i="' + i + '" class="' + (on ? 'on' : '') + '">' + D.card(c) + '</button>';
      }).join('') + '</div>';
      if (go) {
        const n = forking ? 2 : 1;
        html += '<div class="pd-actions">' + (v.canFork ? '<button type="button" class="fork' + (forking ? ' on' : '') + '">🍴 ' + (forking ? 'Keep just one' : 'Use the fork') + '</button>' : '') +
          '<button type="button" class="primary keep' + (v.canFork ? '' : ' wide') + '"' + (chosen.length === n || (!forking && chosen.length) ? '' : ' disabled') + '>Keep ' + (chosen.length === 2 ? 'both' : 'it') + '</button></div>';
      }
    }
    html += '<div class="pd-mytable"><header><span>Your picnic</span><span>This round <b>' + D.score(v.tables[me], v.tables[1 - me]) + '</b> · 🍰 ' + v.cakes[me] + '</span></header><div>' + (D.groups(v.tables[me]) || '<span class="pd-theirs">Nothing yet</span>') + '</div></div>';
    html += '<div class="pd-mytable"><header><span>Theirs</span><span>This round <b>' + D.score(v.tables[1 - me], v.tables[me]) + '</b> · 🍰 ' + v.cakes[1 - me] + '</span></header><div>' + (D.groups(v.tables[1 - me]) || '<span class="pd-theirs">Nothing yet</span>') + '</div></div>';
    if (v.theirHand && v.theirHand.length && v.phase !== 'over') {
      html += '<p class="pd-theirs">They hold: ' + v.theirHand.map(function (c) { return D.INFO[c].icon; }).join(' ') + '</p>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'picnic-draft', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'pd-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!prev || prev.n !== v.n || prev.round !== v.round || !canPick(v)) { chosen = []; forking = false; }
      if (prev && canPick(v) && !canPick(prev)) api.vibrate(30);
      render();
      Ark.phoneClock(canPick(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; chosen = []; forking = false; },
  });
})();
