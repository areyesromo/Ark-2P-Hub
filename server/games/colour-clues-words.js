// Colour Clues: the grid, and the colour words the computer knows (where each sits on the grid).
// The grid is 20 hues around the colour wheel (hue = column × 18°) by 8 shades, light at the top.

export const COLS = 20;
export const ROWS = 8;

/** A cell's colour, as CSS. The TV and phones draw it the same way (public/games/colour-clues/grid.js). */
export const cellColour = (c, r) => `hsl(${c * 18}, ${r < 2 ? 70 : 78}%, ${88 - r * 9}%)`;

/** How far apart two cells are: steps along the hues (they wrap round) or the shades, whichever is more. */
export function distance(a, b) {
  const dc = Math.abs(a[0] - b[0]);
  return Math.max(Math.min(dc, COLS - dc), Math.abs(a[1] - b[1]));
}

// word: [column, row]
export const WORDS = {
  red: [0, 4], scarlet: [0, 3], tomato: [0, 3], strawberry: [0, 3], watermelon: [0, 2], salmon: [1, 1],
  cherry: [0, 5], blood: [0, 6], maroon: [0, 7], brick: [0, 5], crimson: [19, 5], ruby: [19, 4],
  raspberry: [19, 5], wine: [19, 6], cranberry: [19, 6], burgundy: [19, 7], rose: [19, 3], pink: [19, 2],
  blush: [19, 0], flamingo: [19, 2], bubblegum: [18, 1], berry: [18, 6],
  coral: [1, 2], rust: [1, 5], copper: [1, 5], fire: [1, 4], lava: [1, 4], pumpkin: [1, 4], brown: [1, 6], chocolate: [1, 7],
  orange: [2, 4], tangerine: [2, 3], carrot: [2, 4], peach: [2, 1], apricot: [2, 2], sand: [2, 1], tan: [2, 3],
  caramel: [2, 5], bronze: [2, 5], amber: [2, 3], coffee: [2, 7], cinnamon: [1, 6],
  gold: [3, 4], yellow: [3, 3], sunshine: [3, 3], sunflower: [3, 3], lemon: [3, 2], banana: [3, 2], butter: [3, 1],
  cream: [3, 0], vanilla: [3, 0], mustard: [3, 5], honey: [3, 4], olive: [3, 6], khaki: [3, 3],
  lime: [5, 3], chartreuse: [5, 4], pea: [5, 4], avocado: [5, 5], pickle: [5, 5], moss: [5, 6], slime: [5, 3],
  grass: [6, 4], frog: [6, 4], leaf: [6, 5], sage: [6, 3], apple: [6, 3], kiwi: [5, 4],
  green: [7, 4], forest: [7, 6], pine: [7, 7], clover: [7, 5], jungle: [7, 6],
  emerald: [8, 4], jade: [8, 5], mint: [8, 1], pistachio: [7, 2],
  seafoam: [9, 2], turquoise: [10, 3], aqua: [10, 2], cyan: [10, 4], teal: [10, 6], sea: [10, 5], lagoon: [10, 4],
  sky: [11, 2], ice: [11, 0], frost: [11, 1], azure: [12, 3], ocean: [12, 5], denim: [12, 5], baby: [12, 1],
  blue: [13, 4], royal: [13, 3], cobalt: [13, 5], sapphire: [13, 5], navy: [13, 7], periwinkle: [13, 1],
  midnight: [14, 7], indigo: [14, 6], cornflower: [13, 2], blueberry: [14, 5],
  lavender: [15, 1], lilac: [15, 2], amethyst: [15, 4], purple: [15, 5], grape: [15, 6], violet: [16, 3],
  plum: [16, 6], eggplant: [16, 7], orchid: [17, 3], magenta: [17, 4], fuchsia: [17, 3], mauve: [17, 2],
};

// Words that shift a shade: "darkblue", "palepink".
const DARKER = ['dark', 'deep', 'dusky', 'night'];
const LIGHTER = ['light', 'pale', 'pastel', 'soft', 'baby'];

/** Where a clue points on the grid, as best the computer can tell; null if it can't tell at all. */
export function readClue(word) {
  const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return null;
  if (WORDS[w]) return WORDS[w].slice();
  // The longest colour word inside it, then any shade words.
  let best = null;
  for (const k of Object.keys(WORDS)) if (k.length >= 3 && w.includes(k) && (!best || k.length > best.length)) best = k;
  if (!best) return null;
  const at = WORDS[best].slice();
  const rest = w.replace(best, '');
  if (DARKER.some((d) => rest.includes(d))) at[1] = Math.min(ROWS - 1, at[1] + 2);
  if (LIGHTER.some((d) => rest.includes(d))) at[1] = Math.max(0, at[1] - 2);
  return at;
}
