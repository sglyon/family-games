// Agent Grid's card decks. Picture cards are an emoji with its word (for little ones who can't
// read yet: the clue-giver can still say "Ocean, two!" and the kids point at the fish and the boat).
// Word cards are everyday words, many with two meanings, so one clue can reach two of them.

export interface CardFace { readonly word: string; readonly emoji: string | null }

const pics = (s: string): CardFace[] =>
  s.trim().split(/\s*\n\s*/).map((line) => {
    const [emoji, word] = line.split(/\s+(.+)/);
    return { emoji, word };
  });

export const PICTURES: ReadonlyArray<CardFace> = pics(`
  🐶 Dog
  🐱 Cat
  🐮 Cow
  🐷 Pig
  🐸 Frog
  🐵 Monkey
  🦁 Lion
  🐘 Elephant
  🦒 Giraffe
  🐧 Penguin
  🐢 Turtle
  🐍 Snake
  🐟 Fish
  🐙 Octopus
  🦀 Crab
  🐝 Bee
  🦋 Butterfly
  🐌 Snail
  🦉 Owl
  🐔 Chicken
  🦆 Duck
  🐴 Horse
  🐰 Bunny
  🐻 Bear
  🦖 Dinosaur
  🐳 Whale
  🍎 Apple
  🍌 Banana
  🍓 Strawberry
  🍉 Watermelon
  🥕 Carrot
  🌽 Corn
  🍕 Pizza
  🍔 Burger
  🌭 Hot dog
  🍦 Ice cream
  🍪 Cookie
  🎂 Cake
  🧀 Cheese
  🥚 Egg
  🍞 Bread
  🥛 Milk
  🍩 Donut
  🍿 Popcorn
  🚗 Car
  🚌 Bus
  🚂 Train
  ✈️ Airplane
  🚀 Rocket
  🚲 Bike
  ⛵ Boat
  🚒 Fire truck
  🚁 Helicopter
  🏠 House
  🏰 Castle
  ⛺ Tent
  🌳 Tree
  🌻 Flower
  🌵 Cactus
  🍄 Mushroom
  ☀️ Sun
  🌙 Moon
  ⭐ Star
  🌈 Rainbow
  ☁️ Cloud
  ❄️ Snowflake
  ⚡ Lightning
  🔥 Fire
  🌊 Wave
  ⛄ Snowman
  ⚽ Ball
  🎈 Balloon
  🎁 Present
  🧸 Teddy bear
  🪁 Kite
  🎸 Guitar
  🥁 Drum
  📚 Books
  ✏️ Pencil
  🎨 Paint
  ✂️ Scissors
  🔑 Key
  ⏰ Clock
  💡 Light bulb
  📱 Phone
  🛁 Bathtub
  🛏️ Bed
  🪑 Chair
  👑 Crown
  🎩 Top hat
  👓 Glasses
  🧦 Socks
  👟 Shoe
  🧤 Mittens
  ☂️ Umbrella
  🦷 Tooth
  👻 Ghost
  🤖 Robot
  🧙 Wizard
  🧜 Mermaid
  🏴‍☠️ Pirate
  🦸 Superhero
  👽 Alien
`);

export const WORDS: ReadonlyArray<CardFace> = `
  Bat Bank Bark Bear Bell Belt Board Bolt Bow Bridge Bug Button
  Cap Card Cast Chest Chip Circle Club Coach Cold Court Crane Crown Cross
  Deck Diamond Dragon Drill Duck Engine Fair Fan Fence Field Fire Fly Foot Fork
  Ghost Glass Glove Grass Ham Hand Head Heart Hole Hook Horn Horse Ice Iron
  Jam Jet Key King Kite Knight Lap Lead Leaf Letter Light Line Lock Log
  Mail March Mask Match Mine Mint Mole Moon Mouse Nail Net Night Note Nut
  Orange Organ Pan Park Pass Pen Pilot Pin Pipe Pit Plane Plate Point Pole Pool Press Pupil
  Queen Racket Ring Robin Rock Root Rose Row Ruler Scale School Seal Shell Ship Shoe Sink Slip Snow Sock Space Spell Spider Spring Square Stamp Star Stick Storm Suit
  Table Tail Tie Tip Tooth Top Track Train Trip Trunk Tube Watch Wave Web Well Whale Wheel Wind Wing Witch Yard
`.trim().split(/\s+/).map((word) => ({ word, emoji: null }));

export type DeckId = "pictures" | "words";
export const DECK_IDS: ReadonlyArray<DeckId> = ["pictures", "words"];
export const deckOf = (id: DeckId): ReadonlyArray<CardFace> => (id === "words" ? WORDS : PICTURES);
