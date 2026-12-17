export type FighterId =
  | 'gg'
  | 'bacchesh'
  | 'aloo'
  | 'kutta'
  | 'elu'
  | 'brush'
  | 'teju'
  | 'landu';

export type FighterCategory = 'fighter' | 'boss';

export type AnimationState =
  | 'idle'
  | 'walk_forward'
  | 'walk_backward'
  | 'sprint'
  | 'jump_rise'
  | 'jump_peak'
  | 'fall'
  | 'land'
  | 'light_punch'
  | 'heavy_punch'
  | 'kick'
  | 'jump_attack'
  | 'block'
  | 'hit_stun'
  | 'slip'
  | 'confused'
  | 'silly_land'
  | 'frozen'
  | 'stumble'
  | 'knockdown'
  | 'get_up'
  | 'special'
  | 'victory'
  | 'defeat';

export type PrankPhase = 'none' | 'pose' | 'levitate' | 'silly_land';
export type LanduPhase = 'none' | 'chant_levitate' | 'smoke_transform' | 'superhero_laser' | 'descend';

export interface PortraitCrop {
  /** Normalized top-left X of bust square on reference sheet (0..1) */
  xFrac: number;
  /** Normalized top-left Y of bust square on reference sheet (0..1) */
  yFrac: number;
  /** Normalized width of bust square relative to sheet width (0..1) */
  wFrac: number;
  /** Natural image aspect ratio (width / height) */
  imgAspect: number;
}

export type AttackKind = 'light_punch' | 'heavy_punch' | 'kick' | 'jump_attack' | 'special';

export type HitLevel = 'high' | 'mid' | 'low';

export type GameMode = 'vs_ai' | 'local_2p' | 'training';

export type StageId = 'canteen' | 'kv_gate' | 'rooftop' | 'sports';

export type AIDifficulty = 'easy' | 'medium' | 'hard';

export type ScreenPhase = 'title' | 'select' | 'playing' | 'paused' | 'gameover';

export type RoundPhase = 'intro' | 'fighting' | 'ko' | 'round_end' | 'match_over';

export interface HitboxDef {
  offsetX: number;
  offsetY: number; // relative to feet (negative is upward)
  width: number;
  height: number;
}

export interface AttackFrameData {
  kind: AttackKind;
  name: string;
  hitLevel: HitLevel;
  startup: number; // ticks at 60Hz
  active: number;
  recovery: number;
  damage: number;
  chipDamage: number;
  hitStun: number;
  blockStun: number;
  hitStop: number; // ticks (2-5 ticks = 33ms-83ms)
  knockbackX: number;
  knockbackY: number;
  blockPushback: number;
  meterGain: number;
  meterCost: number;
  hitbox: HitboxDef;
  cancelableInto?: AttackKind[];
  spawnsProjectile?: boolean;
  isSpecial?: boolean;
  causesSlip?: boolean;
  causesKnockdown?: boolean;
}

export interface FighterPalette {
  skin: string;
  skinShadow: string;
  hair: string;
  top: string;
  topAccent: string;
  bottom: string;
  shoes: string;
  accent: string;
  energy: string;
}

export interface FighterConfig {
  id: FighterId;
  category?: FighterCategory;
  name: string;
  epithet: string;
  archetype: string;
  lore: string;
  strengths: string[];
  weaknesses: string[];
  specialName: string;
  specialDesc: string;
  uniqueTraitName: string;
  uniqueTraitDesc: string;
  portraitImage?: string;
  portraitCrop?: PortraitCrop;
  specialCooldownTicks?: number;
  maxHp: number;
  walkSpeed: number;
  backWalkSpeed: number;
  sprintSpeed: number;
  jumpVelocity: number;
  gravity: number;
  bodyWidth: number;
  bodyHeight: number;
  visualScale: number;
  reachMultiplier: number;
  palette: FighterPalette;
  // Special character flags
  restrictedVision?: boolean; // GG: 60% central arena focus
  cannotBlockLow?: boolean; // Aloo: cannot block or dodge low attacks
  hasSprintStamina?: boolean; // Kutta: sprint stamina + fatigue
  periodicFreezeTicks?: number; // Elu: 600 ticks (10s)
  freezeDurationTicks?: number; // Elu: 105 ticks (1.75s)
  periodicStumbleTicks?: number; // Brush: 600 ticks (10s)
  comboFinisherVulnerable?: boolean; // Topaar Teju: 3 completed combos + special = instant KO
  attacks: Record<AttackKind, AttackFrameData>;
}

