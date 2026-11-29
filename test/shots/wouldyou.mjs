export default {
  title: "Would You Rather",
  async shoot({ phones, phoneWith, tvTap, snap, wait }) {
    await phoneWith("Would you rather");
    await snap(phones[1], "pick");
    for (const [i, p] of phones.entries()) await p.locator(".wyr-opt").nth(i === 3 ? 1 : 0).click();
    await wait(300);
    await snap(phones[1], "guess");
    for (const p of phones) await p.locator(".wyr-pair.mid .wyr-opt").first().click();
    await wait(400);
    await tvTap("Show the answers").catch(() => {});
    await snap(await phoneWith("You called it!", 10000), "reveal");
  },
};
