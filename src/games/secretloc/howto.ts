import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Secret Location",
  emoji: "🗺️",
  players: "3 or more",
  goal: "Everyone knows where we are except the spy. Find the spy, or if it's you, figure out the place!",
  steps: [
    {
      text: "Tap your card to peek. Everyone sees the same place and a job to pretend to be. One player sees \"You're the spy\" instead. Sharing a phone? Peek, tap I've seen it, then pass it on.",
      shot: "peek",
    },
    { text: "The spy doesn't know the place. The big screen shows every place it could be.", shot: "spy" },
    {
      text: "Take turns asking questions out loud. On your turn, ask anyone a question, then tap their name. Now they ask the next one.",
      shot: "ask",
    },
    { text: "Answer so your team knows you were there, but not so clearly that the spy figures it out!" },
    { text: "Think you found the spy? Tap Call a vote. If more than half say yes, the round is over.", shot: "vote" },
    { text: "Spy: when you think you know the place, tap I know the place! and pick it. Get it wrong and the spy loses." },
    { text: "When time runs out, everyone votes for who they think the spy is." },
  ],
  scoring: [
    "Find the spy: every agent gets 1 point, and whoever called the vote gets 1 more.",
    "The spy gets 2 points for not getting caught, or 4 for naming the place.",
  ],
  tips: [
    "Each player can call one vote per round.",
    "No asking straight back: pick someone new.",
    "Big groups get more than one spy. Spies don't know who the other spies are!",
  ],
});
