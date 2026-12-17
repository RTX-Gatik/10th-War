import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { TouchAction } from '../game/input';

interface TouchControlsProps {
  onAction: (action: TouchAction, pressed: boolean) => void;
  specialReady: boolean;
  specialCooldownSec?: number;
}

const STICK_RADIUS = 58;
const KNOB_MAX = 36;

export function TouchControls({
  onAction,
  specialReady,
  specialCooldownSec = 0,
}: TouchControlsProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const activeStickState = useRef({
    left: false,
    right: false,
    up: false,
    down: false,
    sprint: false,
  });
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintingUI, setSprintingUI] = useState(false);

  const releaseAllStickDirections = () => {
    const prev = activeStickState.current;
    (['left', 'right', 'up', 'down', 'sprint'] as const).forEach((dir) => {
      if (prev[dir]) {
        onAction(dir, false);
        prev[dir] = false;
      }
    });
    setKnobOffset({ x: 0, y: 0 });
    setSprintingUI(false);
  };

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    const clamped = Math.min(KNOB_MAX, dist);
    const angle = Math.atan2(dy, dx);
    setKnobOffset({
      x: Math.cos(angle) * clamped,
      y: Math.sin(angle) * clamped,
    });

    // Single left-thumb ergonomics: slide left/right to move, push rim to auto-sprint, flick up/down to jump/crouch
    const next = {
      left: dx < -13,
      right: dx > 13,
      up: dy < -23,
      down: dy > 24 && Math.abs(dy) >= Math.abs(dx) * 0.65,
      sprint: Math.abs(dx) > STICK_RADIUS * 0.68,
    };

    const prev = activeStickState.current;
    (['left', 'right', 'up', 'down', 'sprint'] as const).forEach((dir) => {
      if (next[dir] !== prev[dir]) {
        onAction(dir, next[dir]);
        prev[dir] = next[dir];
      }
    });
    setSprintingUI(next.sprint);
  };

  const bindButton = (action: TouchAction) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        if (e.currentTarget.setPointerCapture) {
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture issues on synthetic pointers
      }
      onAction(action, true);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onAction(action, false);
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onAction(action, false);
    },
  });

  const canCastSpecial = specialReady && specialCooldownSec <= 0;

  return (
    <div
      style={{
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
      }}
      className="fixed inset-x-0 bottom-0 z-30 pointer-events-none select-none touch-none flex items-end justify-between sm:px-7 sm:pb-6"
      data-testid="touch-controls"
    >
      {/* Left Thumb Zone: One-Thumb Virtual Joystick (Move + Edge Auto-Sprint + Jump + Crouch) */}
      <div className="pointer-events-auto flex flex-col items-center gap-1 touch-none origin-bottom-left [@media(max-height:460px)]:scale-[0.82]">
        <div
          ref={padRef}
          role="application"
          aria-label="Movement Joystick — Slide left or right, push edge to sprint, up to jump, down to crouch"
          data-testid="touch-joystick"
          onPointerDown={(e) => {
            e.preventDefault();
            stickPointerIdRef.current = e.pointerId;
            try {
              e.currentTarget.setPointerCapture?.(e.pointerId);
            } catch {
              // Ignore synthetic pointer capture
            }
            updateStickFromPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (stickPointerIdRef.current !== e.pointerId) return;
            e.preventDefault();
            updateStickFromPointer(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (stickPointerIdRef.current !== e.pointerId) return;
            e.preventDefault();
            stickPointerIdRef.current = null;
            releaseAllStickDirections();
          }}
          onPointerCancel={(e) => {
            if (stickPointerIdRef.current !== e.pointerId) return;
            e.preventDefault();
            stickPointerIdRef.current = null;
            releaseAllStickDirections();
          }}
          className={`relative w-32 h-32 sm:w-36 sm:h-36 rounded-full border-2 backdrop-blur-xs flex items-center justify-center shadow-[0_6px_20px_rgba(0,0,0,0.6)] transition-colors touch-none ${
            sprintingUI
              ? 'bg-[#2B1B0C]/85 border-[#FACC15]'
              : 'bg-[#14100D]/80 border-[#6B5342]'
          }`}
        >
          {/* Directional guide cues */}
          <span className="pointer-events-none absolute top-1.5 text-[10px] font-display font-bold tracking-wider uppercase text-[#E2C8A8]/75">
            JUMP
          </span>
          <span className="pointer-events-none absolute bottom-1.5 text-[10px] font-display font-bold tracking-wider uppercase text-[#E2C8A8]/75">
            DUCK
          </span>
          <span className="pointer-events-none absolute left-2 text-sm font-display font-black text-[#E2C8A8]/80">
            ◀
          </span>
          <span className="pointer-events-none absolute right-2 text-sm font-display font-black text-[#E2C8A8]/80">
            ▶
          </span>

          {/* Inner Thumb Knob */}
          <div
            style={{
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
            className={`pointer-events-none w-14 h-14 rounded-full border-2 shadow-[0_4px_10px_rgba(0,0,0,0.7)] flex items-center justify-center ${
              sprintingUI
                ? 'bg-gradient-to-b from-[#FDE047] to-[#EA580C] border-white text-[#140F0C]'
                : 'bg-gradient-to-b from-[#D97706] to-[#92400E] border-[#FDE68A] text-[#FAF5EC]'
            }`}
          >
            <span className="font-display font-black text-[10px] tracking-wider uppercase">
              {sprintingUI ? 'RUN' : 'MOVE'}
            </span>
          </div>
        </div>
      </div>

      {/* Right Thumb Zone: FightKaro-Style Ergonomic 1-Thumb Radial Combat Arc */}
      <div className="pointer-events-auto relative w-44 h-40 sm:w-48 sm:h-44 touch-none origin-bottom-right [@media(max-height:460px)]:scale-[0.82]">
        {/* Top-Left of Arc: Block Shield */}
        <button
          type="button"
          aria-label="Block"
          {...bindButton('block')}
          className="absolute left-2 top-5 w-12 h-12 rounded-full bg-[#1B2432]/92 active:bg-[#38BDF8] active:scale-95 text-[#BAE6FD] active:text-[#0C1924] border-2 border-[#38BDF8]/80 font-display font-extrabold text-xs shadow-[0_4px_0_#0D0A08] transition-transform touch-none"
        >
          BLK
        </button>

        {/* Top-Right of Arc: FightKaro Shakti Special Orb */}
        <button
          type="button"
          aria-label="Special Attack"
          {...bindButton('special')}
          style={
            canCastSpecial
              ? { background: 'linear-gradient(135deg, #FF9933 0%, #FFFFFF 50%, #138808 100%)' }
              : undefined
          }
          className={`absolute right-1 top-0 w-15 h-15 rounded-full border-2 font-display font-black text-xs shadow-[0_4px_0_#0D0A08] active:scale-95 transition-transform touch-none ${
            canCastSpecial
              ? 'text-[#140F0C] border-[#FDE047] ring-2 ring-[#FACC15]/70'
              : 'bg-[#251A2E]/88 text-[#9CA3AF] border-[#4B3A59]'
          }`}
        >
          {specialCooldownSec > 0 ? `${specialCooldownSec.toFixed(0)}s` : 'SUPER'}
        </button>

        {/* Bottom-Left of Arc: Low Kick */}
        <button
          type="button"
          aria-label="Low Kick"
          {...bindButton('kick')}
          className="absolute left-0 bottom-2 w-13 h-13 rounded-full bg-[#1A2922]/92 active:bg-[#10B981] active:scale-95 text-[#A7F3D0] active:text-[#140F0C] border-2 border-[#10B981]/80 font-display font-extrabold text-xs shadow-[0_4px_0_#0D0A08] transition-transform touch-none"
        >
          LOW
        </button>

        {/* Center-Mid of Arc: Heavy Strike */}
        <button
          type="button"
          aria-label="Heavy Punch"
          {...bindButton('heavy')}
          className="absolute left-15 bottom-12 w-14 h-14 rounded-full bg-[#451414]/92 active:bg-[#EF4444] active:scale-95 text-[#FECACA] active:text-[#140F0C] border-2 border-[#EF4444] font-display font-black text-sm shadow-[0_4px_0_#0D0A08] transition-transform touch-none"
        >
          HEAVY
        </button>

        {/* Natural Thumb Anchor (Bottom-Right): Big Light Attack Button */}
        <button
          type="button"
          aria-label="Light Punch"
          {...bindButton('light')}
          className="absolute right-0 bottom-0 w-17 h-17 rounded-full bg-gradient-to-b from-[#F59E0B] to-[#D97706] active:scale-95 text-[#140F0C] border-2 border-[#FEF3C7] font-display font-black text-base shadow-[0_5px_0_#0D0A08] transition-transform touch-none"
        >
          ATK
        </button>
      </div>
    </div>
  );
}
