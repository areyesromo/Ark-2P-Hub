// Ramp Roll on the TV, in 3D with three.js: two lanes side by side, each rising to its target board
// (the rings round the 50 cup, the 100 pockets in the top corners). A roll plays back from the
// view: up the lane, a hop over the bump, onto the board where the server says it lands, and down
// its hole. The score card for each lane sits over it. Controllers roll from here: the stick aims,
// hold A for the power meter, let go to roll.
(function () {
  Ark.loadCss('/games/ramp-roll/style.css');
  const esc = Ark.escapeHtml;
  const METER_MS = 1300;
  const DEADZONE = 0.2;
  const LANE_X = [-0.62, 0.62];
  const LANE = { len: 2.3, rise: 0.32, width: 0.78 };
  const TILT = (42 * Math.PI) / 180; // the board leans back this much from upright
  const BOARD_LEN = 1.15; // metres up the board, bottom lip to top
  const BALL_R = 0.045;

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
  const pads = {}; // controller players: slot -> { aim, charging, t0, armed }

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  // ---- where things are ----

  /** A point on a lane's target board, from board units (x across -0.5..0.5, y up it 0..1). */
  function boardPoint(slot, bx, by, lift) {
    const base = { y: LANE.rise + 0.06, z: -LANE.len - 0.08 };
    const up = by * BOARD_LEN;
    const n = lift || 0; // (off the board's face, towards you)
    return new THREE.Vector3(LANE_X[slot] + bx * LANE.width, base.y + up * Math.cos(TILT) + n * Math.sin(TILT), base.z - up * Math.sin(TILT) + n * Math.cos(TILT));
  }

  /** A point on the lane, `u` of the way up it (0 your end), `x` across. */
  function lanePoint(slot, u, x) {
    return new THREE.Vector3(LANE_X[slot] + x, u * LANE.rise + BALL_R, -u * LANE.len);
  }

  const ease = function (u) { return u * (2 - u); };

  /** Where a roll's ball is, `ms` after it was rolled (null once it's gone down its hole). */
  function ballAt(slot, r, ms) {
    const u = ms / view.timing.rollMs;
    if (u >= 1) return null;
    const bx = r.x === null ? 0 : Math.max(-0.5, Math.min(0.5, r.x));
    const endX = bx * LANE.width * 0.7;
    if (r.x === null) {
      // Not enough: up the lane a way and back down.
      const k = u < 0.5 ? ease(u / 0.5) * 0.6 : 0.6 * (1 - ease((u - 0.5) / 0.5));
      return lanePoint(slot, k, endX * k);
    }
    if (u < 0.5) {
      const k = ease(u / 0.5);
      return lanePoint(slot, k, endX * k);
    }
    const by = Math.min(1.05, Math.max(0, r.y));
    const hit = boardPoint(slot, bx, by, BALL_R);
    if (u < 0.78) {
      // The hop: from the bump at the lane's end to where it lands, up and over.
      const k = (u - 0.5) / 0.28;
      const from = lanePoint(slot, 1, endX);
      const p = from.clone().lerp(hit, k);
      p.y += Math.sin(Math.PI * k) * 0.25;
      return p;
    }
    // Down its hole (off the top: it drops from the net to the 10 at the bottom).
    const k = (u - 0.78) / 0.22;
    if (r.y > 1 || Math.abs(r.x) > 0.5) return boardPoint(slot, bx * (1 - k), by * (1 - k), BALL_R);
    return boardPoint(slot, bx, by, BALL_R * (1 - k * 3));
  }

  // ---- the scene ----

  function mat(color, opts) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.6 }, opts || {}));
  }

  function woodTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#c08a4f';
    g.fillRect(0, 0, 64, 512);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? 'rgba(120,70,30,0.18)' : 'rgba(255,230,190,0.12)';
      g.fillRect(i * 8, 0, 8, 512);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function buildLane(scene, slot) {
    const x = LANE_X[slot];
    const slope = Math.atan2(LANE.rise, LANE.len);
    const len = Math.hypot(LANE.rise, LANE.len);
    const lane = new THREE.Mesh(new THREE.BoxGeometry(LANE.width, 0.04, len), new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.35 }));
    lane.position.set(x, LANE.rise / 2 - 0.02, -LANE.len / 2);
    lane.rotation.x = slope;
    lane.receiveShadow = true;
    scene.add(lane);
    // The side rails (in the player's colour) and the bump at the top.
    [-1, 1].forEach(function (side) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, len + 0.3), mat(colors[slot], { roughness: 0.4 }));
      rail.position.set(x + side * (LANE.width / 2 + 0.025), LANE.rise / 2 + 0.05, -LANE.len / 2);
      rail.rotation.x = slope;
      rail.castShadow = true;
      scene.add(rail);
    });
    const bump = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, LANE.width, 16, 1, false, 0, Math.PI), mat(0x8b5a2b));
    bump.rotation.z = Math.PI / 2;
    bump.rotation.y = Math.PI;
    bump.position.set(x, LANE.rise, -LANE.len);
    scene.add(bump);

    // The target board, leaning back, with its rings, the cup and the pockets.
    const board = new THREE.Group();
    const face = new THREE.Mesh(new THREE.BoxGeometry(LANE.width + 0.1, BOARD_LEN + 0.2, 0.04), mat(0x1f2937, { roughness: 0.8 }));
    face.position.copy(boardPoint(slot, 0, 0.5, -0.03));
    face.rotation.x = -TILT;
    face.receiveShadow = true;
    board.add(face);
    const v = view;
    const ringCols = [0xfacc15, 0xf97316, 0xef4444, 0xa855f7, 0x3b82f6];
    v.rings.forEach(function (rr, i) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rr[0] * LANE.width, 0.012, 8, 48), mat(ringCols[i], { roughness: 0.35, metalness: 0.2 }));
      ring.position.copy(boardPoint(slot, v.board.centre[0], v.board.centre[1], 0.01));
      ring.rotation.x = -TILT;
      ring.castShadow = true;
      board.add(ring);
    });
    const hole = function (bx, by, r, rim) {
      const h = new THREE.Mesh(new THREE.CircleGeometry(r * LANE.width, 32), new THREE.MeshBasicMaterial({ color: 0x020617 }));
      h.position.copy(boardPoint(slot, bx, by, 0.002));
      h.rotation.x = -TILT;
      board.add(h);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * LANE.width, 0.01, 8, 32), mat(rim, { roughness: 0.3, metalness: 0.5, emissive: rim, emissiveIntensity: 0.25 }));
      ring.position.copy(h.position);
      ring.rotation.copy(h.rotation);
      board.add(ring);
    };
    hole(v.board.centre[0], v.board.centre[1], v.rings[0][0] * 0.75, 0xfacc15);
    v.pockets.forEach(function (p) { hole(p[0], p[1], v.pocketR, 0xfde047); });
    // The 10 trough along the bottom and the back net's frame.
    const trough = new THREE.Mesh(new THREE.BoxGeometry(LANE.width, 0.05, 0.12), mat(0x334155));
    trough.position.copy(boardPoint(slot, 0, 0.03, 0.03));
    board.add(trough);
    const net = new THREE.Mesh(new THREE.BoxGeometry(LANE.width + 0.14, 0.5, 0.02), new THREE.MeshStandardMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.25 }));
    net.position.copy(boardPoint(slot, 0, 1.15, 0.15));
    board.add(net);
    scene.add(board);

    const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), mat(0xf5f5f4, { roughness: 0.25 }));
    ball.castShadow = true;
    ball.visible = false;
    scene.add(ball);
    return { ball: ball };
  }

  function setupGl() {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x0b0f19);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    els.arena.insertBefore(renderer.domElement, els.arena.firstChild);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0b0f19, 8, 16);
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 40);
    camera.position.set(0, 1.2, 0.75);
    camera.lookAt(0, 0.72, -2.45);
    scene.add(new THREE.HemisphereLight(0xfff7ed, 0x1f2937, 0.8));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(1.5, 4, 1);
    sun.target.position.set(0, 0.4, -2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -2.5; sc.right = 2.5; sc.top = 3; sc.bottom = -3; sc.near = 0.5; sc.far = 12;
    scene.add(sun, sun.target);
    [-1, 1].forEach(function (s) {
      const l = new THREE.PointLight(0xfde68a, 3, 4, 1.5);
      l.position.set(s * 0.62, 1.7, -2.4);
      scene.add(l);
    });
    // The floor and the arcade's back wall.
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), mat(0x1e1b4b, { roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    floor.receiveShadow = true;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(12, 5), mat(0x312e81, { roughness: 0.9 }));
    wall.position.set(0, 2.5, -5);
    scene.add(floor, wall);
    gl = { renderer: renderer, scene: scene, camera: camera, lanes: [buildLane(scene, 0), buildLane(scene, 1)] };
  }

  /** The scene, once the 3D engine and the first view (the board's sizes) are both here. */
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

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!gl || !view) return;
    const now = view.now + (performance.now() - viewAt);
    [0, 1].forEach(function (slot) {
      const rolls = view.rolls[slot];
      const r = rolls[rolls.length - 1];
      const p = r ? ballAt(slot, r, now - r.at) : null;
      const ball = gl.lanes[slot].ball;
      ball.visible = !!p;
      if (p) ball.position.copy(p);
      // Waiting to roll: a ball sits at your end (where the controller's aim points it).
      if (!p && view.phase === 'play' && rolls.length < view.ballsEach && now >= view.readyAt[slot]) {
        ball.visible = true;
        const aim = pads[slot] ? pads[slot].aim : 0;
        ball.position.copy(lanePoint(slot, 0, aim * 0.15));
      }
    });
    if (els.meters) {
      [0, 1].forEach(function (slot) {
        const p = pads[slot];
        const m = els.meters[slot];
        m.classList.toggle('hidden', !p || !p.charging);
        if (p && p.charging) m.querySelector('span').style.width = Math.round(powerOf(p) * 100) + '%';
      });
    }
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
    gl.camera.updateProjectionMatrix();
  }

  // ---- the cards over the lanes ----

  function render(v) {
    view = v;
    viewAt = performance.now();
    if (!els) return;
    tryGl();
    const key = JSON.stringify([v.phase, v.totals, v.rolls.map(function (l) { return l.map(function (r) { return r.pts; }); }), v.winner]);
    if (key === hudKey) return;
    hudKey = key;
    els.hud.innerHTML = [0, 1].map(function (slot) {
      const rolls = v.rolls[slot];
      let balls = '';
      for (let i = 0; i < v.ballsEach; i++) {
        const r = rolls[i];
        balls += '<span class="' + (!r ? 'left' : r.pts === null ? 'going' : r.pts >= 50 ? 'big' : '') + '">' + (r && r.pts !== null ? r.pts : '') + '</span>';
      }
      return '<div class="rr-card p' + (slot + 1) + (v.winner === slot ? ' won' : '') + '"><div class="who">' + nameOf(v, slot) + '</div><div class="tot">' + v.totals[slot] + '</div><div class="balls">' + balls + '</div></div>';
    }).join('');
    let say = '';
    if (v.phase === 'countdown') say = 'Swipe up on your phone to roll · ' + v.ballsEach + ' balls each';
    if (v.phase === 'over') say = v.winner === null ? '<span class="ark-result draw">A draw!</span>' : '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins! 🏆</span> <small class="muted">Rematch from a phone or with A</small>';
    els.say.innerHTML = say;
  }

  // ---- controllers ----

  function powerOf(p) {
    const u = ((performance.now() - p.t0) / METER_MS) % 2;
    return Math.round((u <= 1 ? u : 2 - u) * 1000) / 1000;
  }

  function padPoll(raw, v, slot) {
    if (!pads[slot]) pads[slot] = { aim: 0, charging: false, t0: 0, armed: false };
    const p = pads[slot];
    const held = raw.held.indexOf('A') !== -1 || raw.held.indexOf('RT') !== -1;
    if (!held) p.armed = true;
    const sx = Math.abs(raw.stick.x) < DEADZONE ? 0 : raw.stick.x;
    const lr = raw.held.indexOf('LEFT') !== -1 ? -1 : raw.held.indexOf('RIGHT') !== -1 ? 1 : sx;
    p.aim = Math.max(-1, Math.min(1, p.aim + lr * 0.012));
    const now = v.now + (performance.now() - viewAt);
    if (v.phase !== 'play' || v.rolls[slot].length >= v.ballsEach || now < v.readyAt[slot] || !p.armed) {
      p.charging = false;
      return null;
    }
    if (held) {
      if (!p.charging) {
        p.charging = true;
        p.t0 = performance.now();
      }
      return null;
    }
    if (!p.charging) return null;
    p.charging = false;
    return { type: 'roll', aim: Math.round(p.aim * 1000) / 1000, power: powerOf(p) };
  }

  Ark.register('host', 'ramp-roll', {
    sounds: function (prev, v) {
      const out = [];
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'play' && prev.phase === 'countdown') out.push('go');
      [0, 1].forEach(function (s) {
        if (v.rolls[s].length > prev.rolls[s].length) out.push('whoosh');
        v.rolls[s].forEach(function (r, i) {
          const q = prev.rolls[s][i];
          if (q && q.pts === null && r.pts !== null) out.push(r.pts >= 100 ? 'fanfare' : r.pts >= 40 ? 'point' : r.pts === 0 ? 'wrong' : 'drop');
        });
      });
      return out;
    },
    padHint: 'Stick ←→ aims · hold A for power, let go to roll · A: rematch at the end',
    padPoll: padPoll,
    pad: function (btn, v) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      return null;
    },
    mount: function (el) {
      const css = getComputedStyle(document.documentElement);
      colors = [css.getPropertyValue('--p1').trim() || '#22d3ee', css.getPropertyValue('--p2').trim() || '#f472b6'];
      root = document.createElement('div');
      root.className = 'rr-host';
      root.innerHTML = '<div class="rr-arena"><div class="rr-hud"></div><div class="rr-meter hidden m0"><span></span></div><div class="rr-meter hidden m1"><span></span></div><div class="rr-say"></div><div class="rr-err hidden"></div></div>';
      el.appendChild(root);
      els = { arena: root.querySelector('.rr-arena'), hud: root.querySelector('.rr-hud'), say: root.querySelector('.rr-say'), err: root.querySelector('.rr-err'), meters: [root.querySelector('.m0'), root.querySelector('.m1')] };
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
      Object.keys(pads).forEach(function (k) { delete pads[k]; });
    },
  });
})();
