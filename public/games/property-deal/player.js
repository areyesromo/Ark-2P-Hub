(function () {
  Ark.loadCss('/games/property-deal/style.css');
  const ready = Ark.loadScript('/games/property-deal/cards.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let picked = null; // a hand card
  let target = null; // Swap: their property
  let doubled = false; // Rent: with a Double Rent
  let chosen = []; // cards picked to pay with, or to throw away

  const reset = function () { picked = null; target = null; doubled = false; chosen = []; };
  const has = function (hand, kind) { return hand.find(function (id) { return id.indexOf(kind) === 0; }); };
  const full = function (props, c) { return props[c].length >= ArkDeal.COLOURS[c].size; };
  const toggle = function (list, id) { const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); else list.push(id); };

  function rentFor(props, builds, c) {
    const n = Math.min(props[c].length, ArkDeal.COLOURS[c].size);
    if (!n) return 0;
    const b = builds[c] || [];
    const hasB = function (k) { return b.some(function (x) { return x.indexOf('A:' + k) === 0; }); };
    return ArkDeal.COLOURS[c].rent[n - 1] + (full(props, c) ? (hasB('house') ? 3 : 0) + (hasB('hotel') ? 4 : 0) : 0);
  }

  /** Everything this player could pay with (worth something). */
  function payable(v, s) {
    const out = v.banks[s].slice();
    ArkDeal.LIST.forEach(function (c) { out.push.apply(out, v.props[s][c].concat(v.builds[s][c])); });
    return out.filter(function (id) { return ArkDeal.value(id) > 0; });
  }
  const sum = function (ids) { return ids.reduce(function (t, id) { return t + ArkDeal.value(id); }, 0); };

  function send(m) { api.send(m); api.vibrate(15); reset(); }

  function onClick(e) {
    if (!view) return;
    const v = view;
    const me = v.you;
    const el = function (sel) { return e.target.closest(sel); };
    if (el('.rematch')) return api.send({ type: 'rematch' });
    const p = v.pending;
    // Answering an action.
    if (v.phase === 'respond' && p && p.to === me) {
      if (el('.pd-no')) return send({ type: 'no' });
      if (el('.pd-accept')) return send({ type: 'accept' });
      const c = el('[data-pay]');
      if (c) { toggle(chosen, c.getAttribute('data-pay')); return render(); }
      if (el('.pd-pay')) return send({ type: 'pay', cards: chosen.slice() });
      return;
    }
    if (v.phase === 'counter' && p && p.from === me) {
      if (el('.pd-no')) return send({ type: 'no' });
      if (el('.pd-accept')) return send({ type: 'accept' });
      return;
    }
    if (v.turn !== me) return;
    if (v.phase === 'discard') {
      const c = el('[data-card]');
      if (c) { toggle(chosen, c.getAttribute('data-card')); return render(); }
      if (el('.pd-drop')) return send({ type: 'discard', cards: chosen.slice() });
      return;
    }
    if (v.phase !== 'play') return;
    if (el('.pd-end')) return send({ type: 'end' });
    const c = el('[data-card]');
    if (c) { const id = c.getAttribute('data-card'); reset(); picked = id; api.vibrate(8); return render(); }
    if (!picked) return;
    if (el('.pd-bank-it')) return send({ type: 'bank', card: picked });
    if (el('.pd-play')) return send({ type: 'action', card: picked });
    if (el('.pd-double')) { doubled = !doubled; return render(); }
    const col = el('[data-colour-pick]');
    if (col) {
      const k = col.getAttribute('data-colour-pick');
      const info = ArkDeal.info(picked);
      if (info.type === 'prop' || info.type === 'wild') return send({ type: 'property', card: picked, colour: k });
      if (info.type === 'rent') return send(Object.assign({ type: 'rent', card: picked, colour: k }, doubled ? { double: has(v.hand, 'A:double:') } : {}));
      if (info.action === 'grab') return send({ type: 'action', card: picked, colour: k });
      if (info.action === 'house' || info.action === 'hotel') return send({ type: 'build', card: picked, colour: k });
    }
    const t = el('[data-target]');
    if (t) {
      const id = t.getAttribute('data-target');
      if (picked.indexOf('A:swipe') === 0) return send({ type: 'action', card: picked, target: id });
      target = id;
      return render();
    }
    const g = el('[data-give]');
    if (g && target) return send({ type: 'action', card: picked, target: target, give: g.getAttribute('data-give') });
  }

  const colourBtn = function (c, label) {
    return '<button type="button" data-colour-pick="' + c + '"><span class="dot" style="background:' + ArkDeal.COLOURS[c].hex + '"></span>' + label + '</button>';
  };

  /** What the picked card can do. */
  function options(v) {
    const me = v.you;
    const mine = v.props[me];
    const theirs = v.props[1 - me];
    const info = ArkDeal.info(picked);
    let help;
    let choices = '';
    const bank = info.type !== 'prop' && info.type !== 'wild' ? '<button type="button" class="pd-bank-it">Bank it (' + info.value + ')</button>' : '';
    if (info.type === 'money') help = 'Money goes in your bank';
    else if (info.type === 'prop' || info.type === 'wild') {
      help = 'Lay it in a colour';
      choices = info.colours.map(function (c) { return colourBtn(c, ArkDeal.COLOURS[c].name + ' ' + mine[c].length + '/' + ArkDeal.COLOURS[c].size); }).join('');
    } else if (info.type === 'rent') {
      const owned = info.colours.filter(function (c) { return mine[c].length; });
      help = owned.length ? 'Charge rent for a colour you own' : 'You own none of these colours';
      choices = owned.map(function (c) { return colourBtn(c, ArkDeal.COLOURS[c].name + ': ' + rentFor(mine, v.builds[me], c) * (doubled ? 2 : 1)); }).join('');
      if (owned.length && has(v.hand, 'A:double:') && v.plays >= 2) choices += '<button type="button" class="pd-double' + (doubled ? ' primary' : '') + '">✖️2 Double Rent ' + (doubled ? 'on' : 'off') + '</button>';
    } else {
      const a = info.action;
      help = ArkDeal.ACTIONS[a].help;
      if (a === 'bonus' || a === 'debt' || a === 'party') choices = '<button type="button" class="primary pd-play">' + ArkDeal.ACTIONS[a].icon + ' Play it</button>';
      if (a === 'grab') {
        const sets = ArkDeal.LIST.filter(function (c) { return full(theirs, c); });
        choices = sets.map(function (c) { return colourBtn(c, 'Take ' + ArkDeal.COLOURS[c].name); }).join('');
        if (!sets.length) help = 'They have no full set to grab yet';
      }
      if (a === 'swipe') help = 'Tap one of their properties (lit up) to take it';
      if (a === 'swap') help = target ? 'Now tap one of yours (lit up) to give' : 'Tap one of their properties (lit up), then one of yours';
      if (a === 'house' || a === 'hotel') {
        const ok = ArkDeal.LIST.filter(function (c) {
          if (!full(mine, c) || c === 'station' || c === 'utility') return false;
          const b = v.builds[me][c];
          const h = b.some(function (x) { return x.indexOf('A:house') === 0; });
          return a === 'house' ? !h : h && !b.some(function (x) { return x.indexOf('A:hotel') === 0; });
        });
        choices = ok.map(function (c) { return colourBtn(c, ArkDeal.COLOURS[c].name); }).join('');
        if (!ok.length) help = a === 'house' ? 'Needs a full set (not stations or utilities)' : 'Needs a full set with a house';
      }
    }
    return '<p class="pd-help">' + help + '</p><div class="pd-choices">' + choices + bank + '</div>';
  }

  function message(v) {
    const me = v.you;
    const p = v.pending;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'roundEnd') return v.result.winner === me ? '<span class="won">Three sets: you win this game!</span>' : '<span class="lost">They got three sets</span>';
    if (v.phase === 'respond' && p.to === me) {
      if (p.kind === 'rent' || p.kind === 'debt' || p.kind === 'party') return '<strong>Pay ' + p.amount + '</strong> (' + (p.kind === 'rent' ? 'rent' + (p.double ? ', doubled' : '') : p.kind === 'party' ? 'a party' : 'a debt') + '): tap what to give';
      return '<strong>They play ' + (p.kind === 'grab' ? 'Set Grab' : p.kind === 'swipe' ? 'Swipe' : 'Swap') + '!</strong>';
    }
    if (v.phase === 'counter' && p.from === me) return '<strong>🚫 They said No Deal!</strong>';
    if (v.phase === 'respond' || v.phase === 'counter') return 'Waiting for them…';
    if (v.turn !== me) return 'Their turn…';
    if (v.phase === 'discard') return '<strong>Too many cards:</strong> throw away ' + (v.hand.length - 7);
    return '<strong>Your turn:</strong> ' + v.plays + ' play' + (v.plays === 1 ? '' : 's') + ' left';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const me = v.you;
    const p = v.pending;
    const myPlay = v.phase === 'play' && v.turn === me;
    const paying = v.phase === 'respond' && p && p.to === me && (p.kind === 'rent' || p.kind === 'debt' || p.kind === 'party');
    const swiping = myPlay && picked && (picked.indexOf('A:swipe') === 0 || picked.indexOf('A:swap') === 0);
    const giving = myPlay && picked && picked.indexOf('A:swap') === 0 && target;
    const theirs = v.props[1 - me];
    const mine = v.props[me];
    const looseOf = function (props) { return function (id) { const c = ArkDeal.LIST.find(function (k) { return props[k].indexOf(id) >= 0; }); return c && !full(props, c); }; };
    const theirLoose = looseOf(theirs);
    const myLoose = looseOf(mine);
    let html = '<div class="pd-ptop"><span>You <b>' + '🏆'.repeat(v.sets[me]) + (v.sets[me] ? '' : '0') + '/3</b></span><span>deck ' + v.deck + '</span><span>Them <b>' + '🏆'.repeat(v.sets[1 - me]) + (v.sets[1 - me] ? '' : '0') + '/3</b> · ' + v.handSizes[1 - me] + ' cards</span></div>' +
      '<p class="pd-msg">' + message(v) + '</p>';
    html += '<div class="pd-zone"><h4><span>Theirs</span><span>bank ' + ArkDeal.bankTotal(v.banks[1 - me]) + '</span></h4><div class="pd-piles">' +
      ArkDeal.piles(theirs, v.builds[1 - me], function (id) { return swiping && !target && theirLoose(id) ? ' data-target="' + id + '"' : ''; }, function (id) { return target === id ? 'chosen' : swiping && !target && theirLoose(id) ? 'pick' : ''; }) + '</div></div>';
    html += '<div class="pd-zone"><h4><span>Yours</span><span>bank ' + ArkDeal.bankTotal(v.banks[me]) + '</span></h4><div class="pd-piles">' +
      ArkDeal.piles(mine, v.builds[me], function (id) { return paying && ArkDeal.value(id) > 0 ? ' data-pay="' + id + '"' : giving && myLoose(id) ? ' data-give="' + id + '"' : ''; }, function (id) { return chosen.indexOf(id) >= 0 ? 'chosen' : (paying && ArkDeal.value(id) > 0) || (giving && myLoose(id)) ? 'pick' : ''; }) + '</div>' +
      (paying ? '<div class="pd-bank" style="margin-top:6px">' + v.banks[me].map(function (id) { return ArkDeal.card(id, chosen.indexOf(id) >= 0 ? 'chosen' : 'pick', ' data-pay="' + id + '"'); }).join('') + '</div>' : '') + '</div>';
    if (v.hand) {
      const tappable = myPlay || (v.phase === 'discard' && v.turn === me);
      html += '<div class="pd-hand">' + v.hand.map(function (id) {
        const on = picked === id || (v.phase === 'discard' && chosen.indexOf(id) >= 0);
        return '<button type="button" data-card="' + id + '"' + (tappable ? '' : ' disabled') + '>' + ArkDeal.card(id, on ? 'on' : '') + '</button>';
      }).join('') + '</div>';
    }
    const noCard = v.hand && has(v.hand, 'A:no:');
    if (myPlay) {
      if (picked) html += options(v);
      else html += '<p class="pd-help">Tap a card to play it</p>';
      html += '<div class="pd-actions"><button type="button" class="pd-end wide">End turn</button></div>';
    } else if (paying) {
      const all = payable(v, me);
      const enough = sum(chosen) >= p.amount || (all.length && chosen.length === all.length) || !all.length;
      html += '<p class="pd-help">Picked ' + sum(chosen) + ' of ' + p.amount + (all.length ? '' : ' · you have nothing to pay with') + '</p><div class="pd-actions">' +
        '<button type="button" class="primary pd-pay"' + (enough ? '' : ' disabled') + '>Pay ' + sum(chosen) + '</button>' +
        '<button type="button" class="pd-no"' + (noCard ? '' : ' disabled') + '>🚫 No Deal</button></div>';
    } else if (v.phase === 'respond' && p && p.to === me) {
      html += '<div class="pd-actions"><button type="button" class="pd-accept">Let it happen</button><button type="button" class="primary pd-no"' + (noCard ? '' : ' disabled') + '>🚫 No Deal</button></div>';
    } else if (v.phase === 'counter' && p && p.from === me) {
      html += '<div class="pd-actions"><button type="button" class="pd-accept">Fair enough</button><button type="button" class="primary pd-no"' + (noCard ? '' : ' disabled') + '>🚫 No Deal back</button></div>';
    } else if (v.phase === 'discard' && v.turn === me) {
      const extra = v.hand.length - 7;
      html += '<div class="pd-actions"><button type="button" class="primary pd-drop wide"' + (chosen.length === extra ? '' : ' disabled') + '>Throw away ' + chosen.length + '/' + extra + '</button></div>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'property-deal', {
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
      if (!prev || prev.n !== v.n || prev.phase !== v.phase) reset();
      const mineNow = (v.phase === 'play' || v.phase === 'discard') ? v.turn === v.you : v.pending && (v.phase === 'respond' ? v.pending.to : v.pending.from) === v.you;
      const minePrev = prev && ((prev.phase === 'play' || prev.phase === 'discard') ? prev.turn === v.you : prev.pending && (prev.phase === 'respond' ? prev.pending.to : prev.pending.from) === v.you);
      if (prev && mineNow && !minePrev) api.vibrate(40);
      render();
      Ark.phoneClock(mineNow && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; reset(); },
  });
})();
