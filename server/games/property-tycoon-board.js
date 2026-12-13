// Property Tycoon's board: 40 spaces round a made-up seaside town. Streets come in eight colour
// sets; each has a price, the cost of a house, and its rents: bare, then with 1 to 4 houses and with
// a hotel. Four stations, two works, two taxes, and the Luck and Fortune cards.

export const GROUPS = {
  brown: { colour: '#8b5a2b', house: 50 },
  sky: { colour: '#7cc6ec', house: 50 },
  pink: { colour: '#d9539b', house: 100 },
  orange: { colour: '#f08a24', house: 100 },
  red: { colour: '#d7263d', house: 150 },
  yellow: { colour: '#f2d22e', house: 150 },
  green: { colour: '#2a9d4b', house: 200 },
  navy: { colour: '#2b4ea2', house: 200 },
};

const street = (name, group, price, rent) => ({ kind: 'street', name, group, price, rent });

export const SPACES = [
  { kind: 'start', name: 'Start' },
  street('Mill Lane', 'brown', 60, [2, 10, 30, 90, 160, 250]),
  { kind: 'fortune', name: 'Fortune' },
  street('Ferry Row', 'brown', 60, [4, 20, 60, 180, 320, 450]),
  { kind: 'tax', name: 'Harbour Tax', amount: 200 },
  { kind: 'station', name: 'North Station', price: 200 },
  street('Bramble Road', 'sky', 100, [6, 30, 90, 270, 400, 550]),
  { kind: 'luck', name: 'Luck' },
  street('Kite Street', 'sky', 100, [6, 30, 90, 270, 400, 550]),
  street('Orchard Way', 'sky', 120, [8, 40, 100, 300, 450, 600]),
  { kind: 'jail', name: 'Jail' },
  street('Lantern Walk', 'pink', 140, [10, 50, 150, 450, 625, 750]),
  { kind: 'works', name: 'Power Works', price: 150 },
  street('Willow Lane', 'pink', 140, [10, 50, 150, 450, 625, 750]),
  street('Clocktower Row', 'pink', 160, [12, 60, 180, 500, 700, 900]),
  { kind: 'station', name: 'East Station', price: 200 },
  street('Copper Street', 'orange', 180, [14, 70, 200, 550, 750, 950]),
  { kind: 'fortune', name: 'Fortune' },
  street('Bakers Row', 'orange', 180, [14, 70, 200, 550, 750, 950]),
  street('Market Square', 'orange', 200, [16, 80, 220, 600, 800, 1000]),
  { kind: 'park', name: 'Town Park' },
  street('Harbour Road', 'red', 220, [18, 90, 250, 700, 875, 1050]),
  { kind: 'luck', name: 'Luck' },
  street('Anchor Street', 'red', 220, [18, 90, 250, 700, 875, 1050]),
  street('Lighthouse Hill', 'red', 240, [20, 100, 300, 750, 925, 1100]),
  { kind: 'station', name: 'South Station', price: 200 },
  street('Sunflower Way', 'yellow', 260, [22, 110, 330, 800, 975, 1150]),
  street('Meadow Lane', 'yellow', 260, [22, 110, 330, 800, 975, 1150]),
  { kind: 'works', name: 'Water Works', price: 150 },
  street('Golden Mile', 'yellow', 280, [24, 120, 360, 850, 1025, 1200]),
  { kind: 'gotojail', name: 'Go to Jail' },
  street('Oak Avenue', 'green', 300, [26, 130, 390, 900, 1100, 1275]),
  street('Pine Crescent', 'green', 300, [26, 130, 390, 900, 1100, 1275]),
  { kind: 'fortune', name: 'Fortune' },
  street('Cedar Park', 'green', 320, [28, 150, 450, 1000, 1200, 1400]),
  { kind: 'station', name: 'West Station', price: 200 },
  { kind: 'luck', name: 'Luck' },
  street('Castle Gate', 'navy', 350, [35, 175, 500, 1100, 1300, 1500]),
  { kind: 'tax', name: 'Luxury Tax', amount: 100 },
  street('Crown Heights', 'navy', 400, [50, 200, 600, 1400, 1700, 2000]),
];

export const JAIL = 10;
export const GO_MONEY = 200;
export const JAIL_FINE = 50;

/** Spaces that can be owned. */
export const OWNABLE = SPACES.map((s, i) => i).filter((i) => SPACES[i].price);

/** The streets in each colour set. */
export const SETS = {};
SPACES.forEach((s, i) => {
  if (s.kind === 'street') (SETS[s.group] = SETS[s.group] || []).push(i);
});

// The cards. Each does one thing (see PropertyTycoon#card).
export const LUCK = [
  { text: 'Advance to Start', go: 0 },
  { text: 'Take a trip to Lighthouse Hill', go: 24 },
  { text: 'Stroll down to Crown Heights', go: 39 },
  { text: 'Hop on at the nearest station; if it\'s owned, pay double', station: true },
  { text: 'Go back 3 spaces', back: 3 },
  { text: 'Go to Jail', jail: true },
  { text: 'Get out of Jail free (keep this card)', free: true },
  { text: 'Your shares pay out: collect 50', money: 50 },
  { text: 'Parking fine: pay 15', money: -15 },
  { text: 'Repairs: pay 25 a house and 100 a hotel', repairs: [25, 100] },
];
export const FORTUNE = [
  { text: 'Bank mistake in your favour: collect 200', money: 200 },
  { text: 'Dentist\'s bill: pay 50', money: -50 },
  { text: 'A long-lost aunt leaves you 100', money: 100 },
  { text: 'It\'s your birthday: the other player gives you 10', gift: 10 },
  { text: 'Hospital bill: pay 100', money: -100 },
  { text: 'You win second prize at the fair: collect 25', money: 25 },
  { text: 'Get out of Jail free (keep this card)', free: true },
  { text: 'Go to Jail', jail: true },
  { text: 'Advance to Start', go: 0 },
  { text: 'Tax refund: collect 20', money: 20 },
  { text: 'Roof repairs: pay 40 a house and 115 a hotel', repairs: [40, 115] },
];
