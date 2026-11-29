export default {
  title: "The Name Game",
  opts: { "Names each": 1 },
  async shoot({ phones, phoneWith, tap, tvTap, snap, wait }) {
    await phones[1].fill("#slip", "Grandpa Joe");
    await snap(phones[1], "fill");
    for (const p of phones) await tap(p, "Surprise me");
    await wait(400);
    await tvTap("Start playing").catch(() => {});
    const giver = await phoneWith("Your turn!");
    await snap(giver, "your-turn");
    await tap(giver, "Start", { exact: true });
    await phoneWith("Got it!");
    await snap(giver, "clue");
    await snap(await phoneWith("Guess!"), "guess");
  },
};
