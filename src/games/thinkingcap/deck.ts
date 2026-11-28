// Thinking Cap decks: picture cards (emoji + word) grouped into themes.
// Every card is something a 6-year-old can recognise from the picture, so teammates
// who can't read yet can still give clues, and grown-ups can give harder ones.

export interface Card { readonly id: string; readonly emoji: string; readonly word: string }

export interface Deck { readonly id: DeckId; readonly name: string; readonly emoji: string; readonly cards: ReadonlyArray<Card> }

export const DECK_IDS = ["mix", "animals", "food", "pretend", "stuff", "moves", "outside"] as const;
export type DeckId = (typeof DECK_IDS)[number];

const raw: Record<Exclude<DeckId, "mix">, { name: string; emoji: string; cards: string }> = {
  animals: {
    name: "Animals", emoji: "🐘",
    cards: `🐶 Dog|🐱 Cat|🐘 Elephant|🦁 Lion|🐒 Monkey|🐸 Frog|🐍 Snake|🐧 Penguin|🦘 Kangaroo|🐰 Bunny|🦆 Duck|🐔 Chicken|🐄 Cow|🐷 Pig|🐴 Horse|🦒 Giraffe|🐢 Turtle|🦈 Shark|🐙 Octopus|🦀 Crab|🦋 Butterfly|🐝 Bee|🕷️ Spider|🦖 Dinosaur|🐻 Bear|🦉 Owl|🐬 Dolphin|🐳 Whale|🦓 Zebra|🐊 Crocodile|🦩 Flamingo|🐌 Snail|🦔 Hedgehog|🦇 Bat|🐿️ Squirrel|🦭 Seal|🐼 Panda|🦜 Parrot|🐑 Sheep|🦨 Skunk|🦥 Sloth|🐞 Ladybug|🦙 Llama|🐪 Camel|🦅 Eagle|🐟 Fish|🐭 Mouse|🦃 Turkey`,
  },
  food: {
    name: "Food", emoji: "🍕",
    cards: `🍕 Pizza|🍌 Banana|🍎 Apple|🍦 Ice cream|🍔 Burger|🌭 Hot dog|🍿 Popcorn|🥕 Carrot|🍉 Watermelon|🎂 Birthday cake|🍩 Donut|🥞 Pancakes|🍝 Spaghetti|🌮 Taco|🍪 Cookie|🥚 Egg|🧀 Cheese|🍋 Lemon|🌽 Corn|🥤 Milkshake|🍓 Strawberry|🍇 Grapes|🥦 Broccoli|🍞 Bread|🥨 Pretzel|🍫 Chocolate|🍭 Lollipop|🥪 Sandwich|🍟 French fries|🧇 Waffle|🍳 Frying pan|🥛 Milk|🍯 Honey|🥜 Peanut|🍒 Cherries|🥥 Coconut|🍍 Pineapple|🧁 Cupcake|🥣 Cereal|🍜 Noodles`,
  },
  pretend: {
    name: "Pretend people", emoji: "🧙",
    cards: `👩‍🚒 Firefighter|👨‍🍳 Chef|👩‍⚕️ Doctor|👮 Police officer|🧑‍🚀 Astronaut|🧙 Wizard|🧜 Mermaid|🏴‍☠️ Pirate|🤴 King|👸 Queen|🤡 Clown|🥷 Ninja|🧛 Vampire|👻 Ghost|🤖 Robot|👽 Alien|🧚 Fairy|🦸 Superhero|👶 Baby|🎅 Santa|⛄ Snowman|🧑‍🌾 Farmer|🤠 Cowboy|🧟 Zombie|🧞 Genie|🦹 Villain|🧑‍🏫 Teacher|🧑‍🎨 Painter|🧑‍🔧 Mechanic|💂 Guard|🕵️ Detective|🧑‍✈️ Pilot|🐉 Dragon|🦄 Unicorn|🧌 Troll|🎤 Singer`,
  },
  stuff: {
    name: "Stuff", emoji: "🎈",
    cards: `🚀 Rocket|🚂 Train|✈️ Airplane|🚲 Bicycle|🚗 Car|🚁 Helicopter|⛵ Sailboat|🚒 Fire truck|🚌 School bus|⚽ Soccer ball|🏀 Basketball|🎈 Balloon|🪁 Kite|🎸 Guitar|🥁 Drum|🎹 Piano|📱 Phone|⏰ Alarm clock|☂️ Umbrella|🔦 Flashlight|🪥 Toothbrush|🛁 Bathtub|🛏️ Bed|🧸 Teddy bear|🎁 Present|👑 Crown|🕶️ Sunglasses|🧦 Socks|👟 Sneakers|🎩 Top hat|🪄 Magic wand|🗝️ Key|📚 Books|✏️ Pencil|✂️ Scissors|🔨 Hammer|🧲 Magnet|🪑 Chair|🕯️ Candle|🧽 Sponge|🎒 Backpack|🛴 Scooter|📷 Camera|🧩 Puzzle`,
  },
  moves: {
    name: "Act it out", emoji: "💃",
    cards: `🏊 Swimming|💃 Dancing|😴 Sleeping|🤧 Sneezing|🏃 Running|🧗 Climbing|⛷️ Skiing|🎣 Fishing|🤹 Juggling|🥱 Yawning|🧘 Yoga|🛹 Skateboarding|🦷 Brushing teeth|🚿 Taking a shower|🍝 Eating noodles|🎳 Bowling|🏓 Ping pong|🥊 Boxing|🧹 Sweeping|🍳 Cooking|🎤 Singing|📖 Reading|🤳 Taking a selfie|👋 Waving|🤸 Cartwheel|🐸 Hopping|😂 Laughing|😭 Crying|🥶 Shivering|🙈 Hiding|🧽 Washing dishes|🪁 Flying a kite|🚴 Riding a bike|🎯 Throwing darts`,
  },
  outside: {
    name: "Outside", emoji: "🌈",
    cards: `🌈 Rainbow|☀️ Sun|🌙 Moon|⭐ Star|🌋 Volcano|🏖️ Beach|🏰 Castle|⛺ Tent|🌵 Cactus|🌻 Sunflower|🌲 Tree|❄️ Snow|⚡ Lightning|🌊 Wave|🎡 Ferris wheel|🎢 Roller coaster|🏔️ Mountain|🌧️ Rain|🌪️ Tornado|🍂 Leaves|🏝️ Island|🌍 Earth|🏠 House|🏫 School|🏥 Hospital|🎪 Circus|🛝 Slide|⛲ Fountain|🌉 Bridge|🗽 Statue|🪐 Planet|☁️ Cloud|🌷 Tulip|🍄 Mushroom`,
  },
};

const parse = (deck: string, s: string): Card[] =>
  s.split("|").map((x, i) => {
    const sp = x.indexOf(" ");
    return { id: `${deck}${i}`, emoji: x.slice(0, sp), word: x.slice(sp + 1) };
  });

const themed: Deck[] = (Object.keys(raw) as Array<keyof typeof raw>).map((id) => ({
  id, name: raw[id].name, emoji: raw[id].emoji, cards: parse(id, raw[id].cards),
}));

export const DECKS: ReadonlyArray<Deck> = [
  { id: "mix", name: "Mix it up", emoji: "🎲", cards: themed.flatMap((d) => d.cards) },
  ...themed,
];

export const isDeckId = (x: unknown): x is DeckId => typeof x === "string" && (DECK_IDS as readonly string[]).includes(x);
export const deckById = (id: DeckId): Deck => DECKS.find((d) => d.id === id)!;
