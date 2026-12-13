// Property Tycoon on the TV (server/games/property-tycoon.js): the board with everyone's streets,
// houses and tokens; in the middle the money, the dice, the last card and what happened. A
// controller player steps through their moves in the middle too.
(function () {
  Ark.loadCss('/games/property-tycoon/style.css');
  const ready = Ark.loadScript('/games/property-tycoon/board.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;
  const pads = {}; // a controller player's place in the move list: { at, key }

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function padFor(v, slot) {
    const key = v.actions.map(function (a) { return a.id; }).join(',');
    let pad = pads[slot];
    if (!pad || pad.key !== key) pad = pads[slot] = { at: 0, key: key };
    pad.at = Math.min(pad.at, v.actions.length - 1);
    return pad;
  }

  const DOING = { roll: ' rolls', buy: ' is buying?', debt: ' must raise money', done: ' can build or end the turn' };

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const T = window.ArkTycoon;
    const who = function (s) { return nameOf(v, s); };
    const side = function (s) {
      return '<div class="pt-player p' + (s + 1) + (v.turn === s && v.phase !== 'over' ? ' turn' : '') + '"><div>' + nameOf(v, s) +
        (v.inJail[s] ? ' 🔒' : '') + (v.freeCards[s] ? ' 🎫' : '') + '</div><b class="pt-cash">' + T.money(v.cash[s]) + '</b><small>worth ' + T.money(v.worth[s]) + '</small></div>';
    };
    let say;
    if (v.phase === 'over') {
      say = v.winner === null ? '<span class="ark-result draw">A draw!</span>' : '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins! 🏆</span>' +
        '<div class="muted">' + (v.reason === 'bankrupt' ? nameOf(v, 1 - v.winner) + ' went bust' : 'the richer after ' + (v.round - 1) + ' rounds') + '</div>';
    } else {
      const secs = v.timed ? ' · <span class="pt-secs">' + Math.ceil(Math.max(0, v.timeLeftMs - (Date.now() - gotAt)) / 1000) + 's</span>' : '';
      say = nameOf(v, v.turn) + (v.phase === 'roll' && v.inJail[v.turn] ? ' is in Jail' : DOING[v.phase]) + secs;
    }
    // A controller player's move list.
    let moves = '';
    const p = v.players[v.turn];
    if (v.phase !== 'over' && p && p.local && !p.bot && v.actions.length) {
      const pad = padFor(v, v.turn);
      const from = Math.max(0, Math.min(pad.at - 2, v.actions.length - 5));
      moves = '<div class="pt-moves">' + v.actions.slice(from, from + 5).map(function (a, k) {
        return '<div class="pt-move' + (from + k === pad.at ? ' at' : '') + '">' + T.action(a, v) + '</div>';
      }).join('') + (v.actions.length > 5 ? '<small class="muted">' + (pad.at + 1) + ' of ' + v.actions.length + '</small>' : '') + '</div>';
    }
    const middle = '<div class="pt-mid">' +
      '<div class="pt-players">' + side(0) + side(1) + '</div>' +
      '<div class="pt-say">' + say + '</div>' +
      (v.dice ? '<div class="pt-roll">' + T.dice(v) + '</div>' : '') +
      (v.card ? '<div class="pt-card ' + v.card.deck + '"><b>' + (v.card.deck === 'luck' ? '❓ Luck' : '💰 Fortune') + '</b> ' + esc(v.card.text) + '</div>' : '') +
      moves +
      (moves ? '' : '<div class="pt-log">' + v.log.slice().reverse().slice(0, 4).map(function (l) { return '<div>' + T.logLine(l, who) + '</div>'; }).join('') + '</div>') +
      (v.maxRounds ? '<div class="muted pt-round">Round ' + Math.min(v.round, v.maxRounds) + ' of ' + v.maxRounds + '</div>' : '') +
      '</div>';
    root.innerHTML = T.board(v, middle, { mark: v.phase === 'buy' ? v.pos[v.turn] : null });
  }

  const owned = (v) => v.owner.filter((o) => o !== null).length;
  const built = (v) => v.houses.reduce((a, b) => a + b, 0);

  Ark.register('host', 'property-tycoon', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.dice && (!prev.dice || v.dice !== prev.dice) && JSON.stringify(v.dice) !== JSON.stringify(prev.dice)) return ['drop'];
      if (built(v) > built(prev)) return ['knock'];
      if (owned(v) > owned(prev)) return ['coin'];
      if (v.cash[0] + v.cash[1] !== prev.cash[0] + prev.cash[1] || v.cash[0] !== prev.cash[0]) return ['coin'];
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
      root.className = 'pt-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (!root || !view || !view.timed || view.phase === 'over') return;
        const s = Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000);
        root.querySelectorAll('.pt-secs').forEach(function (c) { c.textContent = s + 's'; });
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
