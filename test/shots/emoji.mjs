export default {
  title: "Emoji Riddles",
  async shoot({ phones, phoneWith, tap, tvTap, snap, wait }) {
    await phoneWith("What do these emoji spell?", 15000);
    await phones[1].fill("#er-guess", "Snowman");
    await tap(phones[1], "Guess", { exact: true });
    await wait(300);
    await snap(phones[1], "guess");
    await tap(phones[2], /^Pick from 4 instead/);
    await phoneWith("Which one is it?", 5000, [phones[2]]);
    await snap(phones[2], "pick");
    await tvTap("Show the answer");
    await wait(1500);
    await snap(phones[1], "reveal");
  },
};
