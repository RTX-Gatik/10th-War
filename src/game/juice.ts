/**
 * Modular Game Juice Systems for 10th-War:
 * 1. Comic Book Impact Effects (Pooled starburst polygon + popping cartoon text over 0.5s)
 * 2. Dramatic Slow-Mo K.O. Finisher (0.35s freeze frame -> 1.25x zoom on impact -> 0.25x slow-mo for 1.5s)
 * 3. Counter-Hit System (0.08s white flash overlay + golden "COUNTER!" banner + 1.2x bonus multiplier)
 */

export type ComicImpactWord = 'BAM!' | 'CRACK!' | 'WHACK!' | 'SPLASH!' | 'COUNTER!';

export interface ComicImpactEffect {
  active: boolean;
  x: number;
  y: number;
  word: ComicImpactWord;
  subLabel: string;
  ageSec: number;
  durationSec: number; // 0.5s for standard comic impacts, 0.65s for golden COUNTER! banner
  fillColor: string;
  burstColor: string;
  accentColor: string;
  rotation: number;
  spikes: number;
  isCounterBanner: boolean;
}

export interface SlowMoFinisherState {
  active: boolean;
  isHitStop: boolean;
  hitStopRemainingSec: number; // 0.35s freeze frame on fatal deciding blow
  slowMoRemainingSec: number; // 1.5s at timeScale = 0.25
  timeScale: number; // 1.0 normal, 0.25 slow-mo
  impactX: number;
  impactY: number;
  zoomTarget: number; // 1.25x focus zoom on impact
  shakeMagnitude: number;
  shakeX: number;
  shakeY: number;
}

export interface CounterFlashState {
  remainingSec: number; // 0.08s semi-transparent white flash
  durationSec: number;
}

export const COUNTER_HIT_DAMAGE_MULT = 1.2;
export const COUNTER_HIT_STUN_MULT = 1.2;
export const COUNTER_FLASH_DURATION_SEC = 0.08;

export const KO_FINISHER_HITSTOP_SEC = 0.35;
export const KO_FINISHER_SLOWMO_SEC = 1.5;
export const KO_FINISHER_TIME_SCALE = 0.25;
export const KO_FINISHER_ZOOM = 1.25;

export const COMIC_IMPACT_DURATION_SEC = 0.5;
const COMIC_WORDS: Array<'BAM!' | 'CRACK!' | 'WHACK!' | 'SPLASH!'> = [
  'BAM!',
  'CRACK!',
  'WHACK!',
  'SPLASH!',
];

export function createSlowMoFinisherState(): SlowMoFinisherState {
  return {
    active: false,
    isHitStop: false,
    hitStopRemainingSec: 0,
    slowMoRemainingSec: 0,
    timeScale: 1.0,
    impactX: 0,
    impactY: -70,
    zoomTarget: 1.0,
    shakeMagnitude: 0,
    shakeX: 0,
    shakeY: 0,
  };
}

export function triggerSlowMoFinisher(
  state: SlowMoFinisherState,
  impactX: number,
  impactY: number
): void {
  state.active = true;
  state.isHitStop = true;
  state.hitStopRemainingSec = KO_FINISHER_HITSTOP_SEC;
  state.slowMoRemainingSec = KO_FINISHER_SLOWMO_SEC;
  state.timeScale = KO_FINISHER_TIME_SCALE;
  state.impactX = impactX;
  state.impactY = impactY;
  state.zoomTarget = KO_FINISHER_ZOOM;
  state.shakeMagnitude = 18;
  state.shakeX = 0;
  state.shakeY = 0;
}

/**
 * Steps the Dramatic Slow-Mo K.O. Finisher in real (unscaled) seconds.
 * Returns `{ frozen, timeScale }` for the fixed-timestep engine loop.
 */
