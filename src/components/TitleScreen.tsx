import type { AIDifficulty, GameMode } from '../game/types';
import { TitleEmblem } from './TitleEmblem';

interface TitleScreenProps {
  mode: GameMode;
  difficulty: AIDifficulty;
  onModeChange: (mode: GameMode) => void;
  onDifficultyChange: (diff: AIDifficulty) => void;
  onQuickStart: () => void;
  onOpenSelect: () => void;
}

export function TitleScreen({
  mode,
  difficulty,
  onModeChange,
  onDifficultyChange,
  onQuickStart,
  onOpenSelect,
}: TitleScreenProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between px-4 sm:px-6 py-4 sm:py-5 pointer-events-none">
      {/* Upper calm negative-space lockup */}
      <div className="flex flex-col items-center pt-1 pointer-events-auto">
        <TitleEmblem className="w-[290px] sm:w-[420px] md:w-[460px] max-w-[90vw] h-auto drop-shadow-[0_10px_20px_rgba(0,0,0,0.65)]" />
      </div>

      {/* Bottom foreground floor CTA strip (keeps center canteen & fighters 100% clear) */}
      <div className="flex flex-col items-center gap-2.5 pb-1 pointer-events-auto">
        {/* Compact Mode & Difficulty Strip */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div
            className="inline-flex items-center gap-1 p-1 bg-[#1A1411]/95 border-2 border-[#4A3A2E] rounded-sm shadow-[0_4px_0_rgba(12,9,7,0.85)]"
            role="group"
            aria-label="Game mode"
          >
            {(
              [
                { id: 'vs_ai', label: '1P vs AI' },
                { id: 'local_2p', label: '2P Local' },
                { id: 'training', label: 'Training' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={mode === item.id}
                onClick={() => onModeChange(item.id)}
                className={`px-3.5 py-1.5 text-sm font-display font-bold tracking-wider uppercase rounded-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  mode === item.id
                    ? 'bg-[#D97706] text-[#140F0C]'
                    : 'text-[#E7D8C9] hover:text-white hover:bg-[#2C221D]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {mode === 'vs_ai' && (
            <div
              className="inline-flex items-center gap-1 p-1 bg-[#1A1411]/95 border-2 border-[#4A3A2E] rounded-sm shadow-[0_4px_0_rgba(12,9,7,0.85)]"
              role="group"
              aria-label="AI Difficulty"
            >
              <span className="px-2 text-[#C8B29A] uppercase tracking-wider font-display font-bold text-xs">
                AI
              </span>
              {(['easy', 'medium', 'hard'] as const).map((diff) => (
                <button
                  key={diff}
                  type="button"
                  aria-pressed={difficulty === diff}
                  onClick={() => onDifficultyChange(diff)}
                  className={`px-2.5 py-1.5 rounded-xs font-display font-bold uppercase tracking-wider text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    difficulty === diff
                      ? 'bg-[#B91C1C] text-white'
                      : 'text-[#D6C4B0] hover:text-white'
                  }`}
                >
                  {diff}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Primary & Secondary Action Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onQuickStart}
            className="min-h-[46px] px-8 py-2 bg-[#D97706] hover:bg-[#F59E0B] active:translate-y-0.5 text-[#140F0C] font-display font-extrabold text-2xl tracking-wider uppercase border-2 border-[#140F0C] rounded-sm shadow-[0_4px_0_#140F0C] transition-transform cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
          >
            Start Fight
          </button>

          <button
            type="button"
            onClick={onOpenSelect}
            className="min-h-[46px] px-6 py-2 bg-[#241B17] hover:bg-[#332721] active:translate-y-0.5 text-[#FAF5EC] font-display font-bold text-2xl tracking-wider uppercase border-2 border-[#C89B62] rounded-sm shadow-[0_4px_0_#140F0C] transition-transform cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            Choose Fighters
          </button>
        </div>

        {/* Single flat, borderless control hint line in bottom safe margin */}
        <p className="text-xs sm:text-sm text-[#EFE5D8] font-medium tracking-wide text-center hud-stroke-sm">
          {mode === 'local_2p'
            ? 'P1: WASD + Shift Sprint + J/K/L/U/I · P2: Arrows + RShift + N/M/,/./Slash (or Num 1-5) · Esc Pause'
            : 'A/D Move · W Jump · Shift Sprint · J Light · K Heavy · L Low Kick · U Block · I Special · Esc Pause'}
        </p>
      </div>
    </div>
  );
}
