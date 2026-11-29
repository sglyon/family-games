import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Story Chain",
  emoji: "📜",
  players: "2 to 30 or more",
  goal: "Write a silly story together, one line at a time.",
  steps: [
    { text: "When the story comes to you, your phone shows only the line before yours. Tap 🔊 to hear it.", shot: "write" },
    { text: "Write the next line and send it. Can't type yet? Tap one of the ready-made lines.", shot: "write" },
    { text: "Then the story moves to the next player. Nobody sees the whole story yet!" },
    { text: "At the end, the big screen reads every story out loud, one line at a time." },
    { text: "Vote for the funniest story on your phone. You can't vote for your own.", shot: "vote" },
  ],
  scoring: ["No points. The funniest story gets the most votes."],
  tips: ["Big groups write several stories at once.", "If time runs out, the story gets a ready-made line, so it never gets stuck."],
});
