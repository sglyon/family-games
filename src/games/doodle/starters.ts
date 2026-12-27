// Starter cards: the first words in every sketchbook. "Simple" reuses the picture
// cards (one easy thing, emoji included so non-readers can pick). "Silly" pairs a
// character with something odd to do; still picture-friendly, but harder to guess.
import { PICTURE_CARDS } from "../../deck";
import { SILLY_CARDS } from "./cards-silly";
import { SIMPLE_CARDS } from "./cards-simple";
import type { StarterDeck, Words } from "./protocol";

/** One card per line: the emoji, a space, the words. */
const parse = (cards: string): Words[] =>
  cards.trim().split("\n").map((line) => {
    const cut = line.indexOf(" ");
    return { emoji: line.slice(0, cut), text: line.slice(cut + 1) };
  });

export const SIMPLE_STARTERS: ReadonlyArray<Words> = [...PICTURE_CARDS.map((c) => ({ text: c.word, emoji: c.emoji })), ...parse(SIMPLE_CARDS)];

export const SILLY_STARTERS: ReadonlyArray<Words> = [
  { text: "A cat driving a bus", emoji: "🐱" },
  { text: "A dog eating spaghetti", emoji: "🐶" },
  { text: "A shark at the beach with sunglasses", emoji: "🦈" },
  { text: "A snowman in the desert", emoji: "⛄" },
  { text: "A pig in a ballet tutu", emoji: "🐷" },
  { text: "A robot walking a dog", emoji: "🤖" },
  { text: "An octopus playing drums", emoji: "🐙" },
  { text: "A giraffe stuck in a tree", emoji: "🦒" },
  { text: "A dinosaur blowing out birthday candles", emoji: "🦖" },
  { text: "A ghost brushing its teeth", emoji: "👻" },
  { text: "A frog wearing a crown", emoji: "🐸" },
  { text: "A wizard on a skateboard", emoji: "🧙" },
  { text: "A turtle winning a race", emoji: "🐢" },
  { text: "A monkey taking a bath", emoji: "🐒" },
  { text: "An alien eating pizza", emoji: "👽" },
  { text: "A penguin on a surfboard", emoji: "🐧" },
  { text: "A cow jumping over the moon", emoji: "🐄" },
  { text: "A bear riding a bicycle", emoji: "🐻" },
  { text: "A pirate who lost his boat", emoji: "🏴‍☠️" },
  { text: "A bunny with giant feet", emoji: "🐰" },
  { text: "An elephant hiding behind a tiny tree", emoji: "🐘" },
  { text: "A chicken crossing the road", emoji: "🐔" },
  { text: "A king sleeping on a pile of pancakes", emoji: "🤴" },
  { text: "A spider knitting socks", emoji: "🕷️" },
  { text: "A volcano sneezing", emoji: "🌋" },
  { text: "A mermaid in a bathtub", emoji: "🧜" },
  { text: "A lion at the hair salon", emoji: "🦁" },
  { text: "A rocket full of cookies", emoji: "🚀" },
  { text: "A baby lifting weights", emoji: "👶" },
  { text: "A snail in a hurry", emoji: "🐌" },
  { text: "A vampire at the dentist", emoji: "🧛" },
  { text: "A whale in a swimming pool", emoji: "🐳" },
  { text: "A horse on roller skates", emoji: "🐴" },
  { text: "A bee carrying a backpack", emoji: "🐝" },
  { text: "Santa on vacation", emoji: "🎅" },
  { text: "A crab with ten balloons", emoji: "🦀" },
  { text: "An owl reading a bedtime story", emoji: "🦉" },
  { text: "A cactus giving a hug", emoji: "🌵" },
  { text: "A fairy fixing a car", emoji: "🧚" },
  { text: "A hot dog walking a hot dog", emoji: "🌭" },
  { text: "A flamingo playing soccer", emoji: "🦩" },
  { text: "A superhero afraid of a mouse", emoji: "🦸" },
  { text: "A kangaroo with a full pocket", emoji: "🦘" },
  { text: "A ninja tiptoeing past a sleeping cat", emoji: "🥷" },
  { text: "A banana slipping on a person", emoji: "🍌" },
  { text: "A tree with a door in it", emoji: "🌲" },
  { text: "A clown in a tiny car", emoji: "🤡" },
  { text: "A dolphin doing homework", emoji: "🐬" },
  ...parse(SILLY_CARDS),
];

export const deckFor = (deck: StarterDeck): ReadonlyArray<Words> => (deck === "silly" ? SILLY_STARTERS : SIMPLE_STARTERS);
