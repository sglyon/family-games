// Simon Says: the TV announces each call; phones get only the buttons until it's judged. Mia
// obeys perfectly (taps when Simon says, freezes on a trick); everyone else taps the wrong colour
// and is out after one life, so Mia is the last one standing.
const OTHER = { red: "blue", blue: "yellow", yellow: "green", green: "red" };
export default {
  id: "simon",
  async play(h) {
    await h.start("Simon Says", { Lives: 1, Speed: "Gentle", "Read aloud": "No" });
    let n = 0;
    for (;;) {
      const g = await h.untilTv((x) => x.phase === "gameOver" || (x.phase === "call" && x.n > n), 30_000, "for the next call");
      if (g.phase === "gameOver") break;
      n = g.n;
      const { color, simon } = g.call;
      for (const pl of h.players) {
        if (!(g.lives[pl.pid] > 0)) continue;
        const v = await h.view(pl, (x) => x.n === n);
        if (v.phase !== "call") break;
        h.ok(v.call === null, `call ${n}: ${pl.name}'s phone only has the buttons`);
        const tap = pl.name === "Mia" ? (simon ? color : null) : OTHER[color];
        if (tap) {
          await pl.screen.page.getByRole("button", { name: tap, exact: true }).click();
          await h.until(() => pl.screen.game.me.tap === tap || pl.screen.game.phase !== "call", 5000, `${pl.name}'s tap`);
        }
      }
      if (n === 1) h.ok(true, `call 1 was "${simon ? "Simon says " : ""}${color}"`);
      const res = await h.untilTv((x) => (x.phase === "result" && x.n === n) || x.phase === "gameOver", 20_000, "for the call to be judged");
      if (res.phase === "result") {
        const mia = h.p("Mia");
        h.ok(!(mia.pid in res.misses), `call ${n}: Mia didn't miss`);
        const v = await h.view(mia, (x) => x.n === n && x.phase !== "call");
        h.ok(v.call?.color === color, `call ${n}: phones learn the call once it's judged`);
      }
    }
    const end = await h.gameOver();
    h.ok(end.winners.length === 1 && end.winners[0] === h.p("Mia").pid, "Mia is the last one standing");
  },
};
