import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "The Name Game",
  emoji: "🎩",
  players: "4 or more, in 2 to 4 teams",
  goal: "Get your team to guess the most names from the hat, over three rounds.",
  steps: [
    { text: "Everyone puts names in the hat on their phone. A person, an animal, a cartoon, anything! Tap Surprise me for a picture card.", shot: "fill" },
    { text: "When it's your turn, your phone buzzes. Tap Start. Your team guesses, the other teams watch.", shot: "your-turn" },
    { text: "Your phone shows a name. Get your team to say it, then tap Got it! and the next name pops up. Stuck? Tap Skip.", shot: "clue" },
    { text: "Everyone else watches the spinner on the big screen and shouts guesses when it's their team's turn.", shot: "guess" },
    { text: "When the hat is empty, the round is over. All the names go back in the hat for the next round." },
    { text: "Round 1: use any words, but don't say the name. Round 2: say just ONE word. Round 3: no talking, act it out!" },
  ],
  scoring: ["1 point for your team for every name you guess.", "The team with the most points after round 3 wins."],
  tips: [
    "By round 3 everybody knows the names, so it gets easier as it gets sillier.",
    "If the clock runs out in the middle of a name, it goes back in the hat.",
    "Time left over when the hat empties carries into the next round.",
    "On a video call with another house? In round 3, act where their camera can see you.",
  ],
});
