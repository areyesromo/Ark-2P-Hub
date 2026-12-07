// Property Deal's cards. A card's id says what it is, so the game's state stays plain data:
//   'P:red:2'          a property (red, copy 2)
//   'W:red/yellow:1'   a two-colour wild property; 'W:any:1' a wild for any colour (worth nothing as money)
//   'M:5:1'            money (5)
//   'A:swipe:1'        an action; 'R:red/yellow:1' a rent card for those colours; 'R:any:1' for any colour

export const COLOURS = {
  brown: { size: 2, rent: [1, 2], value: 1 },
  sky: { size: 3, rent: [1, 2, 3], value: 1 },
  pink: { size: 3, rent: [1, 2, 4], value: 2 },
  orange: { size: 3, rent: [1, 3, 5], value: 2 },
  red: { size: 3, rent: [2, 3, 6], value: 3 },
  yellow: { size: 3, rent: [2, 4, 6], value: 3 },
  green: { size: 3, rent: [2, 4, 7], value: 4 },
  navy: { size: 2, rent: [3, 8], value: 4 },
  station: { size: 4, rent: [1, 2, 3, 4], value: 2 },
  utility: { size: 2, rent: [1, 2], value: 2 },
};
export const COLOUR_LIST = Object.keys(COLOURS);
export const HOUSE_RENT = 3;
export const HOTEL_RENT = 4;
export const NO_BUILD = new Set(['station', 'utility']); // no houses on these

const WILDS = { 'sky/brown': 1, 'pink/orange': 2, 'red/yellow': 3, 'green/navy': 4, 'station/utility': 2, 'green/station': 4 };
const RENT_PAIRS = ['brown/sky', 'pink/orange', 'red/yellow', 'green/navy', 'station/utility'];
export const ACTIONS = {
  bonus: { value: 1, name: 'Bonus Draw' }, // draw two more
  debt: { value: 3, name: 'Collect Debt' }, // they pay you 5
  party: { value: 2, name: 'Party' }, // they pay you 2
  swipe: { value: 3, name: 'Swipe' }, // take a property not in a full set
  swap: { value: 3, name: 'Swap' }, // swap a property with one of theirs (neither in a full set)
  grab: { value: 5, name: 'Set Grab' }, // take a full set
  no: { value: 4, name: 'No Deal' }, // cancel an action played against you
  double: { value: 1, name: 'Double Rent' }, // with a rent card: double it
  house: { value: 3, name: 'House' }, // on a full set: +3 rent
  hotel: { value: 4, name: 'Hotel' }, // on a full set with a house: +4 rent
};
export const DEBT = 5;
export const PARTY = 2;

const CLASSIC = { bonus: 8, debt: 3, party: 3, swipe: 3, swap: 3, grab: 2, no: 3, double: 2, house: 3, hotel: 2, rentAny: 3 };
const CUTTHROAT = { ...CLASSIC, debt: 5, swipe: 5, grab: 3, no: 4, rentAny: 5, bonus: 6 };

/** The deck: 'classic' or 'cutthroat' (more steals, debts and rent). */
export function buildDeck(kind = 'classic') {
  const n = kind === 'cutthroat' ? CUTTHROAT : CLASSIC;
  const out = [];
  for (const [c, info] of Object.entries(COLOURS)) for (let i = 1; i <= info.size; i++) out.push(`P:${c}:${i}`);
  for (const w of Object.keys(WILDS)) out.push(`W:${w}:1`);
  out.push('W:any:1', 'W:any:2');
  for (const [v, k] of [[1, 6], [2, 5], [3, 3], [4, 3], [5, 2], [10, 1]]) for (let i = 1; i <= k; i++) out.push(`M:${v}:${i}`);
  for (const a of Object.keys(ACTIONS)) for (let i = 1; i <= n[a]; i++) out.push(`A:${a}:${i}`);
  for (const p of RENT_PAIRS) for (let i = 1; i <= 2; i++) out.push(`R:${p}:${i}`);
  for (let i = 1; i <= n.rentAny; i++) out.push(`R:any:${i}`);
  return out;
}

/** What a card is: { type: 'prop' | 'wild' | 'money' | 'action' | 'rent', colours, action, value }. */
export function cardInfo(id) {
  const [t, what] = id.split(':');
  if (t === 'P') return { type: 'prop', colours: [what], value: COLOURS[what].value };
  if (t === 'W') return { type: 'wild', colours: what === 'any' ? COLOUR_LIST : what.split('/'), any: what === 'any', value: what === 'any' ? 0 : WILDS[what] };
  if (t === 'M') return { type: 'money', value: Number(what) };
  if (t === 'A') return { type: 'action', action: what, value: ACTIONS[what].value };
  if (t === 'R') return { type: 'rent', colours: what === 'any' ? COLOUR_LIST : what.split('/'), any: what === 'any', value: what === 'any' ? 3 : 1 };
  return null;
}

export const valueOf = (id) => cardInfo(id).value;
export const isProperty = (id) => id[0] === 'P' || id[0] === 'W';
