import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Twenty Questions",
  emoji: "❓",
  players: "2 or more teams",
  goal: "Guess the secret thing with yes or no questions.",
  steps: [
    { text: "One player is the answerer. Their phone shows three picture cards. They pick one secret thing (or write their own).", shot: "pick" },
    { text: "The other teams take turns asking one yes-or-no question out loud, like \"Is it an animal?\"", shot: "wait" },
    { text: "The answerer taps Yes, No, or Sort of. If the question can't be answered yes or no, they tap Not yes/no.", shot: "answer" },
    { text: "The big screen fills a square for each question. Guess the thing before the squares run out!" },
    { text: "When someone guesses right, the answerer taps They got it! Every team gets a turn to answer each round." },
  ],
  scoring: [
    "1 point to the team that guesses it, or 2 points if they get it in the first half of the questions.",
    "If nobody gets it, the answerer's team gets 1 point.",
  ],
  tips: ["Start big: \"Is it alive?\", \"Is it bigger than a dog?\"", "With everyone on one team, the whole family plays together."],
});
