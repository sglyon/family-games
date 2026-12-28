// Pin Drop: an easy-to-hard game, five places. Mia always taps the right spot (the harness asks the
// map to look there first), the rest tap wherever the map happens to be, so Mia wins. Nobody's pin,
// and no answer, reaches the TV or another phone before the reveal.
import { readFileSync } from "node:fs";
const PLACES = JSON.parse(readFileSync(new URL("../../../src/games/pindrop/places.json", import.meta.url)));
const ROUNDS = 5;
/** Somewhere surely inside each shape or ocean this can deal (cities know their own spot). */
const INSIDE = {
  "continent:na": [-98, 39], "continent:sa": [-56, -10], "continent:eu": [10, 50], "continent:af": [20, 5], "continent:as": [95, 40], "continent:au": [134, -25], "continent:an": [60, -78],
  "ocean:pacific": [-140, 5], "ocean:atlantic": [-35, 25], "ocean:indian": [78, -20], "ocean:arctic": [0, 86], "ocean:southern": [-120, -64],
};
const TIMES = [1, 1, 2, 2, 3];

/** Tap a spot of a phone's map, a fraction of the way across and down. */
const tapMap = async (page, fx, fy) => {
  await page.locator("fg-map").waitFor();
  const box = await page.locator("fg-map").boundingBox();
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
};
/** Turn the map to a place and tap it. */
const tapPlace = async (page, at, k) => {
  const map = page.locator("fg-map");
  await map.waitFor();
  const p = await map.evaluate((el, [at, k]) => el.aim(at, k), [at, k]);
  const box = await map.boundingBox();
  await page.mouse.click(box.x + p.x, box.y + p.y);
};

export default {
  id: "pindrop",
  async play(h) {
    await h.start("Pin Drop", { Find: "Easy to hard", Rounds: ROUNDS, Seconds: "No clock", "Read aloud": "No" });
    let mia = 0;
    for (let r = 1; r <= ROUNDS; r++) {
      const g = await h.untilTv((g) => g.phase === "pin" && g.round === r);
      const place = PLACES.find((p) => p.id === g.place.id);
      h.ok(g.times === TIMES[r - 1], `round ${r}: ${g.level} (${g.place.name}) counts ×${g.times}`);
      for (const pl of h.players) {
        if (pl === h.players.at(-1)) {
          await h.untilTv((g) => g.done.length === h.players.length - 1);
          h.ok(h.tvg.phase === "pin" && h.tvg.result === null && h.tvg.me.pin === null, `round ${r}: the TV knows who is in, not where`);
        }
        // with two still to go: a sleeping phone isn't waited for, so the last one asleep would end the round
        if (r === 2 && pl === h.players[1]) await h.midgame();
        const page = await h.as(pl);
        const target = pl.name === "Mia" ? (place.at ?? INSIDE[place.id]) : null;
        if (target) await tapPlace(page, target, 4);
        else await tapMap(page, 0.5, 0.45);
        await h.until(() => pl.screen.game.me.pin !== null);
        if (r === 1 && pl.name === "Mia") {
          // second thoughts: lock, take it back, lock again
          await h.tap(pl, "Lock it in");
          await h.tap(pl, "Move my pin");
        }
        await h.tap(pl, "Lock it in");
      }
      const rev = await h.untilTv((g) => g.phase === "reveal");
      h.ok(Object.keys(rev.result.rows).length === h.players.length, `round ${r}: every pin is on the TV's map`);
      const row = rev.result.rows[h.p("Mia").pid];
      if (place.at ?? INSIDE[place.id]) h.ok(row.points === 100 * g.times && rev.result.best.includes(h.p("Mia").pid), `round ${r}: Mia is spot on, ${row.km.toFixed(1)} km`);
      mia += row.points;
      await h.tvTap(r === ROUNDS ? "See who won" : "Next place");
    }
    const end = await h.gameOver();
    h.ok(end.standings.find((x) => x.pid === h.p("Mia").pid).score === mia, `Mia's rounds add up to ${mia}`);
    h.ok(end.standings.every((x, i, a) => !i || a[i - 1].score >= x.score), "best score first");
  },
};
