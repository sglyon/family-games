import { readFileSync } from "node:fs";
const FLAGS = JSON.parse(readFileSync(new URL("../../src/games/nameflag/flags.json", import.meta.url)));

export default {
  title: "Name That Flag",
  opts: { Flags: "Famous ones" },
  async shoot({ phones, tap, tvTap, snap, wait }) {
    const [me, leo] = phones;
    const art = async () => /flags\/(\w+)\.webp/.exec(await me.locator(".nf-flag").first().getAttribute("src"))[1];
    // a flag that looks good on a sheet: skip until one comes up
    const nice = ["jp", "ca", "br", "kr", "za", "jm", "gb", "gr", "ke"];
    for (let i = 0; i < 60; i++) {
      const now = await art();
      if (nice.includes(FLAGS.find((f) => f.art === now).id)) break;
      await tvTap("New flag");
      await wait(300);
    }
    const now = await art();
    const { name } = FLAGS.find((f) => f.art === now);
    await wait(500);
    await me.getByLabel("Your guess").fill(name);
    await snap(me, "type");
    await tap(leo, /^Show me 4 names/);
    await leo.locator(".nf-picks button").first().waitFor();
    await snap(leo, "four");
    await tap(me, "Guess", { exact: true });
    await leo.getByRole("radio", { name, exact: true }).click();
    await wait(400);
    await tvTap("Show answer");
    await wait(600);
    await snap(me, "reveal");
  },
};
