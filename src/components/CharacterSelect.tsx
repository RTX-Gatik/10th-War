import { useState } from 'react';
import { BOSS_ROSTER_ORDER, FIGHTER_ROSTER, STUDENT_ROSTER_ORDER } from '../game/roster';
import type { AIDifficulty, FighterId, GameMode, StageId } from '../game/types';
import { FighterPortrait } from './FighterPortrait';

const STAGE_OPTIONS: Array<{ id: StageId; label: string; tag: string }> = [
  { id: 'canteen', label: 'Campus Canteen', tag: 'Original' },
  { id: 'kv_gate', label: 'KV Balaghat Gate', tag: 'School' },
  { id: 'rooftop', label: 'School Rooftop', tag: 'Sunset' },
  { id: 'sports', label: 'Sports Ground', tag: 'Stadium' },
];

interface CharacterSelectProps {
  p1Id: FighterId;
  p2Id: FighterId;
  mode: GameMode;
  difficulty: AIDifficulty;
  stageId: StageId;
  onSelectP1: (id: FighterId) => void;
  onSelectP2: (id: FighterId) => void;
  onModeChange: (mode: GameMode) => void;
  onDifficultyChange: (diff: AIDifficulty) => void;
  onStageChange: (stage: StageId) => void;
  onStartFight: () => void;
  onBack: () => void;
  onHoverCue: () => void;
  onSelectCue: () => void;
}

