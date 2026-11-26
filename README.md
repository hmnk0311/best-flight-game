# best-flight-game

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/hmnk0311/best-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/hmnk0311/best-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**Kestrel Ridge Run** — a complete chase-view flight game in static files: take off from Valley Field in the Kestrel K-4, thread 12 target rings through the coast climb, the river gorge, the turbine ridge and the old town, then land at Ridge Field. A real little flight model (throttle/drag/gravity, a wing that stalls, banked turns that bleed height), fuel and airframe damage that turn the sortie into decisions, a landing judged on sink rate, and a lit instrument panel — artificial horizon, airspeed and altimeter dials, throttle/fuel/damage bars — under a HUD that always shows altitude, speed and heading. Terrain, river, town, lighthouse, bridge-side gorge and both runways are generated from one deterministic heightfield; there are no image or audio assets, and the engine sound is synthesized live.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` through any static file server. Hand the entry in with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`, which copies `game/` and `screenshots/` to the output and writes `dossier.json`.

Controls: W/S pitch · A/D roll · Shift/Z throttle up, X down (0–9 direct, mouse wheel nudges) · Q/E rudder · F flaps · G gear · B brakes · hold the mouse button to steer · P pause · M sound · R restart.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
