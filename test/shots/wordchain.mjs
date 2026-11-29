export default {
  title: "Word Chain",
  async shoot({ phones, phoneWith, snap }) {
    const turn = await phoneWith("Your turn!", 15000);
    await snap(turn, "turn");
    await snap(await phoneWith("'s turn", 5000, phones.filter((p) => p !== turn)), "wait");
  },
};
