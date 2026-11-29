const LINES = ["Once upon a time, a cat found a magic hat.", "The hat could talk, but only in rhymes.", "They flew to the moon for pancakes.", "And they all lived happily ever after."];
export default {
  title: "Story Chain",
  players: ["Mia", "Leo", "Ava", "Sam", "Zoe", "Max"], // two stories, so there is a vote
  opts: { "Lines per story": 6, "Writers per story": 3, "Read aloud": "No" },
  async shoot({ tv, phones, phoneWith, tap, snap, wait }) {
    let shot = false;
    for (let round = 0; round < 30; round++) {
      if (!(await tv.evaluate(() => document.body.innerText)).includes("Pass the story along")) { if (process.env.DEBUG) console.log("tv moved on"); break; }
      for (const [i, p] of phones.entries()) {
        if (!(await p.locator("#sc-line").count())) continue;
        const prev = await p.locator(".sc-prev").count();
        await p.fill("#sc-line", LINES[(round + i) % LINES.length]);
        if (!shot && prev && !(await p.locator(".sc-prev.first").count())) { await snap(p, "write"); shot = true; }
        await p.locator(".sc-spark").first().click();
        if (process.env.DEBUG) console.log("round", round, p.who, "wrote");
      }
      await wait(600);
    }
    for (let i = 0; i < 20; i++) {
      if (await phoneWith("Which was funniest?", 300, [phones[1]]).catch(() => null)) break;
      await tv.locator(".tv-foot .btn.go").first().click({ timeout: 2000 }).catch(() => {});
      await wait(1200);
    }
    await snap(await phoneWith("Which was funniest?", 10000, [phones[1]]), "vote");
  },
};
