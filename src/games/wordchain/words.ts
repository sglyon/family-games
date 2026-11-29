// Word Chain's categories and their picture words. The pictures are what a little one can tap
// instead of typing; any real word in the category counts, picture or not (the room can say
// "doesn't count" to one that doesn't fit).

export type CategoryId = "animals" | "food" | "things" | "anything";

export interface Word { readonly text: string; readonly emoji: string }

export interface Category {
  readonly id: CategoryId;
  readonly label: string;
  readonly emoji: string;
  /** "an animal", for "Say an animal that starts with B". */
  readonly prompt: string;
  readonly words: ReadonlyArray<Word>;
}

const w = (list: string): Word[] =>
  list.trim().split(/\s*,\s*/).map((pair) => {
    const [text, emoji] = pair.split(":");
    return { text, emoji };
  });

const ANIMALS = w(`
  ant:🐜, alligator:🐊, alpaca:🦙, bear:🐻, bee:🐝, bat:🦇, bird:🐦, beaver:🦫, bison:🦬, butterfly:🦋,
  cat:🐱, cow:🐮, camel:🐫, crab:🦀, chicken:🐔, cheetah:🐆, deer:🦌, dog:🐶, dolphin:🐬, duck:🦆,
  dodo:🦤, dinosaur:🦕, eagle:🦅, elephant:🐘, fox:🦊, frog:🐸, fish:🐟, flamingo:🦩, goat:🐐, giraffe:🦒,
  gorilla:🦍, goose:🪿, hippo:🦛, horse:🐴, hamster:🐹, hedgehog:🦔, iguana:🦎, jellyfish:🪼, jaguar:🐆,
  kangaroo:🦘, koala:🐨, kitten:🐈, lion:🦁, lizard:🦎, ladybug:🐞, llama:🦙, lobster:🦞, lamb:🐑,
  monkey:🐒, mouse:🐭, moose:🫎, octopus:🐙, owl:🦉, otter:🦦, orangutan:🦧, ox:🐂, oyster:🦪,
  parrot:🦜, panda:🐼, penguin:🐧, pig:🐷, peacock:🦚, poodle:🐩, rabbit:🐰, raccoon:🦝, rat:🐀,
  rhino:🦏, rooster:🐓, shark:🦈, snake:🐍, sheep:🐑, snail:🐌, spider:🕷️, squirrel:🐿️, seal:🦭,
  swan:🦢, sloth:🦥, skunk:🦨, tiger:🐯, turtle:🐢, turkey:🦃, unicorn:🦄, whale:🐳, wolf:🐺, worm:🪱,
  walrus:🦭, yak:🐃, zebra:🦓, eel:🐍, ewe:🐑, emu:🐦, newt:🦎, toad:🐸, tortoise:🐢, tuna:🐟
`);

const FOOD = w(`
  apple:🍎, avocado:🥑, banana:🍌, bread:🍞, bagel:🥯, broccoli:🥦, burger:🍔, butter:🧈, bacon:🥓,
  blueberry:🫐, burrito:🌯, carrot:🥕, cake:🍰, cookie:🍪, cheese:🧀, cherry:🍒, corn:🌽, coconut:🥥,
  cupcake:🧁, candy:🍬, chocolate:🍫, cucumber:🥒, croissant:🥐, donut:🍩, dumpling:🥟, egg:🥚,
  eggplant:🍆, fries:🍟, grapes:🍇, garlic:🧄, honey:🍯, hotdog:🌭, juice:🧃, kiwi:🥝, lemon:🍋,
  lettuce:🥬, lollipop:🍭, mango:🥭, melon:🍈, milk:🥛, mushroom:🍄, noodles:🍜, nuts:🥜, olive:🫒,
  onion:🧅, orange:🍊, pizza:🍕, pear:🍐, peach:🍑, pie:🥧, popcorn:🍿, pancake:🥞, pepper:🫑,
  potato:🥔, pineapple:🍍, pretzel:🥨, rice:🍚, sandwich:🥪, salad:🥗, strawberry:🍓, soup:🍲,
  sushi:🍣, spaghetti:🍝, taco:🌮, tomato:🍅, tea:🍵, toast:🍞, waffle:🧇, watermelon:🍉, yam:🍠,
  ice cream:🍨, rolls:🥐, steak:🥩, shrimp:🍤, salt:🧂, egg roll:🥟, nachos:🌮, tangerine:🍊, tamale:🫔,
  edamame:🫛, raisins:🍇, radish:🥕, lime:🍋, ginger:🫚
`);

const THINGS = w(`
  anchor:⚓, axe:🪓, ball:🏀, balloon:🎈, bed:🛏️, bell:🔔, book:📖, boat:⛵, bike:🚲, bus:🚌,
  broom:🧹, candle:🕯️, car:🚗, chair:🪑, clock:⏰, cup:🥤, crayon:🖍️, crown:👑, door:🚪, drum:🥁,
  doll:🪆, envelope:✉️, flag:🚩, fork:🍴, guitar:🎸, gift:🎁, glasses:👓, hat:🎩, hammer:🔨, house:🏠,
  ice:🧊, jacket:🧥, jar:🫙, kite:🪁, key:🔑, lamp:💡, ladder:🪜, lock:🔒, mirror:🪞, map:🗺️,
  magnet:🧲, necklace:📿, umbrella:☂️, piano:🎹, pencil:✏️, phone:📱, plane:✈️, rocket:🚀, robot:🤖,
  ring:💍, scissors:✂️, sock:🧦, shoe:👟, spoon:🥄, star:⭐, tent:⛺, train:🚂, teddy:🧸, trumpet:🎺,
  truck:🚚, violin:🎻, van:🚐, watch:⌚, wheel:🛞, yoyo:🪀, egg cup:🥚, easel:🎨, oven:🍳, toothbrush:🪥,
  tractor:🚜, rope:🪢, rug:🧶, radio:📻, nail:💅, needle:🪡, net:🥅, kettle:🫖, kazoo:🎺, globe:🌍,
  lantern:🏮, letter:💌, magnifier:🔍, puzzle:🧩, tooth:🦷, towel:🧺, unicycle:🚲, saw:🪚, skateboard:🛹
`);

export const CATEGORIES: Readonly<Record<CategoryId, Category>> = {
  animals: { id: "animals", label: "Animals", emoji: "🐾", prompt: "an animal", words: ANIMALS },
  food: { id: "food", label: "Food", emoji: "🍎", prompt: "a food", words: FOOD },
  things: { id: "things", label: "Things", emoji: "🧸", prompt: "a thing you can touch", words: THINGS },
  anything: { id: "anything", label: "Any word", emoji: "✨", prompt: "any word", words: [...ANIMALS, ...FOOD, ...THINGS] },
};

/** The categories "mix" deals from. */
export const MIX: ReadonlyArray<CategoryId> = ["animals", "food", "things"];
