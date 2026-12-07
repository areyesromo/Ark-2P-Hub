(function () {
  Ark.loadCss('/games/number-tiles/style.css');
  const ready = Ark.loadScript('/games/number-tiles/tiles.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  // Your turn's draft: the table and rack as you rearrange them, and the tile in your hand.
  let draft = null;
  let held = null;
  let order = 'colour';

  const fresh = function (v) { return { table: v.table.map(function (s) { return s.slice(); }), rack: v.rack.slice() }; };
  const mine = function (t) { return view && view.rack.indexOf(t) >= 0; };

  /** Take a tile from wherever it is in the draft. */
  function lift(t) {
    const i = draft.rack.indexOf(t);
    if (i >= 0) draft.rack.splice(i, 1);
    draft.table.forEach(function (s) { const k = s.indexOf(t); if (k >= 0) s.splice(k, 1); });
    draft.table = draft.table.filter(function (s) { return s.length; });
  }
  function moveTo(t, dest) {
    const target = typeof dest === 'number' ? draft.table[dest] : null;
    lift(t);
    if (dest === 'rack') draft.rack.push(t);
    else if (dest === 'new') draft.table.push([t]);
    else if (target) target.push(t);
    held = null;
  }

  function laid() {
    const before = {};
    view.table.flat().forEach(function (t) { before[t] = true; });
    return draft.table.flat().filter(function (t) { return !before[t]; });
  }

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (e.target.closest('.nt-sort')) { order = order === 'colour' ? 'number' : 'colour'; return render(); }
    if (v.phase !== 'play' || v.turn !== v.you || !draft) return;
    if (e.target.closest('.nt-reset')) { draft = fresh(v); held = null; return render(); }
    if (e.target.closest('.nt-draw')) { api.send({ type: 'draw' }); api.vibrate(15); draft = null; held = null; return; }
    if (e.target.closest('.nt-play')) {
      const table = draft.table.map(function (s) { const ok = ArkNumTiles.checkSet(s); return ok ? ok.tiles : s; });
      api.send({ type: 'play', table: table });
      api.vibrate(20);
      held = null;
      return;
    }
    const tile = e.target.closest('[data-t]');
    const set = e.target.closest('[data-set]');
    const inRack = e.target.closest('.nt-rack');
    if (e.target.closest('.nt-new')) { if (held) moveTo(held, 'new'); return render(); }
    if (tile) {
      const t = tile.getAttribute('data-t');
      if (held === t) held = null;
      else if (held && set) moveTo(held, Number(set.getAttribute('data-set')));
      else held = t;
      api.vibrate(8);
      return render();
    }
    if (held && set) { moveTo(held, Number(set.getAttribute('data-set'))); return render(); }
    if (held && inRack && mine(held)) { moveTo(held, 'rack'); return render(); }
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'roundEnd') return v.result.winner === null ? 'A tie' : v.result.winner === me ? '<span class="won">You win the game!</span>' : '<span class="lost">They win the game</span>';
    if (v.turn !== me) return v.phase === 'played' && v.drawn && v.lastMove && v.lastMove.kind === 'draw' && v.lastMove.by === me ? 'You drew ' + ArkNumTiles.tile(v.drawn) : 'Their turn…';
    if (v.rejected) return '<span class="bad">' + v.rejected.reason + '</span>';
    if (held) return mine(held) ? 'Tap a set, <b>＋ New set</b>, or your rack' : 'Tap a set or <b>＋ New set</b>';
    return '<strong>Your turn!</strong> Tap a tile to pick it up';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const me = v.you;
    const myGo = v.phase === 'play' && v.turn === me && draft;
    const table = myGo ? draft.table : v.table;
    const rack = myGo ? draft.rack : v.rack || [];
    const laidNow = myGo ? laid() : [];
    const laidSet = {};
    laidNow.forEach(function (t) { laidSet[t] = true; });
    let html = '<div class="nt-ptop"><span>You <b>' + rack.length + '</b> tiles</span><span>pool ' + v.pool + '</span><span>Them <b>' + v.rackSizes[1 - me] + '</b> tiles</span></div>' +
      '<p class="nt-msg">' + message(v) + '</p>';
    let allOk = true;
    let meldPts = 0;
    html += '<div class="nt-board"><div class="nt-sets">' + table.map(function (set, i) {
      const ok = ArkNumTiles.checkSet(set);
      if (!ok) allOk = false;
      const ours = set.some(function (t) { return laidSet[t]; });
      if (ok && set.every(function (t) { return laidSet[t]; })) meldPts += ok.values.reduce(function (a, b) { return a + b; }, 0);
      const shown = ok ? ok.tiles : set;
      return '<span class="nt-set' + (ok ? ' ok' : ' bad') + (ours ? ' mine' : '') + '" data-set="' + i + '">' + shown.map(function (t) {
        return ArkNumTiles.tile(t, (held === t ? 'held' : laidSet[t] ? 'laid' : ''), ' data-t="' + t + '"');
      }).join('') + '</span>';
    }).join('') + (myGo && held ? '<button type="button" class="nt-new">＋ New set</button>' : '') + (!table.length && !held ? '<span style="color:#fff;opacity:.7">The table is empty</span>' : '') + '</div></div>';
    const sorted = rack.slice().sort(ArkNumTiles.sortBy[order]);
    html += '<div class="nt-rackbar"><span>' + (v.melded[me] ? 'Your rack' : 'First meld: ' + (myGo ? meldPts : 0) + ' / ' + v.meld + ' points') + '</span><button type="button" class="nt-sort">Sort: ' + order + '</button></div>';
    html += '<div class="nt-rack">' + sorted.map(function (t) { return ArkNumTiles.tile(t, held === t ? 'held' : '', ' data-t="' + t + '"'); }).join('') + '</div>';
    if (myGo) {
      const canPlay = laidNow.length > 0 && allOk && (v.melded[me] || meldPts >= v.meld);
      html += '<div class="nt-actions"><button type="button" class="nt-reset">Undo all</button><button type="button" class="primary nt-play"' + (canPlay ? '' : ' disabled') + '>Play ' + (laidNow.length || '') + '</button><button type="button" class="nt-draw">Draw</button></div>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'number-tiles', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'nt-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      const myGo = v.phase === 'play' && v.turn === v.you && v.rack;
      // A fresh draft when your turn starts (a turned-down play keeps yours to fix).
      if (!myGo) { draft = null; held = null; }
      else if (!draft || !prev || prev.phase !== 'play' || prev.turn !== v.you || (v.n !== prev.n && !(v.rejected && v.rejected.n === v.n))) { draft = fresh(v); held = null; }
      if (prev && myGo && !(prev.phase === 'play' && prev.turn === v.you)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; draft = null; held = null; },
  });
})();