export function CharacterSelect({
  p1Id,
  p2Id,
  mode,
  difficulty,
  stageId,
  onSelectP1,
  onSelectP2,
  onModeChange,
  onDifficultyChange,
  onStageChange,
  onStartFight,
  onBack,
  onHoverCue,
  onSelectCue,
}: CharacterSelectProps) {
  const [pickingSlot, setPickingSlot] = useState<0 | 1>(0);
  const [hoveredId, setHoveredId] = useState<FighterId | null>(null);

  const inspectedId = hoveredId ?? (pickingSlot === 0 ? p1Id : p2Id);
  const inspected = FIGHTER_ROSTER[inspectedId];
  const p1 = FIGHTER_ROSTER[p1Id];
  const p2 = FIGHTER_ROSTER[p2Id];

  const handleCardClick = (id: FighterId) => {
    onSelectCue();
    if (pickingSlot === 0) {
      onSelectP1(id);
    } else {
      onSelectP2(id);
    }
  };

  return (
    <div className="fixed inset-0 z-30 bg-[#15110E]/96 flex flex-col overflow-hidden">
      {/* Compact top bar: Back, Screen Title, Mode & Difficulty */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-[#3A2D24] bg-[#1C1612] shrink-0">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-3.5 py-1.5 text-sm font-display font-bold uppercase tracking-wider text-[#E7D8C9] hover:text-white bg-[#2A201B] hover:bg-[#382B24] border border-[#4E3D31] rounded-sm cursor-pointer whitespace-nowrap shrink-0"
          >
            Back
          </button>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-wider uppercase text-[#FAF5EC] whitespace-nowrap -skew-x-6">
              Fighter Select
            </h1>
            <span className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-display font-extrabold uppercase tracking-widest bg-[#DC2626] text-white rounded-xs -skew-x-6">
              10th-B Akhada
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Mode Switch */}
          <div className="inline-flex items-center gap-1 p-0.5 bg-[#120E0C] border border-[#4A3A2E] rounded-sm">
            {(
              [
                { id: 'vs_ai', label: '1P vs AI' },
                { id: 'local_2p', label: '2P Local' },
                { id: 'training', label: 'Training' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={mode === m.id}
                onClick={() => {
                  onSelectCue();
                  onModeChange(m.id);
                }}
                className={`px-3 py-1.5 text-xs sm:text-sm font-display font-bold uppercase tracking-wider rounded-xs cursor-pointer whitespace-nowrap shrink-0 ${
                  mode === m.id
                    ? 'bg-[#D97706] text-[#140F0C]'
                    : 'text-[#D6C4B0] hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Difficulty Switch (1P vs AI) */}
          {mode === 'vs_ai' && (
            <div className="inline-flex items-center gap-1 p-0.5 bg-[#120E0C] border border-[#4A3A2E] rounded-sm">
              {(['easy', 'medium', 'hard'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={difficulty === d}
                  onClick={() => {
                    onSelectCue();
                    onDifficultyChange(d);
                  }}
                  className={`px-2.5 py-1.5 text-xs sm:text-sm font-display font-bold uppercase tracking-wider rounded-xs cursor-pointer whitespace-nowrap shrink-0 ${
                    difficulty === d
                      ? 'bg-[#B91C1C] text-white'
                      : 'text-[#D6C4B0] hover:text-white'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Split Workspace: Left = 7-Fighter Roster Grid + Matchup Bar, Right = Fighter Dossier */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden roster-scroll">
        {/* Left Column: Matchup Slots + Responsive Fighter & Boss Grid */}
        <div className="lg:col-span-7 lg:min-h-0 lg:overflow-y-auto roster-scroll flex flex-col justify-between p-4 lg:p-5 gap-3.5 border-b lg:border-b-0 lg:border-r border-[#33271F]">
          {/* Active Picking Slot Selector (P1 vs P2/CPU) */}
          <div className="relative grid grid-cols-2 gap-3 sm:gap-5 items-stretch">
            <button
              type="button"
              aria-label="Choose Player 1 slot"
              onClick={() => {
                onSelectCue();
                setPickingSlot(0);
              }}
              className={`flex items-center gap-3 p-2.5 sm:p-3 rounded-sm border-2 text-left transition-colors cursor-pointer ${
                pickingSlot === 0
                  ? 'bg-gradient-to-r from-[#382311] to-[#231810] border-[#F59E0B] shadow-[0_3px_0_#92400E]'
                  : 'bg-[#1D1612] border-[#3E3026] hover:border-[#6B5342]'
              }`}
            >
              <FighterPortrait
                id={p1Id}
                size="sm"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-xs border border-[#140F0C] shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F59E0B] uppercase tracking-wider">
                  Player 1 {pickingSlot === 0 ? '· Picking' : ''}
                </div>
                <div className="font-display font-extrabold text-xl sm:text-2xl text-[#FAF5EC] truncate">
                  {p1.name}
                </div>
                <div className="text-xs text-[#C6B39E] truncate">{p1.archetype}</div>
              </div>
            </button>

            {/* Center FightKaro-style VS Crest */}
            <div className="hidden sm:flex pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-[#DC2626] border-2 border-[#FDE047] shadow-[0_0_16px_rgba(220,38,38,0.85)] items-center justify-center">
              <span className="font-display font-black text-base italic tracking-tight text-white -skew-x-6">
                VS
              </span>
            </div>

            <button
              type="button"
              aria-label="Choose Player 2 slot"
              onClick={() => {
                onSelectCue();
                setPickingSlot(1);
              }}
              className={`flex items-center gap-3 p-2.5 sm:p-3 rounded-sm border-2 text-left transition-colors cursor-pointer ${
                pickingSlot === 1
                  ? 'bg-gradient-to-l from-[#13293A] to-[#131C24] border-[#38BDF8] shadow-[0_3px_0_#0369A1]'
                  : 'bg-[#1D1612] border-[#3E3026] hover:border-[#6B5342]'
              }`}
            >
              <FighterPortrait
                id={p2Id}
                size="sm"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-xs border border-[#140F0C] shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#38BDF8] uppercase tracking-wider">
                  {mode === 'local_2p' ? 'Player 2' : mode === 'training' ? 'Dummy' : `CPU (${difficulty})`}{' '}
                  {pickingSlot === 1 ? '· Picking' : ''}
                </div>
                <div className="font-display font-extrabold text-xl sm:text-2xl text-[#FAF5EC] truncate">
                  {p2.name}
                </div>
                <div className="text-xs text-[#C6B39E] truncate">{p2.archetype}</div>
              </div>
            </button>
          </div>

          {/* 7-Fighter Student Roster Grid */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-display font-extrabold uppercase tracking-widest text-[#C8B29A]">
                10th-B Fighters
              </span>
              <span className="text-[11px] font-mono-num text-[#8F7A65]">
                {STUDENT_ROSTER_ORDER.length} FIGHTERS
              </span>
            </div>
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3"
              role="list"
              aria-label="Fighter roster"
            >
              {STUDENT_ROSTER_ORDER.map((id) => {
                const f = FIGHTER_ROSTER[id];
                const isP1 = p1Id === id;
                const isP2 = p2Id === id;
                const isInspected = inspectedId === id;

                let borderClass = 'border-[#3E3026] hover:border-[#C89B62]';
                if (isP1 && isP2) borderClass = 'border-[#F59E0B] ring-2 ring-[#38BDF8]';
                else if (isP1) borderClass = 'border-[#F59E0B]';
                else if (isP2) borderClass = 'border-[#38BDF8]';
                else if (isInspected) borderClass = 'border-[#E7D8C9]';

                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleCardClick(id)}
                    onMouseEnter={() => {
                      setHoveredId(id);
                      onHoverCue();
                    }}
                    onMouseLeave={() => setHoveredId(null)}
                    onFocus={() => setHoveredId(id)}
                    className={`group relative flex flex-col bg-[#1E1713] border-2 rounded-sm overflow-hidden text-left transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${borderClass}`}
                  >
                    <div className="relative aspect-square w-full">
                      <FighterPortrait id={id} size="md" className="w-full h-full" />
                      {/* Corner P1 / P2 selection markers */}
                      <div className="absolute top-1.5 left-1.5 flex gap-1">
                        {isP1 && (
                          <span className="px-1.5 py-0.5 text-[11px] font-display font-extrabold bg-[#F59E0B] text-[#140F0C] leading-none">
                            P1
                          </span>
                        )}
                        {isP2 && (
                          <span className="px-1.5 py-0.5 text-[11px] font-display font-extrabold bg-[#38BDF8] text-[#0C1924] leading-none">
                            {mode === 'local_2p' ? 'P2' : 'CPU'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="px-2.5 py-2 bg-[#1A1410] border-t border-[#32261E]">
                      <div className="font-display font-extrabold text-lg leading-tight text-[#FAF5EC] truncate">
                        {f.name}
                      </div>
                      <div className="text-[11px] text-[#BFA992] truncate">{f.archetype}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Separate BOSSES Section */}
            <div className="pt-1 border-t border-[#4A201E]">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-[11px] font-display font-black uppercase tracking-widest bg-[#DC2626] text-white rounded-xs -skew-x-6 shadow-[0_2px_0_#7F1D1D]">
                    BOSSES
                  </span>
                  <span className="text-[11px] font-display font-bold uppercase tracking-wider text-[#FACC15]">
                    Supreme Challengers
                  </span>
                </div>
              </div>
              <div
                className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3"
                role="list"
                aria-label="Boss roster"
              >
                {BOSS_ROSTER_ORDER.map((id) => {
                  const f = FIGHTER_ROSTER[id];
                  const isP1 = p1Id === id;
                  const isP2 = p2Id === id;
                  const isInspected = inspectedId === id;

                  let borderClass = 'border-[#991B1B] hover:border-[#FACC15]';
                  if (isP1 && isP2) borderClass = 'border-[#F59E0B] ring-2 ring-[#38BDF8]';
                  else if (isP1) borderClass = 'border-[#F59E0B]';
                  else if (isP2) borderClass = 'border-[#38BDF8]';
                  else if (isInspected) borderClass = 'border-[#FACC15]';

                  return (
                    <button
                      key={id}
                      type="button"
                      data-boss={id}
                      onClick={() => handleCardClick(id)}
                      onMouseEnter={() => {
                        setHoveredId(id);
                        onHoverCue();
                      }}
                      onMouseLeave={() => setHoveredId(null)}
                      onFocus={() => setHoveredId(id)}
                      className={`group relative flex flex-col bg-gradient-to-b from-[#2B1212] to-[#190E0E] border-2 rounded-sm overflow-hidden text-left transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${borderClass}`}
                    >
                      <div className="relative aspect-square w-full">
                        <FighterPortrait id={id} size="md" className="w-full h-full" />
                        <div className="absolute top-1.5 left-1.5 flex gap-1">
                          {isP1 && (
                            <span className="px-1.5 py-0.5 text-[11px] font-display font-extrabold bg-[#F59E0B] text-[#140F0C] leading-none">
                              P1
                            </span>
                          )}
                          {isP2 && (
                            <span className="px-1.5 py-0.5 text-[11px] font-display font-extrabold bg-[#38BDF8] text-[#0C1924] leading-none">
                              {mode === 'local_2p' ? 'P2' : 'CPU'}
                            </span>
                          )}
                        </div>
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 text-[10px] font-display font-black uppercase tracking-wider bg-[#DC2626] text-[#FEF08A] border border-[#FACC15] leading-none -skew-x-6">
                          BOSS
                        </span>
                      </div>
                      <div className="px-2.5 py-2 bg-[#1F0F0F] border-t border-[#5C1D1B]">
                        <div className="font-display font-extrabold text-lg leading-tight text-[#FEF08A] truncate">
                          {f.name}
                        </div>
                        <div className="text-[11px] text-[#FCA5A5] truncate">{f.archetype}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Launch Action Row + Arena Stage Picker */}
          <div className="sticky bottom-0 z-10 -mx-4 px-4 py-3 sm:mx-0 sm:px-0 sm:py-0 sm:pt-2 bg-[#15110E]/95 sm:bg-transparent backdrop-blur-xs sm:backdrop-blur-none flex flex-wrap items-center justify-between gap-3 border-t border-[#33271F]">
            <div className="flex flex-col gap-1.5">
              <div className="text-xs sm:text-sm text-[#C8B29A]">
                Matchup: <span className="text-[#F59E0B] font-semibold">{p1.name}</span>{' '}
                <span className="text-[#EF4444] font-display font-bold">VS</span>{' '}
                <span className="text-[#38BDF8] font-semibold">{p2.name}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Select battle stage">
                <span className="text-[11px] font-display font-bold uppercase tracking-wider text-[#9A8571] mr-0.5">
                  Arena:
                </span>
                {STAGE_OPTIONS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    aria-pressed={stageId === st.id}
                    data-stage={st.id}
                    onClick={() => {
                      onSelectCue();
                      onStageChange(st.id);
                    }}
                    className={`px-2.5 py-1 text-xs font-display font-bold uppercase tracking-wider rounded-xs border cursor-pointer transition-colors ${
                      stageId === st.id
                        ? 'bg-[#F59E0B] text-[#140F0C] border-[#FDE68A]'
                        : 'bg-[#1C1612] text-[#D6C4B0] border-[#4A3A2E] hover:border-[#C89B62] hover:text-white'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              data-start="true"
              onClick={onStartFight}
              className="min-h-[48px] px-9 py-2.5 bg-gradient-to-b from-[#F59E0B] to-[#D97706] hover:from-[#FBBF24] hover:to-[#F59E0B] active:translate-y-0.5 text-[#140F0C] font-display font-black text-2xl tracking-wider uppercase border-2 border-[#140F0C] rounded-sm shadow-[0_4px_0_#140F0C] cursor-pointer whitespace-nowrap shrink-0 -skew-x-3"
            >
              Fight!
            </button>
          </div>
        </div>

        {/* Right Column: Interactive Fighter Dossier Preview */}
        <div className="lg:col-span-5 flex flex-col p-4 sm:p-6 gap-4 bg-[#1A1411] overflow-y-auto roster-scroll">
          {/* Fighter Header & Bust Preview */}
          <div className="flex items-start gap-4">
            <FighterPortrait
              id={inspected.id}
              size="lg"
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-sm border-2 border-[#4E3D31] shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#D97706]">
                {inspected.archetype} · {inspected.maxHp} HP
              </div>
              <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-[#FAF5EC] leading-none mt-1">
                {inspected.name}
              </h2>
              <p className="text-sm text-[#D6C4B0] mt-1">{inspected.epithet}</p>

              {/* Compact Stat Bars */}
              <div className="grid grid-cols-3 gap-2 mt-3 text-[11px] font-mono-num text-[#C8B29A]">
                <div>
                  <div className="flex justify-between">
                    <span>SPD</span>
                    <span>{Math.round(inspected.walkSpeed * 14)}</span>
                  </div>
                  <div className="h-1.5 bg-[#2D231C] mt-0.5">
                    <div
                      className="h-full bg-[#F59E0B]"
                      style={{ width: `${Math.min(100, Math.round(inspected.walkSpeed * 14))}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between">
                    <span>RCH</span>
                    <span>{Math.round(inspected.reachMultiplier * 72)}</span>
                  </div>
                  <div className="h-1.5 bg-[#2D231C] mt-0.5">
                    <div
                      className="h-full bg-[#38BDF8]"
                      style={{ width: `${Math.min(100, Math.round(inspected.reachMultiplier * 72))}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between">
                    <span>PWR</span>
                    <span>{Math.round((inspected.attacks.heavy_punch.damage / 120) * 100)}</span>
                  </div>
                  <div className="h-1.5 bg-[#2D231C] mt-0.5">
                    <div
                      className="h-full bg-[#EF4444]"
                      style={{
                        width: `${Math.min(100, Math.round((inspected.attacks.heavy_punch.damage / 120) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Lore */}
          <p className="text-sm leading-relaxed text-[#E5D7C6] border-t border-[#2E241D] pt-3">
            {inspected.lore}
          </p>

          {/* Signature Special & Unique Trait */}
          <div className="grid grid-cols-1 gap-3">
            <div className="p-3 bg-[#221A15] border border-[#443429] rounded-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#F59E0B]">
                Special Move (Key I · 40 Meter)
              </div>
              <div className="font-display font-bold text-xl text-[#FAF5EC] mt-0.5">
                {inspected.specialName}
              </div>
              <p className="text-xs sm:text-sm text-[#D6C4B0] mt-1 leading-relaxed">
                {inspected.specialDesc}
              </p>
            </div>

            <div className="p-3 bg-[#221A15] border border-[#443429] rounded-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#38BDF8]">
                Unique Trait
              </div>
              <div className="font-display font-bold text-xl text-[#FAF5EC] mt-0.5">
                {inspected.uniqueTraitName}
              </div>
              <p className="text-xs sm:text-sm text-[#D6C4B0] mt-1 leading-relaxed">
                {inspected.uniqueTraitDesc}
              </p>
            </div>
          </div>

          {/* Strengths & Weaknesses */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 text-xs sm:text-sm">
            <div>
              <h3 className="font-display font-bold uppercase tracking-wider text-base text-[#86EFAC] mb-1.5">
                Strengths
              </h3>
              <ul className="space-y-1.5 text-[#DED0BF]">
                {inspected.strengths.map((s) => (
                  <li key={s} className="leading-snug">
                    + {s}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-display font-bold uppercase tracking-wider text-base text-[#FCA5A5] mb-1.5">
                Weaknesses
              </h3>
              <ul className="space-y-1.5 text-[#DED0BF]">
                {inspected.weaknesses.map((w) => (
                  <li key={w} className="leading-snug">
                    - {w}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
