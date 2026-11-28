# Game Night

Realtime party games for family night. One screen (TV or laptop) hosts; everyone joins on their phone with a 4-letter code or the QR code. Built for mixed ages (youngest ~6): big buttons, pictures, very little reading.

Live: https://family-games.sglyon.workers.dev

## Games

- **The Name Game** (playable): everyone puts names in a hat, two or more teams take turns. Round 1 explain it, round 2 one word, round 3 act it out, same hat every round. Leftover time carries into the next round. Options: names per player, turn length, skips, and "picture cards only" (no typing; the hat is filled with emoji picture cards).
- **Thinking Cap** (playable): the guesser holds their phone on their forehead, screen out. Their team gives clues. Tip the phone down for "got it", up to pass (device orientation; on iPhone the Start button asks for motion access). Teammates can also tap Got it / Pass / Oops on their own phones, which doubles as the fallback when tilt isn't available. The TV never shows the card, since the guesser can see the TV. Options: seconds per turn, turns per team, and a picture deck (mix, animals, food, pretend people, stuff, act it out, outside).
- **Buzzer Trivia** (playable): everyone answers at once on their phone, racing the clock. Each player picks a level (🧸 little ones, 🚲 big kids, 🎓 grown-ups) and gets that level's question from the same category, so a 6-year-old and a grandparent compete on equal terms. Little ones get a longer clock and a 🔊 read-it-to-me button; answers carry color, shape, and picture. Points are 500 for right plus up to 500 for speed (timed by the server's clock when the answer arrives), and the fastest right answer in each level gets a ⚡ bonus. 168 original questions in 8 categories, plus family questions written on phones: "Who in the family…?" (the choices are players) or a quiz question with your own answers; the writer sits that one out. Options: number of questions, seconds, team scores.
- Coming: Who Said It?, Moonlight Village (hidden roles).

## How it works

- **Cloudflare Worker** serves the app and routes `/ws/:code` to a **Durable Object per room** (`src/room.ts`).
- The room DO owns all state (players, teams, helper, current game), persists it to DO storage on every change, and uses the **WebSocket Hibernation API** so idle rooms cost nothing.
- **Timers are server-side**: turn deadlines are DO alarms, so a sleeping phone or a refreshed TV can't break a turn. Clients get the server clock with each update and count down locally.
- **Rejoin**: each phone gets a token in `localStorage`; reopening the page (or waking the phone) reconnects as the same player. The TV keeps a host token the same way, so a refresh restores everything.
- **Helper (⭐)**: the first player (or anyone the host picks) can run the game from their phone, so the TV can be a pure display.
- Each game is a module implementing `GameModule` (`src/types.ts`): `start`, `action`, `tick`, `nextAlarm`, `view` (per-viewer, so secrets like the current card only go to the right phone). Add a game in `src/games/` and register it in `src/games/index.ts`.
- Client is an Effect + Foldkit program (`client/src/`) rendering both the host screen and the phone views from server state. The socket protocol is one set of Effect Schemas (`src/protocol.ts`) shared by the room DO (which decodes every incoming action with it) and the client. esbuild bundles the client to `build/app.js`; wrangler runs that build before `dev` and `deploy`.

## Develop

```sh
npm install
npm run dev            # wrangler dev on :8787
npm run sim            # full 3-round Name Game against the dev server (6 simulated phones)
npm run typecheck      # server and client
npm test               # unit tests (vitest + @effect/vitest)
npm run e2e:thinkingcap -- http://localhost:8787   # browser run of Thinking Cap (TV + 4 phones, fake tilts)
npm run deploy         # wrangler deploy
```

`npm run build` writes `dist/` (minified worker + client as text modules) for direct API uploads.
