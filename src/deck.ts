// Picture cards: concrete, kid-friendly things that are easy to explain,
// say in one word, or act out. Used for "Surprise me" and picture-only mode.
export interface PictureCard { emoji: string; word: string }

export const PICTURE_CARDS: PictureCard[] = [
  // animals
  { emoji: "🐶", word: "Dog" }, { emoji: "🐱", word: "Cat" }, { emoji: "🐘", word: "Elephant" },
  { emoji: "🦁", word: "Lion" }, { emoji: "🐒", word: "Monkey" }, { emoji: "🐸", word: "Frog" },
  { emoji: "🐍", word: "Snake" }, { emoji: "🐧", word: "Penguin" }, { emoji: "🦘", word: "Kangaroo" },
  { emoji: "🐰", word: "Bunny" }, { emoji: "🦆", word: "Duck" }, { emoji: "🐔", word: "Chicken" },
  { emoji: "🐄", word: "Cow" }, { emoji: "🐷", word: "Pig" }, { emoji: "🐴", word: "Horse" },
  { emoji: "🦒", word: "Giraffe" }, { emoji: "🐢", word: "Turtle" }, { emoji: "🦈", word: "Shark" },
  { emoji: "🐙", word: "Octopus" }, { emoji: "🦀", word: "Crab" }, { emoji: "🦋", word: "Butterfly" },
  { emoji: "🐝", word: "Bee" }, { emoji: "🕷️", word: "Spider" }, { emoji: "🦖", word: "Dinosaur" },
  { emoji: "🐻", word: "Bear" }, { emoji: "🦉", word: "Owl" }, { emoji: "🐬", word: "Dolphin" },
  { emoji: "🐳", word: "Whale" }, { emoji: "🦓", word: "Zebra" }, { emoji: "🐊", word: "Crocodile" },
  { emoji: "🦩", word: "Flamingo" }, { emoji: "🐌", word: "Snail" }, { emoji: "🦔", word: "Hedgehog" },
  { emoji: "🦇", word: "Bat" }, { emoji: "🐿️", word: "Squirrel" }, { emoji: "🦭", word: "Seal" },
  // food
  { emoji: "🍕", word: "Pizza" }, { emoji: "🍌", word: "Banana" }, { emoji: "🍎", word: "Apple" },
  { emoji: "🍦", word: "Ice cream" }, { emoji: "🍔", word: "Burger" }, { emoji: "🌭", word: "Hot dog" },
  { emoji: "🍿", word: "Popcorn" }, { emoji: "🥕", word: "Carrot" }, { emoji: "🍉", word: "Watermelon" },
  { emoji: "🎂", word: "Birthday cake" }, { emoji: "🍩", word: "Donut" }, { emoji: "🥞", word: "Pancakes" },
  { emoji: "🍝", word: "Spaghetti" }, { emoji: "🌮", word: "Taco" }, { emoji: "🍪", word: "Cookie" },
  { emoji: "🥚", word: "Egg" }, { emoji: "🧀", word: "Cheese" }, { emoji: "🍋", word: "Lemon" },
  { emoji: "🌽", word: "Corn" }, { emoji: "🥤", word: "Milkshake" },
  // people & jobs
  { emoji: "👩‍🚒", word: "Firefighter" }, { emoji: "👨‍🍳", word: "Chef" }, { emoji: "👩‍⚕️", word: "Doctor" },
  { emoji: "👮", word: "Police officer" }, { emoji: "🧑‍🚀", word: "Astronaut" }, { emoji: "🧙", word: "Wizard" },
  { emoji: "🧜", word: "Mermaid" }, { emoji: "🏴‍☠️", word: "Pirate" }, { emoji: "🤴", word: "King" },
  { emoji: "👸", word: "Queen" }, { emoji: "🤡", word: "Clown" }, { emoji: "🥷", word: "Ninja" },
  { emoji: "🧛", word: "Vampire" }, { emoji: "👻", word: "Ghost" }, { emoji: "🤖", word: "Robot" },
  { emoji: "👽", word: "Alien" }, { emoji: "🧚", word: "Fairy" }, { emoji: "🦸", word: "Superhero" },
  { emoji: "👶", word: "Baby" }, { emoji: "🎅", word: "Santa" }, { emoji: "⛄", word: "Snowman" },
  { emoji: "🧑‍🌾", word: "Farmer" }, { emoji: "💂", word: "Guard" }, { emoji: "🤠", word: "Cowboy" },
  // things
  { emoji: "🚀", word: "Rocket" }, { emoji: "🚂", word: "Train" }, { emoji: "✈️", word: "Airplane" },
  { emoji: "🚲", word: "Bicycle" }, { emoji: "🚗", word: "Car" }, { emoji: "🚁", word: "Helicopter" },
  { emoji: "⛵", word: "Sailboat" }, { emoji: "🚒", word: "Fire truck" }, { emoji: "🚌", word: "School bus" },
  { emoji: "⚽", word: "Soccer ball" }, { emoji: "🏀", word: "Basketball" }, { emoji: "🎈", word: "Balloon" },
  { emoji: "🪁", word: "Kite" }, { emoji: "🎸", word: "Guitar" }, { emoji: "🥁", word: "Drum" },
  { emoji: "🎹", word: "Piano" }, { emoji: "📱", word: "Phone" }, { emoji: "⏰", word: "Alarm clock" },
  { emoji: "☂️", word: "Umbrella" }, { emoji: "🔦", word: "Flashlight" }, { emoji: "🪥", word: "Toothbrush" },
  { emoji: "🛁", word: "Bathtub" }, { emoji: "🛏️", word: "Bed" }, { emoji: "🧸", word: "Teddy bear" },
  { emoji: "🎁", word: "Present" }, { emoji: "👑", word: "Crown" }, { emoji: "🕶️", word: "Sunglasses" },
  { emoji: "🧦", word: "Socks" }, { emoji: "👟", word: "Sneakers" }, { emoji: "🎩", word: "Top hat" },
  { emoji: "🪄", word: "Magic wand" }, { emoji: "🗝️", word: "Key" }, { emoji: "📚", word: "Books" },
  { emoji: "✏️", word: "Pencil" }, { emoji: "✂️", word: "Scissors" }, { emoji: "🔨", word: "Hammer" },
  // nature & places
  { emoji: "🌈", word: "Rainbow" }, { emoji: "☀️", word: "Sun" }, { emoji: "🌙", word: "Moon" },
  { emoji: "⭐", word: "Star" }, { emoji: "🌋", word: "Volcano" }, { emoji: "🏖️", word: "Beach" },
  { emoji: "🏰", word: "Castle" }, { emoji: "⛺", word: "Tent" }, { emoji: "🌵", word: "Cactus" },
  { emoji: "🌻", word: "Sunflower" }, { emoji: "🌲", word: "Tree" }, { emoji: "❄️", word: "Snow" },
  { emoji: "⚡", word: "Lightning" }, { emoji: "🌊", word: "Wave" }, { emoji: "🎡", word: "Ferris wheel" },
  { emoji: "🎢", word: "Roller coaster" },
  // actions (great for round 3)
  { emoji: "🏊", word: "Swimming" }, { emoji: "💃", word: "Dancing" }, { emoji: "😴", word: "Sleeping" },
  { emoji: "🤧", word: "Sneezing" }, { emoji: "🏃", word: "Running" }, { emoji: "🧗", word: "Climbing" },
  { emoji: "⛷️", word: "Skiing" }, { emoji: "🎣", word: "Fishing" }, { emoji: "🤹", word: "Juggling" },
  { emoji: "🥱", word: "Yawning" }, { emoji: "🧘", word: "Yoga" }, { emoji: "🛹", word: "Skateboarding" },
];

// Avatars players pick from when joining (no reading needed).
export const AVATARS = [
  "🦊", "🐼", "🐯", "🐸", "🐵", "🐨", "🦁", "🐷", "🐙", "🦄", "🐲", "🐳",
  "🦖", "🐝", "🦉", "🐧", "🐰", "🐮", "🦋", "🐢", "🦀", "🐬", "🦩", "🦔",
  "🐱", "🐶", "🐻", "🐹", "🐺", "🦒", "🦓", "🐘",
];
