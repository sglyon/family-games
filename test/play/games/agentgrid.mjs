// Agent Grid (2 teams): only the clue givers' phones hold the key; the TV and the guessers see every
// face-down card as unowned until it's opened or the round ends. Each giver types a clue, a teammate
// opens their team's cards (tap to point, tap again to open) until one team has found them all.
const ROUNDS = 2;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const noKey = (g) => g.cards.every((c) => c.owner === null || c.openedBy !== null);
export default {
  id: "agentgrid",
  async play(h) {
    await h.start("Agent Grid", { Cards: "🔤 Words", Grid: "4 × 4", Rounds: ROUNDS, "Guess clock": "Off", "Type the clue": "Yes" }, { teams: 2 });
    const team = (pl) => h.tv.state.room.players.find((p) => p.id === pl.pid).team;
    let midgame = false;
    for (let r = 1; r <= ROUNDS; r++) {
      await h.untilTv((x) => x.phase === "clue" && x.round === r);
      h.ok(noKey(h.tvg), `round ${r}: the TV sees ${h.tvg.cards.length} face-down cards and no key`);
      for (let turn = 0; turn < 30 && h.tvg.phase === "clue"; turn++) {
        const t = h.tvg.turn;
        const giver = h.byPid(h.tvg.givers.find((x) => x.team === t).pid);
        const key = await h.view(giver, (x) => x.phase === "clue" && x.isGiver && x.turn === t);
        h.ok(key.cards.every((c) => c.owner !== null), `${giver.name} (giving the clue) sees the whole key`);
        for (const pl of h.players) {
          if (h.tvg.givers.some((x) => x.pid === pl.pid)) continue;
          const v = await h.view(pl, (x) => x.phase === "clue" && x.turn === t);
          if (!noKey(v)) h.fail(`${pl.name} (a guesser) can see the key`);
        }
        const mine = key.cards.filter((c) => c.owner === t && c.openedBy === null).slice(0, 3);
        const page = await h.as(giver);
        await page.getByLabel("Your clue word").fill("zzyzx");
        await page.getByLabel("Your clue word").press("Enter"); // "done" before a count keeps the word, sends nothing
        await page.waitForTimeout(300);
        h.ok(h.tvg.phase === "clue" && (await page.getByLabel("Your clue word").inputValue()) === "zzyzx", "the keyboard's done key doesn't send a clue before a count is picked (none left over from last turn)");
        await page.getByRole("radiogroup", { name: "How many cards?" }).getByRole("radio", { name: String(mine.length), exact: true }).click();
        await h.tap(giver, "Give clue");
        await h.untilTv((x) => x.phase === "guess", 8000, `${giver.name}'s clue`);
        h.ok(h.tvg.clue.word === "zzyzx" && h.tvg.clue.count === mine.length && noKey(h.tvg), `turn ${turn + 1}: clue "zzyzx" for ${mine.length}; still no key on the TV`);
        const guesser = h.players.find((p) => team(p) === t && p !== giver);
        for (const c of mine) {
          if (h.tvg.phase !== "guess") break;
          const gp = await h.as(guesser);
          const card = gp.getByRole("group", { name: "Cards" }).getByRole("button", { name: new RegExp(`^${esc(c.word)}(,|$)`) });
          await card.click();
          await h.untilTv((x) => x.pointed === c.id, 8000, `${guesser.name} pointing at ${c.word}`);
          await card.click();
          await h.untilTv((x) => x.cards[c.id].openedBy !== null, 8000, `${c.word} to open`);
        }
        if (!midgame && r === 1) { midgame = true; await h.midgame(); }
        if (h.tvg.phase === "guess") {
          await h.tap(guesser, "We're done");
          await h.untilTv((x) => x.phase !== "guess");
        }
      }
      const end = await h.untilTv((x) => x.phase === "roundOver");
      h.ok(end.end?.kind === "found", `round ${r}: team ${end.end?.team} found all their cards`);
      for (const pl of h.players) {
        const v = await h.view(pl, (x) => x.phase === "roundOver");
        if (v.cards.some((c) => c.owner === null)) h.fail(`${pl.name}'s phone doesn't get the key after the round`);
      }
      await h.tvTap(r === ROUNDS ? "See who won" : "Next round");
    }
    const over = await h.untilTv((x) => x.phase === "gameOver");
    h.ok(over.winners.length >= 1 && over.wins.reduce((a, b) => a + b, 0) === ROUNDS, `game over: ${over.wins.join(" : ")} rounds won`);
  },
};
