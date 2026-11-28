# Game Night

Realtime party games for family night. One screen (TV or laptop) hosts; everyone joins on their phone with a 4-letter code or the QR code. Built for mixed ages (youngest ~6): big buttons, pictures, very little reading.

Live: https://family-games.sglyon.workers.dev

## Games

- **The Name Game** (playable): everyone puts names in a hat, two or more teams take turns. Round 1 explain it, round 2 one word, round 3 act it out, same hat every round. Leftover time carries into the next round. Options: names per player, turn length, skips, and "picture cards only" (no typing; the hat is filled with emoji picture cards).
- **Thinking Cap** (playable): the guesser holds their phone on their forehead, screen out. Their team gives clues. Tip the phone down for "got it", up to pass (device orientation; on iPhone the Start button asks for motion access). Teammates can also tap Got it / Pass / Oops on their own phones, which doubles as the fallback when tilt isn't available. The TV never shows the card, since the guesser can see the TV. Options: seconds per turn, turns per team, and a picture deck (mix, animals, food, pretend people, stuff, act it out, outside).
- **Buzzer Trivia** (playable): everyone answers at once on their phone, racing the clock. Each player picks a level (🧸 little ones, 🚲 big kids, 🎓 grown-ups) and gets that level's question from the same category, so a 6-year-old and a grandparent compete on equal terms. Little ones get a longer clock and a 🔊 read-it-to-me button; answers carry color, shape, and picture. Points are 500 for right plus up to 500 for speed (timed by the server's clock when the answer arrives), and the fastest right answer in each level gets a ⚡ bonus. 168 original questions in 8 categories, plus family questions written on phones: "Who in the family…?" (the choices are players) or a quiz question with your own answers; the writer sits that one out. Options: number of questions, seconds, team scores.
- **Moonlight Village** (playable, 4 to 30+ players): a hidden-role game with no grown-up narrator needed. Each phone gets a secret card: Fox, Owl, Guard Dog or Villager. At night every phone picks someone (foxes pick who to catch, the owl peeks at one card, the dog guards a house, villagers mark a hunch, so nobody can tell roles by who's tapping). In the morning the TV tells what happened and reads it aloud; in the day everyone talks, then votes on their phones. The village wins when every fox is out; the foxes win when they match everyone else. Options: number of foxes (auto is about one in four), owl, dog, talk time, show cards when someone is out, narrator voice.
- **Charades** (playable): teams take turns; the actor's phone shows a picture card, they act it out with no talking, and their team shouts guesses. Got it / pass as many cards as fit in the timer; every team acts once per round. Built-in deck (~200 cards, every one with a picture): Easy (one thing), Mixed, or Tricky (little scenes). Options: seconds, rounds, passing, and whether everyone sees the category ("Animal", "Person", …) as a hint.
- **Who Said It?** (playable, 3+ players): everyone answers a question in secret (type it, or tap a picture). The TV deals the answers out and reads them aloud. On your turn, pick an answer and ask someone "did you say this?" Right, and they (and their whole family) join your family and you go again; wrong, and it's their turn. Last family standing wins the round. Options: read aloud, picture answers.
- **Doodle Relay** (playable, 3 to 30+ players): everyone picks a picture card (or writes their own) and draws it on their phone. Each sketchbook then moves one seat: the next player guesses the drawing in words, the next draws that guess, and so on until it has been around the crew. Big rooms split into crews of up to the "pages per book" option, all moving in lockstep. Then the TV shows each sketchbook page by page (drawings replay stroke by stroke) while phones send 😂 😍 😮, and the end screen shows the crowd's favorites and how every book started and ended. No reading needed: starter cards and guesses can be picked from pictures. Options: timer (or none, with a Hurry up button), pages per book, simple or silly cards.
- **Odd One Out** (playable, 3+ players): every phone privately shows the same secret word (with a picture) except the odd one out, who sees "You're the odd one out" plus a category hint, or, with the "close word" option, a similar word and no idea they're odd. Players take turns saying one clue word out loud while the TV runs the order and the timer; then everyone votes on their phone. A caught odd one can still steal points by picking the secret word from six pictures. Big rooms get more odd ones (1 up to 8 players, 2 up to 16, then 3) and a single lap of clues. Secrets are filtered per socket on the server, so the TV and other phones never receive them until the reveal. Options: odd one's card, seconds per clue, odd ones, rounds.

## How it works

- **Cloudflare Worker** serves the app and routes `/ws/:code` to a **Durable Object per room** (`src/room.ts`).
- The room DO owns all state (players, teams, helper, current game), persists it to DO storage on every change, and uses the **WebSocket Hibernation API** so idle rooms cost nothing.
- **Timers are server-side**: turn deadlines are DO alarms, so a sleeping phone or a refreshed TV can't break a turn. Clients get the server clock with each update and count down locally.
- **Rejoin**: each phone gets a token in `localStorage`; reopening the page (or waking the phone) reconnects as the same player. The TV keeps a host token the same way, so a refresh restores everything.
- **Helper (⭐)**: the first player (or anyone the host picks) can run the game from their phone, so the TV can be a pure display.
- Each game is a module implementing `GameModule` (`src/types.ts`): `start`, `decodeAct`, `action`, `tick`, `nextAlarm`, `view` (per-viewer, so secrets like the current card only go to the right phone). Team-turn games share `src/games/turns.ts` (who's up next, rotation, pause).
- Moonlight Village (`src/games/moonlight/`) is split the DDD way: `village.ts` is the aggregate (side-effect-free commands returning the next Village, randomness from Effect's `Random` so tests can seed it), `rules.ts` holds the pure policies (deal, tally, win), `projection.ts` is the per-viewer read model and the only place secrets are filtered, and `index.ts` is the thin application layer that checks who may ask and adapts to `GameModule`. `test/moonlight/` plays 60 seeded random games of 4 to 30 players and checks at every step that no screen sees a card it shouldn't.

### Adding a game

1. **Protocol** (`src/protocol.ts`): add your view schema with `kind: Schema.Literal("<id>")` to the `GameView` union, and your act schema (`act("game", ...)` structs) to `GameAct`. Act names only need to be unique within your game: the room decodes `scope: "game"` messages with the *running* game's `decodeAct`, so `nextRound` can mean different things in different games.
2. **Server** (`src/games/<id>.ts`): implement `GameModule<State, YourAct>`, with `decodeAct: Schema.decodeUnknownOption(YourAct)`. Register it in `src/games/index.ts` (order = lobby order).
3. **Client** (`client/src/games/<id>.ts`): export a `GameUi` (`client/src/games/types.ts`): `piece` (lobby art), `lobbyOpts`, `tv`, `phone`, `helper`, optional `cues` (sounds and buzzes, as data). Register it by kind in `client/src/games/index.ts`. Shared pieces (`stage`, `giverTag`, `pie`, `slips`, `winnerCard`, `phoneOver`, `seg`, `say`, `turnCues`) are in `client/src/ui.ts`; text fields use `Message.ChangedText` / `Message.SubmittedText` keyed by a field name.
4. **Test**: add a `test/sim-<id>.mjs` that plays a full game over WebSockets and add it to `npm run sim`.
- Client is an Effect + Foldkit program (`client/src/`) rendering both the host screen and the phone views from server state. The socket protocol is one set of Effect Schemas (`src/protocol.ts`) shared by the room DO (which decodes every incoming action with it) and the client. esbuild bundles the client to `build/app.js`; wrangler runs that build before `dev` and `deploy`.

## Develop

```sh
npm install
npm run dev            # wrangler dev on :8787
npm run sim            # full Name Game, then full Charades, against the dev server (6 simulated phones)
npm run sim:familygame # a full round of Who Said It? against the dev server
npm run typecheck      # server and client
npm test               # unit tests (vitest + @effect/vitest)
npm run e2e:thinkingcap -- http://localhost:8787   # browser run of Thinking Cap (TV + 4 phones, fake tilts)
npm run deploy         # wrangler deploy
```

`npm run build` writes `dist/` (minified worker + client as text modules) for direct API uploads.
