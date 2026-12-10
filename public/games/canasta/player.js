(function () {
  Ark.loadCss('/games/canasta/style.css');
  const ready = Ark.loadScript('/games/canasta/cards.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let sel = []; // hand cards picked
  let staged = []; // melds put together for the first lay-down (hand indices)

  const myGo = (v) => v.phase === 'play' && v.turn === v.you && v.hand;
  const cardsOf = (v, idx) => idx.map(function (i) { return v.hand[i]; });
  const stagedTotal = (v) => staged.reduce(function (t, g) { return t + cardsOf(v, g).reduce(function (u, c) { return u + ArkCanasta.value(c); }, 0); }, 0);

  function onClick(e) {
    if (!view) return;
    const v = view;
    const C = ArkCanasta;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!myGo(v)) return;
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.i !== undefined) {
      const i = Number(b.dataset.i);
      sel = sel.includes(i) ? sel.filter((x) => x !== i) : sel.concat(i);
      api.vibrate(6);
      return render();
    }
    let move = null;
    if (b.dataset.rank !== undefined) move = { type: 'add', rank: Number(b.dataset.rank), cards: sel.slice() };
    else if (b.classList.contains('do-draw')) move = { type: 'draw' };
    else if (b.classList.contains('do-pile')) move = { type: 'pile', cards: sel.slice() };
    else if (b.classList.contains('do-meld')) {
      if (v.opened[v.you]) move = { type: 'meld', groups: [sel.slice()] };
      else {
        const r = C.rankFor(cardsOf(v, sel));
        if (r === null || !C.meldOk(r, cardsOf(v, sel))) return;
        staged.push(sel.slice());
        sel = [];
        return render();
      }
    } else if (b.classList.contains('do-lay')) move = { type: 'meld', groups: staged.slice() };
    else if (b.classList.contains('do-unstage')) { staged = []; return render(); }
    else if (b.classList.contains('do-toss') && sel.length === 1) move = { type: 'discard', i: sel[0] };
    if (!move) return;
    api.send(move);
    sel = [];
    api.vibrate(14);
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'handEnd') return 'This hand: you ' + v.result.rows[me].total + ', them ' + v.result.rows[1 - me].total;
    if (!myGo(v)) return 'Their turn…';
    if (v.step === 'draw') return '<strong>Your turn:</strong> draw two, or pick cards to take the pile with';
    if (!v.opened[me]) return 'Your first lay-down needs <b>' + v.need[me] + '</b> points' + (staged.length ? ' · so far ' + stagedTotal(v) : '');
    return v.canastas[me] >= 2 ? 'You can go out! Meld or throw away your last cards' : 'Meld, add to your melds, then throw one away';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const C = ArkCanasta;
    const me = v.you;
    const go = myGo(v);
    const picked = cardsOf(v, sel);
    const used = new Set([].concat.apply([], staged));
    let html = '<div class="cn-ptop"><span>Hand <b>' + v.handNo + '</b></span><span>You <b>' + v.scores[me] + '</b></span><span>Them <b>' + v.scores[1 - me] + '</b> · ' + v.handSizes[1 - me] + ' cards</span></div>';
    html += '<p class="cn-msg">' + message(v) + '</p>';
    if (v.phase === 'play' || v.phase === 'played') {
      const addable = go && v.step === 'meld' && sel.length;
      html += '<div class="cn-pmelds">' + (v.melds[me].length ? v.melds[me].map(function (m) {
        const ok = addable && C.meldOk(m.rank, m.cards.concat(picked));
        return '<button type="button" data-rank="' + m.rank + '"' + (ok ? ' class="ok"' : ' disabled') + '>' + C.meld(m) + '</button>';
      }).join('') : '') + staged.map(function (g) { return '<span class="staged">' + C.meld({ cards: cardsOf(v, g) }) + '</span>'; }).join('') +
        (v.melds[me].length || staged.length ? '' : '<span class="label">Your melds go here</span>') + '</div>';
    }
    html += '<div class="cn-hand">' + (v.hand || []).map(function (c, i) {
      return '<button type="button" data-i="' + i + '" class="' + (sel.includes(i) ? 'on' : '') + (used.has(i) ? ' gone' : '') + '"' + (go ? '' : ' tabindex="-1"') + '>' + C.card(c) + '</button>';
    }).join('') + '</div>';
    if (go && v.step === 'draw') {
      html += '<div class="cn-actions"><button type="button" class="primary do-draw">🂠 Draw two</button><button type="button" class="do-pile"' + (v.top && !C.isWild(v.top) ? '' : ' disabled') + '>' +
        (v.frozen ? '❄️ ' : '') + 'Take the pile (' + v.pileSize + ')</button></div>';
      html += '<p class="cn-help">To take the pile, pick the cards that make a meld with its top card' + (v.opened[me] ? ' (or none, if it goes on a meld you have)' : '') + '.</p>';
    } else if (go) {
      const r = C.rankFor(picked);
      const canMeld = sel.length >= 3 && r !== null && C.meldOk(r, picked);
      html += '<div class="cn-actions"><button type="button" class="do-meld"' + (canMeld ? '' : ' disabled') + '>' + (v.opened[me] ? '⬇ Meld these' : '➕ Put together') + '</button>' +
        '<button type="button" class="primary do-toss"' + (sel.length === 1 ? '' : ' disabled') + '>🗑️ Throw away</button>' +
        (staged.length ? '<button type="button" class="primary do-lay"' + (stagedTotal(v) >= v.need[me] ? '' : ' disabled') + '>⬇ Lay down (' + stagedTotal(v) + '/' + v.need[me] + ')</button><button type="button" class="do-unstage">↩ Take back</button>' : '') + '</div>';
      html += '<p class="cn-help">A meld: three or more of a rank, two natural at least, three wilds (2s, jokers) at most. Pick cards and tap a meld to add them.</p>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'canasta', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'cn-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!myGo(v) || !prev || prev.n !== v.n) { sel = []; staged = []; }
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; sel = []; staged = []; },
  });
})();
