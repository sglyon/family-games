export default {
  title: "Hot or Cold",
  async shoot({ phones, phoneWith, tap, tvTap, snap, wait }) {
    await phoneWith("Lock it in");
    const nums = ["8", "12", "40", "6"];
    for (const [i, p] of phones.entries()) {
      for (const d of nums[i]) await p.locator(".hc-pad .k", { hasText: new RegExp(`^${d}$`) }).click();
      if (i === 1) await snap(p, "guess");
      await tap(p, "Lock it in");
    }
    await wait(500);
    await tvTap("Show the answer").catch(() => {});
    await wait(4000); // the flag drops in
    await snap(phones[1], "result");
  },
};
