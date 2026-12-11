(function () {
  Ark.loadCss('/games/quiz-board/style.css');
  const esc = Ark.escapeHtml;
  const KEYS = ['A', 'B', 'X', 'Y'];

  let root = null;
  let api = null;
  let view = null;
  let wager = 0;
  let key = '';

  function answerButtons(list, opts) {
    return '<div class="qb-pans">' + list.map(function (a, i) {
      const off = opts.disabled || (opts.out && opts.out.includes(i));
      let cls = 'qb-pan';
      if (opts.out && opts.out.includes(i)) cls += ' out';
      if (opts.correct === i) cls += ' right';
      if (opts.mine === i) cls += ' mine';
      return '<button class="' + cls + '" data-choice="' + i + '"' + (off ? ' disabled' : '') + '><b>' + KEYS[i] + '</b> ' + esc(a) + '</button>';
    }).join('') + '</div>';
  }

  function draw() {
    const v = view;
    if (!v || !root) return;
    const me = v.you;
    let html = '<div class="qb-ptop"><span>You <b>' + v.scores[me] + '</b></span><span>Them <b>' + v.scores[1 - me] + '</b></span></div>';
    const c = v.clue;
    const f = v.final;
    if (v.phase === 'countdown') html += '<div class="qb-pmsg">Get ready…</div>';
    else if (v.phase === 'pick') {
      if (v.picker === me) {
        html += '<div class="qb-pmsg">Your pick: choose a clue</div><div class="qb-pboard" style="--cols:' + v.board.length + '">';
        v.board.forEach(function (cat) { html += '<div class="qb-pcat">' + esc(cat.name) + '</div>'; });
        for (let row = 0; row < 4; row++) {
          v.board.forEach(function (cat, col) {
            const cell = cat.cells[row];
            html += cell.used ? '<div></div>' : '<button class="qb-pcell" data-col="' + col + '" data-row="' + row + '">' + cell.value + '</button>';
          });
        }
        html += '</div>';
      } else html += '<div class="qb-pmsg">They\'re picking a clue…</div>';
    } else if (c) {
      const mineFirst = c.first && c.first.slot === me;
      let msg = 'First right answer wins ' + c.value + ' (a wrong one loses it)';
      let disabled = false;
      if (v.phase === 'steal') {
        msg = mineFirst ? 'Wrong! They can steal it…' : 'They got it wrong: steal it! (free go)';
        disabled = mineFirst;
      }
      if (v.phase === 'reveal') {
        const got = [c.first, c.steal].find(function (a) { return a && a.right; });
        msg = got ? (got.slot === me ? '<span class="good">+' + c.value + '!</span>' : '<span class="bad">They got it</span>') : 'Nobody got it';
        disabled = true;
      }
      const mine = [c.first, c.steal].find(function (a) { return a && a.slot === me; });
      html += '<div class="qb-pcat-name">' + esc(c.cat) + ' · ' + c.value + '</div><div class="qb-pq">' + esc(c.q) + '</div>' +
        answerButtons(c.answers, { out: c.out, correct: c.correct, disabled: disabled, mine: mine ? mine.choice : null }) + '<div class="qb-pmsg">' + msg + '</div>';
    } else if (f && v.phase === 'wager') {
      html += '<div class="qb-pcat-name">Final clue</div><div class="qb-pq">' + esc(f.cat) + '</div>';
      if (v.myWager !== null) html += '<div class="qb-pmsg">You wagered ' + v.myWager + '. Waiting…</div>';
      else {
        wager = Math.min(wager, v.maxWager);
        html += '<div class="qb-wager"><button data-w="-100">−100</button><b>' + wager + '</b><button data-w="100">+100</button></div>' +
          '<div class="qb-wager"><button data-w="none">0</button><button data-w="half">Half</button><button data-w="all">All ' + v.maxWager + '</button></div>' +
          '<button class="primary qb-lock">Wager ' + wager + '</button><div class="qb-pmsg muted">Right adds it, wrong takes it off. Secret till the end.</div>';
      }
    } else if (f) {
      const done = f.picks !== null;
      html += '<div class="qb-pcat-name">Final · ' + esc(f.cat) + ' · wager ' + v.myWager + '</div><div class="qb-pq">' + esc(f.q) + '</div>' +
        answerButtons(f.answers, { correct: f.correct, disabled: v.myFinal !== null || done, mine: v.myFinal });
      if (v.phase === 'over') {
        html += v.winner === null ? '<div class="qb-big ark-result draw">A draw!</div>' : v.winner === me ? '<div class="qb-big ark-result won">You win! 🏆</div>' : '<div class="qb-big ark-result lost">You lose</div>';
        html += '<button class="primary rematch">Rematch</button>';
      } else if (v.myFinal !== null && !done) html += '<div class="qb-pmsg">Locked in. Waiting…</div>';
    }
    root.innerHTML = html;
  }

  Ark.register('player', 'quiz-board', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'qb-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        const b = e.target.closest('button');
        if (!b || b.disabled || !view) return;
        if (b.classList.contains('rematch')) return api.send({ type: 'rematch' });
        if (b.hasAttribute('data-col')) return api.send({ type: 'pick', col: Number(b.getAttribute('data-col')), row: Number(b.getAttribute('data-row')) });
        if (b.hasAttribute('data-choice')) {
          if (api.vibrate) api.vibrate(10);
          return api.send({ type: 'answer', choice: Number(b.getAttribute('data-choice')) });
        }
        const w = b.getAttribute('data-w');
        if (w) {
          const max = view.maxWager;
          wager = w === 'none' ? 0 : w === 'half' ? Math.round(max / 200) * 100 : w === 'all' ? max : Math.max(0, Math.min(max, wager + Number(w)));
          return draw();
        }
        if (b.classList.contains('qb-lock')) api.send({ type: 'wager', amount: wager });
      });
    },
    update: function (v) {
      if (v.phase !== 'wager') wager = 0;
      view = v;
      const k = JSON.stringify([v.phase, v.clue, v.final, v.scores, v.picker, v.myWager, v.myFinal]);
      if (k === key) return;
      key = k;
      draw();
    },
    unmount: function () { root = view = null; key = ''; },
  });
})();
