import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Name That Flag",
  emoji: "🚩",
  players: "1 to 30 or more",
  goal: "Say whose flag is on the big screen.",
  steps: [
    { text: "A flag fills the big screen. It's on your phone too." },
    { text: "Type whose flag it is, then tap Guess. Spelling doesn't have to be perfect. If it's wrong, try again!", shot: "type" },
    { text: "Not sure? Tap Show me 4 names, and pick one. That's worth half the points.", shot: "four" },
    { text: "When everyone is in, the big screen shows the answer, where it is on the map, and who got it.", shot: "reveal" },
    { text: "Then there's a new flag. They start with famous ones and get harder." },
  ],
  scoring: [
    "Typing the right name is 100 points. Picking it from 4 names is 50.",
    "In an Easy to hard game, the middle flags count double, and the last ones count triple.",
  ],
  tips: [
    "Playing with little kids? Before the game starts, choose Pick a flag: the big screen says a name, and everyone taps its flag.",
    "There are US state flags too.",
  ],
});
