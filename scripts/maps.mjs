// Pin Drop's maps and places: writes src/games/pindrop/{world,us,places}.json. Run it only to change
// the lists below or the detail of the maps; the results are committed. The sources are big, so they
// aren't dependencies of the app. Install them in a folder of their own and point this at it:
//   mkdir /tmp/geo && cd /tmp/geo && npm init -y && npm i world-atlas us-atlas world-countries all-the-cities topojson-client topojson-simplify d3-geo
//   node scripts/maps.mjs /tmp/geo
// Shapes: Natural Earth and US Census (public domain) via world-atlas and us-atlas (ISC). City
// spots: GeoNames (CC BY 4.0) via all-the-cities (MIT). Country facts: world-countries (ODbL).
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";

const from = createRequire(resolve(process.argv[2] ?? ".", "x.js"));
const countries = from("world-countries");
const cities = from("all-the-cities");
const { feature, quantize } = { ...from("topojson-client") };
const { presimplify, simplify, filter, sphericalTriangleArea, sphericalRingArea } = from("topojson-simplify");
const { geoCentroid, geoArea } = from("d3-geo");
const OUT = new URL("../src/games/pindrop/", import.meta.url);

// ---------- what gets asked: "easy" ones first, then the rest ----------

const EASY_COUNTRIES = "US CA MX BR AR CL PE CO CU GB IE FR ES PT IT DE NL BE CH AT GR NO SE FI DK IS PL UA RU TR EG MA ZA KE NG ET MG SA IL IR IQ AF PK IN CN MN JP KR KP TH VN PH ID MY AU NZ".split(" ");
/** UN members smaller than this (km²) are too small to tap on a phone. */
const MIN_AREA = 9000;

