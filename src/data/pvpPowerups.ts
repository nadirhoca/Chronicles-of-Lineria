import powerupsJson from './pvpPowerups.json';

export type PvpPowerupEffectType = 'cd_reduce' | 'unit_shield' | 'extra_deploy' | 'hero_heal';
export type PvpPowerupTargetType = 'none' | 'deck_cooling' | 'ally_unit';

export interface PvpPowerupDefinition {
  id: string;
  name: string;
  cost: number;
  effectType: PvpPowerupEffectType;
  value: number;
  targetType: PvpPowerupTargetType;
  description: string;
}

export const PVP_MAX_POWERUPS = 3;

export const PVP_POWERUPS: PvpPowerupDefinition[] =
  powerupsJson as unknown as PvpPowerupDefinition[];

export const PVP_POWERUP_BY_ID: Record<string, PvpPowerupDefinition> = Object.assign(
  Object.create(null) as Record<string, PvpPowerupDefinition>,
  Object.fromEntries(PVP_POWERUPS.map((p) => [p.id, p]))
);

export function getPvpPowerup(id: string): PvpPowerupDefinition {
  const def = Object.prototype.hasOwnProperty.call(PVP_POWERUP_BY_ID, id)
    ? PVP_POWERUP_BY_ID[id]
    : undefined;
  if (!def) {
    throw new Error(`Unknown PvP powerup id: ${id}`);
  }
  return def;
}
