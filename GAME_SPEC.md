# Chronicles of Lineria — Complete Game Design & Technical Specification

> **Purpose:** Authoritative design and engineering specification for **Chronicles of Lineria**, a 100% client-side browser tactical lane card-battler. All 100 card definitions live in [src/data/cards.json](src/data/cards.json) and all 43 skill definitions live in [src/data/skills.json](src/data/skills.json).

---

## 1. Architecture & Pinned Tech Stack

- **Framework:** React `18.3` + TypeScript `5.6` + Vite `5.4` (`base: './'` for root and subpath static hosting)
- **Styling:** Tailwind CSS `3.4` + custom CSS keyframes for combat lunges, damage shake, rarity glows, and low-HP warnings
- **Typography:** Google Fonts `Cinzel` (dark-fantasy display headings) and `Press Start 2P` (crisp pixel card typography and cooldown overlays)
- **State & Persistence:** Zustand `4.5` with `persist` middleware (`localStorage` key `chronicles-of-lineria-save-v1`, currently schema **`version: 4`** with headless `safeStorage` fallback and non-destructive `migrateGameState` support)
- **Visual & Audio Assets (`public/assets/`, resolved via `import.meta.env.BASE_URL`):**
  - `public/assets/cards/{cardId}.webp` (`100` composed `480×672` pixel-art card faces) + `public/assets/cards/_back.webp`
  - `public/assets/thief.png` (Thief Hunt encounter portrait)
  - `public/assets/music/bgmusic01.mp3`–`bgmusic05.mp3` (medieval soundtrack controller in `src/utils/bgMusic.ts`) + 28-cue procedural Web Audio RPG synthesizer (`src/utils/sfx.ts`, layered oscillators + filtered noise buffers + staggered `playBattleTurnSfx` choreography)
- **Pure Engine Boundary:** Everything under `src/engine/` is pure TypeScript with **zero** React/DOM imports, **zero** `Math.random()`, and **zero** `Date.now()`. All combat randomness flows through seeded `mulberry32` (`src/engine/rng.ts`).
- **Testing:** Vitest `2.1` (`src/__tests__/`) covering card/skill data bounds, combat determinism, skill resolution, Thief Hunt math, audio rotation, and save migrations.

---

## 2. Core Game Rules & Combat Loop

The battle system is a deterministic lane-based tactical card duel where positioning, Waiting Time (`CD`), aura synergies, and triggered skills decide the match.

### Battle Zones (Per Player)
1. **Deck:** Shuffled War Deck cards waiting to be drawn.
2. **Waiting Zone (Hand):** Drawn cards wait here while their **Wait Time (`currentCD`)** counts down (maximum `5` cards).
3. **Battlefield (Active Lanes):** Up to **5 aligned lane slots** (`Slot 0` to `Slot 4`, left to right). Newly deployed cards fill the leftmost open slot.
4. **Cemetery (Graveyard):** Defeated cards (`currentHp <= 0`) move here unless resurrected or exiled.
5. **Exile:** Permanently removed cards (slain by a normal attack with `banish`) that cannot resurrect for the remainder of the battle.

### Match Setup
- **Player acts first** on Turn 1.
- Before Turn 1 begins, both decks are shuffled using the battle's seed (`mulberry32`) and each side **draws 2 cards** into their Waiting Zone at each card's base `waitTime`.
- `rngState` is stored inside `BattleState` so stepping turn-by-turn and clicking **Skip to Result** (`runBattleToEnd`) always yield the exact same outcome, turn count, combat stats, and log.

### Lane Compaction & Adjacency
- Whenever any unit leaves the Battlefield (death, Exile, or Resurrection back to Waiting Zone), **all remaining allied units to its right immediately shift left** to close the gap (`Array.splice` compaction).
- **"Adjacent"** means `slot - 1` and `slot + 1` on the same side of the Battlefield at the moment the effect resolves.
- **Newly deployed units DO act** during the Battlefield Action Phase of the turn they deploy.
- During the Action Phase, acted unit `instanceId`s are tracked so mid-phase lane compaction never causes a unit to be skipped or act twice.

### Turn Structure (Alternating Turns)
Each turn executes for `state.activePlayer` in this exact 6-step sequence:

1. **Cooldown Tick Phase:** At the start of **every turn** (both Player turns and Enemy turns), every card in **both** players' Waiting Zones reduces `currentCD` by `1` (floored at `0`).
   - A card drawn with `CD = 2` reaches `0` and deploys on its owner's next turn (`CD = 4` in 2 owner turns; `CD = 6` in 3 owner turns).
2. **Draw & Fatigue Phase:**
   - **Empty-Board Check:** If the active player has `0` total cards remaining across **Deck + Waiting Zone + Battlefield**, that Hero **immediately loses**.
   - **Full Hand Check:** If the active player's Waiting Zone already holds `5` cards, the draw is skipped.
   - **Normal Draw:** Otherwise, if the active player's Deck is non-empty, draw the top card into the Waiting Zone with `currentCD = waitTime`.
   - **Empty-Deck & Turn-12 Fatigue Rule:** If the active player's Deck is empty when a draw is due (`hand.length < 5`):
     - On **Turns `1–11`** (`turn < 12`), the draw is simply skipped with `0` fatigue damage.
     - Starting **Turn `12+`** (`turn >= 12`), the active Hero suffers **scaling flat `PURE` Fatigue damage** equal to `150 + (fatigueTurns × 50)` (`150`, `200`, `250`, ...), incrementing that player's `fatigueTurns` counter by `1`.
3. **Deployment Phase:**
   - All cards in the active player's Waiting Zone with `currentCD === 0` **must** deploy into open Battlefield slots (`max 5`).
   - If the Battlefield is full (`5/5`), remaining ready cards stay in the Waiting Zone at `currentCD === 0` until a slot opens.
   - **Auto vs. Manual Order:** In Auto Mode, ready cards deploy left-to-right in hand order; in Manual Mode, the player prioritizes ready cards via `deploymentOrder`.
   - Upon entering a slot, faction `*_power`, `battle_hymn`, and `*_guard` auras synchronize first, and then the unit's **`QUICK_STRIKE`** skills fire immediately once (`quickStrikeFired = true`), followed by death resolution.
4. **Battlefield Action Phase (Left-to-Right, `Slot 0` → `Slot 4`):**
   For each living active-side unit that has not yet acted this turn:
   - If **Frozen** or **Trapped**, skip both Step A and Step B.
   - **Step A (`ACTIVE` Skills):** Unless **Silenced**, fire all unlocked `ACTIVE` skills in unlock order (`Lv 0` → `Lv 5` → `Lv 10`).
   - **Step B (Normal Attack):** Unless **Paralyzed**:
     - If an opposing enemy unit occupies the **same lane index**, resolve a Normal Attack using the **7-Step Normal Attack Resolution Order** below.
     - If the **opposing lane slot is empty**, strike the **opposing Hero directly** for `currentAtk` `PHYSICAL` damage (healing self via `bloodsucker` if unlocked).
5. **End-of-Turn Status & Death Resolution:**
   - On every unit belonging to the **active player**:
     - Tick **Burn** (`burnDamage`, `50` from Fireball or `60` from Meteor Storm, as `PURE` damage credited to `burnSourceId`) and **Poison** (`40` `PURE` damage credited to `poisonSourceId`), resolving deaths after each tick.
     - Decrement all status durations (`burn`, `poison`, `frozen`, `trapped`, `paralyzed`, `silenced`) on surviving active-player units by `1` and clear expired keys (plus `burnDamage`, `burnSourceId`, `poisonSourceId`).
6. **Victory / Defeat Check & Turn Handoff:**
   - Whenever either Hero's `currentHp` reaches `0` at any point in a turn, `winner` is set immediately and no further combat actions execute.
   - Otherwise, `turn` increments by `1` and `activePlayer` switches to the opponent.

### Damage Types & Mitigation Rules
- **`PHYSICAL`:** Normal attacks, `cleave` adjacent splash, and `counterattack`.
  - Can be evaded by `dodge` (`X%` chance) and reduced flatly by `parry` (`min 0`).
  - Absorbed by temporary `shield` before reducing `currentHp`.
