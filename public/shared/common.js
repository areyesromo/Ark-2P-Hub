// Small helpers shared by the TV page, the phone page and the game renderers.
// Kept to plain ES2017 so it runs on older smart-TV browsers.
(function () {
  const renderers = { host: {}, player: {} };
  const loading = {};

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Game renderers register themselves from /games/<id>/<kind>.js:
   *
   *   Ark.register('player', 'reaction-duel', {
   *     mount(el, api) { ... },   // build the DOM once
   *     update(view) { ... },     // called with every new view from the server
   *     unmount() { ... },        // optional cleanup
   *     zoomable(view) { ... },   // optional, phones: true on menu screens the game draws itself
   *   });                         // (its own setup), so pinch zoom stays on there
   *
   * The renderer may also be a promise of one (e.g. another game's renderer, loaded first).
   */
  function register(kind, gameId, renderer) {
    renderers[kind][gameId] = renderer;
  }

  /** Load a game's renderer script on demand. Resolves to the renderer. */
  function loadRenderer(kind, gameId) {
    if (renderers[kind][gameId]) return Promise.resolve(renderers[kind][gameId]);
    const key = kind + ':' + gameId;
    if (!loading[key]) {
      loading[key] = new Promise(function (resolve, reject) {
        const s = document.createElement('script');
        s.src = '/games/' + encodeURIComponent(gameId) + '/' + kind + '.js';
        s.onload = function () {
          if (renderers[kind][gameId]) resolve(renderers[kind][gameId]);
          else reject(new Error('Renderer did not register: ' + key));
        };
        s.onerror = function () {
          delete loading[key];
          reject(new Error('Could not load ' + s.src));
        };
        document.head.appendChild(s);
      });
    }
    return loading[key];
  }

  /** Load a helper script once (e.g. drawing code shared by a game's TV and phone renderers). */
  const scripts = {};
  function loadScript(src) {
    if (!scripts[src]) {
      scripts[src] = new Promise(function (resolve, reject) {
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = function () {
          delete scripts[src];
          reject(new Error('Could not load ' + src));
        };
        document.head.appendChild(s);
      });
    }
    return scripts[src];
  }

  /** Add a game's stylesheet once. */
  function loadCss(href) {
    if (document.querySelector('link[data-ark-css="' + href + '"]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute('data-ark-css', href);
    document.head.appendChild(link);
  }

  /** Scoreboard markup used by game screens on the TV. */
  function scoreboardHtml(players, scores, winScore, round) {
    function side(slot) {
      let pips = '';
      for (let i = 0; i < winScore; i++) {
        pips += '<span class="pip' + (i < scores[slot] ? ' on' : '') + '"></span>';
      }
      return (
        '<div class="side p' + (slot + 1) + '-text' + (slot === 1 ? ' right' : '') + '">' +
        '<span class="name">' + escapeHtml(players[slot].name) + '</span>' +
        '<span class="pips">' + pips + '</span>' +
        '</div>'
      );
    }
    return (
      '<div class="scoreboard">' + side(0) +
      (round ? '<span class="round">Round ' + round + '</span>' : '') +
      side(1) + '</div>'
    );
  }

  /**
   * One-line head-to-head record between the two seated players, from the
   * room state (state.h2h, oriented player 1 vs player 2). Empty when not
   * both seats are taken.
   */
  function h2hHtml(players, h) {
    if (!h || !players[0] || !players[1]) return '';
    const a = '<span class="p1-text">' + escapeHtml(players[0].name) + '</span>';
    const b = '<span class="p2-text">' + escapeHtml(players[1].name) + '</span>';
    if (!h.played && !h.team.played) return '🏆 First time ' + a + ' and ' + b + ' have played here. Good luck!';
    const parts = [];
    if (h.played) {
      parts.push('🏆 ' + a + ' <strong>' + h.wins[0] + ' – ' + h.wins[1] + '</strong> ' + b +
        (h.draws ? ' <span class="muted">(' + h.draws + ' draw' + (h.draws === 1 ? '' : 's') + ')</span>' : ''));
      const last = h.recent[0];
      if (last) {
        const who = last.winner === null ? 'draw' : (last.winner === 0 ? a : b) + ' won';
        parts.push('<span class="muted">last: ' + escapeHtml(last.name) + ', ' + who + (last.scores ? ' ' + last.scores.join('–') : '') + '</span>');
      }
    }
    if (h.titles && (h.titles[0] || h.titles[1])) parts.push('🏆 tournaments ' + a + ' <strong>' + h.titles[0] + ' – ' + h.titles[1] + '</strong> ' + b);
    if (h.cups && (h.cups[0] || h.cups[1])) parts.push('🏅 kart cups ' + a + ' <strong>' + h.cups[0] + ' – ' + h.cups[1] + '</strong> ' + b);
    if (h.team.played) parts.push('🎨 ' + h.team.stars + '⭐ together');
    return parts.join(' · ');
  }

  /**
   * The tournament (best of N games, see server/tournament.js) from the room
   * state. opts.controls adds the length buttons and "start over"
   * (data-tourney="0|3|5|7|reset"); opts.compact is the one-line version for
   * the TV during a game. Empty when it's off and there are no controls.
   */
  function tournamentHtml(players, t, opts) {
    opts = opts || {};
    if (!t || (!t.bestOf && !opts.controls)) return '';
    const name = function (slot) {
      return '<span class="p' + (slot + 1) + '-text">' + escapeHtml(players[slot] ? players[slot].name : 'Player ' + (slot + 1)) + '</span>';
    };
    const pips = function (slot) {
      let html = '';
      for (let i = 0; i < t.target; i++) html += '<i class="pip' + (i < t.wins[slot] ? ' p' + (slot + 1) : '') + '"></i>';
      return '<span class="pips">' + html + '</span>';
    };
    const score = t.bestOf
      ? '<div class="t-score">' + name(0) + ' ' + pips(0) + ' <strong>' + t.wins[0] + ' – ' + t.wins[1] + '</strong> ' + pips(1) + ' ' + name(1) + '</div>'
      : '';
    const champ = t.champion === 0 || t.champion === 1
      ? '<div class="t-champ">🏆 ' + name(t.champion) + ' wins the tournament ' + t.wins[t.champion] + '–' + t.wins[1 - t.champion] + '!</div>'
      : '';
    const head = '<div class="t-head">🏆 Tournament' + (t.bestOf
      ? ' <span class="muted">best of ' + t.bestOf + ' games · first to ' + t.target + (champ ? ' · the next game starts a new one' : '') + '</span>'
      : ' <span class="muted">· a series across games, off for now</span>') + '</div>';
    if (opts.compact) return '<div class="ark-tourney compact">' + (champ || score) + '</div>';
    let html = head;
    if (opts.controls) {
      html += '<div class="t-lengths">' + (t.lengths || [0, 3, 5, 7]).map(function (n) {
        return '<button class="ghost' + (n === t.bestOf ? ' on' : '') + '" data-tourney="' + n + '">' + (n ? 'Best of ' + n : 'Off') + '</button>';
      }).join('') + '</div>';
    }
    html += champ + score;
    if (t.games && t.games.length) {
      html += '<div class="t-games">' + t.games.map(function (g) {
        return '<span class="chip' + (g.winner === null ? '' : ' p' + (g.winner + 1)) + '">' + escapeHtml(g.game) + ' · ' +
          (g.winner === null ? 'draw' : escapeHtml(players[g.winner] ? players[g.winner].name : 'P' + (g.winner + 1))) + '</span>';
      }).join('') + '</div>';
      if (opts.controls) html += '<button class="ghost t-reset" data-tourney="reset">↺ Start over</button>';
    }
    return '<div class="ark-tourney' + (t.bestOf ? ' on' : '') + '">' + html + '</div>';
  }

  /** Clicks on tournament controls (see tournamentHtml) -> the lobby:tournament event. */
  function bindTournament(el, socket) {
    el.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-tourney]');
      if (!btn) return;
      const v = btn.getAttribute('data-tourney');
      socket.emit('lobby:tournament', v === 'reset' ? { reset: true } : { bestOf: Number(v) });
    });
  }

  // ---- setup screens (match settings picked before a game starts) ----
  // A game's views carry `settings` ({ key: value }) and `options`
  // ({ key: [values] }, see server/games/options.js). rows describes how to
  // show them: [{ key, title, fmt(value) -> label }].

  /** Each option's values, smallest first. */
  function setupChoices(v, key) {
    return v.options[key].slice().sort(function (a, b) { return a - b; });
  }

  /**
   * The settings as rows of buttons (phones tap them: data-key / data-value).
   * focus: { key: 'p1 p2' } outlines the rows controller players are on (TV).
   */
  function setupHtml(v, rows, focus) {
    return '<div class="ark-setup">' + rows.map(function (row) {
      const f = focus && focus[row.key] ? ' focus ' + focus[row.key] : '';
      return '<div class="row' + f + '"><div class="title">' + row.title + '</div><div class="seg">' +
        setupChoices(v, row.key).map(function (value) {
          const on = v.settings[row.key] === value;
          // A choice still to be earned (a solo game's look or level): shown, with how to get it.
          const why = lockedWhy(v, row.key, value);
          if (why) return '<button type="button" class="opt locked" disabled>🔒 ' + row.fmt(value) + '<span class="why">' + escapeHtml(why) + '</span></button>';
          return '<button type="button" class="opt' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-key="' + row.key + '" data-value="' + value + '">' +
            row.fmt(value) + '</button>';
        }).join('') + '</div></div>';
    }).join('') + '</div>';
  }

  /** Why a setup choice is locked ("Eat 10 to unlock"), or null when it's open (views' locked: { key: { value: why } }). */
  function lockedWhy(v, key, value) {
    const l = v.locked && v.locked[key];
    return l && Object.prototype.hasOwnProperty.call(l, value) ? l[value] : null;
  }

  /** One line summing the settings up, e.g. "5×5 · 2 min · Best of 3". */
  function setupSummary(v, rows) {
    return rows.map(function (row) { return row.fmt(v.settings[row.key]); }).join(' · ');
  }

  /**
   * A controller on the setup screen: ↑↓ picks a row (state.row, kept by the
   * renderer per player), ←→ changes it, A / Start begins. Returns the input
   * to send, or null (call render again if state.row changed).
   */
  function setupPad(btn, v, rows, state) {
    if (btn === 'A' || btn === 'START') return { type: 'go' };
    if (btn === 'UP' || btn === 'DOWN') {
      state.row = ((state.row || 0) + (btn === 'UP' ? -1 : 1) + rows.length) % rows.length;
      return null;
    }
    if (btn === 'LEFT' || btn === 'RIGHT') {
      const key = rows[state.row || 0].key;
      // Locked choices are shown but stepped over.
      const list = setupChoices(v, key).filter(function (value) { return value === v.settings[key] || !lockedWhy(v, key, value); });
      // Wraps round, so the far end of a long list is one press away.
      const i = (list.indexOf(v.settings[key]) + (btn === 'LEFT' ? -1 : 1) + list.length) % list.length;
      return { type: 'setting', key: key, value: list[i] };
    }
    return null;
  }

  /** The focus map for setupHtml from controller players' rows: pads = { slot: { row } }. */
  function setupFocus(v, rows, pads) {
    const focus = {};
    [0, 1].forEach(function (slot) {
      if (!v.players[slot].local || v.players[slot].bot) return; // (the computer has no cursor)
      const key = rows[(pads[slot] && pads[slot].row) || 0].key;
      focus[key] = (focus[key] ? focus[key] + ' ' : '') + 'p' + (slot + 1);
    });
    return focus;
  }

  /**
   * The hub's own setup screen, for games wrapped with withSetup on the server
   * (their views carry hubSetup: { rows, settings, options }).
   */
  function isHubSetup(v) {
    return Boolean(v && v.hubSetup && v.phase === 'setup');
  }

  /** hubSetup's rows ({ key, title, labels }) as setupHtml rows, plus a view-like object for it. */
  function hubSetupParts(v) {
    const h = v.hubSetup;
    return {
      rows: h.rows.map(function (r) { return { key: r.key, title: escapeHtml(r.title), fmt: function (value) { return escapeHtml(r.labels[value] || String(value)); } }; }),
      view: { settings: h.settings, options: h.options, locked: h.locked || {}, players: v.players },
    };
  }

  /** Phones: send a setting when one of setupHtml's buttons inside `el` is tapped. */
  function bindSetup(el, api) {
    el.addEventListener('click', function (e) {
      const btn = e.target.closest && e.target.closest('.ark-setup .opt');
      if (!btn || btn.classList.contains('locked')) return;
      // Numbers go as numbers; word choices ('fast', '3d') as they are.
      const raw = btn.getAttribute('data-value');
      api.send({ type: 'setting', key: btn.getAttribute('data-key'), value: raw !== '' && !isNaN(raw) ? Number(raw) : raw });
      if (api.vibrate) api.vibrate(8);
    });
  }

  // ---- solo games (the lobby's 1 player mode, see server/solo/) -----------------

  /** The solo games' lobby groups. */
  const SOLO_GROUPS = {
    arcade: '🕹️ Arcade <span>Solo · real time: quick hands</span>',
    puzzle: '🧩 Puzzle <span>Solo · think it through, at your own pace</span>',
    brain: '🧠 Brain <span>Solo · memory and reflexes</span>',
  };

  /** A duration in ms as m:ss.s (or s.s s under a minute). */
  function clock(ms) {
    const tenths = Math.floor(Math.max(0, ms) / 100);
    const s = Math.floor(tenths / 10);
    const m = Math.floor(s / 60);
    const rest = (s % 60) + '.' + (tenths % 10);
    return m ? m + ':' + (s % 60 < 10 ? '0' : '') + rest : rest + ' s';
  }

  /** A solo score as the game counts it: unit is 'pts', 'ms', 'time', 'tries', 'moves', 'pegs' or 'm'. */
  function formatScore(score, unit) {
    if (score === null || score === undefined) return '–';
    if (unit === 'ms') return Math.round(score) + ' ms';
    if (unit === 'time') return clock(score);
    if (unit === 'tries') return score + (score === 1 ? ' try' : ' tries');
    if (unit === 'moves') return score + (score === 1 ? ' move' : ' moves');
    if (unit === 'pegs') return score + (score === 1 ? ' peg' : ' pegs');
    if (unit === 'm') return Math.round(score).toLocaleString('en-US') + ' m';
    return Math.round(score).toLocaleString('en-US');
  }

  /** How a solo run went (its view's record, from the room): a new best, the best to beat, its rank. */
  function recordHtml(view, unit) {
    const r = view && view.record;
    if (!r) return '';
    if (r.zero) return 'No points this time. Have another go!';
    if (r.score === null) return '<span class="muted">This run doesn\'t count for the scores.</span>' + (view.best !== null && view.best !== undefined ? ' · Best <strong>' + formatScore(view.best, unit) + '</strong>' : '');
    const rank = r.rank === 1 ? '🥇 The best on this hub!' : '#' + r.rank + ' on this hub';
    if (r.newBest) return '<span class="new-best">🎉 New best!</span>' + (r.best !== null ? ' <span class="muted">(was ' + formatScore(r.best, unit) + ')</span>' : '') + ' · ' + rank;
    return 'Your best <strong>' + formatScore(r.best, unit) + '</strong> · ' + rank;
  }

  /** A solo game's lobby card line: the best (and its variant), and the achievements got in it. */
  function bestLine(g) {
    const parts = [];
    if (g.best && g.best.score !== null && g.score) parts.push('🏅 ' + formatScore(g.best.score, g.score.unit) + (g.best.variant ? ' <span class="muted">· ' + escapeHtml(g.best.variant) + '</span>' : ''));
    if (g.achievements && g.achievements.got) parts.push('<span class="ach-count">⭐ ' + g.achievements.got + '/' + g.achievements.total + '</span>');
    return parts.join(' ');
  }

  /** The achievements a solo run unlocked, as cards for its end screen. */
  function unlockedHtml(record) {
    const list = (record && record.unlocked) || [];
    if (!list.length) return '';
    return '<div class="ark-unlocked">' + list.map(function (a, i) {
      return '<div class="ach" style="--i:' + i + '"><span class="icon">' + escapeHtml(a.icon) + '</span><span class="what"><strong>' + escapeHtml(a.name) + '</strong>' +
        '<span class="desc">' + escapeHtml(a.desc) + '</span></span><span class="tag">Achievement unlocked</span></div>';
    }).join('') + '</div>';
  }

  /**
   * The links across the top of the solo pages (<nav id="nav">): the other pages for the same
   * player, their trophies, and a way back (to the phone if that's where they came from).
   */
  function mountNav(current) {
    const nav = document.getElementById('nav');
    if (!nav) return;
    const name = new URLSearchParams(location.search).get('name') || '';
    const q = name ? '?name=' + encodeURIComponent(name) : '';
    const pages = [['me', '/solo/me/', '📊 My stats'], ['trophies', '/trophies/', '🏆 Trophies'], ['collection', '/solo/collection/', '🎁 Collection'], ['calendar', '/solo/calendar/', '📅 Calendar']];
    const back = /\/play\//.test(document.referrer) ? '/play/' : '/';
    nav.innerHTML = pages.filter(function (p) { return p[0] !== current; }).map(function (p) {
      return '<a class="btn ghost" href="' + p[1] + q + '">' + p[2] + '</a>';
    }).join('') + '<a class="btn ghost" id="back" href="' + back + '">← Back</a>';
  }

  /** The daily challenge's lobby card (the 1 player lobby): today's game, or how your go went. */
  function dailyCard(d) {
    const tagline = d.done
      ? 'Done for today' + (d.score !== null ? ': ' + formatScore(d.score, d.unit) : '') + '. A new one at midnight (UTC).'
      : 'Today: <strong>' + escapeHtml(d.name) + '</strong>. The same deal for everyone, one go a day.';
    return { id: 'daily', name: '📅 Daily challenge', tagline: tagline, done: d.done };
  }

  /**
   * The end of a solo run, the same for every solo game (TV and phone): the score, how it went
   * against the best, what it unlocked, and the game's own line (its renderer's overHtml).
   */
  function soloOverHtml(v, g, extra) {
    return '<div class="ro-game">' + escapeHtml(g.name) + (v.variant ? ' · ' + escapeHtml(v.variant) : '') + '</div>' +
      '<div class="ro-score">' + formatScore(v.score, g.score.unit) + '</div>' +
      '<div class="ro-record">' + recordHtml(v, g.score.unit) + '</div>' +
      unlockedHtml(v.record) +
      (extra ? '<div class="ro-extra">' + extra + '</div>' : '');
  }

  /**
   * Reload the page when the server comes back as a newer version (after an
   * update, e.g. the Pi's auto-update), so screens never run stale code.
   * onVersion(v) is called with /version's answer.
   */
  function watchVersion(socket, onVersion) {
    let loaded = null;
    const stamp = function (v) { return v.version + '|' + v.commit + '|' + v.built; };
    function check() {
      fetch('/version', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (v) {
        if (onVersion) onVersion(v);
        if (loaded === null) loaded = stamp(v);
        else if (stamp(v) !== loaded) location.reload();
      }).catch(function () { /* server still starting; the next connect checks again */ });
    }
    check();
    socket.on('connect', check);
    // A new look picked in Settings: swap the theme stylesheet (/theme.css), no reload needed.
    socket.on('hub:theme', function () {
      const link = document.getElementById('ark-theme');
      if (!link) return;
      link.onload = function () { document.dispatchEvent(new Event('ark:look')); }; // (the TV's picker follows it)
      link.href = '/theme.css?t=' + Date.now();
    });
  }

  /** A game's lobby labels: 📱 No TV needed (playable on the phones alone), 🤸 Motion (tilt or move to play). */
  function gameLabels(g) {
    return (g.handheld ? ' <em class="label handheld">📱 No TV needed</em>' : '') + (g.motion ? ' <em class="label motion">🤸 Motion</em>' : '') + (g.vsComputer ? ' <em class="label bot">🤖 Vs computer</em>' : '');
  }

  const BOT_LEVEL_NAMES = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

  /**
   * With the computer seated, a game it can't play is greyed out: its tag says why (it's planned:
   * Coming soon). Gives '' for a game it plays, or with no computer seated, or in 1 player mode
   * (the solo games are the person's: the computer just sits them out).
   */
  function botTag(state, g) {
    if (!botSeat(state) || state.mode === 'solo' || g.id === 'random' || g.folderCard || g.back || g.vsComputer) return '';
    return g.botSoon ? '<em class="tag soon">⏳ Coming soon</em>' : '<em class="tag">🧑 Needs a person</em>';
  }

  /**
   * With the computer seated, your practice against it on a game card: a tick for each level
   * you've beaten (the co-op games: your best stars with it as your teammate). '' otherwise.
   */
  function practiceTag(state, g) {
    if (!botSeat(state) || state.mode === 'solo' || !state.practice || !g.vsComputer) return '';
    const rec = state.practice[g.id];
    if (!rec) return '';
    const bits = Object.keys(BOT_LEVEL_NAMES).map(function (k) {
      const r = rec[k];
      if (!r) return k[0].toUpperCase() + '·';
      if (r.maxStars) return k[0].toUpperCase() + ' ' + (r.bestStars || 0) + '⭐';
      return k[0].toUpperCase() + (r.wins ? '✓' : '·');
    });
    const title = Object.keys(BOT_LEVEL_NAMES).map(function (k) {
      const r = rec[k];
      return BOT_LEVEL_NAMES[k] + ': ' + (!r ? 'not tried' : r.maxStars ? 'best ' + (r.bestStars || 0) + ' of ' + r.maxStars + ' stars' : r.wins + ' won of ' + r.played);
    }).join(', ');
    return '<em class="tag practice" title="Practice: ' + escapeHtml(title) + '">🤖 ' + bits.join(' ') + '</em>';
  }

  /**
   * While someone's playing over the internet (room state's `online`): which games play well that
   * way (everything's on the phone) and which are best in the same room (fast action, where a
   * moment's delay shows). '' otherwise.
   */
  function onlineTag(state, g) {
    if (!state || !state.online || !state.online.url || g.id === 'random') return '';
    if (g.fast) return ' <em class="tag online-slow" title="A moment\'s delay shows in fast games">🐢 Best in the same room</em>';
    if (g.handheld) return ' <em class="tag online-good" title="Everything\'s on the phone">🌍 Great online</em>';
    return '';
  }

  /**
   * New trophies (room state's `trophies`): a card that slides in for a few seconds. `slot`: only
   * that player's (a phone: `name` too, so a new player in the seat isn't shown the last one's), or
   * null for both (the TV). Each batch is shown once.
   */
  let trophySeen = null;
  function showTrophies(state, slot, name) {
    const news = state && state.trophies;
    if (!news || news.n === trophySeen) return;
    trophySeen = news.n;
    if (news.ageMs > 20000) return; // (a page reloaded since: old news)
    const list = news.list.filter(function (t) { return slot === null || slot === undefined || (t.slot === slot && (!name || t.player === name)); });
    if (!list.length) return;
    let card = document.querySelector('.trophy-card');
    if (!card) {
      card = document.createElement('div');
      card.className = 'trophy-card';
      document.body.appendChild(card);
    }
    card.innerHTML = '<div class="head">🏆 ' + (list.length > 1 ? 'Trophies' : 'Trophy') + ' unlocked!</div>' + list.map(function (t) {
      return '<div class="row"><span class="icon">' + t.icon + '</span><span><strong>' + escapeHtml(t.name) + '</strong>' +
        (slot === null || slot === undefined ? '<br><span class="who">' + escapeHtml(t.player) + '</span>' : '') + '</span></div>';
    }).join('');
    card.classList.remove('out');
    card.classList.add('in');
    clearTimeout(card.timer);
    card.timer = setTimeout(function () { card.classList.remove('in'); card.classList.add('out'); }, 4500 + 1200 * list.length);
  }

  /** The computer's seat, if it's playing: { slot, level }, or null. */
  function botSeat(state) {
    const p = state && state.players ? state.players.find(function (x) { return x && x.bot; }) : null;
    return p ? { slot: p.slot, level: p.bot } : null;
  }

  /** The level buttons for the computer (Easy, Normal, Hard), the one playing lit; leave: a ✕ to send it away. */
  function botLevelsHtml(level, leave) {
    return '<span class="bot-levels">' + Object.keys(BOT_LEVEL_NAMES).map(function (k) {
      return '<button class="ghost' + (k === level ? ' on' : '') + '" data-bot="' + k + '">' + BOT_LEVEL_NAMES[k] + '</button>';
    }).join('') + (leave ? '<button class="ghost" data-bot-leave title="Send the computer away">✕</button>' : '') + '</span>';
  }

  /** True when a controller (plugged into the TV) holds a seat: phone-only games are off then (not for the computer's seat). */
  function controllerSeated(state) {
    return Boolean(state && state.players && state.players.some(function (p) { return p && p.local && !p.bot; }));
  }

  // ---- the TV lobby's layout change (QR code panel on / off) ----

  const switching = new WeakMap(); // lobby -> the layout it's on its way to, while the panel fades out
  const reducedMotion = function () { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; };

  /**
   * Turn the lobby's `cls` layout on or off, animated: going on, `leaving`
   * (the QR panel) fades out to the left, then the `moving` blocks (the
   * players, the game list) glide from where they were to their new place:
   * a block that grows unfolds from its old size, a smaller one slides
   * across. Going off, the blocks glide back and the panel fades in.
   * No animation while the lobby is hidden, the first time, or for players
   * who ask their device for less motion.
   */
  /**
   * Up / down through a grid of cards as it looks on screen: the index of the
   * card above (dir -1) or below (dir 1) els[i], the nearest in the next row,
   * or i when there's none. Rows can be uneven (headings, short groups).
   */
  function stepVertical(els, i, dir) {
    const from = els[i] && els[i].getBoundingClientRect();
    if (!from) return i;
    const cx = from.left + from.width / 2;
    const cy = from.top + from.height / 2;
    let best = i;
    let bestScore = Infinity;
    for (let k = 0; k < els.length; k++) {
      const r = els[k].getBoundingClientRect();
      const dy = (r.top + r.height / 2 - cy) * dir;
      if (k === i || dy < from.height / 2) continue; // not in a row further that way
      // Nearer rows first, then the card most in line with this one.
      const score = dy + 3 * Math.abs(r.left + r.width / 2 - cx);
      if (score < bestScore) {
        bestScore = score;
        best = k;
      }
    }
    return best;
  }

  function lobbyLayout(lobby, cls, on, leaving, moving, animate) {
    const busy = switching.has(lobby);
    if (busy) switching.set(lobby, on);
    if (busy || lobby.classList.contains(cls) === on) return;
    if (!animate || reducedMotion() || !lobby.getClientRects().length || !leaving.animate) {
      lobby.classList.toggle(cls, on);
      return;
    }
    const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
    function glide(target) {
      const before = moving.map(function (el) { return el.getBoundingClientRect(); });
      lobby.classList.toggle(cls, target);
      moving.forEach(function (el, i) {
        const a = before[i];
        const b = el.getBoundingClientRect();
        const from = { transform: 'translate(' + (a.left - b.left) + 'px, ' + (a.top - b.top) + 'px)' };
        const to = { transform: 'none' };
        if (a.width < b.width - 1 || a.height < b.height - 1) {
          // Growing: show only its old size at first, then open it up (no stretched text).
          const r = getComputedStyle(el).borderTopLeftRadius || '0px';
          from.clipPath = 'inset(0 ' + Math.max(0, b.width - a.width) + 'px ' + Math.max(0, b.height - a.height) + 'px 0 round ' + r + ')';
          to.clipPath = 'inset(0 0 0 0 round ' + r + ')';
        }
        el.animate([from, to], { duration: 520, easing: ease });
      });
      if (!target) leaving.animate([{ opacity: 0, transform: 'translateX(-3rem)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 120, easing: 'ease-out', fill: 'backwards' });
    }
    if (!on) return glide(false);
    switching.set(lobby, true);
    leaving.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(-3rem) scale(0.96)' }], { duration: 260, easing: 'ease-in' }).onfinish = function () {
      const target = switching.get(lobby);
      switching.delete(lobby);
      if (target) glide(true);
    };
  }

  // ---- profiles: an avatar and a colour per player (see server/profiles.js) ----

  /** A player's avatar in a coloured circle. profile: { avatar, colour }. */
  function avatarHtml(profile, cls) {
    if (!profile) return '';
    return '<span class="avatar' + (cls ? ' ' + cls : '') + '" style="--av:' + escapeHtml(profile.colour) + '">' + escapeHtml(profile.avatar) + '</span>';
  }

  let profileChoices = null;
  /** The avatars and colours to pick from (fetched once). */
  function loadProfileChoices() {
    if (!profileChoices) {
      profileChoices = fetch('/api/profile-choices').then(function (r) { return r.json(); }).catch(function () {
        profileChoices = null;
        return { avatars: [], colours: [] };
      });
    }
    return profileChoices;
  }

  /**
   * The avatar and colour picker, as a sheet over the page. Works with taps
   * and clicks, and with a controller (press(btn): the D-pad moves, A picks,
   * B or Back closes). Each pick goes straight to onPick({ avatar } | { colour }).
   *
   *   const picker = Ark.profilePicker({ profile, title, onPick, onClose });
   *   picker.update(profile); picker.press('LEFT'); picker.close();
   */
  function profilePicker(opts) {
    const sheet = document.createElement('div');
    sheet.className = 'pf-overlay';
    sheet.innerHTML = '<div class="pf-sheet panel" role="dialog" aria-label="Avatar and colour"><div class="pf-head"></div>' +
      '<div class="pf-avatars"></div><div class="pf-colours"></div><button type="button" class="primary pf-done">Done</button></div>';
    document.body.appendChild(sheet);
    let profile = opts.profile;
    let focus = -1; // the option a controller has selected; -1 until one is used
    let open = true;

    function options() { return Array.prototype.slice.call(sheet.querySelectorAll('.pf-opt, .pf-done')); }

    function draw() {
      sheet.querySelector('.pf-head').innerHTML = avatarHtml(profile, 'big') + '<span><strong>' + escapeHtml(opts.title || 'Your avatar and colour') + '</strong>' +
        '<span class="muted">Shown on the TV, the phone and the high scores.</span></span>';
      options().forEach(function (b, i) {
        const on = b.getAttribute('data-avatar') === profile.avatar || b.getAttribute('data-colour') === profile.colour;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.classList.toggle('pad-focus', i === focus);
      });
      sheet.style.setProperty('--av', profile.colour);
    }

    loadProfileChoices().then(function (c) {
      if (!open) return;
      sheet.querySelector('.pf-avatars').innerHTML = c.avatars.map(function (a) {
        return '<button type="button" class="pf-opt" data-avatar="' + escapeHtml(a) + '">' + escapeHtml(a) + '</button>';
      }).join('');
      sheet.querySelector('.pf-colours').innerHTML = c.colours.map(function (col) {
        return '<button type="button" class="pf-opt swatch" data-colour="' + escapeHtml(col) + '" style="--sw:' + escapeHtml(col) + '" aria-label="Colour ' + escapeHtml(col) + '"></button>';
      }).join('');
      draw();
    });

    function pick(b) {
      if (b.classList.contains('pf-done')) return close();
      const avatar = b.getAttribute('data-avatar');
      const colour = b.getAttribute('data-colour');
      // Shown straight away; the server's answer comes back with the room state.
      profile = { avatar: avatar || profile.avatar, colour: colour || profile.colour };
      draw();
      opts.onPick(avatar ? { avatar: avatar } : { colour: colour });
    }

    sheet.addEventListener('click', function (e) {
      if (e.target === sheet) return close(); // a tap outside the sheet
      const b = e.target.closest('.pf-opt, .pf-done');
      if (b) pick(b);
    });

    function close() {
      if (!open) return;
      open = false;
      sheet.remove();
      if (opts.onClose) opts.onClose();
    }

    function press(btn) {
      const list = options();
      if (!list.length) return;
      if (btn === 'B' || btn === 'BACK' || btn === 'X') return close();
      if (focus < 0) focus = Math.max(0, list.findIndex(function (b) { return b.classList.contains('on'); }));
      else if (btn === 'LEFT') focus = (focus + list.length - 1) % list.length;
      else if (btn === 'RIGHT') focus = (focus + 1) % list.length;
      else if (btn === 'UP' || btn === 'DOWN') focus = stepVertical(list, focus, btn === 'UP' ? -1 : 1);
      else if (btn === 'A' || btn === 'START') return pick(list[focus]);
      draw();
    }

    return {
      update: function (p) { if (p && open) { profile = p; draw(); } },
      press: press,
      close: close,
      get open() { return open; },
    };
  }

  /**
   * The time left for whatever you're doing, in the phone's header (⏱ 12 s), so a phone shows
   * the clock without the TV. phoneClock(ms) starts it counting down on its own (games don't send
   * a view every second); phoneClock(0) hides it. The hub hides it when a game is unmounted.
   */
  let clockEnds = 0;
  let clockTimer = null;
  function drawClock() {
    const el = document.getElementById('me-clock');
    const s = Math.ceil((clockEnds - Date.now()) / 1000);
    if (!el || s <= 0) {
      if (el) el.classList.add('hidden');
      clearInterval(clockTimer);
      clockTimer = null;
      return;
    }
    el.textContent = '⏱ ' + s + ' s';
    el.classList.remove('hidden');
    el.classList.toggle('low', s <= 5);
  }
  function phoneClock(ms) {
    clockEnds = ms > 0 ? Date.now() + ms : 0;
    if (ms > 0 && !clockTimer) clockTimer = setInterval(drawClock, 250);
    drawClock();
  }

  /** Lobby folders (which games are in each comes from the server: a game's `folder`). */
  const FOLDERS = {
    board: { name: '🎲 Board Games' },
    cards: { name: '🃏 Cards & Casino' },
  };
  const CATEGORY_ORDER = ['competitive', 'board', 'casual'];

  /**
   * The lobby's cards from the room's games. Games in a folder become one folder card (in the
   * Dice & Board group); with a folder open, a Back card and then that folder's games.
   * A folder card: { folderCard: key, name, tagline, lastPlayed }; the Back card: { back: true }.
   */
  function lobbyEntries(games, open) {
    const inside = open ? games.filter(function (g) { return g.folder === open; }) : [];
    if (inside.length) {
      return [{ id: 'back', back: true, name: '◀ All games', tagline: (FOLDERS[open] || {}).name || '' }].concat(inside);
    }
    const out = [];
    const folders = {};
    games.forEach(function (g) {
      if (!g.folder) return out.push(g);
      let f = folders[g.folder];
      if (!f) f = folders[g.folder] = { id: 'folder:' + g.folder, folderCard: g.folder, name: (FOLDERS[g.folder] || { name: g.folder }).name, category: 'board', names: [], lastPlayed: null };
      f.names.push(g.name);
      if ((g.lastPlayed || 0) > (f.lastPlayed || 0)) f.lastPlayed = g.lastPlayed;
    });
    const keys = Object.keys(FOLDERS).filter(function (k) { return folders[k]; }).concat(Object.keys(folders).filter(function (k) { return !FOLDERS[k]; }));
    const cards = keys.map(function (k) {
      const f = folders[k];
      f.tagline = f.names.length + ' games: ' + f.names.join(', ');
      return f;
    });
    // The folder cards open the Dice & Board group (before the first game of a later group).
    let at = out.findIndex(function (g) { return CATEGORY_ORDER.indexOf(g.category) > CATEGORY_ORDER.indexOf('board'); });
    if (at < 0) at = out.length;
    return out.slice(0, at).concat(cards, out.slice(at));
  }

  // ---- the game guide: each game's rules, controller buttons and settings, from the README's
  // tables (game-guide.json, made by tools/games-catalog.mjs), for the preview's dialog box.
  let guideData = null;
  function loadGuide() {
    if (!guideData) {
      guideData = fetch('/shared/game-guide.json').then(function (r) { return r.json(); }).catch(function () { guideData = null; return {}; });
    }
    return guideData;
  }

  // ---- the game's preview, on its setup screen ----
  // A picture of the game (public/games/<id>/preview.jpg, made by tools/game-previews.mjs) and a
  // dialog box under it that tells you about the game a box at a time: what it is, then its rules,
  // its controller buttons and its settings (game-guide.json). It turns to the next box every
  // PREVIEW_MS, or straight away on RB / RT (back: LB / LT) or a tap, which starts the wait again.
  const PREVIEW_MS = 10000;
  const BOX_LETTERS = 170;

  /** Sentences grouped into boxes of about BOX_LETTERS (counting the text, not its tags). */
  function boxes(html) {
    const parts = String(html || '').split(/(?<=[.!?])\s+(?=[^a-z])/);
    const out = [];
    let cur = '';
    parts.forEach(function (p) {
      const len = function (t) { return t.replace(/<[^>]+>/g, '').length; };
      if (cur && len(cur) + len(p) > BOX_LETTERS) { out.push(cur); cur = p; } else cur = cur ? cur + ' ' + p : p;
    });
    if (cur) out.push(cur);
    return out;
  }

  function previewPages(game, info) {
    const pages = [];
    if (game && game.tagline) pages.push({ title: 'ℹ️ About', html: escapeHtml(game.tagline) });
    [['📖 How to play', info.rules], ['🎮 With a controller', info.controls], ['⚙ Settings', info.settings]].forEach(function (pair) {
      const list = boxes(pair[1]);
      list.forEach(function (html, i) { pages.push({ title: pair[0] + (list.length > 1 ? ' · ' + (i + 1) + '/' + list.length : ''), html: html }); });
    });
    return pages;
  }

  /**
   * Fill `el` with `game`'s preview and keep its dialog box turning. opts.pad: show the controller
   * keys. Returns { next(), prev(), stop() } (stop when the setup screen goes).
   */
  function openPreview(el, game, opts) {
    const o = opts || {};
    let pages = previewPages(game, {});
    let at = 0;
    let timer = null;
    let stopped = false;
    el.innerHTML =
      '<div class="pv-shot"><img alt="" src="/games/' + encodeURIComponent(game ? game.id : '') + '/' + (game && game.solo && game.bothModes ? 'preview-solo.jpg' : 'preview.jpg') + '"></div>' +
      '<div class="pv-box" role="button" tabindex="-1" aria-live="polite"></div>';
    const img = el.querySelector('img');
    img.addEventListener('error', function () { el.querySelector('.pv-shot').classList.add('none'); });
    const box = el.querySelector('.pv-box');
    function show() {
      const p = pages[at] || { title: '', html: '' };
      box.innerHTML = '<div class="pv-head">' + p.title + '</div><div class="pv-text">' + p.html + '</div>' +
        '<div class="pv-foot"><span class="pv-dots">' + pages.map(function (_p, i) { return '<i' + (i === at ? ' class="on"' : '') + '></i>'; }).join('') + '</span>' +
        (o.pad ? '<span class="pv-keys"><kbd>LB</kbd> back · <kbd>RB</kbd> next</span>' : '<span class="pv-keys">tap for the next</span>') + '</div>' +
        '<div class="pv-timer"></div>'; // (its bar runs down the wait: a new one each box)
      clearTimeout(timer);
      if (!stopped && pages.length > 1) timer = setTimeout(function () { step(1); }, PREVIEW_MS);
    }
    function step(d) {
      if (!pages.length) return;
      at = (at + d + pages.length) % pages.length;
      show();
    }
    box.addEventListener('click', function () { step(1); });
    show();
    loadGuide().then(function (all) {
      if (stopped) return;
      // (a game for both modes keeps its 1 player rules under 'solo:<id>')
      const key = game && game.solo && all && all['solo:' + game.id] ? 'solo:' + game.id : game && game.id;
      pages = previewPages(game, (all && key && all[key]) || {});
      show();
    });
    return {
      next: function () { step(1); },
      prev: function () { step(-1); },
      stop: function () { stopped = true; clearTimeout(timer); },
    };
  }

  /**
   * A player's number drawn on a canvas piece (a mallet, a disc, a tank): white with a dark edge,
   * centred on (x, y), `size` tall in the canvas's units. So the two players can be told apart
   * without telling cyan from pink (colour-blind players). `badge`: on a dark disc of its own, for
   * a piece too small or busy to write on (a snake's head, a cycle).
   */
  /**
   * Screen first, server later: an answer tapped on a phone shows as picked at once (and the
   * others dimmed and locked), as the game will draw it when the server's view comes back. `attr`:
   * the attribute the choices share (data-choice, data-pick). A refused pick: the next view, a
   * second at most away, draws it as it was.
   */
  function showPick(btn, attr) {
    const box = btn && btn.parentElement;
    if (!box) return;
    box.querySelectorAll('[' + attr + ']').forEach(function (b) {
      b.disabled = true;
      b.classList.toggle('picked', b === btn);
      b.classList.toggle('dim', b !== btn);
    });
  }

  function drawMark(g, x, y, size, slot, badge) {
    g.save();
    g.shadowBlur = 0;
    g.globalAlpha = 1;
    if (badge) {
      g.fillStyle = 'rgba(5, 7, 15, 0.8)';
      g.beginPath();
      g.arc(x, y, size * 0.75, 0, Math.PI * 2);
      g.fill();
    }
    g.font = '900 ' + size + 'px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = size * 0.2;
    g.strokeStyle = 'rgba(5, 7, 15, 0.85)';
    g.strokeText(String(slot + 1), x, y + size * 0.05);
    g.fillStyle = '#ffffff';
    g.fillText(String(slot + 1), x, y + size * 0.05);
    g.restore();
  }

  window.Ark = {
    drawMark: drawMark,
    showPick: showPick,
    guide: { load: loadGuide },
    preview: { open: openPreview, pages: previewPages, ms: PREVIEW_MS },
    lobbyEntries: lobbyEntries,
    phoneClock: phoneClock,
    lobbyLayout: lobbyLayout,
    avatarHtml: avatarHtml,
    profilePicker: profilePicker,
    stepVertical: stepVertical,
    watchVersion: watchVersion,
    h2hHtml: h2hHtml,
    tournamentHtml: tournamentHtml,
    bindTournament: bindTournament,
    escapeHtml: escapeHtml,
    controllerSeated: controllerSeated,
    gameLabels: gameLabels,
    botSeat: botSeat,
    botTag: botTag,
    practiceTag: practiceTag,
    onlineTag: onlineTag,
    showTrophies: showTrophies,
    botLevelsHtml: botLevelsHtml,
    botLevelNames: BOT_LEVEL_NAMES,
    register: register,
    SOLO_GROUPS: SOLO_GROUPS,
    clock: clock,
    formatScore: formatScore,
    recordHtml: recordHtml,
    bestLine: bestLine,
    unlockedHtml: unlockedHtml,
    soloOverHtml: soloOverHtml,
    mountNav: mountNav,
    dailyCard: dailyCard,
    loadRenderer: loadRenderer,
    loadCss: loadCss,
    loadScript: loadScript,
    scoreboardHtml: scoreboardHtml,
    setup: { html: setupHtml, summary: setupSummary, pad: setupPad, focus: setupFocus, bind: bindSetup, choices: setupChoices, isHub: isHubSetup, hubParts: hubSetupParts },
    colorFor: function (slot) { return slot === 0 ? 'var(--p1)' : 'var(--p2)'; },
  };
})();
