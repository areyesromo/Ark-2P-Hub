(function () {
  Ark.loadCss('/games/bluff-court/style.css');
  const ready = Ark.loadScript('/games/bluff-court/court.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let keep = []; // the Envoy: the cards picked to keep

  const myGo = (v) => v.waiting === v.you;

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!myGo(v)) return;
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.act) api.send({ type: 'action', kind: d.act });
    else if (d.answer) api.send(v.phase === 'blockRespond' ? { type: 'blockRespond', answer: d.answer } : { type: 'respond', answer: d.answer, role: d.role });
    else if (d.lose !== undefined) api.send({ type: 'lose', i: Number(d.lose) });
    else if (d.pick !== undefined) {
      const i = Number(d.pick);
      const need = v.cards[v.you].filter(function (c) { return !c.up; }).length;
      keep = keep.indexOf(i) >= 0 ? keep.filter(function (x) { return x !== i; }) : keep.concat(i).slice(-need);
      api.vibrate(6);
      return render();
    } else if (d.keep) api.send({ type: 'exchange', keep: keep });
    else return;
    api.vibrate(14);
  }

  function message(v) {
    const me = v.you;
    const C = ArkCourt;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'handEnd') return v.handWinner === me ? '<span class="won">You win the hand!</span>' : '<span class="lost">They win the hand</span>';
    if (!myGo(v)) return 'Their move…';
    if (v.phase === 'action') return v.coins[me] >= 10 ? '<strong>Ten coins: you must Overthrow</strong>' : '<strong>Your turn:</strong> claim any role you like';
    if (v.phase === 'respond') {
      const a = C.ACTS[v.act.kind];
      return v.act.kind === 'aid' ? 'They ask for <b>Aid</b> (2 coins)' : 'They claim the <b>' + a.name + '</b>: ' + a.text.toLowerCase();
    }
    if (v.phase === 'blockRespond') return 'They block with the <b>' + C.ROLES[v.block.role].name + '</b>';
    if (v.phase === 'lose') return '<strong>Turn one of your cards face up</strong>';
    if (v.phase === 'exchange') return '<strong>Keep ' + v.cards[me].filter(function (c) { return !c.up; }).length + '</strong>, the rest go back';
    return '';
  }

  function controls(v) {
    const C = ArkCourt;
    const me = v.you;
    const mine = v.cards[me].filter(function (c) { return !c.up; }).map(function (c) { return c.role; });
    if (v.phase === 'action') {
      const c = v.coins[me];
      return '<div class="bc-acts">' + ['income', 'aid', 'coup', 'tax', 'rogue', 'steal', 'exchange'].map(function (k) {
        const a = C.ACTS[k];
        const off = (c >= 10 && k !== 'coup') || (k === 'coup' && c < 7) || (k === 'rogue' && c < 3);
        const held = a.role && mine.indexOf(a.role) >= 0;
        return '<button type="button" data-act="' + k + '" class="' + (held ? 'mine' : '') + (k === 'income' ? ' ' : '') + '"' + (off ? ' disabled' : '') + '>' + a.icon + ' ' + a.name + '<small>' + a.text + (a.role ? (held ? ' · you hold it' : ' · a bluff') : '') + '</small></button>';
      }).join('') + '</div>';
    }
    if (v.phase === 'respond' || v.phase === 'blockRespond') {
      let html = '<div class="bc-acts">';
      if (v.phase === 'respond') {
        html += '<button type="button" class="primary" data-answer="allow">✅ Let it go</button>';
        if (v.canChallenge) html += '<button type="button" data-answer="challenge">🤨 Call the bluff</button>';
        v.blockWith.forEach(function (r) {
          const held = mine.indexOf(r) >= 0;
          html += '<button type="button" data-answer="block" data-role="' + r + '" class="' + (held ? 'mine' : '') + '">🛡️ Block: ' + C.ROLES[r].name + '<small>' + (held ? 'you hold it' : 'a bluff') + '</small></button>';
        });
      } else {
        html += '<button type="button" class="primary" data-answer="accept">✅ Accept</button><button type="button" data-answer="challenge">🤨 Call the bluff</button>';
      }
      return html + '</div>';
    }
    if (v.phase === 'exchange' && v.drawn) {
      const pool = mine.concat(v.drawn);
      return '<div class="bc-pick">' + pool.map(function (r, i) {
        return '<button type="button" data-pick="' + i + '">' + C.card({ role: r }, keep.indexOf(i) >= 0 ? 'on' : '') + '</button>';
      }).join('') + '</div><div class="bc-acts"><button type="button" class="primary wide" data-keep="1"' + (keep.length === mine.length ? '' : ' disabled') + '>Keep these</button></div>';
    }
    return '';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const C = ArkCourt;
    const me = v.you;
    const losing = v.phase === 'lose' && myGo(v);
    let html = '<div class="bc-ptop"><span>Hand <b>' + v.hand + '</b></span><span>You <b>' + v.scores[me] + '</b> · 🪙 <b>' + v.coins[me] + '</b></span><span>Them <b>' + v.scores[1 - me] + '</b> · 🪙 <b>' + v.coins[1 - me] + '</b></span></div>';
    html += '<div class="bc-them">Theirs ' + v.cards[1 - me].map(function (c) { return C.card(c); }).join('') + '</div>';
    // ("You take", "They claim": the verbs without their s.)
    const said = C.say(v, function (s) { return s === me ? 'You' : 'They'; }).replace(/\b(You|They) (\w+?)s\b/g, '$1 $2');
    html += '<p class="bc-event">' + said + '</p>';
    html += '<p class="bc-msg">' + message(v) + '</p>';
    if (!(v.phase === 'exchange' && myGo(v))) {
      html += '<div class="bc-mine">' + v.cards[me].map(function (c, i) {
        const ok = losing && !c.up;
        return '<button type="button"' + (ok ? ' data-lose="' + i + '"' : ' disabled') + '>' + C.card(c) + '</button>';
      }).join('') + '</div>';
    }
    if (myGo(v)) html += controls(v);
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'bluff-court', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'bc-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (v.phase !== 'exchange') keep = [];
      if (prev && myGo(v) && (!myGo(prev) || prev.phase !== v.phase)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; keep = []; },
  });
})();
