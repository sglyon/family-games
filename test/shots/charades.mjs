export default {
  title: "Charades",
  async shoot({ phoneWith, tap, snap }) {
    const actor = await phoneWith("Your turn to act!");
    await snap(actor, "your-turn");
    await tap(actor, "Start", { exact: true });
    await phoneWith("Got it!");
    await snap(actor, "act");
    await snap(await phoneWith("Guess!"), "watch");
  },
};
