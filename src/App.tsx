import { useState } from 'react';
import { Menu, Settings, X } from 'lucide-react';
import { CAMPAIGN_STAGES, getCampaignStage } from './data/campaignStages';
import { HubScreen, type ScreenId } from './screens/HubScreen';
import { DeckBuilderScreen } from './screens/DeckBuilderScreen';
import { CampaignScreen } from './screens/CampaignScreen';
import { CardForgeScreen } from './screens/CardForgeScreen';
import { SummonScreen } from './screens/SummonScreen';
import { CollectionScreen } from './screens/CollectionScreen';
import { BattleScreen } from './screens/BattleScreen';
import { SettingsModal } from './components/SettingsModal';
import { MatchupPreviewModal } from './components/MatchupPreviewModal';
import { ThiefEncounterModal } from './components/ThiefEncounterModal';
import type { ThiefEncounter } from './engine/thiefHunt';
import type { CampaignStage } from './types/game';
import { useGameStore } from './store/useGameStore';

const NAV_ITEMS: Array<{ id: Exclude<ScreenId, 'battle' | 'collection'>; label: string }> = [
  { id: 'hub', label: 'Hub' },
  { id: 'campaign', label: 'Campaign' },
  { id: 'deck', label: 'War Deck' },
  { id: 'forge', label: 'Card Forge' },
  { id: 'summon', label: 'Summon' },
];

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('hub');
  const startThiefChase = useGameStore((s) => s.startThiefChase);
  const [activeStageNumber, setActiveStageNumber] = useState<number>(1);
  const [previewStageNumber, setPreviewStageNumber] = useState<number | null>(null);
  const [pendingThief, setPendingThief] = useState<ThiefEncounter | null>(null);
  const [activeThief, setActiveThief] = useState<ThiefEncounter | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeStage = getCampaignStage(activeStageNumber) ?? CAMPAIGN_STAGES[0];
  const previewStage =
    previewStageNumber !== null ? getCampaignStage(previewStageNumber) ?? null : null;

  const thiefAsStage: CampaignStage | null = activeThief
    ? {
        stage: 0,
        name: activeThief.enemyName,
        enemyName: activeThief.enemyName,
        enemyLevel: activeThief.enemyLevel,
        enemyMaxHp: activeThief.enemyMaxHp,
        enemyDeck: activeThief.enemyDeck.map(({ cardId, level }) => ({ cardId, level })),
        rewardGold: 0,
        rewardXp: 0,
      }
    : null;

  const handleNavigate = (target: ScreenId) => {
    setScreen(target);
    setPreviewStageNumber(null);
    setActiveThief(null);
    setPendingThief(null);
    setMobileMenuOpen(false);
  };

  const handlePreviewStage = (stageNumber: number) => {
    setPreviewStageNumber(stageNumber);
    setMobileMenuOpen(false);
  };

  const handleStartStage = (stageNumber: number) => {
    setPreviewStageNumber(null);
    setActiveThief(null);
    setPendingThief(null);
    setActiveStageNumber(stageNumber);
    setScreen('battle');
    setMobileMenuOpen(false);
  };

  const handleCatchThief = () => {
    if (!pendingThief) return;
    const takenGold = startThiefChase();
    setActiveThief({ ...pendingThief, stakeGold: takenGold });
    setPendingThief(null);
    setPreviewStageNumber(null);
    setScreen('battle');
    setMobileMenuOpen(false);
  };

  const handleLetThiefGo = () => {
    setPendingThief(null);
  };

  return (
    <div className="min-h-screen bg-[#0b0f1a] text-slate-100 flex flex-col">
      {/* Three-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0b0f1a]/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleNavigate('hub')}
            className="font-display text-lg sm:text-xl font-bold tracking-wide text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
          >
            Chronicles of Lineria
          </button>

          {/* Zone 2: 5 Concise Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive =
                screen === item.id || (screen === 'battle' && item.id === 'campaign');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-amber-400 text-amber-300'
                      : 'border-transparent text-slate-300 hover:text-slate-100 hover:border-slate-600'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Utility Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="md:hidden p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Responsive Mobile Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-slate-800 bg-[#0d1322] px-4 py-3 flex flex-wrap gap-2"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    isActive
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleNavigate('collection')}
              className={`px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                screen === 'collection'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 hover:text-white'
              }`}
            >
              Codex
            </button>
          </nav>
        )}
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {screen === 'hub' && (
          <HubScreen onNavigate={handleNavigate} onStartStage={handlePreviewStage} />
        )}
        {screen === 'campaign' && (
          <CampaignScreen
            onLaunchStage={handlePreviewStage}
            onGoToDeck={() => handleNavigate('deck')}
          />
        )}
        {screen === 'deck' && <DeckBuilderScreen />}
        {screen === 'forge' && <CardForgeScreen />}
        {screen === 'summon' && <SummonScreen />}
        {screen === 'collection' && <CollectionScreen />}
        {screen === 'battle' && (
          <BattleScreen
            key={activeThief ? `thief-${activeThief.id}` : `stage-${activeStage.stage}`}
            stage={thiefAsStage ?? activeStage}
            thiefEncounter={activeThief}
            onThiefEncounter={(encounter) => setPendingThief(encounter)}
            onExitToCampaign={() => handleNavigate('campaign')}
            onExitToDeck={() => handleNavigate('deck')}
            onNextStage={handlePreviewStage}
          />
        )}
      </main>

      {previewStage && (
        <MatchupPreviewModal
          stage={previewStage}
          onClose={() => setPreviewStageNumber(null)}
          onFight={handleStartStage}
          onEditDeck={() => handleNavigate('deck')}
        />
      )}

      {pendingThief && (
        <ThiefEncounterModal
          encounter={pendingThief}
          onCatch={handleCatchThief}
          onLetGo={handleLetThiefGo}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onResetComplete={() => handleNavigate('hub')}
        />
      )}
    </div>
  );
}
