const SETS = [
  ["I have a pet fish", "I can do a cartwheel", "I met a real astronaut"],
  ["I have been to the beach", "I love broccoli", "I can ride a unicycle"],
  ["My favorite color is green", "I lost a tooth this year", "I once ate ten pancakes"],
  ["I can whistle", "I have a brother", "I climbed a mountain"],
];
export default {
  title: "Two Truths and a Lie",
  async shoot({ phones, phoneWith, tap, tvTap, snap, wait }) {
    for (const [i, p] of phones.entries()) {
      for (let k = 0; k < 3; k++) await p.getByRole("textbox", { name: `Thing ${k + 1}` }).fill(SETS[i][k]);
      await p.getByRole("button", { name: "Thing 3 is the lie" }).click();
      if (i === 1) await snap(p, "write");
      await tap(p, "Done!");
    }
    await wait(400);
    await tvTap("Start", { exact: true }).catch(() => {});
    const voter = await phoneWith("Which one is the lie?", 30000);
    await snap(voter, "vote");
    for (const p of phones) await p.locator(".tt-vote button").nth(2).click().catch(() => {});
    await wait(400);
    await tvTap("Show the lie").catch(() => {});
    await phoneWith("You spotted it!", 10000);
    await snap(await phoneWith("You spotted it!"), "reveal");
  },
};
