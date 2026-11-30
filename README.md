# MOAT // OS

Single-player browser strategy game: run an AI-native startup for 12 quarters, wire Data → AI/Control → Business nodes on a canvas, and exit to a VC-graded IPO (or go bankrupt). The design spec (SRD v1.1) is kept by the maintainer and is not part of this repo.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # engine + balance tests (Vitest)
npm run build      # typecheck + production build to dist/
```

Client-only. State persists in `localStorage` (`moat-os:v1`); clear it to reset.

### Docker (local deploy)

```bash
docker compose up -d --build   # http://127.0.0.1:4180
docker compose down
```

nginx (`nginx.conf`) serves the build with gzip, long-lived caching for hashed `/assets/`, and a CSP plus security headers. Uncaught browser errors are posted to `/api/log` and appended as JSON lines to `logs/client-errors.log` on the host (no IP addresses; 4 KB body cap; rate-limited). Under `npm run dev` errors only go to the console.

## Layout

| Path | Role |
|---|---|
| `src/types/game.ts` | SRD Section 2 types + marked extensions |
| `src/data/nodeCatalog.ts`, `eventDeck.ts` | SRD Sections 5 and 6 content |
| `src/engine/` | Pure, deterministic rules: `graph` (topology, health, risk), `simulate` (quarter pipeline), `game` (state transitions, rewind), `scorecard` (Section 7), `guidance` (goals and next-move hints shown in the Goals tab), `config` (constants, balance knobs, vertical objectives and rules) |
| `src/store/gameStore.ts` | Zustand store: thin wrapper over the engine + persistence |
| `src/components/` | HUD, dock, React Flow canvas with the 3D isometric office (`OfficeFloor`), stations (`IsometricNode`, `StationSprites`), cables routed around stations (`IsometricEdge`), Web Audio cues (`sfx`), drawer, modals. Pure layout rules in `visuals.ts`: saved positions are top-down floor-plan slots, projected isometrically for display |
| `src/assets/` | Optional painted art (station sprites, floor and wall textures). Missing files fall back to the vector art. Spec: `ART_SPEC.md` |

Balance knobs that are not in the SRD live in `src/engine/config.ts`; `src/engine/balance.test.ts` checks that passive, reckless, overbuilding and disciplined strategies still land where intended after any tuning.

## License

Copyright 2026 albanc80. Code and art are licensed under the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE).

The painted station, floor and wall art was generated with Google Gemini from the maintainer's prompts. Google's terms state it does not claim ownership of generated content and require no attribution. To the extent the maintainer holds rights in that art, it is licensed under Apache 2.0 like the code. AI-generated images may carry limited or no copyright protection in some jurisdictions.
