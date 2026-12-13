// Dodgeball on the phone (server/games/dodgeball.js): the whole court, small, with you ringed,
// then the movement pad and one big button: THROW when you have the ball, CATCH when you don't.
(function () {
  Ark.loadCss('/games/dodgeball/style.css');
  Ark.loadCss('/shared/move-pad.css');
  const ready = Promise.all([Ark.loadScript('/games/dodgeball/court.js'), Ark.loadScript('/shared/move-pad.js')]);
  const SEND_EVERY_MS = 50;

  let root = null;
  let court = null;
  let pad = null; // ArkMovePad: joystick, D-pad or tilt
  let btn = null;
  let info = null;
  let api = null;
  let view = null;
  let raf = null;
  let lastKey = '';
  let prevLives = null;
  let pending = null;
  let lastSent = 0;
  let sendTimer = null;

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

  function act(e) {
    e.preventDefault();
    if (!view || view.phase !== 'play') return;
    if (pending) {
      clearTimeout(sendTimer);
      send(); // (the stick's latest first: it aims the throw)
    }
    api.send({ type: 'act' });
    api.vibrate(15);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (court && view) court.draw(now);
  }

  function hearts(n, max) {
    let s = '';
    for (let i = 0; i < max; i++) s += i < n ? '❤️' : '🤍';
    return s;
  }

  function render(v) {
    view = v;
    if (court) court.set(v);
    if (!info) return;
    const me = v.you;
    if (prevLives !== null && v.lives[me] < prevLives && v.phase !== 'countdown') api.vibrate([80, 40, 80]);
    prevLives = v.lives[me];
    const mine = v.ball.state === 'held' && v.ball.owner === me;
    const coming = v.ball.state === 'flying' && v.ball.thrower === 1 - me;
    btn.textContent = mine ? '🔴 THROW' : '🧤 CATCH';
    btn.classList.toggle('throw', mine);
    btn.classList.toggle('coming', coming);
    btn.classList.toggle('resting', !mine && !v.dodgers[me].ready);
    const score = 'You ' + v.scores[me] + ' – ' + v.scores[1 - me] + ' Them · first to ' + v.winRounds;
    const lives = 'You ' + hearts(v.lives[me], v.maxLives) + ' <span class="them">Them ' + hearts(v.lives[1 - me], v.maxLives) + '</span>';
    let status = '';
    let cls = '';
    if (v.phase === 'countdown') status = 'Round ' + v.round + ' starts in ' + v.countdown + '…';
    else if (v.phase === 'play') {
      status = mine ? 'Up / down on the pad bends your throw · ' + Math.ceil(v.holdLeftMs / 1000) + 's' : coming ? 'Incoming! Dodge, or CATCH right as it arrives' :
        v.ball.state === 'loose' && (v.ball.x < v.field.w / 2 ? 0 : 1) === me ? 'Go and get the ball!' : 'Watch for their throw…';
    } else if (v.phase === 'roundEnd' && v.result) {
      status = v.result.winner === null ? 'Time! Level on lives.' : v.result.winner === me ? 'Round to you! 🎉' : 'They take the round';
    } else if (v.phase === 'over') {
      cls = 'ark-result ' + (v.winner === me ? 'won' : 'lost');
      status = v.winner === me ? 'You win! 🏆' : 'You lose';
    }
    const key = score + lives + status + v.phase;
    if (key === lastKey) return;
    lastKey = key;
    info.innerHTML = '<div class="score">' + score + '</div><div class="hp">' + lives + '</div><div class="status ' + cls + '">' + status + '</div>';
    const over = v.phase === 'over';
    root.querySelector('.db-controls').classList.toggle('hidden', over);
    root.querySelector('.rematch').classList.toggle('hidden', !over);
  }

  Ark.register('player', 'dodgeball', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'db-phone';
      root.innerHTML = '<div class="info"></div><div class="db-mini"><canvas></canvas></div>' +
        '<div class="db-controls"><div class="db-stick"></div><button class="db-act">🧤 CATCH</button></div>' +
        '<button class="primary rematch hidden">Rematch</button>';
      el.appendChild(root);
      info = root.querySelector('.info');
      btn = root.querySelector('.db-act');
      btn.addEventListener('pointerdown', act);
      root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
      const mounted = root;
      ready.then(function () {
        if (root !== mounted) return;
        court = window.ArkDodge.create(root.querySelector('canvas'), { ring: true });
        pad = window.ArkMovePad.create({ api: api, key: 'ark.dodgeball.controls', verb: 'move', onMove: queueMove });
        root.querySelector('.db-stick').appendChild(pad.el);
        if (view) {
          lastKey = '';
          render(view);
        }
      });
      raf = requestAnimationFrame(frame);
    },
    update: render,
    unmount: function () {
      cancelAnimationFrame(raf);
      clearTimeout(sendTimer);
      if (pad) pad.destroy();
      root = court = pad = btn = info = view = pending = null;
      lastKey = '';
      prevLives = null;
    },
  });
})();
