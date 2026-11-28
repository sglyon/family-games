// Charades cards. Every card has a picture so a non-reader can act it.
// "easy" cards are one thing; "hard" cards are a little scene to act out.
export type CharadesCat = "animal" | "action" | "person" | "thing" | "sport";
export interface CharadesCard { emoji: string; word: string; cat: CharadesCat; hard?: true }

export const CATEGORIES: Record<CharadesCat, string> = {
  animal: "Animal",
  action: "Doing something",
  person: "Person",
  thing: "Thing",
  sport: "Sport or game",
};

const easy = (cat: CharadesCat, list: string): CharadesCard[] =>
  list.trim().split(/\n/).map((l) => {
    const [emoji, word] = l.trim().split(/\s+(.+)/);
    return { emoji, word, cat };
  });
const hard = (cat: CharadesCat, list: string): CharadesCard[] => easy(cat, list).map((c) => ({ ...c, hard: true }));

export const CHARADES_CARDS: CharadesCard[] = [
  ...easy("animal", `
    🐶 Dog
    🐱 Cat
    🐘 Elephant
    🦁 Lion
    🐒 Monkey
    🐸 Frog
    🐍 Snake
    🐧 Penguin
    🦘 Kangaroo
    🐰 Bunny
    🦆 Duck
    🐔 Chicken
    🐄 Cow
    🐷 Pig
    🐴 Horse
    🦒 Giraffe
    🐢 Turtle
    🦈 Shark
    🐙 Octopus
    🦀 Crab
    🦋 Butterfly
    🐝 Bee
    🕷️ Spider
    🦖 Dinosaur
    🐻 Bear
    🦉 Owl
    🐬 Dolphin
    🐊 Crocodile
    🦩 Flamingo
    🐌 Snail
    🦭 Seal
    🦍 Gorilla`),
  ...easy("action", `
    🏊 Swimming
    💃 Dancing
    😴 Sleeping
    🤧 Sneezing
    🏃 Running
    🧗 Climbing
    🎣 Fishing
    🤹 Juggling
    🥱 Yawning
    🧘 Yoga
    🪥 Brushing teeth
    🍝 Eating spaghetti
    🧹 Sweeping
    🛁 Taking a bath
    🍦 Licking ice cream
    👏 Clapping
    🎤 Singing
    📖 Reading
    🤸 Cartwheel
    🦘 Hopping
    😭 Crying
    😂 Laughing
    🥶 Shivering
    🙈 Hiding`),
  ...easy("person", `
    👩‍🚒 Firefighter
    👨‍🍳 Chef
    👩‍⚕️ Doctor
    🧑‍🚀 Astronaut
    🧙 Wizard
    🧜 Mermaid
    🏴‍☠️ Pirate
    🤴 King
    👸 Queen
    🤡 Clown
    🥷 Ninja
    🧛 Vampire
    👻 Ghost
    🤖 Robot
    👽 Alien
    🧚 Fairy
    🦸 Superhero
    👶 Baby
    🎅 Santa
    ⛄ Snowman
    🧑‍🌾 Farmer
    🤠 Cowboy
    🧟 Zombie
    👮 Police officer`),
  ...easy("thing", `
    🚀 Rocket
    🚂 Train
    ✈️ Airplane
    🚲 Bicycle
    🚗 Car
    🚁 Helicopter
    ⛵ Sailboat
    🎈 Balloon
    🪁 Kite
    🎸 Guitar
    🥁 Drum
    🎹 Piano
    📱 Phone
    ⏰ Alarm clock
    ☂️ Umbrella
    🔦 Flashlight
    🧸 Teddy bear
    🎁 Present
    👑 Crown
    🕶️ Sunglasses
    🪄 Magic wand
    ✂️ Scissors
    🔨 Hammer
    🌋 Volcano
    🌈 Rainbow
    🎢 Roller coaster
    📷 Camera
    🧲 Magnet`),
  ...easy("sport", `
    ⚽ Soccer
    🏀 Basketball
    ⚾ Baseball
    🎾 Tennis
    🏈 Football
    🎳 Bowling
    ⛳ Golf
    🥊 Boxing
    🏓 Ping pong
    ⛸️ Ice skating
    ⛷️ Skiing
    🛹 Skateboarding
    🏄 Surfing
    🚴 Biking
    🏹 Archery
    🪀 Yo-yo
    🧩 Puzzle
    🙈 Hide and seek
    🪢 Jump rope
    🤾 Dodgeball`),
  ...hard("action", `
    🐕 Walking a dog
    ⛄ Building a snowman
    🪁 Flying a kite
    🎂 Blowing out candles
    🍕 Making a pizza
    💇 Getting a haircut
    🎈 Popping a balloon
    🚿 Washing your hair
    🧦 Putting on socks
    🍳 Cooking eggs
    🎁 Opening a present
    🏕️ Setting up a tent
    🧺 Doing laundry
    📸 Taking a selfie
    🍿 Watching a scary movie
    🐝 Running from a bee
    🌧️ Walking in the rain
    🧊 Slipping on ice
    🪑 Musical chairs
    🛒 Pushing a shopping cart
    🧽 Washing the car
    🍼 Feeding a baby
    🎢 Riding a roller coaster
    🥵 Eating something too hot
    🧗 Climbing a tree
    🚪 Locked out of the house
    🐟 Catching a big fish
    🎻 Playing the violin
    🦷 At the dentist
    😴 Falling asleep in class`),
  ...hard("person", `
    🦖 Dinosaur at a birthday party
    🧙 Wizard who lost a wand
    🤖 Robot running out of battery
    🏴‍☠️ Pirate looking for treasure
    🧑‍🚀 Astronaut on the moon
    👨‍🍳 Chef who dropped the cake
    🧛 Vampire at the beach
    🤡 Clown in a tiny car
    🦸 Superhero who can't fly
    🎅 Santa stuck in a chimney`),
  ...hard("animal", `
    🐒 Monkey eating a banana
    🐧 Penguin sliding on ice
    🐘 Elephant taking a shower
    🐶 Dog chasing its tail
    🐱 Cat chasing a laser
    🐸 Frog catching a fly
    🦀 Crab walking sideways
    🐻 Bear waking up`),
  ...hard("sport", `
    🏊 Diving off the high board
    ⚽ Scoring a goal
    🎳 Getting a strike
    🏋️ Lifting something heavy
    🏃 Running a race
    🤾 Losing at dodgeball`),
];

export type DeckChoice = "easy" | "mix" | "hard";

/** Indices of the cards a game with this deck choice draws from. */
export const deckFor = (choice: DeckChoice): number[] =>
  CHARADES_CARDS.flatMap((c, i) => ((choice === "easy" && c.hard) || (choice === "hard" && !c.hard) ? [] : [i]));
