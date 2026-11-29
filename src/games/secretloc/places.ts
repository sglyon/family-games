// Secret Location's places: two picture decks a 6-year-old can read from the emoji alone.
// Every place has a handful of jobs ("roles") so the agents have someone to pretend to be.
// Roles repeat around the table when there are more players than jobs.

export interface Role { readonly name: string; readonly emoji: string }
export interface Place { readonly id: string; readonly name: string; readonly emoji: string; readonly deck: Deck; readonly roles: ReadonlyArray<Role> }
export type Deck = "town" | "adventure";

const r = (emoji: string, name: string): Role => ({ emoji, name });
const place = (deck: Deck, id: string, emoji: string, name: string, roles: Role[]): Place => ({ id, deck, emoji, name, roles });

const town = (id: string, emoji: string, name: string, roles: Role[]) => place("town", id, emoji, name, roles);
const far = (id: string, emoji: string, name: string, roles: Role[]) => place("adventure", id, emoji, name, roles);

export const PLACES: ReadonlyArray<Place> = [
  // ---- around town ----
  town("school", "🏫", "School", [r("🧑‍🏫", "Teacher"), r("🎒", "Student"), r("🚌", "Bus driver"), r("📚", "Librarian"), r("🍎", "Lunch cook"), r("🏅", "Gym coach")]),
  town("playground", "🛝", "Playground", [r("🧒", "Kid on the slide"), r("🧑‍🍼", "Babysitter"), r("🐕", "Dog walker"), r("🍦", "Ice cream seller"), r("⚽", "Soccer player"), r("🦸", "Kid playing superhero")]),
  town("grocery", "🛒", "Grocery Store", [r("🧾", "Cashier"), r("🛒", "Shopper"), r("🥖", "Baker"), r("🍌", "Fruit stacker"), r("🧹", "Floor sweeper"), r("👶", "Kid in the cart")]),
  town("zoo", "🦁", "Zoo", [r("🧑‍🌾", "Zookeeper"), r("🐵", "Monkey"), r("📸", "Visitor with a camera"), r("🩺", "Animal doctor"), r("🎈", "Balloon seller"), r("🧭", "Tour guide")]),
  town("beach", "🏖️", "Beach", [r("🛟", "Lifeguard"), r("🏄", "Surfer"), r("🏰", "Sandcastle builder"), r("🦀", "Crab"), r("🍧", "Snow cone seller"), r("🧴", "Sunbather")]),
  town("hospital", "🏥", "Hospital", [r("🧑‍⚕️", "Doctor"), r("💉", "Nurse"), r("🤒", "Patient"), r("🚑", "Ambulance driver"), r("💐", "Visitor"), r("🦴", "X-ray helper")]),
  town("movies", "🍿", "Movie Theater", [r("🎟️", "Ticket seller"), r("🍿", "Popcorn maker"), r("🎬", "Movie star on screen"), r("🔦", "Usher"), r("👫", "Moviegoer"), r("😴", "Sleepy grown-up")]),
  town("pizza", "🍕", "Pizza Place", [r("👨‍🍳", "Pizza chef"), r("🛵", "Delivery driver"), r("🧒", "Hungry kid"), r("🧽", "Dishwasher"), r("📝", "Waiter"), r("🎂", "Birthday kid")]),
  town("library", "📚", "Library", [r("📚", "Librarian"), r("📖", "Reader"), r("🤫", "Shusher"), r("🧑‍💻", "Computer user"), r("🧸", "Story-time kid"), r("📦", "Book stacker")]),
  town("farm", "🚜", "Farm", [r("🧑‍🌾", "Farmer"), r("🐄", "Cow"), r("🐔", "Chicken"), r("🐴", "Horse rider"), r("🌽", "Corn picker"), r("🐶", "Sheepdog")]),
  town("party", "🎂", "Birthday Party", [r("🎂", "Birthday kid"), r("🤡", "Clown"), r("🎁", "Guest with a present"), r("🎈", "Balloon twister"), r("🧁", "Cake maker"), r("📸", "Picture taker")]),
  town("pool", "🏊", "Swimming Pool", [r("🛟", "Lifeguard"), r("🏊", "Swimmer"), r("🤿", "Diver"), r("🦆", "Kid with a duck float"), r("🧑‍🏫", "Swim teacher"), r("🍉", "Snack bar worker")]),
  town("airport", "✈️", "Airport", [r("🧑‍✈️", "Pilot"), r("🧳", "Traveler"), r("🛂", "Passport checker"), r("☕", "Coffee seller"), r("🧑‍🔧", "Plane fixer"), r("👋", "Grandma waiting")]),
  town("firestation", "🚒", "Fire Station", [r("🧑‍🚒", "Firefighter"), r("🐕", "Fire dog"), r("🚒", "Truck driver"), r("📞", "Phone answerer"), r("🍳", "Station cook"), r("🧒", "Kid on a visit")]),
  town("bakery", "🧁", "Bakery", [r("🧑‍🍳", "Baker"), r("🎂", "Cake decorator"), r("🍩", "Donut fryer"), r("🧾", "Cashier"), r("🥐", "Hungry customer"), r("🐭", "Sneaky mouse")]),
  town("camping", "⛺", "Campground", [r("🔥", "Campfire builder"), r("🎣", "Fisher"), r("🐻", "Bear in the woods"), r("🍫", "S'mores maker"), r("🗺️", "Hiker"), r("🦟", "Mosquito")]),
  // ---- adventure ----
  far("pirates", "🏴‍☠️", "Pirate Ship", [r("🏴‍☠️", "Captain"), r("🦜", "Parrot"), r("🔭", "Lookout"), r("🗺️", "Map reader"), r("🧹", "Deck scrubber"), r("💰", "Treasure keeper")]),
  far("space", "🚀", "Space Station", [r("🧑‍🚀", "Astronaut"), r("👽", "Friendly alien"), r("🤖", "Robot"), r("🔧", "Rocket fixer"), r("🔭", "Star watcher"), r("🍱", "Space cook")]),
  far("castle", "🏰", "Castle", [r("👑", "King or queen"), r("🗡️", "Knight"), r("🐉", "Dragon"), r("🃏", "Jester"), r("🍗", "Castle cook"), r("🧙", "Wizard")]),
  far("jungle", "🌴", "Jungle", [r("🧭", "Explorer"), r("🐒", "Monkey"), r("🐍", "Snake"), r("🦜", "Parrot"), r("📸", "Photographer"), r("🐆", "Jaguar")]),
  far("sea", "🐠", "Under the Sea", [r("🤿", "Diver"), r("🐙", "Octopus"), r("🧜", "Mermaid"), r("🦈", "Shark"), r("🐢", "Sea turtle"), r("🦀", "Crab")]),
  far("northpole", "🎅", "North Pole", [r("🎅", "Santa"), r("🧝", "Elf"), r("🦌", "Reindeer"), r("⛄", "Snowman"), r("🐧", "Penguin visitor"), r("🍪", "Cookie baker")]),
  far("dinos", "🦖", "Dinosaur Land", [r("🦖", "T. rex"), r("🦕", "Long-neck dino"), r("🥚", "Baby dino in an egg"), r("🔎", "Dino scientist"), r("🌋", "Volcano watcher"), r("🦴", "Bone digger")]),
  far("haunted", "👻", "Haunted House", [r("👻", "Ghost"), r("🦇", "Bat"), r("🕷️", "Spider"), r("🔦", "Brave kid"), r("🧛", "Friendly vampire"), r("🧹", "Witch")]),
  far("circus", "🎪", "Circus", [r("🤡", "Clown"), r("🤹", "Juggler"), r("🦁", "Lion"), r("🎩", "Ringmaster"), r("🤸", "Acrobat"), r("🍭", "Candy seller")]),
  far("island", "🏝️", "Desert Island", [r("🧔", "Castaway"), r("🥥", "Coconut picker"), r("🐢", "Turtle"), r("🔥", "Fire maker"), r("🍾", "Message-in-a-bottle writer"), r("🦀", "Crab")]),
  far("ski", "⛷️", "Snowy Mountain", [r("⛷️", "Skier"), r("🏂", "Snowboarder"), r("🚡", "Ski lift driver"), r("☕", "Hot cocoa maker"), r("🧑‍🏫", "Ski teacher"), r("☃️", "Snowman builder")]),
  far("wizards", "🧙", "Wizard School", [r("🧙", "Wizard teacher"), r("🪄", "Student wizard"), r("🦉", "Mail owl"), r("🧪", "Potion mixer"), r("🐉", "Baby dragon"), r("📜", "Spell-book keeper")]),
  far("moon", "🌕", "The Moon", [r("🧑‍🚀", "Moonwalker"), r("🚀", "Rocket pilot"), r("👽", "Moon alien"), r("🧀", "Cheese tester"), r("🚩", "Flag planter"), r("📡", "Radio talker")]),
  far("train", "🚂", "Train Ride", [r("🧑‍✈️", "Train driver"), r("🎫", "Ticket checker"), r("🧳", "Passenger"), r("🥪", "Snack cart pusher"), r("😴", "Napper"), r("🐄", "Cow watching it go by")]),
];

export type DeckChoice = Deck | "all";

/** The places in play for a deck choice, as indexes into PLACES. */
export const deckOf = (choice: DeckChoice): number[] =>
  PLACES.flatMap((p, i) => (choice === "all" || p.deck === choice ? [i] : []));

export const DECK_LABEL: Record<DeckChoice, string> = { town: "Around town", adventure: "Adventures", all: "Both" };
