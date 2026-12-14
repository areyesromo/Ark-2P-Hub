// Outbreak on the TV (server/games/outbreak.js): the world map with every cube, lab and the two of
// you, and beside it the cures, the outbreaks and the spread, both hands, whose turn it is and what
// the last turn brought. A controller player steps through their moves there too.
(function () {
  Ark.loadCss('/games/outbreak/style.css');
  const ready = Ark.loadScript('/games/outbreak/map.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;
  const pads = {}; // a controller player's place in the move list: { at, key }

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';
  const mover = (v) => (v.phase === 'discard' ? v.discarder : v.turn);

  function padFor(v, slot) {
    const list = window.ArkOutbreak.sorted(v.actions);
    const key = list.map(function (a) { return a.id; }).join(',');
    let pad = pads[slot];
    if (!pad || pad.key !== key) pad = pads[slot] = { at: 0, key: key };
    pad.at = Math.min(pad.at, list.length - 1);
    pad.list = list;
    return pad;
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const O = window.ArkOutbreak;
    let say;
    if (v.phase === 'over') say = O.overLine(v);
    else {
      const secs = v.timed ? ' · <span class="ob-secs">' + Math.ceil(Math.max(0, v.timeLeftMs - (Date.now() - gotAt)) / 1000) + 's</span>' : '';
      say = v.phase === 'discard' ? nameOf(v, v.discarder) + ' must throw a card away' + secs
        : nameOf(v, v.turn) + ' · ' + v.left + (v.left === 1 ? ' action' : ' actions') + ' left' + secs;
    }
    const hand = function (s) {
      return '<div class="ob-hand p' + (s + 1) + (mover(v) === s && v.phase !== 'over' ? ' turn' : '') + '"><div class="ob-who">' + nameOf(v, s) + ' <small class="muted">' + O.ROLES[v.roles[s]] + ' · in ' + esc(O.name(v.pos[s])) + '</small></div>' +
        '<div class="ob-cards">' + (v.hands[s].length ? v.hands[s].slice().sort(function (a, b) { return a - b; }).map(function (c) { return O.card(c); }).join('') : '<span class="muted">No cards</span>') + '</div></div>';
    };
    let moves = '';
    const who = mover(v);
    const p = v.players[who];
    let mark = null;
    if (v.phase !== 'over' && p && p.local && !p.bot && v.actions.length) {
      const pad = padFor(v, who);
      const list = pad.list;
      const from = Math.max(0, Math.min(pad.at - 2, list.length - 6));
      const chosen = list[pad.at].id.split(':');
      if (/^(drive|fly|charter|shuttle)$/.test(chosen[0])) mark = Number(chosen[1]);
      moves = '<div class="ob-moves">' + list.slice(from, from + 6).map(function (a, k) {
        return '<div class="ob-move' + (from + k === pad.at ? ' at' : '') + '">' + O.action(a, v) + '</div>';
      }).join('') + (list.length > 6 ? '<small class="muted">' + (pad.at + 1) + ' of ' + list.length + '</small>' : '') + '</div>';
    }
    const lines = O.news(v);
    root.innerHTML = '<div class="ob-board">' + O.map(v, { mark: mark }) + '</div>' +
      '<div class="ob-side">' + O.status(v) +
      '<div class="ob-say">' + say + '</div>' + moves + hand(0) + hand(1) +
      (lines.length && !moves ? '<div class="ob-news"><div class="muted">Last turn</div>' + lines.slice(0, 8).map(function (l) { return '<div>' + l + '</div>'; }).join('') + '</div>' : '') +
      '</div>';
  }

  Ark.register('host', 'outbreak', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return [v.won ? 'fanfare' : 'wrong'];
      if (v.cured.filter(Boolean).length > prev.cured.filter(Boolean).length) return ['correct'];
      if (v.outbreaks > prev.outbreaks) return ['boom'];
      if (v.turnNo !== prev.turnNo && v.news.some(function (n) { return n.kind === 'epidemic'; })) return ['crash'];
      if (v.turnNo !== prev.turnNo) return ['tick'];
      if (v.labs.length > prev.labs.length) return ['knock'];
      if (v.pos[0] !== prev.pos[0] || v.pos[1] !== prev.pos[1]) return ['whoosh'];
      return [];
    },
    padHint: '▲ ▼ (or ◀ ▶) step through your moves · A makes it · A: play again at the end',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (mover(v) !== slot || !v.actions.length || !window.ArkOutbreak) return null;
      const pad = padFor(v, slot);
      if (btn === 'UP' || btn === 'LEFT') pad.at = (pad.at + pad.list.length - 1) % pad.list.length;
      else if (btn === 'DOWN' || btn === 'RIGHT') pad.at = (pad.at + 1) % pad.list.length;
      else if (btn === 'A') return { type: 'act', id: pad.list[pad.at].id };
      render();
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'ob-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (!root || !view || !view.timed || view.phase === 'over') return;
        const s = Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000);
        root.querySelectorAll('.ob-secs').forEach(function (c) { c.textContent = s + 's'; });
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
