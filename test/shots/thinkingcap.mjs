export default {
  title: "Thinking Cap",
  async shoot({ phones, phoneWith, tap, snap, wait }) {
    const guesser = await phoneWith("You're guessing!");
    await snap(guesser, "your-turn");
    await tap(guesser, /^Start/);
    await wait(4200); // 3-2-1 countdown first
    await snap(guesser, "card");
    await snap(await phoneWith("Give clues!"), "team");
  },
};
