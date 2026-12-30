import { useEffect, useState } from 'react';
import { Menu, Music, Settings, VolumeX, X } from 'lucide-react';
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
import { WelcomeScreen } from './components/WelcomeScreen';
import type { ThiefEncounter } from './engine/thiefHunt';
import type { CampaignStage } from './types/game';
import { useGameStore } from './store/useGameStore';
import { bgMusic } from './utils/bgMusic';
import { playSfx, setGlobalSfxVolume } from './utils/sfx';

const NAV_ITEMS: Array<{ id: Exclude<ScreenId, 'battle' | 'collection'>; label: string }> = [
  { id: 'hub', label: 'Hub' },
  { id: 'campaign', label: 'Campaign' },
  { id: 'deck', label: 'War Deck' },
  { id: 'forge', label: 'Card Forge' },
  { id: 'summon', label: 'Summon' },
];

export default function App() {
  const [showWelcome, setShowWelcome] = useState(true);
  const [screen, setScreen] = useState<ScreenId>('hub');
  const startThiefChase = useGameStore((s) => s.startThiefChase);
  const musicEnabled = useGameStore((s) => s.musicEnabled);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const setMusicEnabled = useGameStore((s) => s.setMusicEnabled);
  const [activeStageNumber, setActiveStageNumber] = useState<number>(1);
  const [previewStageNumber, setPreviewStageNumber] = useState<number | null>(null);
  const [pendingThief, setPendingThief] = useState<ThiefEncounter | null>(null);
  const [activeThief, setActiveThief] = useState<ThiefEncounter | null>(null);
  const [thiefBattleResolved, setThiefBattleResolved] = useState(false);
  const [pendingNavTarget, setPendingNavTarget] = useState<ScreenId | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    bgMusic.sync({
      mode: showWelcome ? 'intro' : 'gameplay',
      enabled: musicEnabled,
      volume: musicVolume,
    });
  }, [showWelcome, musicEnabled, musicVolume]);

  useEffect(() => {
    setGlobalSfxVolume(sfxVolume);
  }, [sfxVolume]);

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

  const performNavigate = (target: ScreenId) => {
    setScreen(target);
    setPreviewStageNumber(null);
    setActiveThief(null);
    setThiefBattleResolved(false);
    setPendingThief(null);
    setPendingNavTarget(null);
    setMobileMenuOpen(false);
  };

  // Guard top navigation during an unresolved Thief Hunt so players cannot accidentally
  // forfeit their 200 Gold stake without seeing the retreat warning.
  const handleNavigate = (target: ScreenId) => {
    if (screen === 'battle' && activeThief && !thiefBattleResolved) {
      setPendingNavTarget(target);
      setMobileMenuOpen(false);
      return;
    }
    performNavigate(target);
  };

  const handlePreviewStage = (stageNumber: number) => {
    setShowWelcome(false);
    setPreviewStageNumber(stageNumber);
    setMobileMenuOpen(false);
  };

  const handleStartStage = (stageNumber: number) => {
    setShowWelcome(false);
    setPreviewStageNumber(null);
    setActiveThief(null);
    setThiefBattleResolved(false);
    setPendingThief(null);
    setPendingNavTarget(null);
    setActiveStageNumber(stageNumber);
    setScreen('battle');
    setMobileMenuOpen(false);
  };

  const handleCatchThief = () => {
    if (!pendingThief) return;
    const takenGold = startThiefChase();
    setActiveThief({ ...pendingThief, stakeGold: takenGold });
    setThiefBattleResolved(false);
    setPendingThief(null);
    setPreviewStageNumber(null);
    setPendingNavTarget(null);
    setScreen('battle');
    setMobileMenuOpen(false);
  };

  const handleLetThiefGo = () => {
    setPendingThief(null);
  };

  if (showWelcome) {
    return (
      <WelcomeScreen
        onEnterHub={() => {
          setShowWelcome(false);
          setScreen('hub');
        }}
        onQuickBattle={(stageNumber) => {
          setShowWelcome(false);
          setScreen('hub');
          setPreviewStageNumber(stageNumber);
        }}
      />
    );
  }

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
              onClick={() => {
                setMusicEnabled(!musicEnabled);
                playSfx('click', sfxEnabled);
              }}
              aria-pressed={musicEnabled}
              aria-label={musicEnabled ? 'Mute background music' : 'Unmute background music'}
              title={musicEnabled ? 'Music On (click to mute)' : 'Music Off (click to play)'}
              className={`p-2 rounded-lg border transition-colors shrink-0 ${
                musicEnabled
                  ? 'border-amber-500/45 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200 hover:border-slate-500'
              }`}
            >
              {musicEnabled ? <Music className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Settings</span>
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
            onBattleResolved={() => setThiefBattleResolved(true)}
            onExitToCampaign={() => performNavigate('campaign')}
            onExitToDeck={() => performNavigate('deck')}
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

      {/* Navbar Thief Leave Confirmation Modal */}
      {pendingNavTarget && activeThief && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm leaving Thief Hunt"
        >
          <div className="w-full max-w-sm rounded-xl border border-rose-500/50 bg-[#101624] p-5 shadow-2xl space-y-4">
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-rose-300">
                Leave the Thief Hunt?
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Leaving now lets <strong>{activeThief.enemyName}</strong> escape with your{' '}
                <strong>{activeThief.stakeGold.toLocaleString()} Gold</strong> stake. There is no
                rematch.
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setPendingNavTarget(null)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-semibold text-slate-200"
              >
                Keep Fighting
              </button>
              <button
                type="button"
                onClick={() => performNavigate(pendingNavTarget)}
                className="flex-1 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white"
              >
                Leave Battle
              </button>
            </div>
          </div>
        </div>
      )}

      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onResetComplete={() => {
            performNavigate('hub');
            setShowWelcome(true);
          }}
        />
      )}
    </div>
  );
}
