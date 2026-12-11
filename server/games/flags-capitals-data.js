// Flags and Capitals: the countries. `flag` means the TV can draw its flag (public/games/flags-capitals/flags.js
// draws them as simple shapes, since Windows has no flag emoji); the rest only come up in capital questions.
// Continents keep the wrong answers close: Africa, Americas, Asia, Europe, Oceania.

const rows = `
fr|France|Paris|Europe|1
it|Italy|Rome|Europe|1
ie|Ireland|Dublin|Europe|1
be|Belgium|Brussels|Europe|1
ro|Romania|Bucharest|Europe|1
de|Germany|Berlin|Europe|1
nl|Netherlands|Amsterdam|Europe|1
ru|Russia|Moscow|Europe|1
at|Austria|Vienna|Europe|1
hu|Hungary|Budapest|Europe|1
bg|Bulgaria|Sofia|Europe|1
ee|Estonia|Tallinn|Europe|1
lt|Lithuania|Vilnius|Europe|1
lv|Latvia|Riga|Europe|1
ua|Ukraine|Kyiv|Europe|1
pl|Poland|Warsaw|Europe|1
se|Sweden|Stockholm|Europe|1
no|Norway|Oslo|Europe|1
dk|Denmark|Copenhagen|Europe|1
fi|Finland|Helsinki|Europe|1
is|Iceland|Reykjavík|Europe|1
ch|Switzerland|Bern|Europe|1
gr|Greece|Athens|Europe|1
cz|Czechia|Prague|Europe|1
gb|United Kingdom|London|Europe|1
es|Spain|Madrid|Europe|1
pt|Portugal|Lisbon|Europe|1
ge|Georgia|Tbilisi|Asia|1
am|Armenia|Yerevan|Asia|1
jp|Japan|Tokyo|Asia|1
bd|Bangladesh|Dhaka|Asia|1
cn|China|Beijing|Asia|1
vn|Vietnam|Hanoi|Asia|1
in|India|New Delhi|Asia|1
id|Indonesia|Jakarta|Asia|1
th|Thailand|Bangkok|Asia|1
tr|Turkey|Ankara|Asia|1
la|Laos|Vientiane|Asia|1
ae|United Arab Emirates|Abu Dhabi|Asia|1
lb|Lebanon|Beirut|Asia|1
ph|Philippines|Manila|Asia|1
pk|Pakistan|Islamabad|Asia|1
sg|Singapore|Singapore|Asia|1
ng|Nigeria|Abuja|Africa|1
gh|Ghana|Accra|Africa|1
ml|Mali|Bamako|Africa|1
sn|Senegal|Dakar|Africa|1
et|Ethiopia|Addis Ababa|Africa|1
eg|Egypt|Cairo|Africa|1
sl|Sierra Leone|Freetown|Africa|1
ga|Gabon|Libreville|Africa|1
bw|Botswana|Gaborone|Africa|1
mu|Mauritius|Port Louis|Africa|1
ma|Morocco|Rabat|Africa|1
ci|Ivory Coast|Yamoussoukro|Africa|1
so|Somalia|Mogadishu|Africa|1
dz|Algeria|Algiers|Africa|1
tn|Tunisia|Tunis|Africa|1
us|United States|Washington, D.C.|Americas|1
co|Colombia|Bogotá|Americas|1
pe|Peru|Lima|Americas|1
ar|Argentina|Buenos Aires|Americas|1
cl|Chile|Santiago|Americas|1
cu|Cuba|Havana|Americas|1
br|Brazil|Brasília|Americas|1
jm|Jamaica|Kingston|Americas|1
hn|Honduras|Tegucigalpa|Americas|1
mx|Mexico|Mexico City|Americas|1
bs|Bahamas|Nassau|Americas|1
ca|Canada|Ottawa|Americas|0
ve|Venezuela|Caracas|Americas|0
ec|Ecuador|Quito|Americas|0
uy|Uruguay|Montevideo|Americas|0
py|Paraguay|Asunción|Americas|0
cr|Costa Rica|San José|Americas|0
do|Dominican Republic|Santo Domingo|Americas|0
ht|Haiti|Port-au-Prince|Americas|0
ni|Nicaragua|Managua|Americas|0
au|Australia|Canberra|Oceania|0
nz|New Zealand|Wellington|Oceania|0
fj|Fiji|Suva|Oceania|0
pg|Papua New Guinea|Port Moresby|Oceania|0
ws|Samoa|Apia|Oceania|0
za|South Africa|Pretoria|Africa|0
ke|Kenya|Nairobi|Africa|0
zw|Zimbabwe|Harare|Africa|0
zm|Zambia|Lusaka|Africa|0
ug|Uganda|Kampala|Africa|0
ao|Angola|Luanda|Africa|0
sd|Sudan|Khartoum|Africa|0
ly|Libya|Tripoli|Africa|0
mg|Madagascar|Antananarivo|Africa|0
sa|Saudi Arabia|Riyadh|Asia|0
ir|Iran|Tehran|Asia|0
iq|Iraq|Baghdad|Asia|0
kr|South Korea|Seoul|Asia|0
my|Malaysia|Kuala Lumpur|Asia|0
kz|Kazakhstan|Astana|Asia|0
af|Afghanistan|Kabul|Asia|0
np|Nepal|Kathmandu|Asia|0
kh|Cambodia|Phnom Penh|Asia|0
sy|Syria|Damascus|Asia|0
jo|Jordan|Amman|Asia|0
qa|Qatar|Doha|Asia|0
hr|Croatia|Zagreb|Europe|0
rs|Serbia|Belgrade|Europe|0
sk|Slovakia|Bratislava|Europe|0
si|Slovenia|Ljubljana|Europe|0
al|Albania|Tirana|Europe|0
by|Belarus|Minsk|Europe|0
md|Moldova|Chișinău|Europe|0
cy|Cyprus|Nicosia|Europe|0
mt|Malta|Valletta|Europe|0
`;

export const COUNTRIES = rows.trim().split('\n').map((line) => {
  const [code, name, capital, cont, flag] = line.split('|');
  return { code, name, capital, cont, flag: flag === '1' };
});
