const FAKES = ["A tiny boat for ducks", "A very sleepy dog", "A hat with a bell on it", "A spoon for soup"];
export default {
  title: "Fictionary",
  async shoot({ phones, phoneWith, tap, tvTap, snap, wait }) {
    await phoneWith("Make up what it means!");
    await phones[1].fill("#fic-fake", FAKES[1]);
    await snap(phones[1], "write");
    for (const [i, p] of phones.entries()) {
      if (!(await p.locator("#fic-fake").count())) continue;
      await p.fill("#fic-fake", FAKES[i]);
      await tap(p, "That's my fake");
    }
    await wait(500);
    await tvTap("Time's up").catch(() => {});
    const voter = await phoneWith("Which one is real?", 15000, [phones[1]]);
    await snap(voter, "vote");
    for (const p of phones) await p.locator(".fic-votes button:not([disabled])").first().click().catch(() => {});
    await wait(500);
    await tvTap("Count the votes").catch(() => {});
    await wait(1500);
    await snap(phones[1], "reveal");
  },
};
