// Name That Flag, finding: the TV says a state and everyone taps its flag. Mia and Kit are always
// right. Nothing any screen gets says which of the four pictures it is before the reveal.
import { readFileSync } from "node:fs";
const FLAGS = JSON.parse(readFileSync(new URL("../../../src/games/nameflag/flags.json", import.meta.url)));
const ROUNDS = 6;

export default {
  id: "nameflag-find",
  async play(h) {
    await h.start("Name That Flag", { Flags: "US states", "On phones": "Pick a flag", "How many": ROUNDS, Seconds: "No clock", "Read aloud": "No" });
    for (let r = 1; r <= ROUNDS; r++) {
      const g = await h.untilTv((g) => g.phase === "guess" && g.round === r);
      const flag = FLAGS.find((f) => f.id.startsWith("us-") && f.name === g.name);
      h.ok(flag && g.art === null && g.result === null && g.choices.includes(flag.art), `round ${r}: find ${g.name}, one of four pictures`);
      for (const pl of h.players) {
        const v = await h.view(pl, (x) => x.phase === "guess" && x.round === r);
        h.ok(v.art === null && v.result === null, `round ${r}: ${pl.name}'s phone doesn't say which`);
        const right = v.choices.indexOf(flag.art);
        const i = pl.name === "Mia" || pl.name === "Kit" ? right : (right + 1) % 4;
        await pl.screen.page.getByRole("radio", { name: `Flag ${i + 1}`, exact: true }).click();
        await h.until(() => pl.screen.game.phase !== "guess" || pl.screen.game.me.pick === i, 8000, `${pl.name}'s pick`);
      }
      const rev = await h.untilTv((g) => g.phase === "reveal" && g.round === r);
      for (const pl of h.players) h.ok(rev.result.rows[pl.pid].points === (["Mia", "Kit"].includes(pl.name) ? 100 : 0), `round ${r}: ${pl.name}'s points`);
      await h.tvTap(r === ROUNDS ? "See who won" : "Next flag");
    }
    const end = await h.gameOver();
    h.ok(end.standings.filter((x) => x.place === 1).length === 2, "Mia and Kit tie");
  },
};
