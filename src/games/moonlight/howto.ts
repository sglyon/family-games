import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Moonlight Village",
  emoji: "🦊",
  players: "4 to 30 or more",
  goal: "Villagers: find every fox. Foxes: stay hidden until you match the villagers.",
  steps: [
    { text: "Your phone gives you a secret card: 🦊 Fox, 🦉 Owl, 🐶 Guard Dog or 🧑‍🌾 Villager. Keep it hidden!", shot: "card" },
    { text: "Night: everyone taps a person on their phone. Foxes pick who to catch. The Owl peeks at someone's card. The Dog guards a house. Villagers tap a hunch, so nobody can tell who is who.", shot: "night" },
    { text: "Morning: the big screen tells what happened in the night. Someone caught by the foxes is out." },
    { text: "Day: talk it over! Who is acting sneaky? Then everyone votes on their phone. The player with the most votes is out.", shot: "vote" },
    { text: "Night and day keep going until one side wins." },
  ],
  scoring: ["The village wins when every fox is out.", "The foxes win when there are as many foxes as everyone else."],
  tips: [
    "The Guard Dog can't guard the same house two nights in a row.",
    "When you're out, you can still watch, but don't give anything away!",
    "Foxes, act like villagers. Owl, share what you saw carefully, or the foxes will catch you next.",
    "About one player in four is a fox.",
  ],
});
