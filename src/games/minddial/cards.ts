// Mind Dial: the spectrum cards. Each card is a line between two ends ("Cold" to "Hot"); the
// clue-giver names something that sits at their secret spot on that line. Every end has a picture
// so a 6-year-old who can't read yet still knows which way is which.
//
// Write a good card: the ends are opposites, and lots of everyday things sit somewhere in between
// (a bath is warm, a snowball is cold, the sun is hot). Families argue about the middle: that's the fun.

export const DECK_IDS = ["kids", "family", "silly", "mix"] as const;
export type DeckId = (typeof DECK_IDS)[number];

export interface Card {
  readonly id: string;
  readonly left: string;
  readonly leftEmoji: string;
  readonly right: string;
  readonly rightEmoji: string;
}

type Raw = readonly [left: string, leftEmoji: string, right: string, rightEmoji: string];

const KIDS: ReadonlyArray<Raw> = [
  ["Cold", "🧊", "Hot", "🔥"],
  ["Tiny", "🐜", "Huge", "🐘"],
  ["Slow", "🐢", "Fast", "🚀"],
  ["Quiet", "🤫", "Loud", "📣"],
  ["Yucky", "🤢", "Yummy", "😋"],
  ["Soft", "🧸", "Hard", "🪨"],
  ["Light", "🪶", "Heavy", "🏋️"],
  ["Not scary", "🐰", "Super scary", "👻"],
  ["Boring", "🥱", "Exciting", "🎢"],
  ["For babies", "👶", "For grown-ups", "🧓"],
  ["Easy", "👌", "Really hard", "🧗"],
  ["Dirty", "💩", "Clean", "🛁"],
  ["Sad", "😢", "Happy", "😄"],
  ["Short", "📏", "Tall", "🦒"],
  ["Calm", "😌", "Wild", "🌪️"],
  ["Smells bad", "🧦", "Smells nice", "🌸"],
  ["Wet", "💦", "Dry", "🏜️"],
  ["Weak", "🐣", "Strong", "💪"],
  ["Cheap", "🪙", "Costs a lot", "💎"],
  ["Sleepy", "😴", "Full of energy", "⚡"],
  ["Nice", "😇", "Naughty", "😈"],
  ["Inside thing", "🏠", "Outside thing", "🌳"],
  ["Not fun to share", "🙅", "Fun to share", "🤝"],
  ["Breakfast food", "🥣", "Dinner food", "🍝"],
  ["Real", "🐕", "Pretend", "🦄"],
  ["Old", "🏺", "Brand new", "✨"],
  ["Spiky", "🌵", "Smooth", "🥚"],
  ["Happens a lot", "🔁", "Almost never", "☄️"],
  ["Silly", "🤪", "Serious", "🧐"],
  ["Plain", "🍞", "Fancy", "👑"],
];

const FAMILY: ReadonlyArray<Raw> = [
  ["Bad pet", "🙀", "Great pet", "🐶"],
  ["Bad superpower", "🫥", "Best superpower", "🦸"],
  ["Useless", "🗑️", "Super useful", "🔧"],
  ["Healthy", "🥦", "Junk food", "🍟"],
  ["Mild", "🥛", "Spicy", "🌶️"],
  ["Bad gift", "🧦", "Best gift", "🎁"],
  ["Worst chore", "🧽", "Best chore", "🧺"],
  ["Old-fashioned", "📻", "Modern", "📱"],
  ["Hard to draw", "🎨", "Easy to draw", "✏️"],
  ["Bad at a party", "🙁", "Great at a party", "🥳"],
  ["Ordinary", "🥔", "Magical", "🪄"],
  ["Hard to spell", "🔤", "Easy to spell", "🆗"],
  ["Lasts a second", "⏱️", "Lasts forever", "♾️"],
  ["Bad smell", "🦨", "Good smell", "🍪"],
  ["Safe", "🦺", "Dangerous", "⚠️"],
  ["Bad movie snack", "🥬", "Best movie snack", "🍿"],
  ["Hard to find", "🔍", "Everywhere", "🌍"],
  ["Rough", "🪵", "Silky", "🧣"],
  ["Ugly", "👹", "Beautiful", "🌈"],
  ["Bad game", "🎲", "Best game", "🏆"],
  ["Hard job", "👷", "Easy job", "🛋️"],
  ["Lucky", "🍀", "Unlucky", "🐈‍⬛"],
  ["Overrated", "📉", "Underrated", "📈"],
  ["Weird", "👽", "Normal", "🙂"],
];

const SILLY: ReadonlyArray<Raw> = [
  ["Bad pizza topping", "🐛", "Great pizza topping", "🍕"],
  ["Not a dinosaur", "🐈", "Very dinosaur", "🦖"],
  ["Bad name for a dog", "📛", "Great name for a dog", "🐕"],
  ["Would not fit in a pocket", "🚚", "Fits in a pocket", "👖"],
  ["Pirate would hate it", "😾", "Pirate would love it", "🏴‍☠️"],
  ["Bad hat", "🎩", "Amazing hat", "🧢"],
  ["Not a robot", "🧑", "Total robot", "🤖"],
  ["Grandma would hate it", "👵", "Grandma would love it", "💐"],
  ["Bad thing to sit on", "🦔", "Comfy to sit on", "🛋️"],
  ["Not slimy", "🧱", "Very slimy", "🐌"],
  ["Bad thing to find in your bed", "🦀", "Good thing to find in your bed", "🧸"],
  ["Not bouncy", "🧱", "Super bouncy", "🏀"],
  ["Bad sandwich", "🥪", "Best sandwich", "🤤"],
  ["Not a monster", "🐑", "Total monster", "👾"],
  ["Bad dance move", "🕺", "Best dance move", "💃"],
  ["Not sticky", "🧊", "Super sticky", "🍯"],
  ["Bad thing to yell", "🙊", "Good thing to yell", "📢"],
  ["Not wiggly", "🗿", "Very wiggly", "🪱"],
  ["Bad thing to bring to school", "🐊", "Good thing to bring to school", "🎒"],
  ["Not sparkly", "🪨", "Very sparkly", "💫"],
];

const make = (prefix: string, raw: ReadonlyArray<Raw>): Card[] =>
  raw.map(([left, leftEmoji, right, rightEmoji], i) => ({ id: `${prefix}${i}`, left, leftEmoji, right, rightEmoji }));

export const DECKS: Record<Exclude<DeckId, "mix">, ReadonlyArray<Card>> = {
  kids: make("k", KIDS),
  family: make("f", FAMILY),
  silly: make("s", SILLY),
};

export const ALL_CARDS: ReadonlyArray<Card> = [...DECKS.kids, ...DECKS.family, ...DECKS.silly];

export const cardsIn = (deck: DeckId): ReadonlyArray<Card> => (deck === "mix" ? ALL_CARDS : DECKS[deck]);
