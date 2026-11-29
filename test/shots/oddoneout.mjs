export default {
  title: "Odd One Out",
  async shoot({ phones, phoneWith, tap, tvTap, snap, wait, tv }) {
    await phoneWith("Your secret card");
    let odd = null, normal = null;
    for (const p of phones) {
      if ((await p.evaluate(() => document.body.innerText)).includes("odd one out")) odd ??= p;
      else normal ??= p;
    }
    await snap(normal, "word");
    for (const p of phones) await tap(p, "Got it!");
    await wait(400);
    await tvTap("Start clues").catch(() => {});
    let clueShot = false;
    for (let i = 0; i < 20; i++) {
      const sp = await phoneWith("Your turn!", 1500).catch(() => null);
      if (!sp) break;
      if (!clueShot && sp !== odd) { await snap(sp, "clue"); clueShot = true; }
      await tap(sp, "Done", { exact: true });
      await wait(500);
    }
    const voter = await phoneWith("odd one out?", 10000, phones.filter((p) => p !== odd));
    await snap(voter, "vote");
    for (const p of phones) {
      if (p === odd) await p.locator(".ooo-vote button").first().click();
      else await p.locator(".ooo-vote button", { hasText: odd.who }).click();
    }
    await wait(400);
    await tvTap("Count the votes").catch(() => {});
    await phoneWith("You got caught!", 10000, [odd]);
    await snap(odd, "reveal");
  },
};
