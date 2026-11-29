export default {
  title: "Secret Location",
  async shoot({ phones, phoneWith, tap, tvTap, snap, wait }) {
    await phoneWith("your secret card");
    let spy = null, agent = null;
    for (const p of phones) {
      await p.locator(".sl-peek summary").click();
      await wait(200);
      if ((await p.evaluate(() => document.body.innerText)).includes("You're the spy")) spy ??= p;
      else agent ??= p;
    }
    await snap(agent, "peek");
    await snap(spy, "spy");
    for (const p of phones) await tap(p, "I've seen it");
    await wait(500);
    await tvTap("Start questions").catch(() => {});
    const asker = await phoneWith("Your turn to ask!");
    await snap(asker, "ask");
    // the asker calls a vote on someone; another phone votes on it
    const caller = phones.find((p) => p !== spy && p !== asker) ?? asker;
    await caller.locator(".sl-more summary", { hasText: "Call a vote" }).click();
    const pick = caller.locator(".sl-more .sl-pick button").first();
    await pick.click();
    await pick.click();
    const juror = await phoneWith("the spy?", 8000, phones.filter((p) => p !== caller));
    await snap(juror, "vote");
  },
};
