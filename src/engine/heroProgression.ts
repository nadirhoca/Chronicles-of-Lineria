export const MAX_HERO_LEVEL = 100;

function clampLevel(level: number): number {
  return Math.max(0, Math.min(MAX_HERO_LEVEL, Math.floor(level)));
}

/**
 * War Deck Cost Cap by Hero Level:
 * - Lv 0 - 10:  10 + L * 2          (10 -> 30; Lv 1 = 12, Lv 5 = 20, Lv 10 = 30)
 * - Lv 11 - 20: 30 + (L - 10) * 3   (33 -> 60)
 * - Lv 21 - 40: 60 + (L - 20) * 3   (63 -> 120)
 * - Lv 41 - 70: 120 + (L - 40) * 2  (122 -> 180)
 * - Lv 71 - 100: 180 + (L - 70)     (181 -> 210)
 */
export function getMaxDeckCost(level: number): number {
  const l = clampLevel(level);
  if (l <= 10) return 10 + l * 2;
  if (l <= 20) return 30 + (l - 10) * 3;
  if (l <= 40) return 60 + (l - 20) * 3;
  if (l <= 70) return 120 + (l - 40) * 2;
  return 180 + (l - 70);
}

/**
 * War Deck Slot Cap by Hero Level (GAME_SPEC.md §4):
 * - Lv 0 - 4: 3
 * - Lv 5 - 10: 4
 * - Lv 11 - 15: 5
 * - Lv 16 - 20: 6
 * - Lv 21 - 29: 7
 * - Lv 30 - 44: 8
 * - Lv 45 - 59: 9
 * - Lv 60 - 100: 10
 */
export function getMaxDeckSlots(level: number): number {
  const l = clampLevel(level);
  if (l <= 4) return 3;
  if (l <= 10) return 4;
  if (l <= 15) return 5;
  if (l <= 20) return 6;
  if (l <= 29) return 7;
  if (l <= 44) return 8;
  if (l <= 59) return 9;
  return 10;
}

/**
 * Hero Max HP by Hero Level (GAME_SPEC.md §4):
 * - Lv 0 - 10: 1000 + L * 120 (1,000 -> 2,200)
 * - Lv 11 - 20: 2200 + (L - 10) * 150 (2,350 -> 3,700)
 * - Lv 21 - 40: 3700 + (L - 20) * 180 (3,880 -> 7,300)
 * - Lv 41 - 70: 7300 + (L - 40) * 200 (7,500 -> 13,300)
 * - Lv 71 - 100: 13300 + (L - 70) * 250 (13,550 -> 20,800)
 */
export function getHeroMaxHp(level: number): number {
  const l = clampLevel(level);
  if (l <= 10) return 1000 + l * 120;
  if (l <= 20) return 2200 + (l - 10) * 150;
  if (l <= 40) return 3700 + (l - 20) * 180;
  if (l <= 70) return 7300 + (l - 40) * 200;
  return 13300 + (l - 70) * 250;
}

/**
 * Flattened XP required to advance from Level L to Level L + 1.
 * Returns 0 when already at Level 100.
 */
export function getXpForNextLevel(level: number): number {
  const l = clampLevel(level);
  if (l >= MAX_HERO_LEVEL) return 0;
  if (l <= 10) return 100 + l * 40;
  if (l <= 20) return 500 + (l - 10) * 50;
  if (l <= 40) return 1000 + (l - 20) * 60;
  if (l <= 70) return 2200 + (l - 40) * 75;
  return 4450 + (l - 70) * 100;
}

export interface XpApplicationResult {
  level: number;
  xp: number;
  levelsGained: number;
}

/**
 * Applies gained XP to a Hero's level and current XP, capping cleanly at Lv 100.
 */
export function applyXp(level: number, xp: number, gained: number): XpApplicationResult {
  let currentLevel = clampLevel(level);
  let currentXp = Math.max(0, Math.floor(xp)) + Math.max(0, Math.floor(gained));
  let levelsGained = 0;

  while (currentLevel < MAX_HERO_LEVEL) {
    const needed = getXpForNextLevel(currentLevel);
    if (needed <= 0 || currentXp < needed) break;
    currentXp -= needed;
    currentLevel += 1;
    levelsGained += 1;
  }

  if (currentLevel >= MAX_HERO_LEVEL) {
    currentLevel = MAX_HERO_LEVEL;
    currentXp = 0;
  }

  return { level: currentLevel, xp: currentXp, levelsGained };
}
