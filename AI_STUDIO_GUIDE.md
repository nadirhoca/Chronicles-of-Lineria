# Google AI Studio Workflow Guide — Chronicles of Lineria

Google AI Studio's **Build** mode natively supports this project's **React 18 + TypeScript + Vite 5 + Tailwind CSS + Zustand** stack. No Gemini API key or backend is required — **Chronicles of Lineria** runs 100% client-side in the browser.

- **GitHub Repository:** `https://github.com/nadirhoca/Chronicles-of-Lineria`
- **Live App:** `https://chronicles-of-lineria.ai.studio`

---

## 1. Importing or Syncing with GitHub in AI Studio

1. Open [aistudio.google.com](https://aistudio.google.com) → **Build**.
2. Import or connect **`nadirhoca/Chronicles-of-Lineria`** (`main` branch).
3. Verify the live preview loads the **Welcome Screen** (`Chronicles of Lineria`) with background music controls, 100 WebP pixel-art cards, and 43 skills.

---

## 2. Developing New Features

The core game (100 cards, 43 skills, 10-stage Campaign, Card Forge, Summon Altar, Welcome Screen, Background Music, Battle Readability, Thief Hunt, Friend PvP, and Free Duel) is already implemented.

When building new features in AI Studio:
1. Reference `GAME_SPEC.md` and keep each change focused and isolated.
2. Test the feature in the live preview, run `npm test` and `npm run build`, and commit via PR before starting the next feature.

---

## 3. Asset & Data Paths Reference

Always access game data and static assets through `src/data/index.ts` and `import.meta.env.BASE_URL` so subpath deployments (such as GitHub Pages) continue to work cleanly:

| Asset / Data | Repository Path | Runtime Helper |
| :--- | :--- | :--- |
| **100 Card Definitions** | `src/data/cards.json` | `CARDS`, `CARD_BY_ID`, `getCard(id)` in `src/data/index.ts` |
| **43 Skill Definitions** | `src/data/skills.json` | `SKILLS`, `SKILL_BY_ID`, `getSkill(id)` in `src/data/index.ts` |
| **101 WebP Card Sprites** | `public/assets/cards/{id}.webp` + `_back.webp` | `cardImageUrl(id)`, `CARD_BACK_URL` |
| **Thief Portrait** | `public/assets/thief.png` | `THIEF_IMAGE_URL` |
| **Soundtrack MP3s** | `public/assets/music/bgmusic01..05.mp3` | `bgMusic` controller in `src/utils/bgMusic.ts` |

---

## 4. Best Practices in AI Studio

- **One phase per prompt:** Keep changes focused and verifiable. Use AI Studio's checkpoint/revert if an edit introduces regressions.
- **Protect existing saves:** Whenever adding persisted fields to `useGameStore.ts`, increment `persist` `version` (currently `version: 4` → next is `version: 5`), populate safe defaults in `migrateGameState`, and add a Vitest migration test.
- **Keep `src/engine/` pure:** Never allow `Math.random()`, `Date.now()`, or React imports inside `src/engine/`; all battle randomness must advance `BattleState.rngState` via `src/engine/rng.ts`.
