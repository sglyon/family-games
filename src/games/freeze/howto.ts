import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Freeze Dance",
  emoji: "🕺",
  players: "2 to 30 or more",
  goal: "Be the last dancer still in.",
  steps: [
    { text: "Music plays on the big screen. Dance! Wiggle, hop, spin, be silly.", shot: "dance" },
    { text: "When the music stops, FREEZE like a statue and tap the big FREEZE button fast.", shot: "frozen" },
    { text: "Tap too soon, while the music is still playing? You're out." },
    { text: "The slowest statues are out too. Each song is shorter and faster.", shot: "result" },
    { text: "No phone? Just dance and freeze. A grown-up judge watches and picks who moved." },
  ],
  scoring: ["No points: the last dancer still in wins."],
  tips: ["Listen to the music, not your phone. Your phone never tells you when it stops.", "Keep a finger near the button while you dance.", "Two houses on a video call? Each big screen plays the music, and each house needs its own judge for dancers without a phone."],
});
