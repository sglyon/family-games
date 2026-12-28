import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Charades",
  emoji: "🎭",
  players: "2 or more, in 2 to 4 teams",
  goal: "Act out as many cards as you can before the timer runs out.",
  steps: [
    { text: "Teams take turns. When it's your turn, your phone says so. Tap Start.", shot: "your-turn" },
    { text: "Your phone shows a picture card. Act it out with NO talking and no sounds.", shot: "act" },
    { text: "When your team guesses it, tap Got it! and act the next card. Too hard? Tap Pass." },
    { text: "Everyone else watches. When it's your team acting, shout out guesses!", shot: "watch" },
    { text: "Every team acts once each round. The big screen shows the score." },
  ],
  scoring: ["1 point for every card your team guesses.", "The team with the most points at the end wins."],
  tips: ["Point at things in the room, hold up fingers for how many words, and use big moves.", "Pick Easy cards when little ones are acting.", "Playing with another house on a video call? Act where their camera can see you."],
});
