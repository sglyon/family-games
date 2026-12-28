import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Pin Drop",
  emoji: "📍",
  players: "1 to 30 or more",
  goal: "Put your pin as close as you can to the place on the big screen.",
  steps: [
    { text: "The big screen names a place, like \"Africa\" or \"Paris, France\"." },
    { text: "Find it on the map on your phone. Drag to look around. Use two fingers, or the plus and minus buttons, to get closer.", shot: "map" },
    { text: "Tap the map to drop your pin. Tap somewhere else to move it. When you're happy, tap Lock it in.", shot: "pin" },
    { text: "The big screen shows where the place really is, and everyone's pins.", shot: "reveal" },
    { text: "Then there's a new place. They start easy, with continents and oceans, and get harder." },
  ],
  scoring: [
    "Spot on is 100 points. The farther away your pin is, the fewer points you get.",
    "For a continent, a country or a state, anywhere inside it is spot on.",
    "In an Easy to hard game, countries and US cities count double, and world cities count triple.",
  ],
  tips: ["If the clock runs out, your pin counts even if you didn't lock it in.", "A family can pick one kind of place, like US states, before the game starts."],
});
