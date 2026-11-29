const ANSWERS = ["Pizza", "Tacos", "Pancakes", "Mac and cheese"];
export default {
  title: "Who Said It?",
  opts: { "Read answers aloud": "No" },
  async shoot({ tv, phones, phoneWith, tap, tvTap, snap, wait }) {
    await phones[1].fill("#fg-answer", "Pancakes");
    await snap(phones[1], "answer");
    for (const [i, p] of phones.entries()) {
      await p.fill("#fg-answer", ANSWERS[i]);
      await tap(p, "That's my answer");
    }
    await wait(500);
    await tvTap("Read the answers").catch(() => {});
    await tv.getByRole("button", { name: "Start guessing" }).first().click({ timeout: 30000 });
    const guesser = await phoneWith("Your turn!");
    const mine = ANSWERS[phones.indexOf(guesser)];
    const pick = ANSWERS.find((a) => a !== mine);
    await guesser.getByRole("button", { name: pick }).first().click();
    await wait(400);
    await snap(guesser, "ask");
    const owner = phones[ANSWERS.indexOf(pick)];
    await guesser.getByRole("button", { name: `Ask ${owner.who}` }).click();
    await phoneWith(/Got them!|Nope!/);
    await snap(guesser, "result");
  },
};
