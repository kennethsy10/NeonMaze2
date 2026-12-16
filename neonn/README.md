# NEON MAZE: Cyber Pac-Protocol

A React, TypeScript and Canvas arcade game with account-based local saves.

## Run

```sh
npm install
npm run dev
```

`npm run build` creates the production site in `dist/`.

## Progress And Rankings

- A Runner ID keeps its coins, purchases, equipped character, XP rank, best score, unlocked levels and selected level after sign-out.
- Earnings are checkpointed during play and when pausing, exiting, hiding the page or signing out. Cumulative run receipts prevent double-crediting the same checkpoint or result.
- Leaving a run keeps its earned rewards but restarts that maze on the next attempt. Clearing a level unlocks the next number without a five-level limit.
- Existing accounts are migrated automatically. Previously purchased vehicles are refunded once because the Garage has been removed.
- Player rankings compare best scores across the accounts registered in this browser and show each player's current campaign level. XP rank is displayed separately.
- This is browser-local storage, not a backend or a global leaderboard. Clearing site data or using another browser/device does not transfer progress. Use a non-sensitive password for this local arcade account system.
- If storage is blocked or full, the game shows a warning and prevents sign-out until the latest progress can be written.

## Endless Levels

Each numbered level has a deterministic, connected maze with different pathways. Replaying a level keeps its layout learnable. Five visual environments rotate with increasing hunter pressure and rewards.

Boss encounters occur at levels 10, 20, 30, 40 and every subsequent multiple of 10. Glitch Overlord, Reactor Hydra and Void Reaper rotate through aimed, fan and radial attacks, with increasing health and pressure. Power capsules recharge during these fights so the core always remains defeatable.

## Controls

WASD / arrows / swipe / D-pad steer; Space or Shift dashes; F or J attacks; Escape or P pauses; M toggles sound. The pause menu includes Save & Exit and Save & Sign Out.

### Pusher"r

The only weapon is the non-lethal Pusher"r. F, J, clicking the maze, or the mobile attack button sends a forward pressure wave. It pushes ghosts away along open corridors without defeating them or awarding chomp rewards. Recoil stops at walls or blocked routes. Overdrive chomping and exposed boss cores still follow their existing rules.

Open Armory to upgrade from level 1 to 5: push distance increases from 2 to 6 tiles. Upgrade prices are 200, 350, 600 and 800 coins. Upgrades persist with the Runner ID. Existing weapon purchases are converted into equivalent upgrade credit once, with leftover credit returned to the wallet.

## Verify

```sh
npx tsx tests/maze.test.ts
npx tsx tests/progress.test.ts
npx tsx tests/pusher.test.ts
npx playwright install chromium
```

With the development server running:

```sh
node tests/browser.cjs
node tests/engine.browser.cjs
node tests/touch.browser.cjs
node tests/pusher.browser.cjs
```

Browser checks use `http://localhost:5180` by default (`npm run dev -- --port 5180`). Override it with `TEST_URL`. The tests create isolated browser accounts; they do not modify your normal browser's profile. Screenshots are written to `tests/.screens/`.

For the built site, start `npm run preview -- --port 4187` and run `node tests/production.browser.cjs`.