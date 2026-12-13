// Hex Island Duel on the TV (server/games/hex-island-duel.js): both realms, player 1's above and
// player 2's below, with the market, the dice and whose turn it is between them. A player on a
// controller picks their move from the list shown here.
(function () {
  Ark.loadCss('/games/hex-island-duel/style.css');
  const ready = Ark.loadScript('/games/hex-island-duel/realm.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;
  const pads = {}; // a controller player's place in the move list: { at, key }

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function secsLeft() {
    if (!view || !view.timed || !view.timeLeftMs) return null;
    return Math.max(0, Math.ceil((view.timeLeftMs - (Date.now() - gotAt)) / 1000));
  }

  function padFor(v, slot) {
    const key = v.actions.map(function (a) { return a.id; }).join(',');
    let pad = pads[slot];
    if (!pad || pad.key !== key) pad = pads[slot] = { at: 0, key: key };
    pad.at = Math.min(pad.at, v.actions.length - 1);
    return pad;
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const I = window.ArkIsland;
    const side = function (slot) {
      const turn = v.phase !== 'over' && v.turn === slot;
      return '<div class="hi-side p' + (slot + 1) + (turn ? ' turn' : '') + '"><div class="hi-who">' + nameOf(v, slot) + (turn ? ' <small>to play</small>' : '') + '</div>' +
        '<div class="hi-stats">' + I.stats(v, slot) + '</div><div class="hi-realm-wrap">' + I.realm(v, slot) + '</div></div>';
    };
    const secs = secsLeft();
    let mid;
    if (v.phase === 'over') {
      mid = '<div class="hi-over">' + (v.winner === null ? '<span class="ark-result draw">A draw!</span>' : '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins!</span>') +
        ' <small>⭐ ' + v.realms[0].points + ' – ' + v.realms[1].points + '</small></div>';
    } else {
      const what = v.phase === 'roll' ? 'rolls the dice' : v.phase === 'pick' ? 'picks a resource' : v.trading ? 'is trading ' + I.RES_ICON[v.trading] : 'builds';
      mid = '<div class="hi-turnline">' + nameOf(v, v.turn) + ' ' + what + (secs !== null ? ' · <span class="hi-secs">' + secs + 's</span>' : '') +
        ' <small>round ' + v.round + '</small></div><div class="hi-event">' + (I.event(v, function (s) { return nameOf(v, s); }) || '&nbsp;') + '</div>';
    }
    const market = '<div class="hi-market">' + v.market.map(function (k) { return I.card(v, k); }).join('') +
      '<div class="hi-deck">🂠 ' + v.deckLeft + '<small>in the deck</small></div></div>';
    // A controller player's move list.
    let moves = '';
    const p = v.players[v.turn];
    if (v.phase !== 'over' && p && p.local && !p.bot) {
      const pad = padFor(v, v.turn);
      moves = '<div class="hi-moves">' + v.actions.map(function (a, i) {
        return '<div class="hi-move' + (i === pad.at ? ' at' : '') + '">' + I.action(a) + '</div>';
      }).join('') + '</div>';
    }
    root.innerHTML = side(0) + '<div class="hi-middle"><div class="hi-midtop">' + mid + '</div>' + market + moves + '</div>' + side(1);
  }

  Ark.register('host', 'hex-island-duel', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.dice && (!prev.dice || prev.phase === 'roll') && v.phase !== 'roll') return [v.dice.what === 'quiet' ? 'drop' : 'reveal'];
      if (v.realms[0].points + v.realms[1].points > prev.realms[0].points + prev.realms[1].points) return ['point'];
      if (v.turn !== prev.turn) return ['tick'];
      return [];
    },
    padHint: '▲ ▼ (or ◀ ▶) step through your moves · A makes it · A: rematch at the end',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.turn !== slot || !v.actions.length) return null;
      const pad = padFor(v, slot);
      if (btn === 'UP' || btn === 'LEFT') pad.at = (pad.at + v.actions.length - 1) % v.actions.length;
      else if (btn === 'DOWN' || btn === 'RIGHT') pad.at = (pad.at + 1) % v.actions.length;
      else if (btn === 'A') return { type: 'act', id: v.actions[pad.at].id };
      render();
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'hi-host';
      el.appendChild(root);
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
      delete pads[0];
      delete pads[1];
    },
  });
})();
