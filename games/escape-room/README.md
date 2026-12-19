# 🔒 LOCKED IN — 3D Multiplayer Escape Rooms

> A game by **[brodante](https://github.com/brodante)** · © 2026 brodante

A browser-based **3D escape room** for **1–12 players**. Share a room code
(optional password too), solve puzzles together, and get out before your patience
runs out. Pointer-lock mouse-look (move the mouse — no click-drag), hidden clues
(subtle crosshair feedback only), decoys that waste your time, and hints you can
pop for the whole team.

## Quick start

```bash
npm install
npm run build     # build the client into client/dist
npm start         # serve everything (client + WebSocket) on :3000
```

Open **http://localhost:3000**, create a room, share the code, and start.

During development you can run the client and server separately:

```bash
npm run dev       # Vite dev server on :5173 (proxies /health to :3000)
npm run server    # game server on :3000
```

## How to play

1. **Create** a room — pick a theme, optionally set a password. Or **Join** with
   a room code a friend shared.
2. The **host** presses *Start* when everyone's in.
3. Walk around with **WASD** (hold **Shift** to sneak), look with the **mouse**,
   press **E** (or click) on anything that highlights.
4. Solve every required puzzle in the stage. Some puzzles hand you **items** or
   **code fragments** that later puzzles need — read your notes.
5. When all seals are broken, the exit keypad unlocks. Type the exit code,
   walk through the door, repeat until you escape the building.
6. **Enter** opens chat · **Esc** opens the escape menu (settings, host hint).

### Hints

- In the escape menu the **host** can pop a hint on *everyone's* screen.
- If the room stalls for **5 minutes** with no progress, the server auto-hints
  (first unsolved puzzle gets a nudge).

## Themes & stages

| Room | Theme | Stages | Difficulty arc |
|------|-------|--------|----------------|
| 🏥 **Ward 7** | Escape the Hospital | 5: patient room → corridor → floor → stairs/lift → basement records | easy → medium |
| 🏢 **Overtime** | Escape the Office | 5: cubicle → meeting room → open floor → server room → security | easy → hard |
| 🧪 **Containment** | Escape the Lab | 6: storage → specimen hall → robotics → BSL-4 → cryogenics → reactor | medium → hard |
| 🕹️ **Last Token** | Escape the Gaming Café | 4: counter → main floor → lounge → back office | easy → medium |

Every stage has **5–7 required puzzles** plus decoys and extra inspectable
props that are *not* part of the solution. Clues are hidden — no floating dots
or markers; you get a subtle crosshair change when something is interactive.

## Tests

```bash
npm run validate   # content sanity: unique ids/answers, solvable pipes, exit codes
npm run smoke      # bot plays the full Hospital room to victory over WebSocket
npm run smoke2     # all four themes + password/hint/decoy edge cases
npm test           # everything above
```

## Project layout

```
games/escape-room/
├── client/            # Vite + Three.js front end
│   ├── index.html     # all screens & HUD
│   └── src/
│       ├── main.js    # boot, game loop, input → world/net glue
│       ├── world.js   # procedural room meshes, lights, colliders, raycast targets
│       ├── props.js   # ~130 prop builders (furniture, machines, wall items)
│       ├── controls.js# pointer-lock look + WASD + AABB collision
│       ├── puzzles.js # modal widgets for every puzzle type
│       ├── players.js # other players' capsules & nametags
│       ├── hud.js     # stage bar, fragments, inventory, chat, hints, toasts
│       ├── menu.js    # menu/lobby/escape/victory screens, settings
│       ├── audio.js   # WebAudio synth SFX & ambience (no asset files)
│       └── settings.js# sensitivity / invert / FOV / volume (localStorage)
├── shared/            # single source of truth for client AND server
│   ├── index.js       # theme registry, answer checking, exit/hint logic
│   ├── pipeLogic.js   # pipe-puzzle solvability (used to author & verify grids)
│   └── content/       # hospital.js office.js lab.js cafe.js — 20 stages
├── server/index.js    # WebSocket game server + static hosting
└── scripts/           # validate-content, smoke bots
```

The **server validates every answer** using the same shared module the client
uses, so nothing is trusted from the browser. Rooms hold up to 12 players;
inventory persists for the room, fragment slots reset each stage.

### Protocol (summary)

Client → server: `create`, `join`, `start`, `restart`, `leave`, `move`,
`solve`, `solveExit`, `reachedExit`, `hint`, `chat`.
Server → client: `created`, `joined`, `room`, `playerJoin`, `playerLeave`,
`host`, `game`, `stage`, `solved`, `solveFail`, `exitReady`, `exitOpen`,
`exitFail`, `playerExit`, `hint`, `chat`, `victory`, `move`, `error`.

## Credits

- **Design, code & content:** [brodante](https://github.com/brodante) — © 2026 brodante
- **Three.js** (MIT) · **ws** (MIT) · **Vite** (MIT)
