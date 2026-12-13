// Worm Artillery on the TV (server/games/worm-artillery.js): the island on a canvas, each team's
// health along the top, whose turn it is with the weapon, wind and clock, and what the last shot did.
// A controller plays it too: walk, raise and lower the aim, set the power, pick a weapon, fire.
(function () {
  Ark.loadCss('/games/worm-artillery/style.css');
  const ready = Ark.loadScript('/games/worm-artillery/scene.js');
  const esc = Ark.escapeHtml;
  const REPEAT = { walk: 90, aim: 60, power: 50 };

  let root = null;
  let canvas = null;
  let hud = null;
  let scene = null;
  let view = null;
  let gotAt = 0;
  let raf = null;
  let hudKey = '';
  const pads = [{}, {}]; // a controller's held-button clock and its aim: { at, angle, power }

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function hudHtml(v) {
    const W = window.ArkWorms;
    const max = v.worms.filter(function (w) { return w.team === 0; }).length * 60;
    const team = function (t) {
      const worms = v.worms.filter(function (w) { return w.team === t; });
      return '<div class="wa-team p' + (t + 1) + (v.turn === t && v.phase !== 'over' ? ' turn' : '') + '"><div class="wa-tname">' + nameOf(v, t) + '</div>' +
        '<div class="wa-bar"><i style="width:' + Math.round((100 * v.teamHp[t]) / max) + '%"></i></div>' +
        '<div class="wa-worms">' + worms.map(function (w) { return '<span class="' + (w.alive ? '' : 'gone') + '">' + esc(w.name) + ' ' + (w.alive ? w.hp : '✝') + '</span>'; }).join('') + '</div></div>';
    };
    let say;
    if (v.phase === 'over') {
      say = '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins! 🏆</span>';
    } else {
      const me = v.worms[v.current];
      const secs = v.timed && v.phase === 'aim' ? ' · <span class="wa-secs">' + Math.ceil(Math.max(0, v.timeLeftMs - (Date.now() - gotAt)) / 1000) + 's</span>' : '';
      say = nameOf(v, v.turn) + ': <b>' + esc(me.name) + '</b> · ' + W.WEAPONS[v.weapon].icon + ' ' + W.WEAPONS[v.weapon].name +
        (v.phase === 'aim' ? ' · power ' + v.power : '') + secs;
    }
    const sea = v.riseIn > 0 ? (v.riseIn <= 5 ? '🌊 The sea rises in ' + v.riseIn + (v.riseIn === 1 ? ' turn' : ' turns') : '') : '🌊 The sea is rising!';
    return '<div class="wa-top">' + team(0) + '<div class="wa-say"><div>' + say + '</div><div class="muted">' + (v.log.length ? esc(v.log[v.log.length - 1]) : '&nbsp;') + '</div>' +
      (sea ? '<div class="wa-sea">' + sea + '</div>' : '') + '</div>' + team(1) + '</div>';
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!view || !scene) return;
    const key = JSON.stringify([view.phase, view.turn, view.current, view.weapon, view.power, view.teamHp, view.log.length && view.log[view.log.length - 1], view.riseIn,
      view.timed && view.phase === 'aim' ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0]);
    if (key !== hudKey) {
      hudKey = key;
      hud.innerHTML = hudHtml(view);
    }
    const p = view.players[view.turn];
    const pad = pads[view.turn];
    const local = p && p.local && !p.bot && pad.angle !== undefined && pad.key === view.turnNo;
    scene.draw(view, performance.now(), local ? pad : null);
  }

  /** A controller's own aim this turn (it sends it as it changes). */
  function padAim(v, slot) {
    const pad = pads[slot];
    if (pad.key !== v.turnNo) {
      pad.key = v.turnNo;
      pad.angle = v.angle;
      pad.power = v.power;
      pad.at = 0;
      pad.sent = true;
    } else if (pad.sent && Date.now() - pad.at > 300) {
      // Not being turned just now: follow the game's aim (the phone may have moved it).
      pad.angle = v.angle;
      pad.power = v.power;
    }
    return pad;
  }

  Ark.register('host', 'worm-artillery', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'flying' && prev.phase !== 'flying') return [v.shot && v.shot.weapon === 'shotgun' ? 'shoot' : 'whoosh'];
      if (v.phase === 'after' && prev.phase === 'flying') return [v.shot && v.shot.splash ? 'splash' : v.shot && v.shot.boom ? 'boom' : 'drop'];
      if (v.phase === 'aim' && (prev.phase !== 'aim' || prev.turn !== v.turn)) return ['tick'];
      return [];
    },
    padHint: '◀ ▶ walk · ▲ ▼ aim · X / B less / more power · LB / RB weapon · Y jump · A fire · A: rematch at the end',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.phase !== 'aim' || v.turn !== slot) return null;
      const W = window.ArkWorms;
      if (btn === 'A' || btn === 'RT') {
        const pad = padAim(v, slot);
        return { type: 'fire', angle: pad.angle, power: pad.power };
      }
      if (btn === 'Y') return { type: 'jump', dir: v.worms[v.current].face };
      if (btn === 'LB' || btn === 'RB') {
        const usable = W.LIST.filter(function (w) { return v.uses[slot][w] !== 0; });
        const at = usable.indexOf(v.weapon);
        return { type: 'weapon', w: usable[(at + (btn === 'RB' ? 1 : usable.length - 1)) % usable.length] };
      }
      return null;
    },
    padPoll: function (input, v, slot) {
      if ((slot !== 0 && slot !== 1) || !v || v.phase !== 'aim' || v.turn !== slot) return null;
      const pad = padAim(v, slot);
      const held = function (b) { return input.held.indexOf(b) !== -1; };
      const now = Date.now();
      const sx = input.stick ? input.stick.x : 0;
      const sy = input.stick ? input.stick.y : 0;
      const dir = held('LEFT') || sx < -0.5 ? -1 : held('RIGHT') || sx > 0.5 ? 1 : 0;
      if (dir && now - pad.at >= REPEAT.walk) {
        pad.at = now;
        // Walking turns the aim round with you (as the game does).
        if (pad.angle !== 90 && (dir > 0) !== (pad.angle < 90)) pad.angle = 180 - pad.angle;
        return { type: 'walk', dir: dir };
      }
      const up = held('UP') || sy < -0.5 ? 1 : held('DOWN') || sy > 0.5 ? -1 : 0;
      const more = held('B') ? 1 : held('X') ? -1 : 0;
      if ((up || more) && now - pad.at >= REPEAT.aim) {
        pad.at = now;
        const face = v.worms[v.current].face;
        const lift = Math.max(0, Math.min(90, (face > 0 ? pad.angle : 180 - pad.angle) + up * 2));
        pad.angle = face > 0 ? lift : 180 - lift;
        pad.power = Math.max(10, Math.min(100, pad.power + more * 2));
        pad.sent = false;
        return null;
      }
      // Once the stick or buttons let go, send the aim they settled on.
      if (!up && !more && !pad.sent && (pad.angle !== v.angle || pad.power !== v.power)) {
        pad.sent = true;
        return { type: 'aim', angle: pad.angle, power: pad.power };
      }
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'wa-host';
      root.innerHTML = '<div class="wa-hud"></div><div class="wa-arena"><canvas></canvas></div>';
      el.appendChild(root);
      hud = root.querySelector('.wa-hud');
      canvas = root.querySelector('canvas');
      ready.then(function () {
        if (!root) return;
        scene = new window.ArkWorms.Scene(canvas);
        frame();
      });
    },
    update: function (v) {
      view = v;
      gotAt = Date.now();
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      root = view = scene = canvas = hud = null;
      hudKey = '';
      pads[0] = {};
      pads[1] = {};
    },
  });
})();
