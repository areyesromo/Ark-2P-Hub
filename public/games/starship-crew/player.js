// Starship Crew on the phone (server/games/starship-crew.js). The pilot gets the shared movement
// pad (joystick, D-pad or tilt) and DASH; the gunner gets the pad to aim the turret, FIRE (held:
// it keeps firing) and a button for each system, to fix it when it breaks. Both see the hull,
// the wave and what's broken; the field itself is on the TV.
(function () {
  Ark.loadCss('/games/starship-crew/style.css');
  Ark.loadCss('/shared/move-pad.css');
  const padReady = Ark.loadScript('/shared/move-pad.js');
  const SEND_EVERY_MS = 50;
  const SYS = { shield: '🛡️ Shield', engine: '🔥 Engines', gun: '🔫 Gun' };

  let root = null;
  let api = null;
  let pad = null;
  let role = null;
  let info = null;
  let lastKey = '';
  let pending = null;
  let lastSent = 0;
  let sendTimer = null;
  let firing = false;
  let prevHull = null;

  function send() {
    sendTimer = null;
    if (!pending || !api) return;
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

  function trigger(on) {
    if (firing === on) return;
    firing = on;
    const b = root && root.querySelector('.sc-fire');
    if (b) b.classList.toggle('held', on);
    if (!api) return;
    api.send({ type: 'trigger', on: on });
    if (on) api.vibrate(10);
  }
  function onHide() { if (document.hidden) trigger(false); }

  /** The controls for this job (built once per job: the pad keeps its touch while views come in). */
  function build(v) {
    role = v.role;
    if (pad) pad.destroy();
    pad = null;
    trigger(false);
    root.innerHTML = '<div class="sc-info"></div><div class="sc-stick"></div>' +
      (role === 'pilot' ? '<button class="sc-dash">DASH</button>'
        : '<div class="sc-fixes">' + ['shield', 'engine', 'gun'].map(function (k) { return '<button class="sc-fix" data-sys="' + k + '">' + SYS[k] + '</button>'; }).join('') + '</div><button class="sc-fire">FIRE</button>') +
      '<button class="primary rematch hidden">Play again</button>';
    info = root.querySelector('.sc-info');
    lastKey = '';
    const mounted = root;
    padReady.then(function () {
      if (root !== mounted || !root.querySelector('.sc-stick')) return;
      pad = window.ArkMovePad.create({ api: api, key: 'ark.starship.' + role, verb: role === 'pilot' ? 'fly' : 'aim', onMove: queueMove });
      root.querySelector('.sc-stick').appendChild(pad.el);
    });
    const fire = root.querySelector('.sc-fire');
    if (fire) {
      fire.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        if (fire.setPointerCapture) fire.setPointerCapture(e.pointerId);
        trigger(true);
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { fire.addEventListener(ev, function () { trigger(false); }); });
    }
  }

  function render(v) {
    if (v.role !== role) build(v);
    if (prevHull !== null && v.hull < prevHull) api.vibrate([80, 40, 80]);
    prevHull = v.hull;
    let hull = '';
    for (let i = 0; i < v.maxHull; i++) hull += i < v.hull ? '♥' : '♡';
    let status;
    if (v.phase === 'countdown') status = 'Wave 1 in ' + v.countdown + '…';
    else if (v.phase === 'break') status = 'Wave ' + v.cleared + ' cleared! Wave ' + v.wave + ' in ' + v.countdown + '…';
    else if (v.phase === 'over') {
      status = '<span class="ark-result ' + (v.reason === 'won' ? 'won' : 'lost') + '">' + (v.reason === 'won' ? 'Every wave cleared! 🚀' : 'The ship is lost 💥') + '<br>' + v.stars + ' of ' + v.maxStars + ' ⭐</span>';
    } else if (role === 'pilot') status = v.broken.engine ? '🔥 Engines broken: slow, and no Dash' : 'Keep clear of the drones and shots · watch the TV';
    else status = v.fixing ? '🔧 Fixing the ' + SYS[v.fixing.sys].split(' ')[1].toLowerCase() + '… (no firing)' : Object.keys(v.broken).some(function (k) { return v.broken[k]; }) ? 'Something\'s broken: tap it to fix it' : 'Aim with the pad, hold FIRE';
    const key = v.phase + '|' + hull + '|' + status + '|' + v.wave + '|' + JSON.stringify(v.broken) + v.shield + v.dash + (v.fixing ? v.fixing.sys : '');
    if (key !== lastKey) {
      lastKey = key;
      info.innerHTML = '<div class="sc-role">' + (role === 'pilot' ? '🕹️ You fly' : '🎯 You shoot and fix') + ' · wave ' + Math.min(v.wave, v.waves) + ' of ' + v.waves + '</div>' +
        '<div class="sc-hull">' + hull + (v.shield ? ' <span class="sc-shield">🛡️</span>' : '') + '</div><div class="sc-status">' + status + '</div>';
      const dash = root.querySelector('.sc-dash');
      if (dash) dash.classList.toggle('off', !v.dash);
      root.querySelectorAll('.sc-fix').forEach(function (b) {
        const k = b.getAttribute('data-sys');
        b.classList.toggle('broken', v.broken[k]);
        b.classList.toggle('fixing', !!(v.fixing && v.fixing.sys === k));
        b.disabled = !v.broken[k];
      });
    }
    const over = v.phase === 'over';
    root.querySelectorAll('.sc-stick, .sc-dash, .sc-fire, .sc-fixes').forEach(function (el) { el.classList.toggle('hidden', over); });
    root.querySelector('.rematch').classList.toggle('hidden', !over);
    if (over) trigger(false);
  }

  Ark.register('player', 'starship-crew', {
    mount: function (el, a) {
      api = a;
      firing = true;
      trigger(false); // after a reload or reconnect: nothing held
      api.send({ type: 'move', x: 0, y: 0 });
      root = document.createElement('div');
      root.className = 'sc-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        if (e.target.closest('.sc-dash')) {
          api.send({ type: 'dash' });
          return api.vibrate(15);
        }
        const fix = e.target.closest('.sc-fix');
        if (fix && !fix.disabled) {
          api.send({ type: 'fix', sys: fix.getAttribute('data-sys') });
          api.vibrate(8);
        }
      });
      document.addEventListener('visibilitychange', onHide);
    },
    update: render,
    unmount: function () {
      document.removeEventListener('visibilitychange', onHide);
      trigger(false);
      firing = false;
      clearTimeout(sendTimer);
      if (pad) pad.destroy();
      root = api = pad = info = pending = role = null;
      lastKey = '';
      prevHull = null;
    },
  });
})();
