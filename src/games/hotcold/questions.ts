// The question box. Every answer is a whole number a family can be close to without knowing it.
// Where the honest answer is "about", the number is the one most references give.
// Room questions are answered by the room itself, worked out when the round starts.

export interface Question {
  readonly id: string;
  readonly text: string;
  readonly emoji: string;
  readonly answer: number;
  /** One short line shown with the answer, or absent. */
  readonly fact?: string;
}

const q = (id: string, emoji: string, text: string, answer: number, fact?: string): Question => ({ id, emoji, text, answer, fact });

export const QUESTIONS: ReadonlyArray<Question> = [
  // animals
  q("spider-legs", "🕷️", "How many legs does a spider have?", 8),
  q("octopus-hearts", "🐙", "How many hearts does an octopus have?", 3, "Two pump blood to the gills, one to the body."),
  q("bee-eyes", "🐝", "How many eyes does a honeybee have?", 5, "Two big ones and three tiny ones on top."),
  q("bee-wings", "🐝", "How many wings does a bee have?", 4),
  q("starfish-arms", "⭐", "How many arms does a starfish usually have?", 5),
  q("lobster-legs", "🦞", "How many legs does a lobster have, claws included?", 10),
  q("cow-stomach", "🐄", "A cow's stomach has how many parts?", 4),
  q("giraffe-neck", "🦒", "How many bones are in a giraffe's neck?", 7, "The same number as in yours!"),
  q("giraffe-tall", "🦒", "How many feet tall can a giraffe grow?", 18),
  q("chick-hatch", "🐣", "How many days does a chicken egg take to hatch?", 21),
  q("dog-teeth", "🐶", "How many teeth does a grown-up dog have?", 42),
  q("cat-teeth", "🐱", "How many teeth does a grown-up cat have?", 30),
  q("cheetah-mph", "🐆", "About how many miles per hour can a cheetah run?", 70),
  q("whale-feet", "🐋", "How many feet long can a blue whale grow?", 100),
  q("elephant-lbs", "🐘", "How many pounds can an African elephant weigh?", 13000),
  q("porcupine-quills", "🦔", "How many quills does a porcupine have?", 30000),
  q("trex-feet", "🦖", "How many feet long was a T. rex, nose to tail?", 40),
  q("trex-teeth", "🦖", "About how many teeth did a T. rex have?", 60),
  // your body
  q("adult-teeth", "🦷", "How many teeth does a grown-up have, wisdom teeth too?", 32),
  q("baby-teeth", "🦷", "How many baby teeth do kids get?", 20),
  q("body-bones", "🦴", "How many bones are in a grown-up's body?", 206),
  q("hand-bones", "✋", "How many bones are in one hand, wrist included?", 27),
  q("hairs", "💇", "About how many hairs are on a person's head?", 100000),
  // games and sports
  q("piano-keys", "🎹", "How many keys are on a piano?", 88),
  q("chess-squares", "♟️", "How many squares are on a chessboard?", 64),
  q("chess-pieces", "♟️", "How many pieces are in a chess set?", 32),
  q("card-deck", "🃏", "How many cards are in a deck, without jokers?", 52),
  q("dice-dots", "🎲", "How many dots are on two dice, all added up?", 42),
  q("dominoes", "🔲", "How many dominoes are in a double-six set?", 28),
  q("rubiks", "🧩", "How many little colored squares are on the outside of a Rubik's Cube?", 54),
  q("soccer-team", "⚽", "How many players does a soccer team have on the field?", 11),
  q("soccer-minutes", "⚽", "How many minutes long is a pro soccer game?", 90),
  q("soccer-panels", "⚽", "How many patches are sewn on a classic black-and-white soccer ball?", 32, "12 black pentagons and 20 white hexagons."),
  q("hoop-feet", "🏀", "How many feet high is a basketball hoop?", 10),
  q("golf-holes", "⛳", "How many holes are on a full golf course?", 18),
  q("bowling-pins", "🎳", "How many pins are in bowling?", 10),
  q("baseball-innings", "⚾", "How many innings are in a baseball game?", 9),
  q("touchdown", "🏈", "How many points is a touchdown worth?", 6),
  q("guitar-strings", "🎸", "How many strings does a regular guitar have?", 6),
  // time and numbers
  q("leap-year", "📅", "How many days are in a leap year?", 366),
  q("day-minutes", "⏰", "How many minutes are in one day?", 1440),
  q("week-hours", "🗓️", "How many hours are in one week?", 168),
  q("hour-seconds", "⏱️", "How many seconds are in one hour?", 3600),
  q("mile-feet", "📏", "How many feet are in a mile?", 5280),
  q("gallon-cups", "🥛", "How many cups are in a gallon?", 16),
  q("nickels", "🪙", "How many nickels make a dollar?", 20),
  q("alphabet", "🔤", "How many letters are in the alphabet?", 26),
  q("mississippi", "🔤", "How many letters are in the word MISSISSIPPI?", 11),
  q("rainbow", "🌈", "How many colors are in a rainbow?", 7),
  q("stop-sign", "🛑", "How many sides does a stop sign have?", 8),
  q("cats-birds", "🐈", "How many legs do 3 cats and 2 birds have, all together?", 16),
  q("bikes-cars", "🚲", "How many wheels do 5 bikes and 2 cars have, all together?", 18),
  q("seven-people", "🖐️", "How many fingers do 7 people have, all together?", 70),
  // the world
  q("us-states", "🇺🇸", "How many states are in the United States?", 50),
  q("continents", "🌍", "How many continents are there?", 7),
  q("oceans", "🌊", "How many oceans are there?", 5),
  q("countries", "🗺️", "About how many countries are there in the world?", 195),
  q("everest", "🏔️", "How many feet tall is Mount Everest?", 29032),
  q("ocean-deep", "🌊", "About how many feet deep is the deepest spot in the ocean?", 36000),
  q("earth-around", "🌎", "How many miles is it all the way around the Earth?", 24901),
  q("eiffel", "🗼", "How many feet tall is the Eiffel Tower?", 1083),
  q("burj", "🏙️", "How many feet tall is the world's tallest building?", 2717, "The Burj Khalifa in Dubai."),
  q("burj-floors", "🏙️", "How many floors does the world's tallest building have?", 163),
  // space
  q("planets", "🪐", "How many planets go around our Sun?", 8),
  q("mars-moons", "🔴", "How many moons does Mars have?", 2),
  q("moon-walkers", "👩‍🚀", "How many people have walked on the Moon?", 12),
  q("sunlight", "☀️", "How many minutes does sunlight take to reach Earth?", 8),
  q("moon-miles", "🌕", "How many miles away is the Moon?", 239000),
  q("sun-earths", "☀️", "How many Earths could fit inside the Sun?", 1300000),
  q("sun-hot", "🔥", "How many degrees Fahrenheit is the surface of the Sun?", 10000),
];

/** What a room question may know about the players. */
export interface RoomFacts {
  readonly names: ReadonlyArray<string>;
}

const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;

/** Questions the room answers. Each needs a few players to be interesting. */
export const ROOM_QUESTIONS: ReadonlyArray<{ readonly id: string; readonly make: (f: RoomFacts) => Question }> = [
  {
    id: "room-toes",
    make: (f) => q("room-toes", "🦶", "How many toes do all the players have, all together?", f.names.length * 10, `${f.names.length} players × 10 toes.`),
  },
  {
    id: "room-letters",
    make: (f) => q("room-letters", "🔤", "How many letters are in all the players' names put together?", f.names.reduce((a, n) => a + letters(n), 0)),
  },
];

export const questionById = (id: string): Question | undefined => QUESTIONS.find((x) => x.id === id);