export function updateSlowMoFinisher(
  state: SlowMoFinisherState,
  realDtSec: number
): { frozen: boolean; timeScale: number; justFinished: boolean } {
  if (!state.active) {
    return { frozen: false, timeScale: 1.0, justFinished: false };
  }

  // Decaying random screen shake offset
  if (state.shakeMagnitude > 0.25) {
    state.shakeX = (Math.random() * 2 - 1) * state.shakeMagnitude;
    state.shakeY = (Math.random() * 2 - 1) * state.shakeMagnitude * 0.72;
    state.shakeMagnitude *= Math.pow(0.08, realDtSec);
  } else {
    state.shakeMagnitude = 0;
    state.shakeX = 0;
    state.shakeY = 0;
  }

  // Phase 1: 0.35s dramatic hit-stop freeze frame
  if (state.isHitStop) {
    state.hitStopRemainingSec = Math.max(0, state.hitStopRemainingSec - realDtSec);
    if (state.hitStopRemainingSec <= 0) {
      state.isHitStop = false;
    }
    return { frozen: true, timeScale: 0, justFinished: false };
  }

  // Phase 2: 1.5s slow motion (timeScale = 0.25) while defeated fighter flies back
  state.slowMoRemainingSec = Math.max(0, state.slowMoRemainingSec - realDtSec);
  if (state.slowMoRemainingSec <= 0) {
    state.active = false;
    state.timeScale = 1.0;
    state.zoomTarget = 1.0;
    state.shakeX = 0;
    state.shakeY = 0;
    state.shakeMagnitude = 0;
    return { frozen: false, timeScale: 1.0, justFinished: true };
  }

  return { frozen: false, timeScale: state.timeScale, justFinished: false };
}

export function createCounterFlashState(): CounterFlashState {
  return { remainingSec: 0, durationSec: COUNTER_FLASH_DURATION_SEC };
}

export function triggerCounterFlash(flash: CounterFlashState): void {
  flash.remainingSec = COUNTER_FLASH_DURATION_SEC;
  flash.durationSec = COUNTER_FLASH_DURATION_SEC;
}

export function updateCounterFlash(flash: CounterFlashState, realDtSec: number): void {
  if (flash.remainingSec > 0) {
    flash.remainingSec = Math.max(0, flash.remainingSec - realDtSec);
  }
}

export class ComicImpactPool {
  readonly items: ComicImpactEffect[];
  private cursor = 0;
  private wordCycle = 0;

  constructor(capacity = 16) {
    this.items = new Array<ComicImpactEffect>(capacity);
    for (let i = 0; i < capacity; i++) {
      this.items[i] = {
        active: false,
        x: 0,
        y: 0,
        word: 'BAM!',
        subLabel: '',
        ageSec: 0,
        durationSec: COMIC_IMPACT_DURATION_SEC,
        fillColor: '#FDE047',
        burstColor: '#EF4444',
        accentColor: '#FFFBEB',
        rotation: 0,
        spikes: 12,
        isCounterBanner: false,
      };
    }
  }

  clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }

  spawnImpact(
    x: number,
    y: number,
    preferredWord?: 'BAM!' | 'CRACK!' | 'WHACK!' | 'SPLASH!',
    burstColor = '#EF4444',
    subLabel = ''
  ): ComicImpactEffect {
    const item = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;

    const word = preferredWord ?? COMIC_WORDS[this.wordCycle++ % COMIC_WORDS.length];
    item.active = true;
    item.x = x;
    item.y = y;
    item.word = word;
    item.subLabel = subLabel;
    item.ageSec = 0;
    item.durationSec = COMIC_IMPACT_DURATION_SEC;
    item.fillColor = word === 'SPLASH!' ? '#F472B6' : word === 'CRACK!' ? '#38BDF8' : '#FDE047';
    item.burstColor = burstColor;
    item.accentColor = '#FFFFFF';
    item.rotation = ((this.wordCycle % 5) - 2) * 0.08;
    item.spikes = 11 + (this.wordCycle % 4);
    item.isCounterBanner = false;
    return item;
  }

  spawnCounterBanner(x: number, y: number, subLabel = ''): ComicImpactEffect {
    const item = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;

    item.active = true;
    item.x = x;
    item.y = y - 28;
    item.word = 'COUNTER!';
    item.subLabel = subLabel;
    item.ageSec = 0;
    item.durationSec = 0.68;
    item.fillColor = '#FDE047';
    item.burstColor = '#F59E0B';
    item.accentColor = '#FFFBEB';
    item.rotation = -0.05;
    item.spikes = 14;
    item.isCounterBanner = true;
    return item;
  }

  update(dtSec: number): void {
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (!item.active) continue;
      item.ageSec += dtSec;
      if (item.ageSec >= item.durationSec) {
        item.active = false;
      }
    }
  }
}

/**
 * Pure Canvas2D renderer for explosive comic book starburst polygons + popping cartoon text.
 * Scales up quickly (pop-in), floats upward, and fades out over 0.5s.
 */
