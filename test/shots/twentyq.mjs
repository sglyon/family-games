export default {
  title: "Twenty Questions",
  async shoot({ phones, phoneWith, tap, snap, wait }) {
    const answerer = await phoneWith("You're the answerer!");
    await snap(answerer, "pick");
    await answerer.getByRole("group", { name: "Pick your secret" }).getByRole("button").first().click()
      .catch(() => answerer.locator('[aria-label="Pick your secret"] button').first().click());
    const asker = await phoneWith("Your team's turn!", 8000, phones.filter((p) => p !== answerer));
    await snap(asker, "wait");
    await tap(answerer, "No", { exact: true });
    await wait(300);
    await snap(answerer, "answer");
  },
};
