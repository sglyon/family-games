// The hand-written half of the flag deck: which flags, how well known each one is, other names people
// type, and which flags get mixed up. scripts/flags.mjs reads FLAG_IDS to make the pictures and the
// facts about places (flags.json); run it after adding a flag here. Ids are ISO codes, "us-tx" for states.
//
// Afghanistan is left out: two flags are in use, and a game can't say which one is right.

const ids = (s: string) => s.trim().split(/\s+/);

/** How well known: 1 = most families have seen it, 3 = for flag fans. */
export const TIERS: Readonly<Record<1 | 2 | 3, ReadonlyArray<string>>> = {
  1: ids("us ca mx br ar gb ie fr es pt it de nl be ch se no fi dk gr pl ua tr ru eg za ke ng in cn jp kr au nz jm cu il sa pk vn th ph is at"),
  2: ids(`gb-eng gb-sct gb-wls cz hu ro hr rs sk bg ee lv lt lu va mc cl co pe ve ec uy py bo pa cr gt hn sv ni do ht pr tt bs bb
    ma dz tn et gh tz ug rw sn cm ci zw so sd iq ir jo lb sy ae qa kw np lk bd id my sg kh mn kp tw kz fj pg ge am cy mt ly mg`),
  3: ids(`al ad by ba md me mk si sm li xk gl az uz tm kg tj bh om ye ps bt mm la bn mv tl bz gy sr ag dm gd kn lc vc
    ao bj bw bf bi cv cf td km cg cd dj gq er sz ga gm gn gw ls lr mw ml mr mu mz na ne st sc sl ss tg zm ki mh fm nr pw ws sb to tv vu`),
};

export const STATES = ids(`al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy`).map((s) => `us-${s}`);

export const FLAG_IDS: ReadonlyArray<string> = [...TIERS[1], ...TIERS[2], ...TIERS[3], ...STATES];

/** Other names that count when someone types them (spelling slips are forgiven anyway). */
export const ALSO: Readonly<Record<string, ReadonlyArray<string>>> = {
  us: ["United States", "United States of America", "America", "US", "The States"],
  gb: ["UK", "Great Britain", "Britain", "Union Jack"],
  nl: ["Holland"],
  tr: ["Turkey"],
  kr: ["Korea", "Republic of Korea"],
  kp: ["DPRK"],
  cz: ["Czech Republic"],
  va: ["Vatican", "Holy See"],
  tt: ["Trinidad"],
  do: ["DR"],
  ae: ["UAE", "Emirates"],
  ci: ["Cote d'Ivoire"],
  sz: ["Swaziland"],
  cv: ["Cabo Verde"],
  cd: ["Democratic Republic of the Congo", "DRC", "Congo"],
  cg: ["Congo", "Congo Republic", "Congo Brazzaville"],
  cf: ["CAR"],
  mm: ["Burma"],
  mk: ["Macedonia"],
  tl: ["East Timor"],
  ba: ["Bosnia"],
  ag: ["Antigua"],
  kn: ["St Kitts and Nevis", "Saint Kitts", "St Kitts"],
  lc: ["St Lucia"],
  vc: ["St Vincent and the Grenadines", "Saint Vincent", "St Vincent"],
  st: ["Sao Tome"],
  pg: ["PNG", "Papua"],
  fm: ["Federated States of Micronesia"],
  sa: ["Saudi"],
  ps: ["State of Palestine"],
  "us-nc": ["N Carolina"],
  "us-sc": ["S Carolina"],
  "us-nd": ["N Dakota"],
  "us-sd": ["S Dakota"],
};

/** Flags so alike that a right-sounding wrong name counts, and both never show up in one question. */
export const TWINS: ReadonlyArray<ReadonlyArray<string>> = [["ro", "td"], ["id", "mc"]];
/** Tellable apart, but only by a shade: never both in one question. */
export const TOO_CLOSE: ReadonlyArray<ReadonlyArray<string>> = [...TWINS, ["nl", "lu"]];

