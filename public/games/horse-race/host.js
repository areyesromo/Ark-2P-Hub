// Horse Race Bets on the TV (server/games/horse-race.js): the odds board while you bet, then the
// race down six lanes (run from the plan the server made as the gates opened), then who won what.
(function () {
  Ark.loadCss('/games/horse-race/style.css');
  const esc = Ark.escapeHtml;

  let root = null;
  let canvas = null;
  let raf = null;
  let view = null;
  let gotAt = 0;
  let boardKey = '';
  let startedFor = ''; // the race whose start time is set (views can arrive again mid-race)
  let startedAt = 0;

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  /** How far along (0 to 1) horse i is at race time t (fractions of the race's length). */
  function along(marks, t) {
    if (t <= 0) return 0;
    let prev = 0;
    for (let k = 0; k < marks.length; k++) {
      if (t < marks[k]) return (k + (t - prev) / (marks[k] - prev)) / marks.length;
      prev = marks[k];
    }
    return 1;
  }

  function raceTime(v) {
    if (v.phase === 'race') return Math.min(1, (performance.now() - startedAt) / v.raceMs);
    return v.phase === 'result' || v.phase === 'over' ? 1 : 0;
  }

  function draw() {
    raf = requestAnimationFrame(draw);
    const v = view;
    if (!v || !canvas || !v.plan || (v.phase !== 'race' && v.phase !== 'result')) return;
    const box = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.floor(box.width * dpr) || canvas.height !== Math.floor(box.height * dpr)) {
      canvas.width = Math.floor(box.width * dpr);
      canvas.height = Math.floor(box.height * dpr);
    }
    const g = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const lane = H / v.horses.length;
    const start = W * 0.06;
    const line = W * 0.93;
    // The turf, the lanes and the winning post (their colours are the course itself).
    g.fillStyle = '#166534';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < v.horses.length; i++) {
      g.fillStyle = i % 2 ? '#15803d' : '#16a34a';
      g.fillRect(0, i * lane, W, lane);
    }
    g.fillStyle = '#f8fafc';
    g.fillRect(line, 0, W * 0.006, H);
    g.fillRect(start, 0, W * 0.003, H);
    const t = raceTime(v);
    g.textBaseline = 'middle';
    v.horses.forEach(function (h, i) {
      const x = start + (line - start) * along(v.plan[i], t);
      const y = (i + 0.5) * lane;
      const size = lane * 0.72;
      g.save();
      g.translate(x, y);
      g.scale(-1, 1); // (the horse emoji faces left: turn it to run right)
      g.font = size + 'px sans-serif';
      g.textAlign = 'center';
      g.fillText('🏇', size * 0.35, 0);
      g.restore();
      // The jockey's silk, with the horse's number.
      g.fillStyle = h.silk;
      g.beginPath();
      g.arc(x - size * 0.85, y, lane * 0.22, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#0f172a';
      g.font = 'bold ' + lane * 0.26 + 'px sans-serif';
      g.textAlign = 'center';
      g.fillText(String(i + 1), x - size * 0.85, y + lane * 0.01);
    });
    if (v.phase === 'result' && v.result) {
      const win = v.result.order[0];
      g.strokeStyle = '#facc15';
      g.lineWidth = lane * 0.06;
      g.strokeRect(lane * 0.04, win * lane + lane * 0.04, W - lane * 0.08, lane * 0.92);
    }
  }

  function board(v) {
    const left = Math.max(0, v.timeLeftMs - (performance.now() - gotAt));
    const coins = function (slot) {
      return '<div class="hr-purse p' + (slot + 1) + '"><div class="hr-name">' + nameOf(v, slot) + '</div><div class="hr-coins">🪙 ' + v.coins[slot] + '</div>' +
        '<div class="hr-state">' + (v.phase === 'bet' ? (v.done[slot] ? '✓ Locked in' : v.betDown[slot] ? 'Bet down…' : 'Thinking…') : '') + '</div></div>';
    };
    const head = coins(0) + '<div class="hr-mid"><div class="hr-race">Race ' + v.race + ' of ' + v.races + '</div>' +
      (v.phase === 'bet' ? '<div class="hr-clock">' + (v.timed && left > 0 ? Math.ceil(left / 1000) : '') + '</div><div class="muted">Place your bets!</div>' :
        v.phase === 'race' ? '<div class="hr-off">And they\'re off!</div>' : '') + '</div>' + coins(1);
    let body = '';
    if (v.phase === 'bet') {
      body = '<table class="hr-odds"><tbody>' + v.horses.map(function (h, i) {
        return '<tr><td><span class="hr-silk" style="background:' + h.silk + '">' + (i + 1) + '</span></td><td class="hr-hname">' + esc(h.name) + '</td><td class="hr-o">×' + h.odds + '</td></tr>';
      }).join('') + '</tbody></table><p class="muted hr-hint">Your stable tips and your bet are on your phone. Bets show at the off.</p>';
    } else if (v.phase === 'race' || v.phase === 'result') {
      body = '<div class="hr-track"><canvas></canvas></div>' + bets(v);
    } else if (v.phase === 'over') {
      body = '<div class="hr-over">' + (v.winner === null ? '<span class="ark-result draw">A draw!</span>' : '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins!</span>') +
        '<p class="muted">🪙 ' + v.coins[0] + ' – ' + v.coins[1] + ' · Rematch or head back from your phones.</p></div>';
    }
    return { head: head, body: body };
  }

  /** The bets, shown at the off; the winnings once they're past the post. */
  function bets(v) {
    const r = v.result;
    if (!r) return '';
    return '<div class="hr-bets">' + [0, 1].map(function (slot) {
      const b = r.bets[slot];
      const what = b ? '🪙 ' + b.amount + ' on <span class="hr-silk" style="background:' + v.horses[b.horse].silk + '">' + (b.horse + 1) + '</span> ' + esc(v.horses[b.horse].name) : 'Sat this one out';
      const out = v.phase === 'result' && b ? (r.won[slot] ? ' <b class="good">wins ' + r.won[slot] + '!</b>' : ' <b class="bad">lost</b>') : '';
      return '<div>' + nameOf(v, slot) + ': ' + what + out + '</div>';
    }).join('') + (v.phase === 'result' ? '<div class="hr-winner">🏆 ' + esc(v.horses[r.order[0]].name) + ' wins at ×' + v.horses[r.order[0]].odds + '</div>' : '') + '</div>';
  }

  function render() {
    const v = view;
    if (!v || !root) return;
    const b = board(v);
    root.querySelector('.hr-head').innerHTML = b.head;
    const key = v.phase + v.race + b.body;
    if (key !== boardKey) {
      boardKey = key;
      root.querySelector('.hr-body').innerHTML = b.body;
      canvas = root.querySelector('.hr-track canvas');
    }
  }

  Ark.register('host', 'horse-race', {
    // Sound: the off is a start, hooves past the post a fanfare for a winning bet.
    sounds: function (prev, v) {
      if (v.phase === 'race' && prev.phase !== 'race') return ['start'];
      if (v.phase === 'result' && prev.phase !== 'result') return v.result && (v.result.won[0] || v.result.won[1]) ? ['fanfare'] : ['close'];
      if (v.phase === 'bet' && (v.done[0] !== prev.done[0] || v.done[1] !== prev.done[1])) return ['lock'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'hr-host';
      root.innerHTML = '<div class="hr-head"></div><div class="hr-body"></div>';
      el.appendChild(root);
      raf = requestAnimationFrame(draw);
      root.tick = setInterval(render, 500);
    },
    update: function (v) {
      view = v;
      gotAt = performance.now();
      const key = v.race + ':' + v.phase;
      if (v.phase === 'race' && startedFor !== key) {
        startedFor = key;
        startedAt = gotAt - (v.raceMs - v.raceLeftMs);
      }
      render();
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      if (root) clearInterval(root.tick);
      root = canvas = view = null;
      boardKey = startedFor = '';
    },
  });
})();
