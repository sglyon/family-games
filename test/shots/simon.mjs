export default {
  title: "Simon Says",
  opts: { "Read aloud": "No", Lives: 3 },
  async shoot({ phones, snap, wait }) {
    await phones[1].locator(".sim-pad").waitFor();
    await wait(300);
    await snap(phones[1], "buttons");
    // Leo taps red on the first call: right if Simon said red, a trick tap if not
    await phones[1].locator(".sim-pad.live").waitFor({ timeout: 15000 });
    await phones[1].locator(".sim-btn.red").click().catch(() => {});
    await phones[1].locator(".sim-pad").waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
    await wait(300);
    await snap(phones[1], "result");
  },
};
