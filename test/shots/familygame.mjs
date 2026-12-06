const ANSWERS = ["Pizza", "Tacos", "Pancakes", "Mac and cheese"];
export default {
  title: "Who Said It?",
  opts: { "Read answers aloud": "No" },
  async shoot({ tv, phones, phoneWith, tap, tvTap, snap, wait }) {
    await snap(phones[1], "answer");
    for (const [i, p] of phones.entries()) {
      await p.fill("#fg-answer", ANSWERS[i]);
      await tap(p, "That's my answer");
    }
    await wait(500);
    await tvTap("Read the answers").catch(() => {});
    await tv.getByRole("button", { name: "Start guessing" }).first().click({ timeout: 30000 });
    const guesser = await phoneWith("Your turn!");
    await wait(400);
    await snap(guesser, "ask");
    const owner = phones.find((p) => p !== guesser);
    await guesser.getByRole("button", { name: `Ask ${owner.who}` }).click();
    await phoneWith("Yes, that's mine!", 8000, [owner]);
    await wait(400);
    await snap(owner, "asked");
    await tap(owner, "Yes, that's mine!");
    await phoneWith(/Got them!/, 8000, [guesser]);
    await snap(guesser, "result");
  },
};
