// Browser run of Moonlight Village against a dev server: TV + 6 phones play a whole game.
// Fails if any page throws. (Secrecy is covered by test/moonlight/projection.test.ts.)
// Usage: node test/e2e-moonlight.mjs [base] [shotDir]
import { pickGame } from './browser-room.mjs';
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || 'http://localhost:8787';
const OUT = process.argv[3] || null;
const N = 6;
const shot = (page, o) => (OUT ? page.screenshot(o) : null);
(async () => {
  const browser = await chromium.launch();
  const tvCtx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const tv = await tvCtx.newPage();
  const errs = [];
  tv.on('pageerror', (e) => errs.push('tv: ' + e.message));
  await tv.goto(BASE);
  await tv.getByText('Host on this screen').click();
  await tv.waitForURL(/\/host\//);
  const code = tv.url().split('/').pop();
  const phones = [];
  const names = ['Ada', 'Ben', 'Cleo', 'Dev', 'Eve', 'Finn'];
  for (let i = 0; i < N; i++) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const p = await c.newPage();
    p.on('pageerror', (e) => errs.push(names[i] + ': ' + e.message));
    await p.goto(`${BASE}/${code}`);
    await p.fill('#name', names[i]);
    await p.getByText('Join!').click();
    await p.getByText("You're in!").waitFor();
    phones.push(p);
  }
  await pickGame(tv, 'Moonlight Village');
  await shot(tv, { path: `${OUT}/0-lobby.png` });
  await tv.getByText('Start Moonlight Village').click();
  await tv.getByText('Look at your secret card').waitFor();
  const roles = {};
  for (let i = 0; i < N; i++) {
    const p = phones[i];
    await p.locator('.moon-peek summary').click();
    roles[names[i]] = (await p.locator('.moon-card .nm').innerText()).trim();
    if (i === 0) await shot(p, { path: `${OUT}/1-phone-card.png` });
    await p.getByText("I've seen it").click();
  }
  console.log('roles', roles);
  await tv.waitForTimeout(300);
  await shot(tv, { path: `${OUT}/1-tv-deal.png` });
  await tv.getByText('Night falls').click();
  for (let round = 1; round <= 6; round++) {
    await tv.locator('.sky').waitFor();
    if (round === 1) { await tv.waitForTimeout(700); await shot(tv, { path: `${OUT}/2-tv-night.png` }); }
    for (let i = 0; i < N; i++) {
      const p = phones[i];
      const pick = p.locator('.pick');
      if (await pick.count()) {
        await pick.first().click();
        if (round === 1) await shot(p, { path: `${OUT}/2-night-${roles[names[i]]}-${names[i]}.png` });
      }
    }
    await tv.getByText('Hurry up').click();
    await tv.getByText('Good morning!').waitFor();
    await tv.waitForTimeout(300);
    await shot(tv, { path: `${OUT}/3-tv-morning-${round}.png` });
    if (await tv.getByText('See who won').count()) { await tv.getByText('See who won').click(); break; }
    await tv.getByText('Start the day').click();
    await tv.getByText('Talk it over').first().waitFor();
    if (round === 1) { await shot(tv, { path: `${OUT}/4-tv-day.png` }); }
    await tv.getByText('Vote now').click();
    await tv.getByText('Time to vote!').waitFor();
    // everyone still in votes for the first fox-looking target they can (just the first one)
    for (let i = 0; i < N; i++) {
      const p = phones[i];
      if (await p.locator('.pick').count()) await p.locator('.pick').first().click();
      if (round === 1 && i === 1) await shot(p, { path: `${OUT}/5-phone-vote.png` });
    }
    await tv.locator('.tally, .moon-stage .subline').first().waitFor();
    await tv.waitForTimeout(400);
    await shot(tv, { path: `${OUT}/6-tv-verdict-${round}.png` });
    if (await tv.getByText('See who won').count()) { await tv.getByText('See who won').click(); break; }
    await tv.getByText('Night falls').click();
  }
  await tv.locator('.winner').waitFor();
  await shot(tv, { path: `${OUT}/7-tv-over.png` });
  await shot(phones[0], { path: `${OUT}/7-phone-over.png` });
  console.log('winner:', await tv.locator('.winner h1').innerText());
  console.log('errors:', errs);
  if (errs.length) process.exitCode = 1;
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
