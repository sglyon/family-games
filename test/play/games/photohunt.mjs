// Photo Hunt: everyone (Kit too, on Sam's phone) snaps a photo for the challenge through the real
// file picker. The gallery and the vote show no names: neither the TV nor anyone else's phone learns
// who took which photo until the results. Each player votes for a photo that isn't theirs.
const ROUNDS = 3;
const COLORS = ["#e4572e", "#29335c", "#f3a712", "#669bbc", "#a8c686", "#8e5572"];
/** A real JPEG drawn in the page (so the phone's shrink step has something to decode). */
const snapshot = (page, tag, color) =>
  page.evaluate(([tag, color]) => {
    const c = document.createElement("canvas");
    c.width = 320; c.height = 240;
    const x = c.getContext("2d");
    x.fillStyle = color; x.fillRect(0, 0, 320, 240);
    x.fillStyle = "#fff"; x.font = "bold 40px sans-serif"; x.fillText(tag, 20, 130);
    return c.toDataURL("image/jpeg", 0.8).split(",")[1];
  }, [tag, color]);
export default {
  id: "photohunt",
  async play(h) {
    await h.start("Photo Hunt", { Rounds: ROUNDS, "Seconds to hunt": 120, Challenges: "Mix", "Team photos": "No" });
    for (let r = 1; r <= ROUNDS; r++) {
      await h.untilTv((x) => x.phase === "hunt" && x.round === r);
      for (const [i, pl] of h.players.entries()) {
        const page = await h.as(pl);
        const v = await h.view(pl, (x) => x.phase === "hunt" && x.round === r);
        h.ok(v.me.photo === null, `round ${r}: ${pl.name}'s phone starts with no photo${pl.guest ? " (not the carrier's)" : ""}`);
        const b64 = await snapshot(page, `${pl.name} ${r}`, COLORS[(i + r) % COLORS.length]);
        await page.getByLabel("Take a photo").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") });
        await h.until(() => pl.screen.game.me.photo !== null || pl.screen.game.phase !== "hunt", 15_000, `${pl.name}'s photo to upload`);
        if (r === 2 && i === 1) await h.midgame();
      }
      const show = await h.advance((x) => x.phase === "show" || x.phase === "vote", "Done hunting");
      h.ok(show.photos.length === h.players.length && show.photos.every((c) => c.by === null), `round ${r}: ${show.photos.length} photos on the TV, no names on them`);
      const owner = {};
      for (const pl of h.players) {
        const v = await h.view(pl, (x) => x.phase === "show" || x.phase === "vote");
        const mine = v.photos.filter((c) => c.mine);
        h.ok(mine.length === 1 && v.photos.every((c) => c.mine || c.by === null), `round ${r}: ${pl.name}'s phone knows only its own photo`);
        owner[mine[0].id] = pl.pid;
      }
      await h.advance((x) => x.phase === "vote", "Vote now");
      const picks = {};
      for (const [i, pl] of h.players.entries()) {
        const page = await h.as(pl);
        const v = await h.view(pl, (x) => x.phase === "vote");
        h.ok(v.photos.every((c) => c.mine || c.by === null) && h.tvg.photos.every((c) => c.by === null), `round ${r}: still no names while ${pl.name} votes`);
        // everyone but the first player votes for the first player's photo
        const target = i === 0 ? v.photos.find((c) => !c.mine) : (v.photos.find((c) => owner[c.id] === h.players[0].pid) ?? v.photos.find((c) => !c.mine));
        const n = v.photos.indexOf(target) + 1;
        await page.getByRole("button", { name: `Photo ${n}`, exact: true }).click();
        picks[pl.pid] = target.id;
        await h.until(() => pl.screen.game.me.vote === target.id || pl.screen.game.phase !== "vote", 8000, `${pl.name}'s vote`);
      }
      const res = await h.advance((x) => x.phase === "results" && x.round === r, "Show the votes");
      const counts = {};
      for (const id of Object.values(picks)) counts[id] = (counts[id] ?? 0) + 1;
      h.ok(res.photos.every((c) => c.by === owner[c.id] && (c.votes ?? 0) === (counts[c.id] ?? 0)), `round ${r}: results name every photographer and count the votes right`);
      h.ok((res.deltas[h.players[0].pid] ?? 0) > 0, `round ${r}: ${h.players[0].name}'s photo scores`);
      await h.tvTap(r === ROUNDS ? "See who won" : "Next challenge");
    }
    const end = await h.gameOver((g) => g.phase === "over");
    h.ok(end.standings[0].pid === h.players[0].pid, `${h.players[0].name} wins with the most votes`);
  },
};