- **`MAGIC`:** `fireball`, `lightning_chain`, `iceball`, `poison_cloud` (initial hit), `meteor_storm`, `chain_tempest`, `desp_blast`, and `reflection`.
  - Completely negated (`0` damage) by `immunity`.
  - Capped per hit at `X` by `magic_shield` (`dmg = min(dmg, X)`).
  - Absorbed by `shield`.
  - Triggers `reflection` on the defender if `hpDamage > 0` (reflected magic has `isReflection: true` so two reflectors never infinite-loop).
- **`PURE`:** `snipe`, `curse`, `puncture`, `backstab` bonus damage, **Burn** ticks, **Poison** ticks, and **Fatigue**.
  - Ignores `dodge`, `parry`, `magic_shield`, `immunity`, and `reflection`.
  - Unit `PURE` damage is still absorbed by temporary `shield` (including `backstab` bonus damage); Hero `PURE` damage (`curse`, `puncture`, `fatigue`) hits Hero HP directly.

### 7-Step Normal Attack Resolution Order
When `attacker` attacks opposing `defender` in `slotIndex`:
1. **Dodge Roll (`PHYSICAL`):** Roll defender's `dodge` (`X%`). On evade, log `DODGE!` and end the normal attack.
2. **Parry Reduction (`PHYSICAL`):** `dmg = max(0, attacker.currentAtk - defender.parry)`.
3. **Shield Absorption:** `defender.shield` absorbs up to `dmg`; remainder becomes `hpDamage`.
4. **Apply HP Damage:** Reduce `defender.currentHp` by `hpDamage` (deferring defender `ON_DAMAGED` reactions until Step 6). Record `hpDamage` in `state.stats`.
5. **Attacker `ON_NORMAL_ATTACK` Effects:**
   - `backstab`: If `defender` was at **full HP** (`currentHp === maxHp`) before Step 1 and `defender.currentHp > 0`, deal `+X` `PURE` damage (absorbed by any remaining `shield`), adding actual HP lost to `totalHpDmg`.
   - `bloodsucker`: If `totalHpDmg > 0`, heal `attacker` for `round(totalHpDmg × X / 100)` (capped at `maxHp`).
   - `puncture`: If `totalHpDmg > 0`, deal `round(totalHpDmg × X / 100)` `PURE` damage directly to the enemy Hero.
   - `weaken`: If `totalHpDmg > 0` and `defender.currentHp > 0`, subtract `X` from `defender.atkModifier` (`currentAtk` floored at `0`).
   - `cleave`: If `totalHpDmg > 0`, deal `round(totalHpDmg × X / 100)` `PHYSICAL` splash damage to living enemies in `slotIndex - 1` and `slotIndex + 1` (each subject to its own Dodge, Parry, Shield, and immediate Craze).
