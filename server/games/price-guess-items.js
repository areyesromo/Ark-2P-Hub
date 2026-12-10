// Price Guess: the shop. Every item is a base and two extras, each with its own price range; the price
// is drawn fresh each time, so it's the same kind of thing but never quite the same price.
// [name, emoji, low, high, extras: [name, low, high]...] (whole dollars)

export const ITEMS = [
  ['Skateboard', '🛹', 40, 90, [['LED wheels', 15, 35], ['rocket stickers', 3, 8], ['spare bearings', 8, 20], ['a carry bag', 10, 25]]],
  ['Robot dog', '🐕', 80, 200, [['barks in three languages', 10, 30], ['a glow collar', 5, 15], ['fetch mode', 20, 50], ['a remote', 15, 40]]],
  ['Pizza', '🍕', 8, 18, [['extra cheese', 1, 3], ['gold flakes', 20, 60], ['pineapple', 1, 3], ['delivery by drone', 5, 15]]],
  ['Gaming chair', '🪑', 90, 300, [['a cup holder', 5, 15], ['massage', 40, 120], ['RGB lights', 15, 40], ['a footrest', 20, 50]]],
  ['Treehouse kit', '🌳', 300, 900, [['a rope ladder', 30, 80], ['a zip line', 100, 250], ['a doorbell', 10, 30], ['a roof window', 40, 120]]],
  ['Hot air balloon ride', '🎈', 150, 400, [['a picnic basket', 20, 60], ['a photo pack', 15, 40], ['a sunrise slot', 30, 90], ['champagne', 25, 70]]],
  ['Hoverboard', '🛴', 150, 400, [['a speaker', 20, 50], ['a go-kart seat', 50, 120], ['light-up wheels', 15, 40], ['a carry case', 20, 45]]],
  ['Birthday cake', '🎂', 20, 60, [['sparklers', 3, 10], ['an extra layer', 10, 25], ['your face in icing', 15, 40], ['a candle that sings', 5, 15]]],
  ['Bike', '🚲', 120, 500, [['a basket', 10, 30], ['a bell', 3, 10], ['an electric motor', 200, 600], ['lights', 10, 35]]],
  ['Tent', '⛺', 50, 250, [['fairy lights', 8, 20], ['two sleeping bags', 40, 140], ['a bug net', 10, 25], ['a camping stove', 25, 70]]],
  ['Fish tank', '🐠', 40, 200, [['a treasure chest', 5, 15], ['a bubble castle', 10, 30], ['a robot fish', 15, 45], ['LED lights', 10, 30]]],
  ['Popcorn machine', '🍿', 30, 120, [['a cart on wheels', 40, 100], ['a butter pump', 15, 35], ['fifty bags', 5, 15], ['caramel kit', 8, 20]]],
  ['Telescope', '🔭', 80, 400, [['a moon map', 5, 15], ['a phone mount', 10, 30], ['a tripod', 30, 80], ['a star guide book', 10, 25]]],
  ['Karaoke machine', '🎤', 40, 150, [['a second mic', 15, 40], ['a disco ball', 10, 30], ['an echo effect', 5, 20], ['a song pack', 10, 30]]],
  ['Trampoline', '🤸', 100, 400, [['a safety net', 50, 120], ['a basketball hoop', 20, 50], ['a ladder', 20, 45], ['night lights', 15, 40]]],
  ['Smart fridge', '🧊', 600, 2000, [['an ice maker', 50, 150], ['a touch screen', 150, 400], ['a snack drawer', 20, 60], ['a water tap', 40, 120]]],
  ['Dragon costume', '🐉', 25, 80, [['flapping wings', 15, 40], ['smoke breath', 20, 60], ['a light-up tail', 10, 30], ['claw gloves', 8, 20]]],
  ['Tiny house', '🏠', 20000, 60000, [['a loft bed', 500, 1500], ['a solar roof', 3000, 9000], ['a hot tub', 2000, 6000], ['a porch swing', 200, 600]]],
  ['Electric guitar', '🎸', 120, 600, [['an amp', 60, 200], ['a flame strap', 10, 25], ['an effects pedal', 40, 150], ['a hard case', 50, 130]]],
  ['Sneakers', '👟', 50, 180, [['light-up soles', 15, 40], ['glow laces', 5, 12], ['your name on the side', 10, 30], ['a shoe box safe', 20, 50]]],
  ['Racing drone', '🚁', 80, 300, [['a camera', 40, 150], ['spare propellers', 5, 15], ['goggles', 50, 200], ['a second battery', 20, 50]]],
  ['Ice cream sundae', '🍨', 5, 12, [['an extra scoop', 2, 4], ['sprinkles', 1, 2], ['whipped cream', 1, 3], ['a gold spoon', 15, 40]]],
  ['Go-kart', '🏎️', 400, 1500, [['a racing helmet', 40, 150], ['a turbo button', 20, 80], ['a roll cage', 100, 300], ['flame decals', 10, 30]]],
  ['Snow globe', '🔮', 10, 40, [['it plays music', 8, 20], ['real glitter snow', 2, 6], ['your town inside', 25, 70], ['a wooden base', 5, 15]]],
  ['Pirate ship playset', '🏴‍☠️', 30, 120, [['a cannon that fires', 10, 25], ['twelve pirates', 8, 20], ['a treasure map', 3, 8], ['a sea monster', 10, 30]]],
  ['Pet hamster home', '🐹', 20, 80, [['a running wheel', 5, 15], ['a tube maze', 15, 40], ['a tiny hammock', 3, 10], ['a water slide', 10, 25]]],
  ['Movie night', '🎬', 20, 60, [['big popcorn', 6, 12], ['VIP seats', 10, 30], ['a hot dog', 4, 9], ['3D glasses', 2, 5]]],
  ['Lemonade stand', '🍋', 30, 120, [['a sun umbrella', 15, 40], ['a cash box', 10, 25], ['a giant jug', 10, 30], ['a hand-painted sign', 5, 20]]],
  ['Rocket model kit', '🚀', 20, 90, [['real launch engines', 15, 40], ['a parachute', 5, 15], ['a launch pad', 20, 50], ['glow paint', 5, 12]]],
  ['Bouncy castle', '🏰', 200, 800, [['a slide', 80, 250], ['a blower', 60, 150], ['a ball pit', 40, 120], ['a shade roof', 30, 90]]],
];

/** A new item: a base and two different extras, with this time's price. */
export function makeItem(rng, avoid = []) {
  let i;
  do i = Math.floor(rng() * ITEMS.length); while (avoid.includes(i) && avoid.length < ITEMS.length);
  const [name, emoji, lo, hi, extras] = ITEMS[i];
  const a = Math.floor(rng() * extras.length);
  let b = Math.floor(rng() * (extras.length - 1));
  if (b >= a) b++;
  const pick = (l, h) => l + Math.floor(rng() * (h - l + 1));
  const parts = [[name, lo, hi], extras[a], extras[b]];
  const prices = parts.map(([, l, h]) => pick(l, h));
  return { index: i, name, emoji, extras: [extras[a][0], extras[b][0]], parts: parts.map((p) => p.slice()), prices, price: prices.reduce((x, y) => x + y, 0) };
}
