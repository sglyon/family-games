export default {
  title: "Family Bingo",
  opts: { "Read aloud": "No", Calls: "By tap" },
  async shoot({ phones, tvTap, snap, wait }) {
    const p = phones[1];
    await p.locator(".bgo-card").waitFor();
    await wait(300);
    await snap(p, "card");
    // Call a few, daub what's on Leo's card
    const daubCalled = async () => {
      for (const sq of await p.locator(".bgo-grid button.sq:not(.daubed)").all()) await sq.click().catch(() => {});
    };
    let daubed = 0;
    for (let i = 0; i < 40 && daubed < 3; i++) {
      await tvTap("Call next");
      await wait(250);
      await daubCalled();
      await wait(150);
      daubed = await p.locator(".bgo-grid button.sq.daubed").count();
    }
    await snap(p, "daub");
    // Auto dots on, call until the BINGO button lights up
    await p.getByRole("switch", { name: "Auto dots" }).click();
    for (let i = 0; i < 60 && !(await p.locator(".bgo-shout-btn.lit").count()); i++) {
      await tvTap("Call next");
      await wait(200);
    }
    await p.locator(".bgo-shout-btn.lit").waitFor({ timeout: 3000 });
    await snap(p, "bingo");
  },
};
