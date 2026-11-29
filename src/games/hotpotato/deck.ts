// Hot Potato's decks. Picture rounds: each category has picture things that belong only to it, so a
// tile from another category is always wrong (no "bat" in animals and sports). Say-it rounds: a
// prompt the holder answers out loud before they can throw (the room keeps them honest).

export interface Thing { readonly text: string; readonly emoji: string }

export interface PictureCategory {
  readonly id: string;
  readonly label: string;
  readonly emoji: string;
  /** "an animal", for "Tap an animal!". */
  readonly a: string;
  readonly things: ReadonlyArray<Thing>;
}

export interface SayPrompt {
  readonly id: string;
  readonly emoji: string;
  /** "an animal", for "Say an animal!". */
  readonly a: string;
  /** Too hard for a six-year-old: left out of the "little ones" deck. */
  readonly big?: boolean;
}

const t = (list: string): Thing[] =>
  list.trim().split(/\s*,\s*/).map((pair) => {
    const [text, emoji] = pair.split(":");
    return { text, emoji };
  });

export const PICTURES: ReadonlyArray<PictureCategory> = [
  {
    id: "animals", label: "Animals", emoji: "🐾", a: "an animal",
    things: t(`dog:🐶, cat:🐱, cow:🐮, pig:🐷, lion:🦁, tiger:🐯, frog:🐸, monkey:🐒, elephant:🐘, giraffe:🦒,
      zebra:🦓, penguin:🐧, rabbit:🐰, bear:🐻, horse:🐴, shark:🦈, octopus:🐙, turtle:🐢, owl:🦉, fox:🦊`),
  },
  {
    id: "food", label: "Food", emoji: "🍽️", a: "food",
    things: t(`apple:🍎, banana:🍌, pizza:🍕, cookie:🍪, carrot:🥕, cheese:🧀, grapes:🍇, burger:🍔, ice cream:🍦,
      donut:🍩, strawberry:🍓, broccoli:🥦, taco:🌮, corn:🌽, pancakes:🥞, watermelon:🍉, bread:🍞, egg:🥚`),
  },
  {
    id: "go", label: "Things that go", emoji: "🛞", a: "something that goes",
    things: t(`car:🚗, bus:🚌, train:🚂, plane:✈️, boat:⛵, bike:🚲, rocket:🚀, tractor:🚜, fire truck:🚒,
      helicopter:🚁, scooter:🛴, police car:🚓, ambulance:🚑, motorcycle:🏍️, ship:🚢, skateboard:🛹`),
  },
  {
    id: "clothes", label: "Clothes", emoji: "👕", a: "something you wear",
    things: t(`t-shirt:👕, jeans:👖, dress:👗, socks:🧦, hat:🎩, cap:🧢, shoe:👟, boot:🥾, gloves:🧤,
      scarf:🧣, coat:🧥, glasses:👓, crown:👑, swimsuit:🩱, shorts:🩳`),
  },
  {
    id: "sky", label: "Up in the sky", emoji: "☁️", a: "something in the sky",
    things: t(`sun:☀️, moon:🌙, star:⭐, cloud:☁️, rainbow:🌈, lightning:⚡, comet:☄️, planet:🪐, kite:🪁, balloon:🎈`),
  },
  {
    id: "play", label: "Toys and games", emoji: "🧸", a: "a toy",
    things: t(`teddy bear:🧸, ball:⚽, blocks:🧱, yo-yo:🪀, puzzle:🧩, dice:🎲, doll:🪆, video game:🎮,
      basketball:🏀, jump rope:🪢, crayons:🖍️, robot:🤖`),
  },
  {
    id: "music", label: "Music makers", emoji: "🎵", a: "something that makes music",
    things: t(`guitar:🎸, drum:🥁, piano:🎹, trumpet:🎺, violin:🎻, saxophone:🎷, bell:🔔, microphone:🎤, banjo:🪕, maracas:🪇`),
  },
];

export const SAY: ReadonlyArray<SayPrompt> = [
  { id: "animal", emoji: "🐾", a: "an animal" },
  { id: "color", emoji: "🎨", a: "a color" },
  { id: "fruit", emoji: "🍓", a: "a fruit" },
  { id: "food", emoji: "😋", a: "a food you like" },
  { id: "toy", emoji: "🧸", a: "a toy" },
  { id: "number", emoji: "🔢", a: "a number bigger than ten" },
  { id: "ocean", emoji: "🌊", a: "something in the ocean" },
  { id: "kitchen", emoji: "🍳", a: "something in the kitchen" },
  { id: "zoo", emoji: "🦒", a: "a zoo animal" },
  { id: "sound", emoji: "🔊", a: "an animal sound" },
  { id: "body", emoji: "🦶", a: "a body part" },
  { id: "cartoon", emoji: "📺", a: "a cartoon character" },
  { id: "sweet", emoji: "🍬", a: "a candy" },
  { id: "cereal", emoji: "🥣", a: "a breakfast cereal", big: true },
  { id: "state", emoji: "🗺️", a: "a US state", big: true },
  { id: "sport", emoji: "🏅", a: "a sport", big: true },
  { id: "country", emoji: "🌍", a: "a country", big: true },
  { id: "s-name", emoji: "🐍", a: "a name that starts with S", big: true },
  { id: "pet-name", emoji: "🐕", a: "a good name for a dog" },
  { id: "superhero", emoji: "🦸", a: "a superhero", big: true },
];

export const pictureById = (id: string): PictureCategory | undefined => PICTURES.find((c) => c.id === id);
export const sayById = (id: string): SayPrompt | undefined => SAY.find((c) => c.id === id);

/** What the TV reads and prints for a round. */
export const tapLine = (a: string) => `Tap ${a}!`;
export const sayLine = (a: string) => `Say ${a}!`;
