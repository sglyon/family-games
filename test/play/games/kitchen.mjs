// The Royal Kitchen (five players, Kit on Sam's phone, chef powers on): everyone peeks at a secret
// card. The TV never learns a card, a hand or a power's answer before game over; a phone learns
// only its own card, and goblins (and the King, in a kitchen this small) learn each other. The
// first pair is voted down; after that the table votes yes. Cooks throw away yucky cards and
// goblins throw away yummy ones, so the game ends whichever way the deal falls.
export default {
  id: "kitchen",
  async play(h) {
    await h.start("The Royal Kitchen", { "Chef powers": "Yes" });
    const role = {};
    const pick = (pl) => pl.screen.page.locator(".rk-pick button");
    const handOf = (pl) => pl.screen.page.locator(".rk-hand button");

    // ---------- deal ----------
    await h.untilTv((x) => x.phase === "deal");
    for (const pl of h.players) {
      const v = await h.view(pl, (x) => x.me.role);
      role[pl.pid] = v.me.role;
      await pl.screen.page.locator(".rk-peek summary").click();
      await h.tap(pl, "I've seen it");
      await h.until(() => h.tvg.seen.includes(pl.pid) || h.tvg.phase !== "deal", 8000, `${pl.name} to see their card`);
    }
    const roles = Object.values(role);
    const king = h.players.find((p) => role[p.pid] === "king");
    h.ok(roles.filter((r) => r === "king").length === 1 && roles.filter((r) => r !== "cook").length === h.tvg.goblins,
      `cards dealt: ${h.players.map((p) => `${p.name} ${role[p.pid]}`).join(", ")}`);
    const goblin = (pid) => role[pid] !== "cook";

    // ---------- secrecy, checked at every step ----------
    const secrecy = (when) => {
      const t = h.tvg;
      if (t.phase !== "over" && (t.reveal || t.me.role || t.me.mates.length || t.me.hand.length || t.me.notes.length))
        h.fail(`LEAK: the TV knows a card, a hand or a note (${when})`);
      for (const sc of h.phones) {
        const g = sc.game, me = sc.seat;
        if (!g || g.kind !== "kitchen" || !me || g.phase === "over") continue;
        if (g.reveal) h.fail(`LEAK: ${sc.label}'s phone has every card (${when})`);
        if (g.me.role && g.me.role !== role[me]) h.fail(`${h.nameOf(me)}'s phone shows the wrong card (${when})`);
        const knows = role[me] === "goblin" || (role[me] === "king" && g.kingKnows);
        if (g.me.mates.length && !knows) h.fail(`LEAK: ${h.nameOf(me)} (${role[me]}) is told who the goblins are (${when})`);
        for (const m of g.me.mates) if (m.role !== role[m.pid]) h.fail(`${h.nameOf(me)} is told ${h.nameOf(m.pid)} is a ${m.role} (${when})`);
        const cooking = (g.phase === "chefDraw" && g.head === me) || (g.phase === "sousPick" && g.sous === me);
        if (g.me.hand.length && !cooking) h.fail(`LEAK: ${h.nameOf(me)}'s phone holds cards in ${g.phase} (${when})`);
      }
    };
    secrecy("deal");

    // ---------- the kitchen ----------
    let last = "", midgame = false, noVote = true, kicks = 0, peeks = 0;
    const stamp = (x) => `${x.round}:${x.phase}:${x.power?.target ?? ""}`;
    for (let steps = 0; ; steps++) {
      if (steps > 250) h.fail("the kitchen never finished");
      const g = await h.untilTv((x) => x.phase === "over" || stamp(x) !== last, 40_000, "the kitchen to move on");
      if (g.phase === "over") break;
      last = stamp(g);
      secrecy(`turn ${g.round}, ${g.phase}`);
      const alive = g.seated.filter((id) => !(id in g.out)).map((id) => h.byPid(id));
      switch (g.phase) {
        case "nominate": {
          if (!midgame && g.round === 2) { midgame = true; await h.midgame(); }
          const head = h.byPid(g.head);
          const v = await h.view(head, (x) => x.phase === "nominate" && x.round === g.round && x.me.choices.length);
          if (v.me.choices.includes(g.lastSous) || (alive.length > 5 && v.me.choices.includes(g.lastHead)) || v.me.choices.includes(head.pid))
            h.fail(`turn ${g.round}: ${head.name} may pick someone who can't be Sous Chef`);
          // a goblin Head Chef crowns the King once 3 yucky dishes are out
          const want = goblin(head.pid) && g.yucky >= 3 && v.me.choices.includes(king.pid) ? king.pid
            : goblin(head.pid) ? (v.me.choices.find(goblin) ?? v.me.choices[0])
            : (v.me.choices.find((id) => !g.notKing.includes(id) && id !== king.pid) ?? v.me.choices[0]);
          await pick(head).nth(v.me.choices.indexOf(want)).click();
          await h.untilTv((x) => x.phase !== "nominate" || x.round !== g.round, 8000, `${head.name}'s pick`);
          break;
        }
        case "vote": {
          const yes = !noVote;
          for (const pl of alive) {
            await h.view(pl, (x) => x.phase === "vote" && x.round === g.round);
            await h.tap(pl, yes ? "👍 Yes" : "👎 No");
            await h.until(() => pl.screen.game.me.myVote === yes || pl.screen.game.phase !== "vote", 8000, `${pl.name}'s vote`);
          }
          const r = await h.advance((x) => x.phase !== "vote", "Count the votes");
          h.ok(r.lastVote && r.lastVote.passed === yes && Object.values(r.lastVote.ballots).every((b) => b === yes) && Object.keys(r.lastVote.ballots).length === alive.length,
            `turn ${g.round}: ${h.nameOf(g.head)} + ${h.nameOf(g.sous)}, the vote ${yes ? "passes" : "fails"} ${alive.length} to 0`);
          if (!yes) {
            // the pot on the TV counts the No on screen (the server adds it once the result goes)
            await h.until(async () => (await h.tv.page.locator(".rk-pot .bubbles .on").count()) === 1, 4000, "the pot to bubble");
            h.ok(r.chaos === 0, "a failed vote bubbles the pot on the TV");
          }
          noVote = false;
          break;
        }
        case "chefDraw":
        case "sousPick": {
          const chef = h.byPid(g.phase === "chefDraw" ? g.head : g.sous);
          const v = await h.view(chef, (x) => x.phase === g.phase && x.round === g.round && x.me.hand.length);
          const n = g.phase === "chefDraw" ? 3 : 2;
          h.ok(v.me.hand.length === n, `turn ${g.round}: ${chef.name} holds ${n} cards (${v.me.hand.join(", ")})`);
          const bad = goblin(chef.pid) ? "yummy" : "yucky";
          const toss = Math.max(0, v.me.hand.indexOf(bad));
          const expect = v.me.hand.find((_, i) => i !== toss);
          await chef.screen.page.locator(".rk-handcover summary").click();
          await handOf(chef).nth(toss).click();
          await handOf(chef).nth(toss).click(); // throwing a card away takes two taps
          await h.untilTv((x) => x.phase !== g.phase || x.round !== g.round, 8000, `${chef.name} to throw a card away`);
          if (g.phase === "sousPick") {
            const s = h.tvg;
            if (s.served) h.ok(s.served.card === expect && s.served.by === "chefs", `turn ${g.round}: a ${expect} dish is served (${s.yummy} yummy, ${s.yucky} yucky)`);
          }
          break;
        }
        case "voteResult":
        case "served":
          await h.advance((x) => stamp(x) !== last, "Keep going");
          break;
        case "power": {
          const head = h.byPid(g.head), p = g.power;
          if (p.target) { await h.advance((x) => stamp(x) !== last, "Keep going"); break; }
          const v = await h.view(head, (x) => x.phase === "power" && x.round === g.round);
          if (p.kind === "peek") {
            const note = v.me.notes.at(-1);
            h.ok(note?.kind === "peek" && note.cards.length === Math.min(3, g.pantry), `turn ${g.round}: ${head.name} peeks in the pantry: ${note?.cards?.join(", ")}`);
            await head.screen.page.locator(".rk-handcover summary").click();
            await h.tap(head, "Done");
            peeks++;
            await h.untilTv((x) => stamp(x) !== last, 8000, "the peek to finish");
          } else {
            // kick and pick take two taps; a goblin kicks a cook, a cook kicks whoever looks shifty
            const want = goblin(head.pid) ? (v.me.choices.find((id) => !goblin(id)) ?? v.me.choices[0]) : v.me.choices[0];
            const b = pick(head).nth(v.me.choices.indexOf(want));
            await b.click();
            if (p.kind === "kick" || p.kind === "pick") await b.click();
            await h.untilTv((x) => x.power?.target || x.phase !== "power", 8000, `${head.name}'s ${p.kind}`);
            if (p.kind === "kick") { kicks++; h.ok(h.tvg.out[want] === "kicked", `turn ${g.round}: ${head.name} kicks ${h.nameOf(want)} out of the kitchen`); }
          }
          break;
        }
      }
    }

    // ---------- game over ----------
    const end = await h.gameOver((x) => x.phase === "over");
    const w = end.winner;
    const why =
      w.how === "yummy" ? end.yummy === 5 && w.side === "cooks"
      : w.how === "yucky" ? end.yucky === 6 && w.side === "goblins"
      : w.how === "kingCrowned" ? w.side === "goblins" && end.sous === king.pid && end.yucky >= 3
      : w.how === "kingKicked" ? w.side === "cooks" && end.out[king.pid] === "kicked"
      : false;
    h.ok(why, `the ${w.side} win (${w.how}) after ${end.round} turns: ${end.yummy} yummy, ${end.yucky} yucky, ${kicks} kicked out, ${peeks} peeks`);
    h.ok(end.reveal && h.players.every((p) => end.reveal[p.pid] === role[p.pid]), "every card is shown at the end, and matches what each phone was dealt");
    for (const pl of h.players) {
      const v = await h.view(pl, (x) => x.phase === "over");
      const won = (role[pl.pid] === "cook") === (w.side === "cooks");
      const page = pl.screen.page;
      // the frame can land a beat before the screen redraws (or a shared phone switches seat)
      const shown = await page.getByText(won ? "You won!" : "Good game!").first().waitFor({ timeout: 8000 }).then(() => true, () => false);
      h.ok(shown && v.me.role === role[pl.pid], `${pl.name}'s phone says ${won ? "You won!" : "Good game!"}`);
    }
  },
};
