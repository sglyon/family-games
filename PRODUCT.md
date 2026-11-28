# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
A family at game night, all in one room: one shared screen (TV or laptop) that everyone watches, plus each player's own phone as a controller. Ages run from a 6-year-old up to grandparents, with up to ~30 players in a room (big gatherings). The youngest players read little, so phones must work from pictures, color, and position, not text.

## Product Purpose
Realtime party games for family night, Jackbox-style: the host screen runs the show, phones join with a 4-letter code or QR. Success is a game night where nobody needs help to join, every age can play their turn, and the TV is fun to watch from the couch.

## Positioning
Original, family-first versions of folk party games the family already plays (the Name Game, charades, a heads-up style guessing game, the Family Game, Mafia), sized for a whole extended family in one room, built so a 6-year-old can take a real turn.

## Operating Context
- Living room: TV seen from 2-4 m, phones in hand, people shouting guesses, kids moving around. Evening light.
- Phones sleep, rejoin mid-game; the TV may be refreshed; a ⭐ helper can run the game from their phone.
- Turns are timed (30-90 s); only the clue-giver sees the secret card; teams of 2-4.

## Capabilities and Constraints
- Cloudflare Worker + Durable Object per room; vanilla JS client (no framework, no build step for the client); fonts from Google Fonts, scripts only from cdnjs.
- One client file renders both the TV host screen and phone views from server state.
- Games: The Name Game shipped; Charades, Guess Who I Am, Who Said It?, Moonlight Village planned.
- Picture cards (emoji + word) exist for players who can't type.

## Brand Commitments
- Working name "Game Night". Team identities: Tigers 🐯, Sharks 🦈, Frogs 🐸, Unicorns 🦄. Animal-emoji avatars.
- Games must be original implementations with their own names, art, and wording, never copies of commercial party games.

## Evidence on Hand
No real photos, testimonials, or brand assets. Emoji are the only imagery.

## Product Principles
1. A 6-year-old can take a full turn without reading help.
2. The TV is the stage: readable from the couch, worth watching even when it's not your turn.
3. The phone shows exactly one thing to do, as big as possible.
4. Nothing breaks when a phone sleeps or the TV refreshes.

## Accessibility & Inclusion
Early readers and older eyes: very large type and tap targets, meaning carried by picture and color plus words, strong contrast at TV distance.
