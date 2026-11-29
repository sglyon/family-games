// Photo Hunt's challenge cards: what the TV sends everyone off to find. Written for a 6-year-old
// hunting around the house: things you can find indoors, no going outside, nothing you'd need to
// climb for or take apart. `text` is read aloud as is, so each one is a whole sentence.

export type ChallengeDeck = "look" | "silly";

export interface Challenge {
  readonly text: string;
  readonly emoji: string;
  /** "look": colors, shapes and textures. "silly": funny ones, letters, faces. */
  readonly deck: ChallengeDeck;
}

const look = (emoji: string, text: string): Challenge => ({ text, emoji, deck: "look" });
const silly = (emoji: string, text: string): Challenge => ({ text, emoji, deck: "silly" });

export const CHALLENGES: ReadonlyArray<Challenge> = [
  look("🔴", "Find something red!"),
  look("🔵", "Find something blue!"),
  look("🟡", "Find something yellow!"),
  look("🟢", "Find something green!"),
  look("🟠", "Find something orange!"),
  look("🟣", "Find something purple!"),
  look("🩷", "Find something pink!"),
  look("⚪", "Find something white!"),
  look("🌈", "Find something with lots of colors!"),
  look("✨", "Find something shiny!"),
  look("⚽", "Find something round, like a ball!"),
  look("🟥", "Find something square!"),
  look("🔺", "Find a triangle!"),
  look("⭐", "Find a star!"),
  look("❤️", "Find a heart!"),
  look("🦓", "Find something with stripes!"),
  look("🐞", "Find something with spots or dots!"),
  look("🧸", "Find the fuzziest thing in the house!"),
  look("☁️", "Find the softest thing you can!"),
  look("🦔", "Find something bumpy or spiky!"),
  look("🍮", "Find something squishy!"),
  look("🐜", "Find something tiny, smaller than your thumb!"),
  look("🦒", "Find something taller than you!"),
  look("🔢", "Find a number!"),
  look("🔤", "Find a letter as big as your hand!"),
  look("🪞", "Find your reflection!"),
  look("💡", "Find something that lights up!"),
  look("🧊", "Find something cold!"),
  look("🛞", "Find something with wheels!"),
  look("🔘", "Find something with buttons!"),
  silly("🤪", "Make your silliest face!"),
  silly("🦖", "Find a toy and make it do something funny!"),
  silly("🙃", "Find something upside down!"),
  silly("🧦", "Find a sock!"),
  silly("👟", "Find a shoe that's not on a foot!"),
  silly("👯", "Find two things that match!"),
  silly("🫥", "Find something that looks like a face!"),
  silly("🕰️", "Find the oldest thing you can!"),
  silly("🥁", "Find something that makes a noise!"),
  silly("🍎", "Find something you can eat. No eating it yet!"),
  silly("🐶", "Find a pet or a stuffed animal!"),
  silly("📚", "Find a book with an animal on it!"),
  silly("🥄", "Find a spoon!"),
  silly("🎩", "Find a hat, and put it on somebody!"),
  silly("👾", "Make a monster face with a grown-up!"),
  silly("3️⃣", "Find three of the same thing!"),
  silly("🅱️", "Find something that starts with B!"),
  silly("🐍", "Find something that starts with S!"),
  silly("🐒", "Find something that starts with M!"),
  silly("🦃", "Find something that starts with T!"),
  silly("💖", "Find your favorite thing!"),
  silly("🖼️", "Take a picture of a picture!"),
  silly("🧺", "Find something that's a good hiding spot!"),
  silly("🍳", "Find something from the kitchen that isn't food!"),
  silly("👣", "Take a picture of your feet!"),
  silly("🤝", "Take a picture of two hands holding!"),
];

export const DECKS = ["mix", "look", "silly"] as const;
export type DeckChoice = (typeof DECKS)[number];

/** Card indices in a deck choice. */
export const deckOf = (d: DeckChoice): number[] =>
  CHALLENGES.flatMap((c, i) => (d === "mix" || c.deck === d ? [i] : []));
