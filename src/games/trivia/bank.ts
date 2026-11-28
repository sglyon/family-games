// The built-in question bank: original questions in eight categories, at three levels.
// Each entry is [question, picture, choices]; the FIRST choice is the right one (choices are
// shuffled when the question is dealt). A choice may start with an emoji, which kids'
// phones show big, e.g. "🐄 Cow".
import type { Tier } from "./domain";

export interface Category { id: string; name: string; emoji: string }
type Entry = readonly [q: string, pic: string, choices: readonly string[]];

export const CATEGORIES: Category[] = [
  { id: "animals", name: "Animals", emoji: "🐾" },
  { id: "space", name: "Space", emoji: "🚀" },
  { id: "food", name: "Food", emoji: "🍎" },
  { id: "world", name: "Around the world", emoji: "🗺️" },
  { id: "body", name: "Your body", emoji: "🫀" },
  { id: "nature", name: "Nature & weather", emoji: "🌦️" },
  { id: "numbers", name: "Numbers & words", emoji: "🔢" },
  { id: "stuff", name: "How things work", emoji: "🔧" },
];

const B: Record<string, Record<Tier, readonly Entry[]>> = {
  animals: {
    little: [
      ["Which animal says moo?", "🐄", ["🐄 Cow", "🐶 Dog", "🐱 Cat", "🦆 Duck"]],
      ["Which animal has a very long neck?", "🦒", ["🦒 Giraffe", "🐷 Pig", "🐰 Bunny", "🐢 Turtle"]],
      ["Which animal can fly?", "🪶", ["🦉 Owl", "🐘 Elephant", "🐄 Cow", "🐍 Snake"]],
      ["Which animal lives in the ocean?", "🌊", ["🐙 Octopus", "🦁 Lion", "🐴 Horse", "🐿️ Squirrel"]],
      ["Which animal hops on its big back legs?", "🦘", ["🦘 Kangaroo", "🐌 Snail", "🐍 Snake", "🐢 Turtle"]],
      ["Baby dogs are called…", "🐶", ["🐶 Puppies", "🐱 Kittens", "🐣 Chicks", "🐄 Calves"]],
      ["Which animal has black and white stripes?", "🦓", ["🦓 Zebra", "🐻 Bear", "🦒 Giraffe", "🐸 Frog"]],
    ],
    middle: [
      ["What is the largest animal that has ever lived?", "🐋", ["Blue whale", "African elephant", "T. rex", "Giant squid"]],
      ["How many legs does a spider have?", "🕷️", ["8", "6", "10", "12"]],
      ["What do you call a group of lions?", "🦁", ["A pride", "A pack", "A herd", "A flock"]],
      ["Which bird can't fly but is a great swimmer?", "🐧", ["Penguin", "Eagle", "Parrot", "Owl"]],
      ["What is a baby kangaroo called?", "🦘", ["A joey", "A cub", "A kid", "A calf"]],
      ["Which animal is the fastest runner on land?", "🐆", ["Cheetah", "Lion", "Horse", "Greyhound"]],
      ["What do caterpillars turn into?", "🐛", ["Butterflies or moths", "Beetles", "Bees", "Spiders"]],
    ],
    grown: [
      ["Which is the only mammal capable of true powered flight?", "🦇", ["Bat", "Flying squirrel", "Sugar glider", "Colugo"]],
      ["How many hearts does an octopus have?", "🐙", ["3", "1", "2", "8"]],
      ["What is a group of crows called?", "🐦", ["A murder", "A parliament", "A gaggle", "A pod"]],
      ["Which animal has fingerprints so like ours they could confuse a crime scene?", "🐨", ["Koala", "Kangaroo", "Sloth", "Panda"]],
      ["What is the national animal of Scotland?", "🏴", ["Unicorn", "Red deer", "Golden eagle", "Highland cow"]],
      ["The tiny, nearly indestructible tardigrade is nicknamed the…", "🔬", ["Water bear", "Sea monkey", "Glass frog", "Ant lion"]],
      ["Which continent has no native ants?", "🐜", ["Antarctica", "Australia", "Europe", "South America"]],
    ],
  },
  space: {
    little: [
      ["What is big and bright in the daytime sky and keeps us warm?", "🌤️", ["☀️ The Sun", "🌙 The Moon", "☁️ A cloud", "🌈 A rainbow"]],
      ["What shape is a full Moon?", "🌕", ["⚪ Circle", "🟥 Square", "🔺 Triangle", "⭐ Star"]],
      ["What do astronauts ride into space?", "🧑‍🚀", ["🚀 Rocket", "🚲 Bike", "🚂 Train", "⛵ Boat"]],
      ["Which planet do we live on?", "🏠", ["🌍 Earth", "🔴 Mars", "🪐 Saturn", "☀️ The Sun"]],
      ["When can you usually see the stars?", "✨", ["🌙 At night", "☀️ At lunchtime", "🍳 At breakfast", "🌧️ Only when it rains"]],
      ["Which planet has big rings around it?", "💍", ["🪐 Saturn", "🌍 Earth", "🔴 Mars", "🌙 The Moon"]],
      ["What do astronauts wear outside their spaceship?", "🌌", ["🧑‍🚀 A space suit", "🩱 A swimsuit", "🧥 A raincoat", "🛌 Pajamas"]],
    ],
    middle: [
      ["Which planet is closest to the Sun?", "☀️", ["Mercury", "Venus", "Earth", "Mars"]],
      ["Which planet is called the Red Planet?", "🔴", ["Mars", "Jupiter", "Venus", "Neptune"]],
      ["What is the biggest planet in our solar system?", "🪐", ["Jupiter", "Saturn", "Earth", "Neptune"]],
      ["Who was the first person to walk on the Moon?", "🌕", ["Neil Armstrong", "Buzz Aldrin", "Yuri Gagarin", "John Glenn"]],
      ["How long does Earth take to go all the way around the Sun?", "🌍", ["About a year", "About a day", "About a month", "About a week"]],
      ["What is a shooting star really?", "🌠", ["A tiny space rock burning up", "A star falling to Earth", "A satellite", "Lightning"]],
      ["What is the name of our galaxy?", "🌌", ["The Milky Way", "Andromeda", "The Big Dipper", "Orion"]],
    ],
    grown: [
      ["Which planet spins on its side, tilted about 98 degrees?", "🪐", ["Uranus", "Neptune", "Venus", "Saturn"]],
      ["Roughly how long does sunlight take to reach Earth?", "☀️", ["About 8 minutes", "About 8 seconds", "About 8 hours", "About 8 days"]],
      ["Which planet's day is longer than its year?", "⏳", ["Venus", "Mercury", "Jupiter", "Mars"]],
      ["What was the first artificial satellite, launched in 1957?", "🛰️", ["Sputnik 1", "Explorer 1", "Vostok 1", "Telstar"]],
      ["What is the hottest planet in our solar system?", "🔥", ["Venus", "Mercury", "Mars", "Jupiter"]],
      ["Olympus Mons, the tallest volcano in the solar system, is on…", "🌋", ["Mars", "Venus", "Earth", "Jupiter"]],
      ["In what year did Apollo 11 land on the Moon?", "🌕", ["1969", "1965", "1972", "1959"]],
    ],
  },
  food: {
    little: [
      ["Which fruit is yellow and curvy?", "🐒", ["🍌 Banana", "🍎 Apple", "🍇 Grapes", "🍊 Orange"]],
      ["What do bees make?", "🐝", ["🍯 Honey", "🥛 Milk", "🧀 Cheese", "🍞 Bread"]],
      ["Which one is a vegetable?", "🥗", ["🥕 Carrot", "🍰 Cake", "🍭 Lollipop", "🍦 Ice cream"]],
      ["Where does milk usually come from?", "🥛", ["🐄 Cows", "🐔 Chickens", "🐟 Fish", "🐝 Bees"]],
      ["What do chickens lay?", "🐔", ["🥚 Eggs", "🍎 Apples", "🍪 Cookies", "🧦 Socks"]],
      ["What is popcorn made from?", "🍿", ["🌽 Corn", "🥔 Potatoes", "🍚 Rice", "🍞 Bread"]],
      ["Which food is cold and melts in the sun?", "🌞", ["🍦 Ice cream", "🍕 Pizza", "🥨 Pretzel", "🥕 Carrot"]],
    ],
    middle: [
      ["Which country is pizza originally from?", "🍕", ["Italy", "France", "USA", "Mexico"]],
      ["What is guacamole mainly made of?", "🥑", ["Avocado", "Peas", "Cucumber", "Spinach"]],
      ["What is the main ingredient in hummus?", "🫘", ["Chickpeas", "Lentils", "Peanuts", "Black beans"]],
      ["Raisins are dried…", "🍇", ["Grapes", "Plums", "Cherries", "Blueberries"]],
      ["Which vegetable can make you cry when you cut it?", "🔪", ["Onion", "Carrot", "Celery", "Potato"]],
      ["What makes bread dough rise?", "🍞", ["Yeast", "Sugar", "Salt", "Butter"]],
      ["Which fruit wears its seeds on the outside?", "🍓", ["Strawberry", "Banana", "Kiwi", "Blueberry"]],
    ],
    grown: [
      ["Which spice, from crocus flowers, is the priciest by weight?", "🌸", ["Saffron", "Vanilla", "Cardamom", "Turmeric"]],
      ["Miso is made mainly from fermented…", "🍜", ["Soybeans", "Rice vinegar", "Seaweed", "Fish"]],
      ["Which country produces the most coffee?", "☕", ["Brazil", "Colombia", "Vietnam", "Ethiopia"]],
      ["Which cheese is traditional in a Greek salad?", "🥗", ["Feta", "Halloumi", "Ricotta", "Gouda"]],
      ["Which nut is ground to make marzipan?", "🌰", ["Almond", "Hazelnut", "Walnut", "Cashew"]],
      ["Which smelly fruit is banned on some Asian trains and hotels?", "🚇", ["Durian", "Jackfruit", "Lychee", "Mangosteen"]],
      ["Most 'wasabi' served outside Japan is mostly…", "🍣", ["Dyed horseradish", "Real wasabi root", "Green chili", "Avocado"]],
    ],
  },
  world: {
    little: [
      ["Where would you find lots of sand and camels?", "🐫", ["🏜️ A desert", "🏔️ A snowy mountain", "🌊 Under the sea", "🌳 A forest"]],
      ["Where do whales live?", "🐳", ["🌊 The ocean", "🛁 A bathtub", "🌳 A tree", "☁️ A cloud"]],
      ["What color is the sky on a sunny day?", "☀️", ["🔵 Blue", "🟢 Green", "🟣 Purple", "🟤 Brown"]],
      ["What is very tall, rocky, and sometimes has snow on top?", "🧗", ["⛰️ A mountain", "🕳️ A hole", "🏖️ A beach", "🛣️ A road"]],
      ["Which country has the Eiffel Tower?", "🗼", ["🇫🇷 France", "🇯🇵 Japan", "🇧🇷 Brazil", "🇨🇦 Canada"]],
      ["What do we call a place with lots and lots of trees?", "🌲", ["🌲 A forest", "🏜️ A desert", "🏙️ A city", "🏖️ A beach"]],
      ["Which animal comes from Australia?", "🇦🇺", ["🦘 Kangaroo", "🐼 Panda", "🐻‍❄️ Polar bear", "🦙 Llama"]],
    ],
    middle: [
      ["What is the capital of France?", "🇫🇷", ["Paris", "London", "Rome", "Madrid"]],
      ["Which is the largest ocean?", "🌊", ["Pacific", "Atlantic", "Indian", "Arctic"]],
      ["Egypt is on which continent?", "🐪", ["Africa", "Asia", "Europe", "South America"]],
      ["Which river flows through Egypt?", "🛶", ["Nile", "Amazon", "Thames", "Mississippi"]],
      ["Which country has the most people?", "👥", ["India", "China", "USA", "Russia"]],
      ["What is the tallest mountain in the world?", "🏔️", ["Mount Everest", "K2", "Kilimanjaro", "Mont Blanc"]],
      ["How many continents are there?", "🗺️", ["7", "5", "6", "9"]],
    ],
    grown: [
      ["What is the capital of Australia?", "🇦🇺", ["Canberra", "Sydney", "Melbourne", "Perth"]],
      ["Counting overseas territories, which country spans the most time zones?", "🕰️", ["France", "Russia", "USA", "UK"]],
      ["What is the smallest country in the world by area?", "📏", ["Vatican City", "Monaco", "San Marino", "Liechtenstein"]],
      ["Lake Titicaca sits on the border of Peru and…", "⛵", ["Bolivia", "Chile", "Ecuador", "Argentina"]],
      ["What is the driest non-polar desert on Earth?", "🏜️", ["Atacama", "Sahara", "Gobi", "Mojave"]],
      ["Which city was once called Constantinople?", "🕌", ["Istanbul", "Athens", "Cairo", "Rome"]],
      ["Which U.S. state has the longest coastline?", "🌊", ["Alaska", "Florida", "California", "Hawaii"]],
    ],
  },
  body: {
    little: [
      ["What do you smell with?", "🌸", ["👃 Nose", "👂 Ears", "👀 Eyes", "🦶 Feet"]],
      ["How many fingers are on one hand?", "✋", ["5️⃣ Five", "3️⃣ Three", "🔟 Ten", "2️⃣ Two"]],
      ["What do you see with?", "🌈", ["👀 Eyes", "👃 Nose", "👅 Tongue", "👂 Ears"]],
      ["What do you brush every morning and night?", "🪥", ["🦷 Teeth", "🦶 Toes", "🦵 Knees", "💪 Elbows"]],
      ["What goes thump-thump inside your chest?", "🩺", ["❤️ Heart", "🦴 A bone", "👃 Nose", "🦶 Foot"]],
      ["What do you hear with?", "🎵", ["👂 Ears", "👀 Eyes", "👄 Mouth", "✋ Hands"]],
      ["What grows on top of your head?", "💇", ["💇 Hair", "🌸 Flowers", "🍃 Leaves", "🍄 Mushrooms"]],
    ],
    middle: [
      ["What is the largest organ of the human body?", "🧍", ["Skin", "Liver", "Brain", "Lungs"]],
      ["How many bones does an adult human have?", "🦴", ["206", "106", "306", "56"]],
      ["Your femur is in your…", "🦵", ["Thigh", "Arm", "Skull", "Back"]],
      ["What do red blood cells carry around your body?", "🩸", ["Oxygen", "Sugar", "Germs", "Bones"]],
      ["Which organs do you breathe with?", "🫁", ["Lungs", "Stomach", "Kidneys", "Liver"]],
      ["What is the colored part of your eye called?", "👁️", ["Iris", "Pupil", "Lens", "Lash"]],
      ["How many teeth does an adult usually have, counting wisdom teeth?", "🦷", ["32", "20", "28", "40"]],
    ],
    grown: [
      ["What is the smallest bone in the human body?", "👂", ["Stapes (in the ear)", "Hyoid (in the neck)", "Coccyx (tailbone)", "Pinky toe tip"]],
      ["Which blood type is the universal donor for red cells?", "🩸", ["O negative", "AB positive", "A negative", "B positive"]],
      ["Roughly how much of an adult's body is water?", "💧", ["About 60%", "About 30%", "About 85%", "About 45%"]],
      ["Which vitamin does your skin make in sunlight?", "🌞", ["Vitamin D", "Vitamin C", "Vitamin A", "Vitamin B12"]],
      ["Which organ can regrow from as little as a quarter of itself?", "🧬", ["Liver", "Kidney", "Heart", "Pancreas"]],
      ["What is the hardest substance in the human body?", "🦷", ["Tooth enamel", "Bone", "Fingernail", "Cartilage"]],
      ["About how many times does an adult heart beat in a day?", "❤️", ["About 100,000", "About 10,000", "About 1,000,000", "About 25,000"]],
    ],
  },
  nature: {
    little: [
      ["What do plants need to grow?", "🌱", ["💧 Water", "🍬 Candy", "🧸 Toys", "📺 TV"]],
      ["What can you see when the sun shines after rain?", "🌦️", ["🌈 A rainbow", "⛄ A snowman", "🌙 The Moon", "🎈 A balloon"]],
      ["Which one is the coldest?", "🥶", ["🧊 Ice", "🔥 Fire", "☕ Hot cocoa", "☀️ Sunshine"]],
      ["What color are most leaves in summer?", "🍃", ["🟢 Green", "🔵 Blue", "🟣 Purple", "⚫ Black"]],
      ["Which one grows from a seed?", "🌱", ["🌻 Sunflower", "🪨 Rock", "🧱 Brick", "🥄 Spoon"]],
      ["What makes the loud BOOM in a storm?", "⛈️", ["🌩️ Thunder", "🌈 A rainbow", "❄️ Snowflakes", "🎐 Wind chimes"]],
      ["Which season comes after winter?", "❄️", ["🌷 Spring", "☀️ Summer", "🍂 Fall", "⛄ More winter"]],
    ],
    middle: [
      ["Which gas do plants take in from the air?", "🌿", ["Carbon dioxide", "Oxygen", "Helium", "Nitrogen"]],
      ["What do we call how plants make food from sunlight?", "☀️", ["Photosynthesis", "Pollination", "Evaporation", "Germination"]],
      ["Which kind of tree grows the tallest?", "🌲", ["Coast redwood", "Oak", "Maple", "Baobab"]],
      ["What is it called when balls of ice fall from the clouds?", "🧊", ["Hail", "Fog", "Dew", "Mist"]],
      ["What do you call a scientist who studies weather?", "🌪️", ["Meteorologist", "Geologist", "Biologist", "Astronomer"]],
      ["What is the calm center of a hurricane called?", "🌀", ["The eye", "The core", "The heart", "The funnel"]],
      ["Bees help flowers make seeds by spreading…", "🐝", ["Pollen", "Nectar", "Honey", "Wax"]],
    ],
    grown: [
      ["What is the most abundant gas in Earth's atmosphere?", "🌍", ["Nitrogen", "Oxygen", "Carbon dioxide", "Argon"]],
      ["What is the study of fungi called?", "🍄", ["Mycology", "Phycology", "Entomology", "Ornithology"]],
      ["Which scale rates wind from 0 (calm) to 12 (hurricane) by what you observe?", "🌬️", ["Beaufort", "Richter", "Fujita", "Saffir–Simpson"]],
      ["The oldest known living trees, nearly 5,000 years old, are…", "🌳", ["Bristlecone pines", "Giant sequoias", "Baobabs", "Olive trees"]],
      ["What causes Earth's seasons?", "🌗", ["The tilt of Earth's axis", "Our distance from the Sun", "The Moon", "Solar flares"]],
      ["Which cloud is the towering thunderstorm cloud?", "⛈️", ["Cumulonimbus", "Cirrus", "Stratus", "Altostratus"]],
      ["Botanically, bamboo is a…", "🎋", ["Grass", "Tree", "Fern", "Vine"]],
    ],
  },
  numbers: {
    little: [
      ["How many legs does a dog have?", "🐶", ["4️⃣ Four", "2️⃣ Two", "6️⃣ Six", "8️⃣ Eight"]],
      ["Which number comes after 3?", "3️⃣", ["4️⃣ Four", "2️⃣ Two", "7️⃣ Seven", "1️⃣ One"]],
      ["Which shape has three sides?", "📐", ["🔺 Triangle", "🟥 Square", "⚪ Circle", "⭐ Star"]],
      ["How many wheels does a bicycle have?", "🚲", ["2️⃣ Two", "3️⃣ Three", "4️⃣ Four", "1️⃣ One"]],
      ["Which letter does Apple start with?", "🍎", ["A", "B", "P", "M"]],
      ["Which is the biggest number?", "🔢", ["🔟 Ten", "5️⃣ Five", "2️⃣ Two", "7️⃣ Seven"]],
      ["How many days are in a week?", "📅", ["7️⃣ Seven", "5️⃣ Five", "3️⃣ Three", "🔟 Ten"]],
    ],
    middle: [
      ["What is 7 × 8?", "✖️", ["56", "54", "64", "48"]],
      ["How many sides does a hexagon have?", "⬡", ["6", "5", "7", "8"]],
      ["What is the opposite of 'ancient'?", "🏛️", ["Modern", "Old", "Huge", "Quiet"]],
      ["How many seconds are in 5 minutes?", "⏱️", ["300", "500", "250", "60"]],
      ["Which word is a noun?", "📖", ["Banana", "Quickly", "Jump", "Happy"]],
      ["What is half of 150?", "➗", ["75", "50", "70", "100"]],
      ["Which of these is a prime number?", "🔢", ["13", "15", "21", "27"]],
    ],
    grown: [
      ["Which number word has its letters in alphabetical order?", "🔤", ["Forty", "Thirty", "Seven", "Ninety"]],
      ["What is 50 in Roman numerals?", "🏛️", ["L", "C", "D", "X"]],
      ["A word that reads the same backward, like 'racecar', is a…", "🔁", ["Palindrome", "Anagram", "Acronym", "Homophone"]],
      ["How many zeros are in one billion?", "💰", ["9", "6", "12", "10"]],
      ["The 'e' in 'e.g.' stands for the Latin word…", "📜", ["Exempli", "Est", "Ego", "Et"]],
      ["What is 15% of 200?", "🧮", ["30", "15", "20", "35"]],
      ["'Robot' comes from a Czech word meaning…", "🤖", ["Forced labor", "Machine", "Metal man", "Thinker"]],
    ],
  },
  stuff: {
    little: [
      ["What do you use to cut paper?", "📄", ["✂️ Scissors", "🥄 Spoon", "🧽 Sponge", "🪥 Toothbrush"]],
      ["What tells you the time?", "⌚", ["⏰ Clock", "🧦 Sock", "🎈 Balloon", "🍩 Donut"]],
      ["What has pedals and a bell?", "🔔", ["🚲 Bike", "🚗 Car", "✈️ Plane", "🛶 Canoe"]],
      ["Which one keeps ice cream frozen?", "🍦", ["🧊 Freezer", "🔥 Oven", "📺 TV", "🛏️ Bed"]],
      ["What can you use to call Grandma far away?", "👵", ["📱 Phone", "🥄 Spoon", "🧸 Teddy bear", "🍌 Banana"]],
      ["What keeps you dry in the rain?", "🌧️", ["☂️ Umbrella", "🧺 Basket", "🎸 Guitar", "🍦 Ice cream"]],
      ["What does a firefighter spray on a fire?", "🚒", ["💧 Water", "🥤 Soda", "🍯 Honey", "🥛 Milk"]],
    ],
    middle: [
      ["Who got the first patent for the telephone?", "☎️", ["Alexander Graham Bell", "Thomas Edison", "Nikola Tesla", "Benjamin Franklin"]],
      ["Which way does a compass needle point?", "🧭", ["North", "South", "East", "At the Sun"]],
      ["Which of these does a magnet pick up?", "🧲", ["Iron", "Plastic", "Wood", "Glass"]],
      ["What does 'www' stand for in a web address?", "🌐", ["World Wide Web", "Wide World Web", "World Web Window", "Web Wide World"]],
      ["At what temperature does water freeze?", "🌡️", ["0 °C", "32 °C", "10 °C", "100 °C"]],
      ["What did the Wright brothers build?", "🛩️", ["The first working airplane", "The first car", "The telephone", "The light bulb"]],
      ["A seesaw is which simple machine?", "⚖️", ["A lever", "A pulley", "A wheel and axle", "A screw"]],
    ],
    grown: [
      ["In which decade did the first iPhone come out?", "📱", ["2000s", "1990s", "2010s", "1980s"]],
      ["Which element has the chemical symbol Fe?", "⚗️", ["Iron", "Lead", "Tin", "Fluorine"]],
      ["What does HTTP stand for?", "🌐", ["HyperText Transfer Protocol", "High Tech Transfer Program", "Home Tool Transfer Protocol", "HyperText Transmission Process"]],
      ["Who is credited with inventing the World Wide Web?", "💻", ["Tim Berners-Lee", "Bill Gates", "Steve Jobs", "Vint Cerf"]],
      ["What is the most common element in the universe?", "✨", ["Hydrogen", "Helium", "Oxygen", "Carbon"]],
      ["Roughly how fast does light travel?", "💡", ["300,000 km per second", "300,000 km per hour", "3,000 km per second", "30 million km per second"]],
      ["Which metal is liquid at room temperature?", "🌡️", ["Mercury", "Lead", "Aluminum", "Tin"]],
    ],
  },
};

export interface BankQuestion { id: string; cat: string; tier: Tier; text: string; pic: string; choices: string[] }

export const BANK: BankQuestion[] = CATEGORIES.flatMap((c) =>
  (Object.keys(B[c.id]) as Tier[]).flatMap((tier) =>
    B[c.id][tier].map(([text, pic, choices], i) => ({ id: `${c.id}.${tier}.${i}`, cat: c.id, tier, text, pic, choices: [...choices] })),
  ),
);