6. **Defender `ON_DAMAGED` Effects (when `totalHpDmg > 0`):**
   - `counterattack`: If `attacker.currentHp > 0` and match has no winner yet, deal `X` `PHYSICAL` damage back to `attacker` (subject to attacker's Dodge, Parry, and Shield).
   - `craze`: If `defender.currentHp > 0` (survived), permanently add `+X` to `defender.atkModifier`.
7. **Banish Check & Death Resolution:**
   - If `defender.currentHp <= 0` and `attacker` has `banish`, mark `defender.instanceId` for **Exile**.
   - Run `resolveDeaths`: compact lanes, remove auras of fallen units, trigger `DESPERATION` skills (`desp_blast`, `resurrection`), and route non-resurrected units to **Exile** or **Cemetery**.

### Status Effects, Legendary Resolve & Aura Rules
- **Status Durations (in afflicted unit owner's turns):**
  - `frozen` (`1t`) / `trapped` (`1t`): Skips both `ACTIVE` skills and Normal Attack.
  - `paralyzed` (`1t`): Skips Normal Attack only (`ACTIVE` skills still fire).
  - `silenced` (`1t`): Blocks `ACTIVE` skills only (Normal Attack still fires).
  - `burn` (`2t`): Deals `50` (`fireball`) or `60` (`meteor_storm`) `PURE` damage at end of each owner turn.
  - `poison` (`2t`): Deals `40` `PURE` damage at end of each owner turn.
- **Non-Stacking & Refresh Rule:** Reapplying an existing status sets `duration = max(prevDuration, newDuration)`. For `burn`, `burnDamage` keeps `max(prevBurnDamage, incomingBurnDamage)` and updates `burnSourceId` when upgrading or refreshing.
- **`immunity` (Arcane Immunity):** Passively blocks all `MAGIC` damage and all 6 negative statuses (`burn`, `poison`, `frozen`, `trapped`, `paralyzed`, `silenced`). Restricted exclusively to `4★`/`5★` Lv 10 capstones.
- **Legendary Resolve (Built-in `5★` Passive):** Every `5★` card automatically has a **`50%` chance** (rolled via seeded PRNG) to resist incoming control statuses (`frozen`, `trapped`, `paralyzed`, `silenced`), logging `RESOLVE!`. (Does not block `burn` or `poison` DOTs unless the card also has `immunity`.)
- **Auras (`*_power`, `battle_hymn`, `*_guard`):**
  - `*_power` buffs same-faction allies' ATK by `+X`; `battle_hymn` buffs **all** other allied units' ATK regardless of faction by `+X`.
  - `*_guard` increases same-faction allies' `maxHp` and `currentHp` by `+X` while alive. When the guard provider dies, bonus `maxHp` is removed and surviving allies' `currentHp` is clamped to `[1, newMaxHp]` — losing an aura **never** kills a living ally.
- **`resurrection`:**
  - Blocked completely if the unit was slain by `banish` (sent straight to Exile) or if the owner's Waiting Zone is full (`5/5`).
  - Otherwise rolls `X%` **at most once per card per battle** (`resurrected = true`). On success, resets `currentHp` and `maxHp` to level stats (preserving `statMultiplier` for scaled Thief Hunt units), clears modifiers/shield/statuses, resets `quickStrikeFired = false` and `currentCD = waitTime`, and returns to the Waiting Zone.

---

## 3. Factions (4 Elemental Orders)

| Faction | Identity & Playstyle | Primary Color Palette | Signature Mechanics |
| :--- | :--- | :--- | :--- |
| **Kingdom** | Noble knights, clerics, paladins, and seraphs; shields, mass healing, purification, and disciplined defense. | Royal Gold (`#D4AF37`), Ivory (`#F8F4E6`), Navy (`#1B2A4A`) | Parry, Healing, Prayer, Mass Heal, Purify, Aegis Shield, Divine Aegis, Magic Shield, Reflection, Silence, Cleave, Kingdom Power/Guard, Immunity |
| **Forest** | Ancient treants, elven snipers, and druids; regeneration, AoE poison, cross-faction hymns, evasion, and rebirth. | Emerald (`#2E8B57`), Moss (`#1B4332`), Amber (`#E9C46A`) | Regeneration, Dodge, Snipe, Toxic Cloud, Battle Hymn, Purify, Mass Heal, Weaken, Bloodsucker, Resurrection, Forest Power/Guard |
| **Earth** | Stone golems, magma behemoths, and obsidian titans; huge HP pools, thorns, rage scaling, cleaves, and exile. | Terracotta (`#B5651D`), Obsidian (`#2C2623`), Ochre (`#D9A05B`) | Parry, Counterattack, Craze, Cleave, Meteor Storm, Stone Trap, Final Nova, Banish, Bloodsucker, Earth Power/Guard |
| **Air** | Sky valkyries, stormlords, and void assassins; fast cooldowns, board-wide lightning/meteors, haste, and hero pierce. | Sky Cyan (`#38BDF8`), Storm Indigo (`#1E293B`), Silver (`#E2E8F0`) | Lightning Chain, Tempest Wrath, Meteor Storm, Nova Frost, Fireball, Puncture, Backstab, Gale Haste, Time Shackles, Dodge, Air Power/Guard |

> **Note:** In-battle faction bonuses are driven explicitly by unit aura skills (`*_power`, `*_guard`, and cross-faction `battle_hymn`). There is no hidden global 3-card faction resonance modifier in the combat engine.

---

## 4. Hero Progression & War Deck Rules

- **Level Range:** `0` through `100` (`MAX_HERO_LEVEL = 100`; fresh saves start at **Hero Level 1**).
- **War Deck Validation (`src/engine/deckValidator.ts`):**
  - Total deck cost `sum(card.cost) <= getMaxDeckCost(hero.level)`.
  - Total equipped cards `1 <= deck.length <= getMaxDeckSlots(hero.level)`.
  - Duplicate copies of the same card definition (distinct `OwnedCard.instanceId`s) **are allowed** in the War Deck.

### Hero Level Progression Formulas (`src/engine/heroProgression.ts`)

| Hero Level Range | War Deck Cost Cap (`getMaxDeckCost`) | Hero Max HP (`getHeroMaxHp`) | XP Required for `L → L + 1` (`getXpForNextLevel`) |
| :--- | :--- | :--- | :--- |
| **Lv 0 – 10** | `10 + (L × 2)` *(10 → 30; Lv 1 = 12)* | `1000 + (L × 120)` *(1,000 → 2,200 HP)* | `100 + (L × 40)` *(100 → 500 XP)* |
| **Lv 11 – 20** | `30 + (L - 10) × 3` *(33 → 60)* | `2200 + (L - 10) × 150` *(2,350 → 3,700 HP)* | `500 + (L - 10) × 50` *(550 → 1,000 XP)* |
| **Lv 21 – 40** | `60 + (L - 20) × 3` *(63 → 120)* | `3700 + (L - 20) × 180` *(3,880 → 7,300 HP)* | `1000 + (L - 20) × 60` *(1,060 → 2,200 XP)* |
| **Lv 41 – 70** | `120 + (L - 40) × 2` *(122 → 180)* | `7300 + (L - 40) × 200` *(7,500 → 13,300 HP)* | `2200 + (L - 40) × 75` *(2,275 → 4,450 XP)* |
| **Lv 71 – 100** | `180 + (L - 70) × 1` *(181 → 210)* | `13300 + (L - 70) × 250` *(13,550 → 20,800 HP)* | `4450 + (L - 70) × 100` *(4,550 → 7,350; `0` at Lv 100)* |

### War Deck Slot Caps (`getMaxDeckSlots`)
- **Lv 0 – 4:** `3` slots
- **Lv 5 – 10:** `4` slots
- **Lv 11 – 15:** `5` slots
- **Lv 16 – 20:** `6` slots
- **Lv 21 – 29:** `7` slots
- **Lv 30 – 44:** `8` slots
- **Lv 45 – 59:** `9` slots
- **Lv 60 – 100:** `10` slots

---

## 5. Card Architecture, Upgrade Economy & Salvage

### Rarity, Fixed Cost & Level 0–10 Scaling (`src/engine/stats.ts`)
- **Fixed Deck Cost:** A card's `cost` is permanently fixed within its star tier and never changes when upgraded.
- **Stat Growth (`Lv 0 → Lv 10`):**
  - `HP(level) = baseHp + (hpPerLevel × level)`
  - `ATK(level) = baseAtk + (atkPerLevel × level)`
- **Skill Unlocks:** Every card (`1★`–`5★`) has **3 distinct skills** unlocking at **Level `0`**, **Level `5`**, and **Level `10`**.
- **Gold Upgrade Cost Formula (`L → L + 1`):**
  - `round(TIER_UPGRADE_TOTAL[stars] × (L + 1) / 55)` (since $\sum_{i=1}^{10} i = 55$).
- **Duplicate Sacrifice (`+1` Free Level):**
  - Consumes `1` duplicate copy (`same definitionId`, different `instanceId`) to grant `+1` level for `0` Gold.
  - **War Deck Safety:** If the sacrificed fodder copy was equipped in the War Deck and the upgraded target copy was not, the target copy automatically takes its slot so the War Deck never becomes empty.
- **Salvage Rules:**
  - Unwanted cards can be salvaged for `SALVAGE_GOLD_REFUND[stars]` Gold.
  - Protected against soft-locks: players cannot salvage their last remaining owned card or the last remaining card equipped in their War Deck.

### Star Tier Balance & Economy Matrix

| Star Tier | Rarity | Fixed Cost | Wait (`CD`) | Base HP (`Lv 0`) | `Lv 10` HP Range | Base ATK (`Lv 0`) | `Lv 10` ATK Range | Total Upgrade Gold (`Lv 0 → 10`) | Salvage Refund |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1★** | Common | `2 – 3` | `2` | `220 – 340` | `420 – 640` | `70 – 120` | `170 – 260` | `600` Gold | `10` Gold |
| **2★** | Uncommon | `5 – 6` | `2 – 4` | `380 – 540` | `720 – 1,000` | `130 – 200` | `280 – 400` | `1,500` Gold | `30` Gold |
| **3★** | Rare | `8 – 10` | `2 – 4` | `580 – 820` | `1,080 – 1,500` | `210 – 310` | `420 – 600` | `3,500` Gold | `80` Gold |
| **4★** | Epic | `11 – 14` | `4 – 6` | `850 – 1,180` | `1,550 – 2,150` | `320 – 460` | `640 – 880` | `8,500` Gold | `600` Gold |
| **5★** | Legendary | `15 – 20` | `4 – 6` | `1,250 – 1,680` | `2,300 – 3,100` | `480 – 660` | `950 – 1,300` | `18,000` Gold | `1,500` Gold |

---

## 6. Complete Skill System (43 Skills)

All 43 skill definitions live in [src/data/skills.json](src/data/skills.json).

### Skill Trigger Conditions
- **`PASSIVE`**: Always active while on the Battlefield.
- **`AURA`**: Continuously buffs living allied units (same-faction or all-faction) while this unit remains alive on the Battlefield.
- **`QUICK_STRIKE`**: Fires **once immediately** upon deploying from the Waiting Zone onto the Battlefield.
- **`ACTIVE`**: Fires once per turn **before** Normal Attack (blocked by `frozen`, `trapped`, or `silenced`).
- **`ON_NORMAL_ATTACK`**: Triggers during the unit's Normal Attack against an opposing unit (or Hero for `bloodsucker`).
- **`ON_DAMAGED`**: Triggers when taking HP damage from a Normal Attack (`counterattack`, `craze`) or `MAGIC` skill (`reflection`, `craze`).
- **`DESPERATION`**: Fires **once immediately** when `currentHp` drops to `0` before moving to Cemetery/Exile.

### 43-Skill Reference Table

| Skill ID | Display Name | Category | Condition | Damage Type | Effect Specification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `parry` | Parry X | Defense | `PASSIVE` | `null` | Reduces incoming `PHYSICAL` attack damage by `X` (minimum `0`). |
| `dodge` | Dodge X% | Defense | `PASSIVE` | `null` | `X%` chance to completely evade an incoming `PHYSICAL` attack. |
| `magic_shield` | Magic Shield X | Defense | `PASSIVE` | `null` | Caps any single incoming `MAGIC` damage instance at `X` (`60–120`; lower cap is stronger). |
| `immunity` | Arcane Immunity | Defense | `PASSIVE` | `null` | Immune to all `MAGIC` damage and all 6 negative statuses (`4★`/`5★` Lv 10 only). |
| `reflection` | Reflection X | Defense | `ON_DAMAGED` | `magic` | Deals `X` `MAGIC` damage back to the caster whenever damaged by a non-reflected `MAGIC` skill. |
| `counterattack` | Counterattack X | Defense/Attack | `ON_DAMAGED` | `physical` | Deals `X` `PHYSICAL` damage back to the attacker whenever damaged by a Normal Attack. |
| `craze` | Craze X | Attack | `ON_DAMAGED` | `null` | Permanently increases own ATK by `+X` each time this unit survives HP damage. |
| `regeneration` | Regeneration X | Defense | `ACTIVE` | `null` | Restores `X` HP to self (capped at `maxHp`). |
| `healing` | Healing X | Defense | `ACTIVE` | `null` | Restores `X` HP to the allied unit with the most missing HP. |
| `prayer` | Prayer X | Defense | `ACTIVE` | `null` | Restores `X` HP to your Hero (capped at Hero `maxHp`). |
| `mass_heal` | Mass Heal X | Defense | `ACTIVE` | `null` | Restores `X` HP to **all** living allied units and `round(X / 2)` HP to your Hero. |
| `cleanse` | Purify X | Defense/Control | `ACTIVE` | `null` | Clears all negative statuses from **all** living allied units and heals each for `X` HP. |
| `shield_wall` | Aegis Shield X | Defense | `QUICK_STRIKE` | `null` | Grants `+X` absorb shield to self and adjacent allies (`slot ± 1`). |
| `mass_shield` | Divine Aegis X | Defense | `QUICK_STRIKE` | `null` | Grants `+X` absorb shield to **all** living allied units on the Battlefield. |
| `trap` | Stone Trap X% | Control | `QUICK_STRIKE` | `null` | `X%` chance to apply `trapped` (`1t`) to the opposing lane enemy. |
| `cd_haste` | Gale Haste X | Utility | `QUICK_STRIKE` | `null` | Reduces `currentCD` of `1` random card in your Waiting Zone (preferring `CD > 0`) by `X` (`min 0`). |
| `cd_delay` | Time Shackles X | Control | `QUICK_STRIKE` | `null` | Increases `currentCD` of `1` random card in the enemy Waiting Zone by `X`. |
| `fireball` | Fireball X | Attack | `ACTIVE` | `magic` | Deals `X` `MAGIC` damage to `1` random enemy; `30%` chance to apply `burn` (`50` `PURE`/t, `2t`). |
| `meteor_storm` | Meteor Storm X | Attack | `ACTIVE` | `magic` | Deals `X` `MAGIC` damage to **all** enemy units; `30%` chance each to apply `burn` (`60` `PURE`/t, `2t`). |
| `lightning_chain` | Lightning Chain X | Attack | `ACTIVE` | `magic` | Deals `X` `MAGIC` damage to up to `3` distinct random enemies; `25%` chance each to `paralyze` (`1t`). |
| `chain_tempest` | Tempest Wrath X | Attack/Control | `ACTIVE` | `magic` | Deals `X` `MAGIC` damage to **all** enemy units; `30%` chance each to `paralyze` (`1t`). |
| `iceball` | Nova Frost X | Attack/Control | `ACTIVE` | `magic` | Deals `X` `MAGIC` damage to opposing and adjacent enemies (`slot ± 1`); `35%` chance each to `freeze` (`1t`). |
| `poison_cloud` | Toxic Cloud X | Attack/DOT | `ACTIVE` | `magic` | Deals `X` `MAGIC` damage to **all** enemy units and applies `poison` (`40` `PURE`/t, `2t`). |
| `snipe` | Snipe X | Attack | `ACTIVE` | `pure` | Deals `X` `PURE` damage to the enemy unit with the lowest `currentHp`. |
| `curse` | Curse X | Attack | `ACTIVE` | `pure` | Deals `X` direct `PURE` damage to the enemy Hero. |
| `silence` | Silence X% | Control | `ACTIVE` | `null` | `X%` chance to apply `silenced` (`1t`) to the opposing lane enemy. |
| `backstab` | Backstab X | Attack | `ON_NORMAL_ATTACK` | `pure` | Deals `+X` bonus `PURE` damage when the opposing defender was at full HP before the attack. |
| `bloodsucker` | Bloodsucker X% | Attack/Defense | `ON_NORMAL_ATTACK` | `null` | Heals self for `round(dmg × X / 100)` of actual normal attack HP damage dealt (unit or Hero). |
| `puncture` | Puncture X% | Attack | `ON_NORMAL_ATTACK` | `pure` | Deals `round(totalHpDmg × X / 100)` `PURE` damage directly to the enemy Hero when hitting a unit. |
| `weaken` | Weaken X | Control | `ON_NORMAL_ATTACK` | `null` | Reduces damaged defender's ATK by `X` while on the Battlefield (`min 0`). |
| `cleave` | Cleave X% | Attack | `ON_NORMAL_ATTACK` | `physical` | Deals `round(totalHpDmg × X / 100)` `PHYSICAL` splash damage to enemies adjacent (`slot ± 1`) to target. |
| `banish` | Banish | Control | `ON_NORMAL_ATTACK` | `null` | Enemy killed by this normal attack is sent to **Exile** (blocks `resurrection`). |
| `resurrection` | Resurrection X% | Utility | `DESPERATION` | `null` | `X%` chance to return to Waiting Zone at full HP and `CD = waitTime` (once per battle; requires `< 5` hand). |
| `desp_blast` | Final Nova X | Attack | `DESPERATION` | `magic` | On death, deals `X` `MAGIC` damage to **all** living enemy units. |
| `kingdom_power` | Kingdom Power X | Aura | `AURA` | `null` | Grants `+X` ATK to all other living allied Kingdom units. |
| `kingdom_guard` | Kingdom Guard X | Aura | `AURA` | `null` | Grants `+X` Max HP & current HP to all other living allied Kingdom units. |
| `forest_power` | Forest Power X | Aura | `AURA` | `null` | Grants `+X` ATK to all other living allied Forest units. |
| `forest_guard` | Forest Guard X | Aura | `AURA` | `null` | Grants `+X` Max HP & current HP to all other living allied Forest units. |
| `earth_power` | Earth Power X | Aura | `AURA` | `null` | Grants `+X` ATK to all other living allied Earth units. |
| `earth_guard` | Earth Guard X | Aura | `AURA` | `null` | Grants `+X` Max HP & current HP to all other living allied Earth units. |
| `air_power` | Air Power X | Aura | `AURA` | `null` | Grants `+X` ATK to all other living allied Air units. |
| `air_guard` | Air Guard X | Aura | `AURA` | `null` | Grants `+X` Max HP & current HP to all other living allied Air units. |
| `battle_hymn` | Battle Hymn X | Aura | `AURA` | `null` | Grants `+X` ATK to **all** other living allied units of **any faction**. |

---

## 7. Card Face Design & Visual Variants

Every card in the 100-card roster has a composed **16-bit pixel-art WebP card face** at `public/assets/cards/{cardId}.webp` (`480×672`, rendered at `240×336` logical pixels `×2` nearest-neighbor) plus `public/assets/cards/_back.webp`.

- **`full` Variant (Collection / Forge / Deck Builder / Codex):** Full composed WebP card face with `Lv N` badge overlay, `4★`/`5★` rarity glow, `5★` diagonal holographic foil sheen (`.legendary-foil-sheen`), and click-to-open `CardInspectModal`.
- **`hand` Variant (Waiting Zone):** Compact frame showing Cost, Name, cropped pixel portrait, translucent hourglass + `CD` counter overlay (or `READY` banner at `CD = 0`), and live `ATK`/`HP`.
- **`tile` Variant (5-Lane Battlefield):** Tactical unit tile with Cost, Name, `L{level}`, portrait (`5★` foil sheen), sky-blue `Shield` counter badge, clickable **Status Badges Row**, persistent ambient status rims (`burn`, `frozen`, `poison`, `paralyzed`, `trapped`, `silenced`), skill/hit VFX overlays (slash arcs, elemental bursts, pure beams, Aegis ripples, heal motes), floating combat text, and `520ms` lane ghost outros (`death`, `exile`, `resurrect`).

---

## 8. Complete 100-Card Database Rules

- **Roster Distribution:** **100 unique cards** = `4` Factions (`kingdom`, `forest`, `earth`, `air`) × `5` Star Tiers (`1★`–`5★`) × `5` cards per `(faction, star)` cell.
- **ID Convention:** `{k|f|e|a}{star}_{slug}` (e.g. `k1_squire`, `f4_sylvanqueen`, `e5_titan`, `a5_leviathan`).
- **Source of Truth:** [src/data/cards.json](src/data/cards.json) and [src/data/skills.json](src/data/skills.json), accessed exclusively through [src/data/index.ts](src/data/index.ts) (`CARDS`, `SKILLS`, `CARD_BY_ID`, `SKILL_BY_ID`, `getCard`, `getSkill`, `cardImageUrl`, `CARD_BACK_URL`, `THIEF_IMAGE_URL`, `statsAtLevel`, `unlockedSkills`).
- **Schema Invariants:**
  - `e4_behemoth` (**Magma Behemoth**) uses `baseHp: 1180, hpPerLevel: 97` so `Lv 10` HP is exactly `2,150` (`4★` ceiling).
  - Every card has unlock milestones `[0, 5, 10]` with 3 distinct valid `skillId`s and positive values (except `valueUnit: 'none'` skills `immunity` and `banish`, which store `1` / `0` metadata cleanly).
  - `immunity` appears only at `unlockLevel: 10` on `4★` and `5★` cards.

---

## 9. Screens, Summon Economy, Audio & 10-Stage Campaign

### Application Screens & Modals
1. **Welcome Screen (`WelcomeScreen.tsx`):** Hero naming input for brand-new saves; **Continue Campaign** / **Enter Stronghold** quick actions for returning Wardens.
2. **Main Hub (`HubScreen.tsx`):** Hero level, XP progress bar, Max HP, Gold, active War Deck summary (`Cost` & `Slots`), and quick navigation to all screens + Codex.
3. **Campaign Map (`CampaignScreen.tsx`) & Pre-Battle Matchup Preview (`MatchupPreviewModal.tsx`):** 10 progressive stages; launching any stage opens a responsive side-by-side comparison of Player vs. Enemy Hero stats and cards (tap any card to inspect) before committing to battle.
4. **War Deck Builder (`DeckBuilderScreen.tsx`):** Live Cost & Slot meters, Faction/Star/Search filtering, active deck strip, and inline validation feedback.
5. **Card Forge (`CardForgeScreen.tsx`):** Full card preview, `Lv N → Lv N+1` stat delta, skill unlock milestones, Gold upgrade, Duplicate Sacrifice (`+1` free level), and Card Salvage.
6. **Summon Altar (`SummonScreen.tsx`):** Pack summoning with flip-reveal animations, live drop-rate display, and Lineria pity counters.
7. **Battle Arena (`BattleScreen.tsx`):** Stage-themed 5-lane battlefield, Auto/Manual deploy order toggle, `1x`/`2x` speed, Auto-Battle, **Skip to Result**, collapsible Combat Log with Copy/Download (`JSON`/`TXT`), Live Unit Inspector, Status Popovers, and Post-Battle MVP Damage/Healing Summary.
8. **Settings Modal (`SettingsModal.tsx`):** Hero rename, Background Music toggle + volume slider + Next Track skip, Web Audio SFX toggle + SFX Volume slider (`0%–100%`), Last Battle Log export, and confirmed Save Reset.

### Summon Packs, Pity & Anti-Infinite-Gold Invariant (`PACK_CONFIG`)
- **Standard Pack (`50` Gold, 1 card):** `1★: 55%`, `2★: 35%`, `3★: 10%`.
  - *Expected Salvage Value:* $0.55(10) + 0.35(30) + 0.10(80) = 24.0\text{ Gold} < 50\text{ Gold}$ (`48%` return — safe against infinite-gold loops).
- **Lineria Pack (`600` Gold, 1 card):** `2★: 45%`, `3★: 33%`, `4★: 17%`, `5★: 5%`.
  - **Pity Protection:**
    - **10-Pull `4★+` Pity (`lineriaPullsSince4Plus`):** If 9 consecutive Lineria pulls yield no `4★+`, the 10th pull guarantees `4★` (`80%`) or `5★` (`20%`).
    - **25-Pull `5★` Pity (`lineriaPullsSince5`):** If 24 consecutive Lineria pulls yield no `5★`, the 25th pull guarantees a `5★` Legendary.
  - *Base Expected Salvage Value:* $0.45(30) + 0.33(80) + 0.17(600) + 0.05(1500) = 216.9\text{ Gold} < 600\text{ Gold}$ (`36.2%` base return — remains strictly below `600` Gold even with pity).

### Starter Player State (Fresh Save)
- **Hero:** `"Warden of Lineria"`, **Level `1`** (`maxDeckCost = 12`, `maxDeckSlots = 3`, `maxHp = 1,120`), `0` XP, **`600` Gold**.
- **Starting 6 Cards (all `Lv 0`):** `k1_squire` (C2), `f1_scout` (C2), `e1_goblin` (C3), `a1_sprite` (C3), `k2_cleric` (C5), `a2_falconer` (C5).
- **Default Equipped War Deck:** `k1_squire` (2) + `e1_goblin` (3) + `a2_falconer` (5) = **`10 / 12` Cost**, **`3 / 3` Slots**.
- **Audio Defaults (`persist` `version: 4`):** `sfxEnabled: true`, `sfxVolume: 0.7`, `musicEnabled: true`, `musicVolume: 0.35`.

### Audio & Procedural RPG SFX System (`src/utils/bgMusic.ts`, `src/utils/sfx.ts`)
- **Intro Mode (`WelcomeScreen`):** Loops `bgmusic01.mp3` (*Gates of Lineria*).
- **Gameplay Mode (Hub, Menus & Battles):** Rotates randomly across `bgmusic02.mp3`–`bgmusic05.mp3` using `pickNextRandomTrack()`, guaranteeing the same track never plays twice in a row, with automatic user-gesture unlock fallback when browser autoplay is blocked.
- **28-Cue Web Audio Synthesizer (`src/utils/sfx.ts`):** Synthesizes filtered white-noise bursts and layered harmonic oscillators (`click`, `deploy`, `hit`, `magic_fire`, `magic_lightning`, `magic_frost`, `magic_poison`, `pure_hit`, `shield_block`, `dodge`, `immune`, `reflect`, `heal`, `buff`, `debuff`, `death`, `exile`, `resurrect`, `hero_hit`, `flip`, `summon_epic`, `summon_legendary`, `upgrade`, `salvage`, `thief_alert`, `level_up`, `victory`, `defeat`), scaled by `sfxVolume`, with `playBattleTurnSfx` scheduling up to 4 staggered cues (`95ms` intervals) per battle turn.

### Campaign Stages (10 Progressive Encounters)
- **First Clear Bonus:** Awards **`3×` Base Gold** and **`2×` Base XP**.
- **Replay Clear Reward:** Awards **`1×` Base Gold** and **`50%` Base XP** (`round(rewardXp × 0.5)`).

| Stage | Stage Name | Enemy Commander | Lv | Cost Cap / Slots | Enemy HP | Enemy Deck (`cardId(Lv)`) | Base Gold | Base XP |
| :---: | :--- | :--- | :---: | :---: | :---: | :--- | :---: | :---: |
| 1 | Border Watch | Frontier Watchman | 1 | `12 / 3` | 800 | `k1_squire(0)`, `f1_scout(0)`, `k1_acolyte(0)` *(6 cost)* | 350 | 150 |
| 2 | Ashen Ravine | Ravine Skirmisher | 3 | `16 / 3` | 1,150 | `e1_goblin(1)`, `a1_sprite(1)`, `f1_herbalist(1)` *(8 cost)* | 600 | 350 |
| 3 | Crossroads Patrol | Captain Vance | 6 | `22 / 4` | 1,550 | `k1_halberdier(2)`, `f1_thornling(2)`, `e1_quarryman(2)`, `a1_cloudrunner(2)` *(10 cost)* | 850 | 700 |
| 4 | Ironclad Outpost | Warden Kael | 12 | `36 / 5` | 2,600 | `k2_vanguard(3)`, `f2_stalker(3)`, `e1_goblin(4)`, `a1_sprite(4)` *(16 cost)* | 1,100 | 1,400 |
| 5 | Blighted Mire | Mire Conjurer | 15 | `45 / 5` | 3,400 | `k2_cleric(4)`, `f2_dryad(4)`, `e2_golem(4)`, `a2_falconer(4)`, `e1_quarryman(5)` *(24 cost)* | 1,350 | 1,750 |
| 6 | Tempest Spire | Stormcaller Lyra | 20 | `60 / 6` | 4,400 | `k3_paladin(4)`, `f3_ranger(4)`, `e2_golem(5)`, `a2_skyblade(5)`, `k2_inquisitor(5)`, `f2_mosswarden(5)` *(40 cost)* | 1,600 | 2,100 |
| 7 | Sanctum of Dawn | Arch-Prelate Aurelius | 28 | `84 / 7` | 6,500 | `k4_archangel(5)`, `k3_paladin(6)`, `k3_templar(6)`, `f3_druid(6)`, `e3_geomancer(6)`, `a3_stormmage(6)`, `k2_cleric(7)` *(63 cost)* | 1,850 | 2,450 |
| 8 | Emerald Sanctum | Sylvan Empress | 38 | `114 / 8` | 9,200 | `f5_empress(6)`, `f4_treant(7)`, `f4_spiritwolf(7)`, `k4_justiciar(7)`, `e4_colossus(7)`, `a4_valkyrie(7)`, `a3_stormmage(8)`, `f3_ranger(8)` *(93 cost)* | 2,100 | 2,800 |
| 9 | Obsidian Citadel | Obsidian Overlord | 50 | `140 / 9` | 12,000 | `e5_titan(8)`, `k5_sovereign(8)`, `e4_behemoth(8)`, `a4_stormlord(8)`, `k4_archangel(8)`, `f4_treant(8)`, `a3_galeweaver(9)`, `e3_monolith(9)`, `k3_banneret(9)` *(120 cost)* | 2,350 | 3,150 |
| 10 | Throne of Lineria | Sovereign of Lineria | 65 | `170 / 10` | 14,800 | `k5_sovereign(10)`, `f5_empress(10)`, `e5_titan(10)`, `a5_leviathan(10)`, `k5_seraphking(10)`, `f4_treant(10)`, `e4_behemoth(10)`, `a4_valkyrie(10)`, `k3_paladin(10)`, `a3_stormmage(10)` *(144 cost)* | 2,600 | 3,500 |

---

## 10. Implemented Roadmap Systems

### Phase 1 — Battle Readability & Analytics (`COMPLETED`)
- **Live Unit Inspector:** `CardInspectModal` accepts a live `BattleCardUnit` + battlefield `allies` list to render live `currentHp / maxHp`, `currentAtk` (with `atkDelta`), `shield`, `currentCD`, `resurrected` tag, active **Statuses** (with exact `50`/`60` Burn or `40` Poison dmg/turn), and active **Auras** via pure `getActiveAurasForUnit(unit, allies)`.
- **Clickable Status Badges:** Battlefield status badges open a concise rule popover explaining the status effect and remaining turns.
- **Pre-Battle Matchup Preview:** `MatchupPreviewModal` compares Player vs. Enemy War Decks side by side (stacking cleanly on `375px` mobile screens).
- **Skip to Result:** `runBattleToEnd` / `runBattleToEndDetailed` fast-forward deterministically (`maxTurns = 300`) while honoring any queued `manualOrder` on the immediate turn.
- **Post-Battle MVP Summary:** `getBattleSummary(state)` aggregates per-card damage & healing across both Player and Enemy tabs, crediting direct attacks, skills, reflections, counters, hero strikes, and Burn/Poison DOT ticks.

### Phase 4A — Thief Hunt Encounters (`COMPLETED`)
- **Spawn & Pity (`rollThiefSpawn`):** Rolled after every Campaign victory (`20%` base chance; guaranteed `100%` when `thiefWinsWithoutSpawn >= 4`, i.e., on the 5th win without a spawn, resetting counter to `0`). Active encounters live only in ephemeral UI state and are never persisted.
- **Tier Odds & Mirror-Profile Deck Scaling (`generateThiefEncounter`):**
  - `Rookie` (`45%` weight): `0.75× – 0.85×` (`-25%..-15%`) Hero HP & card HP/ATK multiplier.
  - `Veteran` (`45%` weight): `0.85× – 0.95×` (`-15%..-5%`) multiplier.
  - `Elite` (`10%` weight): `0.95× – 1.05×` (`-5%..+5%`) multiplier.
  - Each card in the player's current War Deck (up to `getMaxDeckSlots(heroLevel)`) is mirrored 1-for-1 by picking a random card from `CARDS` with the **same `stars` and `cost`** (falling back to same `stars`) at the **same `level`**, tagged with `statMultiplier` (preserved across `resurrection`).
- **Stake & Anti-Exploit Flow:**
  - Choosing **"Let him go"** (or closing the browser at the encounter modal) costs `0` Gold.
  - Choosing **"Catch him"** calls `startThiefChase()`, immediately deducting and persisting `stakeGold = min(200, hero.gold)`.
  - **Retreat & Navbar Guards:** Attempting to Retreat or click top navigation links mid-battle opens a confirmation warning that leaving forfeits the `stakeGold` with **no rematch**.
  - **Victory (`claimThiefVictory`):** Returns `stakeGold` in full and awards **1 random Lv 0 card**:
    - *Rookie / Veteran Odds:* `1★ 50% / 2★ 25% / 3★ 15% / 4★ 7% / 5★ 3%`.
    - *Elite Odds:* `1★ 20% / 2★ 30% / 3★ 30% / 4★ 14% / 5★ 6%`.
    - *Reward Pity:* After **11 Thief wins** without pulling a `4★+` (`thiefWinsWithout4Plus >= 11`), the next Thief victory guarantees `4★` or `5★` (weighted by tier's `4★:5★` ratio) and resets `thiefWinsWithout4Plus` to `0`.
  - **Isolation:** Thief victories award `0` XP, do not clear campaign stages, and never chain-spawn another Thief.

---

## 11. TypeScript Data Schemas (`src/types/game.ts`)

```ts
export type Faction = 'kingdom' | 'forest' | 'earth' | 'air';
export type StarRating = 1 | 2 | 3 | 4 | 5;
export type DamageType = 'physical' | 'magic' | 'pure';
export type BattleZone = 'deck' | 'hand' | 'battlefield' | 'cemetery' | 'exile';
export type SkillCondition =
  | 'PASSIVE'
  | 'AURA'
  | 'QUICK_STRIKE'
  | 'ACTIVE'
  | 'ON_NORMAL_ATTACK'
  | 'ON_DAMAGED'
  | 'DESPERATION';

export interface SkillDefinition {
  id: string;
  name: string;
  category: string;
  condition: SkillCondition;
  damageType: DamageType | null;
  valueUnit: 'flat' | 'percent' | 'turns' | 'none';
  description: string;
}

export interface CardSkillSlot {
  unlockLevel: 0 | 5 | 10;
  skillId: string;
  value: number;
  secondaryValue?: number;
}

export interface CardDefinition {
  id: string;
  name: string;
  faction: Faction;
  stars: StarRating;
  cost: number; // Fixed, never upgradeable
  waitTime: number; // Base CD (2, 4, 6)
  baseHp: number;
  hpPerLevel: number;
  baseAtk: number;
  atkPerLevel: number;
  skills: [CardSkillSlot, CardSkillSlot, CardSkillSlot];
  artPrompt: string;
  svgMotif: string;
  image: string; // e.g., "assets/cards/{id}.webp"
}

export interface OwnedCard {
  instanceId: string;
  definitionId: string;
  level: number; // 0 to 10
}

export interface HeroProfile {
  name: string;
  level: number; // 0 to 100
  xp: number;
  gold: number;
  ownedCards: OwnedCard[];
  deckInstanceIds: string[];
}

export interface CampaignStage {
  stage: number; // 1 to 10
  name: string;
  enemyName: string;
  enemyLevel: number;
  enemyMaxHp: number;
  enemyDeck: Array<{ cardId: string; level: number }>;
  rewardGold: number;
  rewardXp: number;
}

export interface BattleCardUnit {
  instanceId: string;
  definitionId: string;
  owner: 'player' | 'enemy';
  zone: BattleZone;
  level: number;
  maxHp: number;
  currentHp: number;
  baseAtk: number;
  currentAtk: number;
  atkModifier: number; // Cumulative Craze/Weaken/Aura modifier
  hpModifier: number; // Active Guard aura bonus
  currentCD: number;
  shield: number;
  resurrected: boolean;
  quickStrikeFired: boolean;
  statuses: {
    burn?: number;
    poison?: number;
    frozen?: number;
    trapped?: number;
    paralyzed?: number;
    silenced?: number;
  };
  burnDamage?: number; // 50 (Fireball) or 60 (Meteor Storm)
  burnSourceId?: string;
  poisonSourceId?: string;
  statMultiplier?: number; // Thief Hunt tier stat scaling (preserved on Resurrection)
}

export interface BattlePlayerState {
  name: string;
  level: number;
  maxHp: number;
  currentHp: number;
  fatigueTurns?: number;
  deck: BattleCardUnit[];
  hand: BattleCardUnit[];
  battlefield: BattleCardUnit[];
  cemetery: BattleCardUnit[];
  exile: BattleCardUnit[];
}

export interface BattleLogEntry {
  turn: number;
  actor: 'player' | 'enemy' | 'system';
  message: string;
}

export interface BattleCardStats {
  instanceId: string;
  definitionId: string;
  owner: 'player' | 'enemy';
  damageDealt: number;
  healingDone: number;
}

export interface BattleState {
  turn: number;
  activePlayer: 'player' | 'enemy';
  rngState: number; // mulberry32 state
  players: {
    player: BattlePlayerState;
    enemy: BattlePlayerState;
  };
  log: BattleLogEntry[];
  winner: 'player' | 'enemy' | null;
  stats?: Record<string, BattleCardStats>;
}
```

---

## 12. Automated Verification Checklist

Before shipping any new phase from [FEATURE_ROADMAP.md](FEATURE_ROADMAP.md), verify all of the following:
1. **Roster & Skill Integrity:** Exactly **100 cards** (`25` per faction, `5` per `(faction, star)` pair) and **43 skills** in `src/data/skills.json`; every card unlocks 3 distinct skills at `[0, 5, 10]`; `e4_behemoth` Lv 10 HP = `2,150`; `immunity` restricted to `4★`/`5★` Lv 10.
2. **Hero & Deck Bounds:** `getMaxDeckCost`, `getMaxDeckSlots`, `getHeroMaxHp`, and `getXpForNextLevel` follow §4, and every Campaign enemy deck in `src/data/campaignStages.ts` validates within its Enemy Hero Level's cost and slot caps.
3. **Asset Resolution:** All 100 `.webp` card faces + `_back.webp`, `thief.png`, and `bgmusic01`–`bgmusic05.mp3` resolve via `import.meta.env.BASE_URL` with `base: './'`.
4. **Pure Deterministic Combat:** Zero React/`Math.random`/`Date.now` inside `src/engine/`; `runBattleToEnd` produces identical `BattleState` to manual `stepTurn` stepping; 5★ Legendary Resolve (`50%`), Turn-12 scaling Fatigue (`150 + 50n`), Banish-blocks-Resurrection, and DOT caster attribution all pass unit tests.
5. **Economy & Save Safety:** Expected salvage value of every pack stays strictly below pack price (`24.0 < 50` Standard; `216.9 < 600` Lineria); Zustand `persist` `version` is incremented with a tested `migrateGameState` handler whenever persisted fields change.
6. **Friend PvP (`P2P`) Isolation & Determinism:** Ephemeral `usePvpBlitzStore` never writes to `chronicles-of-lineria-save-v1`; Host-selectable Campaign Battle Token budgets (`10/20/30/40/50/100`, default `20`, `0` for Thief Hunts) and Starting Gold (`0–5,000`, default `1,000`) are enforced; 6-character room codes, single-opponent peer locking, game version matching, lock-in rival loadout validation, numbered turn actions with resend/ACK/duplicate suppression and post-turn state hash verification (`Match out of sync`), 60-second rival disconnect timeout, and 3-Zone PvP rules (exact Hero Max HP with no second-player bonus, 2 initial Wait Zone + 1 Zone 1 cooling, cap 5, fixed 5 positional Arena slots with no compaction on death, all 4 Powerups) pass unit tests.

---

## 13. Friend PvP (`P2P`) — Serverless 1v1 Blitz Mode

Friend PvP runs 100% client-side over WebRTC (`trystero`) with 6-character room codes (e.g., `A7K9P2`), `?pvp=<CODE>` invite deep-links, `mailto:` invites, and a **Solo Practice vs. AI Blitz** mode. It never alters Solo Campaign (`P2C`) rules or `chronicles-of-lineria-save-v1`.

### Wait Lounge, Peer Isolation & Version Check (`src/utils/pvpTransport.ts`, `src/screens/PvpLobbyScreen.tsx`)
- **6-Character Room Codes & Peer Locking:** Rooms use 6-character uppercase alphanumeric codes (`^[A-Z0-9]{6}$`, unambiguous alphabet). Once the first opponent peer joins the room, `PvpPeerLockGate` locks the session to that peer and strictly ignores join, message, and leave events from all other peers.
- **Game Version Enforcement:** Both `JOIN` and `START_BLITZ` carry `gameVersion` (`package.json` version). Matches between different or missing game versions are rejected immediately with a version mismatch error.
- **Host Controls:** 6-character Room Code, Copy Invite Link (`?pvp=CODE`), Invite via Email, plus Host-configurable dropdowns on both the entrance screen and Wait Lounge: **Campaign Tokens** (`10`, `20`, `30`, `40`, `50`, `100` for time-limit-only; default `20`), **Starting Gold** (`0`, `1,000`, `2,000`, `3,000`, `4,000`, `5,000`; default `1,000`), and timers (default: **5:00 Prep**, **1:00 Lock-In**, **30s Duel Turn**). Editing any setting automatically resets both Ready toggles.
- **No Early Timer:** The match timer does not start until both players connect and click **Ready ✓**, upon which Host generates a shared `matchSeed` and broadcasts `START_BLITZ` for a synced `3 → 2 → 1 → GO!` launch.
- **Clock-Skew-Proof Timers:** Both peers count down locally via `performance.now()` on phase start, synced by a lightweight Host `HEARTBEAT` every 5 seconds.

### Stage 1 — Blitz Prep (`src/store/usePvpBlitzStore.ts`, `src/components/PvpBlitzTopBar.tsx`)
- Isolated in-memory Zustand store (non-persisted): Hero Lv `1` (`1,120` HP, `12` Cost, `3` Slots), Host-selected **Starting Gold** (`0`–`5,000`, default **`1,000` Gold**), `0` XP, same 6 starter cards (`Lv 0`), default War Deck `['card_1', 'card_3', 'card_6']`, and Host-selected **Campaign Battle Tokens** (`10`/`20`/`30`/`40`/`50`/`100`, default **`20`**; launching or rematching a Campaign stage spends `1` token; **Thief Hunts cost `0` tokens**).
- Sticky `PvpBlitzTopBar` shows Prep countdown, Tokens left, non-spoiler Rival Status (`Name · Hero Lv X · Preparing/Ready`), and **Ready Early**.

### Stage 2 — War Council Lock-In (`src/screens/PvpLockInScreen.tsx`, `src/data/pvpPowerups.json`)
- Locks PvE Campaign battles. Players have `1:00` to finalize their War Deck and spend leftover Blitz Gold on up to **3 one-time PvP Powerups** (max 1 per Duel turn):
- **Rival Loadout Validation (`validatePvpLoadout`):** On receiving `LOCK_IN`, each peer strictly validates the rival's Hero `level` (`1..100`), exact `maxHp === getHeroMaxHp(level)`, deck slot count (`1..getMaxDeckSlots(level)`), deck cost cap (`<= getMaxDeckCost(level)`), unique `instanceId`s, valid `cardId`s and card `level` (`0..10`), and `powerups` (valid IDs, max `3`). Invalid loadouts are rejected and block entry into Stage 3.

| Powerup ID | Name | Cost | Effect |
| :--- | :--- | :---: | :--- |
| `chronos_spark` | Chronos Spark | `150` G | Reduce `1` cooling card in Zone 1 by `2` CD (min `0`). |
| `iron_ward` | Iron Ward | `200` G | Grant `+220` absorb Shield to `1` living ally unit in the Arena. |
| `tactical_overdrive` | Tactical Overdrive | `250` G | Deploy up to `2` cards from Wait Zone into open Arena slots this turn. |
| `wardens_mend` | Warden's Mend | `200` G | Restore `+400` Hero HP (capped at Hero Max HP). |

### Stage 3 — 3-Zone Manual PvP Arena (`src/engine/pvpEngine.ts`, `src/engine/pvpSync.ts`, `src/screens/PvpBattleScreen.tsx`)
- **Coin Flip:** Seeded coin flip from `matchSeed` picks `firstPlayer`. Both players start with their exact Hero Max HP (no second-player HP bonus).
- **Zone 1 (`Deck` — Active Draw Queue):** Match starts with `2` cards directly in Zone 2 (`Wait Zone`, `CD = 0`) and `1` card cooling in Zone 1 (`currentCD = waitTime`), with the rest in `reserveDeck`. On each turn transition, all cooling Zone 1 cards tick `-1 CD`, `1` card enters Zone 1 from the next active player's `reserveDeck`, and `CD === 0` cards auto-promote to Zone 2 (up to `5/5`; if full, ready cards wait at `CD === 0` in Zone 1 until space opens). `cd_haste` (`Gale Haste`), `cd_delay` (`Time Shackles`), and `resurrection` target Zone 1 (`deck`).
- **Zone 2 (`Wait Zone`, max 5):** Ready cards (`CD = 0`), **manual deployment only** (never auto-deploys).
- **Zone 3 (`Battle Arena`, fixed 5 positional slots `0..4`):** `Array<BattleCardUnit | null>` of length 5. **No leftward compaction on death**; sparse adjacency (`slot - 1`, `slot + 1`) governs `Cleave`, `Shield Wall`, and `Nova Frost`.
- **Reliable Turn Sync & Desync Detection (`PvpTurnSyncController`, `hashPvpBattleState`):** Every `TURN_ACTION` carries a sequential number `seq` and post-turn deterministic 64-bit `stateHash`. Senders periodically resend unacknowledged actions until `TURN_ACK` is received; receivers ignore duplicate `seq` numbers (re-emitting cached `TURN_ACK` without re-applying). Both peers compare `stateHash` after every turn — on any mismatch, the duel stops immediately and displays **"Match out of sync"**.
- **60-Second Rival Disconnect Handling:** If the rival remains disconnected for `60` continuous seconds during a P2P duel, the duel ends immediately and presents **"Claim win"** or **"Leave"**.
- **Manual Turn (`30s` timer):** Choose up to `1` card (`2` with `Tactical Overdrive`) + exact empty Arena slot `0..4`, optionally trigger `1` owned Powerup, and confirm. Both peers execute the exact same `stepPvpTurnDetailed(state, action)` deterministically using `skillResolver.ts` (all 43 skills, `5★` Legendary Resolve, Turn-12 Fatigue). Awards **0 permanent Gold/XP/cards**, with synced **Rematch (Back to Wait Lounge)** and **Exit to Main Menu**.

---

## 14. Free Duel Mode — Custom-Rules Constructed Skirmish (Solo AI & 1v1 P2P)

Free Duel lets players jump directly into the 3-Zone Manual Arena (`src/engine/pvpEngine.ts` + `src/screens/PvpBattleScreen.tsx`) with **all 100 cards unlocked** (regardless of Solo Campaign collection), **zero prep phase**, **zero powerups**, and **zero impact** on `chronicles-of-lineria-save-v1`.

### Pure Rules, Validation & AI Deck Builder (`src/engine/freeDuel.ts`)
- **Rule Dimensions (`FreeDuelRules`):**
  - `costCap`: `30 | 60 | 100 | 150 | null` (`null` = Unlimited).
  - `cardLevel`: `0 | 5 | 10` applied uniformly to every card.
  - `starMode`: `'hierarchy'` (max `1×5★`, `2×4★`, `3×3★`, unlimited `1★–2★`) or `'custom'` (any non-empty subset of `[1, 2, 3, 4, 5]`).
  - `allowedFactions`: non-empty subset of `['kingdom', 'forest', 'earth', 'air']`.
  - `singleton`: `true` (max `1` copy per `cardId`) or `false` (max `2` copies per `cardId`).
  - `mirrorMatch`: `boolean` (default `false`; in Solo AI the AI mirrors the player's deck, in P2P only the Host locks the shared deck).
  - `minCards = 3`, `maxCards = 10`, `heroHpMode`: `'fast' | 'auto' | 'epic'` (default `'auto'`), optional `duelTurnSeconds`: `20 | 30 | 45` (default `30`).
- **5 Built-In Presets (`FREE_DUEL_PRESETS`):**
  1. **Standard Hierarchy** (default): Cost `60`, Lv `10`, Hierarchy (`1×5★, 2×4★, 3×3★`), all factions, Singleton, Auto HP (`4,000`).
  2. **Grand Army**: Cost `100`, Lv `10`, Hierarchy, all factions, Singleton, Auto HP (`6,800`).
  3. **Peasant War**: Cost `30`, Lv `10`, Custom `1★–2★`, all factions, Singleton, Auto HP (`1,900`).
  4. **Pure 3★ Tactical**: Cost `60`, Lv `10`, Custom `3★` only, all factions, Singleton, Auto HP (`3,600`).
  5. **Titan Chaos**: Unlimited Cost, Lv `10`, Custom `1★–5★`, all factions, Singleton, Auto HP (`14,000`).
- **Hero Max HP Formula (`computeFreeDuelHeroMaxHp`):**
  - `baseByCost`: `30 → 2400`, `60 → 4000`, `100 → 6800`, `150 → 10200`, `Unlimited → 14000`.
  - `levelMul`: `Lv 0 → 0.6`, `Lv 5 → 0.8`, `Lv 10 → 1.0`.
  - `starMul`: `1.0` for `'hierarchy'`; for `'custom'` based on highest allowed star (`1★ → 0.65`, `2★ → 0.8`, `3★ → 0.9`, `4★/5★ → 1.0`), guarded against empty `allowedStars`.
  - `modeMul`: `fast → 0.75`, `auto → 1.0`, `epic → 1.35`.
  - `HeroMaxHp = max(1000, round((baseByCost * levelMul * starMul * modeMul) / 50) * 50)`.
- **Validation & Feasibility (`validateFreeDuelRules`, `validateFreeDuelDeck`):**
  - Rejects impossible rule combinations (empty factions/stars, fewer than `3` legal card slots, or 3 cheapest legal slots exceeding `costCap`) with a clear player-facing reason.
  - Decks are validated exclusively by `validateFreeDuelDeck(cardIds, rules)` (never Blitz's `validatePvpLoadout`), and converted into `PvpPlayerConfig` locally via `buildFreeDuelPlayerConfig(name, cardIds, rules, sideTag)` (`level: 20`, `maxHp: computeFreeDuelHeroMaxHp(rules)`, `powerups: []`, distinct per-side `instanceId`s so Mirror Matches never collide).
- **Deterministic Builders (`buildAiFreeDuelDeck`, `autoBuildFreeDuelDeck`):**
  - Pure `mulberry32` seeded builders supporting `'balanced' | 'aggro' | 'control' | 'random'` archetypes with feasibility lookahead so every valid ruleset produces a legal `3–10` card deck.

### Saved Custom Decks (`src/utils/freeDuelDecksStorage.ts`)
- Stored under dedicated key `'chronicles-of-lineria-free-duel-decks-v1'` (completely separate from `chronicles-of-lineria-save-v1`) with an in-memory fallback for headless tests.
- Supports up to **5 named decks** (save, load, rename, delete). Loading a saved deck highlights any cards illegal under the current rules and offers a one-click **"Strip Illegal Cards"** button.

### P2P Protocol Extensions & Rematch (`src/utils/pvpTransport.ts`, `src/screens/FreeDuelScreen.tsx`)
- **Additive Protocol Messages:**
  - `JOIN` adds optional `roomMode?: 'blitz' | 'free_duel'`. Guests joining via `?pvp=CODE` or a 6-character code auto-route into Free Duel or Blitz Wait Lounge based on Host's `JOIN`/`FREE_DUEL_CONFIG`/`LOBBY_CONFIG`.
  - `FREE_DUEL_CONFIG`: Host syncs `FreeDuelRules` (resetting Ready toggles when changed).
  - `START_FREE_DUEL_BUILD`: Host broadcasts `matchSeed`, `gameVersion`, and finalized `rules` when both peers are Ready ✓.
  - `FREE_DUEL_LOCK`: Sends `{ cardIds: string[] }` (never raw `PvpPlayerConfig`). Receiver validates `validateFreeDuelDeck(cardIds, rules)` and constructs both `PvpPlayerConfig`s locally.
- **Mirror Match Enforcement:** When `rules.mirrorMatch` is enabled in P2P, only the Host builds and sends `FREE_DUEL_LOCK`; the Guest sees a waiting card, validates the Host's `cardIds`, and both peers battle with the identical deck.
- **Rematch Flow:**
  - **Solo vs AI:** Post-duel offers **"Instant Rematch (Same Decks)"** (fresh seed, immediate battle) and **"Edit Deck / Rules"** (returns to Free Duel Deck Builder).
  - **1v1 Friend P2P:** When both peers agree on `REMATCH`, both return to the Free Duel Rulemaker & Wait Lounge with their previous decks preserved for quick edits or re-lock.


