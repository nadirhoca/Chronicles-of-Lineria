# Chronicles of Lineria — Complete Game Design & Build Specification

> **Purpose:** Authoritative design specification for **Chronicles of Lineria**, a browser-based tactical lane card-battler. All 100 card definitions live in [data/cards.json](data/cards.json) (source of truth), human-readable tables in [CARD_DATABASE.md](CARD_DATABASE.md), and the interactive gallery in [card_gallery.html](card_gallery.html).

---

## 1. Agent Build Directive

Build a complete, playable, browser-based tactical lane card-battler for **Chronicles of Lineria**.

### Pinned Tech Stack
- **Framework:** React `18.3` + TypeScript + Vite `5`
- **Styling:** Tailwind CSS `3.4` + CSS keyframes for combat, foil, and status-effect animations
- **Typography:** `@fontsource/cinzel` (display headings/nameplates) and `Press Start 2P` (pixel card faces, bundled in `tools/fonts/PressStart2P-Regular.ttf`)
- **State & Persistence:** Zustand (with `localStorage` persistence for Hero level, XP, Gold, owned card collection, card levels, and War Deck)
- **Icons & Visuals:** `lucide-react` for HUD/skill icons + pre-rendered pixel-art card faces (`assets/cards/{cardId}.png`, `480×672`) with card back (`assets/cards/_back.png`) and procedural fallback support
- **Testing:** Vitest for pure combat-engine unit tests (skill triggers, CD ticks, deck cost enforcement, HP/ATK scaling, deterministic seeded RNG)

### Build Order
1. Scaffold Vite `5` + React `18.3` + TypeScript + Tailwind `3.4` project and define all TypeScript types in `src/types/game.ts`.
2. Wire static game data from `data/skills.json`, `data/cards.json`, `src/data/heroProgression.ts`, and `src/data/campaignStages.ts`.
3. Implement the deterministic, pure-function combat engine in `src/engine/battleEngine.ts` and `src/engine/skillResolver.ts` using seeded `mulberry32` RNG.
4. Build the **Card Face Component** (`src/components/CardFace.tsx`) displaying composed card face PNGs at full size and a reduced compact layout for Hand and Battlefield views.
5. Build the screens: **Main Hub**, **War Deck Builder**, **Card Forge (Lv 0–10 Upgrade)**, **Campaign Map**, **Battle Arena**, and **Summon Altar**.
6. Write and run Vitest unit tests verifying every rule (Hero Lv 0–10 cost cap = 10, fixed card costs, Lv 0/5/10 skill unlocks, CD countdown, deterministic combat, and Hero 0 HP defeat).

---

## 2. Core Game Rules & Combat Loop

The battle system is an automated/semi-automated lane-based tactical card duel where positioning, Waiting Time (CD), and triggered skills decide the match.

### Battle Zones (Per Player)
1. **Deck:** Shuffled War Deck cards waiting to be drawn.
2. **Waiting Zone (Hand):** Drawn cards sit here while their **Wait Time (CD)** counts down (max 5 cards).
3. **Battlefield (Active Lanes):** Up to **5 aligned slots** (`Slot 0` to `Slot 4`, left to right). Newly deployed cards fill the leftmost open slot.
4. **Cemetery (Graveyard):** Defeated cards (`HP <= 0`) move here unless resurrected or exiled.
5. **Exile:** Permanently removed cards (e.g., killed by `banish`) that cannot be resurrected for the rest of the battle.

