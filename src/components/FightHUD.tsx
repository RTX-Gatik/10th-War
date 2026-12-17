import { useState } from 'react';
import { Volume2, VolumeX, Pause, RotateCcw, Gamepad2, Maximize2, Minimize2 } from 'lucide-react';
import { FIGHTER_ROSTER } from '../game/roster';
import type { FighterHudSnapshot, GameMode, MatchHudSnapshot } from '../game/types';
import { FighterPortrait } from './FighterPortrait';

interface FightHUDProps {
  hud: MatchHudSnapshot;
  mode: GameMode;
  muted: boolean;
  volume: number;
  showTouchControls: boolean;
  isFullscreen: boolean;
  showRotateHint: boolean;
  onToggleMute: () => void;
  onVolumeChange: (vol: number) => void;
  onToggleTouch: () => void;
  onToggleFullscreen: () => void;
  onPause: () => void;
  onRestart: () => void;
}

export function FightHUD({
  hud,
  mode,
  muted,
  volume,
  showTouchControls,
  isFullscreen,
  showRotateHint,
  onToggleMute,
  onVolumeChange,
  onToggleTouch,
  onToggleFullscreen,
  onPause,
  onRestart,
}: FightHUDProps) {
  const [p1, p2] = hud.fighters;
  const [showAudioPopover, setShowAudioPopover] = useState(false);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4">
      {/* Top Perimeter Fighting Bar */}
      <div className="w-full max-w-[1360px] mx-auto flex flex-col gap-1.5">
        {/* Main Health + Timer Row */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 sm:gap-4">
          {/* P1 Side */}
          <FighterBar
            fighter={p1}
            roundsWon={hud.roundsWon[0]}
            side="left"
            label="P1"
            mode={mode}
          />

          {/* Center Round Timer & Round Badge */}
          <div className="flex flex-col items-center shrink-0">
            <div className="px-3 sm:px-4 py-1 bg-[#1A1411] border-2 border-[#D97706] rounded-sm shadow-[0_3px_0_#0D0A08] flex flex-col items-center">
              <span className="text-[10px] font-display font-bold tracking-widest uppercase text-[#D97706] leading-none">
                {mode === 'training' ? 'TRAIN' : `RND ${hud.roundNumber}`}
              </span>
              <span
                className={`font-mono-num font-bold text-2xl sm:text-3xl leading-none mt-0.5 ${
                  hud.roundTimerSec <= 15 && mode !== 'training'
                    ? 'text-[#F87171]'
                    : 'text-[#FAF5EC]'
                }`}
                data-testid="round-timer"
              >
                {mode === 'training' ? '∞' : String(hud.roundTimerSec).padStart(2, '0')}
              </span>
            </div>
          </div>

          {/* P2 / CPU Side */}
          <FighterBar
            fighter={p2}
            roundsWon={hud.roundsWon[1]}
            side="right"
            label={mode === 'local_2p' ? 'P2' : mode === 'training' ? 'DUMMY' : 'CPU'}
            mode={mode}
          />
        </div>

        {/* Utility Icons + Active Combo Counters Row */}
        <div className="flex items-start justify-between gap-2 pt-0.5">
          {/* P1 Combo Callout */}
          <div className="min-h-[32px] flex items-center">
            {p1.comboCount >= 2 && (
              <div className="flex items-baseline gap-1.5 pl-1">
                <span className="font-display font-extrabold italic text-3xl sm:text-4xl text-[#F59E0B] hud-stroke font-mono-num">
                  {p1.comboCount}
                </span>
                <span className="font-display font-bold uppercase tracking-wider text-sm sm:text-base text-[#FAF5EC] hud-stroke-sm">
                  HIT COMBO
                </span>
              </div>
            )}
          </div>

          {/* Compact Utility Buttons (Audio/Volume, Touch Pad Toggle, Restart, Pause) */}
          <div className="relative flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Sound settings and volume"
              title="Sound & Volume [M to mute]"
              onClick={(e) => {
                e.currentTarget.blur();
                setShowAudioPopover((v) => !v);
              }}
              className="w-9 h-9 flex items-center justify-center bg-[#1B1512]/90 hover:bg-[#2C221D] text-[#FAF5EC] border border-[#5A4638] rounded-sm cursor-pointer"
            >
              {muted || volume <= 0.01 ? (
                <VolumeX className="w-4 h-4 text-[#FCA5A5]" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            {showAudioPopover && (
              <div className="absolute top-11 left-1/2 -translate-x-1/2 w-52 bg-[#1A1411] border-2 border-[#D97706] rounded-sm p-3 shadow-[0_6px_0_rgba(10,7,5,0.85)] z-30 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-display font-bold uppercase tracking-wider text-[#FAF5EC]">
                  <span>Volume</span>
                  <span className="font-mono-num text-[#F59E0B]">
                    {muted ? 'MUTED' : `${Math.round(volume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={muted ? 0 : Math.round(volume * 100)}
                  aria-label="Master Volume"
                  onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                  className="w-full accent-[#D97706] cursor-pointer"
                />
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onToggleMute()}
                    className="flex-1 px-2 py-1 text-xs font-display font-bold uppercase bg-[#2A201B] hover:bg-[#3A2C25] text-[#FAF5EC] border border-[#5A4638] rounded-xs cursor-pointer"
                  >
                    {muted ? 'Unmute' : 'Mute'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAudioPopover(false)}
                    className="px-2.5 py-1 text-xs font-display font-bold uppercase bg-[#D97706] text-[#140F0C] rounded-xs cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              tabIndex={-1}
              aria-label={showTouchControls ? 'Hide touch controls' : 'Show touch controls'}
              title="Toggle Touch Controls"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleTouch();
              }}
              className={`w-9 h-9 flex items-center justify-center border rounded-sm cursor-pointer ${
                showTouchControls
                  ? 'bg-[#D97706] text-[#140F0C] border-[#140F0C]'
                  : 'bg-[#1B1512]/90 hover:bg-[#2C221D] text-[#FAF5EC] border-[#5A4638]'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Landscape'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFullscreen();
              }}
              className={`w-9 h-9 flex items-center justify-center border rounded-sm cursor-pointer ${
                isFullscreen
                  ? 'bg-[#D97706] text-[#140F0C] border-[#140F0C]'
                  : 'bg-[#1B1512]/90 hover:bg-[#2C221D] text-[#FAF5EC] border-[#5A4638]'
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Restart match"
              title="Restart [R]"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="w-9 h-9 flex items-center justify-center bg-[#1B1512]/90 hover:bg-[#2C221D] text-[#FAF5EC] border border-[#5A4638] rounded-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause game"
              title="Pause [Esc / P]"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="w-9 h-9 flex items-center justify-center bg-[#1B1512]/90 hover:bg-[#2C221D] text-[#FAF5EC] border border-[#5A4638] rounded-sm cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* P2 Combo Callout */}
          <div className="min-h-[32px] flex items-center justify-end">
            {p2.comboCount >= 2 && (
              <div className="flex items-baseline gap-1.5 pr-1">
                <span className="font-display font-extrabold italic text-3xl sm:text-4xl text-[#38BDF8] hud-stroke font-mono-num">
                  {p2.comboCount}
                </span>
                <span className="font-display font-bold uppercase tracking-wider text-sm sm:text-base text-[#FAF5EC] hud-stroke-sm">
                  HIT COMBO
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Mobile Portrait Tilt-to-Landscape Fullscreen Helper Pill */}
        {showRotateHint && !isFullscreen && (
          <div className="flex justify-center pt-1 pointer-events-auto">
            <button
              type="button"
              onClick={() => onToggleFullscreen()}
              className="px-3 py-1 bg-[#1B1512]/92 border border-[#F59E0B] text-[#FDE68A] text-[11px] font-display font-bold uppercase tracking-wider rounded-full shadow-[0_3px_10px_rgba(0,0,0,0.65)] cursor-pointer"
            >
              Rotate phone sideways · Tap for Fullscreen
            </button>
          </div>
        )}
      </div>

      {/* Center Announcement Callout (PERIOD 1... FIGHT! / K.O.!) + Unobstructed Bottom-Low Pre-Fight Banter */}
      {(hud.announcement || hud.banterLine) && (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-between pointer-events-none select-none py-4 px-4">
          <div className="my-auto flex flex-col items-center gap-1">
            {hud.announcement && (
              <div className="font-display font-extrabold italic text-4xl sm:text-6xl tracking-wider uppercase text-[#FAF5EC] hud-stroke text-center leading-none">
                {hud.announcement}
              </div>
            )}
            {hud.subAnnouncement && (
              <div className="font-display font-bold text-lg sm:text-2xl tracking-widest uppercase text-[#F59E0B] hud-stroke-sm text-center">
                {hud.subAnnouncement}
              </div>
            )}
          </div>
          {hud.banterLine && hud.roundPhase === 'intro' && (
            <div
              className="mt-auto mb-1 max-w-lg bg-[#1A1411]/92 border-2 border-[#D97706] rounded-sm px-4 py-1.5 shadow-[0_4px_0_rgba(10,7,5,0.85)] text-center"
              data-testid="banter-subtitle"
            >
              <div className="text-[11px] font-display font-extrabold uppercase tracking-widest text-[#F59E0B]">
                {hud.banterLine.speaker}
              </div>
              <div className="font-display font-bold text-sm sm:text-base text-[#FAF5EC] leading-snug mt-0.5">
                &ldquo;{hud.banterLine.hinglish}&rdquo;
              </div>
              <div className="text-[11px] text-[#C8B29A] italic mt-0.5">
                ({hud.banterLine.english})
              </div>
            </div>
          )}
        </div>
      )}

      {/* FightKaro-inspired Live Newsdesk (BREAKING BAKWAS vs TROLL) + BREAKING Ticker */}
      {!showTouchControls && (
        <div className="flex flex-col gap-1">
          {hud.newsDesk && (
            <div className="mx-auto max-w-[960px] w-full hidden sm:grid grid-cols-2 gap-2 text-[11px] leading-tight">
              <div className="flex items-center gap-1.5 bg-[#120D0A]/88 border border-[#D97706]/50 rounded-xs px-2 py-0.5 overflow-hidden">
                <span className="shrink-0 px-1 py-0.5 bg-[#D97706] text-[#140F0C] font-display font-extrabold text-[9px] tracking-wider uppercase rounded-xs">
                  BREAKING BAKWAS
                </span>
                <span className="text-[#FAF5EC] truncate">{hud.newsDesk.anchor}</span>
              </div>
              <div className="flex items-center gap-1.5 bg-[#0F172A]/88 border border-[#38BDF8]/50 rounded-xs px-2 py-0.5 overflow-hidden">
                <span className="shrink-0 px-1 py-0.5 bg-[#0284C7] text-white font-display font-extrabold text-[9px] tracking-wider uppercase rounded-xs">
                  10TH-B TROLL
                </span>
                <span className="text-[#BAE6FD] truncate">{hud.newsDesk.troll}</span>
              </div>
            </div>
          )}

          {hud.tickerText && (
            <div className="mx-auto max-w-[960px] w-full flex items-center bg-[#7F1D1D]/92 border-2 border-[#140F0C] rounded-xs shadow-[0_2px_0_rgba(10,7,5,0.85)] overflow-hidden">
              <span className="shrink-0 px-2.5 py-0.5 bg-[#FACC15] text-[#140F0C] font-display font-black text-[11px] tracking-widest uppercase -skew-x-6 -ml-1 pl-3">
                BREAKING
              </span>
              <span className="px-2.5 text-xs sm:text-[13px] font-semibold text-[#FEF9C3] truncate">
                {hud.tickerText}
              </span>
            </div>
          )}

          <div className="hidden md:flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 text-[11px] font-medium text-[#EFE5D8]/85 hud-stroke-sm px-1">
            <span>P1: WASD Move · Shift Sprint · J Light · K Heavy · L Low · U Block · I Special</span>
            {mode === 'local_2p' ? (
              <span>P2: Arrows Move · RShift Sprint · N/1 Light · M/2 Heavy · ,/3 Low · ./4 Block · / or Num5 Special</span>
            ) : (
              <span>Esc / P Pause · R Restart · M Mute</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function FighterBar({
  fighter,
  roundsWon,
  side,
  label,
  mode,
}: {
  fighter: FighterHudSnapshot;
  roundsWon: number;
  side: 'left' | 'right';
  label: string;
  mode: GameMode;
}) {
  const cfg = FIGHTER_ROSTER[fighter.id];
  const hpPct = Math.max(0, Math.min(100, (fighter.hp / fighter.maxHp) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (fighter.displayHp / fighter.maxHp) * 100));
  const meterPct = Math.max(0, Math.min(100, fighter.meter));
  const isRight = side === 'right';
  const lowHp = hpPct <= 25;

  return (
    <div className={`flex items-start gap-2 ${isRight ? 'flex-row-reverse' : 'flex-row'}`}>
      {/* Square Character Bust Socket */}
      <div
        className={`w-11 h-11 sm:w-14 sm:h-14 border-2 rounded-xs overflow-hidden shrink-0 shadow-[0_3px_0_#0D0A08] ${
          isRight ? 'border-[#38BDF8]' : 'border-[#F59E0B]'
        }`}
      >
        <FighterPortrait id={fighter.id} size="sm" className="w-full h-full" />
      </div>

      {/* Bars & Character Mechanic Strip */}
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        {/* Name + Round Sockets + Numeric HP */}
        <div className={`flex items-center justify-between gap-2 ${isRight ? 'flex-row-reverse' : ''}`}>
          <div className={`flex items-baseline gap-1.5 min-w-0 ${isRight ? 'flex-row-reverse' : ''}`}>
            <span className="font-display font-extrabold text-lg sm:text-2xl uppercase tracking-wide text-[#FAF5EC] hud-stroke-sm leading-none truncate">
              {fighter.name}
            </span>
            <span className="text-[11px] font-display font-bold uppercase text-[#E2C8A8] hud-stroke-sm">
              {label}
            </span>
          </div>

          <div className={`flex items-center gap-2 shrink-0 ${isRight ? 'flex-row-reverse' : ''}`}>
            {/* Best-of-3 Round Win Sockets */}
            {mode !== 'training' && (
              <div className="flex items-center gap-1" aria-label={`${fighter.name} rounds won: ${roundsWon}`}>
                {[0, 1].map((idx) => (
                  <span
                    key={idx}
                    className={`w-3 h-3 rounded-xs border border-[#140F0C] ${
                      roundsWon > idx
                        ? isRight
                          ? 'bg-[#38BDF8]'
                          : 'bg-[#F59E0B]'
                        : 'bg-[#261E19]'
                    }`}
                  />
                ))}
              </div>
            )}
            <span
              className="text-xs font-mono-num font-bold text-[#FAF5EC] hud-stroke-sm"
              data-testid={side === 'left' ? 'p1-hp' : 'p2-hp'}
            >
              {fighter.hp}
            </span>
          </div>
        </div>

        {/* Main FightKaro-inspired Slanted Health Bar with Delayed Trailing Damage Ghost */}
        <div
          className={`relative h-4 sm:h-5 bg-[#1B1411] border-2 border-[#120D0A] shadow-[0_3px_0_rgba(0,0,0,0.72)] overflow-hidden ${
            isRight ? 'skew-x-12' : '-skew-x-12'
          }`}
        >
          {/* Ghost bar */}
          <div
            className={`absolute top-0 bottom-0 bg-[#FDE68A] ${isRight ? 'right-0' : 'left-0'}`}
            style={{ width: `${ghostPct}%` }}
          />
          {/* Live HP fill */}
          <div
            className={`absolute top-0 bottom-0 ${
              lowHp
                ? 'bg-gradient-to-r from-[#DC2626] to-[#EF4444]'
                : isRight
                  ? 'bg-gradient-to-l from-[#38BDF8] to-[#0284C7]'
                  : 'bg-gradient-to-r from-[#EA580C] to-[#FBBF24]'
            } ${isRight ? 'right-0' : 'left-0'}`}
            style={{ width: `${hpPct}%` }}
          />
          {/* Crisp top sheen */}
          <div className="absolute inset-x-0 top-0 h-[35%] bg-white/20" />
        </div>

        {/* Tricolor Shakti-inspired Special Meter Bar + Cooldown + Character-Specific Trait Readout */}
        <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-0.5 ${isRight ? 'flex-row-reverse' : ''}`}>
          <div
            className={`relative h-2.5 w-24 sm:w-40 bg-[#1B1411] border border-[#120D0A] overflow-hidden shrink-0 ${
              isRight ? 'skew-x-12' : '-skew-x-12'
            }`}
          >
            <div
              className={`absolute top-0 bottom-0 ${isRight ? 'right-0' : 'left-0'}`}
              style={{
                width: `${meterPct}%`,
                background:
                  fighter.specialCooldownSec > 0
                    ? '#475569'
                    : meterPct >= 40
                      ? 'linear-gradient(90deg, #FF9933 0%, #FFFFFF 50%, #138808 100%)'
                      : cfg.palette.energy,
              }}
            />
          </div>

          <span
            className={`text-[11px] font-mono-num font-bold hud-stroke-sm whitespace-nowrap ${
              fighter.specialCooldownSec > 0 ? 'text-[#FDE047]' : 'text-[#EFE5D8]'
            }`}
            data-testid={side === 'left' ? 'p1-special-status' : 'p2-special-status'}
          >
            {fighter.specialCooldownSec > 0
              ? `CD ${fighter.specialCooldownSec.toFixed(1)}s`
              : meterPct >= 40
                ? `SHAKTI FULL (${meterPct})`
                : `SHAKTI ${meterPct}`}
          </span>

          {/* Character-Specific Live Mechanic Indicators */}
          <CharacterTraitCue fighter={fighter} />
        </div>
      </div>
    </div>
  );
}

function CharacterTraitCue({ fighter }: { fighter: FighterHudSnapshot }) {
  const cfg = FIGHTER_ROSTER[fighter.id];

  // Clear visual indicator whenever this fighter is confused by Bacchesh's prank!
  if (fighter.confused) {
    return (
      <span
        className="text-[11px] font-mono-num font-extrabold text-[#FDE047] hud-stroke-sm whitespace-nowrap"
        data-testid="confused-indicator"
      >
        CONFUSED {fighter.confusedSec.toFixed(1)}s
      </span>
    );
  }

  if (cfg.hasSprintStamina) {
    return (
      <span
        className={`text-[11px] font-mono-num font-bold hud-stroke-sm whitespace-nowrap ${
          fighter.exhausted ? 'text-[#FB923C]' : 'text-[#86EFAC]'
        }`}
      >
        {fighter.exhausted ? `TIRED ${fighter.stamina}%` : `STM ${fighter.stamina}%`}
      </span>
    );
  }

  if (cfg.periodicFreezeTicks) {
    return (
      <span
        className={`text-[11px] font-mono-num font-bold hud-stroke-sm whitespace-nowrap ${
          fighter.isFrozen
            ? 'text-[#38BDF8]'
            : fighter.freezeWarning
              ? 'text-[#BAE6FD]'
              : 'text-[#CBD5E1]'
        }`}
      >
        {fighter.isFrozen
          ? `FROZEN ${fighter.freezeCountdownSec.toFixed(1)}s`
          : `ICE ${fighter.freezeCountdownSec.toFixed(1)}s`}
      </span>
    );
  }

  if (cfg.periodicStumbleTicks) {
    return (
      <span
        className={`text-[11px] font-mono-num font-bold hud-stroke-sm whitespace-nowrap ${
          fighter.stumbleWarning ? 'text-[#FACC15]' : 'text-[#CBD5E1]'
        }`}
      >
        TRIP {fighter.stumbleCountdownSec.toFixed(1)}s
      </span>
    );
  }

  if (cfg.comboFinisherVulnerable) {
    return (
      <span
        className={`text-[11px] font-mono-num font-bold hud-stroke-sm whitespace-nowrap ${
          fighter.tejuComboChains >= 3 ? 'text-[#FDE047]' : 'text-[#FCA5A5]'
        }`}
      >
        CHAIN {fighter.tejuComboChains}/3
      </span>
    );
  }

  if (cfg.cannotBlockLow) {
    return (
      <span className="text-[11px] font-display font-bold uppercase text-[#FBBF24] hud-stroke-sm whitespace-nowrap hidden sm:inline">
        NO LOW GUARD
      </span>
    );
  }

  if (cfg.restrictedVision) {
    return (
      <span className="text-[11px] font-display font-bold uppercase text-[#D8B4FE] hud-stroke-sm whitespace-nowrap hidden sm:inline">
        60% FOCUS
      </span>
    );
  }

  return null;
}
