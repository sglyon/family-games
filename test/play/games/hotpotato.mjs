// Hot Potato: the holder does a quick task (tap the right picture, or say one and tap "I said it!"),
// then throws to someone or a surprise. Kit's turns land on Sam's phone. Only the TV and the
// holder's phone get the task, and nobody's screen ever gets the fuse. One pop per round.
const ROUNDS = 3;
export default {
  id: "hotpotato",
  async play(h) {
    await h.start("Hot Potato", { Mode: "Rounds", Rounds: ROUNDS, Fuse: "Short", Tasks: "Mix", "Throw to": "Anyone", "Grown-up prompts": "No", "Read aloud": "No" });
<<<<<<< HEAD
    // a tap that lands just as the potato pops is refused ("Too late!"), as it would be for a player
    h.allowRefusal(/Too late/);
=======
>>>>>>> 5d223b8cff5107274c5169e82c20c36bb151b785
    let throws = 0, kitHeld = 0, midgame = false;
    const fuse = (g) => /"(len|right|armsAt|lockedUntil|fuseAt|fuseMs)"/.test(JSON.stringify(g)) || (g.phase === "live" && g.deadline !== null);
    for (;;) {
      const s = await h.untilTv((x) => x.phase === "live" || x.phase === "gameOver", 20_000, "for a round");
      if (s.phase === "gameOver") break;
      const n = s.round.n;
      h.ok(!fuse(s), `round ${n} (${s.round.kind}): no fuse on the TV`);
      while (h.tvg.phase === "live" && h.tvg.round.n === n) {
        const g = await h.untilTv((x) => x.phase !== "live" || (x.holder !== null && !x.paused));
        if (g.phase !== "live") break;
        const holder = h.byPid(g.holder), page = holder.screen.page;
        const hv = await h.until(() => holder.screen.game.phase !== "live" || (holder.screen.game.me.hot && holder.screen.game.holder === holder.pid), 6000, `${holder.name}'s phone to get it`).then(() => holder.screen.game);
        // the phone hasn't caught up (or the potato moved on): give frames a moment, never spin
        if (hv.phase !== "live" || hv.holder !== holder.pid) { await holder.screen.page.waitForTimeout(100); continue; }
        if (holder.guest) kitHeld++;
        for (const sc of h.phones) if (sc !== holder.screen && sc.game?.phase === "live" && sc.game.holder === holder.pid && sc.game.task) h.fail(`${sc.label}'s phone sees ${holder.name}'s task`);
        try {
          if (hv.task?.kind === "tap") {
            for (let k = 0; k < 6 && !holder.screen.game.armed && holder.screen.game.holder === holder.pid && holder.screen.game.phase === "live"; k++) {
              await page.locator(".hp-tile:not([disabled])").first().click({ timeout: 3000 });
              await h.until(() => holder.screen.game.armed || holder.screen.game.holder !== holder.pid || holder.screen.game.phase !== "live" || holder.screen.game.locked, 3000).catch(() => {});
              if (holder.screen.game.locked) await h.until(() => !holder.screen.game.locked || holder.screen.game.phase !== "live", 3000).catch(() => {});
            }
          } else if (hv.task?.kind === "say") {
            await page.getByRole("button", { name: "I said it!" }).click({ timeout: 4000 });
          }
          await h.until(() => holder.screen.game.armed || holder.screen.game.holder !== holder.pid || holder.screen.game.phase !== "live", 4000);
          if (holder.screen.game.armed && holder.screen.game.holder === holder.pid) {
            const t = holder.screen.game.me.targets;
            if (!t.length || t.includes(holder.pid) || (g.from && t.includes(g.from))) h.fail(`bad throw targets for ${holder.name}: ${t.map(h.nameOf.bind(h)).join(", ")}`);
            if (throws % 3 === 2) await page.getByRole("button", { name: "🎲 Surprise!" }).click({ timeout: 3000 });
            else await page.locator(".hp-target").nth(throws % t.length).click({ timeout: 3000 });
            throws++;
            await h.untilTv((x) => x.phase !== "live" || x.holder !== holder.pid, 4000);
          }
        } catch (e) {
          if (h.failure) throw e;
          if (h.tvg.phase === "live" && h.tvg.holder === holder.pid && !h.tvg.paused) throw e; // stuck for real
          // otherwise it popped (or moved on) while we were mid-tap: fine
        }
        if (!midgame && n === 2 && h.tvg.phase === "live") { midgame = true; await h.midgame(); }
      }
      const b = await h.untilTv((x) => x.phase !== "live" || x.round.n !== n, 30_000, "the pop");
      if (b.phase === "boom" || b.popped) h.ok(b.popped && b.burns[b.popped] >= 1, `round ${n}: it popped on ${h.nameOf(b.popped)} after ${b.throws} throws`);
    }
    const end = h.tvg;
    const least = Math.min(...end.seated.map((id) => end.burns[id] ?? 0));
    h.ok(Object.values(end.burns).reduce((a, b) => a + b, 0) === ROUNDS, `${ROUNDS} pops in ${ROUNDS} rounds (${throws} throws; Kit held it ${kitHeld} times)`);
    h.ok(end.winners.length > 0 && end.winners.every((w) => (end.burns[w] ?? 0) === least), `fewest pops win: ${end.winners.map((w) => h.nameOf(w)).join(", ")}`);
  },
};
