import type { InputSnapshot } from './types';

export type TouchAction =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'sprint'
  | 'block'
  | 'light'
  | 'heavy'
  | 'kick'
  | 'special';

export function createEmptyInput(): InputSnapshot {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    sprint: false,
    block: false,
    light: false,
    heavy: false,
    kick: false,
    special: false,
    justUp: false,
    justLight: false,
    justHeavy: false,
    justKick: false,
    justSpecial: false,
  };
}

export class DualInputManager {
  private keys = new Set<string>();
  // Latches super-fast key/touch taps that release between animation frames
  private latchedKeys = new Set<string>();
  private latchedTouch = new Set<TouchAction>();
  private touchHeld: Record<TouchAction, boolean> = {
    left: false,
    right: false,
    up: false,
    down: false,
    sprint: false,
    block: false,
    light: false,
    heavy: false,
    kick: false,
    special: false,
  };

  // Pre-allocated snapshots for zero-GC polling inside the 60Hz loop
  readonly p1: InputSnapshot = createEmptyInput();
  readonly p2: InputSnapshot = createEmptyInput();

  private prevP1 = { up: false, light: false, heavy: false, kick: false, special: false };
  private prevP2 = { up: false, light: false, heavy: false, kick: false, special: false };

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;
  private onVisBound: () => void;

  constructor() {
    this.onKeyDownBound = (e) => {
      // Prevent page scroll on arrow keys & space during combat
      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (!e.repeat) {
        this.latchedKeys.add(e.code);
      }
    };

    this.onKeyUpBound = (e) => {
      this.keys.delete(e.code);
    };

    this.onBlurBound = () => {
      this.clearAll();
    };

    this.onVisBound = () => {
      if (document.hidden) {
        this.clearAll();
      }
    };
  }

  attach(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', this.onKeyDownBound, { passive: false });
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onVisBound);
  }

  detach(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onVisBound);
  }

  clearAll(): void {
    this.keys.clear();
    this.latchedKeys.clear();
    this.latchedTouch.clear();
    (Object.keys(this.touchHeld) as TouchAction[]).forEach((k) => {
      this.touchHeld[k] = false;
    });
  }

  setTouchAction(action: TouchAction, pressed: boolean): void {
    this.touchHeld[action] = pressed;
    if (pressed) {
      this.latchedTouch.add(action);
    }
  }

  poll(singlePlayerMode: boolean): void {
    const k = this.keys;
    const lk = this.latchedKeys;
    const t = this.touchHeld;
    const lt = this.latchedTouch;

    // P1: WASD + J/K/L/U/I + Shift + Android Touch Virtual Pad
    // In single-player mode, also allow Arrow keys for movement convenience
    const p1Left = k.has('KeyA') || lk.has('KeyA') || t.left || lt.has('left') || (singlePlayerMode && (k.has('ArrowLeft') || lk.has('ArrowLeft')));
    const p1Right = k.has('KeyD') || lk.has('KeyD') || t.right || lt.has('right') || (singlePlayerMode && (k.has('ArrowRight') || lk.has('ArrowRight')));
    const p1Up = k.has('KeyW') || lk.has('KeyW') || t.up || lt.has('up') || (singlePlayerMode && (k.has('ArrowUp') || lk.has('ArrowUp') || k.has('Space') || lk.has('Space')));
    const p1Down = k.has('KeyS') || lk.has('KeyS') || t.down || lt.has('down') || (singlePlayerMode && (k.has('ArrowDown') || lk.has('ArrowDown')));
    const p1Sprint = k.has('ShiftLeft') || t.sprint;
    const p1Block = k.has('KeyU') || t.block;
    const p1Light = k.has('KeyJ') || lk.has('KeyJ') || t.light || lt.has('light');
    const p1Heavy = k.has('KeyK') || lk.has('KeyK') || t.heavy || lt.has('heavy');
    const p1Kick = k.has('KeyL') || lk.has('KeyL') || t.kick || lt.has('kick');
    const p1Special = k.has('KeyI') || lk.has('KeyI') || t.special || lt.has('special');

    this.p1.left = p1Left;
    this.p1.right = p1Right;
    this.p1.up = p1Up;
    this.p1.down = p1Down;
    this.p1.sprint = p1Sprint;
    this.p1.block = p1Block;
    this.p1.light = p1Light;
    this.p1.heavy = p1Heavy;
    this.p1.kick = p1Kick;
    this.p1.special = p1Special;

    this.p1.justUp = p1Up && !this.prevP1.up;
    this.p1.justLight = p1Light && !this.prevP1.light;
    this.p1.justHeavy = p1Heavy && !this.prevP1.heavy;
    this.p1.justKick = p1Kick && !this.prevP1.kick;
    this.p1.justSpecial = p1Special && !this.prevP1.special;

    this.prevP1.up = p1Up;
    this.prevP1.light = p1Light;
    this.prevP1.heavy = p1Heavy;
    this.prevP1.kick = p1Kick;
    this.prevP1.special = p1Special;

    // P2: Arrow keys + Numpad 1-5 OR N/M/,/./Slash + RightShift
    const p2Left = k.has('ArrowLeft') || lk.has('ArrowLeft');
    const p2Right = k.has('ArrowRight') || lk.has('ArrowRight');
    const p2Up = k.has('ArrowUp') || lk.has('ArrowUp');
    const p2Down = k.has('ArrowDown') || lk.has('ArrowDown');
    const p2Sprint = k.has('ShiftRight');
    const p2Block = k.has('Numpad4') || k.has('Period');
    const p2Light = k.has('Numpad1') || lk.has('Numpad1') || k.has('KeyN') || lk.has('KeyN');
    const p2Heavy = k.has('Numpad2') || lk.has('Numpad2') || k.has('KeyM') || lk.has('KeyM');
    const p2Kick = k.has('Numpad3') || lk.has('Numpad3') || k.has('Comma') || lk.has('Comma');
    const p2Special = k.has('Numpad5') || lk.has('Numpad5') || k.has('Slash') || lk.has('Slash');

    this.p2.left = p2Left;
    this.p2.right = p2Right;
    this.p2.up = p2Up;
    this.p2.down = p2Down;
    this.p2.sprint = p2Sprint;
    this.p2.block = p2Block;
    this.p2.light = p2Light;
    this.p2.heavy = p2Heavy;
    this.p2.kick = p2Kick;
    this.p2.special = p2Special;

    this.p2.justUp = p2Up && !this.prevP2.up;
    this.p2.justLight = p2Light && !this.prevP2.light;
    this.p2.justHeavy = p2Heavy && !this.prevP2.heavy;
    this.p2.justKick = p2Kick && !this.prevP2.kick;
    this.p2.justSpecial = p2Special && !this.prevP2.special;

    this.prevP2.up = p2Up;
    this.prevP2.light = p2Light;
    this.prevP2.heavy = p2Heavy;
    this.prevP2.kick = p2Kick;
    this.prevP2.special = p2Special;

    // Drain single-tick latched fast presses after sampling
    lk.clear();
    lt.clear();
  }
}