/** Flags people mix up. Past the famous ones, the wrong choices come from here first. */
export const MIXUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ids("id pl sg gl at lv"), ids("mc pl mt"), ids("ro md ad"), ids("td md ml be"), ids("nl hr py fr ru"), ids("lu hr py ru"),
  ids("au nz fj tv"), ids("no is dk fi se"), ids("ie ci it in ne"), ids("it mx hu bg fr"), ids("ru sk si rs"), ids("ve co ec"),
  ids("sv ni hn gt ar"), ids("cu pr us cl"), ids("qa bh"), ids("ml gn sn cm gw"), ids("sd ps jo kw ae ss"), ids("ye iq sy eg"),
  ids("lr us my"), ids("tr tn pk dz"), ids("lt mm bo et gh"), ids("kp th cr"), ids("be de"), ids("ge gb-eng dk ch to"),
  ids("bf gw st gh tg"), ids("lc bs bb"), ids("vn ma cn so"), ids("al me rs"), ids("za vu gy"), ids("az uz tj ir"), ids("pw bd jp la"),
  ids("gb-sct jm bi"), ids("mk kg xk"), ids("ws tw to"), ids("sl ga gm uz"), ids("lb at pe ca"), ids("ke mw ly ug"), ids("bj mg gw"),
  ids("cg tz na kn tt"), ids("cd kn tt sb"), ids("et cm bj"), ids("ua kz pw se"), ids("by om mg"), ids("bw ee nr"), ids("cf cv mu"), ids("sa pk mr"),
  ids("kh mn la"), ids("fm so nr"), ids("gd dm sr"), ids("sm va ar il"), ids("bn bt lk"), ids("mh sc nr"), ids("rw pw kz"), ids("gq km dj sl"), ids("ls sz ke"),
  ids("zw mz ug"), ids("pg tl ao"), ids("vc bb sn"), ids("bz gt ht li"), ids("er km zm"),
  // states
  ids("us-al us-fl us-ar us-tn"), ids("us-tx us-nc us-ga us-ia"), ids("us-ny us-pa us-mi us-me us-vt"), ids("us-ks us-ne us-nh us-mt us-sd us-ky us-id"),
  ids("us-or us-wi us-ok us-mt us-ks"), ids("us-va us-ct us-nj us-ma us-de"), ids("us-co us-az us-nm us-md"), ids("us-la us-sc us-wy us-ca"),
  ids("us-hi us-oh us-mo us-ga"), ids("us-in us-ak us-nv us-ri us-nd"), ids("us-mn us-ut us-ms us-sc"), ids("us-wa us-sd us-nh us-ok"), ids("us-il us-wv us-ma us-ri us-ca"), ids("us-nd us-id us-mi us-pa"),
];

