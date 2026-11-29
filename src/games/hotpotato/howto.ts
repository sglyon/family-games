import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Hot Potato",
  emoji: "🥔",
  players: "2 to 30 or more",
  goal: "Don't be holding the hot potato when it pops!",
  steps: [
    { text: "The big screen shows what to do this round, like \"Tap an animal!\"" },
    { text: "When the potato lands on your phone, it buzzes and ticks. Tap the picture that fits, fast!", shot: "hot" },
    { text: "Some rounds say \"Say a color!\" Shout one out loud, then tap I said it!", shot: "say" },
    { text: "Then throw it! Tap who gets it next, or tap Surprise.", shot: "throw" },
    { text: "Nobody knows when it will pop. The ticking gets faster as it gets hotter.", shot: "wait" },
    { text: "Pop! Whoever is holding it gets a pop. Then a new round starts with them." },
  ],
  scoring: ["Fewest pops after the last round wins.", "In knock-out mode, a pop puts you out and the last one left wins."],
  tips: ["No phone? A grown-up's phone can hold the potato for you. It shows your name when it's your turn.", "You can't throw it straight back to whoever threw it to you."],
});