export function renderComicImpacts(
  ctx: CanvasRenderingContext2D,
  pool: ComicImpactPool
): void {
  const items = pool.items;
  for (let i = 0; i < items.length; i++) {
    const fx = items[i];
    if (!fx.active) continue;

    const progress = Math.min(1, fx.ageSec / fx.durationSec);
    // Quick elastic pop-in during first 18%, hold crisp, fade out smoothly in final 32%
    const scale =
      progress < 0.18
        ? 0.35 + (progress / 0.18) * 0.9
        : progress < 0.32
          ? 1.25 - ((progress - 0.18) / 0.14) * 0.22
          : 1.03;
    const alpha = progress < 0.68 ? 1 : Math.max(0, 1 - (progress - 0.68) / 0.32);
    const floatY = -progress * (fx.isCounterBanner ? 44 : 38);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(fx.x, fx.y + floatY);
    ctx.rotate(fx.rotation);
    ctx.scale(scale, scale);

    if (fx.isCounterBanner) {
      // Golden jagged comic starburst + bold COUNTER! ribbon banner
      drawComicStarburstPolygon(ctx, 0, 0, 74, 42, fx.spikes, '#F59E0B', '#181310', 3.5);
      drawComicStarburstPolygon(ctx, 0, 0, 54, 30, fx.spikes, '#FEF08A', '#92400E', 1.8);

      // Slanted golden ribbon plate
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = '#140F0C';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-66, -15);
      ctx.lineTo(72, -19);
      ctx.lineTo(66, 15);
      ctx.lineTo(-72, 19);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.font = '900 28px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#140F0C';
      ctx.lineWidth = 6;
      ctx.strokeText(fx.word, 0, 1);
      ctx.fillStyle = '#FDE047';
      ctx.fillText(fx.word, 0, 1);

      if (fx.subLabel) {
        ctx.font = '900 14px "Barlow Condensed", sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeText(fx.subLabel, 0, 27);
        ctx.fillStyle = '#FFFBEB';
        ctx.fillText(fx.subLabel, 0, 27);
      }
    } else {
      // Explosive dual-layer comic starburst polygon behind impact text
      drawComicStarburstPolygon(ctx, 0, 0, 58, 30, fx.spikes, fx.burstColor, '#140F0C', 3.5);
      drawComicStarburstPolygon(ctx, 0, 0, 40, 22, fx.spikes, fx.accentColor, '#140F0C', 1.8);

      ctx.font = '900 30px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#140F0C';
      ctx.lineWidth = 6.5;
      ctx.strokeText(fx.word, 0, 1);
      ctx.fillStyle = fx.fillColor;
      ctx.fillText(fx.word, 0, 1);

      if (fx.subLabel) {
        ctx.font = '800 13px "Barlow Condensed", sans-serif';
        ctx.lineWidth = 3.5;
        ctx.strokeText(fx.subLabel, 0, 26);
        ctx.fillStyle = '#FFFBEB';
        ctx.fillText(fx.subLabel, 0, 26);
      }
    }

    ctx.restore();
  }
}

export function drawComicStarburstPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes: number,
  fill: string,
  stroke: string,
  lineWidth = 3
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  const points = spikes * 2;
  for (let i = 0; i < points; i++) {
    const isOuter = i % 2 === 0;
    const jitter = isOuter ? ((i % 4 === 0) ? 1.12 : 0.92) : 1.0;
    const r = (isOuter ? outerR : innerR) * jitter;
    const ang = (i / points) * Math.PI * 2 - Math.PI / 2;
    const px = Math.cos(ang) * r * 1.18;
    const py = Math.sin(ang) * r * 0.78;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'miter';
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders the 0.08s semi-transparent white counter-hit screen flash overlay (rgba(255, 255, 255, 0.4))
 * plus subtle dramatic slow-mo K.O. letterbox/vignette framing when active.
 */
export function renderJuiceScreenOverlays(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  counterFlash: CounterFlashState,
  slowMo: SlowMoFinisherState
): void {
  // Dramatic Slow-Mo K.O. Finisher cinema letterbox & radial focus tint
  if (slowMo.active) {
    const barH = Math.round(h * 0.075);
    ctx.save();
    ctx.fillStyle = 'rgba(10, 7, 5, 0.84)';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);

    // Subtle dramatic flash pulse during initial 0.35s freeze frame
    if (slowMo.isHitStop) {
      const ratio = slowMo.hitStopRemainingSec / KO_FINISHER_HITSTOP_SEC;
      ctx.fillStyle = `rgba(255, 245, 210, ${(ratio * 0.28).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  // Counter-Hit 0.08s white flash overlay: rgba(255, 255, 255, 0.4)
  if (counterFlash.remainingSec > 0) {
    const t = counterFlash.remainingSec / Math.max(0.001, counterFlash.durationSec);
    ctx.save();
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.4 * Math.min(1, t * 1.15)).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}
