# Chronicles of Lineria — AI Studio Standing Rules & Prompt Reference

> **Status Note:** The core game foundation (pure combat engine, 100 WebP pixel-art cards, 43 skills, 10-stage Campaign, War Deck Builder, Card Forge, Summon Altar, Welcome Screen, Medieval Soundtrack, Battle Readability, Thief Hunt, Friend PvP, and Free Duel) is **COMPLETE**.

---

## Standing Rules (Paste into AI Studio When Implementing New Features)

```text
Follow these standing rules for the entire session:
1. Treat GAME_SPEC.md as the authoritative source of truth for every combat rule, progression curve, economy invariant, and UI requirement.
2. Do NOT overwrite or corrupt existing card definitions in src/data/cards.json (100 cards), skill definitions in src/data/skills.json (43 skills), or existing WebP sprites in public/assets/cards/*.webp unless explicitly requested.
3. Resolve all static asset URLs through import.meta.env.BASE_URL helpers (cardImageUrl, CARD_BACK_URL, THIEF_IMAGE_URL, bgMusic).
4. Do NOT add Gemini/AI API calls, backend servers, external databases, or API keys. Everything runs 100% client-side in the browser.
5. Keep src/engine/ 100% pure TypeScript: ZERO React/DOM imports, ZERO Math.random(), and ZERO Date.now(). Route all battle randomness through src/engine/rng.ts (mulberry32) stored in BattleState.rngState so stepTurn and runBattleToEnd always match bit-for-bit.
6. Preserve player saves in src/store/useGameStore.ts: whenever persisted state changes, increment Zustand `persist` `version` (currently version: 4), update `migrateGameState()` with safe defaults, and add a migration unit test.
7. Maintain the no-infinite-gold invariant: expected salvage value of every summon pack must remain strictly below its pack cost.
8. Ensure every new modal and screen works cleanly down to 375px mobile viewport width without crushing cards below readable size, and verify both `npm test` and `npm run build` pass before finishing.
```

---

## Feature Prompt Template

```text
Read GAME_SPEC.md carefully and implement the requested change cleanly:
- Keep src/engine/ pure and deterministic (mulberry32 rngState, full parity with runBattleToEnd).
- If persisted state changes, bump Zustand persist version in src/store/useGameStore.ts and extend migrateGameState.
- Ensure all UI additions work cleanly at 375px width and keep cards readable without aggressive downscaling.
- Add Vitest unit tests covering the new behavior and update GAME_SPEC.md.
Run `npm test` and `npm run build` and summarize what changed.
```

---

## Debugging / Regression Recovery Prompt

```text
Run `npm test` and `npm run build`, show every failing test or TypeScript error verbatim, and fix the root cause with the smallest, safest change without breaking existing save migrations or deterministic battle replay.
```
