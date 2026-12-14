// Heist on the phone (server/games/heist.js). The thief gets the fogged plan and a pad: four arrows
// and Wait (or swipe the map; each step is a tick of the clock). The hacker gets the whole building:
// tap a cell, then open its door, loop its camera, or drop a marker there for the thief.
(function () {
  Ark.loadCss('/games/heist/style.css');
  const ready = Ark.loadScript('/games/heist/plan.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let sel = null; // the hacker's picked cell
  let touch = null;

  function hackerBar(v) {
    const H = window.ArkHeist;
    if (!sel) return '<div class="hs-help muted">Tap a door to open it, a 📷 to loop it, or any floor to leave the thief a marker.</div>';
    const G = H.grid(v);
    const c = G.cell(sel[0], sel[1]);
    const btns = [];
    const d = G.doorAt(sel[0], sel[1]);
    if (d >= 0 && !v.open[d]) {
      const cost = v.doors[d].vault ? v.cost.vault : v.cost.door;
      btns.push('<button class="primary" data-do="open"' + (v.power < cost ? ' disabled' : '') + '>🔓 Open ' + (v.doors[d].vault ? 'the vault' : 'the door') + ' · ' + cost + '⚡</button>');
    }
    const cam = v.cameras.find(function (k) { return k.x === sel[0] && k.y === sel[1]; });
    if (cam) {
      btns.push(cam.looped ? '<button disabled>⟲ Looped for ' + cam.looped + ' more steps</button>'
        : '<button class="primary" data-do="loop" data-cam="' + cam.i + '"' + (v.power < v.cost.loop ? ' disabled' : '') + '>⟲ Loop the camera · ' + v.cost.loop + '⚡</button>');
    }
    if (c !== '#') {
      btns.push('<button data-do="ping" data-kind="go">➜ Go here</button>', '<button data-do="ping" data-kind="wait">✋ Wait</button>', '<button data-do="ping" data-kind="danger">⚠ Danger</button>');
    }
    return '<div class="hs-btns">' + btns.join('') + '</div>';
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const H = window.ArkHeist;
    const thief = v.you === v.thief;
    let head;
    if (v.phase === 'over') head = '<div class="hs-big">' + H.overLine(v) + '</div>';
    else if (thief) head = '<div class="hs-role">🥷 You sneak in · ' + (v.loot ? 'now get out through the 🚪' : 'find the 💰') + '</div>';
    else head = '<div class="hs-role">💻 You hack · steer your partner past the 💂 and 📷</div>';
    let controls;
    if (v.phase === 'over') controls = '<button class="primary rematch">Play again</button>';
    else if (thief) {
      controls = '<div class="hs-pad">' +
        '<button data-dir="0" class="up">▲</button><button data-dir="3" class="left">◀</button>' +
        '<button data-wait class="wait">Wait</button><button data-dir="1" class="right">▶</button>' +
        '<button data-dir="2" class="down">▼</button></div>' +
        '<div class="hs-help muted">Each step (or wait) moves the guards on a step. Swipe the map to walk.</div>';
    } else {
      controls = hackerBar(v) + (v.pings.length ? '<button class="hs-clear" data-do="unping">Clear the markers</button>' : '');
    }
    root.innerHTML = head + H.status(v) +
      '<div class="hs-phone-map' + (thief ? '' : ' tap') + '">' + H.draw(v, { sel: thief ? null : sel }) + '</div>' + controls;
  }

  function send(input) {
    api.send(input);
    api.vibrate(8);
  }

  Ark.register('player', 'heist', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'hs-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        const v = view;
        if (!v) return;
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        if (v.phase !== 'play') return;
        const dir = e.target.closest('[data-dir]');
        if (dir) return send({ type: 'move', dir: Number(dir.getAttribute('data-dir')) });
        if (e.target.closest('[data-wait]')) return send({ type: 'wait' });
        if (v.you === v.thief) return;
        const b = e.target.closest('[data-do]');
        if (b) {
          const what = b.getAttribute('data-do');
          if (what === 'unping') return send({ type: 'unping' });
          if (!sel) return;
          if (what === 'open') send({ type: 'open', x: sel[0], y: sel[1] });
          else if (what === 'loop') send({ type: 'loop', cam: Number(b.getAttribute('data-cam')) });
          else if (what === 'ping') send({ type: 'ping', x: sel[0], y: sel[1], kind: b.getAttribute('data-kind') });
          sel = null;
          return render();
        }
        const cell = e.target.closest('[data-x]');
        if (cell) {
          const p = [Number(cell.getAttribute('data-x')), Number(cell.getAttribute('data-y'))];
          sel = sel && sel[0] === p[0] && sel[1] === p[1] ? null : p;
          render();
        }
      });
      // The thief can swipe the map to walk.
      root.addEventListener('touchstart', function (e) {
        if (!e.target.closest('.hs-phone-map') || !view || view.you !== view.thief) return;
        touch = [e.touches[0].clientX, e.touches[0].clientY];
      }, { passive: true });
      root.addEventListener('touchend', function (e) {
        if (!touch || !view || view.phase !== 'play') return;
        const dx = e.changedTouches[0].clientX - touch[0];
        const dy = e.changedTouches[0].clientY - touch[1];
        touch = null;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
        send({ type: 'move', dir: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0) });
      });
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      if (!view || v.phase !== view.phase) sel = null;
      view = v;
      render();
    },
    unmount: function () {
      root = view = null;
      sel = null;
    },
  });
})();
