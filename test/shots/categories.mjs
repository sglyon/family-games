const WORDS = { default: ["ant", "apple", "Alaska", "acorn", "arm", "axe", "attic", "aunt", "Amy", "air", "anchor", "art"] };
export default {
  title: "Categories",
  async shoot({ phones, phoneWith, tap, tvTap, snap, wait }) {
    const first = await phoneWith("Start with", 15000);
    const letter = (await first.evaluate(() => document.body.innerText)).match(/Start with (\w)/)[1];
    const words = ["Bear", "Banana", "Boston", "Bucket", "Bike", "Bread", "Bubbles", "Bat", "Ball", "Bee", "Boat", "Book", "Brick"].map((w) => letter + w.slice(1).toLowerCase());
    for (const [i, p] of phones.entries()) {
      const inputs = p.locator(".ctg-line input");
      const n = await inputs.count();
      for (let k = 0; k < n; k++) {
        if (i === 3 && k === 0) { await inputs.nth(k).fill("Zebra"); continue; } // one that doesn't count
        await inputs.nth(k).fill(i === 2 ? words[k] : words[(k + i) % words.length]);
        await inputs.nth(k).dispatchEvent("change");
      }
      if (i === 1) await snap(p, "write");
      await tap(p, "I'm done");
    }
    await wait(500);
    await tvTap("Pencils down").catch(() => {});
    await phoneWith("Thumbs down", 15000, [phones[1]]);
    await phones[1].locator(".ctg-thumb").first().click().catch(() => {});
    await snap(phones[1], "check");
  },
};
