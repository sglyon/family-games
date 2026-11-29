export default {
  title: "Buzzer Trivia",
  async shoot({ phones, phoneWith, tvTap, snap, wait }) {
    await phoneWith("Pick your level");
    await snap(phones[1], "level");
    const lv = [0, 1, 2, 1];
    for (const [i, p] of phones.entries()) await p.getByRole("radiogroup", { name: "Your level" }).getByRole("radio").nth(lv[i]).click();
    await wait(400);
    await tvTap(/^Start ·/);
    await phoneWith("Question 1");
    await wait(600);
    await snap(phones[1], "answer");
    for (const [i, p] of phones.entries()) await p.locator(".ans").nth(i % 4).click().catch(() => {});
    await phoneWith(/Not this time|Too slow|^\+\d+/m, 30000);
    await wait(800);
    const right = await phoneWith(/^\+\d+/m, 500).catch(() => phones[1]);
    await snap(right, "result");
  },
};
