// Heist on the TV (server/games/heist.js): the building as the thief sees it, fogged past what's in
// sight, with power, alarms and the night left above, and who's doing which job. At the end the fog
// lifts and the TV shows every guard and camera.
(function () {
  Ark.loadCss('/games/heist/style.css');
  const ready = Ark.loadScript('/games/heist/plan.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const H = window.ArkHeist;
    const say = v.phase === 'over' ? H.overLine(v)
      : nameOf(v, v.thief) + ' 🥷 sneaks in · ' + nameOf(v, v.hacker) + ' 💻 sees every guard and camera' +
        '<div class="muted">' + (v.loot ? 'Got the loot: now to the way out 🚪' : 'Find the 💰 and get it out through the 🚪') + '</div>';
    root.innerHTML = '<div class="hs-top"><div class="hs-name">🏦 ' + esc(v.map) + '</div>' + H.status(v) + '</div>' +
      '<div class="hs-say">' + say + '</div>' +
      '<div class="hs-board">' + H.draw(v) + '</div>';
  }

  Ark.register('host', 'heist', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return [v.reason === 'escaped' ? 'fanfare' : 'boom'];
      if (v.alarms > prev.alarms) return ['wrong'];
      if (v.loot && !prev.loot) return ['point'];
      if (v.open.filter(Boolean).length > prev.open.filter(Boolean).length) return ['knock'];
      if (v.tick !== prev.tick) return ['tick'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'hs-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      view = v;
      render();
    },
    unmount: function () {
      root = view = null;
    },
  });
})();
