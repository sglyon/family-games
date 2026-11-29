// The riddle box. Each riddle is a string of emoji that spells out an answer: a movie, a song, an
// animal, a food, a place, a saying, or a thing. `also` lists other ways people say the same answer
// (the matcher already forgives case, punctuation, a leading "the" and small typos).
// The kids deck is for ages 6 and up: short answers, mostly things a first grader knows.

export const KINDS = ["movie", "song", "animal", "food", "place", "phrase", "thing"] as const;
export type Kind = (typeof KINDS)[number];

/** How a hint names each kind. */
export const KIND_LABEL: Readonly<Record<Kind, string>> = {
  movie: "A movie",
  song: "A song",
  animal: "An animal",
  food: "Something to eat",
  place: "A place",
  phrase: "A saying",
  thing: "A thing",
};

export const KIND_EMOJI: Readonly<Record<Kind, string>> = {
  movie: "🎬",
  song: "🎵",
  animal: "🐾",
  food: "🍽️",
  place: "📍",
  phrase: "💬",
  thing: "📦",
};

export type Deck = "kids" | "grown";

export interface Riddle {
  readonly id: string;
  readonly emoji: string;
  readonly answer: string;
  readonly kind: Kind;
  readonly deck: Deck;
  readonly also?: ReadonlyArray<string>;
  /** Set on riddles a player wrote: their id. */
  readonly by?: string;
}

const r = (deck: Deck, kind: Kind) => (id: string, emoji: string, answer: string, ...also: string[]): Riddle => ({ id, emoji, answer, kind, deck, also });

const kMovie = r("kids", "movie");
const kSong = r("kids", "song");
const kAnimal = r("kids", "animal");
const kFood = r("kids", "food");
const kPlace = r("kids", "place");
const kPhrase = r("kids", "phrase");
const kThing = r("kids", "thing");

const gMovie = r("grown", "movie");
const gSong = r("grown", "song");
const gPlace = r("grown", "place");
const gPhrase = r("grown", "phrase");
const gThing = r("grown", "thing");
const gFood = r("grown", "food");

