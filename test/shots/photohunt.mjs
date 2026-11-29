// Photo Hunt: each phone "takes" a photo (a picture drawn in the browser, handed to the camera
// input), then everyone votes. Also used by the smoke-style check that the camera path works.
const SUBJECTS = [["🍎", "#f3d9b1"], ["🧸", "#cfe3e8"], ["🚒", "#e8e0cf"], ["🌹", "#d9e8cf"]];

/** A fake camera photo: a big emoji on a soft background, as JPEG bytes. */
export async function fakePhoto(page, i) {
  const [emoji, bg] = SUBJECTS[i % SUBJECTS.length];
  const b64 = await page.evaluate(([emoji, bg]) => {
    const c = document.createElement("canvas");
    c.width = 1600; c.height = 1200; // bigger than the phone keeps, so it gets shrunk
    const g = c.getContext("2d");
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "rgba(0,0,0,.08)"; g.beginPath(); g.ellipse(800, 1010, 460, 90, 0, 0, 7); g.fill();
    g.fillStyle = "#000"; g.font = "760px serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(emoji, 800, 600);
    return c.toDataURL("image/jpeg", 0.85).split(",")[1];
  }, [emoji, bg]);
  return { name: `photo-${i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") };
}

export async function takePhoto(phone, i, { last = false } = {}) {
  await phone.locator(".ph-cam input").setInputFiles(await fakePhoto(phone, i));
  if (last) return phone.getByText("Look at the big screen!").waitFor(); // the last photo ends the hunt
  await phone.locator(".ph-pol.mine img").waitFor();
  await phone.waitForFunction(() => [...document.querySelectorAll(".ph-pol.mine img")].every((im) => im.complete && im.naturalWidth > 0));
}

export default {
  title: "Photo Hunt",
  async shoot({ phones, phoneWith, tvTap, snap, wait }) {
    await phoneWith("Take a photo");
    await snap(phones[1], "hunt");
    for (const [i, p] of phones.entries()) if (i < 3) await takePhoto(p, i);
    await snap(phones[1], "snapped");
    await takePhoto(phones[3], 3, { last: true });
    await tvTap("Vote now", { timeout: 8000 });
    await phoneWith("Tap your favorite!");
    for (const p of phones) await p.waitForFunction(() => [...document.querySelectorAll(".ph-opt img")].every((im) => im.complete && im.naturalWidth > 0));
    await snap(phones[1], "vote");
    for (const [i, p] of phones.entries()) await p.locator(".ph-opt:not([disabled])").nth(i === 0 ? 1 : 0).click();
    await wait(600);
    const done = await phoneWith(/Best shot!|\+\d!/, 10000);
    await snap(done, "results");
  },
};
