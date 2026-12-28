export default {
  title: "Pin Drop",
  async shoot({ phones, tap, snap, wait }) {
    const [me] = phones;
    const map = (p) => p.locator("fg-map");
    await map(me).waitFor();
    await wait(1500); // let the pop-in settle
    await snap(me, "map");
    for (const [i, p] of phones.entries()) {
      const at = await map(p).evaluate((el, at) => el.aim(at, 1.6), [[-55, -8], [20, 5], [12, 48], [100, 40]][i % 4]);
      const box = await map(p).boundingBox();
      await p.mouse.click(box.x + at.x, box.y + at.y);
      await wait(400);
    }
    await snap(me, "pin");
    for (const p of phones) await tap(p, "Lock it in");
    await wait(2600);
    await snap(me, "reveal");
  },
};
