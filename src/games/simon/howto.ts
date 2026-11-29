import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Simon Says",
  emoji: "🙋",
  players: "2 to 30 or more",
  goal: "Be the last one still in.",
  steps: [
    { text: "Your phone shows four big buttons: a red circle, a blue square, a yellow star and a green triangle.", shot: "buttons" },
    { text: "Listen! The big screen calls out a color. If it says \"Simon says tap red!\", tap red fast." },
    { text: "If it just says \"Tap red!\" with no Simon says, don't tap anything!" },
    { text: "Wrong color, too slow, or a trick tap? You lose a life. Each call is a little faster.", shot: "result" },
  ],
  scoring: ["No points: the last player with lives left wins."],
  tips: ["Your phone never shows the call, so listen carefully.", "Little ones: the shapes help you find the right button."],
});
