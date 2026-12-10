(function () {
  Ark.loadCss('/games/price-guess/style.css');
  const esc = Ark.escapeHtml;

  let root = null;
  let api = null;
  let view = null;
  let entry = ''; // the digits typed so far
  let entryKey = '';

  const money = (n) => '$' + Number(n).toLocaleString('en-US');
  const myGo = (v) => v.phase === 'guess' && v.turn === v.you;

  function send() {
    const n = Number(entry);
    const v = view;
    if (!v || !myGo(v) || !entry || n < 1 || n === v.guesses[1 - v.you]) return;
    api.vibrate(20);
    api.send({ type: 'guess', amount: n });
  }

  function key(k) {
    if (!view || !myGo(view)) return;
    if (k === 'del') entry = entry.slice(0, -1);
    else if (/^\d$/.test(k) && entry.length < 6 && !(entry === '' && k === '0')) entry += k;
    api.vibrate(8);
    render();
  }

  function onClick(e) {
    if (!view) return;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.k) return key(b.dataset.k);
    if (b.classList.contains('pg-go')) return send();
  }

  function onKey(e) {
    if (!view || !myGo(view)) return;
    if (/^\d$/.test(e.key)) key(e.key);
    else if (e.key === 'Backspace') key('del');
    else if (e.key === 'Enter') send();
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === null ? '<span class="big ark-result draw">A draw</span>' : v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'reveal') {
      const r = v.result;
      const head = 'It cost <b>' + money(r.price) + '</b>. ';
      if (r.won === null) return head + 'Both over!';
      return head + (r.won === me ? '<span class="won">+' + r.points + ' to you!</span>' : '<span class="lost">They take it</span>');
    }
    const theirs = v.guesses[1 - me];
    if (!myGo(v)) return 'They’re guessing…';
    return theirs !== null ? 'They said <b>' + money(theirs) + '</b>. Your guess?' : 'You go first: what does it cost?';
  }

  function render() {
    if (!root || !view) return;
    const v = view;
    const me = v.you;
    const k = v.round + ':' + v.turn;
    if (k !== entryKey) { entryKey = k; entry = ''; }
    const it = v.item;
    let html = '<div class="pg-ptop"><span>You <b>' + v.scores[me] + '</b></span><span>Item ' + Math.min(v.round, v.rounds) + '/' + v.rounds + '</span><span>Them <b>' + v.scores[1 - me] + '</b></span></div>';
    html += '<div class="pg-item"><span class="pg-emoji">' + it.emoji + '</span><span class="pg-name">' + esc(it.name) + '</span><span class="pg-extras">with <b>' + esc(it.extras[0]) + '</b> and <b>' + esc(it.extras[1]) + '</b></span></div>';
    html += '<p class="pg-msg">' + message(v) + '</p>';
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    else if (myGo(v)) {
      const same = entry !== '' && Number(entry) === v.guesses[1 - me];
      html += '<div class="pg-entry">' + (entry ? money(entry) : '$…') + '</div>';
      html += '<div class="pg-keys">' + ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0'].map(function (d) {
        return '<button type="button" data-k="' + d + '">' + (d === 'del' ? '⌫' : d) + '</button>';
      }).join('') + '</div>';
      html += '<button type="button" class="primary pg-go"' + (entry && !same ? '' : ' disabled') + '>' + (same ? 'Not the same as theirs' : 'Lock it in') + '</button>';
    } else if (v.guesses[me] !== null && v.phase === 'guess') {
      html += '<div class="pg-entry">' + money(v.guesses[me]) + '</div>';
    } else if (v.phase === 'reveal') {
      html += '<div class="pg-entry">' + (v.guesses[me] === null ? 'no guess' : money(v.guesses[me])) + '</div>';
    }
    root.innerHTML = html;
  }

  Ark.register('player', 'price-guess', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'pg-phone';
      root.addEventListener('click', onClick);
      document.addEventListener('keydown', onKey);
      el.appendChild(root);
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(20);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); document.removeEventListener('keydown', onKey); root = view = null; },
  });
})();
