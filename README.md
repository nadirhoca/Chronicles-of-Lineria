# Chronicles of Lineria

A tactical, 100% client-side fantasy lane card battler built with **Vite + React 18 + TypeScript + Tailwind CSS + Zustand**.

## Features
- **100 Illustrated Pixel-Art Cards** across 4 factions (*Kingdom*, *Forest*, *Earth*, *Air*) and 5 star tiers, stored as optimized WebP sprites in `public/assets/cards/` (including `_back.webp`).
- **43 Skills** spanning Passive, Aura, Quick Strike, Active, On-Attack, On-Damaged, and Desperation triggers.
- **Deterministic Seeded Battle Engine** (`src/engine/`): decoupled from React, powered by `mulberry32` PRNG so every battle can be replayed identically from its seed and exported as a JSON/TXT battle log.
- **10-Stage Campaign** with first-clear bonuses (3× Gold, 2× Hero XP) and replay rewards.
- **War Deck Builder, Card Forge & Summon Shop**: upgrade cards with Gold or duplicate sacrifices (Lv 0 → Lv 10), salvage extras for Gold, and summon from Standard or Lineria packs with pity protection.
- **Persistent Local Saves** via Zustand `persist` with schema `version` and `migrate` support (`localStorage`).

## Scripts
```bash
npm install      # Install dependencies (or bun install)
npm run dev      # Start the dev server
npm run build    # Type-check and build for production
npm run preview  # Preview the production build locally
npm test         # Run the Vitest suite
```

## Hosting (GitHub Pages / Static Hosts)
`vite.config.ts` uses `base: './'` and all card image paths resolve via `import.meta.env.BASE_URL`, so the built `dist/` folder deploys cleanly to both root domains and subpath URLs like `https://<user>.github.io/<repo-name>/` with no backend required.

## Docs
- **Game Specification:** [GAME_SPEC.md](GAME_SPEC.md)
