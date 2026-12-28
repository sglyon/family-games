import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Doodle Relay",
  emoji: "✏️",
  players: "3 to 30 or more",
  goal: "Pass drawings and guesses around and laugh at how they change.",
  steps: [
    { text: "Pick a picture card (or write your own idea). Then draw it on your phone with your finger.", shot: "draw" },
    { text: "Your sketchbook moves to the next player. You get someone else's drawing. Guess what it is!", shot: "guess" },
    { text: "The next player draws that guess, the next guesses the drawing, and so on, until every book is full." },
    { text: "The big screen shows each sketchbook, page by page. Tap 😂 😍 😮 on your phone for the pages you love.", shot: "show" },
  ],
  scoring: ["No points. The end screen shows everyone's favorite pages."],
  tips: ["Tap a Paper color to fill the background. You can change it any time and your drawing stays.", "Want to swap with different people? Set Passing to Mixed up before you start (needs 4 or more players).", "Every finished game is saved. Look under Old drawings on your phone.", "Can't write yet? Pick your guess from the pictures.", "Stick figures are great. Nobody has to be an artist!"],
});
