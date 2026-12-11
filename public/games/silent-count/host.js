(function () {
  Ark.loadCss('/games/silent-count/style.css');
  const esc = Ark.escapeHtml;

  let root = null;
  let key = '';

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }
  function hearts(n) { return n > 0 ? new Array(n + 1).join('❤️') : '💔'; }
  function stars(n) { return n ? new Array(n + 1).join('⭐') : 'No stars'; }

  function seat(v, slot) {
    const n = v.counts[slot];
    const backs = n ? new Array(Math.min(n, 12) + 1).join('<i class="sc-back"></i>') : '<span class="sc-done">✔</span>';
    const tag = v.phase === 'ready' ? (v.ready[slot] ? '<b class="sc-ok">✋ Ready</b>' : '<span class="muted">getting ready…</span>') : n ? n + (n === 1 ? ' card' : ' cards') : 'all played';
    return '<div class="sc-seat p' + (slot + 1) + '"><div class="sc-name">' + nameOf(v, slot) + '</div><div class="sc-backs">' + backs + '</div><div>' + tag + '</div></div>';
  }

  function draw(v) {
    const last = v.last;
    let line;
    if (v.phase === 'over') {
      line = '<div class="sc-big ark-result ' + (v.won ? 'won' : 'lost') + '">' + (v.won ? 'All ' + v.levels + ' levels! ' : 'Cleared ' + v.cleared + ' of ' + v.levels + ' levels') + '</div>' +
        '<div class="sc-stars">' + stars(v.stars) + '</div><p class="muted">Play again from a phone or with A.</p>';
    } else if (v.phase === 'ready') {
      line = '<div class="sc-big">Level ' + v.level + '</div><p>' + v.level + (v.level === 1 ? ' card' : ' cards') + ' each. No talking! Both press <b>Ready</b>, then play your lowest card when it feels right.</p>';
    } else if (v.phase === 'levelDone') {
      line = '<div class="sc-big good">Level ' + v.level + ' cleared! 🎉</div>' + ([3, 6, 9].indexOf(v.level) !== -1 && v.level < v.levels ? '<p>A bonus life ❤️ for the next level</p>' : '');
    } else if (last && last.missed.length) {
      line = '<div class="sc-oops">Oops! ' + nameOf(v, 1 - last.by) + ' still had ' + last.missed.join(', ') + ' · a life lost</div>';
    } else line = '<div class="muted sc-hush">🤫 …</div>';
    const pile = v.pile.slice(-6).map(function (p, i, a) {
      return '<div class="sc-card p' + (p.by + 1) + (i === a.length - 1 ? ' top' : '') + '">' + p.card + '</div>';
    }).join('');
    root.className = 'sc-host phase-' + v.phase + (last && last.missed.length && v.phase === 'play' ? ' oops' : '');
    root.innerHTML =
      '<div class="sc-top"><span>🤫 Level ' + v.level + ' / ' + v.levels + '</span><span class="sc-lives">' + hearts(v.lives) + '</span></div>' +
      '<div class="sc-table">' + seat(v, 0) +
      '<div class="sc-pile">' + (pile || '<div class="sc-card empty">0</div>') + '</div>' + seat(v, 1) + '</div>' +
      '<div class="sc-line">' + line + '</div>' +
      (v.thrown.length ? '<div class="sc-thrown muted">Thrown away: ' + v.thrown.join(', ') + '</div>' : '') +
      (v.phase === 'over' && v.hands ? '<div class="sc-thrown muted">' + [0, 1].filter(function (s) { return v.hands[s].length; }).map(function (s) { return nameOf(v, s) + ' still held ' + v.hands[s].join(', '); }).join(' · ') + '</div>' : '');
  }

  Ark.register('host', 'silent-count', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'levelDone' && prev.phase !== 'levelDone') return ['correct'];
      if (v.pile.length > prev.pile.length) return v.last && v.last.missed.length ? ['wrong'] : ['drop'];
      if (v.phase === 'play' && prev.phase === 'ready') return ['go'];
      return [];
    },
    padHint: 'Play on your phones (your cards are secret)',
    pad: function (btn, v) {
      return v.phase === 'over' && (btn === 'A' || btn === 'START') ? { type: 'rematch' } : null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'sc-host';
      el.appendChild(root);
    },
    update: function (v) {
      const k = JSON.stringify([v.phase, v.level, v.lives, v.ready, v.counts, v.pile.length, v.thrown.length]);
      if (k === key) return;
      key = k;
      draw(v);
    },
    unmount: function () { root = null; key = ''; },
  });
})();
