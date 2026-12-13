// Worm Artillery on the phone (server/games/worm-artillery.js): the island small at the top, and on
// your turn the weapons, an aim slider (drag it the way you want to shoot), a power slider, walk
// buttons to hold, jump, Fire and Skip.
(function () {
  Ark.loadCss('/games/worm-artillery/style.css');
  const ready = Ark.loadScript('/games/worm-artillery/scene.js');
  const WALK_MS = 90;
  const SEND_MS = 120;

  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let scene = null;
  let raf = null;
  let els = null;
  let walking = null;
  let aim = null; // this turn's aim on this phone: { key, angle, power, touchedAt }
  let sendTimer = null;
  let shownKey = '';

  function secsLeft() {
    if (!view || !view.timed || view.phase !== 'aim') return null;
    return Math.max(0, Math.ceil((view.timeLeftMs - (Date.now() - gotAt)) / 1000));
  }

  const mine = () => view && view.phase === 'aim' && view.turn === view.you;

  function syncAim() {
    if (!view) return;
    const key = view.turnNo;
    if (!aim || aim.key !== key) aim = { key: key, angle: view.angle, power: view.power, touchedAt: 0 };
    else if (Date.now() - aim.touchedAt > 400) {
      aim.angle = view.angle;
      aim.power = view.power;
    }
  }

  function sendAim() {
    sendTimer = null;
    if (mine()) api.send({ type: 'aim', angle: aim.angle, power: aim.power });
  }

  function stopWalk() {
    clearInterval(walking);
    walking = null;
    root && root.querySelectorAll('.wa-walk.on').forEach(function (b) { b.classList.remove('on'); });
  }

  function render() {
    const v = view;
    if (!v || !els) return;
    const W = window.ArkWorms;
    const me = v.you;
    syncAim();
    let head;
    if (v.phase === 'over') {
      head = '<div class="wa-big ark-result ' + (v.winner === me ? 'won' : 'lost') + '">' + (v.winner === me ? 'You win! 🏆' : 'You lose') + '</div>';
    } else {
      const worm = v.worms[v.current];
      const secs = secsLeft();
      head = '<div class="wa-turn' + (mine() ? ' mine' : '') + '">' +
        (v.turn === me ? (v.phase === 'aim' ? 'Your go: ' + Ark.escapeHtml(worm.name) : 'Your shot…') : 'Their go: ' + Ark.escapeHtml(worm.name)) +
        (secs !== null ? ' · <span class="wa-secs">' + secs + 's</span>' : '') + '</div>';
    }
    const hp = '<div class="wa-hp"><span class="p' + (me + 1) + '-text">You ' + v.teamHp[me] + '</span><span class="muted">' + W.wind(v.wind) + '</span><span class="p' + (2 - me) + '-text">Them ' + v.teamHp[1 - me] + '</span></div>';
    const key = head + hp;
    if (key !== shownKey) {
      shownKey = key;
      els.head.innerHTML = head + hp;
    }
    const playing = mine();
    els.controls.hidden = !playing;
    els.rematch.hidden = v.phase !== 'over';
    els.log.textContent = v.phase === 'over' || playing ? '' : v.log.length ? v.log[v.log.length - 1] : '';
    if (!playing) {
      stopWalk();
      return;
    }
    els.weapons.querySelectorAll('button').forEach(function (b) {
      const w = b.getAttribute('data-w');
      b.classList.toggle('on', w === v.weapon);
      b.disabled = v.uses[me][w] === 0;
    });
    els.angle.value = String(180 - aim.angle);
    els.power.value = String(aim.power);
    els.power.disabled = v.weapon === 'shotgun';
    els.angleOut.textContent = (aim.angle <= 90 ? aim.angle : 180 - aim.angle) + '° ' + (aim.angle < 90 ? '→' : aim.angle > 90 ? '←' : '↑');
    els.powerOut.textContent = v.weapon === 'shotgun' ? '—' : String(aim.power);
    els.steps.textContent = v.steps + ' steps left';
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!view || !scene) return;
    scene.draw(view, performance.now(), mine() ? aim : null);
    const s = secsLeft();
    if (s !== null && root) root.querySelectorAll('.wa-secs').forEach(function (c) { c.textContent = s + 's'; });
  }

  Ark.register('player', 'worm-artillery', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'wa-phone';
      const W0 = ['bazooka', 'grenade', 'shotgun', 'dynamite'];
      const ICON = { bazooka: '🚀', grenade: '💣', shotgun: '🔫', dynamite: '🧨' };
      root.innerHTML = '<div class="wa-head"></div><div class="wa-view"><canvas></canvas></div><div class="wa-log muted"></div>' +
        '<div class="wa-controls" hidden>' +
        '<div class="wa-weapons">' + W0.map(function (w) { return '<button data-w="' + w + '">' + ICON[w] + '<small>' + w[0].toUpperCase() + w.slice(1) + '</small></button>'; }).join('') + '</div>' +
        '<label class="wa-slider">Aim <input type="range" class="wa-angle" min="0" max="180" step="1"><b class="wa-angle-out"></b></label>' +
        '<label class="wa-slider">Power <input type="range" class="wa-power" min="10" max="100" step="1"><b class="wa-power-out"></b></label>' +
        '<div class="wa-moves"><button class="wa-walk" data-dir="-1">◀</button><button class="wa-jump" data-dir="-1">↖</button>' +
        '<button class="wa-jump" data-dir="1">↗</button><button class="wa-walk" data-dir="1">▶</button></div>' +
        '<div class="muted wa-steps"></div>' +
        '<div class="wa-fire-row"><button class="wa-skip">Skip</button><button class="primary wa-fire">🔥 Fire</button></div>' +
        '</div><button class="primary rematch" hidden>Rematch</button>';
      el.appendChild(root);
      els = {
        head: root.querySelector('.wa-head'),
        log: root.querySelector('.wa-log'),
        controls: root.querySelector('.wa-controls'),
        weapons: root.querySelector('.wa-weapons'),
        angle: root.querySelector('.wa-angle'),
        power: root.querySelector('.wa-power'),
        angleOut: root.querySelector('.wa-angle-out'),
        powerOut: root.querySelector('.wa-power-out'),
        steps: root.querySelector('.wa-steps'),
        rematch: root.querySelector('.rematch'),
      };
      const onSlide = function () {
        if (!aim) return;
        aim.angle = 180 - Number(els.angle.value);
        aim.power = Number(els.power.value);
        aim.touchedAt = Date.now();
        render();
        if (!sendTimer) sendTimer = setTimeout(sendAim, SEND_MS);
      };
      els.angle.addEventListener('input', onSlide);
      els.power.addEventListener('input', onSlide);
      root.addEventListener('click', function (e) {
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        if (!mine()) return;
        const w = e.target.closest('[data-w]');
        if (w) return api.send({ type: 'weapon', w: w.getAttribute('data-w') });
        const j = e.target.closest('.wa-jump');
        if (j) { api.send({ type: 'jump', dir: Number(j.getAttribute('data-dir')) }); return api.vibrate(10); }
        if (e.target.closest('.wa-skip')) return api.send({ type: 'skip' });
        if (e.target.closest('.wa-fire')) {
          clearTimeout(sendTimer);
          sendTimer = null;
          api.send({ type: 'fire', angle: aim.angle, power: aim.power });
          api.vibrate(25);
        }
      });
      // Hold to walk.
      root.querySelectorAll('.wa-walk').forEach(function (b) {
        b.addEventListener('pointerdown', function (e) {
          e.preventDefault();
          if (!mine()) return;
          stopWalk();
          const dir = Number(b.getAttribute('data-dir'));
          b.classList.add('on');
          const step = function () {
            if (!mine()) return stopWalk();
            // Walking turns the aim round with you (as the game does).
            if (aim.angle !== 90 && (dir > 0) !== (aim.angle < 90)) aim.angle = 180 - aim.angle;
            api.send({ type: 'walk', dir: dir });
          };
          step();
          walking = setInterval(step, WALK_MS);
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { b.addEventListener(t, stopWalk); });
      });
      ready.then(function () {
        if (!root) return;
        scene = new window.ArkWorms.Scene(root.querySelector('canvas'), { small: true });
        render();
        frame();
      });
    },
    update: function (v) {
      view = v;
      gotAt = Date.now();
      if (window.ArkWorms) render();
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      stopWalk();
      clearTimeout(sendTimer);
      sendTimer = null;
      root = view = scene = els = aim = null;
      shownKey = '';
    },
  });
})();
