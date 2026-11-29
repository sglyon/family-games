export default {
  title: "The Royal Kitchen",
  players: ["Mia", "Leo", "Ava", "Sam", "Zoe"],
  async shoot({ phones, phoneWith, tap, snap, wait }) {
    await phoneWith("your secret card");
    let cook = null;
    for (const p of phones) {
      await p.locator(".rk-peek summary").click();
      await wait(200);
      if ((await p.evaluate(() => document.body.innerText)).includes("Good Cook")) cook ??= p;
    }
    await snap(cook ?? phones[0], "card");
    for (const p of phones) await tap(p, "I've seen it");
    const head = await phoneWith("You're the Head Chef!");
    await snap(head, "pick");
    await head.locator(".rk-pick button").first().click();
    const voter = await phoneWith("Should they cook together?", 8000, phones.filter((p) => p !== head));
    await snap(voter, "vote");
    for (const p of phones) await tap(p, "👍 Yes");
    const chef = await phoneWith("Your 3 cards", 15000);
    await chef.locator(".rk-handcover summary").click();
    await snap(chef, "cards");
  },
};