### Match Setup
- The **player goes first** on Turn 1.
- Before Turn 1 begins, each side **draws 2 cards** from their Deck into their Waiting Zone (at each card's base `waitTime`).
- The combat engine is **pure and deterministic**: all random rolls (Dodge, status proc chances, random targets, Resurrection) use a **seeded `mulberry32` PRNG**, with `rngState` persisted directly inside `BattleState`.

### Lane Compaction & Adjacency
- Whenever a card leaves the Battlefield (death, Exile, etc.), **all cards to its right shift left** immediately to fill the gap (compaction).
- **"Adjacent"** means `slot - 1` and `slot + 1` among cards on the same side of the Battlefield.
- **Newly deployed cards DO act** during the Action Phase of the turn they are deployed.

### Turn Structure (Alternating Turns)
Each player's turn executes in this exact order:

1. **Cooldown Tick Phase:** At the start of **every turn** (either player's), every card in **both** players' Waiting Zones reduces `currentCD` by `1` (minimum `0`). A card drawn with `CD = 2` reaches `0` and deploys on its owner's next turn; `CD = 4` deploys two owner-turns later; `CD = 6` deploys three owner-turns later.
2. **Draw Phase:**
   - First check: if the active player has `0` total cards remaining across **Deck + Waiting Zone + Battlefield**, that Hero **immediately loses**.
   - If the active player's **Waiting Zone already holds 5 cards**, skip the draw.
   - If the active player's **Deck is non-empty**, draw 1 card into the Waiting Zone with `currentCD = waitTime`.
   - If the active player's **Deck is empty** when a draw is due (and the player still has cards in Waiting Zone or Battlefield), the active Hero takes **fatigue damage** equal to **`10%` of Max HP (rounded)** as `PURE` damage.
3. **Deployment Phase:**
   - All cards in the active player's Waiting Zone with `currentCD === 0` **must** deploy into open Battlefield slots (mandatory deployment).
   - If the Battlefield is already full (`5` slots), remaining ready cards stay in the Waiting Zone at `currentCD === 0` until a slot opens.
   - In **Auto Mode**, ready cards deploy left-to-right in hand order. In **Manual Mode**, the player chooses the deployment order.
   - When a card enters the Battlefield, its **`QUICK_STRIKE`** skills fire immediately (once per deployment).
4. **Battlefield Action Phase (Left-to-Right, `Slot 0` → `Slot 4`):**
   For each active card belonging to the turn player:
   - If **Frozen** or **Trapped**, skip both Step A and Step B.
   - **Step A (Active Skills):** Unless **Silenced**, trigger all unlocked `ACTIVE` skills in slot order (Lv 0 → Lv 5 → Lv 10).
   - **Step B (Normal Attack):** Unless **Paralyzed**:
     - If an enemy card occupies the **opposite lane slot**, perform a Normal Attack against it following the exact **Normal Attack Resolution Order** below.
     - If the **opposite lane slot is empty**, deal full current `ATK` directly to the **opposing Hero's HP** (also applying `puncture`? No—unblocked hits already hit the Hero directly for full ATK; `bloodsucker` heals self for `X%` of actual HP damage dealt to the Hero).
5. **End-of-Turn Status & Death Resolution:**
   - Tick **Burn** (`50` PURE dmg) and **Poison** (`40` PURE dmg) on every afflicted card belonging to the **active player**, then decrement durations of all active statuses on the active player's cards (`burn`, `poison`, `frozen`, `trapped`, `paralyzed`, `silenced`).
   - Any card whose HP drops to `0` triggers **`DESPERATION`** skills (e.g., `desp_blast`, `resurrection`), then moves to the **Cemetery** (or **Exile** if slain by a `banish` normal attack).
   - Compact lanes on both sides whenever any card leaves the Battlefield.
6. **Victory / Defeat Check:**
   - If either **Hero's HP reaches `0`**, that Hero **immediately loses**. (If checked mid-action upon lethal damage, the match ends immediately without executing further actions.)

### Damage Types & Mitigation Rules
Every damage instance carries one of three `DamageType` values:
- **`PHYSICAL`:** Normal attacks and `counterattack`.
  - Mitigated by `dodge` (full evade) and `parry` (flat reduction, minimum `0`).
  - Absorbed by `shield`.
- **`MAGIC`:** `fireball`, `lightning_chain`, `iceball`, `poison_cloud` initial hit, `desp_blast`, and `reflection`.
  - Blocked completely by `immunity`.
  - Capped per hit by `magic_shield` (range `60–120`; lower cap is stronger).
  - Triggers `reflection` on the damaged target.
  - Absorbed by `shield`.
- **`PURE`:** `snipe`, `curse`, `puncture`, `backstab` bonus damage, **Burn** DOT ticks, **Poison** DOT ticks, and **fatigue** damage.
  - Ignores `parry`, `dodge`, `magic_shield`, `immunity`, and `reflection`.
  - Absorbed by `shield` (except fatigue, which hits the Hero directly).

### Normal Attack Resolution Order
1. **Dodge roll** (`PHYSICAL` only): if evaded, attack ends with `DODGE!`.
2. **Parry reduction** (`PHYSICAL` only): `dmg = max(0, attacker.currentAtk - defender.parry)`.
3. **Absorb shield:** `shield` absorbs up to `dmg`; remainder damages HP.
4. **Apply HP damage** to defender (`defender.currentHp = max(0, defender.currentHp - hpDmg)`).
5. **Attacker `ON_NORMAL_ATTACK` effects** (using actual damage dealt `hpDmg`):
   - `backstab`: deals `+X` `PURE` bonus damage if the defender was at full HP before this attack.
   - `bloodsucker`: heals attacker for `round(hpDmg × X / 100)` (capped at attacker's `maxHp`).
   - `puncture`: deals `round(hpDmg × X / 100)` `PURE` damage directly to the enemy Hero.
   - `weaken`: reduces defender's `atkModifier` by `X` (effective `currentAtk` floored at `0`).
6. **Defender `ON_DAMAGED` effects:**
   - `counterattack`: deals `X` `PHYSICAL` damage back to the attacker (subject to attacker's Parry/Dodge/shield).
   - `craze`: permanently increases defender's `currentAtk` by `+X` **only if the defender survived**.
7. **Death check:**
   - If defender `currentHp <= 0`, fire defender's **`DESPERATION`** skills.
   - Unless resurrected, move defender to **Exile** (if attacker has `banish`) or **Cemetery**.
   - Compact lanes and remove any aura buffs provided by the defeated card.

### Status Effects & Aura Rules
- **Status duration** is counted in the **afflicted card's owner's turns**.
  - `frozen` (`1`): skips the card's entire next Action Phase (both ACTIVE skills and normal attack).
  - `trapped` (`1`): skips the card's entire next Action Phase (both ACTIVE skills and normal attack).
  - `paralyzed` (`1`): skips only the normal attack on its next Action Phase (ACTIVE skills still fire).
  - `silenced` (`1`): skips only ACTIVE skills on its next Action Phase (normal attack still fires).
  - `burn` (`2`): deals `50` `PURE` damage at the end of each owner turn.
  - `poison` (`2`): deals `40` `PURE` damage at the end of each owner turn.
- **Non-stacking rule:** Reapplying a status refreshes its duration to the longer remaining duration and keeps the higher value.
- **`immunity`:** Prevents all `MAGIC` damage and blocks `frozen`, `trapped`, `poison`, `burn`, `silence`, and `paralyzed`.
- **Healing & ATK floors:** Healing is always capped at `maxHp`. Effective `currentAtk` never drops below `0`.
- **Faction Guard Auras:** HP granted by `*_guard` increases both `maxHp` and `currentHp` while the source lives on the Battlefield. When the aura source leaves the Battlefield, the bonus `maxHp` is removed and `currentHp` is clamped to the new `maxHp`—**never below `1`** (an aura disappearing cannot kill a surviving ally).
- **`resurrection`:** Returns the card to its owner's **Waiting Zone** with **full HP** and **`currentCD` reset to `waitTime`**. Can trigger **at most once per card per battle** (`resurrected = true`).

---

## 3. Factions (4 Elemental Orders)

| Faction | Identity & Playstyle | Primary Color Palette | Crest / Emblem Motif | Signature Mechanics |
| :--- | :--- | :--- | :--- | :--- |
| **Kingdom** | Noble knights, clerics, and paladins; disciplined defense, shields, healing, and team buffs. | Royal Gold (`#D4AF37`), Ivory (`#F8F4E6`), Navy (`#1B2A4A`) | Crowned Kite Shield & Sunburst | Parry, Healing, Prayer, Aegis Shield, Magic Shield, Reflection, Silence, Kingdom Power/Guard Aura, Immunity |
| **Forest** | Ancient treants, elves, and druids; regeneration, poison, sniping, and evasion. | Emerald (`#2E8B57`), Moss (`#1B4332`), Amber (`#E9C46A`) | Intertwined Oak Leaf & Crescent | Regeneration, Dodge, Snipe, Toxic Cloud, Weaken, Bloodsucker, Resurrection, Forest Power/Guard Aura |
| **Earth** | Stone golems, dwarven titans, and geomancers; massive HP, damage reduction, thorns, and control. | Terracotta (`#B5651D`), Obsidian (`#2C2623`), Ochre (`#D9A05B`) | Cracked Mountain Monolith & Rune | Parry, Counterattack, Craze, Stone Trap, Final Nova, Banish, Bloodsucker, Earth Power/Guard Aura |
| **Air** | Sky valkyries, storm mages, and zephyr assassins; low CD, lightning chains, haste, and piercing strikes. | Sky Cyan (`#38BDF8`), Storm Indigo (`#1E293B`), Silver (`#E2E8F0`) | Twin Winged Lightning Bolt | Lightning Chain, Nova Frost, Fireball, Puncture, Backstab, Gale Haste, Time Shackles, Dodge, Air Power/Guard Aura |

### Faction Synergy Bonus (Optional Deckbuilding Depth)
- Deploying **3+ cards of the same faction** on the Battlefield simultaneously grants a subtle faction resonance aura: Kingdom `+5%` Max HP, Forest `+5%` Healing received, Earth `-5%` Physical damage taken, Air `+5%` ATK.

---

## 4. Hero Progression & War Deck Cost Rules

The **Hero** is the player's levellable avatar who owns the card collection, brings a **War Deck** into battle, and has a **Max HP** pool.

### Core Hero Rules
- **Level Cap:** `100` (`0` through `100`).
- **Defeat Condition:** If Hero HP reaches `0`, or the Hero starts their turn with `0` total cards across Deck + Waiting Zone + Battlefield, the Hero loses immediately.
- **War Deck Cost Cap:** Sum of `cost` of all cards in the active War Deck must be `<= hero.maxDeckCost`.
- **Duplicate Rule:** Duplicate copies of the same card definition (separate `OwnedCard` instances) **are allowed** in a War Deck.
- **Level 0–10 Rule (Strict):** From **Hero Level 0 through Level 10**, the Hero has **exactly `10` War Deck Cost**.
- **XP Formula Meaning:** "XP Required per Level" is the XP needed to advance from `Level L` to `Level L + 1`.

### Hero Level Progression Table

| Hero Level Range | War Deck Cost Cap | Hero Max HP Formula | XP Required (`L → L + 1`) |
| :--- | :--- | :--- | :--- |
| **Lv 0 – 10** | **10** (fixed) | `1000 + (Level × 120)` (1,000 → 2,200 HP) | `100 + (Level × 50)` |
| **Lv 11 – 20** | `10 + (Level - 10) × 3` (13 → 40) | `2200 + (Level - 10) × 150` (2,350 → 3,700 HP) | `600 + ((Level - 10) × 100)` |
| **Lv 21 – 40** | `40 + (Level - 20) × 3` (43 → 100) | `3700 + (Level - 20) × 180` (3,880 → 7,300 HP) | `1600 + ((Level - 20) × 150)` |
| **Lv 41 – 70** | `100 + (Level - 40) × 2` (102 → 160) | `7300 + (Level - 40) × 200` (7,500 → 13,300 HP) | `4600 + ((Level - 40) × 250)` |
| **Lv 71 – 100** | `160 + (Level - 70) × 1` (161 → 190) | `13300 + (Level - 70) × 250` (13,550 → 20,800 HP) | `12100 + ((Level - 70) × 400)` |

### War Deck Slot Caps by Hero Level
- **Lv 0 – 4:** `3` slots
- **Lv 5 – 10:** `4` slots
- **Lv 11 – 15:** `5` slots
- **Lv 16 – 20:** `6` slots
- **Lv 21 – 29:** `7` slots
- **Lv 30 – 44:** `8` slots
- **Lv 45 – 59:** `9` slots
- **Lv 60 – 100:** `10` slots

---

## 5. Card Architecture, Cost Tiers & Level 0–10 Upgrades

### Rarity, Fixed Cost & Stat Scaling
- **Cost is NOT upgradeable:** A card's Cost is permanently fixed at creation and strictly obeys its Star tier.
- **Upgradeable Stats:** Every card starts at **Level 0** and can be upgraded to **Level 10**.
- **Stat Growth Formulas:**
  - `currentHP(level) = baseHp + (hpPerLevel × level)`
  - `currentATK(level) = baseAtk + (atkPerLevel × level)`
- **Per-Level Upgrade Cost Formula:**
  - Gold cost to upgrade from `Level L` to `Level L + 1` = `round(tierTotal × (L + 1) / 55)` (where `tierTotal` is listed in the matrix below; `1 + 2 + ... + 10 = 55`).
  - **Duplicate Sacrifice:** Sacrificing 1 duplicate copy of the **same card definition** grants **1 free level** (no other fodder cards are accepted).
- **Extra Feature (Skill) Unlocks (All 1★–5★ Cards):**
  - Every card—including **1★** cards—has **exactly 3 distinct skills**:
  - **Level 0:** Unlocks **Skill 1** (core identity skill)
  - **Level 5:** Unlocks **Skill 2** (mid-tier offensive or defensive feature)
  - **Level 10:** Unlocks **Skill 3** (signature capstone feature)

### Star Tier Balance Matrix

| Star Tier | Rarity Name | Fixed Cost Range | Typical Wait (CD) | Base HP (Lv 0) | Lv 10 HP Range | Base ATK (Lv 0) | Lv 10 ATK Range | Upgrade Gold Total (`tierTotal`, Lv 0 → 10) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1★** | Common | **2 – 3** | 2 | 220 – 340 | 420 – 640 | 70 – 120 | 170 – 260 | `1,200` Gold |
| **2★** | Uncommon | **5 – 6** | 2 – 4 | 380 – 540 | 720 – 1,000 | 130 – 200 | 280 – 400 | `3,000` Gold |
| **3★** | Rare | **8 – 10** | 2 – 4 | 580 – 820 | 1,080 – 1,500 | 210 – 310 | 420 – 600 | `7,500` Gold |
| **4★** | Epic | **11 – 14** | 4 – 6 | 850 – 1,180 | 1,550 – 2,150 | 320 – 460 | 640 – 880 | `18,000` Gold |
| **5★** | Legendary | **15 – 20** | 4 – 6 | 1,250 – 1,680 | 2,300 – 3,100 | 480 – 660 | 950 – 1,300 | `40,000` Gold |

---

## 6. Skill System (36 Skills)

All skill definitions are stored in [data/skills.json](data/skills.json) using `{ id, name, category, condition, damageType, valueUnit, description }`.

### Skill Conditions
- **`PASSIVE`**: Always active while the card is on the Battlefield.
- **`AURA`**: Buffs other allied cards of the specified faction while this card stays alive on the Battlefield.
- **`QUICK_STRIKE`**: Fires **once immediately** when the card enters the Battlefield from the Waiting Zone.
- **`ACTIVE`**: Fires once per turn **before** the card's Normal Attack (blocked by Frozen, Trapped, or Silenced).
- **`ON_NORMAL_ATTACK`**: Triggers during the card's Normal Attack.
- **`ON_DAMAGED`**: Triggers when the card takes physical or magic damage (as specified).
- **`DESPERATION`**: Fires **once immediately** when the card's HP drops to `0` before entering the Cemetery.

### Core Skill Library

| Skill ID | Name | Category | Condition | Damage Type | Effect Specification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `parry` | Parry X | Defense | `PASSIVE` | `null` | Reduces incoming `PHYSICAL` attack damage by `X` (min 0). |
| `dodge` | Dodge X% | Defense | `PASSIVE` | `null` | `X%` chance to completely evade an incoming `PHYSICAL` normal attack. |
| `magic_shield` | Magic Shield X | Defense | `PASSIVE` | `null` | Caps any single incoming `MAGIC` damage instance at `X` (range `60–120`; lower cap is stronger). |
| `reflection` | Reflection X | Defense | `ON_DAMAGED` | `magic` | Deals `X` `MAGIC` damage back to the caster whenever damaged by a `MAGIC` skill. |
| `counterattack` | Counterattack X | Defense/Attack | `ON_DAMAGED` | `physical` | Deals `X` `PHYSICAL` damage back to the attacker whenever hit by a normal attack. |
| `regeneration` | Regeneration X | Defense | `ACTIVE` | `null` | Restores `X` HP to self at the start of the card's action. |
| `healing` | Healing X | Defense | `ACTIVE` | `null` | Restores `X` HP to the most injured allied card on the Battlefield. |
| `prayer` | Prayer X | Defense | `ACTIVE` | `null` | Restores `X` HP to your **Hero**. |
| `shield_wall` | Aegis Shield X | Defense | `QUICK_STRIKE` | `null` | Grants a temporary `X` HP absorb shield to self and adjacent allies (`slot ± 1`). |
| `fireball` | Fireball X | Attack | `ACTIVE` | `magic` | Deals `X` `MAGIC` damage to a random enemy card; `30%` chance to apply **Burn** (`50` `PURE` dmg/turn for 2 owner turns). |
| `lightning_chain` | Lightning Chain X | Attack | `ACTIVE` | `magic` | Deals `X` `MAGIC` damage to up to 3 enemy cards; `25%` chance to apply **Paralysis** for 1 owner turn. |
| `iceball` | Nova Frost X | Attack/Control | `ACTIVE` | `magic` | Deals `X` `MAGIC` damage to opposing card and adjacent enemies; `35%` chance to **Freeze** for 1 owner turn. |
| `snipe` | Snipe X | Attack | `ACTIVE` | `pure` | Deals `X` `PURE` damage to the enemy card with the lowest current HP (ignores Parry/Dodge). |
| `puncture` | Puncture X% | Attack | `ON_NORMAL_ATTACK` | `pure` | When attacking an enemy card, deals `X%` of actual damage dealt as `PURE` damage to the **enemy Hero**. |
| `bloodsucker` | Bloodsucker X% | Attack/Defense | `ON_NORMAL_ATTACK` | `null` | Heals self for `X%` of actual normal attack damage dealt. |
| `craze` | Craze X | Attack | `ON_DAMAGED` | `null` | Permanently increases own ATK by `+X` each time this card survives damage. |
| `poison_cloud` | Toxic Cloud X | Attack/DOT | `ACTIVE` | `magic` | Deals `X` `MAGIC` damage to all enemy cards and applies **Poison** (`40` `PURE` dmg/turn for 2 owner turns). |
| `weaken` | Weaken X | Control | `ON_NORMAL_ATTACK` | `null` | Reduces target enemy card's ATK by `X` until it leaves the Battlefield (min 0). |
| `curse` | Curse X | Attack | `ACTIVE` | `pure` | Deals `X` direct `PURE` damage to the **enemy Hero**. |
| `trap` | Stone Trap X% | Control | `QUICK_STRIKE` | `null` | `X%` chance to **Trap** the opposing enemy card for 1 owner turn. |
| `cd_haste` | Gale Haste X | Utility | `QUICK_STRIKE` | `null` | Reduces `currentCD` of 1 random card in your Waiting Zone by `X` (min 0). |
| `cd_delay` | Time Shackles X | Control | `QUICK_STRIKE` | `null` | Increases `currentCD` of 1 random card in the enemy Waiting Zone by `X`. |
| `resurrection` | Resurrection X% | Utility | `DESPERATION` | `null` | `X%` chance to return to Waiting Zone with full HP and `currentCD = waitTime` (once per battle). |
| `desp_blast` | Final Nova X | Attack | `DESPERATION` | `magic` | On death, deals `X` `MAGIC` damage to all enemy cards on the Battlefield. |
| `immunity` | Arcane Immunity | Defense | `PASSIVE` | `null` | Immune to all `MAGIC` damage and Freeze, Trap, Poison, Burn, Silence, and Paralysis. |
| `kingdom_power` | Kingdom Power X | Aura | `AURA` | `null` | Increases ATK of all other allied Kingdom cards by `+X`. |
| `kingdom_guard` | Kingdom Guard X | Aura | `AURA` | `null` | Increases Max HP and current HP of all other allied Kingdom cards by `+X`. |
| `forest_power` | Forest Power X | Aura | `AURA` | `null` | Increases ATK of all other allied Forest cards by `+X`. |
| `forest_guard` | Forest Guard X | Aura | `AURA` | `null` | Increases Max HP and current HP of all other allied Forest cards by `+X`. |
| `earth_power` | Earth Power X | Aura | `AURA` | `null` | Increases ATK of all other allied Earth cards by `+X`. |
| `earth_guard` | Earth Guard X | Aura | `AURA` | `null` | Increases Max HP and current HP of all other allied Earth cards by `+X`. |
| `air_power` | Air Power X | Aura | `AURA` | `null` | Increases ATK of all other allied Air cards by `+X`. |
| `air_guard` | Air Guard X | Aura | `AURA` | `null` | Increases Max HP and current HP of all other allied Air cards by `+X`. |
| `silence` | Silence X% | Control | `ACTIVE` | `null` | `X%` chance to **Silence** the opposing card for 1 owner turn (blocks ACTIVE skills only). |
| `banish` | Banish | Control | `ON_NORMAL_ATTACK` | `null` | An enemy card killed by this card's normal attack is sent to **Exile** instead of the Cemetery. |
| `backstab` | Backstab X | Attack | `ON_NORMAL_ATTACK` | `pure` | Deals `+X` bonus `PURE` damage when the opposing enemy card is at full HP. |

---

## 7. Card Face Design System

Every card in the 100-card database has a composed **16-bit pixel-art card face PNG** stored at `assets/cards/{cardId}.png` (`480×672`, rendered at `240×336` logical pixels and upscaled `×2` using nearest-neighbor sampling). Card back is `assets/cards/_back.png`.

### View Sizes & Layouts
- **Full View (Collection / Forge / Gallery / Hover Zoom):** `240×336` logical (`480×672` PNG) displaying all 8 card layers.
- **Hand / Waiting Zone View (`130×182`, reduced layout):** Cost gem, card name, oversized translucent CD hourglass overlay when `currentCD > 0`, compact ATK/HP badges, and status icons.
- **Battlefield Active Tile (`140×196`, reduced layout):** Cost gem, compact nameplate, prominent live HP bar, ATK/HP badges, and status-effect icons row.

### Layered Card Face Anatomy (Logical `240×336` Pixels)
1. **Outer Rarity Frame (`6px` stepped pixel border):**
   - **1★ Common:** Matte Forged Iron (`#6B7280`).
   - **2★ Uncommon:** Burnished Bronze (`#B45309` / `#D97706`) with corner rivets.
   - **3★ Rare:** Polished Silver (`#94A3B8` / `#F1F5F9`) with bright bevel.
   - **4★ Epic:** Ornate Royal Gold (`#CA8A04` / `#FEF08A`) with highlight sheen line.
   - **5★ Legendary:** Prismatic rainbow bands with glowing corner gems.
2. **Faction Inner Backing:** Banded gradient using faction palette + subtle watermark motif (Kingdom: sun-rays, Forest: vine lattice, Earth: hex cracks, Air: wind arcs).
3. **Portrait Viewport (`x: 14–226, y: 32–192`):** 4:3 pixelated artwork (`106×80` quantized to 32 colors, upscaled `×2` nearest-neighbor) inside a `2px` dark border. Automatic seeded procedural sprite fallback if a portrait is missing.
4. **Top HUD Strip (`y: 8–28`):** Pixel hexagon Cost gem (top-left), pixel Star row (top-center), CD hourglass badge (top-right).
5. **Nameplate (`y: 194–208`):** `12×12` pixel faction crest on the left + centered card name in `Press Start 2P` (`8px`). Wraps or truncates cleanly—never overflows.
6. **Skill Feature Strip (`y: 212–284`):** 3 rows with colored unlock chips (`L0`, `L5`, `L10`) and skill label + value (e.g., `Parry 35`, `Dodge 25%`, `Kingdom Guard 40`).
7. **Bottom Stat Bar (`y: 290–326`):**
   - Left: **ATK** sword icon + big Lv 0 value + small `Lv10 {val}`.
   - Right: **HP** heart icon + big Lv 0 value + small `Lv10 {val}`.
8. **Live Battle Overlays (In-Engine):** Status icons (Burn, Poison, Freeze, Trap, Shield, Silence, Paralysis) and floating combat text (`-140`, `+90`, `DODGE!`, `REFLECT!`).

---

## 8. Complete 100-Card Database Summary

The roster has been expanded to **100 unique cards**:
- **4 Factions** (`Kingdom`, `Forest`, `Earth`, `Air`) × **25 cards each**
- **5 Star Tiers** (`1★` to `5★`) × **5 cards per faction per star tier**

### Authoritative Files
- **Source of Truth (JSON):** [data/cards.json](data/cards.json) (100 cards) & [data/skills.json](data/skills.json) (36 skills)
- **Flat Export (CSV):** [data/cards.csv](data/cards.csv)
- **Markdown Reference (with face thumbnails):** [CARD_DATABASE.md](CARD_DATABASE.md)
- **Interactive Filterable Gallery:** [card_gallery.html](card_gallery.html)

### Key Balance & Schema Rules
- The original 20 starter cards are preserved verbatim, with **one data fix**: `e4_behemoth` (**Magma Behemoth**) has `hpPerLevel` corrected from `98` to **`97`** so its Lv 10 HP is exactly **`2,150`** (matching the `4★` cap).
- Every card follows ID convention `{k|f|e|a}{star}_{slug}`, has 3 distinct skills unlocking at Lv `0`, `5`, and `10`, and keeps its `cost` strictly fixed within its star range.
- `immunity` is restricted exclusively to `4★` and `5★` cards as their **Lv 10** capstone skill.
- Higher cost or longer `waitTime` (CD) trades off for stronger base stats and growth.

---

## 9. Screens, Progression, Economy & Campaign

### Required Screens
1. **Main Hub (Dashboard):** Hero portrait, Level, XP bar, Max HP, Gold, current War Deck Cost (`used / maxCost`), and navigation to Campaign, War Deck, Card Forge, Summon Altar, and Collection.
2. **War Deck Builder:** Cost Meter + Slot Meter, strict enforcement of `maxDeckCost` and `maxDeckSlots` (duplicates allowed as separate instances), filter by Faction and Star Rating.
3. **Card Forge:** Inspect Full Card Face, current stats, next-level preview (`Lv N → Lv N+1`), gold cost `round(tierTotal × (L+1)/55)` or sacrifice 1 duplicate for 1 free level. Clearly shows locked `Cost` and Lv 5 / Lv 10 skill unlock milestones.
4. **Battle Arena:** Enemy Hero + Waiting Zone + 5-slot Battlefield vs. Player 5-slot Battlefield + Waiting Zone + Hero, plus Next Turn / Auto-Battle / 1x–2x Speed controls, Manual/Auto deployment toggle, and collapsible Combat Log.
5. **Campaign Map (10 Progressive Stages):** Listed below.
6. **Summon Altar:** Spend Gold on card packs with flip-reveal animations.

### Summon Pack Pricing & Drop Rates
- **Standard Pack (`300` Gold, 1 card):** `1★: 70%`, `2★: 25%`, `3★: 5%`.
- **Lineria Pack (`1,500` Gold, 1 card):** `2★: 55%`, `3★: 30%`, `4★: 12%`, `5★: 3%`.

### Starter Player State (Fresh Save)
- **Hero Level:** `1` (`maxDeckCost = 10`, `maxDeckSlots = 3`, `maxHp = 1120`)
- **Starting Gold:** `600`
- **Starting Collection (6 Cards, all Lv 0):** `k1_squire` (Cost 2), `f1_scout` (Cost 2), `e1_goblin` (Cost 3), `a1_sprite` (Cost 3), `k2_cleric` (Cost 5), `a2_falconer` (Cost 5).
- **Default Pre-Built War Deck:** `k1_squire` (2) + `e1_goblin` (3) + `a2_falconer` (5) = **`10 / 10` Cost**, **`3 / 3` Slots**.

### Campaign Stages (10 Encounters)
Every enemy deck obeys the cost cap and slot cap of its listed Enemy Hero Level. Base rewards follow `Gold = 250 × n + 100`, with early `XP = 150 / 350 / 700` for Stages 1–3 and `XP = 350 × n` for Stages 4–10. First clear awards **3× Gold + 2× XP**; replay clears award **1× Gold + 50% XP**.

| Stage | Enemy Name | Hero Lv | Cost Cap / Slots | Enemy HP | Enemy Deck (`cardId(Lv)`) | Gold | XP |
| :---: | :--- | :---: | :---: | :---: | :--- | :---: | :---: |
| 1 | Border Watch | 1 | 10 / 3 | 800 | `k1_squire(0)`, `f1_scout(0)`, `k1_acolyte(0)` *(6 cost)* | 350 | 150 |
| 2 | Ashen Ravine | 3 | 10 / 3 | 1,150 | `e1_goblin(1)`, `a1_sprite(1)`, `f1_herbalist(1)` *(8 cost)* | 600 | 350 |
| 3 | Crossroads Patrol | 6 | 10 / 4 | 1,550 | `k1_halberdier(2)`, `f1_thornling(2)`, `e1_quarryman(2)`, `a1_cloudrunner(2)` *(10 cost)* | 850 | 700 |
| 4 | Ironclad Outpost | 12 | 16 / 5 | 2,600 | `k2_vanguard(3)`, `f2_stalker(3)`, `e1_goblin(4)`, `a1_sprite(4)` *(16 cost)* | 1,100 | 1,400 |
| 5 | Blighted Mire | 15 | 25 / 5 | 3,400 | `k2_cleric(4)`, `f2_dryad(4)`, `e2_golem(4)`, `a2_falconer(4)`, `e1_quarryman(5)` *(24 cost)* | 1,350 | 1,750 |
| 6 | Tempest Spire | 20 | 40 / 6 | 4,400 | `k3_paladin(4)`, `f3_ranger(4)`, `e2_golem(5)`, `a2_skyblade(5)`, `k2_inquisitor(5)`, `f2_mosswarden(5)` *(40 cost)* | 1,600 | 2,100 |
| 7 | Sanctum of Dawn | 28 | 64 / 7 | 6,500 | `k4_archangel(5)`, `k3_paladin(6)`, `k3_templar(6)`, `f3_druid(6)`, `e3_geomancer(6)`, `a3_stormmage(6)`, `k2_cleric(7)` *(63 cost)* | 1,850 | 2,450 |
| 8 | Emerald Sanctum | 38 | 94 / 8 | 9,200 | `f5_empress(6)`, `f4_treant(7)`, `f4_spiritwolf(7)`, `k4_justiciar(7)`, `e4_colossus(7)`, `a4_valkyrie(7)`, `a3_stormmage(8)`, `f3_ranger(8)` *(93 cost)* | 2,100 | 2,800 |
| 9 | Obsidian Citadel | 50 | 120 / 9 | 12,000 | `e5_titan(8)`, `k5_sovereign(8)`, `e4_behemoth(8)`, `a4_stormlord(8)`, `k4_archangel(8)`, `f4_treant(8)`, `a3_galeweaver(9)`, `e3_monolith(9)`, `k3_banneret(9)` *(120 cost)* | 2,350 | 3,150 |
| 10 | Throne of Lineria | 65 | 150 / 10 | 14,800 | `k5_sovereign(10)`, `f5_empress(10)`, `e5_titan(10)`, `a5_leviathan(10)`, `k5_seraphking(10)`, `f4_treant(10)`, `e4_behemoth(10)`, `a4_valkyrie(10)`, `k3_paladin(10)`, `a3_stormmage(10)` *(144 cost)* | 2,600 | 3,500 |

---

## 10. TypeScript Data Schemas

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
  image: string; // e.g., "assets/cards/{id}.png"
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
}

export interface BattlePlayerState {
  name: string;
  level: number;
  maxHp: number;
  currentHp: number;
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
  stats?: Record<string, BattleCardStats>; // per-card damage & healing for post-battle summary
}
```

---

## 11. Project Directory Structure

```text
├── GAME_SPEC.md                # This specification
├── FEATURE_ROADMAP.md          # Phased roadmap (Phase 1 complete)
├── public/assets/cards/        # 100 WebP card faces (q85) + _back.webp (resolved via BASE_URL)
├── src/
│   ├── data/                   # cards.json, skills.json, campaignStages.ts, index.ts
│   ├── engine/                 # Pure TS: battleEngine.ts, skillResolver.ts, stats.ts, rng.ts, ...
│   ├── store/                  # Zustand persisted state (useGameStore.ts) with version & migrate
│   ├── components/             # CardFace.tsx, BattleUnitTile.tsx, ...
│   ├── screens/                # CampaignScreen.tsx, BattleScreen.tsx, ...
│   └── __tests__/              # Vitest automated rule & determinism tests
```

### Phase 1 — Battle Readability Features
- **Live Unit Inspector:** Tapping any unit in battle shows live `HP / maxHP`, `ATK` (with aura/buff delta), `Shield`, `CD`, resurrected flag, active **status durations & rule descriptions** (including burn dmg/turn: `50` Fireball / `60` Meteor Storm), and **active auras** (`*_power`, `battle_hymn`, `*_guard`) via pure helper `getActiveAurasForUnit(unit, allies)`.
- **Battlefield Status Tooltips:** Status icons on battlefield tiles are tap-to-read buttons opening a concise mobile-friendly rule explanation.
- **Pre-Battle Matchup Preview:** Campaign stages open a side-by-side preview of the player's War Deck vs. the enemy War Deck (responsive single-column stack at `375px` width), showing Hero Lv/HP/Cost/Slots and tap-to-inspect cards before fighting.
- **Skip to Result:** `runBattleToEnd(state)` / `runBattleToEndDetailed(state)` execute the exact same pure turn loop until a winner is decided, guaranteeing identical `winner`, `turn`, `stats`, and `log` as manual stepping with the same seed.
- **Post-Battle Summary:** `getBattleSummary(state)` aggregates per-card damage dealt (unit + hero) and healing done (unit + hero), highlights the **Top Card (MVP)**, and displays totals in the Victory/Defeat modal.

### Phase 4A — Thief Hunt
- **Spawning:** After each campaign win, `rollThiefSpawn` gives a **20%** chance to reveal a Thief, guaranteed on the **5th win** without one (`thiefWinsWithoutSpawn` resets to `0`). The encounter itself is **not saved**.
- **Encounter Popup:** Displayed immediately using `public/assets/thief.png` (loaded via `import.meta.env.BASE_URL`), showing tier, scaled deck (each player card matched with a random card of the same stars, cost, and level), reward odds, and risk with **"Catch him"** or **"Let him go"**. Letting him go or closing the app at this popup costs nothing.
- **Chase & Stake:** Clicking **"Catch him"** deducts `min(200, gold)` immediately via `startThiefChase()` and persists it. Winning returns the exact stake plus **1 card**. Losing, retreating (with confirmation modal), or leaving forfeits the Gold with **no rematch**.
- **Strength Tiers (card stats + Hero HP, preserved across Resurrection):** `Rookie` `-25%..-15%` (`45%`), `Veteran` `-15%..-5%` (`45%`), `Elite` `-5%..+5%` (`10%`).
- **Reward Odds & Pity (1 card, paid once):** Standard `1★ 50% / 2★ 25% / 3★ 15% / 4★ 7% / 5★ 3%`; Elite `1★ 20% / 2★ 30% / 3★ 30% / 4★ 14% / 5★ 6%`. After **11 Thief wins** without a `4★+`, the next Thief win guarantees `4★` or `5★` (`thiefWinsWithout4Plus` resets to `0`).
- **Isolation & Persistence:** Beating a Thief never clears a stage, awards XP, or spawns another Thief. Only the two pity counters (`thiefWinsWithoutSpawn`, `thiefWinsWithout4Plus`) are persisted (`persist` `version: 2`).

---

## 12. Automated Verification Checklist

Before completing the database or game build, verify all of the following:
1. **Roster Completeness:** Exactly **100 cards** total, **25 per faction**, **5 per (faction, star)** pair, with unique `id` and unique `name`.
2. **Fixed Cost & Stat Bounds:** Every card's `cost`, `waitTime`, `Lv 0` HP/ATK, and `Lv 10` HP/ATK fall strictly inside its star tier matrix, and `cost` never changes on upgrade. `e4_behemoth` Lv 10 HP equals exactly `2,150`.
3. **Skill Integrity:** Every card has unlock levels exactly `[0, 5, 10]`, all 3 skills are distinct, every `skillId` exists in `src/data/skills.json`, all values are `> 0`, and `immunity` appears only as a Lv 10 skill on `4★`/`5★` cards.
4. **Hero Cost Cap (Lv 0–10):** `getMaxDeckCost(level)` follows the smoothed curve, and `validateDeck` rejects any deck exceeding `maxDeckCost` or `maxDeckSlots`.
5. **Card Face Rendering:** All 100 card faces plus `_back.webp` exist in `public/assets/cards/` as WebP assets loaded via `import.meta.env.BASE_URL` (with `base: './'` in `vite.config.ts`).
6. **Combat Engine Rules:** Deterministic `mulberry32` replay, every-turn CD tick, lane compaction, damage types (`physical`/`magic`/`pure`), status expiry (including per-source burn damage), banish-blocks-resurrection, once-per-battle Resurrection, fatigue/empty-board loss, Hero `0` HP defeat, salvage EV ≤ 50% of pack price, and `runBattleToEnd` parity with turn-by-turn stepping.

