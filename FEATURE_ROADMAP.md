# Chronicles of Lineria: Feature Roadmap for AI Studio

## How to use this file (for the developer)

Upload or sync this repository into AI Studio, then send **one phase at a time**:

> Read FEATURE_ROADMAP.md and GAME_SPEC.md. Implement Phase N only, following the Ground Rules. Stop when its "Done when" list passes and tell me what changed.

After each phase, play it, run `npm test` and `npm run build`, and commit to GitHub before starting the next.

## Current Implementation Status

- **Phase 1 (Battle readability):** `COMPLETED`
- **Phase 2 (Runes):** `PENDING`
- **Phase 3 (Card evolution and shards):** `PENDING`
- **Phase 4A (Thief Hunt):** `COMPLETED`
- **Phase 4B–4D (Demon Invasion, Elemental Towers, Warden's Trial):** `PENDING`
- **Phase 5 (Reasons to come back):** `PENDING`
- **Phase 6 (Polish & PWA):** `PENDING`
- **Friend PvP (`P2P` — 3-Stage Serverless Blitz & 3-Zone Manual Arena):** `COMPLETED`

## Ground Rules (for the AI, apply to every phase)

1. Read the existing code before editing. Extend it; do not rewrite or restyle working screens.
2. The game stays 100% client-side. No backend, accounts, real money, or API keys.
3. `src/engine/` stays pure: no React, no `Math.random`, no `Date.now`. Use `rng.ts` and keep `rngState` in `BattleState`.
4. The same seed, decks, runes and deploy choices must always produce the same battle.
5. Saves must survive. Each time the saved shape changes, raise `persist` `version` (currently **`version: 4`** in `src/store/useGameStore.ts`, so the next schema change uses **`version: 5`**), extend `migrateGameState` with defaults, and add a migration test.
6. Keep `BattleScreen` keyed by battle, so state never carries from one fight to the next. Rewards are paid exactly once.
7. No infinite gold: the average salvage value of a pack must stay below its price. Keep a test for this.
8. New names, art and text must be original to Lineria. Borrow mechanics only.
9. Put new content in data files (`src/data/`), not inside components.
10. Keep all existing tests passing, add tests for each new rule, and update `GAME_SPEC.md`.
11. Every new screen must work at 375 px width.

---

## Phase 1: Battle readability `[COMPLETED]`

- Inspecting a unit in battle shows **current** HP, ATK, shield, statuses with turns left, and active auras.
- Status icons on battlefield tiles, with a tap-to-read explanation.
- Before a fight, show the enemy deck and the player's deck side by side.
- A post-battle summary: damage per card (including Burn/Poison DOT attribution), healing, and the top card (MVP).
- "Skip to result" button that runs the engine to the end.

**Done when:** skipping gives the same winner and log as stepping through with the same seed.

## Phase 2: Runes (inspired by Lies of Astaroth)

Runes are equipped to the deck, not to a card. Each triggers on its own when its condition is true, and has limited charges per battle.

- Add `src/data/runes.json`: `id`, `name`, `element` (fire, water, air, earth), `condition`, `effect`, `value`, `charges`.
- Rune slots unlock at Hero Lv 6, 20, 30 and 40.
- Check runes at the start of the owner's turn, in slot order.
- Start with 8 runes, for example:

| Rune | Condition | Effect | Charges |
|---|---|---|---|
| Ember | Enemy has 3+ units on the field | 60 magic damage to all enemy units | 3 |
| Tide | Own Hero below 50% HP | Heal Hero 10% of max HP | 2 |
| Gale | 2+ Air cards waiting | Reduce their CD by 1 | 2 |
| Bulwark | 2+ Earth units on the field | 120 shield to each of them | 3 |

- Give enemies in stages 6 to 10 runes too.
- Show remaining charges in battle and write every trigger to the log.

**Done when:** each rune has a test for triggering, not triggering, and running out of charges.

## Phase 3: Card evolution and shards

- A Lv 10 card can **evolve** by using one duplicate plus Gold. Its level cap becomes 15.
- On evolving, the player picks 1 of 3 extra skills suited to the card's faction. It unlocks at once.
- Evolved cards cost 2 more deck points.
- Salvaging also gives **shards** of that star tier. Shards craft a card the player chooses.
- Note: the cap of 10 is repeated in `data/index.ts`, `createBattleUnit` and `stats.ts`. Replace these with one shared per-card limit. Rework the upgrade cost formula, which assumes 10 levels, without changing Lv 0 to 10 prices.

**Done when:** old saves load unchanged, and an evolved card's stats, cost and fourth skill work in battle.

## Phase 4: New ways to play

Build these one at a time.

**A. Thief hunt `[COMPLETED]`.** After each campaign win, a 20% chance (guaranteed on the 5th win without one) reveals a Thief popup (`public/assets/thief.png`) showing tier (Rookie -25%..-15% 45%, Veteran -15%..-5% 45%, Elite -5%..+5% 10%), scaled deck mirroring the player's card stars/costs/levels, and risk. Letting him go or closing the app costs nothing. Choosing "Catch him" takes 200 Gold immediately (or all Gold if less); winning returns the Gold and awards 1 card (50/25/15/7/3, Elite 20/30/30/14/6; 4★+ pity after 11 non-4★+ wins). Losing, retreating, or leaving forfeits the Gold with no rematch. Thief wins do not clear a stage or spawn another Thief. Only the two pity counters are saved.

**B. Demon Invasion (solo).** One huge boss per day, chosen from the date. 3 attempts of up to 20 turns each. Total damage fills reward tiers that can each be claimed once per day.

**C. Elemental Towers.** Four towers of 20 floors. Each restricts or boosts a faction. First clears only give rewards. Generate floors from a seed so they are stable.

**D. Warden's Trial (draft run).** Pick 10 cards, one from each set of 3, then fight until 3 losses. Drafted cards are temporary. Entry costs Gold, and rewards rise with wins.

Daily features use the device clock. Players can cheat by changing it, which is acceptable for an offline game.

**Done when:** closing and reopening the app cannot duplicate a reward or restore a used attempt.

## Phase 5: Reasons to come back

- 3 daily quests (for example, "Win 2 battles with 3 Forest cards").
- A 7-day login calendar.
- Achievements with one-time rewards.
- A collection book with a reward for completing each faction and star tier.
- A short story line before and after each campaign stage.
- A Hard mode for the 10 stages, unlocked after Stage 10.

## Phase 6: Polish

- A first-time tutorial that teaches waiting time, lanes, cost and auras.
- 3 saved deck presets, deck filters, and an "auto-build" button that respects cost and slot limits.
- Card reveal animation for packs, with rates and pity counters shown.
- Save export and import as a file, with validation before overwriting.
- Installable offline app (PWA).

## Friend PvP (`P2P`) `[COMPLETED]`

Serverless 1v1 WebRTC (`trystero`) Friend Duel mode running alongside Solo Campaign (`P2C`) without touching `chronicles-of-lineria-save-v1`: Wait Lounge (6-character room codes, single-opponent peer lock, game version check, `?pvp=CODE` invite link, `mailto:` invite, Host-selectable Starting Gold `0–5,000` & Campaign Tokens `10–100` dropdowns, Solo Practice vs. AI Blitz), Stage 1 5-Minute Blitz Prep (`usePvpBlitzStore`, default `1,000` Gold, `20` Campaign Battle Tokens, `0`-token Thief Hunts), Stage 2 1-Minute War Council Lock-In (strict rival loadout validation + 4 Tactical Powerups), and Stage 3 deterministic 3-Zone Manual Arena (`src/engine/pvpEngine.ts`, numbered turn ACK/resend + hash verification, 60s rival disconnect handling).

## Later, only if wanted

Ranked clans and global leaderboards need a server and anti-cheat. Treat them as a separate project.