export interface InputSnapshot {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  sprint: boolean;
  block: boolean;
  light: boolean;
  heavy: boolean;
  kick: boolean;
  special: boolean;
  // Edge triggers (single tick)
  justUp: boolean;
  justLight: boolean;
  justHeavy: boolean;
  justKick: boolean;
  justSpecial: boolean;
}

export interface FighterState {
  slot: 0 | 1;
  id: FighterId;
  x: number;
  y: number; // 0 = ground, negative = above ground
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  facing: 1 | -1; // 1 = right, -1 = left
  grounded: boolean;
  crouching: boolean;

  hp: number;
  displayHp: number; // trailing white/amber ghost bar
  maxHp: number;
  meter: number; // 0..100

  state: AnimationState;
  stateTick: number;
  prevState: AnimationState;
  stateBlend: number; // 0..1 smooth interpolation between poses
  walkCycle: number;

  // Squash-and-stretch springs
  scaleX: number;
  scaleY: number;
  hitFlashTicks: number;

  // Combat state
  activeAttack: AttackKind | null;
  attackHasHit: boolean;
  projectileSpawned: boolean;
  bufferedAttack: AttackKind | null;
  bufferTicks: number;
  hitStunTicks: number;
  blockStunTicks: number;
  invulnTicks: number;
  knockdownTicks: number;

  // Combo tracking (hits landed ON this fighter during current uninterrupted stun)
  comboHitsTaken: number;
  comboDamageTaken: number;
  maxComboDealt: number;
  totalDamageDealt: number;

  // Character-specific live mechanics
  // Kutta sprint stamina
  stamina: number; // 0..100
  exhausted: boolean;
  // Elu periodic freeze (fixed logic ticks)
  freezeCycleTick: number; // 0..600
  freezeRemainingTicks: number; // 0..105
  // Brush periodic stumble (fixed logic ticks)
  stumbleCycleTick: number; // 0..600
  // Topaar Teju combo vulnerability counter (0..3)
  completedCombosReceived: number;
  // Bacchesh levitation prank, confusion & cooldowns
  levitateTicks: number;
  slipTicks: number;
  confusedTicks: number;
  specialCooldownTicks: number;
  specialMaxCooldownTicks: number;
  prankPhase: PrankPhase;
  prankTriggeredOpponent: boolean;
  // Landu boss Modiji-chant levitation -> smoke superhero transform -> laser eyes
  landuPhase: LanduPhase;
  landuLaserFired: boolean;
  superheroTicks: number;
  specialsUsed: number;
}

export interface Projectile {
  active: boolean;
  ownerSlot: 0 | 1;
  ownerId: FighterId;
  kind:
    | 'purple_g'
    | 'pink_paint'
    | 'flowey_pellet'
    | 'upma_ball'
    | 'wild_dog'
    | 'tall_wave'
    | 'dash_gust'
    | 'frost_orb'
    | 'ink_arc'
    | 'star_burst';
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  gravity: number;
  radius: number;
  damage: number;
  chipDamage: number;
  hitStun: number;
  knockbackX: number;
  knockbackY: number;
  hitStop: number;
  lifeTicks: number;
  maxLifeTicks: number;
  causesSlip: boolean;
  causesKnockdown: boolean;
  isSpecial: boolean;
  hitGroundBehavior: 'none' | 'purple_slam' | 'smoke_poof';
  variantSeed: number;
  color: string;
  secondaryColor: string;
  rotation: number;
}

