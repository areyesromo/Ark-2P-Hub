(function () {
  Ark.loadCss('/shared/dice.css');
  Ark.loadCss('/games/craps/style.css');
  const ready = Ark.loadScript('/shared/dice.js');
  const esc = Ark.escapeHtml;
  const POINTS = [4, 5, 6, 8, 9, 10];

  let root = null;
  let view = null;
  let viewAt = 0;
  let tick = null;

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }
  function sideName(side) { return side === 'pass' ? 'Pass' : 'Don\'t Pass'; }

  function betLine(v, s) {
    if (v.phase === 'over') return '';
    if (v.phase === 'bet' || v.phase === 'odds') return v.locked[s] ? '<b class="cr-ok">✔ locked in</b>' : '<span class="muted">choosing…</span>';
    const b = v.bets && v.bets[s];
    if (!b) return '<span class="muted">sitting out</span>';
    return '<b>' + b.amount + '</b> on ' + sideName(b.side) + (b.odds ? ' <span class="cr-odds">+ ' + b.odds + ' odds</span>' : '');
  }

  function seat(v, s) {
    const delta = v.phase === 'roundOver' && v.result ? v.result.delta[s] : 0;
    return '<div class="cr-seat p' + (s + 1) + '"><div class="cr-name">' + nameOf(v, s) + (v.shooter === s && v.phase !== 'over' ? ' 🎲' : '') + '</div>' +
      '<div class="cr-chips">' + v.chips[s] + '</div>' +
      '<div class="cr-bet">' + betLine(v, s) + '</div>' +
      (delta ? '<div class="cr-delta ' + (delta > 0 ? 'up' : 'down') + '">' + (delta > 0 ? '+' : '') + delta + '</div>' : '') + '</div>';
  }

  function say(v) {
    const total = v.dice ? v.dice[0] + v.dice[1] : 0;
    switch (v.phase) {
      case 'bet': return 'Place your bets (on your phone)';
      case 'odds': return 'The point is <b>' + v.point + '</b>: back your bet with odds?';
      case 'comeout': return nameOf(v, v.shooter) + ' rolls the come-out';
      case 'point': return total === v.point ? '' : (v.rolls.length > 1 ? total + '. ' : '') + nameOf(v, v.shooter) + ' rolls for the <b>' + v.point + '</b>';
      case 'rolling': return '🎲 …';
      case 'roundOver': {
        const r = v.result;
        if (r.total === 12 && v.point === null) return '12, craps: Don\'t Pass ties';
        return r.total + (v.point === null ? (r.passWins ? ': a natural!' : ': craps!') : r.passWins ? ': the point!' : ': seven out!') + ' <b>' + (r.passWins ? 'Pass' : 'Don\'t Pass') + '</b> wins';
      }
      default: return '';
    }
  }

  function clock() {
    const el = root && root.querySelector('.cr-clock');
    if (!el || !view) return;
    const timed = view.phase === 'bet' || view.phase === 'odds' || view.phase === 'comeout' || view.phase === 'point';
    el.textContent = timed ? Math.ceil(Math.max(0, view.leftMs - (performance.now() - viewAt)) / 1000) + ' s' : '';
  }

  function draw() {
    const v = view;
    if (!v || !root || !window.ArkDice) return;
    if (v.phase === 'over') {
      root.innerHTML = '<div class="cr-seats">' + seat(v, 0) + seat(v, 1) + '</div>' +
        (v.winner === null ? '<div class="cr-big ark-result draw">A draw!</div>' : '<div class="cr-big ark-result won">' + nameOf(v, v.winner) + ' wins with ' + v.chips[v.winner] + ' chips!</div>') +
        '<p class="muted">Play again from a phone or with A.</p>';
      return;
    }
    const puck = POINTS.map(function (n) { return '<span class="cr-num' + (v.point === n ? ' on' : '') + '">' + n + '</span>'; }).join('');
    const dice = v.dice ? ArkDice.html(v.dice[0], v.phase === 'rolling' ? 'rolling' : '') + ArkDice.html(v.dice[1], v.phase === 'rolling' ? 'rolling' : '') : ArkDice.html(0) + ArkDice.html(0);
    root.innerHTML =
      '<div class="cr-top"><span>🎲 Round ' + v.round + ' / ' + v.rounds + '</span><span class="cr-clock"></span></div>' +
      '<div class="cr-table"><div class="cr-puck"><span class="cr-off' + (v.point === null ? ' on' : '') + '">' + (v.point === null ? 'OFF' : 'ON') + '</span>' + puck + '</div>' +
      '<div class="cr-dice' + (v.phase === 'rolling' ? ' rolling' : '') + '">' + dice + '</div>' +
      '<div class="cr-say">' + say(v) + '</div>' +
      (v.rolls.length ? '<div class="cr-rolls muted">Rolls: ' + v.rolls.join(' · ') + '</div>' : '') + '</div>' +
      '<div class="cr-seats">' + seat(v, 0) + seat(v, 1) + '</div>';
    clock();
  }

  Ark.register('host', 'craps', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'rolling' && prev.phase !== 'rolling') return ['knock'];
      if (v.phase === 'roundOver' && prev.phase !== 'roundOver') return ['point'];
      if (v.phase === 'odds' && prev.phase !== 'odds') return ['tick'];
      return [];
    },
    padHint: 'Bet on your phone (bets are secret) · the shooter can roll with A',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if ((v.phase === 'comeout' || v.phase === 'point') && slot === v.shooter && btn === 'A') return { type: 'roll' };
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'cr-host';
      el.appendChild(root);
      tick = setInterval(clock, 250);
      ready.then(draw);
    },
    update: function (v) { view = v; viewAt = performance.now(); draw(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
