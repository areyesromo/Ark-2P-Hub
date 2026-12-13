// The facts for Higher or Lower Stats (server/games/higher-lower-stats.js): round numbers, from common
// references (populations about 2023). Each category compares like with like; the game only pairs
// two things that differ by more than a little, so near ties never come up.

export const CATEGORIES = [
  {
    id: 'people', name: 'Population', icon: '👥', ask: 'More or fewer people?', unit: 'million',
    items: [
      ['India', 1430], ['China', 1410], ['United States', 335], ['Indonesia', 278], ['Pakistan', 240], ['Nigeria', 224],
      ['Brazil', 216], ['Bangladesh', 173], ['Russia', 144], ['Mexico', 128], ['Ethiopia', 127], ['Japan', 124],
      ['Philippines', 117], ['Egypt', 113], ['Vietnam', 99], ['Iran', 89], ['Turkey', 85], ['Germany', 84],
      ['Thailand', 72], ['United Kingdom', 68], ['South Africa', 60], ['Italy', 59], ['Kenya', 55], ['South Korea', 52],
      ['Spain', 48], ['Argentina', 46], ['Canada', 39], ['Poland', 38], ['Peru', 34], ['Australia', 26.5],
      ['Chile', 19.6], ['Netherlands', 17.6], ['Belgium', 11.7], ['Cuba', 11.2], ['Sweden', 10.5], ['Greece', 10.4],
      ['Switzerland', 8.8], ['Norway', 5.5], ['New Zealand', 5.2], ['Ireland', 5.1], ['Jamaica', 2.8], ['Iceland', 0.39],
    ],
  },
  {
    id: 'area', name: 'Area', icon: '🗺️', ask: 'Bigger or smaller country?', unit: 'km²',
    items: [
      ['Russia', 17098000], ['Canada', 9985000], ['China', 9597000], ['Brazil', 8516000], ['Australia', 7692000],
      ['India', 3287000], ['Argentina', 2780000], ['Kazakhstan', 2725000], ['Algeria', 2382000], ['Mexico', 1964000],
      ['Indonesia', 1905000], ['Iran', 1648000], ['Peru', 1285000], ['South Africa', 1221000], ['Egypt', 1002000],
      ['Nigeria', 924000], ['Turkey', 784000], ['Chile', 756000], ['France', 552000], ['Spain', 506000],
      ['Sweden', 450000], ['Norway', 385000], ['Japan', 378000], ['Germany', 357000], ['Italy', 301000],
      ['New Zealand', 268000], ['United Kingdom', 244000], ['Greece', 132000], ['Iceland', 103000], ['Portugal', 92000],
      ['Ireland', 70000], ['Netherlands', 42000], ['Switzerland', 41000], ['Belgium', 31000], ['Jamaica', 11000],
    ],
  },
  {
    id: 'peaks', name: 'Mountains', icon: '🏔️', ask: 'Higher or lower peak?', unit: 'm',
    items: [
      ['Mount Everest', 8849], ['K2', 8611], ['Kangchenjunga', 8586], ['Aconcagua', 6961], ['Denali', 6190],
      ['Kilimanjaro', 5895], ['Mount Elbrus', 5642], ['Pico de Orizaba', 5636], ['Mount Kenya', 5199], ['Vinson Massif', 4892],
      ['Mont Blanc', 4806], ['Matterhorn', 4478], ['Mount Whitney', 4421], ['Mauna Kea', 4207], ['Mount Fuji', 3776],
      ['Aoraki / Mount Cook', 3724], ['Zugspitze', 2962], ['Mount Olympus', 2918], ['Mount Kosciuszko', 2228],
      ['Ben Nevis', 1345], ['Table Mountain', 1085],
    ],
  },
  {
    id: 'rivers', name: 'Rivers', icon: '🌊', ask: 'Longer or shorter river?', unit: 'km',
    items: [
      ['Nile', 6650], ['Amazon', 6400], ['Yangtze', 6300], ['Yenisei', 5539], ['Yellow River', 5464], ['Congo', 4700],
      ['Mekong', 4350], ['Niger', 4180], ['Volga', 3530], ['Indus', 3180], ['Rio Grande', 3051], ['Danube', 2850],
      ['Euphrates', 2800], ['Zambezi', 2574], ['Ganges', 2525], ['Murray', 2508], ['Colorado', 2330], ['Tigris', 1850],
      ['Mackenzie', 1738], ['Rhine', 1230], ['Elbe', 1094], ['Loire', 1006], ['Seine', 777], ['Shannon', 360], ['Thames', 346],
    ],
  },
  {
    id: 'tall', name: 'Tall structures', icon: '🏙️', ask: 'Taller or shorter?', unit: 'm',
    items: [
      ['Burj Khalifa', 828], ['Tokyo Skytree', 634], ['Shanghai Tower', 632], ['Makkah Royal Clock Tower', 601],
      ['Lotte World Tower', 555], ['CN Tower', 553], ['One World Trade Center', 541], ['Taipei 101', 508],
      ['Petronas Towers', 452], ['Willis Tower', 442], ['Empire State Building', 381], ['Eiffel Tower', 330],
      ['Burj Al Arab', 321], ['Chrysler Building', 319], ['The Shard', 310], ['Gateway Arch', 192],
      ['Space Needle', 184], ['Washington Monument', 169], ['Great Pyramid of Giza', 139], ['Big Ben\'s tower', 96],
      ['Statue of Liberty (with base)', 93], ['Leaning Tower of Pisa', 56], ['Christ the Redeemer', 30],
    ],
  },
  {
    id: 'speed', name: 'Top speed', icon: '🐆', ask: 'Faster or slower?', unit: 'km/h',
    items: [
      ['Peregrine falcon (diving)', 320], ['Cheetah', 110], ['Pronghorn', 88], ['Lion', 80], ['Ostrich', 70],
      ['Zebra', 64], ['Giraffe', 60], ['Grizzly bear', 56], ['House cat', 48], ['Fastest human sprinter', 44],
      ['African elephant', 40], ['Hippo', 30], ['Grey squirrel', 20], ['Chicken', 14], ['Giant tortoise', 0.3], ['Garden snail', 0.05],
    ],
  },
  {
    id: 'space', name: 'In space', icon: '🪐', ask: 'Wider or narrower?', unit: 'km across',
    items: [
      ['The Sun', 1392700], ['Jupiter', 139820], ['Saturn', 116460], ['Uranus', 50724], ['Neptune', 49244], ['Earth', 12742],
      ['Venus', 12104], ['Mars', 6779], ['Ganymede', 5268], ['Titan', 5150], ['Mercury', 4879], ['Callisto', 4821],
      ['Io', 3643], ['The Moon', 3474], ['Europa', 3122], ['Pluto', 2377], ['Ceres', 940],
    ],
  },
];