/** One true thing to notice, shown with the answer. */
export const FACTS: Readonly<Record<string, string>> = {
  us: "50 stars for the 50 states, and 13 stripes for the first 13 colonies.",
  ca: "The maple leaf has 11 points.",
  mx: "An eagle eats a snake on top of a cactus.",
  br: "The stars show the night sky over Rio de Janeiro.",
  ar: "The sun in the middle has a face.",
  uy: "The sun in the corner has a face.",
  gb: "It's three flags in one: the crosses of England, Scotland and Northern Ireland.",
  "gb-sct": "The white X is the cross of Saint Andrew.",
  "gb-wls": "It has a red dragon on it!",
  "gb-eng": "The red cross is the cross of Saint George.",
  ie: "The white in the middle stands for peace between the green and the orange.",
  pt: "The gold ball is an old tool sailors used to find their way by the stars.",
  ch: "It's a square! Only Vatican City has a square one too.",
  va: "It's a square! Only Switzerland has a square one too.",
  dk: "It's the oldest country flag still in use. Norway, Sweden, Finland and Iceland have the same kind of cross.",
  is: "Red for volcano fire, white for ice and snow, and blue for the mountains.",
  gr: "Nine blue and white stripes, and a cross.",
  ua: "Think of blue sky over yellow wheat fields.",
  za: "It has six colors.",
  ke: "A shield and two spears are in the middle.",
  sz: "A shield and spears lie across the middle.",
  ng: "The green stands for its forests and farmland.",
  in: "The blue wheel has 24 spokes.",
  cn: "One big star with four little stars around it.",
  jp: "The red circle is the sun.",
  kr: "The black lines in the corners stand for sky, earth, water and fire.",
  au: "The stars on the right are the Southern Cross, which you can see in Australia's night sky.",
  nz: "Four red stars make the Southern Cross. Australia's stars are white.",
  jm: "It has no red, white or blue in it.",
  il: "The star in the middle is the Star of David.",
  sa: "The writing is in Arabic, with a sword under it.",
  ph: "In a war, it's flown upside down, with the red on top.",
  al: "The eagle has two heads.",
  hr: "Look for the red and white checkerboard.",
  cy: "It has a map of the island on it.",
  xk: "It has a map of Kosovo on it.",
  py: "The front and the back have different pictures.",
  gt: "The bird is a quetzal, the national bird.",
  bb: "The black shape is the top of a trident, like a sea god's spear.",
  ec: "A condor spreads its wings on top.",
  lb: "The green tree is a cedar.",
  np: "It's the only country flag that isn't a rectangle.",
  lk: "A golden lion holds a sword.",
  kh: "The building is Angkor Wat, a very old temple.",
  my: "14 stripes, and a star with 14 points.",
  sg: "A moon and five little stars.",
  qa: "It's the widest country flag: more than twice as long as it is tall.",
  ug: "The bird is a crane with a crown of feathers.",
  zw: "The bird is an old stone carving found in Zimbabwe.",
  pg: "The bird is a bird-of-paradise.",
  kz: "An eagle flies under the sun.",
  kg: "The middle looks like the top of a yurt, a round tent, seen from inside.",
  bt: "It has a white dragon on it!",
  tm: "The stripe down the side has five carpet patterns.",
  ki: "A frigatebird flies over the sunrise and the sea.",
  dm: "The bird is a parrot, and it's purple!",
  gd: "The little shape on the left is a nutmeg, a spice that grows there.",
  lc: "The triangles stand for two tall, pointy mountains called the Pitons.",
  ls: "The black shape is a traditional Basotho hat.",
  gl: "It looks like the sun going down over the ice.",
  nr: "The yellow line is the equator. The star sits just below it, and so does the island.",
  ro: "Chad's flag is almost exactly the same!",
  td: "Romania's flag is almost exactly the same!",
  id: "Monaco's flag is almost exactly the same!",
  mc: "Indonesia's flag is almost exactly the same!",
  nl: "Luxembourg's looks a lot like it, with a lighter blue.",
  lu: "The Netherlands' looks a lot like it, with a darker blue.",
  pl: "White on top, red below. Turn it over and it looks like Indonesia's.",
  "us-ak": "A 13-year-old boy named Benny Benson designed it.",
  "us-az": "13 red and yellow rays, like the sun going down in the desert.",
  "us-ca": "The bear is a grizzly.",
  "us-co": "C is for Colorado.",
  "us-hi": "It's the only state flag with the British flag on it.",
  "us-in": "19 stars around a torch, because Indiana was the 19th state.",
  "us-la": "A mother pelican feeds her chicks.",
  "us-md": "The patterns come from the coats of arms of two old families.",
  "us-mn": "This one is new: Minnesota changed its flag in 2024. The star is the North Star.",
  "us-ms": "The flower is a magnolia. Mississippi changed to this flag in 2021.",
  "us-nm": "The red sun is a symbol of the Zia people.",
  "us-oh": "It's the only state flag that isn't a rectangle.",
  "us-or": "The back has a different picture: a beaver!",
  "us-ri": "The anchor stands for hope.",
  "us-sc": "The tree is a palmetto, a kind of palm.",
  "us-tn": "Three stars, for the three parts of Tennessee.",
  "us-tx": "One star: that's why Texas is called the Lone Star State.",
  "us-ut": "The beehive stands for working hard together. Utah changed to this flag in 2024.",
  "us-wa": "That's George Washington!",
  "us-wy": "The animal is a bison.",
};
