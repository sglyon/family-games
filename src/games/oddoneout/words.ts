// Word pairs for Odd One Out. Everyone gets `main`; in "close word" mode the odd one gets `close`.
// Concrete, picturable things a 6-year-old can give a one-word clue for.
export interface Word { readonly word: string; readonly emoji: string }
export interface WordPair { readonly category: string; readonly main: Word; readonly close: Word }

const p = (category: string, a: [string, string], b: [string, string]): WordPair => ({
  category,
  main: { emoji: a[0], word: a[1] },
  close: { emoji: b[0], word: b[1] },
});

export const WORD_PAIRS: ReadonlyArray<WordPair> = [
  // animals
  p("An animal", ["🐶", "Dog"], ["🐱", "Cat"]),
  p("An animal", ["🦁", "Lion"], ["🐯", "Tiger"]),
  p("An animal", ["🦈", "Shark"], ["🐬", "Dolphin"]),
  p("An animal", ["🐸", "Frog"], ["🐢", "Turtle"]),
  p("An animal", ["🐝", "Bee"], ["🦋", "Butterfly"]),
  p("An animal", ["🐧", "Penguin"], ["🦉", "Owl"]),
  p("An animal", ["🐴", "Horse"], ["🦓", "Zebra"]),
  p("An animal", ["🐄", "Cow"], ["🐷", "Pig"]),
  p("An animal", ["🐍", "Snake"], ["🐊", "Crocodile"]),
  p("An animal", ["🐒", "Monkey"], ["🦍", "Gorilla"]),
  p("An animal", ["🐰", "Bunny"], ["🐭", "Mouse"]),
  p("An animal", ["🦆", "Duck"], ["🐔", "Chicken"]),
  p("An animal", ["🐘", "Elephant"], ["🦒", "Giraffe"]),
  p("An animal", ["🐙", "Octopus"], ["🦀", "Crab"]),
  p("An animal", ["🐻", "Bear"], ["🐼", "Panda"]),
  p("An animal", ["🐳", "Whale"], ["🐟", "Fish"]),
  p("An animal", ["🦖", "Dinosaur"], ["🐉", "Dragon"]),
  // food
  p("A food", ["🍕", "Pizza"], ["🍔", "Burger"]),
  p("A food", ["🍎", "Apple"], ["🍊", "Orange"]),
  p("A food", ["🍌", "Banana"], ["🍋", "Lemon"]),
  p("A food", ["🍦", "Ice cream"], ["🎂", "Cake"]),
  p("A food", ["🍪", "Cookie"], ["🍩", "Donut"]),
  p("A food", ["🥞", "Pancakes"], ["🧇", "Waffles"]),
  p("A food", ["🌮", "Taco"], ["🌭", "Hot dog"]),
  p("A food", ["🍿", "Popcorn"], ["🥨", "Pretzel"]),
  p("A food", ["🥕", "Carrot"], ["🌽", "Corn"]),
  p("A food", ["🍉", "Watermelon"], ["🍓", "Strawberry"]),
  p("A food", ["🥛", "Milk"], ["🧃", "Juice"]),
  p("A food", ["🍝", "Spaghetti"], ["🍲", "Soup"]),
  p("A food", ["🍇", "Grapes"], ["🍒", "Cherries"]),
  p("A food", ["🥚", "Egg"], ["🧀", "Cheese"]),
  // getting around
  p("Something that moves you", ["🚗", "Car"], ["🚌", "Bus"]),
  p("Something that moves you", ["🚂", "Train"], ["✈️", "Airplane"]),
  p("Something that moves you", ["🚀", "Rocket"], ["🚁", "Helicopter"]),
  p("Something that moves you", ["🚲", "Bike"], ["🛹", "Skateboard"]),
  p("Something that moves you", ["⛵", "Sailboat"], ["🚢", "Ship"]),
  p("Something that moves you", ["🚒", "Fire truck"], ["🚑", "Ambulance"]),
  // toys, music, sport
  p("Something you play", ["🎸", "Guitar"], ["🎹", "Piano"]),
  p("Something you play", ["🥁", "Drum"], ["🎺", "Trumpet"]),
  p("Something you play", ["⚽", "Soccer"], ["🏀", "Basketball"]),
  p("Something you play", ["⚾", "Baseball"], ["🎾", "Tennis"]),
  p("Something you play", ["🎈", "Balloon"], ["🪁", "Kite"]),
  p("Something you play", ["🧸", "Teddy bear"], ["🪀", "Yo-yo"]),
  // around the house
  p("Something at home", ["🛏️", "Bed"], ["🛋️", "Couch"]),
  p("Something at home", ["🪥", "Toothbrush"], ["🧼", "Soap"]),
  p("Something at home", ["📚", "Book"], ["✏️", "Pencil"]),
  p("Something at home", ["🧦", "Socks"], ["👟", "Shoes"]),
  p("Something at home", ["☂️", "Umbrella"], ["🧥", "Coat"]),
  p("Something at home", ["🎩", "Hat"], ["👑", "Crown"]),
  p("Something at home", ["⏰", "Clock"], ["📱", "Phone"]),
  // nature and places
  p("Something outside", ["☀️", "Sun"], ["🌙", "Moon"]),
  p("Something outside", ["🌧️", "Rain"], ["❄️", "Snow"]),
  p("Something outside", ["🌲", "Tree"], ["🌻", "Flower"]),
  p("Something outside", ["🌋", "Volcano"], ["⛰️", "Mountain"]),
  p("Something outside", ["🌈", "Rainbow"], ["⭐", "Star"]),
  p("A place", ["🏖️", "Beach"], ["🏕️", "Camping"]),
  p("A place", ["🏰", "Castle"], ["🏠", "House"]),
  p("A place", ["🏫", "School"], ["🏥", "Hospital"]),
  // characters
  p("A character", ["🏴‍☠️", "Pirate"], ["🥷", "Ninja"]),
  p("A character", ["🧙", "Wizard"], ["🧚", "Fairy"]),
  p("A character", ["👩‍🚒", "Firefighter"], ["👮", "Police officer"]),
  p("A character", ["🤖", "Robot"], ["👽", "Alien"]),
  p("A character", ["👻", "Ghost"], ["🧛", "Vampire"]),
  p("A character", ["🎅", "Santa"], ["⛄", "Snowman"]),
  p("A character", ["👨‍🍳", "Chef"], ["🧑‍🌾", "Farmer"]),
  p("A character", ["🦸", "Superhero"], ["🧑‍🚀", "Astronaut"]),
  p("A holiday", ["🎃", "Halloween"], ["🎄", "Christmas"]),
];
