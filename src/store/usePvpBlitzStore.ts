import { create } from 'zustand';
import { PVP_MAX_POWERUPS, PVP_POWERUP_BY_ID } from '../data/pvpPowerups';
import { getHeroMaxHp } from '../engine/heroProgression';
import type { PvpPlayerConfig } from '../engine/pvpEngine';
import {
  createSharedGameActions,
  createStarterHero,
  type ActionResult,
  type SharedGameSliceActions,
  type SharedGameSliceData,
} from './gameActionsSlice';

export const PVP_BLITZ_STARTING_GOLD = 1000;
export const PVP_DEFAULT_CAMPAIGN_TOKENS = 20;

export interface PvpBlitzInitOptions {
  heroName?: string;
  campaignTokens?: number;
  startingGold?: number;
}

export interface PvpBlitzStoreState extends SharedGameSliceData, SharedGameSliceActions {
  // Blitz-specific ephemeral state
  campaignTokensRemaining: number;
  campaignTokensMax: number;
  purchasedPowerups: string[];

  // Lifecycle
  initBlitzSession: (options?: PvpBlitzInitOptions) => void;
  resetBlitzSession: () => void;
  spendCampaignToken: () => boolean;
  buyPowerup: (powerupId: string) => ActionResult;
  refundPowerup: (index: number) => ActionResult;
}

function createInitialBlitzData(options?: PvpBlitzInitOptions): SharedGameSliceData & {
  campaignTokensRemaining: number;
  campaignTokensMax: number;
  purchasedPowerups: string[];
} {
  const tokens = Math.max(
    1,
    Math.min(100, Math.floor(options?.campaignTokens ?? PVP_DEFAULT_CAMPAIGN_TOKENS))
  );
  const startingGold = Math.max(
    0,
    Math.min(5000, Math.floor(options?.startingGold ?? PVP_BLITZ_STARTING_GOLD))
  );
  const cleanName = options?.heroName?.trim().slice(0, 28) || 'Warden of Lineria';

  return {
    hero: createStarterHero(cleanName, startingGold),
    clearedStages: [],
    nextInstanceSeq: 7,
    lastBattleLog: null,
    lineriaPullsSince4Plus: 0,
    lineriaPullsSince5: 0,
    thiefWinsWithoutSpawn: 0,
    thiefWinsWithout4Plus: 0,
    campaignTokensRemaining: tokens,
    campaignTokensMax: tokens,
    purchasedPowerups: [],
  };
}

/**
 * Isolated ephemeral in-memory store for Friend PvP (P2P) Stage 1 Blitz Prep & Stage 2 Lock-In.
 * NEVER persists to localStorage and NEVER touches `chronicles-of-lineria-save-v1`.
 */
export const usePvpBlitzStore = create<PvpBlitzStoreState>()((set, get) => ({
  ...createInitialBlitzData(),
  ...createSharedGameActions<PvpBlitzStoreState>(set, get),

  initBlitzSession: (options) => {
    set(createInitialBlitzData(options));
  },

  resetBlitzSession: () => {
    set(createInitialBlitzData());
  },

  spendCampaignToken: () => {
    const { campaignTokensRemaining } = get();
    if (campaignTokensRemaining <= 0) {
      return false;
    }
    set({ campaignTokensRemaining: campaignTokensRemaining - 1 });
    return true;
  },

  buyPowerup: (powerupId) => {
    const { hero, purchasedPowerups } = get();
    const def = Object.prototype.hasOwnProperty.call(PVP_POWERUP_BY_ID, powerupId)
      ? PVP_POWERUP_BY_ID[powerupId]
      : undefined;
    if (!def) {
      return { ok: false, reason: 'Unknown powerup.' };
    }
    if (purchasedPowerups.length >= PVP_MAX_POWERUPS) {
      return { ok: false, reason: `Maximum ${PVP_MAX_POWERUPS} tactical powerups allowed.` };
    }
    if (hero.gold < def.cost) {
      return { ok: false, reason: `Need ${def.cost} Gold (have ${hero.gold}).` };
    }
    set({
      hero: { ...hero, gold: hero.gold - def.cost },
      purchasedPowerups: [...purchasedPowerups, def.id],
    });
    return { ok: true };
  },

  refundPowerup: (index) => {
    const { hero, purchasedPowerups } = get();
    if (index < 0 || index >= purchasedPowerups.length) {
      return { ok: false, reason: 'Powerup not found.' };
    }
    const id = purchasedPowerups[index];
    const def = Object.prototype.hasOwnProperty.call(PVP_POWERUP_BY_ID, id)
      ? PVP_POWERUP_BY_ID[id]
      : undefined;
    if (!def) {
      return { ok: false, reason: 'Unknown powerup.' };
    }
    const next = [...purchasedPowerups];
    next.splice(index, 1);
    set({
      hero: { ...hero, gold: hero.gold + def.cost },
      purchasedPowerups: next,
    });
    return { ok: true };
  },
}));

/**
 * Serializes the current Blitz Hero + War Deck + Tactical Powerups into a `PvpPlayerConfig`
 * ready to send over P2P on Stage 2 Lock-In.
 */
export function buildPvpPlayerConfigFromBlitz(): PvpPlayerConfig {
  const { hero, purchasedPowerups } = usePvpBlitzStore.getState();
  const deck = hero.deckInstanceIds
    .map((id) => hero.ownedCards.find((c) => c.instanceId === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map((owned) => ({
      instanceId: owned.instanceId,
      cardId: owned.definitionId,
      level: owned.level,
    }));

  return {
    name: hero.name,
    level: hero.level,
    maxHp: getHeroMaxHp(hero.level),
    deck,
    powerups: [...purchasedPowerups],
  };
}
