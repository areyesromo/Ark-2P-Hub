// Lander Duel on the phone (server/games/lander-duel.js): hold ⟲ or ⟳ to turn and the big
// ENGINE button to fire. The phone only sends when what's held changes; the server keeps it.
// Above the buttons: your fuel and your speeds, green while they're safe for a touchdown.
(function () {
  Ark.loadCss('/games/lander-duel/style.css');
  const SAFE = { vy: 1.1, vx: 0.6, tilt: 0.3 };

  let root = null;
  let info = null;
  let api = null;
  let lastKey = '';
  let lastSent = '';
  let prevState = null;
  const held = { left: false, right: false, thrust: false };

  function send() {
    if (!api) return;
    const c = { type: 'controls', turn: (held.right ? 1 : 0) - (held.left ? 1 : 0), thrust: held.thrust };
    const key = c.turn + ':' + c.thrust;
    if (key === lastSent) return;
    lastSent = key;
    api.send(c);
  }

  function hold(btn, which, on) {
    if (held[which] === on) return;
    held[which] = on;
    btn.classList.toggle('on', on);
    if (on && which === 'thrust' && api && api.vibrate) api.vibrate(8);
    send();
  }

  function letGoAll() {
    if (!root) return;
    root.querySelectorAll('[data-hold]').forEach(function (b) { hold(b, b.dataset.hold, false); });
  }
  function onHide() { if (document.hidden) letGoAll(); }

  function render(v) {
    const me = v.me;
    if (prevState === 'flying' && me.state === 'crashed' && api.vibrate) api.vibrate([80, 40, 120]);
    if (prevState === 'flying' && me.state === 'landed' && api.vibrate) api.vibrate(30);
    prevState = me.state;
    const you = v.you;
    const ok = function (good) { return good ? 'ok' : 'bad'; };
    const score = 'You ' + v.wins[you] + ' – ' + v.wins[1 - you] + ' Them · first to ' + v.toWin;
    const reads = '<div class="ld-fuel"><i style="width:' + Math.round(me.fuel) + '%"></i><span>⛽ ' + Math.round(me.fuel) + '</span></div>' +
      '<div class="ld-reads"><span class="' + ok(me.vy <= SAFE.vy) + '">↓ ' + Math.max(0, me.vy).toFixed(1) + '</span>' +
      '<span class="' + ok(Math.abs(me.vx) <= SAFE.vx) + '">↔ ' + Math.abs(me.vx).toFixed(1) + '</span>' +
      '<span class="' + ok(Math.abs(me.angle) <= SAFE.tilt) + '">∠ ' + Math.round(Math.abs(me.angle) * 57.3) + '°</span></div>';
    let status = '';
    let cls = '';
    const r = v.result;
    if (v.phase === 'countdown') status = 'Round ' + v.round + ' on ' + Ark.escapeHtml(v.world) + ' in ' + v.countdown + '…';
    else if (v.phase === 'play') {
      if (me.state === 'flying') status = 'Land on the green pad: slow, upright, ' + v.timeLeft + 's left';
      else if (me.state === 'landed') status = '🟢 Down safely! ' + me.score + ' points';
      else status = '💥 Crashed';
    } else if (v.phase === 'roundEnd' && r) {
      status = r.winner === null ? 'Nobody takes the round' : r.winner === you ? 'Round to you! 🎉' : 'Round to them';
    } else if (v.phase === 'over') {
      cls = 'ark-result ' + (v.winner === you ? 'won' : 'lost');
      status = v.winner === you ? 'You win! 🏆' : 'You lose';
    }
    const key = score + reads + status + v.phase;
    if (key === lastKey) return;
    lastKey = key;
    info.innerHTML = '<div class="score">' + score + '</div>' + reads + '<div class="status ' + cls + '">' + status + '</div>';
    const over = v.phase === 'over';
    root.querySelector('.ld-pad').classList.toggle('hidden', over);
    root.querySelector('.rematch').classList.toggle('hidden', !over);
    if (over) letGoAll();
  }

  Ark.register('player', 'lander-duel', {
    mount: function (el, a) {
      api = a;
      lastSent = '';
      held.left = held.right = held.thrust = false;
      send(); // after a reload or reconnect: nothing held
      root = document.createElement('div');
      root.className = 'ld-phone';
      root.innerHTML = '<div class="info"></div>' +
        '<div class="ld-pad"><button data-hold="left" aria-label="Turn left">⟲</button>' +
        '<button data-hold="thrust" class="engine">ENGINE</button>' +
        '<button data-hold="right" aria-label="Turn right">⟳</button></div>' +
        '<button class="primary rematch hidden">Rematch</button>';
      el.appendChild(root);
      info = root.querySelector('.info');
      root.querySelectorAll('[data-hold]').forEach(function (b) {
        b.addEventListener('pointerdown', function (e) {
          e.preventDefault();
          if (b.setPointerCapture) b.setPointerCapture(e.pointerId);
          hold(b, b.dataset.hold, true);
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) {
          b.addEventListener(ev, function () { hold(b, b.dataset.hold, false); });
        });
      });
      document.addEventListener('visibilitychange', onHide);
      root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
    },
    update: render,
    unmount: function () {
      document.removeEventListener('visibilitychange', onHide);
      letGoAll();
      root = info = api = null;
      lastKey = lastSent = '';
      prevState = null;
    },
  });
})();
