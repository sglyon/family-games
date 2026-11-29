import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Fictionary",
  emoji: "📖",
  players: "2 to 30 or more",
  goal: "Find the real meaning of a strange word, and fool others with a made-up one.",
  steps: [
    { text: "The big screen shows a real word almost nobody knows, like \"gongoozler\".", shot: "write" },
    { text: "Make up what you think it means and type it on your phone. Can't type yet? Tap one of the silly ones.", shot: "write" },
    { text: "The big screen lists all the made-up meanings and the real one, with letters, and reads them out." },
    { text: "Vote for the one you think is real. You can't vote for your own!", shot: "vote" },
    { text: "The big screen shows the real meaning and who fooled who.", shot: "reveal" },
  ],
  scoring: [
    "2 points for finding the real meaning.",
    "1 point for every player your made-up meaning fooled.",
    "3 points if you wrote the real meaning yourself!",
  ],
  tips: ["Make it sound like a dictionary: \"A small boat used for…\"."],
});
