# Google AI Studio Build Guide — Chronicles of Lineria

Google AI Studio's **Build** mode generates React + TypeScript web apps, which matches this project's stack. No Gemini API key is required because this game runs 100% client-side with zero AI calls.

---

## Path A (Recommended): Import from GitHub

1. Create a new **empty repository** on [github.com](https://github.com) (do not add a README or `.gitignore` on GitHub).
2. On the empty repo page, click **uploading an existing file**.
3. Open your unzipped project folder (the folder containing `package.json`, `index.html`, `src/`, `public/`, etc.) and drag its **contents** into the GitHub upload area.
   - Make sure **`src/`** and **`public/`** are included (dragging folders works in modern browsers).
   - Commit the files directly to `main`.
4. Go to [aistudio.google.com](https://aistudio.google.com) → **Build**.
5. Click the **+** (Add files) menu in the prompt box → **Import from GitHub**, then select your new repository.
6. Confirm the preview shows: **`Chronicles of Lineria — scaffold OK: 100 cards / 36 skills`** and the pixel-art card grid.
7. Open [PROMPTS.md](PROMPTS.md), paste the **Standing Rules** block first, then run **Phase 0 → Phase 5** one prompt at a time.

---

## Path B: Direct ZIP Upload (if available in your UI)

Depending on your AI Studio UI version, the **+** menu may include an **Upload ZIP** / **Upload folder** option:
1. Create a new app in AI Studio → **Build**.
2. Open the **Code** tab and remove any default placeholder files if prompted (or ask the agent to clear them).
3. Upload `aistudio_upload.zip` from the **+** menu.
   - The ZIP places `package.json` directly at the root (no extra nested `aistudio/` folder).
4. Verify the preview loads the 100-card scaffold grid, then follow [PROMPTS.md](PROMPTS.md).

---

## Path C: Fallback (Manual Start)

If neither GitHub import nor ZIP upload is available in your session:
1. Start a new **Build** app in AI Studio.
2. Attach `GAME_SPEC.md`, `src/data/cards.json`, and `src/data/skills.json`, and paste the **Standing Rules** + **Kickoff** prompt from [PROMPTS.md](PROMPTS.md).
3. In the **Code** tab, create `public/assets/cards/` and upload the PNG files from `public/assets/cards/` (1.0 MB total for all 101 PNGs), or keep `cardImageUrl(id)` returning `/assets/cards/${id}.png` and host those PNGs on a CDN/static host later.

---

## Path Map (`GAME_SPEC.md` vs. This Project)

`GAME_SPEC.md` uses the workspace root paths from `d:\loa_game\`. Inside this Vite/AI Studio project, those paths map as follows:

| `GAME_SPEC.md` reference | Path inside this AI Studio project |
| :--- | :--- |
| `data/cards.json` | `src/data/cards.json` |
| `data/skills.json` | `src/data/skills.json` |
| `assets/cards/*.png` | `public/assets/cards/*.png` (served at `/assets/cards/*.png`) |

Always import card/skill data through `src/data/index.ts` and image URLs through `cardImageUrl(id)` and `CARD_BACK_URL`.

---

## Tips While Building in AI Studio

- **One phase at a time:** Paste a single phase prompt from [PROMPTS.md](PROMPTS.md), wait for it to finish, and test in the live preview before pasting the next phase.
- **Checkpoint / revert:** If an edit breaks the preview or tests, use AI Studio's **checkpoint / revert** button rather than letting bad edits pile up.
- **Back up regularly:** Download the project ZIP from AI Studio after each working phase.
- **No API key needed:** The game uses deterministic client-side TypeScript and `localStorage` persistence—never let the agent add Gemini API calls or require environment variables.

---

## Updating Card Art Later

When you add new portrait PNGs to `d:\loa_game\assets\portraits\{cardId}.png`:
1. Rebuild the card faces in `d:\loa_game\`:
   ```bash
   python tools/build_card_faces.py
   ```
2. Refresh the AI Studio folder and `aistudio_upload.zip`:
   ```bash
   python tools/build_aistudio_package.py
   ```
3. Re-upload `public/assets/cards/` (or commit/push the updated PNGs to GitHub and re-sync).
