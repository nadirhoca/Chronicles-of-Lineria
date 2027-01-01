# Chronicles of Lineria

A tactical, 100% client-side dark-fantasy lane card battler built with **React 18 + TypeScript + Vite 5 + Tailwind CSS + Zustand**.

- **Live Deployment:** https://chronicles-of-lineria.ai.studio
- **Repository:** https://github.com/nadirhoca/Chronicles-of-Lineria

---

## Key Features

- **100 Custom Pixel-Art Cards** across 4 elemental orders (*Kingdom*, *Forest*, *Earth*, *Air*) and 5 star tiers (`1★`–`5★`, 5 cards per faction per tier), rendered as crisp `480×672` WebP card faces in `public/assets/cards/` (plus `_back.webp`).
- **43 Distinct Skills + 5★ Legendary Resolve:**
  - Trigger categories spanning `PASSIVE`, `AURA`, `QUICK_STRIKE`, `ACTIVE`, `ON_NORMAL_ATTACK`, `ON_DAMAGED`, and `DESPERATION`.
  - High-tier board-wide capstones (`Meteor Storm`, `Tempest Wrath`, `Mass Heal`, `Divine Aegis`, `Purify`, cross-faction `Battle Hymn`, `Cleave`) and built-in **Legendary Resolve** (`50%` control-status resistance on all `5★` cards).
- **Pure, Deterministic Seeded Combat Engine (`src/engine/`):**
  - Zero React/DOM dependencies; powered by a seeded `mulberry32` PRNG stored inside `BattleState`.
  - **Skip to Result** (`runBattleToEnd`) runs the exact same turn loop to completion with 100% bit-for-bit parity against manual turn stepping.
    - **Live Unit, Aura, Status & Combat VFX System:**
    - Tap any unit or status badge during battle to view live HP/ATK deltas, shield, cooldown, active aura sources (`*_power`, `*_guard`, `battle_hymn`), and remaining status turns.
    - Battlefield skill & hit VFX overlays (physical sword-slash arcs, elemental fire/lightning/frost/poison magic bursts, pure pierce beams, hexagonal Aegis shield ripples, rising heal motes, persistent status rims, Hero hit shake + crimson flash, and `520ms` lane ghost outros for **Death**, **Exile**, and **Resurrection**).
  - **Post-Battle MVP Summary & Log Export:** Per-card damage dealt and healing done (including attributed Burn `50`/`60` and Poison `40` DOT ticks), MVP highlight, and full JSON/TXT battle log export.
- **10-Stage Progressive Campaign:**
  - Pre-battle side-by-side **Matchup Preview** comparing your War Deck against the enemy commander's deck.
  - **3× Gold & 2× Hero XP** first-clear bonuses and **1× Gold & 50% XP** replay farming rewards.
- **Thief Hunt Encounters (Phase 4A):**
  - `20%` spawn chance after any Campaign win (guaranteed on the **5th** win without a sighting).
  - *Rookie* (`0.75–0.85×`), *Veteran* (`0.85–0.95×`), and *Elite* (`0.95–1.05×`) thieves mirror your War Deck's exact star, cost, and level profile.
  - High-stakes `200` Gold chase (`min(200, gold)`) with no rematch: catch the Thief to recover your stake plus **1 random card** (with boosted Elite odds and an 11-win `4★+` pity guarantee).
- **Hero Progression, War Deck Builder, Card Forge & Summon Shop:**
  - Hero Level `0 → 100` scaling War Deck Cost (`10 → 210`), Deck Slots (`3 → 10`), and Hero Max HP (`1,000 → 20,800`).
  - Upgrade cards from `Lv 0 → Lv 10` using Gold or **Duplicate Sacrifice** (`+1` free level, unlocking new skills at `Lv 5` and `Lv 10` while keeping card Deck Cost permanently fixed), or salvage extras for Gold.
  - **Standard Pack (`50` Gold)** for `1★–3★` recruits & duplicate fusion fodder, and **Lineria Pack (`600` Gold)** for `2★–5★` pulls with **10-pull `4★+`** and **25-pull `5★`** pity protection.
- **Medieval Soundtrack, 28-Cue Web Audio RPG SFX & UI Animations:**
  - Personalized Welcome Screen (`Name Your Warden` for new players, quick stage continuation for returning saves).
  - 5-track medieval soundtrack (`bgmusic01.mp3` intro theme + non-repeating random gameplay rotation across `bgmusic02`–`bgmusic05`) with navbar mute toggle, independent music & SFX volume sliders, and track skip.
  - Procedural `0 KB` Web Audio RPG SFX synthesizer (`28` layered oscillator + filtered-noise cues with staggered multi-cue turn choreography `playBattleTurnSfx`), `5★` holographic foil sheen, `4★`/`5★` Summon anticipation & shockwave bursts, Card Forge anvil strike sparks, and Thief ambush stings.
