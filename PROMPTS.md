# Chronicles of Lineria — Phased AI Studio Prompts

Copy and paste these prompts into Google AI Studio **Build** mode **one phase at a time**. Always verify each phase works in the preview (and tests pass) before moving to the next phase.

---

## Standing Rules (Paste Once at the Start)

```text
Follow these standing rules for the entire session:
1. Follow GAME_SPEC.md exactly for every rule, formula, progression curve, campaign stage, summon pack, and UI screen.
2. NEVER edit, regenerate, rename, or "improve" src/data/cards.json, src/data/skills.json, or any PNG inside public/assets/cards/.
3. Use the exact TypeScript types from src/types/game.ts and the helpers exported by src/data/index.ts (CARDS, SKILLS, getCard, getSkill, cardImageUrl, CARD_BACK_URL, statsAtLevel, unlockedSkills).
4. Always render card face images with the CSS class `pixelated` so pixel art stays crisp.
5. Do NOT add Gemini/AI API calls, backend servers, databases, or API keys. Everything runs 100% client-side in the browser.
6. Keep the combat engine pure TypeScript inside src/engine/ with ZERO React or DOM imports.
7. Manage persistent game state with Zustand + localStorage persistence.
8. Style all screens and components with Tailwind CSS.
```

---

## Phase 0 — Kickoff

```text
Read GAME_SPEC.md, src/types/game.ts, and src/data/index.ts thoroughly. Do NOT replace the existing scaffold or modify any data/image files yet.
Reply with:
- A brief confirmation of the core rules (Hero Lv 0-10 cost cap = 10, every-turn CD tick, lane compaction, damage types physical/magic/pure, fatigue/empty-board loss, once-per-battle resurrection, deterministic mulberry32 RNG).
- A note confirming you will read card data from src/data/cards.json (100 cards) and images from /assets/cards/{id}.png.
- Any clarifying question only if something in GAME_SPEC.md is genuinely ambiguous; otherwise state you are ready for Phase 1.
```

**Acceptance check:**
- Agent confirms exact rules without altering any files.
- Preview still shows `Chronicles of Lineria — scaffold OK: 100 cards / 36 skills`.

---

## Phase 1 — Pure Combat Engine & Unit Tests

```text
Implement Phase 1: the pure, deterministic combat engine inside src/engine/ with zero React imports, plus comprehensive Vitest unit tests.

Create:
- src/engine/rng.ts — seeded mulberry32 PRNG returning next float/int and updated rngState (stored in BattleState).
- src/engine/heroProgression.ts — getMaxDeckCost(level), getMaxDeckSlots(level), getHeroMaxHp(level), getXpForNextLevel(level), applyXp(level, xp, gained) obeying GAME_SPEC.md §4 (Lv 0-10 cost cap strictly 10, cap at Lv 100).
- src/engine/stats.ts — card upgrade gold formula round(tierTotal * (L+1) / 55) per §5, duplicate sacrifice rule, and wrapper helpers using statsAtLevel / unlockedSkills from src/data/index.ts.
- src/engine/deckValidator.ts — validateDeck(heroLevel, cards, ownedCards, deckInstanceIds) enforcing cost cap and slot cap while allowing duplicate instances of the same card definition.
- src/engine/skillResolver.ts — all 36 skills in src/data/skills.json across PASSIVE, AURA, QUICK_STRIKE, ACTIVE, ON_NORMAL_ATTACK, ON_DAMAGED, and DESPERATION, honoring physical/magic/pure damage types, immunity, magic_shield, reflection, parry, dodge, shield, statuses (duration in owner turns, non-stacking), banish (Exile), backstab, silence, craze (only if survived), weaken (ATK floor 0), healing (capped at maxHp), faction guard aura removal (HP clamped >= 1), and once-per-battle resurrection (back to Waiting Zone, full HP, currentCD = waitTime).
- src/engine/battleEngine.ts — export createBattle(seed, playerConfig, enemyConfig) and stepTurn(state) implementing setup (player first, draw 2 each), every-turn CD tick (-1 on BOTH waiting zones), draw/hand-cap-5/fatigue (10% maxHp PURE), empty-board instant loss, mandatory deployment (optional deployment order param for manual mode), newly deployed cards acting same turn, lane compaction on exit, action phase slot 0..4, end-of-turn Burn/Poison tick & status decrement, and immediate Hero 0 HP defeat.
- src/data/campaignStages.ts — the exact 10 stages from GAME_SPEC.md §9.
- src/__tests__/battleEngine.test.ts — Vitest tests verifying:
  - Every rule in GAME_SPEC.md §12 (100 cards, 25/faction, 5/faction×star, fixed costs, e4_behemoth Lv10 HP = 2150, Lv 0/5/10 unlocks, Hero Lv 0-10 cost cap = 10, deck validator rejections).
  - Every-turn CD tick (CD 2 deploys on owner's next turn).
  - Lane compaction (shifting left and adjacency +/-1).
  - Damage types (physical vs parry/dodge, magic vs magic_shield/immunity/reflection, pure bypassing all except shield).
  - Once-per-battle resurrection (returns to Waiting Zone with full HP and reset CD, does not trigger twice).
  - Fatigue damage on empty deck draw and instant loss when Deck + Hand + Battlefield = 0.
  - Determinism: running the same seed twice yields identical BattleState and combat log.

Run `npm test` and fix any failures without modifying src/data/*.json or public/assets/cards/.
```

