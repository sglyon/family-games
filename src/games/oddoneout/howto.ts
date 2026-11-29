import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Odd One Out",
  emoji: "🕵️",
  players: "3 or more",
  goal: "Find the player who doesn't know the secret word, or fool everyone if it's you.",
  steps: [
    { text: "Everyone's phone shows the same secret word, except one player. Their phone says \"You're the odd one out\" and gives a hint.", shot: "word" },
    { text: "Take turns saying ONE clue word out loud about the secret. Not too easy, or the odd one will guess it!", shot: "clue" },
    { text: "The odd one has to make up a clue too, and blend in." },
    { text: "Then everyone votes on their phone: who is the odd one out?", shot: "vote" },
    { text: "If the odd one is caught, they get one last chance: pick the secret word from six pictures.", shot: "reveal" },
  ],
  scoring: [
    "1 point for each vote that finds an odd one.",
    "The odd one gets 3 points for not getting caught.",
    "A caught odd one gets 2 points for picking the right word.",
  ],
  tips: ["Big groups have more than one odd one out.", "With the close word option, the odd one gets a similar word and doesn't know they're odd!"],
});
