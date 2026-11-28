---
version: 1
slug: "client-app-js"
primary_target: "client/app.js"
related_targets: ["client/style.css"]
---

Scope: the whole Game Night client (TV host screen + phone controller), mode Experience. Audience: a family in one living room, ages 6 to grandparents, up to 30 players. Constraint: vanilla JS, one client file, Google Fonts only.

## Direction contract

THESIS: Game night is a 1975 family board game. Every screen is the box lid and its pieces: warm cream card, rainbow racing stripes, chunky italic type, thick brown outlines. Chosen by Spencer over cut-paper (rejected twice), firefly jar, and magic show.

OWN-WORLD: Cream lid (#f4e7c8) and cream cards (#fff6df), brown ink (#3b2314) for text and 4-6px outlines, stripe palette orange #e2572b / amber #f29a24 / mustard #f6c63c / teal #2f8f83. Team colors from the same palette (Tigers orange, Sharks teal, Frogs olive, Unicorns plum). Display Shrikhand with a hard brown offset; UI Nunito 800/900. Flat offset drop (6px 7px 0, brown at 20%) instead of soft shadows. Drawn stroke icons for controls; emoji only as avatars and picture cards.

STORY: From the couch, everyone sees whose turn it is (giver name in team color), how much time is left (a board-game spinner whose teal wedge shrinks; readable without the number), how many names remain (count on the striped top hat), and the score (each team's pawn walking a board track, one square per name).

FIRST VIEWPORT: TV lobby: left a tilted card with QR and the room code as four colored game tiles; right the team cards (colored header band) with name tags. In play: giver up top, spinner + hat + round card in the middle, the board of team lanes across the bottom over the stripes. Phone: team-color bar on top, one huge action button.

Motion grammar: pieces land (small overshoot), buttons press down onto their brown base, nothing glows.

Copy: plain, no taglines or marketing lines.
