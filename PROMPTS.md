# Chronicles of Lineria — AI Studio Standing Rules & Prompt Reference

> **Status Note:** The core game foundation (Phases 0–5 below: pure combat engine, 100 WebP pixel-art cards, 43 skills, 10-stage Campaign, War Deck Builder, Card Forge, Summon Altar, Welcome Screen, and Medieval Soundtrack) plus **Roadmap Phase 1 (Battle Readability)** and **Roadmap Phase 4A (Thief Hunt)** are **COMPLETE**.
>
> For all upcoming feature expansions (**Runes**, **Card Evolution & Shards**, **Demon Invasion**, **Elemental Towers**, **Warden's Trial**), use **[FEATURE_ROADMAP.md](FEATURE_ROADMAP.md)** together with the updated **Standing Rules** below.

---

## Standing Rules (Paste into AI Studio When Implementing New Features)

```text
Follow these standing rules for the entire session:
1. Treat GAME_SPEC.md and FEATURE_ROADMAP.md as the authoritative source of truth for every combat rule, progression curve, economy invariant, and UI requirement.
2. Do NOT overwrite or corrupt existing card definitions in src/data/cards.json (100 cards), skill definitions in src/data/skills.json (43 skills), or existing WebP sprites in public/assets/cards/*.webp unless a phase explicitly specifies an additive schema extension.
3. Resolve all static asset URLs through import.meta.env.BASE_URL helpers (cardImageUrl, CARD_BACK_URL, THIEF_IMAGE_URL, bgMusic) and always render pixel art with the CSS class `pixelated`.
4. Do NOT add Gemini/AI API calls, backend servers, external databases, or API keys. Everything runs 100% client-side in the browser.
5. Keep src/engine/ 100% pure TypeScript: ZERO React/DOM imports, ZERO Math.random(), and ZERO Date.now(). Route all battle randomness through src/engine/rng.ts (mulberry32) stored in BattleState.rngState so stepTurn and runBattleToEnd always match bit-for-bit.
6. Preserve player saves in src/store/useGameStore.ts: whenever persisted state changes, increment Zustand `persist` `version` (currently version: 4), update `migrateGameState()` with safe defaults, and add a migration unit test.
7. Maintain the no-infinite-gold invariant: expected salvage value of every summon pack must remain strictly below its pack cost.
8. Ensure every new modal and screen works cleanly down to 375px mobile viewport width, and verify both `npm test` and `npm run build` pass before finishing.
```

---

## Next Feature Prompt Template (`FEATURE_ROADMAP.md`)

```text
Read FEATURE_ROADMAP.md and GAME_SPEC.md carefully.
Implement Phase 2 (Runes) only, strictly following all Ground Rules in FEATURE_ROADMAP.md:
- Keep src/engine/ pure and deterministic (mulberry32 rngState, full parity with runBattleToEnd).
- Bump Zustand persist version from 4 to 5 in src/store/useGameStore.ts and extend migrateGameState so existing v1/v2/v3/v4 saves load seamlessly.
- Ensure all UI additions work at 375px width.
- Add Vitest unit tests covering trigger conditions, non-triggers, charge exhaustion, and save migration, and update GAME_SPEC.md.
Run `npm test` and `npm run build` and summarize what changed.
```

---

## Debugging / Regression Recovery Prompt

```text
Run `npm test` and `npm run build`, show every failing test or TypeScript error verbatim, and fix the root cause with the smallest, safest change without breaking existing save migrations or deterministic battle replay.
```

---

## Historical Archive — Initial Build Phases (Completed)

1. **Phase 0–1 (Pure Combat Engine & Data Tests):** Seeded `mulberry32` PRNG, Hero progression (`Lv 0–100`), fixed-cost card upgrade & salvage math, 5-lane combat loop with every-turn CD ticks, lane compaction, `PHYSICAL`/`MAGIC`/`PURE` mitigation, 43 skills, `5★` Legendary Resolve (`50%` control resistance), and Turn-12 scaling flat Fatigue.
2. **Phase 2–4 (Core Progression Screens):** Persisted Zustand store, Welcome Screen, Main Hub, War Deck Builder, 5-lane Battle Arena, 10-Stage Campaign, Card Forge (Gold + Duplicate fusion + Salvage), Summon Altar (Standard `50G` & Lineria `600G` with 10/25-pull pity), and Codex Collection.
3. **Phase 5 + Post-Launch Upgrades (Completed):** WebP card asset optimization (`101` WebP sprites), 5-track medieval background music rotation + Web Audio SFX (`persist` `version: 3`), **Roadmap Phase 1** (Live Unit/Aura/Status inspection, Pre-Battle Matchup Preview, Skip-to-Result, DOT-attributed MVP Battle Summary), and **Roadmap Phase 4A** (Thief Hunt risk/reward encounters).
