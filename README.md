[![competition](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/xingxing717/best-survival-game-20261130-2200/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/xingxing717/best-survival-game-20261130-2200/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

# EMBERLIGHT — Survive Three Nights

An original day/night survival game built for [make.fun/bounty/best-survival-game-20261130-2200](https://make.fun/bounty/best-survival-game-20261130-2200).

By day, gather wood, stone and berries; build a campfire, a shelter and spike traps. Keep your hunger up (Q to eat). By night, wolf packs of 2, 3, then 4 close in around the firelight — swing your axe with Space (auto-aims the nearest wolf). Survive to the dawn of day 4 to win; if your HP hits 0, the night takes you.

Title → play → pause → win/lose → restart, with a localStorage best record. The game is plain static files under `game/` (no libraries, no network); `main.ts` is the hand-in program that copies the game and screenshots to the output directory and writes `dossier.json` via the vendored make.fun library. Run it locally with `node serve.ts`, then open http://localhost:8080.
