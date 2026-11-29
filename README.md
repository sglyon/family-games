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
- **Two Truths and a Lie** (playable, 3+ players): everyone writes three things about themselves on their phone and taps 🤥 on the one they made up (starter ideas like "I have been to…" help little ones). Then each set goes up on the TV, shuffled, and read aloud, while everyone else votes on their phone for the lie; a 🔊 button reads it on the phone too. The reveal stamps LIE on it and shows who fell for what: +1 for spotting the lie, +1 to the writer for everyone fooled. Each set is told once, so everyone gets a turn in the hot seat. The lie never leaves the server before its reveal (only the writer's phone marks it). Options: writing time (or no clock), voting time, read aloud.
- **Would You Rather** (playable, 3+ players): the TV shows two sides (with pictures, read aloud). On your phone you tap the side you'd pick, then tap the side you think MOST people picked. When everyone is in (or the clock runs out), the TV splits the family into two piles of avatars and the bigger pile gets the ribbon. A right guess about the majority scores a point; on a perfect tie every guess counts. Nobody, including the TV, sees anyone's pick before the reveal. 80 built-in questions; the host can swap one that doesn't fit. Options: questions, seconds (or no clock), read aloud.
- **Twenty Questions** (playable, 2+ teams): one player, the answerer, picks a secret thing on their phone (three picture cards, swap for others, or write your own). The other teams take turns asking one yes/no question each, out loud; the answerer taps Yes, No, Sort of, or "They got it!", plus "Not yes/no" (doesn't use up a question) and undo. The TV shows who's asking, the category hint, and a 20-square track filling in with each answer. A right guess scores 1 for the asking team, 2 inside the first half of the questions; if nobody gets it, the answerer's team scores 1. With everyone on one team it plays co-op. Every team answers once per round. Options: 10/15/20 questions, an optional clock, rounds, which things, category hint, write your own, read answers aloud.
- **Categories** (playable, 2 to 30+ players): the TV rolls a letter and deals a list of categories ("An animal", "Something cold"…). Everyone writes one answer per category on their phone before the spinner runs out. Then the TV goes through the list one category at a time with every answer on screen: matching answers merge ("The Bears" = "bear"), answers that don't start with the letter are struck, and anyone can thumbs-down an answer on their phone (more than half of the other players strikes it). The host or helper can tap any answer to strike or keep it. Only answers nobody else gave score. Options: easy / mixed / tricky categories, how many, clock (or none), rounds, "same answers score" (unique 2, same 1), read aloud.
- **Hot or Cold** (playable, 2 to 30+ players): the TV asks a question with a number for an answer ("How many teeth does a grown-up dog have?", "How many toes do all the players have, all together?"). Everyone keys a guess into a big number pad on their phone. Then every pawn lands on a heat strip whose colored bands are the scoring zones, the answer flag drops in, and each phone shows its own thermometer: 🎯 bullseye 5, 🔥 on fire (within 5%) 4, hot (15%) 3, warm (35%) 2, cool (70%) 1, cold 0, plus 2 for the closest guess. 72 questions plus room questions the players answer themselves. Guesses stay on the server until the reveal. Options: questions, seconds (or no clock), scoring (closest wins, or don't go over), a "between 0 and N" range, read aloud.
- **Fictionary** (playable, 2 to 30+ players): the TV shows a real word almost nobody knows ("gongoozler, a noun"). Everyone makes up a meaning on their phone, or taps one of three silly ones from the box if they can't type yet. The TV lists the fakes and the real meaning, lettered and read aloud, and everyone votes for the one they think is real (never their own). 2 points for finding it, 1 for each player your fake fooled, 3 if you wrote the real meaning yourself. Matching fakes merge into one entry with both authors; a short ballot is padded from the box. Rooms bigger than the ballot allows take turns writing (fewest-written first) while everyone votes. 36 kid words and 34 grown-up words. Options: words (kids, mix, grown-ups), words to play, seconds to write (or no clock), most fakes per ballot, read aloud.

## How it works

- **Cloudflare Worker** serves the app and routes `/ws/:code` to a **Durable Object per room** (`src/room.ts`).
- The room DO owns all state (players, teams, helper, current game), persists it to DO storage on every change, and uses the **WebSocket Hibernation API** so idle rooms cost nothing.
- **Timers are server-side**: turn deadlines are DO alarms, so a sleeping phone or a refreshed TV can't break a turn. Clients get the server clock with each update and count down locally.
- **Rejoin**: each phone gets a token in `localStorage`; reopening the page (or waking the phone) reconnects as the same player. The TV keeps a host token the same way, so a refresh restores everything.
- **Helper (⭐)**: the first player (or anyone the host picks) can run the game from their phone, so the TV can be a pure display.
- Each game is a module implementing `GameModule` (`src/types.ts`): `start`, `decodeAct`, `action`, `tick`, `nextAlarm`, `view` (per-viewer, so secrets like the current card only go to the right phone). Every game lives in its own folder under `src/games/<id>/`, built from the shared **game kit** (`src/kit/`, below).
- Moonlight Village (`src/games/moonlight/`) is the fullest example of the DDD split: `village.ts` is the aggregate (side-effect-free commands returning the next Village, randomness from Effect's `Random` so tests can seed it), `rules.ts` holds the pure policies (deal, tally, win), `projection.ts` is the per-viewer read model and the only place secrets are filtered, and `index.ts` is the thin application layer that checks who may ask and adapts to `GameModule`. `test/moonlight/` plays 60 seeded random games of 4 to 30 players and checks at every step that no screen sees a card it shouldn't.
- Client is an Effect + Foldkit program (`client/src/`) rendering both the host screen and the phone views from server state. The socket protocol is one set of Effect Schemas (`src/protocol.ts`) shared by the room DO (which decodes every incoming action with it) and the client. esbuild bundles the client to `build/app.js`; wrangler runs that build before `dev` and `deploy`.

### The game kit (`src/kit/`)

The patterns every game had been writing for itself, in one place. Import from `src/kit` (`import { askerOf, Clock, options, ... } from "../../kit"`). Every piece is pure or works on plain values, so a game can be a mutable state object (Name Game, Trivia) or an immutable aggregate (Thinking Cap, Moonlight) and use the same parts.

| Piece | What it's for | Used by |
|---|---|---|
| `options`, `int`, `bool`, `oneOf` | Declare lobby options once: gives `defaultOpts` and a typed, clamped `parse(raw)` | every game |
| `Refusal`, `refuse`, `refuseUnless`, `orRefuse`, `runOrRefuse` | The one user-facing "no". The room shows its message as a toast. `orRefuse` unwraps a domain `Result`, `runOrRefuse` a domain `Effect` | every game, the room |
| `askerOf(ctx, actor)` | Who is asking: `pid`, `controller`, `player()` (refuses the TV), `controllerOnly()`, `is(pid)` | every game |
| `rosterOf(ctx)` / `Roster` | The people port a domain takes instead of room state: `ids`, `connected`, `name`, `avatar`, `teamOf`, `members`, `activeTeams` | Thinking Cap, Trivia, team games |
| `Clock` | A pausable countdown value (`running`, `pause`, `resume`, `togglePause`, `expired`, `remaining`, `alarmAt`, `earliest`). While paused, `deadline` is null | Name Game, Charades, Thinking Cap |
| `TeamTurns` | Which team is up and who gives: `pickGiver` (skips sleeping phones), `passToNextTeam`, `randomTeam` | Name Game, Charades, Thinking Cap |
| `Collect` | A submission window: everyone seated hands in one secret thing; closes when everyone awake is in or the clock runs out | new games (see below) |
| `Ballots` | `waitingOn`/`allIn` (who we're still waiting for), `tally`, `clearLeader`, `mostVoted`, `topK` | Moonlight, Odd One Out |
| `Scores` | `standings` (shared places), `leaders`, `teamTotals`, `perTeam`, `addPoints` | Trivia, Charades, Thinking Cap |
| `shuffle`, `shuffleInPlace`, `pickOne`, `rid`, `Rng` | Randomness as a parameter so tests can seed it | everywhere |
| `normalize`, `sameText`, `clip` | Compare typed answers ("Grandma!" = "grandma") | Name Game, Who Said It? |
| `gameAct`, `ClockFields`, `Standing`, `Slip` (`src/kit/protocol.ts`) | Schema helpers for a game's protocol slice (browser-safe) | every protocol |
| `fakeRoom`, `fakeRoster` (`src/kit/testing.ts`) | A RoomCtx / Roster from `{ players: { mia: 0, leo: 1 }, asleep: [...] }` for unit tests | `test/kit.test.ts`, `test/teamgames.test.ts` |

On the client, `client/src/ui.ts` has the shared view pieces: the spinner timer (`pie`), team board (`stage`), `giverTag`, `winnerCard`, `phoneOver`, `slips`, `seg`, `say`, `btn`, `turnCues`, plus `playerOf` / `nameOf` / `avatarOf`, `andList`, `ordinal`, `plural`, and `whosIn` (avatars ticked as each player hands in).

### Adding a game

1. **Protocol** (`src/games/<id>/protocol.ts`): your view schema with `kind: Schema.Literal("<id>")` and your acts built with `gameAct("name", { ...fields })`. Add both to the `GameView` and `GameAct` unions in `src/protocol.ts`. The room decodes `scope: "game"` messages with the *running* game's `decodeAct`, but the client sends every act through the shared `GameAct` union, which takes the first member with a matching name and drops fields it doesn't know. So an act that carries fields needs a name no other game uses (`submitSet`, not `submit`).
2. **Domain** (`src/games/<id>/domain.ts`): the rules, with no room in sight. Take `now`, an `Rng` and a `Roster` (or the `Pick` of it you need) as parameters, refuse with `refuse("...")` (or return a `Result` and let the adapter `orRefuse` it). Build on the kit: `Collect` for "everyone answers in secret", `Ballots` for votes, `Scores` for standings, `Clock` for timers, `TeamTurns` for team play.
3. **Module** (`src/games/<id>/index.ts`): declare `Options = options({...})`, then the `GameModule` adapter: `defaultOpts: Options.defaults`, `start` parses with `Options.parse(raw)`, `action` authorizes with `askerOf(ctx, actor)` and calls the domain, `tick`/`nextAlarm` drive the clocks, `view` projects per viewer (only here do secrets get filtered). Register it in `src/games/index.ts` (order = lobby order).
4. **Client** (`client/src/games/<id>.ts`): export a `GameUi` (`client/src/games/types.ts`): `piece` (lobby art), `lobbyOpts`, `tv`, `phone`, `helper`, optional `teamless` and `cues` (sounds and buzzes, as data). Register it by kind in `client/src/games/index.ts`. Text fields use `Message.ChangedText` / `Message.SubmittedText` keyed by a field name. Class-prefix your CSS (e.g. `.cat-`), then check `npx esbuild client/style.css --outfile=/dev/null`.
5. **Test**: unit-test the domain with a seeded `Rng` and `fakeRoom`, and add a `test/sim-<id>.mjs` that plays a full game over WebSockets (add it to `npm run sim`). `npm run e2e:smoke` starts every registered game in a real browser.

How the next games map onto the kit:

- **Would You Rather**: one `Collect` window holding `{ pick, guessMajority }`; `Ballots.tally` for the split, points for predicting the majority.
- **Fictionary** (built, `src/games/fictionary/`): two `Collect` windows in a row, fakes then votes (refusing your own entry), `Scores.standings` for the board. A worked example of the immutable-aggregate style on the kit.
- **Twenty Questions** (built, `src/games/twentyq/`): `TeamTurns` picks the answerer, an optional `Clock` per round, a question counter in the domain, team scores per team.
- **Fictionary**: two windows in a row, fake definitions then votes (`Collect` of definition ids, refusing your own); `Ballots.tally` per definition, points for fooling people and for finding the real one.

## Develop

```sh
npm install
npm run dev            # wrangler dev on :8787
npm run sim            # full Name Game, Charades and Doodle Relay against the dev server (simulated phones)
npm run sim:oddoneout  # a full game of Odd One Out against the dev server
npm run sim:familygame # a full round of Who Said It? against the dev server
npm run sim:twotruths  # a full game of Two Truths and a Lie against the dev server
npm run sim:wouldyou   # a full game of Would You Rather (pass a player count, e.g. 30, as the 2nd arg)
npm run sim:twentyq    # a full game of Twenty Questions (3 teams) against the dev server
npm run sim:categories # two rounds of Categories against the dev server (sheets stay secret, vetoes, scoring)
npm run sim:hotcold    # a full game of Hot or Cold against the dev server
npm run sim:fictionary # three words of Fictionary against the dev server (add a player count: 9 tests turn-taking)
npm run typecheck      # server and client
npm test               # unit tests (vitest + @effect/vitest)
npm run e2e:thinkingcap -- http://localhost:8787   # browser run of Thinking Cap (TV + 4 phones, fake tilts)
npm run e2e:smoke -- http://localhost:8787         # browser: start and quit every game (TV + 4 phones)
npm run deploy         # wrangler deploy
```

`npm run build` writes `dist/` (minified worker + client as text modules) for direct API uploads.
