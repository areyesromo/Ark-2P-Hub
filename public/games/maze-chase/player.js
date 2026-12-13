// Maze Chase on the phone (server/games/maze-chase.js): the whole maze, small, with you ringed,
// above the steering pad (tap a side or swipe to turn), so you can play without watching the TV.
(function () {
  Ark.loadCss('/games/maze-chase/style.css');
  Ark.loadCss('/shared/steer-pad.css');
  const ready = Promise.all([Ark.loadScript('/games/maze-chase/draw.js'), Ark.loadScript('/shared/steer-pad.js')]);

  let root = null;
  let pad = null; // ArkSteerPad
  let maze = null;
  let info = null;
  let api = null;
  let view = null;
  let raf = null;
  let lastKey = '';

  function turn(dir) {
    if (!view || (view.phase !== 'play' && view.phase !== 'countdown')) return;
    api.send({ type: 'turn', dir: dir });
    api.vibrate(12);
    pad.show(dir);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (maze) maze.draw(now);
  }

  function render(v) {
    const caught = view && v.result && v.phase === 'result' && view.phase === 'play' && v.result.how === 'caught' && v.result.runner === v.you;
    view = v;
    if (maze) maze.set(v);
    if (caught) api.vibrate([60, 40, 120]);
    if (!info) return;
    const me = v.you;
    const runs = v.role === 'runner';
    const score = 'You ' + v.scores[me] + ' – ' + v.scores[1 - me] + ' Them · round ' + v.round + ' of ' + v.rounds;
    let status = '';
    let cls = '';
    if (v.phase === 'countdown') status = (runs ? '🟡 You run: eat the dots!' : '👻 You are the ghost: catch them!') + ' ' + v.countdown + '…';
    else if (v.phase === 'play') {
      status = runs ? (v.ghost.state === 'scared' ? '👻 It\'s blue: eat it!' : '🟡 Eat the dots · ' + v.roundPts) :
        v.ghost.state === 'scared' ? '😱 You\'re blue: run!' : v.ghost.state === 'eyes' ? '👀 Back home…' : v.ghost.state === 'home' ? '👻 Wait for it…' : '👻 Catch them!';
      status += ' · ' + Math.ceil(v.leftMs / 1000) + 's';
    } else if (v.phase === 'result' && v.result) {
      const r = v.result;
      status = r.how === 'caught' ? (r.runner === me ? 'Caught! 👻' : 'Got them! +' + r.ghostPts) : r.how === 'clear' ? 'Every dot eaten! ✨' : "Time's up!";
      status += ' Swap…';
    } else if (v.phase === 'over') {
      cls = 'ark-result ' + (v.winner === null ? 'draw' : v.winner === me ? 'won' : 'lost');
      status = v.winner === null ? 'A draw!' : v.winner === me ? 'You win! 🏆' : 'You lose';
    }
    const key = score + status + v.phase;
    if (key === lastKey) return;
    lastKey = key;
    info.innerHTML = '<div class="score">' + score + '</div><div class="status ' + cls + '">' + status + '</div>';
    if (pad) {
      if (v.phase === 'play' || v.phase === 'countdown') pad.show((runs ? v.runner : v.ghost).dir);
      pad.el.classList.toggle('hidden', v.phase === 'over');
    }
    root.querySelector('.rematch').classList.toggle('hidden', v.phase !== 'over');
  }

  Ark.register('player', 'maze-chase', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'mc-phone';
      root.innerHTML = '<div class="info"></div><div class="mc-arena"><canvas></canvas></div><button class="primary rematch hidden">Rematch</button>';
      el.appendChild(root);
      info = root.querySelector('.info');
      root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
      const mounted = root;
      ready.then(function () {
        if (root !== mounted) return; // unmounted while loading
        maze = window.ArkMaze.create(root.querySelector('canvas'), { marks: false, ring: true });
        pad = window.ArkSteerPad.create(turn);
        root.insertBefore(pad.el, root.querySelector('.rematch'));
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
      root = pad = info = view = maze = null;
      lastKey = '';
    },
  });
})();
