import { useCallback, useEffect, useRef, useState } from 'react';
import { CharacterSelect } from './components/CharacterSelect';
import { FightHUD } from './components/FightHUD';
import { StatusModal } from './components/StatusModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { AudioController } from './game/audio';
import { FightingGameEngine } from './game/engine';
import { DualInputManager, type TouchAction } from './game/input';
import { ArenaRenderer } from './game/renderer';
import { FIGHTER_ROSTER, ROSTER_ORDER } from './game/roster';
import type {
  AIDifficulty,
  FighterId,
  GameMode,
  MatchHudSnapshot,
  ScreenPhase,
  StageId,
} from './game/types';

function shouldAutostart(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  return coarsePointer || window.innerWidth <= 920 || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
}

function detectLandscape(): boolean {
  if (typeof window === 'undefined') return true;
  return window.innerWidth >= window.innerHeight;
}

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function tryEnterFullscreenAndLandscape(): void {
  if (typeof document === 'undefined') return;
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  const lockLandscape = () => {
    const orientation = screen.orientation as
      | (ScreenOrientation & { lock?: (o: string) => Promise<void> })
      | undefined;
    orientation?.lock?.('landscape')?.catch(() => {});
  };
  if (!getFullscreenElement()) {
    try {
      const p = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
      if (p && typeof (p as Promise<void>).then === 'function') {
        (p as Promise<void>).then(lockLandscape).catch(() => {});
      } else {
        lockLandscape();
      }
    } catch {
      // Browser blocked automatic fullscreen outside direct gesture
    }
  } else {
    lockLandscape();
  }
}

