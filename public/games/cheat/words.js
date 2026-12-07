// Cheat's words for the TV and the phones: "two 7s", "an Ace". Sets window.ArkCheat.
(function () {
  const NAMES = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };
  const COUNT = ['', 'one', 'two', 'three', 'four'];

  function rankName(r) { return NAMES[r] || r; }

  /** "two 7s", "one Ace", "three Queens". */
  function claim(n, r) {
    return COUNT[n] + ' ' + rankName(r) + (n > 1 ? 's' : '');
  }

  window.ArkCheat = { rankName: rankName, claim: claim };
})();
