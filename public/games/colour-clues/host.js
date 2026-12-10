(function () {
  Ark.loadCss('/games/colour-clues/style.css');
  const ready = Ark.loadScript('/games/colour-clues/grid.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function say(v) {
    const guesser = 1 - v.giver;
    if (v.phase === 'over') return v.winner === null ? '<span class="ark-result draw">A draw!</span>' : '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    if (v.phase === 'clue') return nameOf(v, v.giver) + ' is thinking of a colour…';
    if (v.phase === 'guess') return nameOf(v, guesser) + ', which colour is it?';
    const r = v.result;
    const p = r.points;
    const guessLine = r.distance === null ? nameOf(v, guesser) + ' didn’t pick' : r.distance === 0 ? 'Spot on! 🎯' : r.distance + (r.distance === 1 ? ' step' : ' steps') + ' away';
    return guessLine + ' · ' + nameOf(v, guesser) + ' +' + p[guesser] + ' · ' + nameOf(v, v.giver) + '’s clue +' + p[v.giver] + (r.clueAt ? ' <span style="opacity:.75">(💬 is where the word sits)</span>' : '');
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const C = ArkColours;
    const marks = [];
    if (v.result) {
      marks.push({ at: v.result.target, cls: 'target' });
      if (v.guess) marks.push({ at: v.guess, cls: 'guess' });
      if (v.result.clueAt) marks.push({ at: v.result.clueAt, cls: 'word', label: '💬' });
    }
    const clue = v.phase === 'clue' ? '<div class="cc-clue waiting">' + nameOf(v, v.giver) + ' gives a one-word clue</div>' :
      '<div class="cc-clue">' + (v.clue ? '“' + esc(v.clue) + '”' : '<span style="color:var(--muted)">(no clue)</span>') + '</div>';
    const score = function (s) { return '<span class="cc-score">' + nameOf(v, s) + ' <b>' + v.scores[s] + '</b></span>'; };
    root.innerHTML = '<div class="cc-top">' + score(0) + '<span>Clue ' + Math.min(v.round, v.rounds) + ' of ' + v.rounds + '</span>' + score(1) + '</div>' +
      clue + C.chart(marks) + '<div class="cc-say">' + say(v) + '</div>';
  }

  Ark.register('host', 'colour-clues', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'guess' && prev.phase !== 'guess') return ['reveal'];
      if (v.phase === 'reveal' && prev.phase !== 'reveal') return [v.result.distance !== null && v.result.distance <= 1 ? 'correct' : 'wrong'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'cc-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) { view = v; render(); },
    unmount: function () { root = view = null; },
  });
})();
