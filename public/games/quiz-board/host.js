(function () {
  Ark.loadCss('/games/quiz-board/style.css');
  const esc = Ark.escapeHtml;
  const KEYS = ['A', 'B', 'X', 'Y'];

  let root = null;
  let view = null;
  let viewAt = 0;
  let tick = null;

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function board(v) {
    let html = '<div class="qb-board" style="--cols:' + v.board.length + '">';
    v.board.forEach(function (c) { html += '<div class="qb-cat">' + esc(c.name) + '</div>'; });
    for (let row = 0; row < 4; row++) {
      v.board.forEach(function (c) {
        const cell = c.cells[row];
        html += '<div class="qb-cell' + (cell.used ? ' used' + (cell.by !== null ? ' p' + (cell.by + 1) : '') : '') + '">' + (cell.used ? '' : cell.value) + '</div>';
      });
    }
    return html + '</div>';
  }

  function answers(list, opts) {
    return '<div class="qb-answers">' + list.map(function (a, i) {
      let cls = 'qb-ans';
      if (opts.out && opts.out.includes(i)) cls += ' out';
      if (opts.correct === i) cls += ' right';
      let tags = '';
      (opts.marks || []).forEach(function (m) { if (m.choice === i) tags += '<span class="qb-tag p' + (m.slot + 1) + '">' + m.label + '</span>'; });
      return '<div class="' + cls + '"><b>' + KEYS[i] + '</b> ' + esc(a) + tags + '</div>';
    }).join('') + '</div>';
  }

  function clock() {
    const el = root && root.querySelector('.qb-clock');
    if (!el || !view) return;
    const live = ['pick', 'clue', 'steal', 'wager', 'final'].includes(view.phase);
    el.textContent = live ? Math.ceil(Math.max(0, view.leftMs - (performance.now() - viewAt)) / 1000) + ' s' : '';
  }

  function draw() {
    const v = view;
    if (!v || !root) return;
    let html = '<div class="qb-top"><span>' + nameOf(v, 0) + ' <b>' + v.scores[0] + '</b></span><span class="qb-clock muted"></span><span>' + nameOf(v, 1) + ' <b>' + v.scores[1] + '</b></span></div>';
    const c = v.clue;
    const f = v.final;
    if (v.phase === 'countdown') html += '<div class="qb-say">❓ Quiz Board: pick a clue, answer first, steal their misses</div>' + board(v);
    else if (v.phase === 'pick') html += '<div class="qb-say">' + nameOf(v, v.picker) + ' picks a clue</div>' + board(v);
    else if (c) {
      const marks = [];
      if (c.first) marks.push({ slot: c.first.slot, choice: c.first.choice, label: esc(v.players[c.first.slot].name) });
      if (c.steal) marks.push({ slot: c.steal.slot, choice: c.steal.choice, label: esc(v.players[c.steal.slot].name) });
      let say = 'First right answer wins ' + c.value + ', a wrong one loses it';
      if (v.phase === 'steal') say = nameOf(v, c.first.slot) + ' got it wrong (−' + c.value + ')! ' + nameOf(v, 1 - c.first.slot) + ' can steal it';
      if (v.phase === 'reveal') {
        const got = [c.first, c.steal].find(function (a) { return a && a.right; });
        say = got ? nameOf(v, got.slot) + (got === c.steal ? ' steals it! +' : ' takes it! +') + c.value : 'Nobody gets it';
      }
      html += '<div class="qb-card"><div class="qb-cardcat">' + esc(c.cat) + ' · ' + c.value + '</div><div class="qb-q">' + esc(c.q) + '</div>' +
        answers(c.answers, { out: c.out, correct: c.correct, marks: marks }) + '</div><div class="qb-say">' + say + '</div>';
    } else if (f) {
      if (v.phase === 'wager') {
        html += '<div class="qb-card"><div class="qb-cardcat">Final clue</div><div class="qb-q">' + esc(f.cat) + '</div></div>' +
          '<div class="qb-say">Wager on your phone, up to your score (it\'s secret) · ' +
          [0, 1].map(function (s) { return nameOf(v, s) + (f.wagered[s] ? ' ✅' : ' …'); }).join(' · ') + '</div>';
      } else {
        const done = f.picks !== null;
        const marks = done ? [0, 1].filter(function (s) { return f.picks[s] !== null; }).map(function (s) { return { slot: s, choice: f.picks[s], label: esc(v.players[s].name) }; }) : [];
        let say = 'Answer on your phone · ' + [0, 1].map(function (s) { return nameOf(v, s) + (f.answered[s] ? ' ✅' : ' …'); }).join(' · ');
        if (done) {
          say = [0, 1].map(function (s) {
            const ok = f.picks[s] === f.correct;
            return nameOf(v, s) + ' wagered ' + f.wagers[s] + ': <span class="' + (ok ? 'good' : 'bad') + '">' + (ok ? '+' : '−') + f.wagers[s] + '</span>';
          }).join(' · ');
        }
        html += '<div class="qb-card"><div class="qb-cardcat">Final · ' + esc(f.cat) + '</div><div class="qb-q">' + esc(f.q) + '</div>' +
          answers(f.answers, { correct: f.correct, marks: marks }) + '</div><div class="qb-say">' + say + '</div>';
      }
      if (v.phase === 'over') {
        html = html.replace('<div class="qb-card">', (v.winner === null ? '<div class="qb-big ark-result draw">A draw!</div>' : '<div class="qb-big ark-result won">' + nameOf(v, v.winner) + ' wins!</div>') + '<div class="qb-card">');
        html += '<p class="muted">Play again from a phone or with A.</p>';
      }
    }
    root.innerHTML = html;
    clock();
  }

  Ark.register('host', 'quiz-board', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === prev.phase) return [];
      if (v.phase === 'steal') return ['wrong'];
      if (v.phase === 'reveal' || v.phase === 'finalReveal') {
        const c = v.clue;
        const got = c && [c.first, c.steal].some(function (a) { return a && a.right; });
        return v.phase === 'finalReveal' ? ['reveal'] : got ? ['correct'] : ['wrong'];
      }
      if (v.phase === 'clue' || v.phase === 'final') return ['reveal'];
      return [];
    },
    padHint: 'Quiz Board plays on phones (the final wager is secret) · A: rematch at the end',
    pad: function (btn, v) {
      return v.phase === 'over' && (btn === 'A' || btn === 'START') ? { type: 'rematch' } : null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'qb-host';
      el.appendChild(root);
      tick = setInterval(clock, 250);
    },
    update: function (v) {
      view = v;
      viewAt = performance.now();
      draw();
    },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