**Acceptance check:**
- `npm test` passes completely (both `data.test.ts` and `battleEngine.test.ts`).
- `npm run build` succeeds with zero TypeScript errors.
- No React imports anywhere under `src/engine/`.

---

## Phase 2 — Zustand Store, Navigation, Main Hub & War Deck Builder

```text
Implement Phase 2: persistent Zustand store, app navigation shell, reusable CardFace component, Main Hub, and War Deck Builder.

Create / update:
- src/store/useGameStore.ts — Zustand store persisted to localStorage with fresh-save starter state from GAME_SPEC.md §9:
  - Hero Lv 1 (maxDeckCost 10, maxDeckSlots 3, maxHp 1120), 600 Gold, 0 XP.
  - Starting 6 owned cards (all Lv 0): k1_squire, f1_scout, e1_goblin, a1_sprite, k2_cleric, a2_falconer.
  - Default War Deck: k1_squire + e1_goblin + a2_falconer (10/10 Cost, 3/3 Slots).
  - Actions for deck editing (validated), card upgrading (gold + duplicate sacrifice), pack summoning, campaign victory rewards, and resetting save.
- src/components/CardFace.tsx — supports `full` view (pixelated PNG from cardImageUrl, optional click-zoom modal with skill descriptions & stats), `hand` compact view (cost, name, CD hourglass overlay, ATK/HP, status icons), and `tile` battlefield view (live HP bar, ATK/HP, shield, status icons), plus CardBack helper using CARD_BACK_URL.
- src/screens/HubScreen.tsx — Hero badge, Level, XP bar, Max HP, Gold, War Deck Cost (used/maxCost) & Slots, and navigation cards to Campaign, War Deck, Card Forge, Summon Altar, and Battle Preview.
- src/screens/DeckBuilderScreen.tsx — Cost Meter + Slot Meter, Faction & Star filters, search, active War Deck strip, collection grid, and strict blocking of over-cost or over-slot additions with a clear inline reason tooltip.
- Update src/App.tsx with clean dark fantasy navigation bar + active screen routing (Campaign / Forge / Summon / Battle screens can show tidy stubs until Phases 3-4).

Do not touch src/data/cards.json, src/data/skills.json, or public/assets/cards/.
```

**Acceptance check:**
- Fresh load shows Hero Lv 1, 600 Gold, 6 owned cards, pre-built deck `10/10 Cost` and `3/3 Slots`.
- Trying to add a card that breaks cost or slot cap is blocked with a clear reason.
- Reloading the browser preserves state via `localStorage`.

---

## Phase 3 — Battle Arena Screen

