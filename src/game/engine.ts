import { FighterAI } from './ai';
import type { AudioController } from './audio';
import {
  addCameraShake,
  clearCameraImpactFocus,
  createCamera,
  setCameraImpactFocus,
  STAGE_LEFT,
  STAGE_RIGHT,
  updateCamera,
} from './camera';
import {
  getPreFightBanter,
  getRoundStartCallout,
  pickCounterExclamation,
  pickHeavyExclamation,
  pickTimeoutCallout,
  pickVictoryCallout,
} from './dialogue';
import { createEmptyInput } from './input';
import {
  ComicImpactPool,
  COUNTER_HIT_DAMAGE_MULT,
  COUNTER_HIT_STUN_MULT,
  createCounterFlashState,
  createSlowMoFinisherState,
  KO_FINISHER_ZOOM,
  triggerCounterFlash,
  triggerSlowMoFinisher,
  updateCounterFlash,
  updateSlowMoFinisher,
} from './juice';
import { AfterimagePool, FloatingTextPool, ParticlePool, ProjectilePool } from './pools';
import { FIGHTER_ROSTER } from './roster';
import {
  createCrowdController,
  triggerCrowdHype,
  triggerCrowdReaction,
  updateCrowd,
} from './spectators';
import type {
  AIDifficulty,
  AnimationState,
  AttackFrameData,
  AttackKind,
  CameraState,
  FighterId,
  FighterState,
  FloweyAmbush,
  GameMode,
  HitboxDef,
  InputSnapshot,
  LanduLaserBeam,
  MatchHudSnapshot,
  Projectile,
  RoundPhase,
  StageId,
  UfoStrike,
} from './types';

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05; // Clamped to prevent tunneling/spiraling after tab switch
export const ARENA_MIN_X = STAGE_LEFT + 70; // -570
export const ARENA_MAX_X = STAGE_RIGHT - 70; // +570
export const ROUND_TIME_TICKS = 99 * 60;
export const ROUNDS_TO_WIN = 2;
export const MAX_SPECIALS_PER_ROUND = 2;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function getFighterHurtbox(f: FighterState): Rect {
  const cfg = FIGHTER_ROSTER[f.id];
  const crouchFactor = f.crouching && f.grounded ? 0.72 : 1.0;
  const knockdownFactor = f.state === 'knockdown' || f.state === 'stumble' ? 0.36 : 1.0;
  const h = cfg.bodyHeight * crouchFactor * knockdownFactor;
  const w = cfg.bodyWidth;
  return {
    x: f.x - w * 0.5,
    y: f.y - h,
    w,
    h,
  };
}

export function getAttackHitbox(f: FighterState, def: HitboxDef): Rect {
  const cx = f.x + f.facing * def.offsetX;
  return {
    x: cx - def.width * 0.5,
    y: f.y + def.offsetY - def.height * 0.5,
    w: def.width,
    h: def.height,
  };
}

export function computeComboDamageScale(comboHitIndex: number): number {
  // Progressive damage scaling prevents infinite/ToD combos (minimum 35% scaling)
  if (comboHitIndex <= 1) return 1.0;
  return Math.max(0.35, 1.0 - (comboHitIndex - 1) * 0.14);
}

export function computeComboHitStun(baseHitStun: number, comboHitIndex: number): number {
  // Progressive hit stun decay guarantees escape on extended strings
  if (comboHitIndex <= 2) return baseHitStun;
  const decay = Math.max(0.32, 1.0 - (comboHitIndex - 2) * 0.18);
  return Math.max(6, Math.round(baseHitStun * decay));
}

export function createFighterState(slot: 0 | 1, id: FighterId): FighterState {
  const cfg = FIGHTER_ROSTER[id];
  const startX = slot === 0 ? -210 : 210;
  return {
    slot,
    id,
    x: startX,
    y: 0,
    prevX: startX,
    prevY: 0,
    vx: 0,
    vy: 0,
    facing: slot === 0 ? 1 : -1,
    grounded: true,
    crouching: false,

    hp: cfg.maxHp,
    displayHp: cfg.maxHp,
    maxHp: cfg.maxHp,
    meter: 45,

    state: 'idle',
    stateTick: 0,
    prevState: 'idle',
    stateBlend: 1,
    walkCycle: 0,

    scaleX: 1,
    scaleY: 1,
    hitFlashTicks: 0,

    activeAttack: null,
    attackHasHit: false,
    projectileSpawned: false,
    bufferedAttack: null,
    bufferTicks: 0,
    hitStunTicks: 0,
    blockStunTicks: 0,
    invulnTicks: 0,
    knockdownTicks: 0,

    comboHitsTaken: 0,
    comboDamageTaken: 0,
    maxComboDealt: 0,
    totalDamageDealt: 0,

    stamina: 100,
    exhausted: false,
    freezeCycleTick: 0,
    freezeRemainingTicks: 0,
    stumbleCycleTick: 0,
    completedCombosReceived: 0,
    levitateTicks: 0,
    slipTicks: 0,
    confusedTicks: 0,
    specialCooldownTicks: 0,
    specialMaxCooldownTicks: cfg.specialCooldownTicks ?? 180,
    prankPhase: 'none',
    prankTriggeredOpponent: false,
    landuPhase: 'none',
    landuLaserFired: false,
    superheroTicks: 0,
    specialsUsed: 0,
  };
}

export class FightingGameEngine {
  fighters: [FighterState, FighterState];
  mode: GameMode = 'vs_ai';
  stageId: StageId = 'canteen';
  aiDifficulty: AIDifficulty = 'medium';
  ai: FighterAI;

  roundNumber = 1;
  roundsWon: [number, number] = [0, 0];
  roundPhase: RoundPhase = 'intro';
  phaseTimerTicks = 78; // 1.3s intro
  roundTimerTicks = ROUND_TIME_TICKS;
  winnerSlot: 0 | 1 | -1 = -1;
  koReason = '';

  hitStopTicks = 0;
  worldTicks = 0;
  accumulator = 0;
  renderAlpha = 1;

  camera: CameraState;
  particles: ParticlePool;
  projectiles: ProjectilePool;
  ufoStrikes: UfoStrike[] = [];
  floweyAmbushes: FloweyAmbush[] = [];
  landuBeams: LanduLaserBeam[] = [];
  floatingTexts: FloatingTextPool;
  afterimages: AfterimagePool;
  comicImpacts: ComicImpactPool;
  slowMoFinisher = createSlowMoFinisherState();
  counterFlash = createCounterFlashState();
  superFlashTicks = 0;
  superFlashCasterSlot: 0 | 1 = 0;
  superFlashLabel = '';
  specialCamTicks = 0;
  specialCamCasterSlot: 0 | 1 = 0;
  crowd = createCrowdController();
  tickerText = 'LIVE CANTEEN NEWS: 10th-B settled inside the canteen — samosa prices soaring!';
  newsDesk: { anchor: string; troll: string } = {
    anchor: 'Breaking Bakwas: Class 10B canteen mein full brawl!',
    troll: '10th-B Troll: Popcorn lao bhai, aaj hisaab barabar hoga!',
  };
  private tickerTimerTicks = 240;
  private tickerCycle = 0;

  private audio: AudioController | null;
  private aiInputScratch: InputSnapshot = createEmptyInput();
  private emptyInputScratch: InputSnapshot = createEmptyInput();
  private onMatchOver?: (snapshot: MatchHudSnapshot) => void;
  private matchOverNotified = false;

  constructor(
    p1Id: FighterId = 'gg',
    p2Id: FighterId = 'bacchesh',
    audio: AudioController | null = null
  ) {
    this.audio = audio;
    this.fighters = [createFighterState(0, p1Id), createFighterState(1, p2Id)];
    this.ai = new FighterAI(this.aiDifficulty);
    this.camera = createCamera();
    this.particles = new ParticlePool(280);
    this.projectiles = new ProjectilePool(24);
    this.floatingTexts = new FloatingTextPool(24);
    this.afterimages = new AfterimagePool(36);
    this.comicImpacts = new ComicImpactPool(16);
  }

  setOnMatchOver(cb?: (snapshot: MatchHudSnapshot) => void): void {
    this.onMatchOver = cb;
  }

  startMatch(
    p1Id: FighterId,
    p2Id: FighterId,
    mode: GameMode,
    difficulty: AIDifficulty,
    skipIntro = false,
    stageId: StageId = this.stageId
  ): void {
    this.mode = mode;
    this.stageId = stageId;
    this.aiDifficulty = difficulty;
    this.ai.setDifficulty(difficulty);
    this.roundNumber = 1;
    this.roundsWon = [0, 0];
    this.winnerSlot = -1;
    this.koReason = '';
    this.matchOverNotified = false;
    this.startRound(p1Id, p2Id, skipIntro);
  }

  startRound(p1Id?: FighterId, p2Id?: FighterId, skipIntro = false): void {
    const id0 = p1Id ?? this.fighters[0].id;
    const id1 = p2Id ?? this.fighters[1].id;
    const prevMax0 = this.roundNumber > 1 ? this.fighters[0].maxComboDealt : 0;
    const prevMax1 = this.roundNumber > 1 ? this.fighters[1].maxComboDealt : 0;
    const prevDmg0 = this.roundNumber > 1 ? this.fighters[0].totalDamageDealt : 0;
    const prevDmg1 = this.roundNumber > 1 ? this.fighters[1].totalDamageDealt : 0;

    this.fighters[0] = createFighterState(0, id0);
    this.fighters[1] = createFighterState(1, id1);
    this.fighters[0].maxComboDealt = prevMax0;
    this.fighters[1].maxComboDealt = prevMax1;
    this.fighters[0].totalDamageDealt = prevDmg0;
    this.fighters[1].totalDamageDealt = prevDmg1;

    if (this.mode === 'training') {
      this.fighters[0].meter = 100;
      this.fighters[1].meter = 100;
    }

    this.hitStopTicks = 0;
    this.roundTimerTicks = ROUND_TIME_TICKS;
    this.koReason = '';
    this.particles.clear();
    this.projectiles.clear();
    this.ufoStrikes = [];
    this.floweyAmbushes = [];
    this.landuBeams = [];
    this.floatingTexts.clear();
    this.afterimages.clear();
    this.comicImpacts.clear();
    const stageLabel =
      this.stageId === 'kv_gate'
        ? 'KV Balaghat Gate'
        : this.stageId === 'rooftop'
          ? 'School Rooftop'
          : this.stageId === 'sports'
            ? 'Sports Ground'
            : 'Campus Canteen';
    this.setTicker(
      `BREAKING: ${FIGHTER_ROSTER[id0].name} vs ${FIGHTER_ROSTER[id1].name} live at ${stageLabel}!`,
      240
    );
    this.slowMoFinisher = createSlowMoFinisherState();
    this.counterFlash = createCounterFlashState();
    this.superFlashTicks = 0;
    this.superFlashLabel = '';
    this.specialCamTicks = 0;
    clearCameraImpactFocus(this.camera);

    if (skipIntro) {
      this.roundPhase = 'fighting';
      this.phaseTimerTicks = 0;
    } else {
      this.roundPhase = 'intro';
      this.phaseTimerTicks = 96; // 1.6s school bell + Hinglish pre-fight banter beat
    }

    triggerCrowdReaction(this.crowd, 'applause', 85);
    this.audio?.play('round_start');
    if (!skipIntro) {
      if (this.roundNumber === 1) this.audio?.play('voice_round_1');
      else if (this.roundNumber === 2) this.audio?.play('voice_round_2');
      else this.audio?.play('voice_final_round');
    }
  }

