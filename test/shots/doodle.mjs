const draw = async (p) => {
  const box = await p.locator(".doodle-pad-sheet").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2, r = Math.min(box.width, box.height) * 0.25;
  await p.mouse.move(cx + r, cy);
  await p.mouse.down();
  for (let a = 0; a <= 2 * Math.PI + 0.1; a += 0.25) await p.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a));
  await p.mouse.up();
  for (let a = 0; a < 2 * Math.PI; a += Math.PI / 4) {
    await p.mouse.move(cx + 1.3 * r * Math.cos(a), cy + 1.3 * r * Math.sin(a));
    await p.mouse.down();
    await p.mouse.move(cx + 1.8 * r * Math.cos(a), cy + 1.8 * r * Math.sin(a), { steps: 4 });
    await p.mouse.up();
  }
};
export default {
  title: "Doodle Relay",
  async shoot({ tv, phones, phoneWith, tap, snap, wait }) {
    for (const p of phones) await p.locator(".choice").first().click();
    await phoneWith("Draw:");
    await draw(phones[1]);
    await snap(phones[1], "draw");
    let guessShot = false;
    for (let round = 0; round < 12; round++) {
      if (await phoneWith("sketchbook", 300).catch(() => null)) break;
      for (const p of phones) {
        const t = await p.evaluate(() => document.body.innerText);
        if (t.includes("Draw:")) { await draw(p); await tap(p, "Done!"); }
        else if (t.includes("What is it?")) {
          await p.getByRole("textbox", { name: "Your guess" }).fill("The sun");
          if (!guessShot) { await snap(p, "guess"); guessShot = true; }
          await tap(p, "Send");
        }
      }
      await wait(700);
    }
    const p = await phoneWith("sketchbook", 20000);
    for (let i = 0; i < 6 && !(await p.locator(".react-pad").isVisible()); i++) {
      await tv.locator(".tv-foot .btn.go").first().click().catch(() => {});
      await wait(1500);
    }
    await p.locator(".react-pad").waitFor({ timeout: 10000 });
    await snap(p, "show");
  },
};
