import type {
  FreeDuelAiStyle,
  FreeDuelHeroHpMode,
  FreeDuelRules,
} from '../../engine/freeDuel';

export const AI_STYLES: Array<{ id: FreeDuelAiStyle; label: string; desc: string }> = [
  { id: 'balanced', label: 'Balanced', desc: 'Well-rounded curve & auras' },
  { id: 'aggressive', label: 'Aggressive', desc: 'Fast tempo & heavy burst' },
  { id: 'defensive', label: 'Defensive', desc: 'Healing, shields & control' },
];

export const HERO_HP_MODES: Array<{ id: FreeDuelHeroHpMode; label: string; sub: string }> = [
  { id: 'fast', label: 'Fast', sub: '0.75×' },
  { id: 'auto', label: 'Auto', sub: '1.0×' },
  { id: 'epic', label: 'Epic', sub: '1.35×' },
];

export type SortKey = 'stars_desc' | 'cost_desc' | 'cost_asc' | 'atk_desc' | 'hp_desc';

export function rulesMatchPreset(a: FreeDuelRules, b: FreeDuelRules): boolean {
  if (
    a.costCap !== b.costCap ||
    a.cardLevel !== b.cardLevel ||
    a.starMode !== b.starMode ||
    a.singleton !== b.singleton ||
    a.mirrorMatch !== b.mirrorMatch ||
    a.heroHpMode !== b.heroHpMode
  ) {
    return false;
  }
  const fA = [...a.allowedFactions].sort().join(',');
  const fB = [...b.allowedFactions].sort().join(',');
  if (fA !== fB) return false;
  if (a.starMode === 'custom') {
    const sA = [...a.allowedStars].sort().join(',');
    const sB = [...b.allowedStars].sort().join(',');
    if (sA !== sB) return false;
  }
  return true;
}

export function summarizeRulesLine(rules: FreeDuelRules, turnSeconds: number): string {
  const costText = rules.costCap === null ? 'Unlimited Cost' : `${rules.costCap} Cost`;
  const starText =
    rules.starMode === 'hierarchy'
      ? 'Army Hierarchy'
      : `Stars ${[...rules.allowedStars].sort((a, b) => a - b).map((s) => `${s}★`).join('/')}`;
  const copyText = rules.singleton ? 'Singleton' : '2-Copy';
  const mirrorText = rules.mirrorMatch ? ' · Mirror Match' : '';
  return `${costText} · Lv ${rules.cardLevel} · ${starText} · ${copyText}${mirrorText} · ${turnSeconds}s Turn`;
}