export interface FloweyAmbush {
  active: boolean;
  ownerSlot: 0 | 1;
  x: number;
  y: number;
  tick: number;
  popTicks: number;
  chargeTicks: number;
  exitTicks: number;
  pelletsFired: boolean;
  facing: 1 | -1;
}

export interface UfoStrike {
  active: boolean;
  ownerSlot: 0 | 1;
  x: number;
  y: number;
  targetX: number;
  tick: number;
  hoverTicks: number;
  beamTicks: number;
  exitTicks: number;
  damagePerRay: number;
  chipDamage: number;
  raysFired: number;
}

export interface LanduLaserBeam {
  active: boolean;
  ownerSlot: 0 | 1;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  tick: number;
  durationTicks: number;
  hitIntervalTicks: number;
  hitsDealt: number;
}

export type ParticleKind =
  | 'spark'
  | 'ring'
  | 'paint'
  | 'dust'
  | 'energy'
  | 'frost'
  | 'sweat'
  | 'note'
  | 'star'
  | 'question'
  | 'petal'
  | 'smoke'
  | 'steam';

export interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  rotation: number;
  vRot: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  subText: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface Afterimage {
  active: boolean;
  slot: 0 | 1;
  fighterId: FighterId;
  x: number;
  y: number;
  facing: 1 | -1;
  state: AnimationState;
  stateTick: number;
  scaleX: number;
  scaleY: number;
  tint: string;
  life: number;
  maxLife: number;
}

export type CrowdMood = 'idle_cheer' | 'applause' | 'shock' | 'laugh' | 'hype' | 'celebrate';

export type SpectatorProp = 'none' | 'phone' | 'sign' | 'samosa' | 'chai' | 'pompom';
export type SpectatorHeadwear = 'none' | 'cap' | 'headband';

export interface Spectator {
  x: number; // world X in canteen mid-ground
  y: number; // baseline Y offset
  height: number;
  shirtColor: string;
  accentColor: string;
  hairColor: string;
  skinColor: string;
  phaseOffset: number;
  hairStyle: 0 | 1 | 2;
  hasGlasses: boolean;
  prop: SpectatorProp;
  signText: string;
  headwear: SpectatorHeadwear;
  flashTimer: number;
  depthScale: number;
  hypeBubble: string;
  hypeBubbleTimer: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  targetX: number;
  targetY: number;
  targetZoom: number;
  trauma: number;
  shakeX: number;
  shakeY: number;
  shakeDirX: number;
  shakeDirY: number;
  focusActive: boolean;
  focusX: number;
  focusY: number;
  focusZoom: number;
}

export interface MatchHudSnapshot {
  stageId: StageId;
  roundNumber: number;
  roundTimerSec: number;
  roundPhase: RoundPhase;
  announcement: string;
  subAnnouncement: string;
  banterLine: { speaker: string; hinglish: string; english: string } | null;
  victoryCallout: { hinglish: string; english: string } | null;
  tickerText: string;
  newsDesk: { anchor: string; troll: string };
  isSlowMoKo: boolean;
  roundsWon: [number, number];
  winnerSlot: 0 | 1 | -1;
  koReason: string;
  fighters: [FighterHudSnapshot, FighterHudSnapshot];
}

export interface FighterHudSnapshot {
  id: FighterId;
  name: string;
  hp: number;
  displayHp: number;
  maxHp: number;
  meter: number;
  comboCount: number; // active combo count dealt BY this fighter
  maxComboDealt: number;
  totalDamageDealt: number;
  stamina: number;
  exhausted: boolean;
  freezeWarning: boolean;
  isFrozen: boolean;
  freezeCountdownSec: number;
  stumbleWarning: boolean;
  stumbleCountdownSec: number;
  tejuComboChains: number;
  restrictedVision: boolean;
  confused: boolean;
  confusedSec: number;
  specialCooldownSec: number;
  specialMaxCooldownSec: number;
}
