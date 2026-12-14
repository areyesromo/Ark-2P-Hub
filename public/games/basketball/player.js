// Basketball 1v1 on the phone: the score and shot clock, then the movement pad and one big button.
// With the ball it's SHOOT: hold it and a meter fills (and falls back), let go near the top. A
// ball you've just won must go back past the arc first (the button says so). Without the ball
// it's JUMP: up close to a shot it blocks, up close to the one holding the ball it reaches in.
(function () {
  Ark.loadCss('/games/basketball/style.css');
  Ark.loadCss('/shared/move-pad.css');
  const ready = Ark.loadScript('/shared/move-pad.js');
  const SEND_EVERY_MS = 50;
  const METER_MS = 900; // (the TV's meter runs at the same pace)

  let root = null;
  let pad = null;
  let btn = null;
  let meter = null;
  let info = null;
  let api = null;
  let view = null;
  let raf = null;
  let lastKey = '';
  let pending = null;
  let lastSent = 0;
  let sendTimer = null;
  let chargeAt = null; // when SHOOT went down

  function send() {
    sendTimer = null;
    if (!pending) return;
    api.send({ type: 'move', x: pending.x, y: pending.y });
    lastSent = Date.now();
    pending = null;
  }

  function queueMove(x, y, now) {
    pending = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
    const wait = SEND_EVERY_MS - (Date.now() - lastSent);
    if (now || wait <= 0) {
      clearTimeout(sendTimer);
      send();
    } else if (!sendTimer) {
      sendTimer = setTimeout(send, wait);
    }
  }

  function power() {
    const u = ((performance.now() - chargeAt) / METER_MS) % 2;
    return Math.round((u <= 1 ? u : 2 - u) * 1000) / 1000;
  }

  const mine = function (v) { return v.ball.state === 'held' && v.ball.owner === v.you; };

  function down(e) {
    e.preventDefault();
    if (!view || view.phase !== 'play') return;
    if (mine(view)) {
      if (view.cleared) chargeAt = performance.now();
      return;
    }
    api.send({ type: 'jump' });
    api.vibrate(15);
  }

  function up(e) {
    e.preventDefault();
    if (chargeAt === null) return;
    const p = power();
    chargeAt = null;
    if (!view || !mine(view) || !view.cleared) return;
    api.send({ type: 'shoot', power: p });
    api.vibrate(20);
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!meter) return;
    meter.classList.toggle('hidden', chargeAt === null);
    if (chargeAt !== null) meter.querySelector('span').style.width = Math.round(power() * 100) + '%';
  }

  function render(v) {
    const lostBall = view && mine(view) && !mine(v);
    view = v;
    if (!info) return;
    if (lostBall) chargeAt = null;
    const me = v.you;
    const has = mine(v);
    btn.textContent = has ? (v.cleared ? '🏀 SHOOT' : '↩️ Take it back') : '🖐️ JUMP';
    btn.classList.toggle('shoot', has && v.cleared);
    btn.classList.toggle('back', has && !v.cleared);
    const score = 'You ' + v.scores[me] + ' – ' + v.scores[1 - me] + ' Them · first to ' + v.winScore;
    let status = '';
    let cls = '';
    if (v.phase === 'countdown') status = has ? 'Your ball at the top' : 'Their ball: guard the basket';
    else if (v.phase === 'play') {
      if (has) status = v.cleared ? 'Drive or pull up · hold SHOOT, let go near the top' : 'Take it back past the arc first';
      else if (v.ball.state === 'loose') status = 'Loose ball: grab it!';
      else if (v.ball.state === 'air') status = v.ball.by === me ? 'Shot’s up…' : 'JUMP to block!';
      else status = 'Defend: stay between them and the basket';
      if (v.shotClock !== null) status += ' · ⏱️ ' + v.shotClock;
    } else if (v.phase === 'scored' && v.lastShot) status = v.lastShot.by === me ? 'Bucket! +' + v.lastShot.pts + ' 🎉' : 'They scored ' + v.lastShot.pts;
    else if (v.phase === 'over') {
      cls = 'ark-result ' + (v.winner === me ? 'won' : 'lost');
      status = v.winner === me ? 'You win! 🏆' : 'You lose';
    }
    const key = score + status + v.phase;
    if (key === lastKey) return;
    if (v.phase === 'scored' && v.lastShot && v.lastShot.by === me && lastKey.indexOf('Bucket') === -1) api.vibrate([60, 40, 60]);
    lastKey = key;
    info.innerHTML = '<div class="score">' + score + '</div><div class="status ' + cls + '">' + status + '</div>';
    const over = v.phase === 'over';
    root.querySelector('.bb-controls').classList.toggle('hidden', over);
    root.querySelector('.rematch').classList.toggle('hidden', !over);
  }

  Ark.register('player', 'basketball', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'bb-phone';
      root.innerHTML = '<div class="info"></div><div class="bb-pmeter hidden"><span></span><i></i></div>' +
        '<div class="bb-controls"><div class="bb-stick"></div><button class="bb-act">🖐️ JUMP</button></div>' +
        '<button class="primary rematch hidden">Rematch</button>';
      el.appendChild(root);
      info = root.querySelector('.info');
      meter = root.querySelector('.bb-pmeter');
      btn = root.querySelector('.bb-act');
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
      root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
      const mounted = root;
      ready.then(function () {
        if (root !== mounted) return;
        pad = window.ArkMovePad.create({ api: api, key: 'ark.basketball.controls', verb: 'move', onMove: queueMove });
        root.querySelector('.bb-stick').appendChild(pad.el);
      });
      raf = requestAnimationFrame(frame);
    },
    update: render,
    unmount: function () {
      cancelAnimationFrame(raf);
      clearTimeout(sendTimer);
      if (pad) pad.destroy();
      root = pad = btn = meter = info = view = pending = null;
      chargeAt = null;
      lastKey = '';
    },
  });
})();
