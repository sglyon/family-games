export default {
  title: "Agent Grid",
  async shoot({ phones, phoneWith, tap, snap, wait }) {
    const giver = await phoneWith("Your turn to give a clue!");
    await snap(giver, "key");
    await giver.getByLabel("Your clue word").fill("Ocean");
    await giver.getByRole("radio", { name: "2" }).click();
    await snap(giver, "clue");
    await tap(giver, "Give clue");
    const guesser = await phoneWith("Tap a card to point", 8000, phones.filter((p) => p !== giver));
    await guesser.locator("button.ag-card").nth(6).click();
    await wait(300);
    await snap(guesser, "guess");
  },
};
