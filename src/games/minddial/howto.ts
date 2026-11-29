import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Mind Dial",
  emoji: "🎛️",
  players: "2 or more teams",
  goal: "Turn the dial to the secret spot your clue-giver is thinking of.",
  steps: [
    { text: "One player is the clue-giver. Their phone shows a line between two ends, like Cold and Hot, and a secret spot on it.", shot: "secret" },
    { text: "The clue-giver says one clue out loud that fits that spot. For a spot near Hot, say \"soup\". Then tap I said it." },
    { text: "Their team turns the dial together. Drag the needle on your phone, or tap the arrows. Everyone sees it move on the big screen.", shot: "dial" },
    { text: "When your team agrees, tap Lock it in!" },
    { text: "The other teams bet: is the secret spot to the left or the right of the needle?", shot: "bet" },
    { text: "Then the big reveal! The closer the needle is to the secret spot, the more points." },
  ],
  scoring: [
    "Right on it: 4 points. Close: 3 points. Near: 2 points.",
    "Each team that bets the right side gets 1 point.",
  ],
  tips: ["The clue-giver can't give hints after the clue. Just watch!", "Talk it over: is a bath hotter than a cup of cocoa?"],
});