export const RIDDLES: ReadonlyArray<Riddle> = [
  // ---------- kids: movies ----------
  kMovie("k-lion-king", "🦁👑", "The Lion King"),
  kMovie("k-frozen", "❄️👸⛄", "Frozen"),
  kMovie("k-nemo", "🔍🐠", "Finding Nemo", "Finding Dory"),
  kMovie("k-toy-story", "🧸📖", "Toy Story"),
  kMovie("k-cars", "🚗🏁🚗", "Cars"),
  kMovie("k-up", "👴🏠🎈🎈", "Up"),
  kMovie("k-kung-fu-panda", "🐼🥋", "Kung Fu Panda"),
  kMovie("k-little-mermaid", "🤏🧜‍♀️", "The Little Mermaid"),
  kMovie("k-spiderman", "🕷️👨", "Spider-Man", "Spiderman"),
  kMovie("k-ratatouille", "🐀👨‍🍳🇫🇷", "Ratatouille"),
  kMovie("k-beauty-beast", "💃🌹👹", "Beauty and the Beast"),
  kMovie("k-snow-white", "❄️⚪👸🍎", "Snow White"),
  kMovie("k-dragon", "🏋️🐉🧒", "How to Train Your Dragon"),
  kMovie("k-moana", "🌊⛵🐔🏝️", "Moana"),
  kMovie("k-incredibles", "🦸‍♂️🦸‍♀️👧👦👶", "The Incredibles"),
  kMovie("k-pooh", "🐻🍯🎈", "Winnie the Pooh", "Pooh Bear", "Pooh"),
  kMovie("k-jungle-book", "🌴🌴📖", "The Jungle Book"),
  kMovie("k-cinderella", "👸👠🕛🎃", "Cinderella"),

  // ---------- kids: songs ----------
  kSong("k-twinkle", "✨✨🤏⭐", "Twinkle Twinkle Little Star", "Twinkle Twinkle"),
  kSong("k-itsy", "🕷️🌧️☀️", "Itsy Bitsy Spider", "Incy Wincy Spider", "Itsy Bitsy"),
  kSong("k-macdonald", "👴🚜🐄🐷", "Old MacDonald", "Old MacDonald Had a Farm"),
  kSong("k-wheels", "🛞🚌🔄", "The Wheels on the Bus", "Wheels on the Bus"),
  kSong("k-baa", "🐑⚫🧶", "Baa Baa Black Sheep"),
  kSong("k-birthday", "😃🎂🎶", "Happy Birthday", "Happy Birthday to You"),
  kSong("k-monkeys", "🖐️🐒🛏️🤕", "Five Little Monkeys", "Five Little Monkeys Jumping on the Bed"),
  kSong("k-happy-know", "😃👏👏", "If You're Happy and You Know It"),
  kSong("k-row-boat", "🚣🚣🌊", "Row Row Row Your Boat", "Row Your Boat"),
  kSong("k-baby-shark", "👶🦈🎶", "Baby Shark"),
  kSong("k-mary-lamb", "👧🐑", "Mary Had a Little Lamb"),
  kSong("k-abc", "🔤🎶", "The Alphabet Song", "ABC Song", "ABCs", "Alphabet Song"),

  // ---------- kids: animals ----------
  kAnimal("k-butterfly", "🧈🪰", "Butterfly"),
  kAnimal("k-starfish", "⭐🐟", "Starfish", "Sea Star"),
  kAnimal("k-seahorse", "🌊🐴", "Seahorse", "Sea Horse"),
  kAnimal("k-dragonfly", "🐉🪰", "Dragonfly"),
  kAnimal("k-firefly", "🔥🪰", "Firefly", "Lightning Bug"),
  kAnimal("k-catfish", "🐱🐟", "Catfish"),
  kAnimal("k-sea-lion", "🌊🦁", "Sea Lion"),
  kAnimal("k-polar-bear", "🧊🐻", "Polar Bear"),
  kAnimal("k-bullfrog", "🐂🐸", "Bullfrog", "Bull Frog"),
  kAnimal("k-ladybug", "👩🐞", "Ladybug", "Ladybird"),
  kAnimal("k-hammerhead", "🔨🗣️🦈", "Hammerhead Shark", "Hammerhead"),
  kAnimal("k-jellyfish", "🍇🫙🐟", "Jellyfish"),

  // ---------- kids: food ----------
  kFood("k-hot-dog", "🔥🐶", "Hot Dog"),
  kFood("k-popcorn", "💥🌽", "Popcorn"),
  kFood("k-cupcake", "☕🎂", "Cupcake"),
  kFood("k-pbj", "🥜🧈🍇🍞", "Peanut Butter and Jelly", "PB and J", "PBJ", "Peanut Butter and Jam", "Peanut Butter Sandwich"),
  kFood("k-apple-pie", "🍎🥧", "Apple Pie"),
  kFood("k-ice-cream-sandwich", "🧊🍦🥪", "Ice Cream Sandwich"),
  kFood("k-meatballs", "🍝⚽⚽", "Spaghetti and Meatballs", "Spaghetti"),
  kFood("k-cheeseburger", "🧀🍔", "Cheeseburger", "Cheese Burger"),
  kFood("k-pancakes", "🍳🎂", "Pancakes", "Pancake"),
  kFood("k-cookie", "🍫🍟🍪", "Chocolate Chip Cookie", "Chocolate Chip Cookies"),
  kFood("k-corn-dog", "🌽🐶", "Corn Dog"),
  kFood("k-banana-split", "🍌🪓", "Banana Split"),

  // ---------- kids: places ----------
  kPlace("k-zoo", "🦁🦒🐒🎟️", "The Zoo", "Zoo"),
  kPlace("k-north-pole", "🎅❄️🧭⬆️", "The North Pole", "North Pole"),
  kPlace("k-beach", "☀️🏖️🌊🪣", "The Beach", "Beach"),
  kPlace("k-library", "📚📚🤫", "The Library", "Library"),
  kPlace("k-farm", "🐄🐖🚜🌾", "A Farm", "Farm"),
  kPlace("k-space", "🚀🌍🌙⭐", "Outer Space", "Space"),
  kPlace("k-playground", "🛝🧒🤸", "The Playground", "Playground", "Park"),
  kPlace("k-castle", "👑🏰🐉", "A Castle", "Castle"),

  // ---------- kids: sayings ----------
  kPhrase("k-cats-dogs", "🌧️🐱🐶", "Raining Cats and Dogs", "It's Raining Cats and Dogs"),
  kPhrase("k-piece-cake", "🧩🍰", "Piece of Cake", "A Piece of Cake"),
  kPhrase("k-counting-sheep", "🔢🐑😴", "Counting Sheep"),
  kPhrase("k-good-night", "👍🌙", "Good Night", "Goodnight"),
  kPhrase("k-high-five", "⬆️🖐️", "High Five"),
  kPhrase("k-sleep-tight", "😴🔒", "Sleep Tight"),

  // ---------- kids: things ----------
  kThing("k-rainbow", "🌧️🎀", "Rainbow"),
  kThing("k-snowman", "❄️👨", "Snowman", "Snow Man"),
  kThing("k-sunflower", "☀️🌼", "Sunflower"),
  kThing("k-football", "🦶⚽", "Football"),
  kThing("k-sunglasses", "☀️👓", "Sunglasses"),
  kThing("k-fire-truck", "🔥🚚", "Fire Truck", "Fire Engine", "Firetruck"),
  kThing("k-footprint", "🦶🖨️", "Footprint", "Footprints"),
  kThing("k-tooth-fairy", "🦷🧚", "Tooth Fairy", "The Tooth Fairy"),
  kThing("k-snowball", "❄️🏀", "Snowball"),
  kThing("k-rocket", "🔥🚀🌙", "Rocket Ship", "Rocket", "Spaceship"),
  kThing("k-doghouse", "🐶🏠", "Doghouse", "Dog House", "Kennel"),
  kThing("k-raincoat", "🌧️🧥", "Raincoat", "Rain Coat"),
  kThing("k-birthday-party", "🎂🎈🎉", "Birthday Party", "Birthday", "Party"),
  kThing("k-seashell", "🌊🐚", "Seashell", "Sea Shell", "Shell"),
  kThing("k-keyhole", "🔑🕳️", "Keyhole"),
  kThing("k-bedtime", "🛏️⏰", "Bedtime", "Bed Time"),

  // ---------- grown-ups: movies ----------
  gMovie("g-jaws", "🦈🏖️😱", "Jaws"),
  gMovie("g-titanic", "🚢🧊💔", "Titanic"),
  gMovie("g-et", "👽📞🏠", "E.T.", "ET", "E.T. the Extra-Terrestrial"),
  gMovie("g-jurassic", "🦖🦕🏞️", "Jurassic Park", "Jurassic World"),
  gMovie("g-lotr", "💍👑🌋", "The Lord of the Rings", "Lord of the Rings", "Return of the King"),
  gMovie("g-star-wars", "⭐⚔️🌌", "Star Wars"),
  gMovie("g-ghostbusters", "👻🚫🔫", "Ghostbusters"),
  gMovie("g-back-future", "🔙🔮⏰🚗", "Back to the Future"),
  gMovie("g-chocolate-factory", "🍫🏭🎫", "Charlie and the Chocolate Factory", "Willy Wonka", "Willy Wonka and the Chocolate Factory", "Wonka"),
  gMovie("g-home-alone", "🏠🧒😱🎄", "Home Alone"),
  gMovie("g-wizard-oz", "🧙‍♂️🟢🏙️👠", "The Wizard of Oz", "Wizard of Oz"),
  gMovie("g-harry-potter", "⚡👓🧙‍♂️", "Harry Potter"),
  gMovie("g-mary-poppins", "☂️👩💨🎶", "Mary Poppins"),
  gMovie("g-pirates", "🏴‍☠️🌊⚓", "Pirates of the Caribbean"),
  gMovie("g-sound-music", "🔊🎵⛰️", "The Sound of Music", "Sound of Music"),
  gMovie("g-planet-apes", "🪐🦍", "Planet of the Apes"),
  gMovie("g-silence-lambs", "🤫🐑🐑", "The Silence of the Lambs", "Silence of the Lambs"),
  gMovie("g-forrest-gump", "🏃🍫📦🪶", "Forrest Gump"),

  // ---------- grown-ups: songs ----------
  gSong("g-eye-tiger", "👁️🐯", "Eye of the Tiger"),
  gSong("g-purple-rain", "🟣🌧️", "Purple Rain"),
  gSong("g-walking-sunshine", "🚶☀️", "Walking on Sunshine"),
  gSong("g-dancing-queen", "💃👑", "Dancing Queen"),
  gSong("g-ice-baby", "🧊🧊👶", "Ice Ice Baby"),
  gSong("g-here-sun", "👉☀️", "Here Comes the Sun"),
  gSong("g-rocket-man", "🚀👨", "Rocket Man"),
  gSong("g-piano-man", "🎹👨", "Piano Man"),
  gSong("g-yellow-sub", "💛🌊🚢", "Yellow Submarine"),
  gSong("g-singing-rain", "🎤🌧️☔", "Singin' in the Rain", "Singing in the Rain"),
  gSong("g-hotel-cal", "🏨🌴🐻", "Hotel California"),
  gSong("g-sweet-caroline", "🍬👩🎶", "Sweet Caroline"),
  gSong("g-girls-fun", "👧👧🎉", "Girls Just Want to Have Fun"),
  gSong("g-another-bite", "1️⃣➕🦷💨", "Another One Bites the Dust"),

  // ---------- grown-ups: places ----------
  gPlace("g-big-apple", "⬆️🍎🗽", "The Big Apple", "New York", "New York City", "NYC"),
  gPlace("g-paris", "🗼🥐🎨", "Paris", "France"),
  gPlace("g-london", "💂🫖🕰️", "London", "England"),
  gPlace("g-vegas", "🎰🌵💡", "Las Vegas", "Vegas"),
  gPlace("g-hawaii", "🌋🌺🏄", "Hawaii"),
  gPlace("g-egypt", "🐫🔺🔺☀️", "Egypt", "The Pyramids", "Pyramids"),
  gPlace("g-venice", "🛶🏛️🍝", "Venice", "Italy"),
  gPlace("g-switzerland", "🏔️🧀🍫⌚", "Switzerland"),
  gPlace("g-australia", "🦘🐨🏄", "Australia"),
  gPlace("g-hollywood", "🎬⭐🌴", "Hollywood", "Los Angeles", "LA"),

  // ---------- grown-ups: sayings ----------
  gPhrase("g-elephant-room", "🐘🛋️", "Elephant in the Room", "The Elephant in the Room"),
  gPhrase("g-early-bird", "⏰🐦🪱", "The Early Bird Gets the Worm", "Early Bird Gets the Worm", "Early Bird Catches the Worm", "The Early Bird Catches the Worm"),
  gPhrase("g-break-ice", "🔨🧊", "Break the Ice"),
  gPhrase("g-cat-bag", "🐈⬅️👜", "Let the Cat Out of the Bag", "Cat Out of the Bag"),
  gPhrase("g-eggs-basket", "🥚🥚🥚🧺", "All Your Eggs in One Basket", "Don't Put All Your Eggs in One Basket", "All Eggs in One Basket"),
  gPhrase("g-time-money", "⏰🟰💰", "Time Is Money"),
  gPhrase("g-blue-moon", "1️⃣🔵🌕", "Once in a Blue Moon"),
  gPhrase("g-hold-horses", "✋🐴🐴", "Hold Your Horses"),
  gPhrase("g-cherry-top", "🍒🔝", "Cherry on Top", "The Cherry on Top"),
  gPhrase("g-apple-day", "🍎📅🚫🩺", "An Apple a Day Keeps the Doctor Away", "An Apple a Day", "Apple a Day"),
  gPhrase("g-money-trees", "💰🚫🌳", "Money Doesn't Grow on Trees", "Money Does Not Grow on Trees"),
  gPhrase("g-two-birds", "2️⃣🐦1️⃣🪨", "Kill Two Birds with One Stone", "Two Birds One Stone", "Two Birds with One Stone"),
  gPhrase("g-butterflies", "🦋🦋🫃", "Butterflies in Your Stomach", "Butterflies in My Stomach", "Butterflies"),
  gPhrase("g-cold-feet", "🥶🦶", "Cold Feet", "Get Cold Feet"),
  gPhrase("g-spill-beans", "🫗🫘", "Spill the Beans"),
  gPhrase("g-under-weather", "⬇️🌦️", "Under the Weather"),

  // ---------- grown-ups: things and food ----------
  gThing("g-brainstorm", "🧠⛈️", "Brainstorm"),
  gThing("g-honeymoon", "🍯🌙", "Honeymoon"),
  gThing("g-rock-star", "🪨⭐", "Rock Star", "Rockstar"),
  gThing("g-fireworks", "🔥🛠️", "Fireworks"),
  gThing("g-moonwalk", "🌙🚶", "Moonwalk"),
  gThing("g-couch-potato", "🛋️🥔", "Couch Potato"),
  gThing("g-bookworm", "📖🪱", "Bookworm", "Book Worm"),
  gThing("g-heartbreak", "❤️🔨", "Heartbreak", "Broken Heart"),
  gFood("g-buttermilk", "🧈🥛", "Buttermilk"),
  gFood("g-hot-cross", "🔥😠🍞", "Hot Cross Buns"),
  gFood("g-surf-turf", "🏄🌱🥩🦞", "Surf and Turf"),
];

export const byId = (id: string): Riddle | undefined => RIDDLES.find((x) => x.id === id);
