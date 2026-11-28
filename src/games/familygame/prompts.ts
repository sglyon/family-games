// Questions for Who Said It? Every one has an answer a six-year-old can give, and most
// have a set of picture answers so nobody has to type.

export interface Pic { readonly emoji: string; readonly word: string }

export type PicSet = "animal" | "food" | "place" | "thing" | "character" | "activity" | "power" | "sound";

export const PICS: Record<PicSet, ReadonlyArray<Pic>> = {
  animal: [
    { emoji: "🐶", word: "Dog" }, { emoji: "🐱", word: "Cat" }, { emoji: "🐘", word: "Elephant" }, { emoji: "🦁", word: "Lion" },
    { emoji: "🐒", word: "Monkey" }, { emoji: "🐸", word: "Frog" }, { emoji: "🐧", word: "Penguin" }, { emoji: "🐰", word: "Bunny" },
    { emoji: "🦒", word: "Giraffe" }, { emoji: "🐢", word: "Turtle" }, { emoji: "🦈", word: "Shark" }, { emoji: "🐙", word: "Octopus" },
    { emoji: "🦖", word: "Dinosaur" }, { emoji: "🦄", word: "Unicorn" }, { emoji: "🐬", word: "Dolphin" }, { emoji: "🦉", word: "Owl" },
    { emoji: "🐻", word: "Bear" }, { emoji: "🐴", word: "Horse" }, { emoji: "🐍", word: "Snake" }, { emoji: "🐉", word: "Dragon" },
  ],
  food: [
    { emoji: "🍕", word: "Pizza" }, { emoji: "🍦", word: "Ice cream" }, { emoji: "🍌", word: "Banana" }, { emoji: "🍎", word: "Apple" },
    { emoji: "🍔", word: "Burger" }, { emoji: "🌮", word: "Taco" }, { emoji: "🍝", word: "Spaghetti" }, { emoji: "🥞", word: "Pancakes" },
    { emoji: "🍪", word: "Cookie" }, { emoji: "🍩", word: "Donut" }, { emoji: "🥕", word: "Carrot" }, { emoji: "🍉", word: "Watermelon" },
    { emoji: "🧀", word: "Cheese" }, { emoji: "🍿", word: "Popcorn" }, { emoji: "🎂", word: "Cake" }, { emoji: "🍓", word: "Strawberry" },
    { emoji: "🥦", word: "Broccoli" }, { emoji: "🌭", word: "Hot dog" }, { emoji: "🍫", word: "Chocolate" }, { emoji: "🥨", word: "Pretzel" },
  ],
  place: [
    { emoji: "🏖️", word: "The beach" }, { emoji: "🏰", word: "A castle" }, { emoji: "🌋", word: "A volcano" }, { emoji: "🚀", word: "Space" },
    { emoji: "🌲", word: "The forest" }, { emoji: "🏔️", word: "The mountains" }, { emoji: "🎡", word: "A fair" }, { emoji: "🦁", word: "The zoo" },
    { emoji: "🌊", word: "Under the sea" }, { emoji: "🏝️", word: "An island" }, { emoji: "❄️", word: "The North Pole" }, { emoji: "🏕️", word: "Camping" },
    { emoji: "🎢", word: "A theme park" }, { emoji: "🛝", word: "The playground" }, { emoji: "🏠", word: "Home" }, { emoji: "🌵", word: "The desert" },
  ],
  thing: [
    { emoji: "🧸", word: "Teddy bear" }, { emoji: "🎈", word: "Balloon" }, { emoji: "⚽", word: "Ball" }, { emoji: "🚲", word: "Bike" },
    { emoji: "🪁", word: "Kite" }, { emoji: "🎸", word: "Guitar" }, { emoji: "📚", word: "Books" }, { emoji: "🖍️", word: "Crayons" },
    { emoji: "🎮", word: "Video game" }, { emoji: "🪄", word: "Magic wand" }, { emoji: "👑", word: "Crown" }, { emoji: "🔦", word: "Flashlight" },
    { emoji: "🛼", word: "Roller skates" }, { emoji: "🎁", word: "A present" }, { emoji: "🧩", word: "Puzzle" }, { emoji: "🚂", word: "Toy train" },
  ],
  character: [
    { emoji: "🧙", word: "Wizard" }, { emoji: "🧜", word: "Mermaid" }, { emoji: "🏴‍☠️", word: "Pirate" }, { emoji: "🤴", word: "Prince" },
    { emoji: "👸", word: "Princess" }, { emoji: "🥷", word: "Ninja" }, { emoji: "🤖", word: "Robot" }, { emoji: "👽", word: "Alien" },
    { emoji: "🧚", word: "Fairy" }, { emoji: "🦸", word: "Superhero" }, { emoji: "🧑‍🚀", word: "Astronaut" }, { emoji: "👩‍🚒", word: "Firefighter" },
    { emoji: "👨‍🍳", word: "Chef" }, { emoji: "👩‍⚕️", word: "Doctor" }, { emoji: "🤠", word: "Cowboy" }, { emoji: "🧛", word: "Vampire" },
  ],
  activity: [
    { emoji: "🏊", word: "Swimming" }, { emoji: "💃", word: "Dancing" }, { emoji: "😴", word: "Sleeping" }, { emoji: "🏃", word: "Running" },
    { emoji: "🧗", word: "Climbing" }, { emoji: "🎨", word: "Painting" }, { emoji: "🎤", word: "Singing" }, { emoji: "🚴", word: "Biking" },
    { emoji: "📖", word: "Reading" }, { emoji: "🎮", word: "Video games" }, { emoji: "⚽", word: "Soccer" }, { emoji: "🍳", word: "Cooking" },
    { emoji: "🎣", word: "Fishing" }, { emoji: "🧱", word: "Building" }, { emoji: "🛹", word: "Skateboarding" }, { emoji: "🤸", word: "Cartwheels" },
  ],
  power: [
    { emoji: "🕊️", word: "Flying" }, { emoji: "👻", word: "Turn invisible" }, { emoji: "⚡", word: "Super speed" }, { emoji: "💪", word: "Super strength" },
    { emoji: "🐾", word: "Talk to animals" }, { emoji: "⏰", word: "Stop time" }, { emoji: "🌀", word: "Teleport" }, { emoji: "🔥", word: "Make fire" },
    { emoji: "❄️", word: "Make ice" }, { emoji: "🫧", word: "Breathe underwater" }, { emoji: "🦎", word: "Change shape" }, { emoji: "🧠", word: "Read minds" },
  ],
  sound: [
    { emoji: "🐮", word: "Moo" }, { emoji: "🐶", word: "Woof" }, { emoji: "🦁", word: "Roar" }, { emoji: "🐱", word: "Meow" },
    { emoji: "🦆", word: "Quack" }, { emoji: "🐷", word: "Oink" }, { emoji: "🐸", word: "Ribbit" }, { emoji: "🐍", word: "Hiss" },
    { emoji: "🐺", word: "Howl" }, { emoji: "🐝", word: "Buzz" }, { emoji: "🐔", word: "Cluck" }, { emoji: "🐴", word: "Neigh" },
  ],
};

