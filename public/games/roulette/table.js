// Roulette's shared pieces (TV and phone): the wheel order, the colours, and the bet names.
(function () {
  const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const REDS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  const NAMES = { red: 'Red', black: 'Black', odd: 'Odd', even: 'Even', low: '1–18', high: '19–36', d1: '1st 12', d2: '2nd 12', d3: '3rd 12', c1: 'Column 1', c2: 'Column 2', c3: 'Column 3' };
  const colour = (n) => (n === 0 ? 'green' : REDS.indexOf(n) >= 0 ? 'red' : 'black');
  const name = (spot) => (spot[0] === 'n' ? spot.slice(1) : NAMES[spot] || spot);
  window.ArkRoulette = { WHEEL: WHEEL, REDS: REDS, colour: colour, name: name };
})();
