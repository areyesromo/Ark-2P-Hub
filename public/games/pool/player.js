// Pool on the phone: the whole table upright (the rack's end at the top), with the aiming line.
// Your turn: drag on the table to aim (the cue ball points at your finger), nudge it with ◀ ▶,
// then pull the cue strip on the right down and let go to shoot: the further you pull, the harder.
// Cue ball in hand: drag the cue ball itself to put it where you want.
(function () {
  Ark.loadCss('/games/pool/style.css');
  const kitReady = Ark.loadScript('/games/pool/kit.js');
  const RAIL = 0.07;
  const SEND_MS = 70;

  let root = null;
  let api = null;
  let view = null;
  let canvas = null;
  let wrap = null;
  let info = null;
  let strip = null;
  let raf = null;
  let lastKey = '';
  let aim = null; // my aim while it's my turn
  let tk = '';
  let dragging = null; // 'aim' | 'ball'
  let ballAt = null; // where I'm dragging the cue ball
  let pull = null; // { y0, power } while pulling the cue strip
  let sentAt = 0;
  let sendTimer = null;
  let pending = null;
  let nudge = null;

  const myTurn = function (v) { return v && v.phase === 'aim' && v.turn === v.you; };
  const turnKey = function (v) { return v.racks.join() + '|' + v.shots + '|' + v.turn; };

  function queue(input) {
    pending = input;
    const wait = SEND_MS - (Date.now() - sentAt);
    if (wait <= 0) flush();
    else if (!sendTimer) sendTimer = setTimeout(flush, wait);
  }

  function flush() {
    sendTimer = null;
    if (!pending) return;
    api.send(pending);
    pending = null;
    sentAt = Date.now();
  }

  /** Canvas scale: pixels a metre, the table upright and fitted to the space. */
  function scale() {
    const t = view.table;
    const box = wrap.getBoundingClientRect();
    return Math.min(box.width / (t.h + 2 * RAIL), box.height / (t.w + 2 * RAIL));
  }

  function toTable(e) {
    const r = canvas.getBoundingClientRect();
    const k = r.width / (view.table.h + 2 * RAIL);
    return { x: view.table.w + RAIL - (e.clientY - r.top) / k, y: (e.clientX - r.left) / k - RAIL };
  }

  function onTable(e) {
    if (!myTurn(view) || pull) return;
    e.preventDefault();
    const p = toTable(e);
    const cue = ballAt || view.balls[0];
    if (e.type === 'pointerdown') {
      if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
      dragging = view.ballInHand && Math.hypot(p.x - cue.x, p.y - cue.y) < 0.09 ? 'ball' : 'aim';
    }
    if (e.type === 'pointerup' || e.type === 'pointercancel') {
      if (dragging === 'ball' && ballAt) {
        clearTimeout(sendTimer);
        sendTimer = null;
        api.send({ type: 'place', x: ballAt.x, y: ballAt.y });
        sentAt = Date.now();
        pending = null;
      }
      dragging = null;
      return;
    }
    if (!dragging) return;
    if (dragging === 'ball') {
      const t = view.table;
      const R = t.r;
      ballAt = { x: Math.round(Math.max(R, Math.min((view.kitchen ? view.headX : t.w - R), p.x)) * 1000) / 1000, y: Math.round(Math.max(R, Math.min(t.h - R, p.y)) * 1000) / 1000 };
      queue({ type: 'place', x: ballAt.x, y: ballAt.y });
      return;
    }
    const a = Math.atan2(p.y - cue.y, p.x - cue.x);
    if (Math.hypot(p.y - cue.y, p.x - cue.x) < 0.02) return;
    aim = Math.round(a * 10000) / 10000;
    queue({ type: 'aim', angle: aim });
  }

  function onStrip(e) {
    if (!myTurn(view)) return;
    e.preventDefault();
    const r = strip.getBoundingClientRect();
    if (e.type === 'pointerdown') {
      if (strip.setPointerCapture) strip.setPointerCapture(e.pointerId);
      pull = { y0: e.clientY, power: 0 };
      return;
    }
    if (!pull) return;
    if (e.type === 'pointermove') {
      pull.power = Math.max(0, Math.min(1, (e.clientY - pull.y0) / (r.height * 0.75)));
      return;
    }
    const power = pull.power;
    pull = null;
    if (e.type === 'pointerup' && power > 0.03) {
      flush();
      api.send({ type: 'shoot', angle: aim, power: Math.round(power * 1000) / 1000 });
      api.vibrate(25);
    }
  }

  function startNudge(dir, e) {
    e.preventDefault();
    if (!myTurn(view)) return;
    stopNudge();
    const step = function () {
      aim = Math.round((aim + dir * 0.0015) * 10000) / 10000;
      queue({ type: 'aim', angle: aim });
    };
    step();
    nudge = setInterval(step, 40);
  }

  function stopNudge() {
    clearInterval(nudge);
    nudge = null;
  }

  function draw() {
    raf = requestAnimationFrame(draw);
    if (!view || !window.ArkPool || !canvas) return;
    const t = view.table;
    const k = scale();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.floor((t.h + 2 * RAIL) * k);
    const h = Math.floor((t.w + 2 * RAIL) * k);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    }
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    const kk = k * dpr;
    g.setTransform(0, -kk, kk, 0, RAIL * kk, (t.w + RAIL) * kk);
    // (my cue ball where I'm dragging it, and my aim, ahead of the server's)
    let v = view;
    if (myTurn(view) && ballAt) v = Object.assign({}, view, { balls: view.balls.map(function (b) { return b.n === 0 ? Object.assign({}, b, ballAt) : b; }) });
    window.ArkPool.drawTable(g, v, { aim: myTurn(view) ? aim : view.aim });
    if (strip) strip.querySelector('.fill').style.height = Math.round((pull ? pull.power : 0) * 100) + '%';
  }

  function render(v) {
    view = v;
    if (!info) return;
    const key = turnKey(v);
    if (key !== tk) {
      tk = key;
      aim = v.aim;
      ballAt = null;
      pull = null;
    }
    if (!myTurn(v)) {
      aim = v.aim;
      ballAt = null;
    } else if (!v.ballInHand) ballAt = null;
    const me = v.you;
    const g = v.groups[me];
    const score = 'Racks: you ' + v.racks[me] + ' – ' + v.racks[1 - me] + ' them · first to ' + v.raceTo;
    let status = '';
    let cls = '';
    const ls = v.lastShot;
    if (v.phase === 'aim') {
      if (v.turn === me) {
        status = v.isBreak ? 'Your break: put the cue ball behind the line, aim, pull back' : 'Your shot';
        if (ls && ls.foul && ls.by !== me) status = 'Their foul (' + window.ArkPool.foulText(ls.foul) + '): cue ball in hand';
        else if (v.ballInHand && !v.isBreak) status += ' · cue ball in hand: drag it';
        if (v.rules === '9') status += ' · hit the ' + v.targets[0] + ' first';
        else if (g) status += ' · you\'re ' + (g === 'solids' ? 'solids' : 'stripes') + (v.targets[0] === 8 ? ': now the 8!' : '');
      } else status = 'Their shot' + (ls && ls.foul && ls.by === me ? ' (your foul: ' + window.ArkPool.foulText(ls.foul) + ')' : '');
      if (v.left !== null) status += ' · ⏱️ ' + Math.ceil(v.left / 1000) + 's';
    } else if (v.phase === 'rolling') status = v.turn === me ? 'Rolling…' : 'Their shot is rolling…';
    else if (v.phase === 'rackOver') status = (ls && ls.note ? ls.note + ' · ' : '') + (v.rackWinner === me ? 'Rack to you! 🎱' : 'They take the rack');
    else if (v.phase === 'over') {
      cls = 'ark-result ' + (v.winner === me ? 'won' : 'lost');
      status = v.winner === me ? 'You win! 🏆' : 'You lose';
    }
    const k2 = score + status + v.phase + v.turn;
    if (k2 !== lastKey) {
      if (v.phase === 'aim' && v.turn === me && lastKey.indexOf('Your') === -1) api.vibrate(30);
      lastKey = k2;
      info.innerHTML = '<div class="score">' + score + '</div><div class="status ' + cls + '">' + Ark.escapeHtml(status) + '</div>';
    }
    root.classList.toggle('mine', myTurn(v));
    root.querySelector('.rematch').classList.toggle('hidden', v.phase !== 'over');
  }

  Ark.register('player', 'pool', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'pool-phone';
      root.innerHTML = '<div class="info"></div><div class="pool-play"><div class="pool-wrap"><canvas></canvas></div>' +
        '<div class="pool-strip"><div class="fill"></div><span>PULL<br>⬇<br>to shoot</span></div></div>' +
        '<div class="pool-nudge"><button class="nl">◀ turn</button><button class="nr">turn ▶</button></div>' +
        '<button class="primary rematch hidden">Rematch</button>';
      el.appendChild(root);
      info = root.querySelector('.info');
      wrap = root.querySelector('.pool-wrap');
      canvas = root.querySelector('canvas');
      strip = root.querySelector('.pool-strip');
      ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) {
        canvas.addEventListener(t, onTable);
        strip.addEventListener(t, onStrip);
      });
      // (◀ ▶ turn the aim: on the upright table, ◀ turns it anticlockwise on screen)
      const nl = root.querySelector('.nl');
      const nr = root.querySelector('.nr');
      nl.addEventListener('pointerdown', function (e) { startNudge(1, e); });
      nr.addEventListener('pointerdown', function (e) { startNudge(-1, e); });
      [nl, nr].forEach(function (b) {
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { b.addEventListener(t, stopNudge); });
      });
      root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
      kitReady.then(function () {
        if (view) {
          lastKey = '';
          render(view);
        }
      });
      raf = requestAnimationFrame(draw);
    },
    update: function (v) {
      if (!window.ArkPool) {
        view = v;
        return;
      }
      render(v);
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      clearTimeout(sendTimer);
      stopNudge();
      root = view = canvas = wrap = info = strip = null;
      lastKey = '';
      tk = '';
      aim = ballAt = pull = pending = dragging = null;
    },
  });
})();
