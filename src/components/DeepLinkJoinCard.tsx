import { Swords } from 'lucide-react';

interface DeepLinkJoinCardProps {
  roomCode: string;
  nameInput: string;
  onNameChange: (value: string) => void;
  onCancel: () => void;
  onJoin: () => void;
}

export function DeepLinkJoinCard({
  roomCode,
  nameInput,
  onNameChange,
  onCancel,
  onJoin,
}: DeepLinkJoinCardProps) {
  return (
    <div className="min-h-screen bg-[#080c16] text-slate-100 flex items-center justify-center p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onJoin();
        }}
        className="w-full max-w-md rounded-2xl border border-amber-500/45 bg-[#101727] p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl border border-amber-500/45 bg-amber-500/15 flex items-center justify-center text-amber-300 shrink-0">
            <Swords className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Friend Duel Invite
            </div>
            <h1 className="font-display text-xl font-bold text-slate-100">
              Join Room <span className="font-mono text-amber-300">{roomCode}</span>
            </h1>
          </div>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          Confirm your display name to join your friend&apos;s Wait Lounge. Your Solo Campaign
          save will not be modified.
        </p>

        <div>
          <label
            htmlFor="deeplink-name"
            className="block text-xs font-semibold text-slate-300 mb-1.5"
          >
            Display Name
          </label>
          <input
            id="deeplink-name"
            type="text"
            maxLength={28}
            autoFocus
            value={nameInput}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="Warden of Lineria"
            className="w-full rounded-xl border border-slate-700 focus:border-amber-400 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-300 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap"
          >
            <Swords className="w-4 h-4" />
            Join Wait Lounge
          </button>
        </div>
      </form>
    </div>
  );
}