(function () {
  Ark.loadCss('/games/gem-market/style.css');
  const ready = Ark.loadScript('/games/gem-market/gems.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let pick = null; // a card: { tier, slot } on the table (slot -1: the top of a deck) or { hand: k }
  let take = []; // chips picked to take
  let back = []; // chips picked to give back

  const myGo = (v) => v.turn === v.you && (v.phase === 'play' || v.phase === 'return');
  const chipsHeld = (q) => ['r', 'b', 'g', 'w', 'k', 'gold'].reduce(function (t, c) { return t + q.chips[c]; }, 0);

  function clear() { pick = null; take = []; back = []; }

  function tapSupply(c) {
    const v = view;
    if (take.length === 1 && take[0] === c && v.supply[c] >= 4) take = [c, c];
    else if (take.includes(c)) take = take.filter(function (x) { return x !== c; });
    else if (take.length === 2 && take[0] === take[1]) take = [c];
    else if (take.length < 3) take = take.concat(c);
    pick = null;
  }

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!myGo(v)) return;
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    const me = v.seats[v.you];
    if (v.phase === 'return') {
      if (d.back) {
        const c = d.back;
        const mine = back.filter(function (x) { return x === c; }).length;
        const excess = chipsHeld(me) - 10;
        if (mine < me.chips[c] && back.length < excess) back = back.concat(c);
        else back = back.filter(function (x) { return x !== c; });
      } else if (b.classList.contains('give')) { api.send({ type: 'return', gems: back.slice() }); clear(); }
      return render();
    }
    if (d.take) tapSupply(d.take);
    else if (d.tier !== undefined) {
      const w = { tier: Number(d.tier), slot: Number(d.slot) };
      pick = pick && pick.tier === w.tier && pick.slot === w.slot ? null : w;
      take = [];
    } else if (d.hand !== undefined) {
      const k = Number(d.hand);
      pick = pick && pick.hand === k ? null : { hand: k };
      take = [];
    } else if (b.classList.contains('do-take')) { api.send({ type: 'take', gems: take.slice() }); clear(); }
    else if (b.classList.contains('do-buy')) {
      api.send(pick.hand !== undefined ? { type: 'buy', reserved: pick.hand } : { type: 'buy', tier: pick.tier, slot: pick.slot });
      clear();
    } else if (b.classList.contains('do-reserve')) { api.send({ type: 'reserve', tier: pick.tier, slot: pick.slot }); clear(); }
    else if (b.classList.contains('do-pass')) { api.send({ type: 'pass' }); clear(); }
    else return;
    api.vibrate(8);
    render();
  }

  function pickedId(v) {
    if (!pick) return undefined;
    if (pick.hand !== undefined) return v.seats[v.you].reserved[pick.hand];
    return pick.slot === -1 ? null : v.rows[pick.tier][pick.slot];
  }

  function message(v) {
    const G = ArkGems;
    const me = v.you;
    const q = v.seats[me];
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (!myGo(v)) return v.lastRound ? '🏁 Last round · their turn…' : 'Their turn…';
    if (v.phase === 'return') return '<strong>Over ten chips:</strong> tap ' + (chipsHeld(q) - 10 - back.length) + ' more to give back';
    if (take.length) return 'Take ' + take.map(function (c) { return G.NAMES[c]; }).join(', ') + (take.length === 1 && v.supply[take[0]] >= 4 ? ' (tap again for two)' : '');
    const id = pickedId(v);
    if (id === null) return 'The top card of the deck: reserve it blind';
    if (id !== undefined) {
      const pr = G.price(q, id);
      return pr ? 'You can buy it' + (pr.gold ? ' (' + pr.gold + ' gold)' : '') : 'Not enough to buy it yet';
    }
    return '<strong>Your turn:</strong> pick chips, or a card to buy or reserve';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const G = ArkGems;
    const me = v.you;
    const q = v.seats[me];
    const go = myGo(v);
    const ret = go && v.phase === 'return';
    let html = '<div class="gm-ptop"><span>You <b>' + q.points + '</b></span><span>Them <b>' + v.seats[1 - me].points + '</b> · ' + v.seats[1 - me].cards + (v.seats[1 - me].cards === 1 ? ' card' : ' cards') + '</span><span>To <b>' + v.target + '</b></span></div>';
    html += '<p class="gm-msg">' + message(v) + '</p>';
    // Your gems (cards) and chips; when giving back, the chips are buttons.
    html += '<div class="gm-wealth">' + G.COLOURS.concat('gold').map(function (c) {
      const own = c === 'gold' ? 0 : q.gems[c];
      const n = back.filter(function (x) { return x === c; }).length;
      const inner = '<span class="owned c-' + c + (own ? '' : ' zero') + '">' + own + '</span>' + G.chip(c, q.chips[c] - n, q.chips[c] ? '' : 'zero');
      return ret ? '<button type="button" data-back="' + c + '" class="' + (n ? 'on' : '') + '">' + inner + '</button>' : '<div>' + inner + '</div>';
    }).join('') + '</div>';
    if (ret) {
      html += '<div class="gm-actions"><span></span><button type="button" class="primary give"' + (back.length === chipsHeld(q) - 10 ? '' : ' disabled') + '>Give back ' + back.length + '</button></div>';
    }
    // The chips to take.
    html += '<div class="gm-take">' + G.COLOURS.map(function (c) {
      const n = take.filter(function (x) { return x === c; }).length;
      return '<button type="button" data-take="' + c + '" class="' + (n ? 'on' : '') + '"' + (go && !ret && v.supply[c] ? '' : ' disabled') + '>' + G.chip(c, v.supply[c] - n) + (n === 2 ? '<span class="twice">×2</span>' : '') + '</button>';
    }).join('') + G.chip('gold', v.supply.gold, 'zero') + '</div>';
    // The table: tier 3 at the top, a deck to reserve from blind on the left.
    html += '<div class="gm-pmarket">';
    for (let t = 2; t >= 0; t--) {
      html += '<button type="button" class="deck' + (pick && pick.tier === t && pick.slot === -1 ? ' on' : '') + '" data-tier="' + t + '" data-slot="-1"' + (go && !ret && v.decks[t] ? '' : ' disabled') + '>' + G.card(null) + '</button>';
      for (let k = 0; k < 4; k++) {
        const id = v.rows[t][k];
        if (id === undefined) { html += '<span></span>'; continue; }
        const can = go && !ret && G.price(q, id);
        html += '<button type="button" data-tier="' + t + '" data-slot="' + k + '" class="' + (can ? 'can' : '') + (pick && pick.tier === t && pick.slot === k ? ' on' : '') + '"' + (go && !ret ? '' : ' disabled') + '>' + G.card(id) + '</button>';
      }
    }
    html += '</div>';
    html += '<div class="gm-patrons small" style="display:flex;gap:6px;justify-content:center">' + v.patrons.map(function (id) { return G.patron(id); }).join('') + '</div>';
    // Your reserved cards.
    html += '<div class="gm-hand">' + (q.reserved.length ? '<small>Yours:</small>' : '') + q.reserved.map(function (id, k) {
      return '<button type="button" data-hand="' + k + '" class="' + (pick && pick.hand === k ? 'on' : '') + '"' + (go && !ret ? '' : ' disabled') + '>' + G.card(id) + '</button>';
    }).join('') + '</div>';
    if (go && !ret) {
      const id = pickedId(v);
      if (take.length) {
        html += '<div class="gm-actions"><span></span><button type="button" class="primary do-take">Take ' + take.length + (take.length === 1 ? ' chip' : ' chips') + '</button></div>';
      } else if (pick) {
        const canBuy = id !== null && id !== undefined && G.price(q, id);
        const canRes = pick.hand === undefined && q.reserved.length < 3;
        html += '<div class="gm-actions"><button type="button" class="primary do-buy"' + (canBuy ? '' : ' disabled') + '>💎 Buy</button>' +
          '<button type="button" class="do-reserve"' + (canRes ? '' : ' disabled') + '>📥 Reserve' + (v.supply.gold ? ' + gold' : '') + '</button></div>';
      } else if (!G.COLOURS.some(function (c) { return v.supply[c]; })) {
        html += '<div class="gm-actions"><span></span><button type="button" class="do-pass">Pass</button></div>';
      }
      html += '<p class="gm-help">Take 3 different chips, or tap one twice for 2 (when 4 are left). Each card you own is a gem of its colour for good. Ten chips at most.</p>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'gem-market', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'gm-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!myGo(v) || !prev || prev.n !== v.n || prev.phase !== v.phase) clear();
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; clear(); },
  });
})();
