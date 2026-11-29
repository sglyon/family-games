import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "The Royal Kitchen",
  emoji: "🥧",
  players: "5 to 10 players",
  goal: "Good cooks: serve 5 yummy dishes. Sneaky goblins: serve 6 yucky ones, or sneak the Goblin King in as Sous Chef.",
  steps: [
    {
      text: "Tap your secret card to peek. Most players are 👩‍🍳 Good Cooks. A few are 🧌 Sneaky Goblins, and one goblin is the 👑 Goblin King.",
      say: "Tap your secret card to peek. Most players are Good Cooks. A few are Sneaky Goblins, and one goblin is the Goblin King.",
      shot: "card",
    },
    { text: "Goblins know who the other goblins are. Cooks don't know anyone! Sharing a phone? Peek, tap I've seen it, then pass it on." },
    { text: "Each turn there is a new Head Chef. The Head Chef picks a Sous Chef to cook with.", shot: "pick" },
    { text: "Everyone votes on their phone: 👍 Yes or 👎 No. More yes than no, and the two chefs go into the kitchen.", say: "Everyone votes on their phone: Yes or No. More yes than no, and the two chefs go into the kitchen.", shot: "vote" },
    {
      text: "No talking now! The Head Chef gets 3 cards, throws one away and passes 2. The Sous Chef throws one away, and the last card is served.",
      shot: "cards",
    },
    {
      text: "🍓 Yummy dishes help the cooks. 🪱 Yucky dishes help the goblins, and some give the Head Chef a power, like a peek in the pantry.",
      say: "Yummy dishes help the cooks. Yucky dishes help the goblins, and some give the Head Chef a power, like a peek in the pantry.",
    },
    { text: "Three No votes in a row is kitchen chaos: the top card is served by itself. Then talk it over: who served the yucky dishes?" },
  ],
  scoring: [
    "Cooks win with 5 yummy dishes, or by kicking the Goblin King out of the kitchen.",
    "Goblins win with 6 yucky dishes, or if the Goblin King becomes Sous Chef after 3 yucky dishes.",
  ],
  tips: [
    "The pantry has more yucky cards than yummy ones, so a yucky dish doesn't always mean a goblin!",
    "The last Head Chef and Sous Chef can't be picked as the next Sous Chef.",
    "Taste test: the Head Chef secretly finds out if one player is a cook or a goblin.",
    "Kicked out? Stay quiet and watch. Nobody finds out what you were until the end.",
    "Can't read yet? Look at the pictures: 🍓 is yummy and 🪱 is yucky.",
  ],
});
