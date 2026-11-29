import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Agent Grid",
  emoji: "🕵️",
  players: "2 or more teams, 2 or more players each",
  goal: "Find all your team's secret cards before the other teams find theirs.",
  steps: [
    { text: "The big screen shows a grid of cards. Each team has secret cards hidden in it. One card is the Alarm!" },
    { text: "Each team has a clue giver. Only their phone shows which cards belong to which team.", shot: "key" },
    { text: "On your team's turn, the clue giver says one word and a number, like \"Ocean, two!\" They type it and tap the number.", shot: "clue" },
    { text: "Your team talks it over, then taps a card on the big screen or on a phone. Tap once to point. Tap again to open it.", shot: "guess" },
    { text: "Your card? Keep going! Nobody's card, or another team's card? Your turn is over. You can tap We're done to stop." },
    { text: "The Alarm 🚨 makes your team miss its next turn. The first team to find all its cards wins the round!" },
  ],
  scoring: ["Win a round by finding all your cards first. The team that wins the most rounds wins the game."],
  tips: [
    "Little ones? Pick Picture cards and the small grid. They can point and tap.",
    "Turn off Type the clue and clue givers just say it out loud and tap the number.",
    "Opening another team's card helps them, so think before you tap!",
    "Everyone on one team? Play together: find all your cards without setting off the Alarm.",
  ],
});
