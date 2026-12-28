export default {
  title: "Rank It",
  async shoot({ phones, phoneWith, tap, tvTap, snap, wait }) {
    const ranker = await phoneWith("Your secret order", 15000);
    const guesser = await phoneWith("How will", 5000, phones.filter((p) => p !== ranker));
    for (const p of [ranker, guesser]) for (let k = 0; k < 2; k++) { await p.locator("button.rank-pick").first().click(); await p.waitForTimeout(150); }
    await snap(ranker, "rank");
    await snap(guesser, "guess");
    for (const p of phones) {
      for (let k = 0; k < 8 && (await p.locator("button.rank-pick").count()); k++) {
        await p.locator("button.rank-pick").first().click({ timeout: 3000 }).catch(() => {});
        await p.waitForTimeout(150);
      }
      await tap(p, "Lock it in").catch(() => {});
    }
    await wait(500);
    await tvTap("Show the order").catch(() => {});
    await wait(3000);
    await snap(guesser, "reveal");
  },
};
