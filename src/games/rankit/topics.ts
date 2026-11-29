// The built-in topics: things a 6-year-old can picture and a grandparent has opinions about.
// Each topic has a top and bottom label for the ladder and a pool of items (every one with a
// picture); a round deals a few of them, so the same topic plays differently next time.
// Original wording.

export interface Item {
  readonly text: string;
  readonly emoji: string;
}
export interface Topic {
  readonly emoji: string;
  readonly title: string;
  /** What #1 means ("Yummiest"). */
  readonly hi: string;
  /** What the last spot means ("Yuckiest"). */
  readonly lo: string;
  readonly pool: ReadonlyArray<Item>;
}

const t = (emoji: string, title: string, hi: string, lo: string, items: string): Topic => ({
  emoji,
  title,
  hi,
  lo,
  pool: items.split(",").map((s) => {
    const [e, ...w] = s.trim().split(" ");
    return { emoji: e, text: w.join(" ") };
  }),
});

export const TOPICS: ReadonlyArray<Topic> = [
  t("🍕", "Pizza toppings", "Yummiest", "Yuckiest", "🧀 Extra cheese, 🍄 Mushrooms, 🍍 Pineapple, 🫑 Peppers, 🫒 Olives, 🧅 Onions, 🌶️ Spicy salami"),
  t("🦁", "Scary animals", "Scariest", "Least scary", "🦈 Shark, 🐍 Snake, 🕷️ Spider, 🐻 Bear, 🐊 Crocodile, 🐝 Bee, 🦇 Bat"),
  t("🍦", "Ice cream flavors", "Best", "Worst", "🍫 Chocolate, 🍓 Strawberry, 🍦 Vanilla, 🌿 Mint chip, 🍪 Cookie dough, 🥜 Peanut butter, 🍋 Lemon sorbet"),
  t("🧹", "Chores", "Worst", "Easiest", "🍽️ Washing dishes, 🧺 Folding laundry, 🛏️ Making the bed, 🗑️ Taking out trash, 🐶 Walking the dog, 🧸 Picking up toys, 🚽 Cleaning the toilet"),
  t("🦸", "Superpowers", "Coolest", "Least cool", "🕊️ Flying, 👻 Invisible, 🧠 Read minds, ⏱️ Stop time, 💪 Super strong, 🐬 Talk to animals, ⚡ Super fast"),
  t("🥦", "Vegetables", "Yummiest", "Yuckiest", "🥕 Carrots, 🥦 Broccoli, 🌽 Corn, 🫛 Peas, 🥬 Spinach, 🍅 Tomato, 🥒 Pickles"),
  t("🏖️", "Places to go", "Most fun", "Least fun", "🏖️ The beach, 🏕️ Camping, 🎢 Theme park, 🏔️ The mountains, 🏛️ A museum, 🦁 The zoo, 🏙️ A big city"),
  t("🐶", "Pets", "Best pet", "Worst pet", "🐶 Dog, 🐱 Cat, 🐠 Fish, 🐹 Hamster, 🦜 Parrot, 🐢 Turtle, 🐍 Snake"),
  t("🍬", "Candy", "Best", "Worst", "🍫 Chocolate bar, 🍭 Lollipop, 🍬 Gummy bears, 🍿 Caramel corn, 🍒 Sour candy, 🍡 Marshmallows, 🌿 Black licorice"),
  t("☀️", "Seasons and weather", "Best", "Worst", "☀️ Sunny summer, ❄️ Snow day, 🍂 Fall leaves, 🌸 Spring flowers, 🌧️ Rainy day, ⛈️ Thunderstorm"),
  t("🎮", "Ways to spend a Saturday", "Best", "Worst", "🎮 Video games, 🚲 Bike ride, 📚 Reading, 🛋️ Pajamas all day, 🏊 Swimming, 🎨 Arts and crafts, 🛒 Errands"),
  t("🌙", "Bedtime things", "Can't sleep without", "Don't need", "🧸 A stuffie, 💡 Night light, 📖 A story, 🥛 Glass of water, 🎵 Music, 🧦 Socks on, 🚪 Door open"),
  t("🦖", "Dinosaurs", "Coolest", "Least cool", "🦖 T. rex, 🦕 Long neck, 🦴 Triceratops, 🪶 Raptor, 🐊 Spinosaurus, 🦅 Pterodactyl"),
  t("🥞", "Breakfasts", "Best", "Worst", "🥞 Pancakes, 🧇 Waffles, 🥣 Cereal, 🍳 Eggs, 🥓 Bacon, 🥯 Bagel, 🥄 Oatmeal"),
  t("🌍", "Animals to be for a day", "Most fun", "Least fun", "🐬 Dolphin, 🦅 Eagle, 🐈 House cat, 🐘 Elephant, 🐒 Monkey, 🐌 Snail, 🐧 Penguin"),
  t("🎂", "Party foods", "Best", "Worst", "🎂 Cake, 🍕 Pizza, 🍪 Cookies, 🌭 Hot dogs, 🍉 Watermelon, 🥕 Veggie tray, 🍿 Popcorn"),
  t("🚗", "Ways to travel", "Best", "Worst", "✈️ Airplane, 🚂 Train, 🚗 Car, 🚢 Big boat, 🚲 Bike, 🚌 Bus, 🎈 Hot air balloon"),
  t("🎪", "Jobs", "Most fun", "Least fun", "🚀 Astronaut, 👩‍🍳 Chef, 👩‍🚒 Firefighter, 🐾 Vet, 🎤 Pop star, 👩‍🏫 Teacher, 🧑‍💼 Office boss"),
  t("🍎", "Fruit", "Yummiest", "Yuckiest", "🍎 Apple, 🍌 Banana, 🍓 Strawberry, 🍇 Grapes, 🥝 Kiwi, 🍊 Orange, 🥥 Coconut"),
  t("👻", "Spooky things", "Spookiest", "Least spooky", "👻 Ghost, 🧛 Vampire, 🧟 Zombie, 🤡 Clown, 🕸️ Spider web, 🎃 Jack-o'-lantern, 🧙 Witch"),
  t("🏰", "Places to live", "Best", "Worst", "🏰 A castle, 🌳 A treehouse, 🚀 A space station, 🏝️ An island, 🛶 A houseboat, 🏔️ An igloo, 🚐 A camper van"),
  t("🎵", "Sounds", "Most annoying", "Least annoying", "⏰ Alarm clock, 🦟 Buzzing bug, 🍽️ Loud chewing, 🐕 Barking dog, 🚨 Car alarm, 👶 Crying baby, 🎶 Same song again"),
  t("🎁", "Presents", "Best", "Worst", "🧸 A toy, 💵 Money, 🧦 Socks, 📚 A book, 🍫 Candy, 🎟️ A trip somewhere, 🐶 A puppy"),
  t("🧀", "Sandwiches", "Yummiest", "Yuckiest", "🥜 PB and jelly, 🧀 Grilled cheese, 🥓 BLT, 🍗 Chicken, 🥒 Cucumber, 🐟 Tuna, 🍌 Banana and honey"),
  t("🏀", "Sports", "Most fun to play", "Least fun", "⚽ Soccer, 🏀 Basketball, 🏊 Swimming, ⚾ Baseball, 🎾 Tennis, ⛸️ Ice skating, ⛳ Mini golf"),
  t("😱", "Scary moments", "Scariest", "Least scary", "🕳️ A dark basement, 🎢 Top of the roller coaster, 🩺 A shot at the doctor, 🎤 Singing on stage, ⛈️ Loud thunder, 🕷️ Spider on your bed"),
  t("🦄", "Pretend creatures", "Best friend to have", "Worst", "🦄 Unicorn, 🐉 Dragon, 🧜 Mermaid, 🧚 Fairy, 👹 Troll, 🧞 Genie, 👽 Alien"),
  t("🛝", "Playground things", "Best", "Worst", "🛝 Slide, 🎠 Swings, 🧗 Climbing wall, 🔄 Merry-go-round, 🪜 Monkey bars, 🏖️ Sandbox, ⚖️ Seesaw"),
  t("🍝", "Dinners", "Best", "Worst", "🍝 Spaghetti, 🌮 Tacos, 🍔 Burgers, 🍣 Sushi, 🍲 Soup, 🥗 Salad, 🍗 Fried chicken"),
  t("📺", "Things that are hard to wait for", "Hardest", "Easiest", "🎄 Birthday or holiday, 🍪 Cookies in the oven, 🚗 Long car ride, 📦 A package, 🩺 Doctor's waiting room, 🚽 The bathroom line"),
  t("🐛", "Bugs", "Coolest", "Grossest", "🦋 Butterfly, 🐞 Ladybug, 🐜 Ant, 🦗 Cricket, 🪲 Beetle, 🪳 Cockroach, 🐌 Slug"),
  t("🎨", "Colors", "Best", "Worst", "🔴 Red, 🔵 Blue, 🟢 Green, 🟣 Purple, 🟡 Yellow, 🟠 Orange, 🟤 Brown"),
  t("🧃", "Drinks", "Best", "Worst", "🧃 Juice box, 🥛 Milk, 💧 Water, 🍫 Hot chocolate, 🥤 Soda, 🍋 Lemonade, 🍵 Tea"),
  t("🏠", "Rooms in a house", "Best", "Worst", "🛏️ Bedroom, 🍳 Kitchen, 🛋️ Living room, 🛁 Bathroom, 🚗 Garage, 🕸️ Attic, 🧺 Laundry room"),
  t("🌊", "Ocean animals", "Coolest", "Least cool", "🐋 Whale, 🐙 Octopus, 🦈 Shark, 🐢 Sea turtle, 🐬 Dolphin, 🪼 Jellyfish, 🦀 Crab"),
  t("🎬", "Movie snacks", "Best", "Worst", "🍿 Popcorn, 🍫 Chocolate, 🌭 Hot dog, 🥨 Pretzel, 🧃 Slushie, 🍬 Gummy worms, 🥕 Carrot sticks"),
  t("😴", "Ways to wake up", "Best", "Worst", "☀️ Sunshine on your face, 🐶 Dog licking you, ⏰ Loud alarm, 🥞 Smell of pancakes, 💦 Cold water splash, 🎺 A trumpet"),
  t("🏆", "Board game moments", "Best", "Worst", "🎲 Rolling a double, 🏁 Winning, 😤 Going back to start, 🃏 Drawing a great card, ⏳ Waiting for your turn, 🧩 Losing a piece"),
  t("🍰", "Desserts", "Best", "Worst", "🍰 Cake, 🥧 Pie, 🍪 Cookies, 🍩 Donut, 🍮 Pudding, 🧁 Cupcake, 🍉 Fruit salad"),
  t("🐾", "Farm animals", "Cutest", "Least cute", "🐷 Pig, 🐮 Cow, 🐔 Chicken, 🐑 Sheep, 🐴 Horse, 🐐 Goat, 🦆 Duck"),
  t("🌟", "Holidays", "Best", "Least exciting", "🎂 Your birthday, 🎄 Winter holidays, 🎃 Halloween, 🐰 Spring egg hunt, 🎆 Fireworks night, 💝 Valentine's Day, 🦃 Thanksgiving"),
  t("🧩", "Rainy day activities", "Best", "Worst", "🧩 A puzzle, 🏰 Pillow fort, 🍪 Baking, 🎬 Movie marathon, 🎲 Board games, 🧹 Cleaning your room, 💤 A nap"),
  t("💤", "Things that make you sleepy", "Sleepiest", "Least sleepy", "🛁 A warm bath, 📚 A long book, 🚗 A car ride, 🍝 A big dinner, 🎻 Quiet music, 🧮 Math homework"),
  t("🪐", "Places in space", "Most want to visit", "Least", "🌕 The Moon, 🔴 Mars, 🪐 Saturn's rings, ☀️ Near the Sun, ☄️ A comet, 🛸 An alien planet"),
  t("🤢", "Gross things", "Grossest", "Least gross", "🦷 Stepping on gum, 🧦 Stinky socks, 🤧 A sneeze on you, 🪱 Worm in an apple, 🧻 Wet toilet paper, 🍌 Mushy banana"),
  t("🎤", "Things to be famous for", "Best", "Worst", "🎤 Singing, ⚽ Sports, 🎬 Movies, 🔬 Inventing something, 📚 Writing books, 🤣 Being funny, 🌭 Eating the most hot dogs"),
];
