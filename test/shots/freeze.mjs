export default {
  title: "Freeze Dance",
  opts: { Speed: "Fast", "Read aloud": "No" },
  async shoot({ tv, phones, snap, wait }) {
    await phones[1].locator(".frz-btn.live").waitFor({ timeout: 15000 });
    await wait(300);
    await snap(phones[1], "dance");
    // the music stops (the TV shouts FREEZE): Leo taps
    await tv.locator(".frz-shout.freeze").waitFor({ timeout: 20000 });
    await phones[1].locator(".frz-btn").click();
    await phones[1].locator(".frz-btn.done").waitFor();
    await snap(phones[1], "frozen");
    // the others never froze: they're out, Leo is still in
    await phones[1].locator(".frz-btn").waitFor({ state: "detached", timeout: 15000 });
    await wait(300);
    await snap(phones[1], "result");
  },
};
