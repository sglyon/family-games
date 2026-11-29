// Twenty Questions: the secret things an answerer can pick. Every thing has a picture a 6-year-old
// knows, and is something you can ask good yes/no questions about ("Is it bigger than a car?",
// "Does it live in water?"). The category is the classic opening hint ("It's an animal").

export const CATS = ["animal", "food", "person", "thing", "place"] as const;
export type CatId = (typeof CATS)[number];

export const CAT_INFO: Record<CatId, { readonly emoji: string; readonly name: string; readonly hint: string }> = {
  animal: { emoji: "🐾", name: "Animals", hint: "It's an animal" },
  food: { emoji: "🍎", name: "Food", hint: "It's something to eat" },
  person: { emoji: "🧑", name: "People", hint: "It's a person (or pretend person)" },
  thing: { emoji: "📦", name: "Things", hint: "It's a thing" },
  place: { emoji: "🗺️", name: "Places", hint: "It's a place" },
};

export const isCat = (x: unknown): x is CatId => typeof x === "string" && (CATS as readonly string[]).includes(x);

export interface Thing { readonly id: string; readonly emoji: string; readonly word: string; readonly cat: CatId }

const raw: Record<CatId, string> = {
  animal: `🐶 Dog|🐱 Cat|🐘 Elephant|🦁 Lion|🐒 Monkey|🐸 Frog|🐍 Snake|🐧 Penguin|🦘 Kangaroo|🐰 Bunny|🦆 Duck|🐔 Chicken|🐄 Cow|🐷 Pig|🐴 Horse|🦒 Giraffe|🐢 Turtle|🦈 Shark|🐙 Octopus|🦋 Butterfly|🐝 Bee|🕷️ Spider|🦖 Dinosaur|🐻 Bear|🦉 Owl|🐬 Dolphin|🐳 Whale|🦓 Zebra|🐊 Crocodile|🦩 Flamingo|🐌 Snail|🦇 Bat|🐿️ Squirrel|🐼 Panda|🦜 Parrot|🐉 Dragon|🦄 Unicorn|🐑 Sheep|🐭 Mouse|🐟 Goldfish`,
  food: `🍕 Pizza|🍌 Banana|🍎 Apple|🍦 Ice cream|🍔 Burger|🌭 Hot dog|🍿 Popcorn|🥕 Carrot|🍉 Watermelon|🎂 Birthday cake|🍩 Donut|🥞 Pancakes|🍝 Spaghetti|🌮 Taco|🍪 Cookie|🥚 Egg|🧀 Cheese|🍋 Lemon|🌽 Corn|🍓 Strawberry|🍇 Grapes|🥦 Broccoli|🍞 Bread|🍫 Chocolate|🍭 Lollipop|🥪 Sandwich|🍟 French fries|🥛 Milk|🍯 Honey|🥜 Peanut|🍍 Pineapple|🥣 Cereal`,
  person: `👩‍🚒 Firefighter|👨‍🍳 Chef|👩‍⚕️ Doctor|👮 Police officer|🧑‍🚀 Astronaut|🧙 Wizard|🧜 Mermaid|🏴‍☠️ Pirate|🤴 King|👸 Queen|🤡 Clown|🥷 Ninja|👻 Ghost|🤖 Robot|👽 Alien|🧚 Fairy|🦸 Superhero|👶 Baby|🎅 Santa|🧑‍🌾 Farmer|🤠 Cowboy|🧑‍🏫 Teacher|🧑‍✈️ Pilot|🕵️ Detective|🎤 Singer`,
  thing: `🚀 Rocket|🚂 Train|✈️ Airplane|🚲 Bicycle|🚗 Car|🚁 Helicopter|⛵ Sailboat|🚒 Fire truck|🚌 School bus|⚽ Soccer ball|🎈 Balloon|🪁 Kite|🎸 Guitar|🥁 Drum|🎹 Piano|📱 Phone|⏰ Alarm clock|☂️ Umbrella|🔦 Flashlight|🪥 Toothbrush|🛁 Bathtub|🛏️ Bed|🧸 Teddy bear|🎁 Present|👑 Crown|🕶️ Sunglasses|🧦 Socks|🎩 Top hat|🗝️ Key|📚 Book|✏️ Pencil|✂️ Scissors|🔨 Hammer|🪑 Chair|🕯️ Candle|🎒 Backpack|📷 Camera|📺 Television|🧲 Magnet|⛄ Snowman`,
  place: `🏖️ Beach|🏰 Castle|⛺ Tent|🌋 Volcano|🏫 School|🏥 Hospital|🎪 Circus|🛝 Playground|🌲 Forest|🏔️ Mountain|🏝️ Island|🌙 The Moon|🚀 Outer space|🏠 Home|🛒 Supermarket|🏊 Swimming pool|🎢 Theme park|🦁 Zoo|🌊 Ocean|🏜️ Desert|🧊 North Pole|🍳 Kitchen|🛁 Bathroom|🚉 Train station|📚 Library|🚜 Farm`,
};

export const THINGS: ReadonlyArray<Thing> = (Object.keys(raw) as CatId[]).flatMap((cat) =>
  raw[cat].split("|").map((x, i) => {
    const sp = x.indexOf(" ");
    return { id: `${cat}${i}`, emoji: x.slice(0, sp), word: x.slice(sp + 1), cat };
  }),
);

export const DECK_IDS = ["mix", ...CATS] as const;
export type DeckId = (typeof DECK_IDS)[number];

export const thingsIn = (deck: DeckId): ReadonlyArray<Thing> => (deck === "mix" ? THINGS : THINGS.filter((t) => t.cat === deck));
