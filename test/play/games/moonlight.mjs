// Moonlight Village: six players (Kit on Sam's phone). Each phone holds one secret card; the TV
// and other phones never learn a card until it's shown when someone is out. Night: the fox picks
// a villager, the owl peeks, the dog guards. Day: the village votes out the fox and wins.
export default {
  id: "moonlight",
  setup: { names: ["Mia", "Leo", "Ava", "Sam", "Zoe"], guests: ["Kit"] },
  async play(h) {
    await h.start("Moonlight Village", { Foxes: 1, Owl: "Yes", "Guard dog": "Yes", "Show cards when out": "Yes" });
    const role = {};
    for (const pl of h.players) {
      const v = await h.view(pl, (x) => x.me);
      role[pl.pid] = v.me.role;
      await pl.screen.page.locator(".moon-peek summary").click().catch(() => {});
      await h.tap(pl, "I've seen it");
      await h.until(() => pl.screen.game.ready.includes(pl.pid), 8000, `${pl.name} ready`);
    }
    const fox = h.players.find((p) => role[p.pid] === "fox");
    h.ok(fox && Object.values(role).filter((r) => r === "fox").length === 1, `cards dealt: ${h.players.map((p) => `${p.name} ${role[p.pid]}`).join(", ")}`);
    const secrecy = async (when) => {
      const out = (g, id) => g.seats.find((s) => s.id === id)?.out;
      for (const s of h.tvg.seats) if (s.role && !out(h.tvg, s.id)) h.fail(`LEAK: the TV knows ${h.nameOf(s.id)}'s card (${when})`);
      for (const pl of h.players) {
        const g = pl.screen.seat === pl.pid ? pl.screen.game : null;
        if (!g) continue;
        for (const s of g.seats)
          if (s.role && s.id !== pl.pid && !out(g, s.id) && !(role[pl.pid] === "fox" && s.role === "fox"))
            h.fail(`LEAK: ${pl.name}'s phone knows ${h.nameOf(s.id)}'s card (${when})`);
      }
      h.ok(true, `no card known beyond its owner (${when})`);
    };
    await secrecy("deal");
    await h.tvTap("Night falls");
    const alive = (pid) => !h.tvg.seats.find((s) => s.id === pid).out;
    for (let round = 1; round <= 6; round++) {
      await h.untilTv((x) => x.phase === "night" && x.round === round);
      await secrecy(`night ${round}`);
      for (const pl of h.players.filter((p) => alive(p.pid))) {
        const v = await h.view(pl, (x) => x.phase === "night" && x.round === round);
        if (!v.me.targets.length) continue;
        const r = role[pl.pid];
        const want =
          r === "fox" ? v.me.targets.find((t) => role[t] === "villager") ?? v.me.targets[0]
          : r === "owl" ? (v.me.targets.includes(fox.pid) ? fox.pid : v.me.targets[0])
          : v.me.targets.find((t) => t !== fox.pid) ?? v.me.targets[0];
        await pl.screen.page.locator(".picks").getByRole("radio", { name: new RegExp(h.nameOf(want)) }).click();
        await h.until(() => pl.screen.game.me.myPick === want || pl.screen.game.phase !== "night", 8000, `${pl.name}'s pick`);
        if (r === "owl") {
          const peek = await h.until(() => pl.screen.game.me.peeks.find((p) => p.round === round), 8000, "the owl's peek");
          h.ok(peek.fox === (want === fox.pid), `night ${round}: the owl peeks at ${h.nameOf(want)}: ${peek.fox ? "fox!" : "not a fox"}`);
        }
      }
      if (round === 1) await h.midgame();
      const m = await h.advance((x) => x.phase === "morning" && x.round === round, "Hurry up");
      h.ok(true, `morning ${round}: ${m.morning.caught ? `${h.nameOf(m.morning.caught)} was caught` : m.morning.saved ? "the dog saved someone" : "nobody caught"}`);
      if (m.won) break;
      await h.tvTap("Start the day");
      await h.untilTv((x) => x.phase === "day");
      await h.tvTap("Vote now");
      await h.untilTv((x) => x.phase === "vote");
      await secrecy(`vote ${round}`);
      for (const pl of h.players.filter((p) => alive(p.pid))) {
        const v = await h.view(pl, (x) => x.phase === "vote" && x.round === round);
        if (!v.me.targets.length) continue;
        const want = pl === fox ? v.me.targets.find((t) => t !== fox.pid) : fox.pid;
        await pl.screen.page.locator(".picks").getByRole("radio", { name: new RegExp(h.nameOf(want)) }).click();
        await h.until(() => pl.screen.game.me.myBallot === want || pl.screen.game.phase !== "vote", 8000, `${pl.name}'s vote`);
      }
      const vd = await h.advance((x) => x.phase === "verdict" && x.round === round, "Count the votes");
      h.ok(vd.verdict.chosen === fox.pid, `vote ${round}: the village votes out ${fox.name}, the fox`);
      if (vd.won) break;
      await h.tvTap("Night falls");
    }
    await h.tvTap("See who won");
    const end = await h.untilTv((x) => x.phase === "over");
    h.ok(end.won === "village", "the village wins");
    h.ok(end.seats.every((s) => s.role), "every card is shown at the end");
  },
};
