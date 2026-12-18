# Kart Chaos

Original 3D arcade kart racer. Cute chibi drivers, three-tier drift boosts,
mystery item boxes, bananas, homing star missiles and wholesome chaos —
fight for 1st place across 6 colorful tracks.

## Play online
- Live game: https://b22792.github.io/kart-chaos/
- Code editor: https://github.dev/b22792/kart-chaos
- Repo: https://github.com/b22792/kart-chaos

## Play (full-stack)
- Double-click `PLAY-GAME.bat` on Windows (auto-opens the browser), or
  `npm start`, then open http://localhost:8080 — frontend + backend + APIs
  together. See `docs/API.md`. No dependencies to install.
- Controls: W gas, A/D steer, Space drift (release for mini-turbo) / mid-air
  trick, E use item (hold E to drag a banana/shield behind you), H horn,
  P pause. Touch buttons on mobile, gamepad supported.

## Features (from the 36-feature spec)
- Three-tier drift boost (Blue → Orange → Purple sparks), slipstream
  drafting, ramp tricks with landing boost, Rocket Start timing with
  comical backfire, bouncy wall-bonk squash physics, multi-surface traction
  (asphalt / ice / honey / boost highway), anti-gravity bump boosts.
- Items: homing star missile with warning, banana peel, rainbow bubble
  shield, rear-bumper item holding, mega puff mushroom (flatten rivals),
  grumpy raincloud pass, pastel paint splash, coin magnet. Dynamic item
  balancing: leaders get defensive items, back markers get catch-up items.
- 5 chibi drivers with signature perks and emote reactions, mix-and-match
  garage (5 bodies incl. teacup/cat-bus/cardboard, 3 wheels, 3 trails),
  friendly emote horn, victory podium with cup points + sticker scrapbook.
- 6 tracks (Bakery Boulevard → Rainbow Volcano), final-lap transformation,
  living hazards (ducklings, bouncy mushrooms, pendulum, sleepy bear),
  crowd mascots, loop gates, day/sunset/neon-night variants.
- Modes: Grand Prix (3 laps vs 7 rivals), Balloon Battle, UFO Elimination,
  Ghost Time Trial. Daily missions, photo mode, rival nemesis tag,
  final-lap music tempo boost, assist toggles (auto-gas, smart steering).
- Perfect camera alignment: smooth chase cam with curve look-ahead and
  speed FOV. Fixed 120 Hz simulation, beat-synced music/animation,
  dynamic resolution + FPS readout, animated staged loading screen.
- Hand-written WebGL/GLSL renderer, procedural animated 3D models,
  real .glb model files in `models/` (Blender/Unity/Godot ready).
- Full stack: Node.js leaderboard + profile API, offline local-save
  fallback, SQL schema, TypeScript types, Python model generators.
  Zero external assets or dependencies.

## Sell it
See `sales-kit/` — buyers, free places to sell (itch.io, CrazyGames,
GameDistribution, Gumroad), pitches, store copy and licence templates.