export default function App() {
  const initialAutostart = shouldAutostart();
  const [phase, setPhase] = useState<ScreenPhase>(initialAutostart ? 'playing' : 'title');
  const [mode, setMode] = useState<GameMode>('vs_ai');
  const [difficulty, setDifficulty] = useState<AIDifficulty>('medium');
  const [p1Id, setP1Id] = useState<FighterId>('gg');
  const [p2Id, setP2Id] = useState<FighterId>('bacchesh');
  const [stageId, setStageId] = useState<StageId>('canteen');
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(detectTouchDevice);
  const [isLandscape, setIsLandscape] = useState<boolean>(detectLandscape);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => Boolean(getFullscreenElement()));
  const [showTouchControls, setShowTouchControls] = useState<boolean>(detectTouchDevice);

  // Singleton engine, renderer, audio, and dual-input refs (never recreated on React re-renders)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<AudioController | null>(null);
  const engineRef = useRef<FightingGameEngine | null>(null);
  const rendererRef = useRef<ArenaRenderer | null>(null);
  const inputRef = useRef<DualInputManager | null>(null);

  if (!audioRef.current) audioRef.current = new AudioController();
  if (!engineRef.current) {
    const eng = new FightingGameEngine('gg', 'bacchesh', audioRef.current);
    if (initialAutostart) {
      eng.startMatch('gg', 'bacchesh', 'vs_ai', 'medium', true);
    }
    engineRef.current = eng;
  }
  if (!rendererRef.current) rendererRef.current = new ArenaRenderer();
  if (!inputRef.current) inputRef.current = new DualInputManager();

  const [hud, setHud] = useState<MatchHudSnapshot>(() =>
    engineRef.current!.getHudSnapshot()
  );

  // Refs synced to latest React values so the single RAF loop never tears down
  const phaseRef = useRef<ScreenPhase>(phase);
  const modeRef = useRef<GameMode>(mode);
  phaseRef.current = phase;
  modeRef.current = mode;

  // Mirror screen state & sync match background song lifecycle
  useEffect(() => {
    document.body.dataset.state = phase;
    const audio = audioRef.current;
    if (!audio) return;
    if (phase === 'playing') {
      audio.startMatchBgm(false);
    } else if (phase === 'paused' || phase === 'gameover') {
      audio.pauseMatchBgm();
    } else {
      audio.stopMatchBgm();
    }
  }, [phase]);

  // Sync mobile rotation, landscape fullscreen, and touch-control detection cleanly
  useEffect(() => {
    const syncViewport = () => {
      const mobile = detectTouchDevice();
      const land = detectLandscape();
      setIsMobileDevice(mobile);
      setIsLandscape(land);
      if (mobile) {
        setShowTouchControls(true);
      }
      if (mobile && land && phaseRef.current === 'playing') {
        tryEnterFullscreenAndLandscape();
      }
    };

    const syncFullscreen = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
    };

    const onPointerLandscape = () => {
      if (detectTouchDevice() && detectLandscape() && phaseRef.current === 'playing' && !getFullscreenElement()) {
        tryEnterFullscreenAndLandscape();
      }
    };

    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    window.addEventListener('pointerdown', onPointerLandscape, { passive: true });
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      window.removeEventListener('pointerdown', onPointerLandscape);
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  // Preload roster portrait assets silently on mount
  useEffect(() => {
    if (typeof Image === 'undefined') return;
    for (const id of ROSTER_ORDER) {
      const src = FIGHTER_ROSTER[id].portraitImage;
      if (src) {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.src = src;
      }
    }
  }, []);

  // Launch a match cleanly
  const launchMatch = useCallback(
    (
      nextP1: FighterId = p1Id,
      nextP2: FighterId = p2Id,
      nextMode: GameMode = mode,
      nextDiff: AIDifficulty = difficulty,
      nextStage: StageId = stageId
    ) => {
      audioRef.current?.unlock();
      audioRef.current?.play('ui_select');
      inputRef.current?.clearAll();
      (document.activeElement as HTMLElement | null)?.blur?.();

      const engine = engineRef.current!;
      engine.startMatch(nextP1, nextP2, nextMode, nextDiff, false, nextStage);
      setHud(engine.getHudSnapshot());
      audioRef.current?.startMatchBgm(true);
      setPhase('playing');
      document.body.dataset.state = 'playing';
      if (detectTouchDevice()) {
        tryEnterFullscreenAndLandscape();
      }
    },
    [p1Id, p2Id, mode, difficulty, stageId]
  );

  const handleToggleFullscreen = useCallback(() => {
    const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
    if (getFullscreenElement()) {
      const p = doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.();
      if (p && typeof (p as Promise<void>).catch === 'function') {
        (p as Promise<void>).catch(() => {});
      }
    } else {
      tryEnterFullscreenAndLandscape();
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = audioRef.current!.toggleMute();
    setMuted(next);
  }, []);

  const handleVolumeChange = useCallback((nextVol: number) => {
    audioRef.current?.unlock();
    audioRef.current?.setVolume(nextVol);
    setVolume(nextVol);
    setMuted(nextVol <= 0.001);
  }, []);

  const handlePause = useCallback(() => {
    if (phaseRef.current === 'playing') {
      inputRef.current?.clearAll();
      setPhase('paused');
    } else if (phaseRef.current === 'paused') {
      inputRef.current?.clearAll();
      setPhase('playing');
    }
  }, []);

  const handleTouchAction = useCallback((action: TouchAction, pressed: boolean) => {
    audioRef.current?.unlock();
    inputRef.current?.setTouchAction(action, pressed);
  }, []);

  // Global keyboard shortcuts (Title Enter/Space start, Esc/P pause, M mute, R restart)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) {
          return;
        }
        e.preventDefault();
        launchMatch();
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (phaseRef.current === 'playing' || phaseRef.current === 'paused') {
          e.preventDefault();
          handlePause();
        }
        return;
      }
      if (e.code === 'KeyM') {
        handleToggleMute();
        return;
      }
      if (e.code === 'KeyR' && (phaseRef.current === 'playing' || phaseRef.current === 'paused')) {
        launchMatch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [launchMatch, handlePause, handleToggleMute]);

  // Mount Canvas2D loop, ResizeObserver (dpr capped at 2.0), and input listeners ONCE
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const engine = engineRef.current!;
    const renderer = rendererRef.current!;
    const input = inputRef.current!;

    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    input.attach();
    engine.setOnMatchOver((snap) => {
      setHud(snap);
      setPhase('gameover');
    });

    let cssW = container.clientWidth || window.innerWidth;
    let cssH = container.clientHeight || window.innerHeight;

    const resizeCanvas = () => {
      cssW = Math.max(1, container.clientWidth || window.innerWidth);
      cssH = Math.max(1, container.clientHeight || window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeCanvas();

    const ro = new ResizeObserver(() => resizeCanvas());
    ro.observe(container);

    let rafId = 0;
    let yieldTimer = 0;
    let stopped = false;
    let lastTime = performance.now();
    let hudSyncCounter = 0;
    let lastHudKey = '';
    let renderedPausedFrame = false;

    const unlockOnGesture = () => audioRef.current?.unlock();
    window.addEventListener('pointerdown', unlockOnGesture, { once: true });
    window.addEventListener('keydown', unlockOnGesture, { once: true });

    const scheduleNext = (renderMs: number) => {
      if (stopped) return;
      if (renderMs > 10) {
        // Software / low-end mobile breathing room so UI clicks & compositing never stall
        yieldTimer = window.setTimeout(() => {
          if (!stopped) rafId = requestAnimationFrame(frame);
        }, 16);
      } else {
        rafId = requestAnimationFrame(frame);
      }
    };

    const frame = (now: number) => {
      const dtSec = (now - lastTime) / 1000;
      lastTime = now;

      const currentPhase = phaseRef.current;

      // Skip canvas rendering completely while opaque Character Select screen is open
      if (currentPhase === 'select') {
        renderedPausedFrame = false;
        scheduleNext(16);
        return;
      }

      if (currentPhase === 'paused') {
        if (!renderedPausedFrame) {
          renderer.render(ctx, cssW, cssH, engine, false);
          renderedPausedFrame = true;
        }
        scheduleNext(16);
        return;
      }

      renderedPausedFrame = false;
      const isTitleTour = currentPhase === 'title';

      if (currentPhase === 'playing') {
        input.poll(modeRef.current !== 'local_2p');
      }
      engine.advanceFrame(dtSec, input.p1, input.p2, isTitleTour);

      const t0 = performance.now();
      renderer.render(ctx, cssW, cssH, engine, isTitleTour);
      const renderMs = performance.now() - t0;

      // Throttle HUD updates to ~15Hz and only re-render React when values change
      hudSyncCounter += 1;
      if (currentPhase === 'playing' && hudSyncCounter >= 4) {
        hudSyncCounter = 0;
        const snap = engine.getHudSnapshot();
        const key = `${snap.stageId}|${snap.roundNumber}|${snap.roundTimerSec}|${snap.roundPhase}|${snap.announcement}|${snap.tickerText}|${snap.newsDesk.anchor}|${snap.newsDesk.troll}|${snap.roundsWon[0]}-${snap.roundsWon[1]}|${snap.fighters[0].hp}|${snap.fighters[0].displayHp}|${snap.fighters[0].meter}|${snap.fighters[0].comboCount}|${snap.fighters[0].stamina}|${snap.fighters[0].freezeCountdownSec}|${snap.fighters[0].stumbleCountdownSec}|${snap.fighters[0].tejuComboChains}|${snap.fighters[0].confusedSec}|${snap.fighters[0].specialCooldownSec}|${snap.fighters[1].hp}|${snap.fighters[1].displayHp}|${snap.fighters[1].meter}|${snap.fighters[1].comboCount}|${snap.fighters[1].stamina}|${snap.fighters[1].freezeCountdownSec}|${snap.fighters[1].stumbleCountdownSec}|${snap.fighters[1].tejuComboChains}|${snap.fighters[1].confusedSec}|${snap.fighters[1].specialCooldownSec}`;
        if (key !== lastHudKey) {
          lastHudKey = key;
          setHud(snap);
        }
      }

      scheduleNext(renderMs);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(yieldTimer);
      ro.disconnect();
      input.detach();
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#161311]">
      {/* Isolated Full-Bleed Canvas Viewport (Never Re-Mounts on HUD Updates) */}
      <div ref={containerRef} className="fixed inset-0 z-0">
        <canvas
          ref={canvasRef}
          data-testid="game-canvas"
          className="block w-full h-full"
        />
      </div>

      {/* Title Screen Overlay */}
      {phase === 'title' && (
        <TitleScreen
          mode={mode}
          difficulty={difficulty}
          onModeChange={(m) => {
            audioRef.current?.unlock();
            audioRef.current?.play('ui_select');
            setMode(m);
          }}
          onDifficultyChange={(d) => {
            audioRef.current?.unlock();
            audioRef.current?.play('ui_select');
            setDifficulty(d);
          }}
          onQuickStart={() => launchMatch()}
          onOpenSelect={() => {
            audioRef.current?.unlock();
            audioRef.current?.play('ui_select');
            setPhase('select');
          }}
        />
      )}

      {/* Character Select Screen */}
      {phase === 'select' && (
        <CharacterSelect
          p1Id={p1Id}
          p2Id={p2Id}
          mode={mode}
          difficulty={difficulty}
          stageId={stageId}
          onSelectP1={(id) => setP1Id(id)}
          onSelectP2={(id) => setP2Id(id)}
          onModeChange={(m) => setMode(m)}
          onDifficultyChange={(d) => setDifficulty(d)}
          onStageChange={(s) => setStageId(s)}
          onStartFight={() => launchMatch(p1Id, p2Id, mode, difficulty, stageId)}
          onBack={() => {
            audioRef.current?.play('ui_select');
            setPhase('title');
          }}
          onHoverCue={() => audioRef.current?.play('ui_hover')}
          onSelectCue={() => {
            audioRef.current?.unlock();
            audioRef.current?.play('ui_select');
          }}
        />
      )}

      {/* Active Gameplay HUD */}
      {(phase === 'playing' || phase === 'paused' || phase === 'gameover') && (
        <FightHUD
          hud={hud}
          mode={mode}
          muted={muted}
          volume={volume}
          showTouchControls={showTouchControls}
          isFullscreen={isFullscreen}
          showRotateHint={isMobileDevice && !isLandscape}
          onToggleMute={handleToggleMute}
          onVolumeChange={handleVolumeChange}
          onToggleTouch={() => setShowTouchControls((v) => !v)}
          onToggleFullscreen={handleToggleFullscreen}
          onPause={handlePause}
          onRestart={() => launchMatch()}
        />
      )}

      {/* Multi-Touch Android Virtual Gamepad */}
      {phase === 'playing' && showTouchControls && (
        <TouchControls
          onAction={handleTouchAction}
          specialReady={hud.fighters[0].meter >= 40}
          specialCooldownSec={hud.fighters[0].specialCooldownSec}
        />
      )}

      {/* Pause Modal */}
      {phase === 'paused' && (
        <StatusModal
          variant="paused"
          hud={hud}
          mode={mode}
          muted={muted}
          volume={volume}
          onToggleMute={handleToggleMute}
          onVolumeChange={handleVolumeChange}
          onResume={handlePause}
          onRematch={() => launchMatch()}
          onCharacterSelect={() => {
            audioRef.current?.play('ui_select');
            inputRef.current?.clearAll();
            setPhase('select');
          }}
          onTitle={() => {
            audioRef.current?.play('ui_select');
            inputRef.current?.clearAll();
            setPhase('title');
          }}
        />
      )}

      {/* Match Over Modal */}
      {phase === 'gameover' && (
        <StatusModal
          variant="gameover"
          hud={hud}
          mode={mode}
          onRematch={() => launchMatch()}
          onCharacterSelect={() => {
            audioRef.current?.play('ui_select');
            inputRef.current?.clearAll();
            setPhase('select');
          }}
          onTitle={() => {
            audioRef.current?.play('ui_select');
            inputRef.current?.clearAll();
            setPhase('title');
          }}
        />
      )}
    </main>
  );
}
