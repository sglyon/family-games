// Hot Potato: the holder's phone with the pictures, the throw screen, someone else watching, and
// (after the first pop) a say-it round.
export default {
  title: "Hot Potato",
  opts: { "Read aloud": "No", Fuse: "Short", Tasks: "Mix" },
  async shoot({ phones, phoneWith, snap, wait }) {
    const hot = await phoneWith("You have it!", 15000);
    await hot.locator(".hp-tiles.live").waitFor();
    await snap(hot, "hot");
    await snap(await phoneWith(" has it!", 5000, phones.filter((p) => p !== hot)), "wait");
    // try tiles until the right one arms the throw (a wrong one locks them for a second)
    for (let i = 0; i < 4 && !(await hot.locator(".hp-targets").count()); i++) {
      const t = hot.locator(".hp-tile:not(.wrong)").first();
      await t.click().catch(() => {});
      await wait(1150);
    }
    await hot.locator(".hp-targets").waitFor({ timeout: 5000 });
    await snap(hot, "throw");
    // let the fuse pop; round 2 of a mix is a say-it round
    const say = await phoneWith("I said it!", 60000);
    await snap(say, "say");
  },
};
