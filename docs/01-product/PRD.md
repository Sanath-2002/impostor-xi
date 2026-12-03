# Product requirements
| ID | Mandatory behavior |
|---|---|
| P01 | Home offers Create, Join, Pass & Play and How to Play. |
| P02 | Guest names, private six-character room codes, 3–12 players. |
| P03 | Host selects category, difficulty and timers in lobby. |
| P04 | One random impostor; others privately see the same footballer. |
| P05 | Ordered clues, timed discussion, secret voting, final guess, results. |
| P06 | Scoreboard, rematch, no repeats until eligible pool exhausted. |
| P07 | Online reconnect within grace period, host migration, clear expiry. |
| P08 | Local pass-and-play with concealed handoff and no backend dependency. |
| P09 | Mobile layouts, keyboard controls, reduced motion, accessible errors. |
| P10 | No paid services, registration or permanent user data. |
| P11 | Dataset target 500 reviewed unique players; no external API at runtime. |
| P12 | Invite link, copy fallback, explicit leave and room capacity errors. |
Defaults: classic/all, easy, clue 20s per player, discussion 60s, vote 30s, guess 30s. Allow clue 15/20/30, discussion 30/60/90, vote 20/30/45, guess 20/30/45. Role reveal 30s online. Settings locked during rounds. Non-goals in PRODUCT_VISION. All requirements map to acceptance tests.
