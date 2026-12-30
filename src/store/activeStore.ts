import { createContext, useContext } from 'react';
import type { HeroProfile } from '../types/game';
import type { ThiefTier } from '../engine/thiefHunt';
import type { BattleLogRecord } from '../utils/battleLogExport';
import {
  useGameStore,
  type ActionResult,
  type PackType,
  type SalvageResult,
  type SummonResult,
  type ThiefVictoryClaimResult,
  type VictoryClaimResult,
} from './useGameStore';
import { usePvpBlitzStore } from './usePvpBlitzStore';

export type ActiveStoreMode = 'solo' | 'pvp_blitz';

export interface ActiveGameStoreView {
  hero: HeroProfile;
  clearedStages: number[];
  nextInstanceSeq: number;
  lastBattleLog: BattleLogRecord | null;
  lineriaPullsSince4Plus: number;
  lineriaPullsSince5: number;
  thiefWinsWithoutSpawn: number;
  thiefWinsWithout4Plus: number;

  setHeroName: (name: string) => void;
  addCardToDeck: (instanceId: string) => ActionResult;
  removeCardFromDeck: (instanceId: string) => void;
  upgradeCardWithGold: (instanceId: string) => ActionResult;
  upgradeCardWithDuplicate: (targetInstanceId: string, fodderInstanceId: string) => ActionResult;
  salvageCard: (instanceId: string) => SalvageResult;
  summonPack: (packType: PackType) => SummonResult;
  claimBattleVictory: (
    stageNumber: number | null,
    rewardGold: number,
    rewardXp: number,
    thiefRngSeed?: number
  ) => VictoryClaimResult;
  startThiefChase: () => number;
  claimThiefVictory: (
    tier: ThiefTier,
    stakeGold: number,
    rngSeed?: number
  ) => ThiefVictoryClaimResult;
  saveBattleLog: (record: BattleLogRecord) => void;
}

export const ActiveStoreContext = createContext<ActiveStoreMode>('solo');

export function useGameMode(): ActiveStoreMode {
  return useContext(ActiveStoreContext);
}

/**
 * Reads gameplay state from either the permanent Solo Campaign store (`useGameStore`)
 * or the isolated in-memory PvP Blitz store (`usePvpBlitzStore`), depending on context.
 * Calls both Zustand hooks unconditionally to satisfy React's Rules of Hooks.
 */
export function useActiveGameStore<T>(selector: (state: ActiveGameStoreView) => T): T {
  const mode = useContext(ActiveStoreContext);
  const soloValue = useGameStore(selector);
  const blitzValue = usePvpBlitzStore(selector);
  return mode === 'pvp_blitz' ? blitzValue : soloValue;
}

export function getActiveGameState(mode: ActiveStoreMode): ActiveGameStoreView {
  return mode === 'pvp_blitz' ? usePvpBlitzStore.getState() : useGameStore.getState();
}
