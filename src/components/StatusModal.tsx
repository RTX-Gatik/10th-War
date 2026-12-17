import { Volume2, VolumeX } from 'lucide-react';
import { FIGHTER_ROSTER } from '../game/roster';
import type { GameMode, MatchHudSnapshot } from '../game/types';
import { FighterPortrait } from './FighterPortrait';

interface StatusModalProps {
  variant: 'paused' | 'gameover';
  hud: MatchHudSnapshot;
  mode: GameMode;
  muted?: boolean;
  volume?: number;
  onToggleMute?: () => void;
  onVolumeChange?: (vol: number) => void;
  onResume?: () => void;
  onRematch: () => void;
  onCharacterSelect: () => void;
  onTitle: () => void;
}

export function StatusModal({
  variant,
  hud,
  mode,
  muted = false,
  volume = 0.8,
  onToggleMute,
  onVolumeChange,
  onResume,
  onRematch,
  onCharacterSelect,
  onTitle,
}: StatusModalProps) {
  if (variant === 'paused') {
    return (
      <div
        className="fixed inset-0 z-40 bg-[#0F0B09]/78 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Game Paused"
      >
        <div className="w-full max-w-sm bg-[#1C1612] border-2 border-[#D97706] rounded-sm shadow-[0_18px_40px_rgba(0,0,0,0.78)] p-6 flex flex-col gap-5">
          <div className="text-center">
            <h2 className="font-display font-extrabold text-4xl uppercase tracking-wider text-[#FAF5EC]">
              Paused
            </h2>
            <p className="text-sm text-[#C8B29A] mt-1">
              {hud.fighters[0].name} vs {hud.fighters[1].name} ·{' '}
              {mode === 'training' ? 'Training Mode' : `Round ${hud.roundNumber}`}
            </p>
          </div>

          {/* Sound Settings & Master Volume */}
          {onVolumeChange && onToggleMute && (
            <div className="p-3 bg-[#15100D] border border-[#3E3026] rounded-sm flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-display font-bold uppercase tracking-wider text-[#D6C4B0]">
                  Sound &amp; Volume
                </span>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-display font-bold uppercase bg-[#2A201B] hover:bg-[#3A2C25] text-[#FAF5EC] border border-[#5A4638] rounded-xs cursor-pointer"
                >
                  {muted || volume <= 0.01 ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-[#FCA5A5]" />
                      <span>Muted</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span className="font-mono-num">{Math.round(volume * 100)}%</span>
                    </>
                  )}
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={muted ? 0 : Math.round(volume * 100)}
                aria-label="Pause Menu Master Volume"
                onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                className="w-full accent-[#D97706] cursor-pointer"
              />
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="min-h-[46px] w-full px-5 py-2.5 bg-[#D97706] hover:bg-[#F59E0B] text-[#140F0C] font-display font-extrabold text-xl uppercase tracking-wider border-2 border-[#140F0C] rounded-sm cursor-pointer"
            >
              Resume Fight
            </button>
            <button
              type="button"
              onClick={onRematch}
              className="min-h-[44px] w-full px-5 py-2.5 bg-[#2A201B] hover:bg-[#3A2C25] text-[#FAF5EC] font-display font-bold text-lg uppercase tracking-wider border border-[#5A4638] rounded-sm cursor-pointer"
            >
              Restart Match
            </button>
            <button
              type="button"
              onClick={onCharacterSelect}
              className="min-h-[44px] w-full px-5 py-2.5 bg-[#2A201B] hover:bg-[#3A2C25] text-[#FAF5EC] font-display font-bold text-lg uppercase tracking-wider border border-[#5A4638] rounded-sm cursor-pointer"
            >
              Character Select
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="min-h-[44px] w-full px-5 py-2.5 bg-transparent hover:bg-[#261D18] text-[#C8B29A] hover:text-white font-display font-bold text-lg uppercase tracking-wider border border-[#3E3026] rounded-sm cursor-pointer"
            >
              Title Screen
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Match Over (Victory / Defeat)
  const winnerIdx = hud.winnerSlot === 1 ? 1 : 0;
  const winner = hud.fighters[winnerIdx];
  const winnerCfg = FIGHTER_ROSTER[winner.id];
  const isPlayerVictory = mode === 'local_2p' || winnerIdx === 0;
  const heading =
    mode === 'local_2p'
      ? `${winner.name} Wins!`
      : isPlayerVictory
        ? 'Victory!'
        : 'Defeat';

  return (
    <div
      className="fixed inset-0 z-40 bg-[#0F0B09]/82 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Match Result"
    >
      <div className="w-full max-w-md bg-[#1C1612] border-2 border-[#D97706] rounded-sm shadow-[0_18px_40px_rgba(0,0,0,0.82)] p-6 flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <FighterPortrait
            id={winner.id}
            size="md"
            className="w-20 h-20 rounded-xs border-2 border-[#F59E0B] shrink-0"
          />
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 mb-1">
              <span className="px-2 py-0.5 text-[11px] font-display font-black uppercase tracking-widest bg-[#DC2626] text-[#FEF08A] border border-[#FACC15] rounded-xs -skew-x-6">
                GHEE KHATAM!
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-[#F59E0B] truncate">
                {hud.koReason || 'Match Complete'}
              </span>
            </div>
            <h2 className="font-display font-extrabold text-4xl uppercase tracking-wider text-[#FAF5EC] leading-none mt-1">
              {heading}
            </h2>
            <p className="text-sm text-[#D6C4B0] mt-1 truncate">
              {winnerCfg.name} — {winnerCfg.epithet}
            </p>
          </div>
        </div>

        {/* Schoolyard Hinglish Match End / Victory Callout */}
        {hud.victoryCallout && (
          <div
            className="px-3.5 py-2.5 bg-[#15100D] border-l-4 border-[#F59E0B] rounded-xs"
            data-testid="victory-callout"
          >
            <div className="font-display font-extrabold text-lg uppercase tracking-wide text-[#FDE047] leading-tight">
              &ldquo;{hud.victoryCallout.hinglish}&rdquo;
            </div>
            <div className="text-xs text-[#C8B29A] italic mt-0.5">
              {hud.victoryCallout.english}
            </div>
          </div>
        )}

        {/* 3 Clean Tabular-Nums Match Stats */}
        <div className="grid grid-cols-3 gap-2.5 border-y border-[#352921] py-3.5 text-center">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#BFA992]">Rounds</div>
            <div className="font-mono-num font-bold text-xl text-[#FAF5EC] mt-0.5">
              {hud.roundsWon[0]} - {hud.roundsWon[1]}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#BFA992]">P1 Max Combo</div>
            <div className="font-mono-num font-bold text-xl text-[#F59E0B] mt-0.5">
              {hud.fighters[0].maxComboDealt} Hits
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#BFA992]">P1 Damage</div>
            <div className="font-mono-num font-bold text-xl text-[#FAF5EC] mt-0.5">
              {hud.fighters[0].totalDamageDealt}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRematch}
            className="min-h-[46px] flex-1 px-5 py-2.5 bg-[#D97706] hover:bg-[#F59E0B] text-[#140F0C] font-display font-extrabold text-xl uppercase tracking-wider border-2 border-[#140F0C] rounded-sm cursor-pointer whitespace-nowrap"
          >
            Play Again
          </button>
          <button
            type="button"
            onClick={onCharacterSelect}
            className="min-h-[46px] flex-1 px-4 py-2.5 bg-[#2A201B] hover:bg-[#3A2C25] text-[#FAF5EC] font-display font-bold text-lg uppercase tracking-wider border border-[#5A4638] rounded-sm cursor-pointer whitespace-nowrap"
          >
            Fighters
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="min-h-[46px] px-4 py-2.5 bg-transparent hover:bg-[#261D18] text-[#C8B29A] hover:text-white font-display font-bold text-lg uppercase tracking-wider border border-[#3E3026] rounded-sm cursor-pointer whitespace-nowrap"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
}
