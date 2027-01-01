// Name That Flag, typing: an easy-to-hard game of six flags. Mia always types the right name, Leo
// asks for four names and picks the right one, Ava types something wrong and then picks a wrong one,
// the rest pick wrong. Nobody's guess, and no name, reaches another screen before the reveal.
import { readFileSync } from "node:fs";
const FLAGS = JSON.parse(readFileSync(new URL("../../../src/games/nameflag/flags.json", import.meta.url)));
const ROUNDS = 6;
const TIMES = [1, 1, 2, 2, 3, 3];

export default {
  id: "nameflag",
  async play(h) {
    await h.start("Name That Flag", { Flags: "Easy to hard", "On phones": "Type it", "How many": ROUNDS, Seconds: "No clock", "Read aloud": "No" });
    for (let r = 1; r <= ROUNDS; r++) {
      const g = await h.untilTv((g) => g.phase === "guess" && g.round === r);
      const flag = FLAGS.find((f) => f.art === g.art);
      h.ok(g.name === null && g.result === null && g.choices === null && !JSON.stringify(g).includes(flag.name), `round ${r}: the TV doesn't know it's ${flag.name}`);
      h.ok(g.times === TIMES[r - 1], `round ${r} counts ×${g.times}`);
      for (const pl of h.players) {
        // with two still to go: a sleeping phone isn't waited for, so the last one asleep would end the round
        if (r === 2 && pl === h.players[1]) await h.midgame();
        const v = await h.view(pl, (x) => x.phase === "guess" && x.round === r);
        h.ok(v.name === null && v.choices === null, `round ${r}: ${pl.name}'s phone doesn't have the name`);
        const page = pl.screen.page;
        const guess = async (text) => {
          await page.getByLabel("Your guess").fill(text);
          await page.getByRole("button", { name: "Guess", exact: true }).click();
        };
        if (pl.name === "Mia") {
          await guess(flag.name.toLowerCase());
          await h.until(() => pl.screen.game.me.got, 8000, "Mia typed it");
          continue;
        }
        if (pl.name === "Ava") {
          await guess("Atlantis");
          await h.until(() => pl.screen.game.me.tries.length === 1, 8000, "Ava's wrong guess");
        }
        await h.tap(pl, /^Show me 4 names/);
        await h.until(() => pl.screen.game.choices, 8000, "the four names");
        const four = pl.screen.game.choices;
        h.ok(four.length === 4 && four.includes(flag.name), `round ${r}: ${flag.name} is one of ${four.join(", ")}`);
        const pick = pl.name === "Leo" ? flag.name : four.find((n) => n !== flag.name);
        await page.getByRole("radio", { name: pick, exact: true }).click();
        await h.until(() => pl.screen.game.phase !== "guess" || pl.screen.game.me.pick !== null, 8000, `${pl.name}'s pick`);
      }
      const rev = await h.untilTv((g) => g.phase === "reveal" && g.round === r);
      const row = (n) => rev.result.rows[h.p(n).pid];
      h.ok(rev.name === flag.name, `round ${r}: it was ${flag.name}`);
      h.ok(row("Mia").points === 100 * g.times && row("Leo").points === 50 * g.times && row("Ava").points === 0, `round ${r}: typed 100, picked 50, wrong 0 (×${g.times})`);
      await h.tvTap(r === ROUNDS ? "See who won" : "Next flag");
    }
    const end = await h.gameOver();
    const score = (n) => end.standings.find((x) => x.pid === h.p(n).pid).score;
    h.ok(score("Mia") === 1200 && score("Leo") === 600 && score("Sam") === 0, "Mia 1200, Leo 600, Sam 0");
  },
};