const US_EASY = "New York City,NY|Los Angeles,CA|Chicago,IL|Houston,TX|Dallas,TX|San Antonio,TX|Austin,TX|Phoenix,AZ|Philadelphia,PA|San Diego,CA|San Francisco,CA|Seattle,WA|Portland,OR|Las Vegas,NV|Denver,CO|Salt Lake City,UT|Miami,FL|Orlando,FL|Tampa,FL|Atlanta,GA|New Orleans,LA|Nashville,TN|Memphis,TN|St. Louis,MO|Kansas City,MO|Minneapolis,MN|Milwaukee,WI|Detroit,MI|Cleveland,OH|Indianapolis,IN|Pittsburgh,PA|Boston,MA|Washington,DC|Baltimore,MD|Charlotte,NC|Honolulu,HI|Anchorage,AK|Oklahoma City,OK|Albuquerque,NM|Boise,ID";
const US_MORE = "Sacramento,CA|Fresno,CA|San Jose,CA|El Paso,TX|Lubbock,TX|Corpus Christi,TX|Tucson,AZ|Flagstaff,AZ|Reno,NV|Spokane,WA|Eugene,OR|Provo,UT|Moab,UT|Colorado Springs,CO|Santa Fe,NM|Cheyenne,WY|Jackson,WY|Billings,MT|Missoula,MT|Bismarck,ND|Fargo,ND|Rapid City,SD|Sioux Falls,SD|Omaha,NE|Lincoln,NE|Wichita,KS|Tulsa,OK|Little Rock,AR|Des Moines,IA|Duluth,MN|Madison,WI|Green Bay,WI|Grand Rapids,MI|Columbus,OH|Cincinnati,OH|Louisville,KY|Knoxville,TN|Birmingham,AL|Mobile,AL|Jackson,MS|Baton Rouge,LA|Jacksonville,FL|Tallahassee,FL|Key West,FL|Savannah,GA|Charleston,SC|Raleigh,NC|Asheville,NC|Richmond,VA|Virginia Beach,VA|Charleston,WV|Atlantic City,NJ|Hartford,CT|Providence,RI|Buffalo,NY|Albany,NY|Burlington,VT|Portland,ME|Bangor,ME|Juneau,AK|Fairbanks,AK|Hilo,HI";
const WORLD_EASY = "London,GB|Paris,FR|Rome,IT|Madrid,ES|Barcelona,ES|Berlin,DE|Amsterdam,NL|Athens,GR|Dublin,IE|Lisbon,PT|Vienna,AT|Stockholm,SE|Oslo,NO|Copenhagen,DK|Moscow,RU|Istanbul,TR|Cairo,EG|Cape Town,ZA|Nairobi,KE|Jerusalem,IL|Dubai,AE|Mumbai,IN|New Delhi,IN|Beijing,CN|Shanghai,CN|Hong Kong,HK|Tokyo,JP|Seoul,KR|Bangkok,TH|Singapore,SG|Manila,PH|Sydney,AU|Melbourne,AU|Auckland,NZ|New York City,US,NY|Los Angeles,US,CA|Honolulu,US,HI|Mexico City,MX|Toronto,CA|Vancouver,CA|Havana,CU|Rio de Janeiro,BR|Buenos Aires,AR|Lima,PE|Reykjavík,IS";
const WORLD_MORE = "Edinburgh,GB|Venice,IT|Naples,IT|Munich,DE|Prague,CZ|Budapest,HU|Warsaw,PL|Kyiv,UA|Helsinki,FI|Brussels,BE|Zürich,CH|Bucharest,RO|Belgrade,RS|Sofia,BG|Saint Petersburg,RU|Vladivostok,RU|Novosibirsk,RU|Ankara,TR|Baghdad,IQ|Tehran,IR|Riyadh,SA|Kabul,AF|Karachi,PK|Kolkata,IN|Chennai,IN|Bengaluru,IN|Kathmandu,NP|Dhaka,BD|Colombo,LK|Yangon,MM|Hanoi,VN|Ho Chi Minh City,VN|Kuala Lumpur,MY|Jakarta,ID|Taipei,TW|Osaka,JP|Sapporo,JP|Ulan Bator,MN|Perth,AU|Brisbane,AU|Darwin,AU|Wellington,NZ|Suva,FJ|Casablanca,MA|Marrakesh,MA|Algiers,DZ|Tunis,TN|Tripoli,LY|Khartoum,SD|Addis Ababa,ET|Lagos,NG|Accra,GH|Dakar,SN|Kinshasa,CD|Luanda,AO|Johannesburg,ZA|Antananarivo,MG|Bogotá,CO|Caracas,VE|Quito,EC|La Paz,BO|Santiago,CL|Brasília,BR|São Paulo,BR|Montevideo,UY|Panamá,PA|San José,CR|Kingston,JM|Montréal,CA|Calgary,CA|Nuuk,GL";
/** Lists above -> GeoNames, and lists above -> what the game says. */
const GEONAMES = { Washington: "Washington, D.C." };
const SAY = { "Ulan Bator": "Ulaanbaatar", "Panamá": "Panama City", "Marrakesh": "Marrakech" };

const CONTINENT = (c) =>
  c.cca2 === "AU" ? "au" : c.region === "Africa" ? "af" : c.region === "Asia" ? "as" : c.region === "Europe" ? "eu" : c.region === "Antarctic" && c.cca2 === "AQ" ? "an" : c.region === "Americas" ? (c.subregion === "South America" ? "sa" : "na") : null;
const CONTINENTS = { na: ["North America", "🌎"], sa: ["South America", "🌎"], eu: ["Europe", "🌍"], af: ["Africa", "🌍"], as: ["Asia", "🌏"], au: ["Australia", "🦘"], an: ["Antarctica", "🐧"] };
const OCEANS = { pacific: ["Pacific Ocean", "🐋"], atlantic: ["Atlantic Ocean", "🚢"], indian: ["Indian Ocean", "🐠"], arctic: ["Arctic Ocean", "🧊"], southern: ["Southern Ocean", "🐧"] };

// ---------- maps ----------

const STERADIAN = 510_065_600 / (4 * Math.PI); // km²
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, "");
const round = (n, k = 1e3) => Math.round(n * k) / k;

