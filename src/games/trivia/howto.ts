import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Buzzer Trivia",
  emoji: "🛎️",
  players: "2 or more",
  goal: "Answer quickly and correctly to get the most points.",
  steps: [
    { text: "Pick your level: 🧸 little ones, 🚲 big kids, or 🎓 grown-ups. Everyone gets a question from the same topic, at their own level.", shot: "level" },
    { text: "The question shows on your phone. Tap your answer as fast as you can! Little ones can tap 🔊 to hear it read.", shot: "answer" },
    { text: "When time is up, your phone shows if you got it right and how many points you won. The big screen shows everyone.", shot: "result" },
    { text: "Some games add family questions: you write one about the family, and everyone else answers it." },
  ],
  scoring: [
    "500 points for a right answer, plus up to 500 more for being fast.",
    "The fastest right answer in each level gets a ⚡ bonus.",
    "Most points at the end wins.",
  ],
  tips: ["Little ones get more time.", "When you write a family question, you sit that one out."],
});
