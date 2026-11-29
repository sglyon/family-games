// Freeze Dance (phones mode, one life, slowest one out): only the TV knows when the music stops;
// phones get neither the stop time nor a clock. Each player taps FREEZE a set beat after the stop
// (Mia fastest); Ava jumps the gun on song 1. Kit has no phone, so the TV judges Kit (the judge
// calls Kit out on song 2). Mia should be the last statue standing.
const BEAT = { Mia: 150, Leo: 650, Ava: 900, Sam: 1250 };
export default {
  id: "freeze",
  async play(h) {
    await h.start("Freeze Dance", { "Freeze on": "Phones", Speed: "Fast", "Out each stop": "Slowest one", Lives: 1, "Read aloud": "No" });
    let songs = 0, midgame = false;
    for (;;) {
      const s = await h.untilTv((x) => x.phase === "gameOver" || (x.phase === "dance" && x.n > songs && x.song), 40_000, "for the next song");
      if (s.phase === "gameOver") break;
      songs = s.n;
      const song = s.song, dancing = s.dancing;
      // the TV's clock agrees with ours locally; through a proxy, frames carry the server's `now`
      const skew = h.tv.state.now - Date.now();
      const stopLocal = song.stopAt - skew;
      h.ok(song.stopAt > song.startAt, `song ${songs}: the TV knows the music stops ${song.stopAt - song.startAt}ms in`);
      const tappers = h.players.filter((p) => !p.guest && dancing.includes(p.pid));
      for (const pl of tappers) {
        const v = await h.view(pl, (x) => x.phase === "dance" && x.n === songs);
        if (v.song !== null || v.deadline !== null) h.fail(`${pl.name}'s phone knows when the music stops`);
      }
      await Promise.all(tappers.map(async (pl) => {
        const when = pl.name === "Ava" && songs === 1 ? stopLocal - 600 : stopLocal + BEAT[pl.name];
        const wait = when - Date.now();
        if (wait > 0) await pl.screen.page.waitForTimeout(wait);
        await pl.screen.page.locator(".frz-btn").dispatchEvent("pointerdown");
      }));
      const r = await h.untilTv((x) => x.phase !== "dance" || x.n !== songs, 15_000, "the result");
      if (r.phase === "result" && r.n === songs) {
        const outs = Object.keys(r.misses).map((id) => `${h.nameOf(id)} (${r.misses[id]})`);
        h.ok(!(h.p("Mia").pid in r.misses) && (!r.reactions.length || r.reactions[0].pid === h.p("Mia").pid), `song ${songs}: out ${outs.join(", ") || "nobody"}; Mia freezes fastest`);
        if (songs === 1) h.ok(r.misses[h.p("Ava").pid] === "early", "song 1: Ava froze while the music played");
        if (r.waitingOnJudge) {
          if (songs === 2) {
            await h.tv.page.locator(".frz-chip").filter({ hasText: "Kit" }).click();
            await h.untilTv((x) => h.p("Kit").pid in x.misses, 8000, "the judge's call on Kit");
            h.ok(true, "song 2: the judge calls Kit out");
          }
          await h.tvTap("Next song");
        }
      }
      if (!midgame && songs === 1) { midgame = true; await h.untilTv((x) => x.phase !== "result"); await h.midgame({ reload: h.p("Leo") }); }
    }
    const end = h.tvg;
    h.ok(end.winners.length === 1 && end.winners[0] === h.p("Mia").pid, `Mia is the last statue after ${songs} songs`);
    h.ok(end.standings[0].pid === h.p("Mia").pid, "standings lead with Mia");
  },
};