/** Simplify on the sphere: keep points worth `km2`, drop islands under `island` km² (never a shape's biggest). */
function lighten(topo, name, km2, island, q) {
  let t = presimplify(topo, sphericalTriangleArea);
  t = simplify(t, km2 / STERADIAN);
  const areaOf = (ring) => {
    const a = sphericalRingArea(feature(t, { type: "Polygon", arcs: [ring] }).geometry.coordinates[0], false);
    return Math.min(a, 4 * Math.PI - a);
  };
  const biggest = new Set();
  for (const g of t.objects[name].geometries) {
    const rings = (g.type === "Polygon" ? [g.arcs] : (g.arcs ?? [])).map((p) => p[0]);
    if (rings.length) biggest.add(String(rings.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a))));
  }
  t = filter(t, (ring) => biggest.has(String(ring)) || areaOf(ring) > island / STERADIAN);
  for (const g of t.objects[name].geometries) delete g.properties;
  return quantize(t, q);
}

/** Move the rings of `geom` that `pick` chooses into a feature of their own. */
function splitOff(topo, geoms, id, pick, into) {
  const g = geoms.find((x) => x.id === id);
  const stay = [], go = [];
  for (const poly of g.arcs) {
    const c = geoCentroid(feature(topo, { type: "Polygon", arcs: poly }));
    (pick(c) ? go : stay).push(poly);
  }
  if (!go.length) throw new Error(`nothing to split off ${id}`);
  g.arcs = stay;
  const there = into && geoms.find((x) => x.id === into);
  if (there) { if (there.type === "Polygon") { there.type = "MultiPolygon"; there.arcs = [there.arcs]; } there.arcs.push(...go); }
  else geoms.push({ type: "MultiPolygon", id: into, arcs: go });
}

const w = structuredClone(from("world-atlas/countries-50m.json"));
delete w.objects.land;
const geoms = w.objects.countries.geometries;
for (const g of geoms) g.id ??= slug(g.properties.name);
// France's far-off parts aren't in Europe; Crimea goes where the UN puts it
splitOff(w, geoms, "250", ([x]) => x < -30 || x > 20, "overseas");
splitOff(w, geoms, "643", ([x, y]) => x > 32 && x < 37 && y > 44 && y < 46.5, "804");
// Antarctica's outline comes with a seam around the pole, a ring of no size: only the coast matters
const icy = geoms.find((g) => g.id === "010");
const isSeam = (ring) => feature(w, { type: "Polygon", arcs: [ring] }).geometry.coordinates[0].every(([, y]) => y < -89.9);
icy.arcs = icy.arcs.map((poly) => poly.filter((ring) => !isSeam(ring))).filter((poly) => poly.length);
const world = lighten(w, "countries", 350, 1500, 1e4);

const u = structuredClone(from("us-atlas/states-10m.json"));
delete u.objects.nation;
u.objects.states.geometries = u.objects.states.geometries.filter((g) => Number(g.id) <= 56);
const stateNames = Object.fromEntries(u.objects.states.geometries.map((g) => [g.id, g.properties.name]));
const us = lighten(u, "states", 25, 60, 1e4);

// ---------- places ----------

const ids = new Set(world.objects.countries.geometries.map((g) => g.id));
const flag = (cca2) => countries.find((c) => c.cca2 === cca2)?.flag ?? "📍";
const nameOf = (cca2) => ({ US: "USA", GB: "United Kingdom", CD: "DR Congo", CG: "Republic of the Congo" })[cca2] ?? countries.find((c) => c.cca2 === cca2).name.common;
const extra = { SO: ["somaliland"], CY: ["ncyprus"] };

