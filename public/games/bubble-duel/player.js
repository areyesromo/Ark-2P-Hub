(function () {
  // The same aiming pad as the solo Bubble Shooter.
  Ark.loadCss('/games/bubbles/style.css');
  Ark.loadCss('/games/bubble-duel/style.css');
  const COLOURS = ['#ef4444', '#3b82f6', '#22c55e', '#facc15', '#a855f7', '#f97316'];

  let root = null;
  let pad = null;
  let api = null;
  let view = null;
  let aim = 0;
  let aiming = false;
  let sentAt = 0;
  let key = '';

  function angleAt(e) {
    const box = pad.getBoundingClientRect();
    const dx = e.clientX - (box.left + box.width / 2);
    const dy = Math.max(10, box.bottom - e.clientY);
    const max = view ? view.maxAngle : 78;
    return Math.max(-max, Math.min(max, (Math.atan2(dx, dy) * 180) / Math.PI));
  }

  function drawAim() {
    if (pad) pad.querySelector('.needle').style.transform = 'rotate(' + aim + 'deg)';
  }

  function render() {
    const v = view;
    if (!root || !v) return;
    const me = v.you;
    const b = v.boards[me];
    const k = [v.phase, b.current, b.next, b.missesLeft, v.wins.join(), v.round, b.sent, v.boards[1 - me].sent].join('|');
    if (k === key) return;
    key = k;
    const over = root.querySelector('.bd-over');
    over.innerHTML = '';
    if (v.phase === 'over') {
      over.innerHTML = (v.winner === me ? '<div class="bd-big ark-result won">You win! 🏆</div>' : '<div class="bd-big ark-result lost">You lose</div>') + '<button class="primary rematch">Rematch</button>';
    }
    root.querySelector('.bd-play').style.display = v.phase === 'over' ? 'none' : '';
    let info = 'Rounds <strong>' + v.wins[me] + ' – ' + v.wins[1 - me] + '</strong> (first to ' + v.toWin + ')';
    if (v.phase === 'roundOver') info = v.roundWinner === me ? '<strong>You take the round!</strong>' : 'They take the round';
    if (v.phase === 'countdown') info = 'Round ' + v.round + ': get ready…';
    root.querySelector('.info').innerHTML = info + '<div class="small">⬇ ceiling in ' + b.missesLeft + ' miss' + (b.missesLeft === 1 ? '' : 'es') + ' · drop bubbles to send them over</div>';
    pad.querySelector('.now').style.background = COLOURS[b.current];
    root.querySelector('.next').style.background = COLOURS[b.next];
  }

  function down(e) {
    if (!view || view.phase !== 'play') return;
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    aiming = true;
    move(e);
  }
  function move(e) {
    if (!aiming) return;
    aim = Math.round(angleAt(e) * 10) / 10;
    drawAim();
    const now = Date.now();
    if (now - sentAt > 80) {
      sentAt = now;
      api.send({ type: 'aim', angle: aim });
    }
  }
  function up() {
    if (!aiming) return;
    aiming = false;
    api.send({ type: 'shoot', angle: aim });
    if (api.vibrate) api.vibrate(15);
  }

  Ark.register('player', 'bubble-duel', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'bubbles-phone';
      root.innerHTML = '<div class="bd-play"><div class="info"></div><div class="bubbles-pad"><div class="needle"></div><div class="now"></div><span class="hint">Drag to aim · let go to fire</span></div>' +
        '<div class="next-row">Next <span class="next"></span></div></div><div class="bd-over"></div>';
      el.appendChild(root);
      pad = root.querySelector('.bubbles-pad');
      pad.addEventListener('pointerdown', down);
      pad.addEventListener('pointermove', move);
      pad.addEventListener('pointerup', up);
      pad.addEventListener('pointercancel', function () { aiming = false; });
      pad.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      root.addEventListener('click', function (e) { if (e.target.closest('.rematch')) api.send({ type: 'rematch' }); });
    },
    update: function (v) {
      view = v;
      if (!aiming) {
        aim = v.boards[v.you].aim;
        drawAim();
      }
      render();
    },
    unmount: function () {
      root = pad = view = null;
      key = '';
      aiming = false;
    },
  });
})();