export interface Prompt { readonly id: string; readonly text: string; readonly pics?: PicSet }

const P = (id: string, text: string, pics?: PicSet): Prompt => ({ id, text, pics });

export const PROMPTS: ReadonlyArray<Prompt> = [
  P("pet", "If you could have any pet, what would it be?", "animal"),
  P("zoo", "Which animal at the zoo would you visit first?", "animal"),
  P("be-animal", "If you were an animal for a day, which one?", "animal"),
  P("scary-animal", "What animal would be the worst roommate?", "animal"),
  P("ride", "What animal would you ride to school?", "animal"),
  P("talk-animal", "Which animal do you wish could talk?", "animal"),
  P("noise", "What animal noise can you do best?", "sound"),
  P("forever-food", "What food could you eat every day forever?", "food"),
  P("yuck", "What food do you think is yucky?", "food"),
  P("bday-dinner", "What would you pick for your birthday dinner?", "food"),
  P("pizza-top", "What's the best thing to put on a pizza?", "food"),
  P("snack", "What's your favorite snack?", "food"),
  P("breakfast", "What's the best breakfast?", "food"),
  P("dessert", "If dessert came first, what would you have?", "food"),
  P("trip", "Where would you go on a magic trip?", "place"),
  P("live", "If you could live anywhere, where would it be?", "place"),
  P("vacation", "Where's the best place for a vacation?", "place"),
  P("hide", "Where's the best hiding spot in a house?"),
  P("toy", "What toy would you save in a fire drill?", "thing"),
  P("island", "What one thing would you take to a desert island?", "thing"),
  P("invent", "What would you invent if you could invent anything?"),
  P("pocket", "What's something you'd love to find in your pocket?", "thing"),
  P("grow-up", "What do you want to be when you grow up?", "character"),
  P("costume", "What's the best costume ever?", "character"),
  P("movie-hero", "Who would you be in a movie?", "character"),
  P("power", "What superpower would you pick?", "power"),
  P("hobby", "What's the most fun thing to do on a rainy day?", "activity"),
  P("sunny", "What's the best thing to do on a sunny day?", "activity"),
  P("olympics", "What would you win a gold medal for?", "activity"),
  P("weekend", "What's the best way to spend a Saturday?", "activity"),
  P("pet-name", "What's a funny name for a pet goldfish?"),
  P("robot-name", "What would you name your robot?"),
  P("dragon-name", "What would you name a baby dragon?"),
  P("band", "What would you call your band?"),
  P("ice-cream", "Make up a new ice cream flavor."),
  P("holiday", "Make up a new holiday. What's it called?"),
  P("rule", "If you were in charge, what rule would you make?"),
  P("wish", "If you had one wish, what would it be?"),
  P("bed", "What's something you'd never want to find in your bed?"),
  P("smell", "What's the best smell in the world?"),
  P("sound-love", "What's a sound that makes you happy?"),
  P("color", "If you could rename the color blue, what would you call it?"),
  P("shoes", "What would your dream shoes look like?"),
  P("house", "What would you add to your house if you could?"),
  P("candy-house", "What's the first thing you'd eat in a candy house?"),
  P("sing", "What song should everybody know?"),
  P("joke", "What's something that always makes you laugh?"),
  P("scared", "What's something that's a little bit scary?"),
  P("brave", "What's the bravest thing you've done?"),
  P("teacher", "What would you teach a class about?"),
  P("king", "If you were king or queen, what would you eat every day?", "food"),
  P("tiny", "If you were tiny as an ant, where would you explore?", "place"),
  P("giant", "If you were a giant, what would you do first?"),
  P("alien", "What would you show an alien on Earth?"),
  P("time", "If you could visit any time, past or future, when?"),
  P("swap", "Whose job would you like to try for a day?", "character"),
  P("sleepover", "What's a must-have at a sleepover?", "thing"),
  P("car", "What would your dream car do?"),
  P("weather", "If you could make the weather, what would it be tomorrow?"),
  P("silly", "What's the silliest word you know?"),
  P("monster", "What does the monster under the bed eat for lunch?", "food"),
  P("grandma", "What's something grandparents are best at?"),
  P("family", "What's the best thing our family does together?", "activity"),
  P("dance", "Name a dance move (make one up!)"),
  P("planet", "What would you name a new planet?"),
  P("treasure", "What's inside the treasure chest?", "thing"),
];

export const ALL_PICS: ReadonlyArray<Pic> = Object.values(PICS).flat();
