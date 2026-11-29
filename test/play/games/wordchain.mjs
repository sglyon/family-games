// Word Chain: the phone whose turn it is types a word starting with the chain's letter. Mia's
// words stand; everyone else's word gets struck from the TV ("doesn't count", tap twice), which
// costs their only heart. Mia is last in the chain and wins.
let n = 0;
const word = (L) => `${L}${"abcdefghij"[n % 10]}${"klmnoprstu"[Math.floor(n++ / 10) % 10]}oon`;
export default {
  id: "wordchain",
  async play(h) {
    await h.start("Word Chain", { Category: "✨ Any word", Seconds: 45, Hearts: 1, "Speed up": "No", "Picture help": "No", "Read aloud": "No" });
    h.allowRefusal(/has to start with/);
    for (let turns = 0; ; turns++) {
      const g = await h.untilTv((x) => x.phase !== "oops" || x.phase === "gameOver");
      if (g.phase === "gameOver") break;
      if (turns > 40) h.fail("the chain never ended");
      const pl = h.byPid(g.turn);
      const v = await h.view(pl, (x) => x.phase === "turn" && x.turn === pl.pid && x.chainLength === g.chainLength);
      const w = word(v.letter);
      const field = pl.screen.page.getByLabel(`A word that starts with ${v.letter.toUpperCase()}`);
      if (turns === 3) {
        // a word with the wrong first letter is refused and the turn goes on
        const bad = v.letter === "z" ? "yak" : "zebra";
        await field.fill(bad);
        await pl.screen.page.getByRole("button", { name: "Say it!" }).click();
        await pl.screen.page.getByText("It has to start with").waitFor();
        h.ok(h.tvg.turn === pl.pid, `"${bad}" is refused and it's still ${pl.name}'s turn`);
      }
      await field.fill(w);
      await pl.screen.page.getByRole("button", { name: "Say it!" }).click();
      await h.untilTv((x) => x.links.at(-1)?.word === w, 8000, `for "${w}" on the TV`);
      if (turns === 2) await h.midgame();
      if (pl.name !== "Mia") {
        await h.tvTap(`👎 “${w}” doesn't count`);
        await h.tvTap("👎 Tap again");
        const o = await h.untilTv((x) => x.phase === "oops" || x.phase === "gameOver");
        if (o.phase === "oops") {
          h.ok(o.oops.kind === "struck" && o.oops.pid === pl.pid && o.oops.out, `"${w}" struck, ${pl.name} is out`);
          await h.tvTap("Next chain");
        }
      }
    }
    const end = await h.untilTv((x) => x.phase === "gameOver");
    h.ok(end.winner === h.p("Mia").pid && end.places[0] === end.winner && end.places.length === h.players.length, `Mia wins; places ${end.places.map((p) => h.nameOf(p)).join(" > ")}`);
    await h.checkScreens();
  },
};
