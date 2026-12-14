// Basketball 1v1 on the TV, in 3D with three.js: the half court from behind the top of the key,
// the basket at the far end. The players run, dribble and jump from the view (eased between the
// ~30 views a second); a shot flies on its arc to the rim, and the next view says whether it went
// in. The scoreboard and shot clock sit over the court. Controllers play from here: the stick
// moves, hold A for the shot meter and let go near the top; A without the ball jumps.
(function () {
  Ark.loadCss('/games/basketball/style.css');
  const esc = Ark.escapeHtml;
  const METER_MS = 900; // the meter's rise (then it falls back)
  const DEADZONE = 0.18;
  const RIM_H = 3.05;
  const HAND_H = 2.2;

  let THREE = null;
  let threeReady = null;
  function loadThree() {
    if (!threeReady) threeReady = Promise.all([import('/vendor/three/three.module.min.js'), Ark.loadScript('/shared/hd3d.js')]).then(function (m) { THREE = m[0]; });
    return threeReady;
  }

  let root = null;
  let els = null;
  let view = null;
  let viewAt = 0;
  let gl = null;
  let raf = 0;
  let fit = null;
  let colors = ['#22d3ee', '#f472b6'];
  let hudKey = '';
  let glFailed = false;
  let lastFrame = 0;
  let toastN = -1;
  const pads = {}; // controller players: slot -> { charging, t0, armed }

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  // Court units (x across, y out from the baseline) to the scene: the basket's end is far away.
  function wx(x) { return x - view.court.w / 2; }
  function wz(y) { return y - view.court.h / 2; }

  // ---- the scene ----

  function mat(color, opts) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.6 }, opts || {}));
  }

  /** The floor: planks, the paint, the free throw circle, the arc and the lines. */
  function floorTexture(c) {
    const k = 48;
    const cv = document.createElement('canvas');
    cv.width = c.w * k;
    cv.height = c.h * k;
    const g = cv.getContext('2d');
    g.fillStyle = '#d6a466';
    g.fillRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < cv.width; i += 18) {
      g.fillStyle = (i / 18) % 2 ? 'rgba(120,70,30,0.10)' : 'rgba(255,240,210,0.10)';
      g.fillRect(i, 0, 18, cv.height);
    }
    const X = function (x) { return x * k; };
    const Y = function (y) { return y * k; };
    const hx = c.hoop.x;
    const hy = c.hoop.y;
    // The paint.
    g.fillStyle = 'rgba(180, 40, 50, 0.55)';
    g.fillRect(X(hx - 2.45), 0, X(4.9), Y(5.8));
    g.strokeStyle = '#fff';
    g.lineWidth = 5;
    g.strokeRect(X(hx - 2.45), 0, X(4.9), Y(5.8));
    g.beginPath();
    g.arc(X(hx), Y(5.8), X(1.8), 0, Math.PI * 2);
    g.stroke();
    // The arc (straight down to the baseline where it meets the sides).
    g.beginPath();
    const r = c.arc;
    g.arc(X(hx), Y(hy), X(r), 0, Math.PI);
    g.lineTo(X(hx - r), 0);
    g.moveTo(X(hx + r), Y(hy));
    g.lineTo(X(hx + r), 0);
    g.stroke();
    g.strokeRect(3, 3, cv.width - 6, cv.height - 6);
    // A circle round the restricted area under the basket.
    g.beginPath();
    g.arc(X(hx), Y(hy), X(1.25), 0, Math.PI);
    g.stroke();
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  /** One player: legs, shorts, a jersey in their colour, arms and a head. */
  function buildPlayer(slot) {
    const p = new THREE.Group();
    const skin = mat(slot === 0 ? 0xc68642 : 0xf1c27d, { roughness: 0.5 });
    const jersey = mat(colors[slot], { roughness: 0.5 });
    const shorts = mat(colors[slot], { roughness: 0.6 });
    const shoe = mat(0xf8fafc, { roughness: 0.4 });
    const parts = [];
    [-0.14, 0.14].forEach(function (s) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.85, 10), skin);
      leg.position.set(s, 0.47, 0);
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.28), shoe);
      sh.position.set(s, 0.05, 0.04);
      parts.push(leg, sh);
    });
    const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.32, 14), shorts);
    hips.position.y = 0.98;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.24, 0.6, 14), jersey);
    body.position.y = 1.43;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), skin);
    head.position.y = 1.9;
    parts.push(hips, body, head);
    const arms = [-1, 1].map(function (s) {
      const arm = new THREE.Group();
      arm.position.set(s * 0.33, 1.68, 0);
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.68, 8), skin);
      a.position.y = -0.34;
      a.castShadow = true;
      arm.add(a);
      p.add(arm);
      return arm;
    });
    parts.forEach(function (m) {
      m.castShadow = true;
      p.add(m);
    });
    return { group: p, arms: arms, x: null, z: null };
  }

  function buildHoop(scene) {
    const c = view.court;
    const x = wx(c.hoop.x);
    const z = wz(c.hoop.y);
    const steel = mat(0x374151, { roughness: 0.4, metalness: 0.6 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.9, 12), steel);
    pole.position.set(x, 1.95, wz(-0.7));
    pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.4), steel);
    arm.position.set(x, 3.4, wz(0.0));
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, 0.05), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, roughness: 0.1 }));
    board.position.set(x, RIM_H + 0.45, wz(c.hoop.y - 0.4));
    const square = new THREE.Mesh(new THREE.PlaneGeometry(0.59, 0.45), new THREE.MeshBasicMaterial({ color: 0xef4444, wireframe: true }));
    square.position.set(x, RIM_H + 0.3, wz(c.hoop.y - 0.37));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 8, 32), mat(0xf97316, { roughness: 0.3, metalness: 0.4 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, RIM_H, z);
    rim.castShadow = true;
    const net = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.14, 0.42, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true }));
    net.position.set(x, RIM_H - 0.21, z);
    scene.add(pole, arm, board, square, rim, net);
    return net;
  }

  function setupGl() {
    const c = view.court;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x0b1220);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    els.arena.insertBefore(renderer.domElement, els.arena.firstChild);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0b1220, 30, 60);
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
    scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x3f2a14, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-6, 14, 6);
    sun.target.position.set(0, 0, -1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -12; sc.right = 12; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 40;
    scene.add(sun, sun.target);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(c.w, c.h), new THREE.MeshStandardMaterial({ map: floorTexture(c), roughness: 0.45 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    // The floor's texture is drawn baseline at the top: turned so the baseline is the far end.
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(c.w + 6, c.h + 6), mat(0x1e3a5f, { roughness: 0.9 }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.01;
    apron.receiveShadow = true;
    // A wall and a fence behind the basket.
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 10), mat(0x334155, { roughness: 0.9 }));
    wall.position.set(0, 5, wz(-3.5));
    scene.add(floor, apron, wall);
    const net = buildHoop(scene);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(c.ballR, 24, 16), mat(0xea580c, { roughness: 0.55 }));
    ball.castShadow = true;
    scene.add(ball);
    const players = [0, 1].map(function (s) {
      const p = buildPlayer(s);
      scene.add(p.group);
      return p;
    });
    gl = { renderer: renderer, scene: scene, camera: camera, players: players, ball: ball, net: net, shown: null };
  }

  /** The scene, once the 3D engine and the first view (the court's sizes) are both here. */
  function tryGl() {
    if (gl || glFailed || !THREE || !view || !els) return;
    try {
      setupGl();
      gl.hd = window.ArkHD.create(THREE, gl.renderer, gl.scene, gl.camera);
      resize();
    } catch (e) {
      glFailed = true;
      els.err.textContent = '3D isn\'t available: this browser couldn\'t start WebGL.';
      els.err.classList.remove('hidden');
    }
  }

  /** How high a player is off the floor: a jump's arc. */
  function lift(b, since) {
    const ago = b.jumpAgo + since;
    return ago < 450 ? Math.sin((Math.PI * ago) / 450) * 0.65 : 0;
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!gl || !view) return;
    const t = performance.now();
    const dt = Math.min(0.1, (t - (lastFrame || t)) / 1000);
    lastFrame = t;
    const since = t - viewAt;
    const c = view.court;
    const b = view.ball;
    const run = view.phase === 'play' ? Math.min(0.07, since / 1000) : 0;
    view.ballers.forEach(function (pv, slot) {
      const p = gl.players[slot];
      const x = wx(pv.x + pv.vx * run);
      const z = wz(pv.y + pv.vy * run);
      if (p.x === null || Math.hypot(x - p.x, z - p.z) > 3) {
        p.x = x;
        p.z = z;
      } else {
        p.x += (x - p.x) * Math.min(1, dt * 18);
        p.z += (z - p.z) * Math.min(1, dt * 18);
      }
      const up = lift(pv, since);
      p.group.position.set(p.x, up, p.z);
      // Face the basket with the ball, else the one who has it (or the ball).
      const mine = b.state === 'held' && b.owner === slot;
      const other = view.ballers[1 - slot];
      const look = mine || b.state !== 'held' ? { x: c.hoop.x, y: c.hoop.y } : other;
      p.group.rotation.y = Math.atan2(wx(look.x) - p.x, wz(look.y) - p.z);
      // Arms: up in a jump, out on defence, one down to the dribble.
      const armUp = up > 0.05 ? -2.9 : 0;
      p.arms[0].rotation.x = armUp || (mine ? -0.5 : -0.9);
      p.arms[1].rotation.x = armUp || (mine ? -0.3 : -0.9);
      p.arms[0].rotation.z = up > 0.05 ? 0 : mine ? 0 : -0.5;
      p.arms[1].rotation.z = up > 0.05 ? 0 : mine ? 0 : 0.5;
    });
    const ball = gl.ball;
    if (b.state === 'held') {
      const p = gl.players[b.owner];
      const ang = p.group.rotation.y;
      const bounce = Math.abs(Math.sin(t / 150));
      ball.position.set(p.x + Math.sin(ang) * 0.35 + Math.cos(ang) * 0.3, 0.25 + bounce * 0.7 + p.group.position.y, p.z + Math.cos(ang) * 0.35 - Math.sin(ang) * 0.3);
    } else if (b.state === 'air') {
      const u = Math.min(1, (b.ago + since) / b.flight);
      const fx = wx(b.from.x);
      const fz = wz(b.from.y);
      const tx = wx(c.hoop.x);
      const tz = wz(c.hoop.y);
      const d = Math.hypot(tx - fx, tz - fz);
      const peak = 1.2 + d * 0.22;
      const y0 = HAND_H + 0.5;
      const y1 = RIM_H + 0.15;
      ball.position.set(fx + (tx - fx) * u, y0 + (y1 - y0) * u + 4 * peak * u * (1 - u), fz + (tz - fz) * u);
    } else if (b.state === 'net') {
      const u = Math.min(1, since / 700);
      ball.position.set(wx(c.hoop.x), RIM_H - u * 2.6, wz(c.hoop.y));
      gl.net.scale.y = 1 + Math.sin(Math.min(1, since / 300) * Math.PI) * 0.3;
    } else {
      const bx = b.x + (b.vx || 0) * run;
      const by = b.y + (b.vy || 0) * run;
      const hop = Math.abs(Math.sin(t / 180)) * Math.min(1, Math.hypot(b.vx || 0, b.vy || 0) / 6) * 0.6;
      ball.position.set(wx(bx), c.ballR + hop, wz(by));
    }
    if (b.state !== 'net') gl.net.scale.y = 1;
    // The meters for controller players.
    [0, 1].forEach(function (slot) {
      const p = pads[slot];
      const m = els.meters[slot];
      m.classList.toggle('hidden', !p || !p.charging);
      if (p && p.charging) m.querySelector('span').style.width = Math.round(powerOf(p) * 100) + '%';
    });
    gl.hd.render();
  }

  function resize() {
    if (!gl || !els) return;
    const r = els.arena.getBoundingClientRect();
    const W = Math.max(1, Math.floor(r.width));
    const H = Math.max(1, Math.floor(r.height));
    gl.renderer.setSize(W, H);
    gl.hd.setSize(W, H);
    gl.camera.aspect = W / H;
    // Narrow screens: pull back so the whole court stays in shot.
    const k = Math.max(1, 1.7 / (W / H));
    gl.camera.position.set(0, 6.4 * k, 11 * k);
    gl.camera.lookAt(0, 1.3, -1.6);
    gl.camera.updateProjectionMatrix();
  }

  // ---- the scoreboard ----

  function render(v) {
    view = v;
    viewAt = performance.now();
    if (!els) return;
    tryGl();
    const hasBall = v.ball.state === 'held' ? v.ball.owner : null;
    const key = JSON.stringify([v.phase, v.scores, v.countdown, v.winner, v.shotClock, hasBall, v.cleared, v.lastShot, v.lastEvent && v.lastEvent.n]);
    if (key === hudKey) return;
    hudKey = key;
    const side = function (slot) {
      return '<div class="bb-side p' + (slot + 1) + (hasBall === slot ? ' has' : '') + '"><div class="who">' + nameOf(v, slot) + (hasBall === slot ? ' 🏀' : '') + '</div><div class="pts">' + v.scores[slot] + '</div></div>';
    };
    els.hud.innerHTML = side(0) +
      '<div class="bb-mid"><div class="clock' + (v.shotClock !== null && v.shotClock <= 3 ? ' low' : '') + '">' + (v.shotClock === null ? '–' : v.shotClock) + '</div><div class="muted">first to ' + v.winScore + '</div></div>' +
      side(1);
    let say = '';
    if (v.phase === 'countdown') say = (v.countdown > 0 ? 'Check ball… ' : '') + nameOf(v, v.ball.owner) + '\'s ball';
    else if (v.phase === 'scored' && v.lastShot) say = '<span class="bb-big">+' + v.lastShot.pts + '</span> ' + nameOf(v, v.lastShot.by);
    else if (v.phase === 'over') say = '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins! 🏆</span> <small class="muted">Rematch from a phone or with A</small>';
    else if (v.phase === 'play' && hasBall !== null && !v.cleared) say = nameOf(v, hasBall) + ': take it back past the arc';
    els.say.innerHTML = say;
    if (v.lastEvent && v.lastEvent.n !== toastN) {
      const first = toastN === -1;
      toastN = v.lastEvent.n;
      if (!first) toast(v.lastEvent.kind === 'block' ? 'BLOCKED! 🖐️' : v.lastEvent.kind === 'steal' ? 'STOLEN! 💨' : 'Shot clock! ⏱️', v.lastEvent.by);
    }
  }

  function toast(text, slot) {
    const t = document.createElement('div');
    t.className = 'bb-toast p' + (slot + 1) + '-text';
    t.textContent = text;
    els.arena.appendChild(t);
    setTimeout(function () { t.remove(); }, 1400);
  }

  // ---- controllers ----

  function powerOf(p) {
    const u = ((performance.now() - p.t0) / METER_MS) % 2;
    return Math.round((u <= 1 ? u : 2 - u) * 1000) / 1000;
  }

  function axis(v) {
    return Math.abs(v) < DEADZONE ? 0 : Math.round(v * 20) / 20;
  }

  function padPoll(raw, v, slot) {
    if (!pads[slot]) pads[slot] = { charging: false, t0: 0, armed: false };
    const p = pads[slot];
    const held = raw.held.indexOf('A') !== -1 || raw.held.indexOf('RT') !== -1;
    if (!held) p.armed = true;
    const mine = v.phase === 'play' && v.ball.state === 'held' && v.ball.owner === slot && v.cleared;
    if (mine && held && p.armed && !p.charging) {
      p.charging = true;
      p.t0 = performance.now();
    }
    if (p.charging && (!held || !mine)) {
      p.charging = false;
      if (mine) {
        p.armed = false;
        return { type: 'shoot', power: powerOf(p) };
      }
    }
    if (v.phase === 'over') return null;
    // The court's far end is up the screen: stick up runs towards the basket.
    return { type: 'move', x: axis(raw.stick.x), y: axis(raw.stick.y) };
  }

  Ark.register('host', 'basketball', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      const out = [];
      if (v.phase === 'play' && prev.phase === 'countdown') out.push('go');
      if (v.ball.state === 'air' && prev.ball.state !== 'air') out.push('whoosh');
      if (v.phase === 'scored' && prev.phase !== 'scored') out.push('point');
      if (prev.ball.state === 'air' && v.ball.state === 'loose' && v.lastShot && !v.lastShot.blocked) out.push('knock');
      if (v.lastEvent && (!prev.lastEvent || prev.lastEvent.n !== v.lastEvent.n)) out.push(v.lastEvent.kind === 'clock' ? 'wrong' : 'crash');
      return out;
    },
    padHint: 'Stick moves · with the ball: hold A for the meter, let go near the top to shoot · without it: A jumps (block or steal)',
    padPoll: padPoll,
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.ball.state === 'held' && v.ball.owner === slot) return null;
      return btn === 'A' || btn === 'B' || btn === 'X' ? { type: 'jump' } : null;
    },
    mount: function (el) {
      const css = getComputedStyle(document.documentElement);
      colors = [css.getPropertyValue('--p1').trim() || '#22d3ee', css.getPropertyValue('--p2').trim() || '#f472b6'];
      root = document.createElement('div');
      root.className = 'bb-host';
      root.innerHTML = '<div class="bb-hud"></div><div class="bb-arena"><div class="bb-say"></div><div class="bb-meter hidden m0"><span></span></div><div class="bb-meter hidden m1"><span></span></div><div class="bb-err hidden"></div></div>';
      el.appendChild(root);
      els = { arena: root.querySelector('.bb-arena'), hud: root.querySelector('.bb-hud'), say: root.querySelector('.bb-say'), err: root.querySelector('.bb-err'), meters: [root.querySelector('.m0'), root.querySelector('.m1')] };
      const mounted = root;
      loadThree().then(function () {
        if (root === mounted) tryGl();
      }).catch(function () {
        if (!els) return;
        els.err.textContent = 'Couldn\'t load the 3D engine.';
        els.err.classList.remove('hidden');
      });
      if (window.ResizeObserver) {
        fit = new ResizeObserver(resize);
        fit.observe(els.arena);
      } else window.addEventListener('resize', resize);
      if (view) render(view);
      raf = requestAnimationFrame(frame);
    },
    update: render,
    unmount: function () {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      if (fit) fit.disconnect();
      fit = null;
      if (gl) {
        gl.scene.traverse(function (o) {
          if (o.geometry) o.geometry.dispose();
          if (o.material && o.material.map) o.material.map.dispose();
          if (o.material) o.material.dispose();
        });
        if (gl.hd) gl.hd.dispose();
        gl.renderer.dispose();
        if (gl.renderer.forceContextLoss) gl.renderer.forceContextLoss();
      }
      gl = null;
      root = els = view = null;
      hudKey = '';
      glFailed = false;
      lastFrame = 0;
      toastN = -1;
      Object.keys(pads).forEach(function (k) { delete pads[k]; });
    },
  });
})();
