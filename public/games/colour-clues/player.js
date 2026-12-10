(function () {
  Ark.loadCss('/games/colour-clues/style.css');
  const ready = Ark.loadScript('/games/colour-clues/grid.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let picked = null; // the cell you've tapped, before you lock it in
  let drawnKey = '';

  const myClue = (v) => v.phase === 'clue' && v.giver === v.you;
  const myGuess = (v) => v.phase === 'guess' && v.giver !== v.you;
  const myGo = (v) => myClue(v) || myGuess(v);
  const ok = (w) => /^[a-z]{2,16}$/.test(w.trim().toLowerCase());

  function sendClue(word) {
    if (!view || !myClue(view) || !ok(word)) return;
    api.vibrate(20);
    api.send({ type: 'clue', word: word.trim().toLowerCase() });
  }

  function onClick(e) {
    if (!view) return;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.word) return sendClue(b.dataset.word);
    if (b.classList.contains('cc-send')) return sendClue(root.querySelector('.cc-form input').value);
    if (b.dataset.c && myGuess(view)) { picked = [Number(b.dataset.c), Number(b.dataset.r)]; api.vibrate(8); return render(true); }
    if (b.classList.contains('cc-go') && picked && myGuess(view)) { api.vibrate(20); api.send({ type: 'guess', c: picked[0], r: picked[1] }); }
  }

  function onKey(e) {
    if (e.key === 'Enter' && e.target.matches && e.target.matches('.cc-form input')) sendClue(e.target.value);
  }

  function onInputChange(e) {
    if (!e.target.matches('.cc-form input')) return;
    const b = root.querySelector('.cc-send');
    if (b) b.disabled = !ok(e.target.value);
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === null ? '<span class="big ark-result draw">A draw</span>' : v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'reveal') {
      const r = v.result;
      const mine = r.points[me];
      const head = r.distance === null ? 'No pick. ' : r.distance === 0 ? 'Spot on! 🎯 ' : r.distance + (r.distance === 1 ? ' step' : ' steps') + ' away. ';
      return head + (mine ? '<span class="won">+' + mine + ' to you</span>' : '<span class="lost">nothing for you</span>');
    }
    if (myClue(v)) return 'Your secret colour: give a <b>one-word</b> clue';
    if (myGuess(v)) return v.clue ? 'Their clue:' : 'No clue! Pick blind';
    return v.phase === 'clue' ? 'They’re thinking of a clue…' : 'They’re picking…';
  }

  function render(force) {
    if (!root || !view || !loaded) return;
    const v = view;
    const C = ArkColours;
    const me = v.you;
    // Don't redraw (and lose what you're typing) unless something's changed.
    const key = v.phase + ':' + v.round + ':' + v.scores.join() + ':' + (picked || '');
    if (key === drawnKey && !force) return;
    drawnKey = key;
    let html = '<div class="cc-ptop"><span>You <b>' + v.scores[me] + '</b></span><span>Clue ' + Math.min(v.round, v.rounds) + '/' + v.rounds + '</span><span>Them <b>' + v.scores[1 - me] + '</b></span></div>';
    html += '<p class="cc-msg">' + message(v) + '</p>';
    if (myClue(v)) {
      html += '<div class="cc-secret"><span class="cc-swatch" style="background:' + C.cellColour(v.target[0], v.target[1]) + '"></span></div>';
      html += C.chart([{ at: v.target, cls: 'target' }]);
      html += '<div class="cc-form"><input type="text" maxlength="16" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="one word"><button type="button" class="primary cc-send" disabled>Send</button></div>';
      html += '<div class="cc-words">' + v.suggest.map(function (w) { return '<button type="button" data-word="' + esc(w) + '">' + esc(w) + '</button>'; }).join('') + '</div>';
    } else if (myGuess(v)) {
      if (v.clue) html += '<div class="cc-bigclue">“' + esc(v.clue) + '”</div>';
      html += C.chart([], true, picked);
      html += '<button type="button" class="primary cc-go"' + (picked ? '' : ' disabled') + '>' + (picked ? 'Pick this colour' : 'Tap a colour') + '</button>';
    } else {
      if (v.clue && v.phase !== 'clue') html += '<div class="cc-bigclue">“' + esc(v.clue) + '”</div>';
      const marks = [];
      if (v.result) {
        marks.push({ at: v.result.target, cls: 'target' });
        if (v.guess) marks.push({ at: v.guess, cls: 'guess' });
      } else if (v.target) marks.push({ at: v.target, cls: 'target' });
      html += C.chart(marks);
      if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    }
    root.innerHTML = html;
  }

  Ark.register('player', 'colour-clues', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'cc-phone';
      root.addEventListener('click', onClick);
      root.addEventListener('keydown', onKey);
      root.addEventListener('input', onInputChange);
      el.appendChild(root);
      drawnKey = '';
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!prev || prev.round !== v.round || prev.phase !== v.phase) picked = null;
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(20);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; },
  });
})();
