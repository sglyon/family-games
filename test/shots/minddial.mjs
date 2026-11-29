export default {
  title: "Mind Dial",
  async shoot({ tv, phones, phoneWith, tap, snap, wait }) {
    const giver = await phoneWith("You're the clue-giver!", 15000);
    await snap(giver, "secret");
    await tap(giver, "I said it!");
    const dialer = await phoneWith("Lock it in!", 8000, phones.filter((p) => p !== giver));
    await dialer.locator(".md-range").fill("760");
    await wait(400);
    await snap(dialer, "dial");
    await tap(dialer, "Lock it in!");
    await tap(dialer, "Tap again to lock");
    const bettor = await phoneWith("Where's the secret spot?", 8000);
    await tap(bettor, /Right/);
    await wait(300);
    await snap(bettor, "bet");
    void tv;
  },
};
