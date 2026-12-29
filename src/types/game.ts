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
  burnDamage?: number; // PURE damage per turn for active burn (50 Fireball, 60 Meteor Storm)
  burnSourceId?: string;
  poisonSourceId?: string;
  statMultiplier?: number;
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
