export default {
  title: "Moonlight Village",
  players: ["Mia", "Leo", "Ava", "Sam", "Zoe"],
  opts: { "Narrator voice": "No" },
  async shoot({ phones, phoneWith, phonesWith, tap, tvTap, snap, wait }) {
    await phoneWith("Your secret card");
    // a villager's card, so the picture gives nothing away
    let shown = null;
    for (const p of phones) {
      await p.locator(".moon-peek summary").click();
      if (!shown && /villager/i.test(await p.locator(".moon-peek").innerText())) shown = p;
    }
    await snap(shown ?? phones[1], "card");
    for (const p of phones) await tap(p, "I've seen it");
    await wait(500);
    await tvTap("Night falls").catch(() => {});
    await phoneWith("Night 1");
    const sleepy = (await phonesWith("sneaky?"))[0] ?? phones[1];
    await snap(sleepy, "night");
    for (const p of phones) await p.locator(".pick").first().click().catch(() => {});
    await wait(500);
    await tvTap("Hurry up").catch(() => {});
    await tvTap("Start the day", { timeout: 15000 }).catch(() => {});
    await tvTap("Vote now", { timeout: 15000 }).catch(() => {});
    const voter = await phoneWith("Who should be out?", 15000);
    await snap(voter, "vote");
  },
};