  /**
   * Accumulator-based fixed timestep driver with max dt clamp + Dramatic Slow-Mo K.O. Finisher pacing.
   * Safe for 60Hz, 90Hz, 120Hz displays and tab-switching.
   */
  advanceFrame(
    rawDtSec: number,
    p1Input: InputSnapshot,
    p2Input: InputSnapshot,
    isTitleTour = false
  ): number {
    const clampedDt = Math.min(Math.max(rawDtSec, 0), MAX_FRAME_DT);

    // Real-time Game Juice timers (independent of slow-mo timeScale so flashes & comic pops stay crisp)
    updateCounterFlash(this.counterFlash, clampedDt);
    this.comicImpacts.update(clampedDt);

    let effectiveDt = clampedDt;
    if (!isTitleTour && this.slowMoFinisher.active) {
      const fin = updateSlowMoFinisher(this.slowMoFinisher, clampedDt);
      // Keep camera smoothly lerping 1.25x zoom onto (impactX, impactY) even during 0.35s hit-stop!
      updateCamera(
        this.camera,
        this.fighters[0].x,
        this.fighters[0].y,
        this.fighters[1].x,
        this.fighters[1].y,
        this.worldTicks * FIXED_DT + clampedDt,
        false
      );
      if (fin.frozen) {
        return 0;
      }
      if (fin.justFinished) {
        clearCameraImpactFocus(this.camera);
        if (this.roundPhase === 'ko') {
          this.resolveRoundOutcome();
        }
      }
      effectiveDt = clampedDt * fin.timeScale;
    }

    this.accumulator += effectiveDt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 4) {
      this.stepFixed(p1Input, p2Input, isTitleTour);
      this.accumulator -= FIXED_DT;
      steps += 1;
    }
    this.renderAlpha = this.accumulator / FIXED_DT;
    return steps;
  }

  /**
   * Deterministic single 1/60s simulation tick (directly testable in unit tests).
   */
  stepFixed(
    p1Input: InputSnapshot,
    p2Input: InputSnapshot,
    isTitleTour = false
  ): void {
    this.worldTicks += 1;
    updateCrowd(this.crowd);

    if (isTitleTour) {
      // Gentle idle animations on the live canteen stage behind the title screen
      for (let i = 0; i < 2; i++) {
        const f = this.fighters[i];
        f.prevX = f.x;
        f.prevY = f.y;
        f.state = 'idle';
        f.stateTick += 1;
      }
      this.particles.update();
      updateCamera(
        this.camera,
        this.fighters[0].x,
        this.fighters[0].y,
        this.fighters[1].x,
        this.fighters[1].y,
        this.worldTicks * FIXED_DT,
        true
      );
      return;
    }

    // Particles, floating text, afterimages, super flash, and camera movement keep ticking cleanly
    this.particles.update();
    this.floatingTexts.update();
    this.afterimages.update();
    if (this.superFlashTicks > 0) this.superFlashTicks -= 1;
    this.updateSpecialCinematicCamera();
    updateCamera(
      this.camera,
      this.fighters[0].x,
      this.fighters[0].y,
      this.fighters[1].x,
      this.fighters[1].y,
      this.worldTicks * FIXED_DT,
      false
    );

    // Trailing ghost damage bar smooth decay
    for (let i = 0; i < 2; i++) {
      const f = this.fighters[i];
      if (f.displayHp > f.hp) {
        f.displayHp = Math.max(f.hp, f.displayHp - Math.max(2.2, (f.displayHp - f.hp) * 0.085));
      } else {
        f.displayHp = f.hp;
      }
      if (f.hitFlashTicks > 0) f.hitFlashTicks -= 1;
    }

    // Impact Hit-Stop freeze frames (halts attacker & defender physics/anim briefly)
    if (this.hitStopTicks > 0) {
      this.hitStopTicks -= 1;
      return;
    }

    // Round phase transitions
    if (this.roundPhase === 'intro') {
      this.phaseTimerTicks -= 1;
      if (this.phaseTimerTicks === 28) {
        this.audio?.play('voice_fight_karo');
      }
      this.updateFighterPassiveVisuals(this.fighters[0]);
      this.updateFighterPassiveVisuals(this.fighters[1]);
      if (this.phaseTimerTicks <= 0) {
        this.roundPhase = 'fighting';
      }
      return;
    }

    if (this.roundPhase === 'ko') {
      this.stepFighterPhysicsOnly(this.fighters[0]);
      this.stepFighterPhysicsOnly(this.fighters[1]);
      // If Dramatic Slow-Mo K.O. Finisher is active, let advanceFrame's real-time 1.5s slow-mo drive match_over
      if (!this.slowMoFinisher.active) {
        this.phaseTimerTicks -= 1;
        if (this.phaseTimerTicks <= 0) {
          this.resolveRoundOutcome();
        }
      }
      return;
    }

    if (this.roundPhase === 'round_end') {
      this.phaseTimerTicks -= 1;
      this.stepFighterPhysicsOnly(this.fighters[0]);
      this.stepFighterPhysicsOnly(this.fighters[1]);
      if (this.phaseTimerTicks <= 0) {
        this.roundNumber += 1;
        this.startRound();
      }
      return;
    }

    if (this.roundPhase === 'match_over') {
      this.stepFighterPhysicsOnly(this.fighters[0]);
      this.stepFighterPhysicsOnly(this.fighters[1]);
      return;
    }

    // Active fighting phase
    if (this.mode !== 'training') {
      if (this.roundTimerTicks > 0) {
        this.roundTimerTicks -= 1;
        if (this.roundTimerTicks === 0) {
          this.triggerTimeOver();
          return;
        }
      }
    } else {
      // Training mode: passive HP regeneration when out of stun + steady meter refill
      for (let i = 0; i < 2; i++) {
        const f = this.fighters[i];
        if (f.hitStunTicks === 0 && f.hp < f.maxHp) {
          f.hp = Math.min(f.maxHp, f.hp + 4);
        }
        if (f.meter < 100) f.meter = Math.min(100, f.meter + 0.4);
      }
    }

    // Select inputs for P1 & P2
    const activeP1Input = p1Input;
    let activeP2Input: InputSnapshot;
    if (this.mode === 'vs_ai') {
      this.ai.fillInput(this.fighters[1], this.fighters[0], this.aiInputScratch);
      activeP2Input = this.aiInputScratch;
    } else if (this.mode === 'training') {
      activeP2Input = this.emptyInputScratch;
    } else {
      activeP2Input = p2Input;
    }

    // Update each fighter
    this.updateFighter(this.fighters[0], this.fighters[1], activeP1Input);
    this.updateFighter(this.fighters[1], this.fighters[0], activeP2Input);

    // Resolve body pushbox separation (prevents fighters overlapping awkwardly)
    this.resolvePushboxCollision();

    // Update active projectiles, UFO strikes, Flowey ambushes & ticker
    this.updateProjectiles();
    this.updateUfoStrikes();
    this.updateFloweyAmbushes();
    this.updateLanduBeams();
    this.updateTicker();

    // Resolve melee attack hitbox vs hurtbox collisions
    this.resolveMeleeAttack(this.fighters[0], this.fighters[1]);
    this.resolveMeleeAttack(this.fighters[1], this.fighters[0]);
  }

  private updateFighterPassiveVisuals(f: FighterState): void {
    f.prevX = f.x;
    f.prevY = f.y;
    f.stateTick += 1;
    f.scaleX += (1 - f.scaleX) * 0.22;
    f.scaleY += (1 - f.scaleY) * 0.22;
  }

  private stepFighterPhysicsOnly(f: FighterState): void {
    const cfg = FIGHTER_ROSTER[f.id];
    f.prevX = f.x;
    f.prevY = f.y;
    f.stateTick += 1;
    f.scaleX += (1 - f.scaleX) * 0.2;
    f.scaleY += (1 - f.scaleY) * 0.2;

    if (f.y < -1) f.grounded = false;
    if (!f.grounded) {
      f.vy += cfg.gravity;
      f.y += f.vy;
      if (f.y >= 0) {
        f.y = 0;
        f.vy = 0;
        f.grounded = true;
        f.scaleX = 1.2;
        f.scaleY = 0.8;
        this.particles.spawnDust(f.x, 0, 5);
      }
    }
    f.x += f.vx;
    f.vx *= f.grounded ? 0.8 : 0.96;
    if (f.x < ARENA_MIN_X) f.x = ARENA_MIN_X;
    if (f.x > ARENA_MAX_X) f.x = ARENA_MAX_X;
  }

  private setFighterState(f: FighterState, next: AnimationState): void {
    if (f.state !== next) {
      f.prevState = f.state;
      f.state = next;
      f.stateTick = 0;
      f.stateBlend = 0;
    }
  }

  private updateFighter(
    f: FighterState,
    opponent: FighterState,
    input: InputSnapshot
  ): void {
    const cfg = FIGHTER_ROSTER[f.id];
    f.prevX = f.x;
    f.prevY = f.y;
    f.stateTick += 1;
    f.stateBlend = Math.min(1, f.stateBlend + 0.28);

    // Exponentially damp squash-and-stretch springs back to (1, 1)
    f.scaleX += (1 - f.scaleX) * 0.22;
    f.scaleY += (1 - f.scaleY) * 0.22;

    if (f.invulnTicks > 0) f.invulnTicks -= 1;
    if (f.specialCooldownTicks > 0) {
      f.specialCooldownTicks = Math.max(
        0,
        f.specialCooldownTicks - (this.mode === 'training' ? 3 : 1)
      );
    }

    // Input buffering (6 ticks = 100ms) for snappy cancel responsiveness
    if (input.justSpecial) {
      f.bufferedAttack = 'special';
      f.bufferTicks = 7;
    } else if (input.justHeavy) {
      f.bufferedAttack = 'heavy_punch';
      f.bufferTicks = 6;
    } else if (input.justKick) {
      f.bufferedAttack = 'kick';
      f.bufferTicks = 6;
    } else if (input.justLight) {
      f.bufferedAttack = 'light_punch';
      f.bufferTicks = 6;
    } else if (f.bufferTicks > 0) {
      f.bufferTicks -= 1;
      if (f.bufferTicks === 0) f.bufferedAttack = null;
    }

    // ------------------------------------------------------------------
    // CHARACTER-SPECIFIC FIXED-TICK MECHANICS
    // ------------------------------------------------------------------

    // 1. ELU: Periodic Freeze — exactly 1.75s (105 ticks) every 10s (600 ticks)
    if (cfg.periodicFreezeTicks && cfg.freezeDurationTicks) {
      if (f.freezeRemainingTicks > 0) {
        f.freezeRemainingTicks -= 1;
        this.setFighterState(f, 'frozen');
        f.activeAttack = null;
        f.vx *= 0.72;
        if (f.freezeRemainingTicks % 14 === 0) {
          this.particles.spawn(
            'frost',
            f.x + (Math.random() - 0.5) * 44,
            f.y - 30 - Math.random() * 80,
            (Math.random() - 0.5) * 0.8,
            -0.5,
            5,
            1,
            24,
            '#BAE6FD',
            0
          );
        }
        if (f.freezeRemainingTicks === 0) {
          this.setFighterState(f, 'idle');
          this.floatingTexts.spawn(f.x, f.y - 135, 'THAWED!', '#7DD3FC', 0.9);
        }
        this.applyPhysicsAndBounds(f, cfg);
        return;
      } else {
        f.freezeCycleTick += 1;
        if (f.freezeCycleTick >= cfg.periodicFreezeTicks) {
          f.freezeCycleTick = 0;
          f.freezeRemainingTicks = cfg.freezeDurationTicks;
          f.activeAttack = null;
          this.setFighterState(f, 'frozen');
          this.audio?.play('freeze');
          this.floatingTexts.spawn(f.x, f.y - 140, 'BRAIN FREEZE! 1.75s', '#38BDF8', 1.15);
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2;
            this.particles.spawn(
              'frost',
              f.x,
              f.y - 68,
              Math.cos(ang) * 3.2,
              Math.sin(ang) * 3.2,
              6,
              1,
              22,
              '#E0F2FE',
              0
            );
          }
          this.applyPhysicsAndBounds(f, cfg);
          return;
        }
      }
    }

    // 2. BRUSH: Clumsy Stumble — falls to the ground once every 10s (600 ticks)
    if (cfg.periodicStumbleTicks) {
      if (f.state !== 'stumble' && f.state !== 'knockdown') {
        f.stumbleCycleTick += 1;
        if (f.stumbleCycleTick >= cfg.periodicStumbleTicks && f.grounded) {
          f.stumbleCycleTick = 0;
          f.activeAttack = null;
          f.knockdownTicks = 40;
          f.vx = f.facing * 5.2;
          f.scaleX = 1.24;
          f.scaleY = 0.74;
          this.setFighterState(f, 'stumble');
          this.audio?.play('stumble');
          this.particles.spawnDust(f.x, 0, 8, -f.facing);
          this.floatingTexts.spawn(f.x, f.y - 130, 'STUMBLED!', '#FACC15', 1.08);
          triggerCrowdReaction(this.crowd, 'laugh', 85);
          this.applyPhysicsAndBounds(f, cfg);
          return;
        }
      }
    }

    // 3. CONFUSED STATE (caused by Bacchesh's Funny Levitation Prank)
    if (f.confusedTicks > 0) {
      f.confusedTicks -= 1;
      this.setFighterState(f, 'confused');
      f.activeAttack = null;
      f.prankPhase = 'none';
      f.vx *= 0.72;
      if (f.confusedTicks % 15 === 0) {
        this.particles.spawn(
          'question',
          f.x + (Math.random() - 0.5) * 42,
          f.y - cfg.bodyHeight - 16,
          (Math.random() - 0.5) * 0.7,
          -1.2,
          16,
          10,
          28,
          '#FDE047',
          -0.01
        );
      }
      if (f.confusedTicks % 11 === 0) {
        this.particles.spawn(
          'star',
          f.x + Math.cos(this.worldTicks * 0.25) * 28,
          f.y - cfg.bodyHeight - 10,
          (Math.random() - 0.5) * 0.9,
          -0.6,
          7,
          2,
          22,
          '#F472B6',
          0
        );
      }
      if (f.confusedTicks === 0) {
        this.setFighterState(f, f.grounded ? 'idle' : 'fall');
      }
      this.applyPhysicsAndBounds(f, cfg);
      return;
    }

    // 4. SLIP STATE
    if (f.slipTicks > 0) {
      f.slipTicks -= 1;
      this.setFighterState(f, 'slip');
      f.activeAttack = null;
      if (f.slipTicks % 6 === 0) {
        this.particles.spawn('paint', f.x, f.y - 10, -f.vx * 0.25, -2.5, 6, 1, 18, '#F43F9E', 0.25);
      }
      if (f.slipTicks === 0) {
        this.endComboOnTarget(f);
        this.setFighterState(f, 'get_up');
        f.knockdownTicks = 14;
      }
      this.applyPhysicsAndBounds(f, cfg);
      return;
    }

    // Knockdown / Stumble / Get-Up recovery
    if (f.knockdownTicks > 0) {
      f.knockdownTicks -= 1;
      if (f.state === 'stumble' || f.state === 'knockdown') {
        if (f.knockdownTicks === 14) {
          this.setFighterState(f, 'get_up');
        }
      }
      if (f.knockdownTicks === 0) {
        this.endComboOnTarget(f);
        f.invulnTicks = 10;
        this.setFighterState(f, 'idle');
      }
      this.applyPhysicsAndBounds(f, cfg);
      return;
    }

    // Hit Stun
    if (f.hitStunTicks > 0) {
      f.hitStunTicks -= 1;
      this.setFighterState(f, 'hit_stun');
      f.activeAttack = null;
      if (f.hitStunTicks === 0) {
        this.endComboOnTarget(f);
        this.setFighterState(f, f.grounded ? 'idle' : 'fall');
      }
      this.applyPhysicsAndBounds(f, cfg);
      return;
    }

    // Block Stun
    if (f.blockStunTicks > 0) {
      f.blockStunTicks -= 1;
      this.setFighterState(f, 'block');
      f.activeAttack = null;
      if (f.blockStunTicks === 0) {
        this.setFighterState(f, 'idle');
      }
      this.applyPhysicsAndBounds(f, cfg);
      return;
    }

    // Automatic opponent facing when grounded and not mid-attack
    if (f.grounded && f.activeAttack === null) {
      if (opponent.x > f.x + 8) f.facing = 1;
      else if (opponent.x < f.x - 8) f.facing = -1;
    }

    // Handle active attack timeline
    if (f.activeAttack !== null) {
      const atk = cfg.attacks[f.activeAttack];
      const totalTicks = atk.startup + atk.active + atk.recovery;

      // Update superhero cape persistence timer
      if (f.superheroTicks > 0) {
        f.superheroTicks -= 1;
      }

      // ==================================================================
      // LANDU — MODIJI CHANT LEVITATION -> SMOKE SUPERHERO -> LAUDEN BHUJEM LASER
      // ==================================================================
      if (f.id === 'landu' && f.activeAttack === 'special') {
        f.facing = opponent.x >= f.x ? 1 : -1;

        if (f.landuPhase === 'descend') {
          if (f.y < 0 || !f.grounded) {
            f.grounded = false;
            f.levitateTicks = 0;
            f.vy += cfg.gravity * 1.05;
            f.y += f.vy;
            if (f.y >= 0) {
              f.y = 0;
              f.vy = 0;
              f.grounded = true;
              f.scaleX = 1.24;
              f.scaleY = 0.8;
              this.particles.spawnDust(f.x, 0, 8);
              f.activeAttack = null;
              f.landuPhase = 'none';
              f.levitateTicks = 0;
              this.setFighterState(f, 'idle');
            }
          } else {
            f.y = 0;
            f.vy = 0;
            f.grounded = true;
            f.activeAttack = null;
            f.landuPhase = 'none';
            f.levitateTicks = 0;
            this.setFighterState(f, 'idle');
          }
          f.vx *= 0.82;
        } else if (f.stateTick < 465) {
          // Stage 1 (0.0s - 7.75s): Slow levitation with Modiji Sanskrit meme chant aura
          if (f.landuPhase !== 'chant_levitate') {
            f.landuPhase = 'chant_levitate';
            f.grounded = false;
            this.particles.spawnDust(f.x, 0, 8);
          }
          f.grounded = false;
          f.levitateTicks = 12;
          f.invulnTicks = 2;
          const climbProgress = Math.min(1, f.stateTick / 420);
          const hoverBob = Math.sin(f.stateTick * 0.1) * 5;
          const targetLevY = -18 - climbProgress * 112 + hoverBob;
          f.y += (targetLevY - f.y) * 0.08;
          f.vy = 0;
          f.vx *= 0.8;

          if (f.stateTick === 25) {
            this.floatingTexts.spawn(f.x, f.y - 135, 'CHANTING...', '#FACC15', 1.15);
          } else if (f.stateTick === 240) {
            this.floatingTexts.spawn(f.x, f.y - 135, 'POWER RISING!', '#F97316', 1.15);
          }

          if (f.stateTick % 10 === 0) {
            this.particles.spawn(
              'energy',
              f.x + (Math.random() - 0.5) * 66,
              f.y - 24 - Math.random() * 75,
              (Math.random() - 0.5) * 1.1,
              -1.6,
              8,
              2,
              26,
              f.stateTick % 20 === 0 ? '#FACC15' : '#FB923C',
              -0.01
            );
          }
        } else if (f.stateTick < 615) {
          // Stage 2 (7.75s - 10.25s): Thick billowing smoke cloud transforms Landu into Superhero!
          if (f.landuPhase !== 'smoke_transform') {
            f.landuPhase = 'smoke_transform';
            this.audio?.play('landu_transform');
            this.floatingTexts.spawn(f.x, f.y - 138, 'SUPERHERO FORM!', '#FDE047', 1.24);
            triggerCrowdReaction(this.crowd, 'shock', 130);
          }
          f.levitateTicks = 12;
          f.invulnTicks = 2;
          f.superheroTicks = 260;
          const targetLevY = -130 + Math.sin(f.stateTick * 0.16) * 4;
          f.y += (targetLevY - f.y) * 0.14;
          f.vy = 0;
          f.vx *= 0.8;

          // Billowing smoke clouds obscuring & unveiling Superhero Landu
          if (f.stateTick % 2 === 0) {
            for (let s = 0; s < 2; s++) {
              const ang = Math.random() * Math.PI * 2;
              const spd = 1.2 + Math.random() * 3.0;
              this.particles.spawn(
                'smoke',
                f.x + (Math.random() - 0.5) * 44,
                f.y - 62 + (Math.random() - 0.5) * 66,
                Math.cos(ang) * spd,
                Math.sin(ang) * spd - 0.6,
                22 + Math.random() * 14,
                42,
                34,
                s === 0 ? '#E2E8F0' : '#CBD5E1',
                -0.03
              );
            }
          }
          if (f.stateTick % 5 === 0) {
            this.particles.spawn(
              'spark',
              f.x + (Math.random() - 0.5) * 48,
              f.y - 65 + (Math.random() - 0.5) * 56,
              (Math.random() - 0.5) * 5.2,
              (Math.random() - 0.5) * 4.5,
              7,
              1,
              16,
              '#FACC15',
              0
            );
          }
        } else if (f.stateTick < 755) {
          // Stage 3 (10.25s - 12.58s): "LAUDEN BHUJEM!" drop -> Eye Laser Beam blasts opponent!
          if (f.landuPhase !== 'superhero_laser') {
            f.landuPhase = 'superhero_laser';
          }
          f.levitateTicks = 12;
          f.invulnTicks = 2;
          f.superheroTicks = 240;
          f.y += (-130 - f.y) * 0.16;
          f.vy = 0;
          f.vx *= 0.8;

          if (!f.landuLaserFired) {
            f.landuLaserFired = true;
            this.audio?.play('landu_laser');
            this.floatingTexts.spawn(f.x, f.y - 146, 'LAUDEN BHUJEM!!', '#EF4444', 1.38);
            addCameraShake(this.camera, 0.72, f.facing, -0.35);
            triggerCrowdReaction(this.crowd, 'hype', 150);
            this.landuBeams.push({
              active: true,
              ownerSlot: f.slot,
              startX: f.x + f.facing * 14,
              startY: f.y - 108,
              targetX: opponent.x,
              targetY: opponent.y - 58,
              tick: 0,
              durationTicks: 132,
              hitIntervalTicks: 22,
              hitsDealt: 0,
            });
          }
        } else {
          // Stage 4 (12.58s+): Gracefully descend back to the arena floor
          f.landuPhase = 'descend';
          f.grounded = false;
          f.levitateTicks = 0;
          f.vy = 6.5;
        }

        f.x += f.vx;
        if (f.x < ARENA_MIN_X) {
          f.x = ARENA_MIN_X;
          if (f.vx < 0) f.vx = 0;
        } else if (f.x > ARENA_MAX_X) {
          f.x = ARENA_MAX_X;
          if (f.vx > 0) f.vx = 0;
        }
        return;
      }

      // ==================================================================
      // BACCHESH — FUNNY LEVITATION PRANK SPECIAL (10-Step Comedy Sequence)
      // ==================================================================
      if (f.id === 'bacchesh' && f.activeAttack === 'special') {
        if (f.prankPhase === 'silly_land') {
          // Step 8-10: Silly landing drop -> bouncy pose -> crowd laughs -> resume fighting cleanly
          if (f.y < -1) f.grounded = false;
    if (!f.grounded) {
            f.vy += cfg.gravity * 1.25;
            f.y += f.vy;
            if (f.y >= 0) {
              f.y = 0;
              f.vy = 0;
              f.grounded = true;
              f.scaleX = 1.36;
              f.scaleY = 0.68;
              this.setFighterState(f, 'silly_land');
              this.audio?.play('prank_land');
              this.particles.spawnDust(f.x, 0, 10);
              for (let s = 0; s < 8; s++) {
                const ang = (s / 8) * Math.PI * 2;
                this.particles.spawn(
                  'star',
                  f.x,
                  -18,
                  Math.cos(ang) * 4.2,
                  Math.sin(ang) * 2.8 - 2.2,
                  8,
                  2,
                  22,
                  s % 2 === 0 ? '#F472B6' : '#FDE047',
                  0.12
                );
              }
              this.floatingTexts.spawn(f.x, -118, 'TA-DA!!', '#F472B6', 1.18);
              triggerCrowdReaction(this.crowd, 'laugh', 110);
            }
          } else if (f.state === 'silly_land' && f.stateTick >= 18) {
            // End prank cleanly after silly landing pose finishes
            f.activeAttack = null;
            f.prankPhase = 'none';
            f.levitateTicks = 0;
            f.y = 0;
            f.vy = 0;
            f.grounded = true;
            this.setFighterState(f, 'idle');
          }
          f.vx *= 0.8;
        } else if (f.stateTick < 16) {
          // Step 1: Cheeky activation pose
          f.prankPhase = 'pose';
          f.vx *= 0.7;
          if (f.stateTick === 1) {
            f.scaleX = 1.16;
            f.scaleY = 0.86;
          }
          if (f.stateTick % 5 === 0) {
            this.particles.spawn(
              'star',
              f.x + (Math.random() - 0.5) * 44,
              f.y - 52 - Math.random() * 44,
              (Math.random() - 0.5) * 1.4,
              -1.1,
              8,
              2,
              18,
              '#F472B6',
              0
            );
          }
        } else if (f.stateTick < 280) {
          // Steps 2-7: Extended 5-second viral comedy levitation matching Bacchesh's 0:33-0:38 track!
          if (f.prankPhase !== 'levitate') {
            f.prankPhase = 'levitate';
            f.grounded = false;
            f.scaleX = 0.86;
            f.scaleY = 1.22;
            this.audio?.play('prank_rise');
            this.particles.spawnDust(f.x, 0, 7);
          }
          if (f.stateTick === 90 || f.stateTick === 180 || f.stateTick === 245) {
            this.floatingTexts.spawn(f.x, f.y - 126, f.stateTick === 180 ? 'BADMAASHI?!' : 'VIBE CHECK!', '#FDE047', 1.15);
            triggerCrowdReaction(this.crowd, 'laugh', 80);
          }

          f.levitateTicks = 10;
          f.invulnTicks = 2;
          const floatWave = Math.sin((f.stateTick - 16) * 0.2) * 10;
          const targetLevY = -104 + floatWave;
          f.y += (targetLevY - f.y) * 0.22;
          f.vy = 0;
          f.vx *= 0.82;

          // Musical notes & pink comic sparkles orbiting Bacchesh across the full 5s dance
          if (f.stateTick % 9 === 0) {
            this.particles.spawn(
              'note',
              f.x + (Math.random() - 0.5) * 68,
              f.y - 68 - Math.random() * 38,
              (Math.random() - 0.5) * 1.6,
              -1.5,
              15,
              10,
              32,
              f.stateTick % 18 === 0 ? '#F472B6' : '#38BDF8',
              -0.015
            );
          }
          if (f.stateTick % 6 === 0) {
            this.particles.spawn(
              'star',
              f.x + (Math.random() - 0.5) * 52,
              f.y - 26,
              (Math.random() - 0.5) * 2.2,
              0.8,
              7,
              1,
              18,
              '#FDE047',
              0.04
            );
          }

          // Trigger opponent shock & confusion freeze at tick 32
          if (f.stateTick === 32 && !f.prankTriggeredOpponent) {
            f.prankTriggeredOpponent = true;
            this.triggerBaccheshPrankOnOpponent(f, opponent, atk);
          }
        } else {
          // Enter silly_land drop phase cleanly at tick 280 (~4.67s in, lands ~5.1s!)
          f.prankPhase = 'silly_land';
          f.levitateTicks = 0;
          f.vy = 11.5;
        }

        // Clamp horizontal bounds cleanly without interfering with levitation
        f.x += f.vx;
        if (f.x < ARENA_MIN_X) {
          f.x = ARENA_MIN_X;
          if (f.vx < 0) f.vx = 0;
        } else if (f.x > ARENA_MAX_X) {
          f.x = ARENA_MAX_X;
          if (f.vx > 0) f.vx = 0;
        }
        return;
      }

      // GG Purple G energy gathering sparks during hand-seal startup
      if (f.id === 'gg' && f.activeAttack === 'special' && f.stateTick < atk.startup) {
        if (f.stateTick % 2 === 0) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 34 + Math.random() * 22;
          this.particles.spawn(
            'energy',
            f.x + f.facing * 26 + Math.cos(ang) * dist,
            f.y - 78 + Math.sin(ang) * dist,
            -Math.cos(ang) * 3.0,
            -Math.sin(ang) * 3.0,
            6,
            1,
            12,
            '#C084FC',
            0
          );
        }
      }

      // Kutta Wild Dog Bite startup energy sparks
      if (f.id === 'kutta' && f.activeAttack === 'special' && f.stateTick < atk.startup && f.stateTick % 3 === 0) {
        this.particles.spawn(
          'energy',
          f.x + (Math.random() - 0.5) * 44,
          f.y - 52 + (Math.random() - 0.5) * 48,
          (Math.random() - 0.5) * 1.4,
          -1.2,
          7,
          1,
          14,
          '#A855F7',
          0
        );
      }

      // Aloo Flowey Ambush (Undertale Flowey pops out of the floor!)
      if (f.id === 'aloo' && f.activeAttack === 'special') {
        if (f.stateTick < atk.startup && f.stateTick % 3 === 0) {
          this.particles.spawn(
            'star',
            f.x + (Math.random() - 0.5) * 54,
            f.y - 70 + (Math.random() - 0.5) * 44,
            (Math.random() - 0.5) * 1.4,
            -1.4,
            7,
            1,
            16,
            '#FDE047',
            0
          );
        }
        if (f.stateTick === atk.startup && !f.projectileSpawned) {
          f.projectileSpawned = true;
          this.spawnAlooFloweyAmbush(f, atk);
        }
      }

      // Elu UFO Ray Strike alien beacon sparks during startup & spawn UFO
      if (f.id === 'elu' && f.activeAttack === 'special') {
        if (f.stateTick < atk.startup && f.stateTick % 3 === 0) {
          this.particles.spawn(
            'energy',
            f.x + (Math.random() - 0.5) * 52,
            f.y - 78 + (Math.random() - 0.5) * 42,
            (Math.random() - 0.5) * 1.4,
            -2.4,
            6,
            1,
            16,
            f.stateTick % 6 === 0 ? '#22D3EE' : '#A3E635',
            0
          );
        }
        if (f.stateTick === atk.startup && !f.projectileSpawned) {
          f.projectileSpawned = true;
          this.spawnEluUfoStrike(f, atk);
        }
      }

      // Brush Calligraphy Ink Surge swirling brush sparks
      if (f.id === 'brush' && f.activeAttack === 'special' && f.stateTick % 3 === 0) {
        this.particles.spawn(
          'paint',
          f.x + f.facing * 26,
          f.y - 72 + (Math.random() - 0.5) * 34,
          f.facing * 2.4,
          (Math.random() - 0.5) * 2.2,
          7,
          2,
          16,
          f.stateTick % 6 === 0 ? '#FACC15' : '#6366F1',
          0.14
        );
      }

      // Tejpav Upma Ball Barrage: staggered volley of 5 steaming upma balls!
      if (f.id === 'teju' && f.activeAttack === 'special') {
        if (f.stateTick < atk.startup && f.stateTick % 2 === 0) {
          this.particles.spawn(
            'steam',
            f.x + f.facing * 28 + (Math.random() - 0.5) * 24,
            f.y - 84 + (Math.random() - 0.5) * 24,
            (Math.random() - 0.5) * 1.2,
            -1.8,
            8,
            16,
            18,
            'rgba(254, 243, 199, 0.78)',
            -0.04
          );
        }
        const upmaOffsets = [6, 12, 18, 24];
        const waveIdx = upmaOffsets.indexOf(f.stateTick - atk.startup);
        if (waveIdx >= 0) {
          this.spawnTejpavUpmaBall(f, atk, waveIdx + 1);
        }
      }

      // Spawn initial projectile right when active frames begin
      if (atk.spawnsProjectile && !f.projectileSpawned && f.stateTick === atk.startup) {
        f.projectileSpawned = true;
        this.spawnSpecialProjectile(f, atk);
      }

      // Cancel window: if attack connected and player buffered a legal cancel attack
      if (
        f.attackHasHit &&
        f.bufferedAttack &&
        atk.cancelableInto &&
        atk.cancelableInto.includes(f.bufferedAttack) &&
        f.stateTick >= atk.startup + 1
      ) {
        const nextKind = f.bufferedAttack;
        if (this.tryStartAttack(f, nextKind)) {
          this.applyPhysicsAndBounds(f, cfg);
          return;
        }
      }

      // Landing cancels jump attack cleanly
      if (f.activeAttack === 'jump_attack' && f.grounded) {
        f.activeAttack = null;
        this.setFighterState(f, 'land');
      } else if (f.stateTick >= totalTicks) {
        f.activeAttack = null;
        f.levitateTicks = 0;
        f.prankPhase = 'none';
        this.setFighterState(f, f.grounded ? 'idle' : 'fall');
      }

      // Subtle forward momentum on heavy attacks
      if (f.grounded) {
        f.vx *= 0.8;
      }
      this.applyPhysicsAndBounds(f, cfg);
      return;
    }

    // ------------------------------------------------------------------
    // NEUTRAL ACTIONS: ATTACKS, BLOCK, MOVEMENT, JUMP, SPRINT
    // ------------------------------------------------------------------

    // Check buffered or fresh attacks
    if (f.bufferedAttack) {
      const requested = f.grounded ? f.bufferedAttack : 'jump_attack';
      if (this.tryStartAttack(f, requested)) {
        this.applyPhysicsAndBounds(f, cfg);
        return;
      }
    }

    // Blocking (standing or crouching)
    f.crouching = input.down && f.grounded;
    if (input.block && f.grounded) {
      this.setFighterState(f, 'block');
      f.vx *= 0.72;
      this.updateKuttaStamina(f, false);
      this.applyPhysicsAndBounds(f, cfg);
      return;
    }

    // Jumping
    if (input.justUp && f.grounded) {
      f.grounded = false;
      f.vy = cfg.jumpVelocity;
      f.scaleX = 0.84;
      f.scaleY = 1.2;
      this.setFighterState(f, 'jump_rise');
      this.audio?.play('jump');
      this.particles.spawnDust(f.x, 0, 5);
    }

    // Horizontal movement & Kutta sprint stamina
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const movingForward = moveDir !== 0 && moveDir === f.facing;
    const wantsSprint = input.sprint && movingForward && f.grounded && !f.crouching;

    const isSprinting = this.updateKuttaStamina(f, wantsSprint);

    if (f.grounded) {
      if (f.crouching) {
        f.vx *= 0.72;
        this.setFighterState(f, 'idle');
      } else if (moveDir !== 0) {
        let speed = movingForward ? cfg.walkSpeed : cfg.backWalkSpeed;
        if (isSprinting) {
          speed = cfg.sprintSpeed;
          this.setFighterState(f, 'sprint');
          // Motion trails while sprinting
          if (this.worldTicks % 4 === 0) {
            this.afterimages.spawn(
              f.slot,
              f.id,
              f.x,
              f.y,
              f.facing,
              f.state,
              f.stateTick,
              f.scaleX,
              f.scaleY,
              cfg.palette.energy,
              10
            );
          }
        } else {
          if (cfg.hasSprintStamina && f.exhausted) {
            speed *= 0.52; // Sprint fatigue slowdown!
          }
          this.setFighterState(f, movingForward ? 'walk_forward' : 'walk_backward');
        }
        // Snappy acceleration
        f.vx += (moveDir * speed - f.vx) * 0.42;
        f.walkCycle += Math.abs(f.vx) * 0.09;
      } else {
        // Smooth grounded deceleration
        f.vx *= 0.72;
        if (Math.abs(f.vx) < 0.15) f.vx = 0;
        if (f.state !== 'land' || f.stateTick > 6) {
          this.setFighterState(f, 'idle');
        }
      }
    } else {
      // Air control & jump phase animation
      if (moveDir !== 0) {
        f.vx += (moveDir * cfg.walkSpeed * 0.9 - f.vx) * 0.1;
      }
      if (f.vy < -2.2) {
        this.setFighterState(f, 'jump_rise');
      } else if (f.vy <= 2.2) {
        this.setFighterState(f, 'jump_peak');
      } else {
        this.setFighterState(f, 'fall');
      }
    }

    this.applyPhysicsAndBounds(f, cfg);
  }

  private updateKuttaStamina(f: FighterState, wantsSprint: boolean): boolean {
    const cfg = FIGHTER_ROSTER[f.id];
    if (!cfg.hasSprintStamina) {
      return wantsSprint;
    }

    if (wantsSprint && !f.exhausted && f.stamina > 0) {
      f.stamina = Math.max(0, f.stamina - 1.35);
      if (f.stamina <= 0) {
        f.exhausted = true;
        this.floatingTexts.spawn(f.x, f.y - 132, 'EXHAUSTED!', '#FB923C', 1.05);
      }
      return true;
    }

    // Regenerate stamina when not sprinting
    const regenRate = f.exhausted ? 0.45 : 0.7;
    f.stamina = Math.min(100, f.stamina + regenRate);
    if (f.exhausted) {
      if (this.worldTicks % 16 === 0) {
        this.particles.spawn(
          'sweat',
          f.x + (Math.random() - 0.5) * 24,
          f.y - 98,
          (Math.random() - 0.5) * 1.5,
          -1.8,
          4,
          1,
          20,
          '#7DD3FC',
          0.2
        );
      }
      if (f.stamina >= 45) {
        f.exhausted = false;
      }
    }
    return false;
  }

  private triggerBaccheshPrankOnOpponent(
    bacchesh: FighterState,
    opponent: FighterState,
    atk: AttackFrameData
  ): void {
    if (opponent.hp <= 0 || opponent.invulnTicks > 0) return;

    const dist = Math.abs(opponent.x - bacchesh.x);
    if (dist > 560) {
      this.floatingTexts.spawn(bacchesh.x, bacchesh.y - 135, 'TOO FAR!', '#F472B6', 1.0);
      return;
    }

    const oppCfg = FIGHTER_ROSTER[opponent.id];

    // Preserve Topaar Teju's 3-Combo + Special Instant KO rule!
    if (oppCfg.comboFinisherVulnerable && opponent.completedCombosReceived >= 3) {
      opponent.hp = 0;
      opponent.hitFlashTicks = 12;
      opponent.vx = (opponent.x >= bacchesh.x ? 1 : -1) * 14;
      opponent.vy = -8;
      opponent.grounded = false;
      this.setFighterState(opponent, 'defeat');
      this.hitStopTicks = 8;
      addCameraShake(this.camera, 0.95, bacchesh.facing, -0.3);
      this.particles.spawnHitBurst(opponent.x, opponent.y - 70, '#FDE047', 28, bacchesh.facing);
      this.floatingTexts.spawn(
        opponent.x,
        opponent.y - 150,
        'INSTANT KO!',
        '#FDE047',
        1.45,
        '3-COMBO PRANK FINISHER',
        70
      );
      this.triggerKO(bacchesh.slot, '3-Combo + Special Instant KO!');
      return;
    }

    // Apply hilarious temporary confusion freeze across Bacchesh's prank dance (4.3s = 260 ticks, breaks if hit!)
    const prankDmg = Math.min(atk.damage, Math.max(0, opponent.hp - 1));
    opponent.hp = Math.max(1, opponent.hp - prankDmg);
    bacchesh.totalDamageDealt += prankDmg;
    opponent.confusedTicks = 260; // ~4.33 seconds confusion synced with Bacchesh's 5s song dance
    opponent.activeAttack = null;
    opponent.prankPhase = 'none';
    opponent.hitStunTicks = 0;
    opponent.blockStunTicks = 0;
    opponent.vx = (opponent.x >= bacchesh.x ? 1 : -1) * 2.8;
    opponent.scaleX = 0.86;
    opponent.scaleY = 1.18;
    this.setFighterState(opponent, 'confused');

    this.audio?.play('prank_surprise');
    this.audio?.play('crowd_laugh');
    addCameraShake(this.camera, 0.34, bacchesh.facing, -0.2);
    triggerCrowdReaction(this.crowd, 'laugh', 150);

    // Burst of spinning stars & question marks around the baffled opponent
    const headY = opponent.y - oppCfg.bodyHeight - 8;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      this.particles.spawn(
        i % 2 === 0 ? 'question' : 'star',
        opponent.x + Math.cos(ang) * 24,
        headY + Math.sin(ang) * 14,
        Math.cos(ang) * 2.1,
        -1.6 - Math.random() * 1.1,
        15,
        8,
        34,
        i % 2 === 0 ? '#FDE047' : '#F472B6',
        0.02
      );
    }

    this.floatingTexts.spawn(
      opponent.x,
      headY - 20,
      'CONFUSED?!',
      '#FDE047',
      1.25,
      'PRANKED!'
    );
  }

  private hasOpponentActiveSpecial(caster: FighterState): boolean {
    const opp = this.fighters[caster.slot === 0 ? 1 : 0];
    if (opp.activeAttack === 'special') return true;
    if (this.landuBeams.some((b) => b.active && b.ownerSlot === opp.slot)) return true;
    if (this.ufoStrikes.some((u) => u.active && u.ownerSlot === opp.slot)) return true;
    if (this.floweyAmbushes.some((fl) => fl.active && fl.ownerSlot === opp.slot)) return true;
    if (this.projectiles.items.some((p) => p.active && p.isSpecial && p.ownerSlot === opp.slot)) {
      return true;
    }
    return false;
  }

  private tryStartAttack(f: FighterState, kind: AttackKind): boolean {
    const cfg = FIGHTER_ROSTER[f.id];
    const atk = cfg.attacks[kind];

    if (kind === 'special') {
      if (this.mode !== 'training' && f.specialsUsed >= MAX_SPECIALS_PER_ROUND) return false;
      if (this.hasOpponentActiveSpecial(f)) return false;
      if (f.meter < atk.meterCost) return false;
      if (f.specialCooldownTicks > 0) return false;
    }

    if (kind === 'special') {
      f.specialsUsed += 1;
      f.meter = Math.max(0, f.meter - atk.meterCost);
      const baseCd = cfg.specialCooldownTicks ?? 180;
      f.specialMaxCooldownTicks = baseCd;
      f.specialCooldownTicks = baseCd;
      f.prankPhase = 'none';
      f.prankTriggeredOpponent = false;
      f.landuPhase = 'none';
      f.landuLaserFired = false;
      this.superFlashTicks = 32;
      this.superFlashCasterSlot = f.slot;
      this.superFlashLabel = atk.name.toUpperCase() + '!';
      this.specialCamCasterSlot = f.slot;
      this.specialCamTicks = f.id === 'bacchesh' ? 295 : f.id === 'landu' ? 755 : 88;
      if (!this.slowMoFinisher.active) {
        setCameraImpactFocus(this.camera, f.x, f.y - 74, 1.24);
      }

      if (f.id === 'gg') {
        this.audio?.play('special_gg');
        triggerCrowdReaction(this.crowd, 'shock', 95);
        this.floatingTexts.spawn(f.x, f.y - 142, 'BADA WALA G!', '#C084FC', 1.28);
        this.setTicker(
          'ALERT: Giant purple "G" spotted falling from the canteen ceiling!',
          220,
          'GG summoned a literal metric-ton G from orbit — gravity bills pending!',
          'bro thinks he is a typography final boss 💀'
        );
      } else if (f.id === 'bacchesh') {
        f.prankPhase = 'pose';
        this.audio?.play('prank_start');
        this.audio?.play('bacchesh_song_clip');
        triggerCrowdReaction(this.crowd, 'shock', 70);
        this.floatingTexts.spawn(f.x, f.y - 122, 'PRANK TIME!', '#F472B6', 1.22);
        this.setTicker(
          'VIRAL CLIP: Bacchesh levitating in polka-dot shorts for 5 seconds — 1M views!',
          320,
          'Newton just resigned after watching Bacchesh levitate mid-brawl!',
          'polka-dot shorts aura is actually undefeated 😂'
        );
      } else if (f.id === 'aloo') {
        this.audio?.play('special_aloo');
        triggerCrowdReaction(this.crowd, 'shock', 95);
        this.floatingTexts.spawn(f.x, f.y - 164, 'HOWDY! FLOWEY!', '#FDE047', 1.26);
        this.setTicker(
          'BREAKING: Aloo summoned Flowey from Undertale — watch out for pellets!',
          240,
          'Unlicensed talking flower erupts from the tiles during lunch break!',
          'HOWDY! get friendliness-pelleted bozo 🌼🔥'
        );
      } else if (f.id === 'kutta') {
        this.audio?.play('special_kutta');
        triggerCrowdReaction(this.crowd, 'shock', 90);
        this.floatingTexts.spawn(f.x, f.y - 140, 'WILD DOG!', '#FB923C', 1.24);
        this.setTicker(
          'CANTEEN ALERT: Wild street dog unleashed — runs, bites, vanishes in smoke!',
          220,
          'Watchman failed to stop a ninja street dog with zero chill!',
          'kutta called backup from outside the school gate 🐕💨'
        );
      } else if (f.id === 'elu') {
        this.audio?.play('special_elu');
        triggerCrowdReaction(this.crowd, 'shock', 100);
        this.floatingTexts.spawn(f.x, f.y - 140, 'UFO RAY STRIKE!', '#22D3EE', 1.24);
        this.setTicker(
          'UFO SIGHTING: Alien saucer zapping students near the samosa counter!',
          220,
          'Radar confirms an alien saucer locked onto 10th-B courtyard!',
          'Elu phoned ISRO and got a whole UFO instead 🛸⚡'
        );
      } else if (f.id === 'brush') {
        this.audio?.play('special_brush');
        triggerCrowdReaction(this.crowd, 'applause', 90);
        this.floatingTexts.spawn(f.x, f.y - 140, 'INK SURGE!', '#818CF8', 1.2);
        this.setTicker(
          'ART ATTACK: Brush splashes poster paint all over the canteen floor!',
          200,
          'Principal furious as art-room budget floods the fighting lane!',
          'bro painted the opponent like a Class 5 chart paper 🎨'
        );
      } else if (f.id === 'teju') {
        this.audio?.play('special_teju');
        triggerCrowdReaction(this.crowd, 'celebrate', 100);
        this.floatingTexts.spawn(f.x, f.y - 146, 'UPMA BALL BARRAGE!', '#FDE047', 1.25);
        this.setTicker(
          'CANTEEN NEWS: Hot Upma balls flying at 90 km/h — chutney sold separately!',
          240,
          'Canteen Auntie shocked as Tejpav weaponizes breakfast Upma balls!',
          'extra suji damage + zero coconut chutney mercy 🍲💥'
        );
      } else if (f.id === 'landu') {
        f.landuPhase = 'chant_levitate';
        f.grounded = false;
        f.levitateTicks = 12;
        this.audio?.play('special_generic');
        this.audio?.play('landu_chant_clip');
        triggerCrowdReaction(this.crowd, 'shock', 150);
        this.floatingTexts.spawn(f.x, f.y - 144, 'SHAKTI CHANT!', '#FACC15', 1.3);
        this.setTicker(
          'BOSS ALERT: Landu is levitating to the viral chant — watch out for smoke & eye lasers!',
          380,
          'Smoke clouds forming around Landu — Superhero mode incoming!',
          'wait for the "Lauden Bhujem" drop 💀🔥'
        );
      } else {
        this.audio?.play('special_generic');
        triggerCrowdReaction(this.crowd, 'shock', 95);
        this.floatingTexts.spawn(f.x, f.y - 140, atk.name.toUpperCase() + '!', cfg.palette.energy, 1.15);
      }

      this.afterimages.spawn(
        f.slot,
        f.id,
        f.x,
        f.y,
        f.facing,
        'special',
        0,
        1.12,
        0.92,
        cfg.palette.energy,
        16
      );
    } else {
      this.audio?.play('whiff');
    }

    f.activeAttack = kind;
    f.attackHasHit = false;
    f.projectileSpawned = false;
    f.bufferedAttack = null;
    f.bufferTicks = 0;

    // Slight stretch/lunge juice on attack start
    f.scaleX = 1.12;
    f.scaleY = 0.92;
    if (f.grounded && kind !== 'special') {
      f.vx = f.facing * (kind === 'heavy_punch' ? 4.4 : 2.6);
    }

    this.setFighterState(f, kind);
    return true;
  }

  private applyPhysicsAndBounds(f: FighterState, cfg = FIGHTER_ROSTER[f.id]): void {
    // Horizontal position
    f.x += f.vx;

    // Safety: never leave a floating fighter marked as grounded when not levitating
    if (f.y < -1 && f.levitateTicks <= 0) {
      f.grounded = false;
    }

    // Gravity & ground landing (skip gravity while Bacchesh/Landu are actively levitating)
    if (!f.grounded && f.levitateTicks <= 0) {
      f.vy += cfg.gravity;
      f.y += f.vy;
      if (f.y >= 0) {
        f.y = 0;
        f.vy = 0;
        f.grounded = true;
        // Landing squash-and-stretch + dust puff
        f.scaleX = 1.22;
        f.scaleY = 0.78;
        this.audio?.play('land');
        this.particles.spawnDust(f.x, 0, 5);
        if (f.state === 'fall' || f.state === 'jump_peak' || f.state === 'jump_rise') {
          this.setFighterState(f, 'land');
        }
      }
    } else if (f.levitateTicks > 0) {
      f.levitateTicks -= 1;
    }

    // Clamp strictly inside arena bounds
    if (f.x < ARENA_MIN_X) {
      f.x = ARENA_MIN_X;
      if (f.vx < 0) f.vx = 0;
    } else if (f.x > ARENA_MAX_X) {
      f.x = ARENA_MAX_X;
      if (f.vx > 0) f.vx = 0;
    }
  }

  private resolvePushboxCollision(): void {
    const f0 = this.fighters[0];
    const f1 = this.fighters[1];
    // Allow jumping cleanly over each other
    if (Math.abs(f0.y - f1.y) > 78) return;

    const minDist = (FIGHTER_ROSTER[f0.id].bodyWidth + FIGHTER_ROSTER[f1.id].bodyWidth) * 0.44;
    const dx = f1.x - f0.x;
    const absDx = Math.abs(dx);
    if (absDx < minDist) {
      const overlap = (minDist - absDx) * 0.5;
      const dir = dx >= 0 ? 1 : -1;
      f0.x = Math.max(ARENA_MIN_X, Math.min(ARENA_MAX_X, f0.x - dir * overlap));
      f1.x = Math.max(ARENA_MIN_X, Math.min(ARENA_MAX_X, f1.x + dir * overlap));
    }
  }

  private spawnSpecialProjectile(f: FighterState, atk: AttackFrameData): void {
    const cfg = FIGHTER_ROSTER[f.id];
    const opponent = this.fighters[f.slot === 0 ? 1 : 0];

    if (f.id === 'gg') {
      // GG: Giant "G" looms ominously above the opponent before plummeting straight down!
      const dropX = Math.max(ARENA_MIN_X + 20, Math.min(ARENA_MAX_X - 20, opponent.x));
      this.floatingTexts.spawn(dropX, -205, 'INCOMING G!', '#E9D5FF', 1.12);
      this.projectiles.spawn({
        ownerSlot: f.slot,
        ownerId: f.id,
        kind: 'purple_g',
        x: dropX,
        y: -290,
        vx: 0,
        vy: 0,
        gravity: 1.05,
        radius: 48,
        damage: atk.damage,
        chipDamage: atk.chipDamage,
        hitStun: atk.hitStun,
        knockbackX: atk.knockbackX,
        knockbackY: atk.knockbackY,
        hitStop: atk.hitStop,
        lifeTicks: 46,
        maxLifeTicks: 46,
        causesSlip: false,
        causesKnockdown: true,
        isSpecial: true,
        hitGroundBehavior: 'purple_slam',
        color: cfg.palette.accent,
        secondaryColor: cfg.palette.energy,
      });
      return;
    }

    if (f.id === 'kutta') {
      // Kutta: Spawns ONE wild dog in a puff of smoke that sprints, bites, and vanishes in smoke!
      const spawnX = f.x + f.facing * 44;
      this.particles.spawnSmokePoof(spawnX, -28, 16);
      this.audio?.play('smoke_poof');
      this.projectiles.spawn({
        ownerSlot: f.slot,
        ownerId: f.id,
        kind: 'wild_dog',
        x: spawnX,
        y: -26,
        vx: f.facing * 8.6,
        vy: 0,
        gravity: 0,
        radius: 32,
        damage: atk.damage,
        chipDamage: atk.chipDamage,
        hitStun: atk.hitStun,
        knockbackX: atk.knockbackX,
        knockbackY: atk.knockbackY,
        hitStop: atk.hitStop,
        lifeTicks: 90,
        maxLifeTicks: 90,
        causesSlip: false,
        causesKnockdown: true,
        isSpecial: true,
        hitGroundBehavior: 'smoke_poof',
        color: '#D97706',
        secondaryColor: '#FDE68A',
      });
      return;
    }

    if (f.id === 'teju') {
      this.spawnTejpavUpmaBall(f, atk, 0);
      return;
    }

    // Brush & fallback projectile specials
    this.projectiles.spawn({
      ownerSlot: f.slot,
      ownerId: f.id,
      kind: f.id === 'brush' ? 'ink_arc' : 'pink_paint',
      x: f.x + f.facing * 46,
      y: f.y - cfg.bodyHeight * 0.58,
      vx: f.facing * 10.2,
      vy: 0,
      radius: 26,
      damage: atk.damage,
      chipDamage: atk.chipDamage,
      hitStun: atk.hitStun,
      knockbackX: atk.knockbackX,
      knockbackY: atk.knockbackY,
      hitStop: atk.hitStop,
      lifeTicks: 75,
      maxLifeTicks: 75,
      causesSlip: Boolean(atk.causesSlip),
      isSpecial: true,
      color: cfg.palette.accent,
      secondaryColor: cfg.palette.energy,
    });
  }

  private spawnAlooFloweyAmbush(f: FighterState, _atk: AttackFrameData): void {
    const opp = this.fighters[f.slot === 0 ? 1 : 0];
    const spawnX = Math.max(ARENA_MIN_X + 36, Math.min(ARENA_MAX_X - 36, f.x + f.facing * 92));
    const faceDir: 1 | -1 = opp.x >= spawnX ? 1 : -1;
    this.particles.spawnDust(spawnX, 0, 9);
    this.floatingTexts.spawn(spawnX, -112, 'HOWDY!', '#FDE047', 1.2);
    this.floweyAmbushes.push({
      active: true,
      ownerSlot: f.slot,
      x: spawnX,
      y: 0,
      tick: 0,
      popTicks: 14,
      chargeTicks: 50,
      exitTicks: 14,
      pelletsFired: false,
      facing: faceDir,
    });
  }

  private updateFloweyAmbushes(): void {
    for (let i = this.floweyAmbushes.length - 1; i >= 0; i--) {
      const fl = this.floweyAmbushes[i];
      if (!fl.active) {
        this.floweyAmbushes.splice(i, 1);
        continue;
      }

      const defender = this.fighters[fl.ownerSlot === 0 ? 1 : 0];
      fl.tick += 1;

      if (fl.tick <= fl.popTicks) {
        // Flowey pops out of the canteen floor smoothly!
        const t = fl.tick / fl.popTicks;
        fl.y = -72 * Math.sin(t * Math.PI * 0.5);
      } else if (fl.tick <= fl.popTicks + fl.chargeTicks) {
        fl.y = -72 + Math.sin(fl.tick * 0.28) * 3.5;
        fl.facing = defender.x >= fl.x ? 1 : -1;

        if (!fl.pelletsFired && fl.tick % 4 === 0) {
          this.particles.spawn(
            'star',
            fl.x + Math.cos(fl.tick * 0.5) * 36,
            fl.y + Math.sin(fl.tick * 0.5) * 28,
            0,
            -0.5,
            6,
            1,
            14,
            '#FFFFFF',
            0
          );
        }

        if (!fl.pelletsFired && fl.tick === fl.popTicks + 14) {
          fl.pelletsFired = true;
          const atk = FIGHTER_ROSTER.aloo.attacks.special;
          this.audio?.play('flowey_pellets');
          this.floatingTexts.spawn(fl.x, fl.y - 52, 'FRIENDLINESS PELLETS!', '#FFFFFF', 1.0);
          const dir = fl.facing;
          // 5 spinning white "friendliness pellets" in an Undertale-style spread fan!
          const pelletSpecs = [
            { vy: -2.2, vx: 8.6, yOff: -14, seed: 0 },
            { vy: -1.0, vx: 9.4, yOff: -4, seed: 1 },
            { vy: 0.2, vx: 10.0, yOff: 4, seed: 2 },
            { vy: 1.3, vx: 9.2, yOff: 14, seed: 3 },
            { vy: -3.0, vx: 8.2, yOff: -20, seed: 4 },
          ];
          for (let pIdx = 0; pIdx < pelletSpecs.length; pIdx++) {
            const ps = pelletSpecs[pIdx];
            const isFinal = pIdx === 2;
            this.projectiles.spawn({
              ownerSlot: fl.ownerSlot,
              ownerId: 'aloo',
              kind: 'flowey_pellet',
              x: fl.x + dir * 24,
              y: fl.y + ps.yOff,
              vx: dir * ps.vx,
              vy: ps.vy,
              gravity: 0.03,
              radius: 18,
              damage: atk.damage,
              chipDamage: atk.chipDamage,
              hitStun: atk.hitStun,
              knockbackX: isFinal ? 7.5 : atk.knockbackX,
              knockbackY: isFinal ? -3.8 : atk.knockbackY,
              hitStop: isFinal ? 4 : 2,
              lifeTicks: 90,
              maxLifeTicks: 90,
              causesSlip: false,
              causesKnockdown: isFinal,
              isSpecial: true,
              variantSeed: ps.seed,
              color: '#FDE047',
              secondaryColor: '#FFFFFF',
            });
          }
        }
      } else {
        // Flowey burrows back underground cleanly
        const exitElapsed = fl.tick - fl.popTicks - fl.chargeTicks;
        const t = Math.min(1, exitElapsed / fl.exitTicks);
        fl.y = -72 * (1 - t);
        if (exitElapsed >= fl.exitTicks) {
          this.particles.spawnDust(fl.x, 0, 6);
          fl.active = false;
          this.floweyAmbushes.splice(i, 1);
        }
      }
    }
  }

  private setTicker(text: string, durationTicks = 240, anchor?: string, troll?: string): void {
    this.tickerText = text;
    this.tickerTimerTicks = durationTicks;
    if (anchor && troll) {
      this.newsDesk = { anchor, troll };
    }
  }

  private updateTicker(): void {
    if (this.tickerTimerTicks > 0) {
      this.tickerTimerTicks -= 1;
      return;
    }
    const headlines: Array<{ ticker: string; anchor: string; troll: string }> = [
      {
        ticker: 'LIVE CANTEEN NEWS: Crowd cheering louder than PT Sir’s whistle!',
        anchor: 'Studio Report: PT Sir abhi bhi corridor mein chai dhoondh rahe hain!',
        troll: '10th-B Troll: Strategic retreat nahi, ye 4D chess hai bro!',
      },
      {
        ticker: '10TH-B GOSSIP: Principal still doesn’t know about the canteen showdown!',
        anchor: 'Exclusive: Canteen samosa counter par live bhidant!',
        troll: '10th-B Troll: Bhai camera zoom kar, reel viral jayegi!',
      },
      {
        ticker: 'TRENDING: Samosa counter sold out — fighters trading combos instead!',
        anchor: 'Breaking Bakwas: Homework pending hai par ladai priority hai!',
        troll: '10th-B Troll: Seedha muh pe padega abhi dekhna!',
      },
      {
        ticker: 'BREAKING: Backbenchers placing bets with extra sambar cups!',
        anchor: 'Aaj Ka Mudda: Kya aaj class monitor badal jayega?',
        troll: '10th-B Troll: Full syllabus ke bahar ka attack aa raha hai!',
      },
      {
        ticker: 'LIVE STREAM: 4.2K students watching from the school corridor!',
        anchor: 'Live Desk: Crowd hype meter 100% par pahunch gaya hai!',
        troll: '10th-B Troll: Maaro! Maaro! Bell bajne se pehle KO!',
      },
    ];
    this.tickerCycle = (this.tickerCycle + 1) % headlines.length;
    const item = headlines[this.tickerCycle];
    this.tickerText = item.ticker;
    this.newsDesk = { anchor: item.anchor, troll: item.troll };
    this.tickerTimerTicks = 280;
  }

  private spawnTejpavUpmaBall(f: FighterState, atk: AttackFrameData, index: number): void {
    const isFinal = index === 4;
    const speeds = [8.4, 9.2, 8.8, 9.8, 9.5];
    const vyArcs = [-2.6, -3.8, -1.8, -4.2, -3.0];
    const yOffs = [-86, -94, -76, -98, -88];
    const spawnX = f.x + f.facing * 44;
    const spawnY = f.y + yOffs[index % yOffs.length];

    this.particles.spawn(
      'steam',
      spawnX,
      spawnY - 8,
      f.facing * 1.4,
      -1.6,
      7,
      15,
      16,
      'rgba(254, 243, 199, 0.72)',
      -0.04
    );

    this.projectiles.spawn({
      ownerSlot: f.slot,
      ownerId: f.id,
      kind: 'upma_ball',
      x: spawnX,
      y: spawnY,
      vx: f.facing * speeds[index % speeds.length],
      vy: vyArcs[index % vyArcs.length],
      gravity: 0.14,
      radius: isFinal ? 25 : 19,
      damage: isFinal ? atk.damage + 12 : atk.damage,
      chipDamage: atk.chipDamage,
      hitStun: atk.hitStun,
      knockbackX: isFinal ? 9.5 : atk.knockbackX,
      knockbackY: isFinal ? -4.5 : atk.knockbackY,
      hitStop: isFinal ? 5 : 2,
      lifeTicks: 90,
      maxLifeTicks: 90,
      causesSlip: false,
      causesKnockdown: isFinal,
      isSpecial: true,
      variantSeed: index,
      color: '#F59E0B',
      secondaryColor: '#FEF3C7',
    });
  }

  private spawnEluUfoStrike(f: FighterState, atk: AttackFrameData): void {
    const opponent = this.fighters[f.slot === 0 ? 1 : 0];
    const spawnX = Math.max(ARENA_MIN_X + 20, Math.min(ARENA_MAX_X - 20, opponent.x));
    this.floatingTexts.spawn(spawnX, -205, 'UFO LOCK-ON!', '#22D3EE', 1.1);
    this.ufoStrikes.push({
      active: true,
      ownerSlot: f.slot,
      x: spawnX,
      y: -258,
      targetX: spawnX,
      tick: 0,
      hoverTicks: 24,
      beamTicks: 36,
      exitTicks: 14,
      damagePerRay: atk.damage,
      chipDamage: atk.chipDamage,
      raysFired: 0,
    });
  }

  private updateUfoStrikes(): void {
    for (let i = this.ufoStrikes.length - 1; i >= 0; i--) {
      const u = this.ufoStrikes[i];
      if (!u.active) {
        this.ufoStrikes.splice(i, 1);
        continue;
      }

      const attacker = this.fighters[u.ownerSlot];
      const defender = this.fighters[u.ownerSlot === 0 ? 1 : 0];
      u.tick += 1;

      if (u.tick <= u.hoverTicks) {
        u.x += (defender.x - u.x) * 0.11;
        u.x = Math.max(ARENA_MIN_X + 20, Math.min(ARENA_MAX_X - 20, u.x));
        u.targetX = u.x;
        if (u.tick % 4 === 0) {
          this.particles.spawn(
            'energy',
            u.x + (Math.random() - 0.5) * 48,
            u.y + 18,
            (Math.random() - 0.5) * 1.4,
            1.6,
            5,
            1,
            14,
            u.tick % 8 === 0 ? '#A3E635' : '#22D3EE',
            0
          );
        }
      } else if (u.tick <= u.hoverTicks + u.beamTicks) {
        const beamElapsed = u.tick - u.hoverTicks - 1;
        if (beamElapsed % 3 === 0) {
          this.particles.spawn(
            'spark',
            u.x + (Math.random() - 0.5) * 34,
            -6,
            (Math.random() - 0.5) * 4.5,
            -2.5 - Math.random() * 2.5,
            6,
            1,
            12,
            beamElapsed % 6 === 0 ? '#A3E635' : '#22D3EE',
            0.12
          );
        }

        if (beamElapsed % 12 === 0) {
          u.raysFired += 1;
          this.audio?.play('ufo_ray');
          addCameraShake(this.camera, 0.28, 0, 1);

          if (defender.invulnTicks === 0 && defender.hp > 0) {
            const hurtbox = getFighterHurtbox(defender);
            const beamRect: Rect = {
              x: u.x - 46,
              y: -260,
              w: 92,
              h: 270,
            };
            if (rectsOverlap(beamRect, hurtbox)) {
              const dir = defender.x >= u.x ? 1 : -1;
              this.particles.spawnHitBurst(defender.x, defender.y - 68, '#22D3EE', 14, dir);
              this.applyHit(attacker, defender, {
                hitLevel: 'high',
                damage: u.damagePerRay,
                chipDamage: u.chipDamage,
                hitStun: 18,
                blockStun: 12,
                hitStop: 3,
                knockbackX: u.raysFired >= 3 ? 8.5 : 3.2,
                knockbackY: u.raysFired >= 3 ? -4.2 : -1.4,
                blockPushback: 4.5,
                meterGain: 0,
                isSpecial: true,
                causesSlip: false,
                causesKnockdown: u.raysFired >= 3,
                hitX: defender.x,
                hitY: defender.y - 72,
                dirX: dir,
              });
            }
          }
        }
      } else {
        u.y -= 18;
        if (u.tick >= u.hoverTicks + u.beamTicks + u.exitTicks) {
          u.active = false;
          this.ufoStrikes.splice(i, 1);
        }
      }
    }
  }

  private updateLanduBeams(): void {
    for (let i = this.landuBeams.length - 1; i >= 0; i--) {
      const b = this.landuBeams[i];
      if (!b.active) {
        this.landuBeams.splice(i, 1);
        continue;
      }

      const attacker = this.fighters[b.ownerSlot];
      const defender = this.fighters[b.ownerSlot === 0 ? 1 : 0];
      const atk = FIGHTER_ROSTER[attacker.id].attacks.special;
      b.tick += 1;

      // Track Landu's eyes cleanly onto the opponent
      b.startX = attacker.x + attacker.facing * 14;
      b.startY = attacker.y - 108;
      b.targetX += (defender.x - b.targetX) * 0.24;
      b.targetY += (defender.y - 58 - b.targetY) * 0.24;

      if (b.tick % 2 === 0) {
        this.particles.spawn(
          'spark',
          b.targetX + (Math.random() - 0.5) * 32,
          b.targetY + (Math.random() - 0.5) * 24,
          (Math.random() - 0.5) * 7,
          -2.5 - Math.random() * 4,
          8,
          1,
          14,
          b.tick % 4 === 0 ? '#EF4444' : '#FACC15',
          0.16
        );
      }

      if ((b.tick - 1) % b.hitIntervalTicks === 0 && defender.hp > 0 && defender.invulnTicks === 0) {
        b.hitsDealt += 1;
        const isLast = b.tick + b.hitIntervalTicks > b.durationTicks;
        const dir = defender.x >= attacker.x ? 1 : -1;
        addCameraShake(this.camera, isLast ? 0.65 : 0.3, dir, -0.2);
        this.particles.spawnHitBurst(defender.x, defender.y - 64, '#EF4444', 18, dir);
        this.applyHit(attacker, defender, {
          hitLevel: 'mid',
          damage: atk.damage,
          chipDamage: atk.chipDamage,
          hitStun: 20,
          blockStun: 12,
          hitStop: 3,
          knockbackX: isLast ? 11.5 : 3.0,
          knockbackY: isLast ? -5.8 : -1.2,
          blockPushback: 4.5,
          meterGain: 0,
          isSpecial: true,
          causesSlip: false,
          causesKnockdown: isLast,
          hitX: defender.x,
          hitY: defender.y - 68,
          dirX: dir,
        });
      }

      if (b.tick >= b.durationTicks) {
        b.active = false;
        this.landuBeams.splice(i, 1);
      }
    }
  }

  private updateProjectiles(): void {
    const list = this.projectiles.items;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p.active) continue;
      p.prevX = p.x;
      p.prevY = p.y;
      const age = p.maxLifeTicks - p.lifeTicks;
      if (p.kind === 'purple_g' && age < 8) {
        // Giant G looms & charges in the sky for 8 ticks before slamming down!
        p.vy = 0;
      } else {
        p.vy += p.gravity;
      }
      p.x += p.vx;
      p.y += p.vy;
      p.lifeTicks -= 1;

      if (p.kind === 'purple_g') {
        p.rotation = 0;
      } else if (p.kind === 'wild_dog') {
        p.rotation = Math.sin(this.worldTicks * 0.5) * 0.1;
        p.y = -26 - Math.abs(Math.sin(age * 0.35)) * 18;
      } else {
        p.rotation += p.vx >= 0 ? 0.16 : -0.16;
      }

      // Signature projectile trails
      if (this.worldTicks % 2 === 0) {
        if (p.kind === 'purple_g') {
          this.particles.spawn(
            'energy',
            p.x + (Math.random() - 0.5) * 44,
            p.y - 24,
            (Math.random() - 0.5) * 1.4,
            -2.4,
            10,
            2,
            14,
            '#C084FC',
            0
          );
        } else if (p.kind === 'flowey_pellet') {
          this.particles.spawn(
            'star',
            p.x - Math.sign(p.vx) * 6,
            p.y + (Math.random() - 0.5) * 8,
            -p.vx * 0.1,
            (Math.random() - 0.5) * 0.8,
            5,
            1,
            12,
            '#FFFFFF',
            0
          );
        } else if (p.kind === 'upma_ball') {
          this.particles.spawn(
            'steam',
            p.x,
            p.y - 8,
            -p.vx * 0.08,
            -1.2,
            6,
            12,
            14,
            'rgba(254, 243, 199, 0.65)',
            -0.03
          );
        } else if (p.kind === 'wild_dog') {
          this.particles.spawnDust(p.x - Math.sign(p.vx) * 18, 0, 1, -Math.sign(p.vx));
        } else if (p.kind === 'pink_paint') {
          this.particles.spawn(
            'paint',
            p.x - Math.sign(p.vx) * 10,
            p.y + (Math.random() - 0.5) * 14,
            -p.vx * 0.12,
            -0.8,
            7,
            2,
            18,
            '#F43F9E',
            0.22
          );
        } else {
          this.particles.spawn(
            'spark',
            p.x,
            p.y + (Math.random() - 0.5) * 14,
            -p.vx * 0.15,
            (Math.random() - 0.5) * 1.2,
            6,
            1,
            12,
            p.secondaryColor,
            0.05
          );
        }
      }

      if (p.kind === 'flowey_pellet' && p.y >= -10 && p.vy > 0) {
        p.y = -10;
        p.vy = -Math.max(1.8, Math.abs(p.vy) * 0.65);
      }

      if (p.hitGroundBehavior === 'purple_slam' && p.y >= -18) {
        p.active = false;
        this.particles.spawnPurpleShockwave(p.x, -12);
        addCameraShake(this.camera, 0.75, 0, 1);
        this.audio?.play('special_gg_slam');
        this.floatingTexts.spawn(p.x, -90, 'BADA SLAM!', '#C084FC', 1.15);
        continue;
      }

      if (p.lifeTicks <= 0 || p.x < STAGE_LEFT - 80 || p.x > STAGE_RIGHT + 80) {
        if (p.hitGroundBehavior === 'smoke_poof') {
          this.particles.spawnSmokePoof(p.x, p.y - 10, 14);
          this.audio?.play('smoke_poof');
        }
        p.active = false;
        continue;
      }

      // Check collision with opposing fighter
      const defender = this.fighters[p.ownerSlot === 0 ? 1 : 0];
      const attacker = this.fighters[p.ownerSlot];
      if (defender.invulnTicks > 0 || defender.hp <= 0) continue;

      const hurtbox = getFighterHurtbox(defender);
      const projBox: Rect = {
        x: p.x - p.radius,
        y: p.y - p.radius,
        w: p.radius * 2,
        h: p.radius * 2,
      };

      if (rectsOverlap(projBox, hurtbox)) {
        p.active = false;
        if (p.kind === 'purple_g') {
          this.particles.spawnPurpleShockwave(p.x, p.y);
          this.audio?.play('special_gg_slam');
        } else if (p.kind === 'flowey_pellet') {
          this.particles.spawnHitBurst(p.x, p.y, '#FFFFFF', 10, Math.sign(p.vx));
          this.audio?.play('flower_hit');
        } else if (p.kind === 'upma_ball') {
          this.particles.spawnHitBurst(p.x, p.y, '#FDE68A', 12, Math.sign(p.vx));
          this.audio?.play('upma_splat');
        } else if (p.kind === 'wild_dog') {
          this.particles.spawnSmokePoof(p.x, p.y - 10, 20);
          this.particles.spawnHitBurst(p.x, p.y - 10, '#FB923C', 16, Math.sign(p.vx));
          this.floatingTexts.spawn(p.x, p.y - 54, 'CHOMP!!', '#FB923C', 1.24);
          this.audio?.play('dog_bite');
        } else if (p.kind === 'pink_paint') {
          this.particles.spawnPaintSplash(p.x, p.y, 24);
        } else {
          this.particles.spawnHitBurst(p.x, p.y, p.secondaryColor, 18, Math.sign(p.vx));
        }

        const dir = p.vx !== 0 ? Math.sign(p.vx) : defender.x >= attacker.x ? 1 : -1;
        this.applyHit(attacker, defender, {
          hitLevel: p.kind === 'purple_g' ? 'high' : 'mid',
          damage: p.damage,
          chipDamage: p.chipDamage,
          hitStun: p.hitStun,
          blockStun: 15,
          hitStop: p.hitStop,
          knockbackX: p.knockbackX,
          knockbackY: p.knockbackY,
          blockPushback: 8.5,
          meterGain: 0,
          isSpecial: p.isSpecial,
          causesSlip: p.causesSlip,
          causesKnockdown: p.causesKnockdown,
          hitX: p.x,
          hitY: p.y,
          dirX: dir,
        });
      }
    }
  }

  private resolveMeleeAttack(attacker: FighterState, defender: FighterState): void {
    if (attacker.activeAttack === null || attacker.attackHasHit) return;
    if (attacker.activeAttack === 'special') {
      const specialCfg = FIGHTER_ROSTER[attacker.id].attacks.special;
      if (
        specialCfg.spawnsProjectile ||
        attacker.id === 'bacchesh' ||
        attacker.id === 'elu' ||
        attacker.id === 'aloo' ||
        attacker.id === 'landu'
      ) {
        return;
      }
    }
    if (defender.invulnTicks > 0 || defender.hp <= 0) return;

    const cfg = FIGHTER_ROSTER[attacker.id];
    const atk = cfg.attacks[attacker.activeAttack];

    // Attack hitbox strictly exists ONLY during active impact frames!
    if (attacker.stateTick < atk.startup || attacker.stateTick >= atk.startup + atk.active) {
      return;
    }

    // Projectile-spawning specials deal their hit via the projectile unless opponent is point-blank
    const hitbox = getAttackHitbox(attacker, atk.hitbox);
    const hurtbox = getFighterHurtbox(defender);

    if (!rectsOverlap(hitbox, hurtbox)) return;

    // Single-hit-per-swing flag safety
    attacker.attackHasHit = true;
    const hitX = (Math.max(hitbox.x, hurtbox.x) + Math.min(hitbox.x + hitbox.w, hurtbox.x + hurtbox.w)) * 0.5;
    const hitY = (Math.max(hitbox.y, hurtbox.y) + Math.min(hitbox.y + hitbox.h, hurtbox.y + hurtbox.h)) * 0.5;

    this.applyHit(attacker, defender, {
      hitLevel: atk.hitLevel,
      damage: atk.damage,
      chipDamage: atk.chipDamage,
      hitStun: atk.hitStun,
      blockStun: atk.blockStun,
      hitStop: atk.hitStop,
      knockbackX: atk.knockbackX,
      knockbackY: atk.knockbackY,
      blockPushback: atk.blockPushback,
      meterGain: atk.meterGain,
      isSpecial: Boolean(atk.isSpecial),
      causesSlip: Boolean(atk.causesSlip),
      causesKnockdown: Boolean(atk.causesKnockdown),
      hitX,
      hitY,
      dirX: attacker.facing,
    });
  }

  private applyHit(
    attacker: FighterState,
    defender: FighterState,
    hit: {
      hitLevel: 'high' | 'mid' | 'low';
      damage: number;
      chipDamage: number;
      hitStun: number;
      blockStun: number;
      hitStop: number;
      knockbackX: number;
      knockbackY: number;
      blockPushback: number;
      meterGain: number;
      isSpecial: boolean;
      causesSlip: boolean;
      causesKnockdown: boolean;
      hitX: number;
      hitY: number;
      dirX: number;
    }
  ): void {
    const defCfg = FIGHTER_ROSTER[defender.id];
    const atkCfg = FIGHTER_ROSTER[attacker.id];

    // Check if defender is blocking (Aloo CANNOT block low attacks!)
    const isFacingAttacker =
      (defender.facing === 1 && attacker.x >= defender.x - 10) ||
      (defender.facing === -1 && attacker.x <= defender.x + 10);

    const lowGuardBroken = hit.hitLevel === 'low' && Boolean(defCfg.cannotBlockLow);
    const blocked =
      defender.state === 'block' &&
      isFacingAttacker &&
      defender.freezeRemainingTicks === 0 &&
      !lowGuardBroken;

    if (blocked) {
      defender.hp = Math.max(1, defender.hp - hit.chipDamage);
      defender.blockStunTicks = hit.blockStun;
      defender.vx = hit.dirX * hit.blockPushback;
      attacker.vx = -hit.dirX * (hit.blockPushback * 0.45);
      attacker.meter = Math.min(100, attacker.meter + Math.round(hit.meterGain * 0.45));
      defender.meter = Math.min(100, defender.meter + 5);
      this.hitStopTicks = Math.max(2, Math.floor(hit.hitStop * 0.7));
      this.audio?.play('block');
      this.particles.spawnHitBurst(hit.hitX, hit.hitY, '#93C5FD', 8, hit.dirX);
      this.floatingTexts.spawn(hit.hitX, hit.hitY - 22, 'BLOCKED', '#93C5FD', 0.85);
      return;
    }

    if (lowGuardBroken && defender.state === 'block') {
      this.floatingTexts.spawn(defender.x, defender.y - 148, 'LOW GUARD BREAK!', '#F59E0B', 1.05);
    }

    // ------------------------------------------------------------------
    // TEJPAV COMBO VULNERABILITY CONDITION
    // If opponent landed 3 completed combos and follows IMMEDIATELY with a
    // special attack as their next successful hit -> INSTANT KNOCKOUT!
    // An ordinary attack after 3 completed combos resets the chain counter.
    // ------------------------------------------------------------------
    if (defCfg.comboFinisherVulnerable && defender.completedCombosReceived >= 3) {
      if (hit.isSpecial) {
        defender.hp = 0;
        defender.hitFlashTicks = 12;
        defender.vx = hit.dirX * 14;
        defender.vy = -8;
        defender.grounded = false;
        this.setFighterState(defender, 'defeat');
        this.hitStopTicks = 8;
        addCameraShake(this.camera, 0.95, hit.dirX, -0.3);
        this.particles.spawnHitBurst(hit.hitX, hit.hitY, '#FDE047', 28, hit.dirX);
        this.comicImpacts.spawnImpact(hit.hitX, hit.hitY - 12, 'BAM!', '#F59E0B', 'INSTANT KO!');
        this.floatingTexts.spawn(
          defender.x,
          defender.y - 150,
          'INSTANT KO!',
          '#FDE047',
          1.45,
          '3-COMBO SPECIAL FINISHER',
          70
        );
        this.triggerKO(attacker.slot, '3-Combo + Special Instant KO!', hit.hitX, hit.hitY);
        return;
      } else {
        // Ordinary hit resets Tejpav's 3-combo vulnerability chain!
        defender.completedCombosReceived = 0;
        this.floatingTexts.spawn(defender.x, defender.y - 145, 'CHAIN RESET', '#FCA5A5', 0.9);
      }
    }

    // ------------------------------------------------------------------
    // GAME JUICE #4: COUNTER-HIT SYSTEM
    // Detect if defender is currently in their attack startup frames!
    // ------------------------------------------------------------------
    const isCounterHit =
      defender.activeAttack !== null &&
      defender.stateTick < defCfg.attacks[defender.activeAttack].startup;

    // Unblocked hit! Increment active combo string on defender
    defender.comboHitsTaken += 1;
    const hitIndex = defender.comboHitsTaken;
    const scale = computeComboDamageScale(hitIndex);
    const counterDmgMult = isCounterHit ? COUNTER_HIT_DAMAGE_MULT : 1.0;
    const counterStunMult = isCounterHit ? COUNTER_HIT_STUN_MULT : 1.0;
    const scaledDamage = Math.max(12, Math.round(hit.damage * scale * counterDmgMult));
    const scaledHitStun = Math.round(computeComboHitStun(hit.hitStun, hitIndex) * counterStunMult);

    defender.hp = Math.max(0, defender.hp - scaledDamage);
    defender.comboDamageTaken += scaledDamage;
    defender.hitFlashTicks = isCounterHit ? 7 : 5;
    const preserveActiveSpecial = defender.activeAttack === 'special' && defender.hp > 0;
    if (!preserveActiveSpecial) {
      defender.activeAttack = null;
      defender.prankPhase = 'none';
      defender.landuPhase = 'none';
      defender.levitateTicks = 0;
    }
    defender.confusedTicks = 0; // Hitting a confused opponent breaks confusion cleanly into normal hitstun
    defender.scaleX = 0.84;
    defender.scaleY = 1.16;

    attacker.totalDamageDealt += scaledDamage;
    if (hitIndex > attacker.maxComboDealt) {
      attacker.maxComboDealt = hitIndex;
    }

    // Meter gains
    attacker.meter = Math.min(100, attacker.meter + hit.meterGain);
    defender.meter = Math.min(100, defender.meter + Math.round(scaledDamage * 0.08));

    // Apply knockback & state (skip interrupting an active special unless fatal KO)
    if (!preserveActiveSpecial) {
      defender.vx = hit.dirX * hit.knockbackX * (isCounterHit ? 1.15 : 1.0);
      if (hit.knockbackY < 0) {
        defender.vy = hit.knockbackY;
        defender.grounded = false;
      }

      if (hit.causesSlip) {
        defender.slipTicks = 42;
        defender.hitStunTicks = 0;
        this.setFighterState(defender, 'slip');
        this.audio?.play('slip');
        this.floatingTexts.spawn(defender.x, defender.y - 132, 'SLIPPED!', '#F472B6', 1.15);
        triggerCrowdReaction(this.crowd, 'laugh', 95);
      } else if (hit.causesKnockdown || hitIndex >= 6) {
        // Force knockdown at 6+ hits as an extra anti-infinite safety guardrail
        defender.knockdownTicks = 38;
        defender.hitStunTicks = 0;
        defender.vy = Math.min(defender.vy, -5.5);
        defender.grounded = false;
        this.setFighterState(defender, 'knockdown');
      } else {
        defender.hitStunTicks = scaledHitStun;
        this.setFighterState(defender, 'hit_stun');
      }
    }

    // Impact juice: hit-stop freeze frames, sparks, comic book impacts, counter flash, camera rumble
    this.hitStopTicks = isCounterHit ? hit.hitStop + 2 : hit.hitStop;
    const isHeavy = hit.damage >= 90 || hit.isSpecial;

    if (isCounterHit) {
      // 0.08s white flash overlay + golden "COUNTER!" banner + crisp metallic impact cue!
      triggerCounterFlash(this.counterFlash);
      const counterLine = pickCounterExclamation(this.worldTicks + hitIndex);
      this.comicImpacts.spawnCounterBanner(hit.hitX, hit.hitY, counterLine.hinglish);
      this.audio?.play('counter_hit');
    } else {
      this.audio?.play(isHeavy ? 'hit_heavy' : 'hit_light');
    }

    // GAME JUICE #3: Comic Book Impact Hit Effects ("BAM!", "CRACK!", "WHACK!", "SPLASH!")
    if (isHeavy) {
      const preferredWord =
        hit.causesSlip || attacker.id === 'brush'
          ? 'SPLASH!'
          : hit.isSpecial
            ? 'BAM!'
            : hit.hitLevel === 'low'
              ? 'WHACK!'
              : undefined;
      const heavyExclaim = !isCounterHit ? pickHeavyExclamation(this.worldTicks + scaledDamage).hinglish : '';
      this.comicImpacts.spawnImpact(
        hit.hitX,
        hit.hitY - 10,
        preferredWord,
        hit.isSpecial ? atkCfg.palette.accent : '#EF4444',
        heavyExclaim
      );
    }

    addCameraShake(
      this.camera,
      hit.isSpecial ? 0.65 : isCounterHit ? 0.52 : isHeavy ? 0.42 : 0.18,
      hit.dirX,
      -0.25
    );
    this.particles.spawnHitBurst(
      hit.hitX,
      hit.hitY,
      isCounterHit ? '#FDE047' : hit.isSpecial ? atkCfg.palette.energy : isHeavy ? '#F59E0B' : '#FEF3C7',
      isCounterHit ? 20 : hit.isSpecial ? 22 : isHeavy ? 15 : 9,
      hit.dirX
    );

    const subText = hitIndex >= 2 ? `${hitIndex} HIT COMBO!` : '';
    this.floatingTexts.spawn(
      hit.hitX,
      hit.hitY - 24,
      `-${scaledDamage}`,
      isCounterHit ? '#FDE047' : hit.isSpecial ? atkCfg.palette.energy : isHeavy ? '#FBBF24' : '#FAF5EC',
      isHeavy || isCounterHit ? 1.18 : 0.95,
      subText
    );

    // GAME JUICE #1: Spectator Crowd HYPE Cheering System when active comboCount >= 4 (2.5s = 150 ticks)!
    if (hitIndex >= 4) {
      triggerCrowdHype(this.crowd, 150);
      this.audio?.play('crowd_cheer');
      this.setTicker(
        `FATAFAT COMBO! ${atkCfg.name} lands a ${hitIndex}-HIT streak — JPC probe demanded!`,
        220,
        `Nation wants to know — kisne diya yeh ${hitIndex}-hit barrage?!`,
        `STOP THE MATCH! ${hitIndex} hits straight, Ghee Khatam imminent!!`
      );
    } else if (hitIndex >= 3) {
      triggerCrowdReaction(this.crowd, 'celebrate', 90);
      this.audio?.play('crowd_cheer');
      this.setTicker(
        `${atkCfg.name} lands a crisp ${hitIndex}-HIT combo! Crowd waving "SHOT!" placards!`,
        160,
        `Opponents claim Deepfake — video referee called!`,
        `bro ate ${hitIndex} consecutive taps without blocking 😂`
      );
    } else if (isHeavy) {
      triggerCrowdReaction(this.crowd, 'shock', 65);
    }

    if (isCounterHit) {
      this.setTicker(
        `COUNTER HIT! ${atkCfg.name} catches ${defCfg.name} wide open!`,
        190,
        `${atkCfg.name} reads ${defCfg.name} — Scoreboard malfunction demanded!`,
        `OOF caught pressing buttons!! rookie mistake 😭`
      );
    }

    // Check KO
    if (defender.hp <= 0) {
      if (this.mode === 'training') {
        defender.hp = defender.maxHp;
      } else {
        this.triggerKO(
          attacker.slot,
          hit.isSpecial ? `Special Finish (${atkCfg.specialName})` : 'Knockout',
          hit.hitX,
          hit.hitY
        );
      }
    }
  }

  /**
   * Called when a defender exits hitstun/slip/knockdown cleanly.
   * Tracks completed opponent combo chains (2+ hits) for Tejpav's vulnerability rule!
   */
  private endComboOnTarget(defender: FighterState): void {
    if (defender.comboHitsTaken >= 2) {
      const defCfg = FIGHTER_ROSTER[defender.id];
      if (defCfg.comboFinisherVulnerable) {
        defender.completedCombosReceived = Math.min(3, defender.completedCombosReceived + 1);
        if (defender.completedCombosReceived === 3) {
          this.floatingTexts.spawn(
            defender.x,
            defender.y - 148,
            'SPECIAL FINISHER READY!',
            '#FDE047',
            1.12
          );
        }
      }
    }
    defender.comboHitsTaken = 0;
    defender.comboDamageTaken = 0;
  }

  private updateSpecialCinematicCamera(): void {
    if (this.slowMoFinisher.active) {
      this.specialCamTicks = 0;
      return;
    }
    if (this.specialCamTicks <= 0) return;

    this.specialCamTicks -= 1;
    if (this.specialCamTicks === 0) {
      clearCameraImpactFocus(this.camera);
      return;
    }

    const caster = this.fighters[this.specialCamCasterSlot];
    const opp = this.fighters[this.specialCamCasterSlot === 0 ? 1 : 0];
    const total = caster.id === 'bacchesh' ? 295 : caster.id === 'landu' ? 755 : 88;
    const elapsed = total - this.specialCamTicks;

    // Dramatic FightKaro startup zoom onto the hero right on special trigger
    if (elapsed < 16) {
      setCameraImpactFocus(this.camera, caster.x, caster.y - 74, 1.24);
      return;
    }

    if (caster.id === 'gg') {
      const giantG = this.projectiles.items.find((p) => p.active && p.kind === 'purple_g');
      if (giantG) {
        setCameraImpactFocus(
          this.camera,
          (giantG.x + opp.x) * 0.5,
          Math.max(-175, giantG.y * 0.55 - 55),
          1.14
        );
      } else {
        setCameraImpactFocus(this.camera, opp.x, -76, 1.25);
      }
    } else if (caster.id === 'kutta') {
      const dog = this.projectiles.items.find((p) => p.active && p.kind === 'wild_dog');
      if (dog) {
        setCameraImpactFocus(this.camera, dog.x, dog.y - 54, 1.22);
      } else {
        setCameraImpactFocus(this.camera, opp.x, opp.y - 68, 1.22);
      }
    } else if (caster.id === 'elu') {
      const ufo = this.ufoStrikes[0];
      if (ufo) {
        setCameraImpactFocus(this.camera, (ufo.x + opp.x) * 0.5, -142, 0.98);
      } else {
        setCameraImpactFocus(this.camera, (caster.x + opp.x) * 0.5, -110, 1.06);
      }
    } else if (caster.id === 'aloo') {
      const fl = this.floweyAmbushes[0];
      if (fl) {
        setCameraImpactFocus(this.camera, (fl.x + opp.x) * 0.5, -72, 1.18);
      } else {
        setCameraImpactFocus(this.camera, (caster.x + opp.x) * 0.5, -72, 1.16);
      }
    } else if (caster.id === 'landu') {
      if (caster.landuPhase === 'superhero_laser' || this.landuBeams.length > 0) {
        const spanZoom = Math.max(
          0.82,
          Math.min(1.04, 820 / Math.max(420, Math.abs(caster.x - opp.x) + 280))
        );
        setCameraImpactFocus(
          this.camera,
          (caster.x + opp.x) * 0.5,
          Math.min(-68, caster.y * 0.5 - 32),
          spanZoom
        );
      } else {
        setCameraImpactFocus(this.camera, caster.x, Math.min(-72, caster.y - 52), 1.24);
      }
    } else if (caster.id === 'bacchesh') {
      // Alternating comedy framing between floating Bacchesh & baffled opponent
      if (elapsed > 32 && elapsed < 110) {
        setCameraImpactFocus(this.camera, (caster.x + opp.x) * 0.5, -88, 1.14);
      } else {
        setCameraImpactFocus(this.camera, caster.x, Math.min(-68, caster.y - 42), 1.22);
      }
    } else {
      setCameraImpactFocus(this.camera, (caster.x + opp.x) * 0.5, -76, 1.16);
    }
  }

  private triggerKO(winnerSlot: 0 | 1, reason: string, impactX?: number, impactY?: number): void {
    const loser = this.fighters[winnerSlot === 0 ? 1 : 0];
    const winner = this.fighters[winnerSlot];

    this.specialCamTicks = 0;
    this.landuBeams = [];
    winner.landuPhase = 'none';
    winner.levitateTicks = 0;
    if (winner.y < -1) winner.grounded = false;
    loser.landuPhase = 'none';
    loser.levitateTicks = 0;
    if (loser.y < -1) loser.grounded = false;
    this.roundPhase = 'ko';
    this.phaseTimerTicks = 72; // 1.2s standard KO beat
    this.winnerSlot = winnerSlot;
    this.koReason = reason;

    const hitX = impactX ?? loser.x;
    const hitY = impactY ?? loser.y - 72;

    // GAME JUICE #2: Dramatic Slow-Mo K.O. Finisher on the fatal blow that ends the FINAL deciding round!
    const isDecidingRound = this.roundsWon[winnerSlot] + 1 >= ROUNDS_TO_WIN && !reason.includes('Time Over');
    if (isDecidingRound) {
      triggerSlowMoFinisher(this.slowMoFinisher, hitX, hitY);
      setCameraImpactFocus(this.camera, hitX, hitY, KO_FINISHER_ZOOM);
      this.hitStopTicks = 0; // Handled by real-time 0.35s slowMoFinisher.isHitStop
      this.audio?.play('ko_finisher');
      if (reason.includes('Instant KO')) this.audio?.play('voice_instant_ghee_khatam');
      loser.vx = (winner.x <= loser.x ? 1 : -1) * 14.5;
      loser.vy = -10.5;
    } else {
      this.hitStopTicks = 7;
      this.audio?.play('ko');
      if (reason.includes('Instant KO')) this.audio?.play('voice_instant_ghee_khatam');
      loser.vx = (winner.x <= loser.x ? 1 : -1) * 9.5;
      loser.vy = -7.5;
    }

    this.setFighterState(loser, 'defeat');
    this.setFighterState(winner, 'victory');
    loser.grounded = false;

    const winnerCfg = FIGHTER_ROSTER[winner.id];
    const isPerfect = winner.hp >= winnerCfg.maxHp;
    this.floatingTexts.spawn(
      loser.x,
      Math.min(-110, (impactY ?? loser.y - 72) - 42),
      'GHEE KHATAM!',
      '#FACC15',
      1.35,
      isPerfect ? 'PERFECT ROUND!' : 'MITHAI BAANTO!'
    );
    this.setTicker(
      isPerfect
        ? `PERFECT GHEE KHATAM! ${winnerCfg.name} untouched — Sweets distributed outside school gate!`
        : `GHEE KHATAM! ${winnerCfg.name} wins — Opposition calls emergency meeting & demands recount!`,
      260,
      `GHEE KHATAM! ${winnerCfg.name} takes the round cleanly!`,
      isPerfect
        ? `0 DAMAGE TAKEN?! Pack it up bots, pure GHEE KHATAM!! 🏆😂`
        : `Ghee Khatam ho gaya bhai!! Sweets distributing at canteen gate 💀🍬`
    );

    addCameraShake(this.camera, isDecidingRound ? 1.0 : 0.85, winner.facing, -0.4);
    triggerCrowdReaction(this.crowd, 'celebrate', 180);
  }

  private triggerTimeOver(): void {
    const p0Ratio = this.fighters[0].hp / this.fighters[0].maxHp;
    const p1Ratio = this.fighters[1].hp / this.fighters[1].maxHp;
    const winner: 0 | 1 = p0Ratio >= p1Ratio ? 0 : 1;
    const timeoutLine = pickTimeoutCallout(this.roundNumber);
    this.triggerKO(winner, `Time Over — ${timeoutLine.hinglish}`);
  }

  private resolveRoundOutcome(): void {
    if (this.winnerSlot === 0 || this.winnerSlot === 1) {
      this.roundsWon[this.winnerSlot] += 1;
    }

    if (
      this.roundsWon[0] >= ROUNDS_TO_WIN ||
      this.roundsWon[1] >= ROUNDS_TO_WIN
    ) {
      this.roundPhase = 'match_over';
      triggerCrowdReaction(this.crowd, 'celebrate', 240);
      if (!this.matchOverNotified) {
        this.matchOverNotified = true;
        this.onMatchOver?.(this.getHudSnapshot());
      }
    } else {
      this.roundPhase = 'round_end';
      this.phaseTimerTicks = 55;
    }
  }

  getHudSnapshot(): MatchHudSnapshot {
    let announcement = '';
    let subAnnouncement = '';
    let banterLine: { speaker: string; hinglish: string; english: string } | null = null;
    let victoryCallout: { hinglish: string; english: string } | null = null;

    if (this.roundPhase === 'intro') {
      const callout = getRoundStartCallout(this.roundNumber, this.mode === 'training');
      // Alternate pre-fight banter speaker between P1 and P2 across rounds
      const speakerFighter = this.fighters[(this.roundNumber - 1) % 2];
      const banter = getPreFightBanter(speakerFighter.id, this.roundNumber);
      banterLine = {
        speaker: FIGHTER_ROSTER[speakerFighter.id].name,
        hinglish: banter.hinglish,
        english: banter.english,
      };
      if (this.phaseTimerTicks > 28) {
        announcement = callout.announcement;
        subAnnouncement = callout.subAnnouncement;
      } else {
        announcement = this.roundNumber % 2 === 0 ? 'LADAI SHURU!!' : 'FIGHT KARO!!';
        subAnnouncement = '';
      }
    } else if (this.roundPhase === 'ko' || this.roundPhase === 'round_end') {
      if (this.slowMoFinisher.active) {
        announcement = this.slowMoFinisher.isHitStop ? 'KHATAM!!' : 'GHEE KHATAM!!';
        subAnnouncement = 'SHAKTI FINISHER · MITHAI BAANTO!';
      } else {
        announcement = this.koReason.includes('Instant KO')
          ? 'INSTANT GHEE KHATAM!'
          : this.koReason.includes('Time Over')
            ? 'BELL BAJ GAYI!'
            : 'GHEE KHATAM!';
        subAnnouncement =
          this.winnerSlot === 0 || this.winnerSlot === 1
            ? `${FIGHTER_ROSTER[this.fighters[this.winnerSlot].id].name.toUpperCase()} JEET GAYA · PERIOD ${this.roundNumber}`
            : '';
      }
    } else if (this.roundPhase === 'match_over') {
      const winLine = this.koReason.includes('Time Over')
        ? pickTimeoutCallout(this.roundNumber)
        : pickVictoryCallout(this.roundNumber + this.roundsWon[0] + this.roundsWon[1]);
      victoryCallout = { hinglish: winLine.hinglish, english: winLine.english };
      announcement = winLine.hinglish.toUpperCase();
      subAnnouncement =
        this.winnerSlot === 0 || this.winnerSlot === 1
          ? `${FIGHTER_ROSTER[this.fighters[this.winnerSlot].id].name.toUpperCase()} VICTORIOUS`
          : '';
    }

    const buildFighterHud = (idx: 0 | 1) => {
      const f = this.fighters[idx];
      const opp = this.fighters[idx === 0 ? 1 : 0];
      const cfg = FIGHTER_ROSTER[f.id];

      const freezeRemainingToTrigger = cfg.periodicFreezeTicks
        ? Math.max(0, cfg.periodicFreezeTicks - f.freezeCycleTick)
        : 0;
      const stumbleRemainingToTrigger = cfg.periodicStumbleTicks
        ? Math.max(0, cfg.periodicStumbleTicks - f.stumbleCycleTick)
        : 0;

      return {
        id: f.id,
        name: cfg.name,
        hp: Math.round(f.hp),
        displayHp: Math.round(f.displayHp),
        maxHp: f.maxHp,
        meter: Math.round(f.meter),
        comboCount: opp.comboHitsTaken,
        maxComboDealt: f.maxComboDealt,
        totalDamageDealt: Math.round(f.totalDamageDealt),
        stamina: Math.round(f.stamina),
        exhausted: f.exhausted,
        freezeWarning: Boolean(cfg.periodicFreezeTicks && freezeRemainingToTrigger <= 90 && f.freezeRemainingTicks === 0),
        isFrozen: f.freezeRemainingTicks > 0,
        freezeCountdownSec: f.freezeRemainingTicks > 0
          ? Number((f.freezeRemainingTicks / 60).toFixed(1))
          : Number((freezeRemainingToTrigger / 60).toFixed(1)),
        stumbleWarning: Boolean(cfg.periodicStumbleTicks && stumbleRemainingToTrigger <= 75),
        stumbleCountdownSec: Number((stumbleRemainingToTrigger / 60).toFixed(1)),
        tejuComboChains: f.completedCombosReceived,
        restrictedVision: Boolean(cfg.restrictedVision),
        confused: f.confusedTicks > 0,
        confusedSec: Number((f.confusedTicks / 60).toFixed(1)),
        specialCooldownSec: Number((f.specialCooldownTicks / 60).toFixed(1)),
        specialMaxCooldownSec: Number((f.specialMaxCooldownTicks / 60).toFixed(1)),
      };
    };

    return {
      stageId: this.stageId,
      roundNumber: this.roundNumber,
      roundTimerSec: Math.ceil(this.roundTimerTicks / 60),
      roundPhase: this.roundPhase,
      announcement,
      subAnnouncement,
      banterLine,
      victoryCallout,
      tickerText: this.tickerText,
      newsDesk: this.newsDesk,
      isSlowMoKo: this.slowMoFinisher.active,
      roundsWon: [this.roundsWon[0], this.roundsWon[1]],
      winnerSlot: this.winnerSlot,
      koReason: this.koReason,
      fighters: [buildFighterHud(0), buildFighterHud(1)],
    };
  }
}
