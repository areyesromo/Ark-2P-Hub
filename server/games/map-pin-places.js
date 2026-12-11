// Map Pin: the places to find, as name | kind | country (a hint shown with it) | latitude | longitude.

const rows = `
Tokyo|city|Japan|35.68|139.69
Delhi|city|India|28.61|77.21
Shanghai|city|China|31.23|121.47
São Paulo|city|Brazil|-23.55|-46.63
Mexico City|city|Mexico|19.43|-99.13
Cairo|city|Egypt|30.04|31.24
Mumbai|city|India|19.08|72.88
Beijing|city|China|39.90|116.40
Dhaka|city|Bangladesh|23.81|90.41
New York|city|United States|40.71|-74.01
Karachi|city|Pakistan|24.86|67.01
Buenos Aires|city|Argentina|-34.60|-58.38
Istanbul|city|Turkey|41.01|28.98
Manila|city|Philippines|14.60|120.98
Lagos|city|Nigeria|6.52|3.38
Rio de Janeiro|city|Brazil|-22.91|-43.17
Los Angeles|city|United States|34.05|-118.24
Moscow|city|Russia|55.76|37.62
Paris|city|France|48.86|2.35
London|city|United Kingdom|51.51|-0.13
Bangkok|city|Thailand|13.76|100.50
Lima|city|Peru|-12.05|-77.04
Jakarta|city|Indonesia|-6.21|106.85
Seoul|city|South Korea|37.57|126.98
Sydney|city|Australia|-33.87|151.21
Johannesburg|city|South Africa|-26.20|28.05
Cape Town|city|South Africa|-33.92|18.42
Nairobi|city|Kenya|-1.29|36.82
Toronto|city|Canada|43.65|-79.38
Vancouver|city|Canada|49.28|-123.12
Chicago|city|United States|41.88|-87.63
Miami|city|United States|25.76|-80.19
Madrid|city|Spain|40.42|-3.70
Rome|city|Italy|41.90|12.50
Berlin|city|Germany|52.52|13.40
Stockholm|city|Sweden|59.33|18.07
Reykjavík|city|Iceland|64.15|-21.94
Dubai|city|United Arab Emirates|25.20|55.27
Singapore|city|Singapore|1.35|103.82
Hong Kong|city|China|22.32|114.17
Auckland|city|New Zealand|-36.85|174.76
Honolulu|city|United States|21.31|-157.86
Anchorage|city|United States|61.22|-149.90
Santiago|city|Chile|-33.45|-70.67
Bogotá|city|Colombia|4.71|-74.07
Havana|city|Cuba|23.11|-82.37
Casablanca|city|Morocco|33.57|-7.59
Athens|city|Greece|37.98|23.73
Tehran|city|Iran|35.69|51.39
Ulaanbaatar|city|Mongolia|47.89|106.91
Perth|city|Australia|-31.95|115.86
Lisbon|city|Portugal|38.72|-9.14
Kyiv|city|Ukraine|50.45|30.52
Addis Ababa|city|Ethiopia|9.03|38.74
Kinshasa|city|DR Congo|-4.44|15.27
Dakar|city|Senegal|14.72|-17.47
Denver|city|United States|39.74|-104.99
Vladivostok|city|Russia|43.12|131.89
Novosibirsk|city|Russia|55.01|82.93
Riyadh|city|Saudi Arabia|24.71|46.68
Timbuktu|city|Mali|16.77|-3.01
Venice|city|Italy|45.44|12.32
Statue of Liberty|landmark|United States|40.69|-74.04
Great Pyramid of Giza|landmark|Egypt|29.98|31.13
Taj Mahal|landmark|India|27.18|78.04
Machu Picchu|landmark|Peru|-13.16|-72.55
Great Wall at Badaling|landmark|China|40.36|116.02
Mount Everest|landmark|Nepal and China|27.99|86.93
Grand Canyon|landmark|United States|36.11|-112.11
Niagara Falls|landmark|Canada and United States|43.08|-79.07
Victoria Falls|landmark|Zambia and Zimbabwe|-17.92|25.86
Uluru|landmark|Australia|-25.34|131.04
Mount Kilimanjaro|landmark|Tanzania|-3.07|37.36
Petra|landmark|Jordan|30.33|35.44
Angkor Wat|landmark|Cambodia|13.41|103.87
Chichén Itzá|landmark|Mexico|20.68|-88.57
Stonehenge|landmark|United Kingdom|51.18|-1.83
Mount Fuji|landmark|Japan|35.36|138.73
Easter Island statues|landmark|Chile|-27.12|-109.37
Galápagos Islands|landmark|Ecuador|-0.95|-90.97
Iguazu Falls|landmark|Argentina and Brazil|-25.69|-54.44
Sagrada Família|landmark|Spain|41.40|2.17
Neuschwanstein Castle|landmark|Germany|47.56|10.75
Leaning Tower of Pisa|landmark|Italy|43.72|10.40
Great Barrier Reef|landmark|Australia|-18.29|147.70
Mount Rushmore|landmark|United States|43.88|-103.46
Yellowstone|landmark|United States|44.43|-110.59
Panama Canal|landmark|Panama|9.08|-79.68
Suez Canal|landmark|Egypt|30.60|32.33
Matterhorn|landmark|Switzerland and Italy|45.98|7.66
Lake Baikal|landmark|Russia|53.50|108.00
Dead Sea|landmark|Israel and Jordan|31.50|35.50
North Cape|landmark|Norway|71.17|25.78
Cape Horn|landmark|Chile|-55.98|-67.27
Bora Bora|landmark|French Polynesia|-16.50|-151.74
Golden Temple|landmark|India|31.62|74.88
Borobudur|landmark|Indonesia|-7.61|110.20
Ha Long Bay|landmark|Vietnam|20.91|107.18
Banff|landmark|Canada|51.18|-115.57
Serengeti|landmark|Tanzania|-2.33|34.83
Mount Etna|landmark|Italy|37.75|14.99
`;

export const PLACES = rows.trim().split('\n').map((line) => {
  const [name, kind, country, lat, lon] = line.split('|');
  return { name, kind, country, lat: Number(lat), lon: Number(lon) };
});

/** Great-circle distance in km. */
export function km(a, b) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