- **Friend PvP (`P2P`) — Serverless 1v1 Blitz Mode:**
  - Choose **Solo Campaign (`P2C`)** or **Friend Duel (`P2P`)** from the Welcome Screen, or open an invite deep-link (`?pvp=A7K9P2`).
  - **100% Client-Side WebRTC (`trystero`) Wait Lounge:** Private 6-character rooms with single-opponent peer locking, game version matching, Copy Invite Link, `mailto:` email invite, Host-configurable dropdowns for Campaign Tokens (`10/20/30/40/50/100`, default `20`) & Starting Gold (`0–5,000`, default `1,000`) plus timers, synchronized `3 → 2 → 1 → GO!` launch, clock-skew-proof `performance.now()` + 5s `HEARTBEAT` timers, plus **Solo Practice vs. AI Blitz**.
  - **3-Stage Match Loop:** Isolated Stage 1 **5-Min Blitz Prep** (Host-selected Starting Gold & Campaign Battle Tokens, `0`-token Thief Hunts, Solo save untouched) → Stage 2 **1-Min War Council Lock-In** (strict rival loadout validation + 4 one-time Tactical Powerups: *Chronos Spark*, *Iron Ward*, *Tactical Overdrive*, *Warden's Mend*) → Stage 3 **3-Zone Manual Arena** (Zone 1 cooling queue, Zone 2 Wait Zone max 5, Zone 3 fixed 5 positional Arena slots with no death compaction, 30s turn timer, numbered resend/ACK turn sync with post-turn state hash verification, 60s rival disconnect handling, lockstep deterministic engine).
- **Free Duel Mode — Custom-Rules Skirmish (Solo vs. AI & 1v1 Friend P2P):**
  - Jump straight into the 3-Zone Manual Arena with **all 100 cards unlocked**, no prep timer, and zero impact on your Solo Campaign save.
  - Pick from **5 built-in presets** (*Standard Hierarchy*, *Grand Army*, *Peasant War*, *Pure 3★ Tactical*, *Titan Chaos*) or customize Cost Cap (`30/60/100/150/Unlimited`), Card Level (`Lv 0/5/10`), Star Rules (Hierarchy or custom tiers), Allowed Factions, Singleton vs. 2× Copies, Mirror Match, Hero HP scaling (`Fast / Auto / Epic`), and Duel Turn Timer (`20s / 30s / 45s`).
  - Built-in deterministic **Auto-Build** archetypes (*Balanced*, *Aggro*, *Control*, *Surprise Me*), up to **5 named Saved Decks** (`chronicles-of-lineria-free-duel-decks-v1`), and full P2P room-code/deep-link auto-routing with Mirror Match enforcement.
- **Versioned Local Saves (`localStorage`):**
  - Zustand `persist` store (`version: 4` with headless `safeStorage` fallback) and automatic non-destructive migrations (`v1 → v2 → v3 → v4`) plus confirmed save reset in Settings.

---

## Quick Start & Scripts

Requires **Node.js 18+** (or Bun).

```bash
npm install      # Install dependencies
npm run dev      # Start local Vite dev server
npm run build    # Run TypeScript type-check (tsc --noEmit) and build production bundle
npm run preview  # Preview the production dist/ bundle locally
npm test         # Run the Vitest automated test suite
```

---

## Project Structure

```text
├── public/
│   ├── favicon.ico             # Site icon
│   └── assets/
│       ├── cards/              # 100 pixel-art WebP card faces (480x672) + _back.webp
│       ├── music/              # 5 medieval MP3 tracks (bgmusic01..bgmusic05.mp3)
│       └── thief.png           # Thief Hunt encounter portrait
├── src/
│   ├── data/                   # cards.json (100), skills.json (43), pvpPowerups.json (4), campaignStages.ts, index.ts
│   ├── engine/                 # Pure TS engine: battleEngine, pvpEngine, pvpAi, freeDuel, skillResolver, thiefHunt, stats, heroProgression, deckValidator, rng
│   ├── store/                  # Persisted Solo store (useGameStore.ts), isolated PvP Blitz store (usePvpBlitzStore.ts), activeStore.ts
│   ├── components/             # CardFace, BattleUnitTile, MatchupPreviewModal, ThiefEncounterModal, WelcomeScreen, PvpBlitzTopBar, SettingsModal
│   ├── screens/                # Hub, Campaign, Battle, DeckBuilder, CardForge, Summon, Collection, PvpLobby, PvpLockIn, PvpBattle, FreeDuel
│   ├── utils/                  # bgMusic.ts, sfx.ts (Web Audio), battleLogExport.ts, pvpTransport.ts (trystero WebRTC), freeDuelDecksStorage.ts
│   └── __tests__/              # Vitest suites for data schema, battle rules, Thief Hunt, Friend PvP, Free Duel engine/storage, and audio/migrations
├── GAME_SPEC.md                # Complete authoritative game design & combat specification
├── FEATURE_ROADMAP.md          # Phased roadmap & Ground Rules for future expansions
├── AI_STUDIO_GUIDE.md          # Workflow guide for Google AI Studio + GitHub syncing
└── PROMPTS.md                  # Standing rules & reference prompts for AI Studio Build mode
```

---

## Static Hosting (AI Studio / GitHub Pages / Cloudflare / Vercel)

`vite.config.ts` uses `base: './'` and all card, portrait, and music URLs resolve through `import.meta.env.BASE_URL`. The compiled `dist/` directory works out-of-the-box on both root domains and subpath deployments (`https://<user>.github.io/Chronicles-of-Lineria/`) with zero backend or environment variables required.

---

## Documentation

- **[GAME_SPEC.md](GAME_SPEC.md)** — Authoritative rules, formulas, 43-skill reference, economy tables, campaign roster, Thief Hunt mechanics, and TypeScript schemas.
- **[FEATURE_ROADMAP.md](FEATURE_ROADMAP.md)** — Phased feature roadmap (Phase 1 & Phase 4A completed; Runes, Card Evolution, Boss Invasion, Elemental Towers, and Draft Trial planned).
- **[AI_STUDIO_GUIDE.md](AI_STUDIO_GUIDE.md)** — Guide for importing, iterating, and syncing between Google AI Studio and GitHub.
- **[PROMPTS.md](PROMPTS.md)** — Standing engineering rules and phase prompts for AI-assisted iteration.
