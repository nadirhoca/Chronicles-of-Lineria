export interface ArenaTheme {
  label: string;
  arenaBg: string;
  topGlow: string;
  bottomGlow: string;
  borderAccent: string;
  badgeClass: string;
}

export function getArenaTheme(stageNumber: number, isThief: boolean): ArenaTheme {
  if (isThief) {
    return {
      label: 'Midnight Ambush',
      arenaBg: 'bg-gradient-to-b from-[#170f1e] via-[#101321] to-[#111524]',
      topGlow: 'bg-rose-500/15',
      bottomGlow: 'bg-amber-500/12',
      borderAccent: 'border-rose-500/35',
      badgeClass: 'border-rose-500/40 bg-rose-950/50 text-rose-200',
    };
  }
  switch (stageNumber) {
    case 1:
    case 3:
      return {
        label: 'Kingdom Frontier',
        arenaBg: 'bg-gradient-to-b from-[#11192c] via-[#0d1424] to-[#101727]',
        topGlow: 'bg-amber-500/12',
        bottomGlow: 'bg-sky-500/10',
        borderAccent: 'border-amber-500/25',
        badgeClass: 'border-amber-500/35 bg-amber-950/40 text-amber-200',
      };
    case 2:
    case 4:
      return {
        label: 'Iron & Ashlands',
        arenaBg: 'bg-gradient-to-b from-[#1a1418] via-[#111420] to-[#101622]',
        topGlow: 'bg-orange-500/14',
        bottomGlow: 'bg-amber-500/10',
        borderAccent: 'border-orange-500/30',
        badgeClass: 'border-orange-500/35 bg-orange-950/40 text-orange-200',
      };
    case 5:
    case 8:
      return {
        label: 'Sylvan Wilds',
        arenaBg: 'bg-gradient-to-b from-[#0e1c1a] via-[#0d1522] to-[#0f1920]',
        topGlow: 'bg-emerald-500/14',
        bottomGlow: 'bg-teal-500/10',
        borderAccent: 'border-emerald-500/30',
        badgeClass: 'border-emerald-500/35 bg-emerald-950/40 text-emerald-200',
      };
    case 6:
      return {
        label: 'Tempest Heights',
        arenaBg: 'bg-gradient-to-b from-[#0f192e] via-[#0c1425] to-[#0f182a]',
        topGlow: 'bg-sky-400/16',
        bottomGlow: 'bg-indigo-500/12',
        borderAccent: 'border-sky-400/30',
        badgeClass: 'border-sky-400/35 bg-sky-950/45 text-sky-200',
      };
    case 7:
    case 10:
      return {
        label: 'Imperial Sanctum',
        arenaBg: 'bg-gradient-to-b from-[#191626] via-[#101424] to-[#141728]',
        topGlow: 'bg-amber-400/16',
        bottomGlow: 'bg-amber-500/12',
        borderAccent: 'border-amber-400/35',
        badgeClass: 'border-amber-400/40 bg-amber-950/45 text-amber-200',
      };
    case 9:
      return {
        label: 'Obsidian Spire',
        arenaBg: 'bg-gradient-to-b from-[#1b111c] via-[#11121f] to-[#121524]',
        topGlow: 'bg-rose-500/16',
        bottomGlow: 'bg-orange-500/10',
        borderAccent: 'border-rose-500/30',
        badgeClass: 'border-rose-500/35 bg-rose-950/45 text-rose-200',
      };
    default:
      return {
        label: 'Lineria Arena',
        arenaBg: 'bg-[#0d1424]',
        topGlow: 'bg-amber-500/10',
        bottomGlow: 'bg-emerald-500/10',
        borderAccent: 'border-slate-700',
        badgeClass: 'border-slate-700 bg-slate-900/70 text-slate-300',
      };
  }
}
