# Kart Chaos — Full-Stack Architecture & API

This is a full-stack game, not a single HTML file. The single-file build is
only a preview; the real product is this project.

## Stack
| Layer | Tech | Where |
|---|---|---|
| Frontend | HTML + CSS + JavaScript, hand-written WebGL | `public/` |
| 3D shaders | GLSL | `shaders/` |
| Backend | Node.js (zero dependencies) | `server/server.js` |
| Database | JSON store now, SQL schema for production | `server/data.json`, `server/schema.sql` |
| 3D models | Procedural + real .glb exports | `models/`, `tools/generate_glb_models.py` |
| Types | TypeScript definitions | `types/game.d.ts` |
| Deploy | Docker / any Node host | `Dockerfile` |

## Run it
```bash
npm start          # or ./start.sh  (Windows: start.bat)
# open http://localhost:8080
```
No `npm install` needed — the backend uses only Node built-ins.

## REST API
| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Server status + version |
| GET | `/api/leaderboard` | Top 20 scores |
| POST | `/api/leaderboard` | Submit `{name, score, seconds}` (seconds = distance m) |
| GET | `/api/profile?guestId=…` | Load player profile (coins, maps, skins, upgrades) |
| POST | `/api/profile?guestId=…` | Save player profile |
| GET | `/api/missions` | Today's 3 daily missions (server-seeded) |

The frontend syncs coins/maps/skins/upgrades to the backend and falls back
to local saves when offline, so the game always runs.