```text
Implement Phase 3: the full interactive Battle Arena screen (src/screens/BattleScreen.tsx and src/components/BattleUnitTile.tsx).

Requirements per GAME_SPEC.md §9:
- Top: Enemy Hero portrait/crest, Level, HP bar, Deck count, Cemetery/Exile count, and Enemy Waiting Zone cards (showing live CD numbers and card backs/mini faces).
- Middle: Aligned 5-slot Enemy Battlefield vs. 5-slot Player Battlefield with lane guides, attack lunge/hit flash animations, shield badge, status-effect icons (Burn, Poison, Freeze, Trap, Silence, Paralysis), and floating combat numbers (-140, +90, DODGE!, etc.).
- Bottom: Player Waiting Zone (hand with CD timers), Player Hero HP bar, Deck/Cemetery/Exile counts, Manual/Auto deploy toggle, Next Turn button, Auto-Battle play/pause button, 1x / 2x Speed toggle, and a collapsible Combat Log panel.
- When a winner is declared, show a clean Victory / Defeat modal displaying awarded Gold & XP (and any level-ups gained) with buttons to return to Campaign/Hub or rematch.
- Wire a "Quick Skirmish" button from HubScreen (or Stage 1 from Campaign) so battles are immediately playable.
```

**Acceptance check:**
- Turn loop steps cleanly with live HP bars, CD ticks, lane compaction, and status badges.
- Auto-Battle runs to completion at 1x and 2x speed and stops cleanly at Hero 0 HP or empty board.
- Victory modal grants Gold/XP once and updates the persisted store.

---

## Phase 4 — Campaign Map, Card Forge & Summon Altar

```text
Implement Phase 4: the three remaining progression screens.

Create:
- src/screens/CampaignScreen.tsx — 10 progressive stages from src/data/campaignStages.ts showing stage number, name, enemy level, HP, cost/slot cap, enemy deck preview, Gold/XP rewards, cleared badge, and Launch Battle button.
- src/screens/CardForgeScreen.tsx — select any owned card to view full pixelated CardFace, current level, next-level stat preview (Lv N -> Lv N+1), locked Cost badge, Lv 5 & Lv 10 skill unlock milestones, Upgrade with Gold button (exact formula), and Sacrifice Duplicate button (only shown when the player owns another copy of the same card definition and not locked as the only deck copy — or remove from deck cleanly if sacrificed).
- src/screens/SummonScreen.tsx — Standard Pack (300 Gold: 1★ 70%, 2★ 25%, 3★ 5%) and Lineria Pack (1,500 Gold: 2★ 55%, 3★ 30%, 4★ 12%, 5★ 3%) with a card flip-reveal animation from CARD_BACK_URL to the newly pulled card face PNG.

Ensure all purchases deduct Gold safely and persist to localStorage.
```

**Acceptance check:**
- All 10 campaign stages launch into BattleScreen with exact enemy decks and award `150 × n` Gold and `120 × n²` XP.
- Card Forge upgrades stats without ever changing `cost`, unlocks Lv 5 / Lv 10 skills, and accepts duplicate sacrifices for +1 free level.
- Summon Altar plays a flip reveal and adds pulled cards to `ownedCards`.

---

## Phase 5 — Polish & Quality Pass

```text
Implement Phase 5: final polish and UX tightening without altering any game rules or data files.

Requirements:
- Smooth CSS transitions and hover zoom for cards, battle damage shake, and subtle rarity glow accents on 4★/5★ cards.
- Responsive layout that works cleanly on both desktop and smaller tablet/mobile viewports.
- Add a Settings drawer/modal with a "Reset Save Data" button (with confirmation prompt) and an optional Web Audio SFX toggle that defaults to OFF.
- Verify `npm test` and `npm run build` both pass with zero warnings/errors.
```

**Acceptance check:**
- Clean responsive layout, working Reset Save button, SFX muted by default.
- All unit tests pass and production build succeeds.

---

## If Something Breaks

```text
Run `npm test` and `npm run build`, show me every error or failing test verbatim, and fix the root cause with the smallest possible change. Do NOT modify src/data/cards.json, src/data/skills.json, or any PNG in public/assets/cards/.
```