const places = [];
for (const [k, [name, emoji]] of Object.entries(CONTINENTS)) {
  const shapes = countries.filter((c) => CONTINENT(c) === k && c.cca2 !== "RU" && ids.has(c.ccn3)).map((c) => c.ccn3);
  if (k === "af") shapes.push("somaliland");
  if (k === "sa") shapes.push("overseas");
  if (k === "eu" && ids.has("kosovo")) shapes.push("kosovo");
  places.push({ id: `continent:${k}`, level: "continents", name, emoji, easy: true, shapes, ...(k === "eu" ? { russia: "west" } : k === "as" ? { russia: "east" } : {}) });
}
for (const [k, [name, emoji]] of Object.entries(OCEANS)) places.push({ id: `ocean:${k}`, level: "continents", name, emoji, easy: true, ocean: k });
for (const g of us.objects.states.geometries) if (g.id !== "11") places.push({ id: `state:${g.id}`, level: "states", name: stateNames[g.id], easy: true, shapes: [g.id] });
for (const c of countries) {
  if (!c.unMember || !ids.has(c.ccn3)) continue;
  const easy = EASY_COUNTRIES.includes(c.cca2);
  if (!easy && c.area < MIN_AREA) continue;
  places.push({ id: `country:${c.cca2}`, level: "countries", name: nameOf(c.cca2), emoji: c.flag, easy, shapes: [c.ccn3, ...(extra[c.cca2] ?? []).filter((x) => ids.has(x))] });
}

const find = (name, cc, admin) => {
  const n = GEONAMES[name] ?? name;
  const plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const hits = cities.filter((c) => c.country === cc && (!admin || c.adminCode === admin) && plain(c.name) === plain(n)).sort((a, b) => b.population - a.population);
  if (!hits.length) throw new Error(`no city ${name}, ${cc} ${admin ?? ""}`);
  return hits[0].loc.coordinates.map((x) => round(x));
};
const ABBR = Object.fromEntries(Object.entries({ AL: 1, AK: 2, AZ: 4, AR: 5, CA: 6, CO: 8, CT: 9, DE: 10, DC: 11, FL: 12, GA: 13, HI: 15, ID: 16, IL: 17, IN: 18, IA: 19, KS: 20, KY: 21, LA: 22, ME: 23, MD: 24, MA: 25, MI: 26, MN: 27, MS: 28, MO: 29, MT: 30, NE: 31, NV: 32, NH: 33, NJ: 34, NM: 35, NY: 36, NC: 37, ND: 38, OH: 39, OK: 40, OR: 41, PA: 42, RI: 44, SC: 45, SD: 46, TN: 47, TX: 48, UT: 49, VT: 50, VA: 51, WA: 53, WV: 54, WI: 55, WY: 56 }).map(([k, v]) => [k, stateNames[String(v).padStart(2, "0")]]));
for (const [list, easy] of [[US_EASY, true], [US_MORE, false]])
  for (const line of list.split("|")) {
    const [city, st] = line.split(",");
    places.push({ id: `uscity:${slug(city)}-${st.toLowerCase()}`, level: "uscities", name: city, where: st === "DC" || city === "New York City" ? undefined : ABBR[st], easy, at: find(city, "US", st) });
  }
places.find((p) => p.id === "uscity:washington-dc").name = "Washington, D.C.";
for (const [list, easy] of [[WORLD_EASY, true], [WORLD_MORE, false]])
  for (const line of list.split("|")) {
    const [city, cc, st] = line.split(",");
    const country = nameOf(cc);
    places.push({ id: `city:${slug(city.normalize("NFD"))}-${cc.toLowerCase()}`, level: "cities", name: SAY[city] ?? city, where: country === city ? undefined : country, emoji: flag(cc), easy, at: find(city, cc, st) });
  }

const count = {};
for (const p of places) (count[p.level] ??= [0, 0])[p.easy ? 0 : 1]++;
console.log(count);
for (const [f, v] of [["world.json", JSON.stringify(world)], ["us.json", JSON.stringify(us)], ["places.json", "[\n" + places.map((p) => JSON.stringify(p)).join(",\n") + "\n]\n"]]) {
  await writeFile(new URL(f, OUT), v);
  console.log(f, (v.length / 1024).toFixed(0) + " KB");
}
