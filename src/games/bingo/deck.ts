// What Family Bingo calls: numbers (the classic B-I-N-G-O card) or pictures. Picture names are
// what the caller says and what's printed under each picture, so keep them short and say-able.

export interface Picture {
  readonly emoji: string;
  readonly name: string;
}

export const ANIMALS: ReadonlyArray<Picture> = [
  { emoji: "🐶", name: "dog" }, { emoji: "🐱", name: "cat" }, { emoji: "🐭", name: "mouse" }, { emoji: "🐰", name: "bunny" },
  { emoji: "🦊", name: "fox" }, { emoji: "🐻", name: "bear" }, { emoji: "🐼", name: "panda" }, { emoji: "🐨", name: "koala" },
  { emoji: "🐯", name: "tiger" }, { emoji: "🦁", name: "lion" }, { emoji: "🐮", name: "cow" }, { emoji: "🐷", name: "pig" },
  { emoji: "🐸", name: "frog" }, { emoji: "🐵", name: "monkey" }, { emoji: "🐔", name: "chicken" }, { emoji: "🐧", name: "penguin" },
  { emoji: "🦉", name: "owl" }, { emoji: "🦆", name: "duck" }, { emoji: "🐴", name: "horse" }, { emoji: "🦄", name: "unicorn" },
  { emoji: "🐝", name: "bee" }, { emoji: "🐛", name: "bug" }, { emoji: "🦋", name: "butterfly" }, { emoji: "🐌", name: "snail" },
  { emoji: "🐢", name: "turtle" }, { emoji: "🐍", name: "snake" }, { emoji: "🦖", name: "dinosaur" }, { emoji: "🐙", name: "octopus" },
  { emoji: "🦀", name: "crab" }, { emoji: "🐠", name: "fish" }, { emoji: "🐬", name: "dolphin" }, { emoji: "🐳", name: "whale" },
  { emoji: "🦈", name: "shark" }, { emoji: "🐘", name: "elephant" }, { emoji: "🦒", name: "giraffe" }, { emoji: "🦓", name: "zebra" },
  { emoji: "🦘", name: "kangaroo" }, { emoji: "🦔", name: "hedgehog" }, { emoji: "🐿️", name: "squirrel" }, { emoji: "🦩", name: "flamingo" },
];

export const FOOD: ReadonlyArray<Picture> = [
  { emoji: "🍎", name: "apple" }, { emoji: "🍌", name: "banana" }, { emoji: "🍇", name: "grapes" }, { emoji: "🍓", name: "strawberry" },
  { emoji: "🍉", name: "watermelon" }, { emoji: "🍊", name: "orange" }, { emoji: "🍋", name: "lemon" }, { emoji: "🍍", name: "pineapple" },
  { emoji: "🍒", name: "cherries" }, { emoji: "🥕", name: "carrot" }, { emoji: "🌽", name: "corn" }, { emoji: "🥦", name: "broccoli" },
  { emoji: "🍕", name: "pizza" }, { emoji: "🍔", name: "burger" }, { emoji: "🌭", name: "hot dog" }, { emoji: "🍟", name: "fries" },
  { emoji: "🌮", name: "taco" }, { emoji: "🥨", name: "pretzel" }, { emoji: "🥞", name: "pancakes" }, { emoji: "🧇", name: "waffle" },
  { emoji: "🥚", name: "egg" }, { emoji: "🧀", name: "cheese" }, { emoji: "🍞", name: "bread" }, { emoji: "🥐", name: "croissant" },
  { emoji: "🍩", name: "donut" }, { emoji: "🍪", name: "cookie" }, { emoji: "🧁", name: "cupcake" }, { emoji: "🎂", name: "cake" },
  { emoji: "🍦", name: "ice cream" }, { emoji: "🍭", name: "lollipop" }, { emoji: "🍫", name: "chocolate" }, { emoji: "🍿", name: "popcorn" },
  { emoji: "🥛", name: "milk" }, { emoji: "🍯", name: "honey" }, { emoji: "🥜", name: "peanut" }, { emoji: "🍝", name: "spaghetti" },
];

export const STUFF: ReadonlyArray<Picture> = [
  { emoji: "⚽", name: "soccer ball" }, { emoji: "🏀", name: "basketball" }, { emoji: "🎈", name: "balloon" }, { emoji: "🎁", name: "present" },
  { emoji: "🚗", name: "car" }, { emoji: "🚌", name: "bus" }, { emoji: "🚂", name: "train" }, { emoji: "✈️", name: "airplane" },
  { emoji: "🚀", name: "rocket" }, { emoji: "🚲", name: "bike" }, { emoji: "⛵", name: "sailboat" }, { emoji: "🚒", name: "fire truck" },
  { emoji: "☀️", name: "sun" }, { emoji: "🌙", name: "moon" }, { emoji: "⭐", name: "star" }, { emoji: "🌈", name: "rainbow" },
  { emoji: "☁️", name: "cloud" }, { emoji: "⛄", name: "snowman" }, { emoji: "🌻", name: "sunflower" }, { emoji: "🌳", name: "tree" },
  { emoji: "🏠", name: "house" }, { emoji: "🎩", name: "top hat" }, { emoji: "👑", name: "crown" }, { emoji: "🕶️", name: "sunglasses" },
  { emoji: "🧦", name: "socks" }, { emoji: "☂️", name: "umbrella" }, { emoji: "🔑", name: "key" }, { emoji: "📚", name: "books" },
  { emoji: "✏️", name: "pencil" }, { emoji: "🎸", name: "guitar" }, { emoji: "🥁", name: "drum" }, { emoji: "🔔", name: "bell" },
  { emoji: "⏰", name: "alarm clock" }, { emoji: "🧸", name: "teddy bear" }, { emoji: "🪁", name: "kite" }, { emoji: "🎨", name: "paint" },
];

export const DECKS = ["numbers", "animals", "food", "stuff", "mix"] as const;
export type DeckId = (typeof DECKS)[number];

/** The picture list for a picture deck (numbers have none). Keys index into this list. */
export const picturesOf = (deck: DeckId): ReadonlyArray<Picture> =>
  deck === "animals" ? ANIMALS : deck === "food" ? FOOD : deck === "stuff" ? STUFF : deck === "mix" ? [...ANIMALS, ...FOOD, ...STUFF] : [];

export const LETTERS = ["B", "I", "N", "G", "O"] as const;
