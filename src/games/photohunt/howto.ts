import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Photo Hunt",
  emoji: "📸",
  players: "2 to 30 (or teams sharing a phone)",
  goal: "Find the thing the big screen calls out, take the best photo of it, and get the most votes.",
  steps: [
    { text: "The big screen calls a challenge, like \"Find something red!\", and the clock starts.", shot: "hunt" },
    { text: "Run and find it! Tap Take a photo and snap it with your phone. Don't like it? Tap Take another.", shot: "snapped" },
    { text: "Time's up! The big screen shows every photo, one at a time. No names yet!" },
    { text: "Tap your favorite photo on your phone. You can't vote for your own.", shot: "vote" },
    { text: "The big screen shows who took each photo, and the best shot gets a ribbon.", shot: "results" },
  ],
  scoring: ["1 point for finding it in time.", "1 more point for every vote your photo gets."],
  tips: [
    "In team play, one photo per team. Anyone on the team can take it.",
    "No phone? Share one: switch players at the top of the phone, or play in teams.",
    "Photos stay in your room only, and they're deleted when the game ends. The host can hide any photo.",
  ],
});
