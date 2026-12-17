import { BASE_VIEW_HEIGHT, BASE_VIEW_WIDTH, STAGE_LEFT, STAGE_RIGHT } from './camera';
import type { FightingGameEngine } from './engine';
import { renderComicImpacts, renderJuiceScreenOverlays } from './juice';
import { FIGHTER_ROSTER } from './roster';
import type { AnimationState, CrowdMood, FighterId, FighterState, FloweyAmbush, LanduLaserBeam, LanduPhase, PrankPhase, Projectile, Spectator, StageId, UfoStrike } from './types';

export const STAGE_BG_URLS: Record<StageId, string> = {
  canteen: '/src/assets/images/canteen_stage_bg_1795871246156.jpg',
  kv_gate: '/assets/stages/stage_kv_gate.jpg',
  rooftop: '/assets/stages/stage_rooftop.jpg',
  sports: '/assets/stages/stage_sports.jpg',
};
export const SKY_BG_URL = '/src/assets/images/canteen_sky_distant_1795871247497.jpg';

export class ArenaRenderer {
  private stageCanvases: Partial<Record<StageId, HTMLCanvasElement>> = {};
  private skyCanvas: HTMLCanvasElement | null = null;
  private skyReady = false;
  private portraitImages: Partial<Record<FighterId, HTMLImageElement>> = {};

  // Ambient Layer-4 sunlit dust motes (pre-allocated, zero GC)
  private motes: Array<{ x: number; y: number; r: number; speed: number; phase: number }> = [];

  constructor() {
    for (let i = 0; i < 18; i++) {
      this.motes.push({
        x: (i * 97) % 1400 - 700,
        y: -((i * 53) % 360) - 20,
        r: 1.5 + (i % 3) * 1.1,
        speed: 0.18 + (i % 5) * 0.08,
        phase: i * 0.7,
      });
    }

    if (typeof Image !== 'undefined' && typeof document !== 'undefined') {
      (Object.keys(STAGE_BG_URLS) as StageId[]).forEach((sid) => {
        const sImg = new Image();
        sImg.referrerPolicy = 'no-referrer';
        sImg.onload = () => {
          this.stageCanvases[sid] = this.bakeOffscreen(sImg, 1280, 720);
        };
        sImg.src = STAGE_BG_URLS[sid];
      });

      const kImg = new Image();
      kImg.referrerPolicy = 'no-referrer';
      kImg.onload = () => {
        this.skyCanvas = this.bakeOffscreen(kImg, 960, 540);
        this.skyReady = true;
      };
      kImg.src = SKY_BG_URL;

      (Object.keys(FIGHTER_ROSTER) as FighterId[]).forEach((fid) => {
        const pUrl = FIGHTER_ROSTER[fid].portraitImage;
        if (!pUrl) return;
        const pImg = new Image();
        pImg.referrerPolicy = 'no-referrer';
        pImg.onload = () => {
          this.portraitImages[fid] = pImg;
        };
        pImg.src = pUrl;
      });
    }
  }

  private bakeOffscreen(img: HTMLImageElement, targetW: number, targetH: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = targetW;
    c.height = targetH;
    const cctx = c.getContext('2d');
    if (cctx) {
      cctx.drawImage(img, 0, 0, targetW, targetH);
    }
    return c;
  }

  render(
    ctx: CanvasRenderingContext2D,
    cssWidth: number,
    cssHeight: number,
    engine: FightingGameEngine,
    isTitleMode: boolean
  ): void {
    const cam = engine.camera;
    const alpha = engine.renderAlpha;

    // Fit virtual camera view cleanly to any viewport aspect ratio without distortion
    const viewScale = Math.max(cssWidth / BASE_VIEW_WIDTH, cssHeight / BASE_VIEW_HEIGHT) * cam.zoom;
    const groundScreenY = cssHeight * 0.82;
    const camWorldX = cam.x + cam.shakeX + engine.slowMoFinisher.shakeX;
    const camWorldY = cam.y + cam.shakeY + engine.slowMoFinisher.shakeY;

    ctx.save();
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    // =====================================================================
    // LAYER 0: Distant Sky & Horizon (Slow Parallax 0.18x)
    // =====================================================================
    this.drawSkyLayer(ctx, cssWidth, cssHeight, camWorldX, cam.zoom, engine.stageId);

    // =====================================================================
    // WORLD SPACE TRANSFORM (Layers 1 -> 4)
    // =====================================================================
    ctx.save();
    ctx.translate(cssWidth * 0.5, groundScreenY);
    ctx.scale(viewScale, viewScale);
    ctx.translate(-camWorldX, -(camWorldY + 112));

    // =====================================================================
    // LAYER 1: Selected Stage + Grounded Spectators + Background Chaiwala Cameo
    // =====================================================================
    this.drawStage(ctx, engine.worldTicks, engine.stageId);
    const focusX = (engine.fighters[0].x + engine.fighters[1].x) * 0.5;
    this.drawSpectators(ctx, engine.crowd.spectators, engine.crowd.mood, engine.crowd.sharedTick, focusX, engine.stageId);
    this.drawChaiwalaCameo(ctx, engine.worldTicks, engine.stageId);

    // =====================================================================
    // LAYER 2: Dynamic Height-Scaled Ground Shadows
    // =====================================================================
    for (let i = 0; i < 2; i++) {
      const f = engine.fighters[i];
      const rx = lerp(f.prevX, f.x, alpha);
      const ry = lerp(f.prevY, f.y, alpha);
      this.drawGroundShadow(ctx, rx, ry, FIGHTER_ROSTER[f.id].bodyWidth);
    }

    // =====================================================================
    // LAYER 3: Main Combat Plane (Afterimages, Fighters, Projectiles, Sparks)
    // =====================================================================
    if (!isTitleMode && engine.superFlashTicks > 0) {
      // Dramatic anime/FightKaro Super-Flash spotlight behind the casting fighter!
      const caster = engine.fighters[engine.superFlashCasterSlot];
      const cx = lerp(caster.prevX, caster.x, alpha);
      const cy = lerp(caster.prevY, caster.y, alpha) - 70;
      const fAlpha = Math.min(1, engine.superFlashTicks / 10) * 0.58;
      ctx.save();
      ctx.fillStyle = `rgba(10, 6, 18, ${fAlpha.toFixed(3)})`;
      ctx.fillRect(camWorldX - 900, camWorldY - 600, 1800, 1200);

      const rays = 16;
      const rayCol = FIGHTER_ROSTER[caster.id].palette.energy;
      ctx.strokeStyle = rayCol;
      ctx.globalAlpha = fAlpha * 0.85;
      ctx.lineWidth = 3;
      for (let r = 0; r < rays; r++) {
        const ang = (r / rays) * Math.PI * 2 + engine.worldTicks * 0.08;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 58, cy + Math.sin(ang) * 58);
        ctx.lineTo(cx + Math.cos(ang) * 340, cy + Math.sin(ang) * 340);
        ctx.stroke();
      }
      ctx.restore();
    }

    this.drawAfterimages(ctx, engine);

    // Render defending/idle fighter behind attacking fighter for crisp overlap clarity
    const order: [0 | 1, 0 | 1] =
      engine.fighters[0].activeAttack && !engine.fighters[1].activeAttack ? [1, 0] : [0, 1];

    for (let k = 0; k < 2; k++) {
      const f = engine.fighters[order[k]];
      const rx = lerp(f.prevX, f.x, alpha);
      const ry = lerp(f.prevY, f.y, alpha);
      this.drawFighter(ctx, f, rx, ry, engine.worldTicks);
    }

    this.drawFloweyAmbushes(ctx, engine.floweyAmbushes, engine.worldTicks);
    this.drawProjectiles(ctx, engine.projectiles.items, alpha, engine.worldTicks);
    this.drawUfoStrikes(ctx, engine.ufoStrikes, engine.worldTicks);
    this.drawLanduBeams(ctx, engine.landuBeams, engine.worldTicks);
    this.drawParticles(ctx, engine);
    this.drawFloatingTexts(ctx, engine);
    renderComicImpacts(ctx, engine.comicImpacts);

    // =====================================================================
    // LAYER 4: Foreground Environmental Accents (Warm Dust Motes)
    // =====================================================================
    this.drawForegroundAccents(ctx, engine.worldTicks);

    ctx.restore(); // Exit World Space

    // Screen-space atmospheric edge polish & GG's Restricted Vision focus
    this.drawScreenOverlays(ctx, cssWidth, cssHeight, engine, isTitleMode);

    ctx.restore();
  }

  private drawSkyLayer(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    zoom: number,
    stageId: StageId
  ): void {
    if (stageId === 'rooftop') {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
      skyGrad.addColorStop(0, '#EA580C');
      skyGrad.addColorStop(0.5, '#F59E0B');
      skyGrad.addColorStop(1, '#FDE68A');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h * 0.74);
      return;
    }

    if (stageId === 'kv_gate' || stageId === 'sports') {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.7);
      skyGrad.addColorStop(0, '#0284C7');
      skyGrad.addColorStop(0.6, '#38BDF8');
      skyGrad.addColorStop(1, '#BAE6FD');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h * 0.72);
      return;
    }

    // When canteen canvas is ready it fills the stage below the skyline
    const skyClipH = this.stageCanvases.canteen ? h * 0.36 : h;
    if (this.skyReady && this.skyCanvas) {
      const img = this.skyCanvas;
      const aspect = img.width / Math.max(1, img.height);
      const drawH = h * (0.86 + (zoom - 1) * 0.1);
      const drawW = Math.max(w * 1.25, drawH * aspect);
      const parallaxX = -camX * 0.14;
      const dx = (w - drawW) * 0.5 + parallaxX;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, skyClipH);
      ctx.clip();
      ctx.drawImage(img, dx, -h * 0.04, drawW, drawH);
      ctx.restore();
      return;
    }

    // Warm sky fallback while image loads
    ctx.fillStyle = '#D8B37C';
    ctx.fillRect(0, 0, w, skyClipH);
  }

  private drawStage(ctx: CanvasRenderingContext2D, _worldTicks: number, stageId: StageId): void {
    const canvas = this.stageCanvases[stageId];
    if (stageId === 'canteen') {
      const stageW = 1860;
      const stageH = stageW * (9 / 16); // ~1046px
      const topY = -stageH * 0.815;
      const leftX = -stageW * 0.5;
      if (canvas) {
        ctx.drawImage(canvas, leftX, topY, stageW, stageH);
      } else {
        ctx.fillStyle = '#D6A46D';
        ctx.fillRect(leftX, topY, stageW, stageH * 0.82);
        ctx.fillStyle = '#B87B4C';
        ctx.fillRect(leftX, -180, stageW, 180);
        ctx.fillStyle = '#9C9488';
        ctx.fillRect(leftX, 0, stageW, 240);
      }
    } else {
      // Proportional framing for KV Balaghat Gate, School Rooftop & Sports Ground
      const drawW = stageId === 'kv_gate' ? 1220 : 1080;
      const drawH = drawW * (9 / 16);
      const topY = stageId === 'kv_gate' ? -drawH * 0.785 : -drawH * 0.81;
      const leftX = -drawW * 0.5;

      if (canvas) {
        // Mirrored side extensions so horizontal camera panning never shows stage boundaries
        ctx.save();
        ctx.translate(leftX, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(canvas, 0, topY, drawW, drawH);
        ctx.restore();

        ctx.save();
        ctx.translate(leftX + drawW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(canvas, -drawW, topY, drawW, drawH);
        ctx.restore();

        // Main center stage illustration
        ctx.drawImage(canvas, leftX, topY, drawW, drawH);
      } else {
        ctx.fillStyle = stageId === 'sports' ? '#38BDF8' : stageId === 'rooftop' ? '#EA580C' : '#65A30D';
        ctx.fillRect(-1000, topY, 2000, drawH * 0.82);
        ctx.fillStyle = '#B87B4C';
        ctx.fillRect(-1000, -180, 2000, 180);
        ctx.fillStyle = stageId === 'sports' ? '#B94A34' : '#9C9488';
        ctx.fillRect(-1000, 0, 2000, 240);
      }
    }

    // Subtle fighting lane chalk boundary lines at far stage bounds (diegetic court markings)
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 244, 214, 0.32)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(STAGE_LEFT + 60, -8);
    ctx.lineTo(STAGE_LEFT + 30, 56);
    ctx.moveTo(STAGE_RIGHT - 60, -8);
    ctx.lineTo(STAGE_RIGHT - 30, 56);
    ctx.stroke();
    ctx.restore();
  }

  private drawSpectators(
    ctx: CanvasRenderingContext2D,
    spectators: Spectator[],
    mood: CrowdMood,
    sharedTick: number,
    focusX: number,
    stageId: StageId
  ): void {
    // Ground spectators cleanly onto each stage's actual floor plane so nobody ever floats in midair!
    const baseY = stageId === 'kv_gate' ? -2 : stageId === 'rooftop' || stageId === 'sports' ? -10 : -34;
    const rowFactor = stageId === 'kv_gate' ? 0.28 : stageId === 'rooftop' || stageId === 'sports' ? 0.45 : 1.0;

    if (stageId === 'kv_gate') {
      // Subtle grounded driveway shadow strip beneath crowd feet along the gate tarmac
      ctx.fillStyle = 'rgba(20, 14, 10, 0.22)';
      ctx.fillRect(-680, -15, 1360, 17);
    }

    for (let i = 0; i < spectators.length; i++) {
      const s = spectators[i];
      const t = (sharedTick + s.phaseOffset) * 0.11;

      let bounce = 0;
      let lean = 0;
      let armsRaised = false;
      let clapPhase = 0;
      const isHype = mood === 'hype';

      if (isHype) {
        bounce = Math.abs(Math.sin(t * 2.6 + i * 0.45)) * -16.5;
        lean = Math.sin(t * 2.2 + i) * 0.08;
        armsRaised = true;
        clapPhase = Math.sin(t * 4.2 + i * 0.6) * 9;
      } else if (mood === 'celebrate') {
        bounce = Math.abs(Math.sin(t * 2.1 + i * 0.3)) * -14;
        armsRaised = true;
        clapPhase = Math.sin(t * 2.8) * 6;
      } else if (mood === 'shock') {
        bounce = Math.sin(t * 2.8) * -4;
        armsRaised = true;
        lean = -0.07;
      } else if (mood === 'laugh') {
        bounce = Math.sin(t * 3.1) * -4;
        lean = Math.sin(t * 1.5 + i) * 0.14;
        clapPhase = Math.sin(t * 3.1) * 4;
      } else if (mood === 'applause') {
        bounce = Math.abs(Math.sin(t * 1.4 + i * 0.2)) * -5;
        clapPhase = Math.sin(t * 3.8) * 5;
      } else {
        bounce = Math.sin(t * 0.85) * -2.2;
        clapPhase = Math.sin(t * 1.1) * 3;
      }

      ctx.save();
      ctx.translate(s.x, baseY + s.y * rowFactor + bounce);
      ctx.scale(s.depthScale * 1.2, s.depthScale * 1.2);
      ctx.rotate(lean);

      // Soft contact shadow directly under spectator shoes on floor
      ctx.fillStyle = 'rgba(20, 14, 10, 0.38)';
      ctx.beginPath();
      ctx.ellipse(0, -bounce + 3, 15, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      ctx.fillStyle = '#272320';
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 2;
      ctx.fillRect(-9, -26, 7.5, 28);
      ctx.fillRect(1.5, -26, 7.5, 28);

      // Torso (school shirt/hoodie)
      ctx.fillStyle = s.shirtColor;
      this.roundRect(ctx, -13, -59, 26, 35, 7);
      ctx.fill();
      ctx.stroke();

      // Collar / varsity stripe accent
      ctx.fillStyle = s.accentColor;
      ctx.fillRect(-6, -58, 12, 4.5);

      // Natural bent arms + props!
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      let rightHandX = 13;
      let rightHandY = -29 + clapPhase * 0.4;
      let leftHandX = -13;
      let leftHandY = -29 + clapPhase * 0.4;

      const drawSpecArm = (side: -1 | 1, raised: boolean) => {
        const shX = side * 12;
        const shY = -52;
        let elX = side * 16;
        let elY = -39;
        let haX = side * 13;
        let haY = -29 + clapPhase * 0.4;

        const hasRightProp = side === 1 && s.prop !== 'none';
        if (isHype || raised) {
          const altWave = Math.sin(t * 4.4 + (side === -1 ? 0 : Math.PI) + i * 0.5);
          elX = side * (17 + altWave * 3);
          elY = -58 - Math.max(0, altWave) * 4;
          haX = side * (14 + altWave * 7);
          haY = -79 - altWave * 5;
        } else if (hasRightProp) {
          // Hold phone/sign/snack up visibly!
          elX = 17;
          elY = -49;
          haX = 17 + (s.prop === 'sign' ? Math.sin(t * 2) * 2 : 0);
          haY = s.prop === 'sign' || s.prop === 'phone' ? -67 - clapPhase * 0.4 : -52;
        } else if (mood === 'applause') {
          elX = side * 16;
          elY = -43;
          haX = side * (6 + Math.abs(clapPhase) * 0.6);
          haY = -48;
        } else if (i % 3 === 0 && side === 1 && mood === 'idle_cheer') {
          elX = 17;
          elY = -50;
          haX = 16 + clapPhase * 0.35;
          haY = -64 - clapPhase * 0.5;
        }

        if (side === 1) {
          rightHandX = haX;
          rightHandY = haY;
        } else {
          leftHandX = haX;
          leftHandY = haY;
        }

        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 8.5;
        ctx.beginPath();
        ctx.moveTo(shX, shY);
        ctx.lineTo(elX, elY);
        ctx.lineTo(haX, haY);
        ctx.stroke();

        ctx.strokeStyle = s.shirtColor;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(shX, shY);
        ctx.lineTo(elX, elY);
        ctx.lineTo(haX, haY);
        ctx.stroke();

        ctx.fillStyle = s.skinColor;
        ctx.beginPath();
        ctx.arc(haX, haY, 3.2, 0, Math.PI * 2);
        ctx.fill();
      };

      drawSpecArm(-1, armsRaised);
      drawSpecArm(1, armsRaised);

      // Draw student props (Phones recording, Cardboard Signs, Samosas, Chai, Pom-Poms!)
      if (s.prop === 'phone') {
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.4;
        this.roundRect(ctx, rightHandX - 4, rightHandY - 10, 8, 12, 1.5);
        ctx.fill();
        ctx.stroke();
        if (s.flashTimer > 0) {
          ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.95, s.flashTimer / 8).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(rightHandX, rightHandY - 10, 12, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (s.prop === 'sign') {
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(rightHandX, rightHandY);
        ctx.lineTo(rightHandX + 2, rightHandY - 18);
        ctx.stroke();

        ctx.fillStyle = '#FEF08A';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 1.8;
        this.roundRect(ctx, rightHandX - 15, rightHandY - 34, 34, 17, 2.5);
        ctx.fill();
        ctx.stroke();
        ctx.font = '900 10px "Barlow Condensed", sans-serif';
        ctx.fillStyle = '#B91C1C';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.signText, rightHandX + 2, rightHandY - 25);
      } else if (s.prop === 'samosa') {
        ctx.fillStyle = '#F59E0B';
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rightHandX, rightHandY - 10);
        ctx.lineTo(rightHandX + 7, rightHandY + 1);
        ctx.lineTo(rightHandX - 7, rightHandY + 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (s.prop === 'chai') {
        ctx.fillStyle = '#FDE68A';
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 1.4;
        ctx.fillRect(rightHandX - 4, rightHandY - 8, 8, 9);
        ctx.strokeRect(rightHandX - 4, rightHandY - 8, 8, 9);
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(rightHandX, rightHandY - 10);
        ctx.quadraticCurveTo(rightHandX + Math.sin(t * 2) * 3, rightHandY - 15, rightHandX, rightHandY - 19);
        ctx.stroke();
      } else if (s.prop === 'pompom' && (isHype || mood === 'celebrate' || mood === 'applause')) {
        for (const px of [leftHandX, rightHandX]) {
          const py = px === leftHandX ? leftHandY : rightHandY;
          ctx.fillStyle = i % 2 === 0 ? '#F472B6' : '#FACC15';
          ctx.strokeStyle = '#181310';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(px, py - 4, 7.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Head
      ctx.fillStyle = s.skinColor;
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -71, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Hair
      ctx.fillStyle = s.hairColor;
      ctx.beginPath();
      ctx.arc(0, -74, 12, Math.PI, Math.PI * 2);
      if (s.hairStyle === 1) {
        ctx.lineTo(12, -67);
        ctx.lineTo(-12, -67);
      }
      ctx.closePath();
      ctx.fill();

      // Headwear (Cap or Headband)
      if (s.headwear === 'cap') {
        ctx.fillStyle = i % 2 === 0 ? '#DC2626' : '#2563EB';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, -76, 12.2, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(0, -77, 15, 3.5);
      } else if (s.headwear === 'headband') {
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(-11.5, -78, 23, 3.8);
      }

      // Eyes tracking the fighters!
      const lookX = Math.max(-1.8, Math.min(1.8, (focusX - s.x) / 240));
      ctx.fillStyle = '#181310';
      ctx.beginPath();
      ctx.arc(-4 + lookX, -71, 1.4, 0, Math.PI * 2);
      ctx.arc(4 + lookX, -71, 1.4, 0, Math.PI * 2);
      ctx.fill();

      if (s.hasGlasses) {
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(-7, -74, 5, 3.5);
        ctx.strokeRect(2, -74, 5, 3.5);
      }

      // Expressive crowd mouth
      if (mood === 'shock') {
        ctx.fillStyle = '#7F1D1D';
        ctx.beginPath();
        ctx.ellipse(0, -64.5, 2.3, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (mood === 'laugh' || isHype || mood === 'celebrate') {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, -65.5, 3.4, 0, Math.PI);
        ctx.fill();
      }

      // Spectator HYPE speech/exclamation bubble ("OOH!", "HYPE!", "DAMN!")
      if (s.hypeBubbleTimer > 0 && s.hypeBubble) {
        const popScale = s.hypeBubbleTimer > 42 ? 0.7 + ((48 - s.hypeBubbleTimer) / 6) * 0.38 : 1.0;
        const fadeAlpha = s.hypeBubbleTimer < 12 ? s.hypeBubbleTimer / 12 : 1.0;
        ctx.save();
        ctx.globalAlpha = fadeAlpha;
        ctx.translate(0, -114);
        ctx.scale(popScale, popScale);
        ctx.font = '900 13px "Barlow Condensed", sans-serif';
        const textW = Math.max(36, ctx.measureText(s.hypeBubble).width + 14);
        const bw = textW;
        const bh = 21;

        ctx.fillStyle = '#FFFBEB';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 2.2;
        this.roundRect(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 6);
        ctx.fill();
        ctx.stroke();

        // Pointer triangle
        ctx.beginPath();
        ctx.moveTo(-4, bh * 0.5 - 1);
        ctx.lineTo(0, bh * 0.5 + 6);
        ctx.lineTo(5, bh * 0.5 - 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = s.hypeBubble === 'DAMN!' ? '#DC2626' : s.hypeBubble === 'HYPE!' ? '#D97706' : '#181310';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.hypeBubble, 0, 1);
        ctx.restore();
      } else if ((mood === 'shock' || mood === 'laugh' || mood === 'celebrate') && i % 3 === 1) {
        ctx.font = '800 13px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle =
          mood === 'shock' ? '#FDE047' : mood === 'celebrate' ? '#86EFAC' : '#F472B6';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 3;
        const laughWords = ['HAHA!', 'LOOOL!', 'WHAT?!', 'AHAHA!'];
        const cue =
          mood === 'shock'
            ? 'WHOA!'
            : mood === 'celebrate'
              ? 'NICE!'
              : laughWords[i % laughWords.length];
        ctx.strokeText(cue, 0, -93);
        ctx.fillText(cue, 0, -93);
      }

      ctx.restore();
    }
  }

  private drawChaiwalaCameo(ctx: CanvasRenderingContext2D, worldTicks: number, stageId: StageId): void {
    // FightKaro-inspired background Chaiwala strolling across behind the action periodically!
    const cycle = worldTicks % 1080;
    if (cycle > 460) return;
    const progress = cycle / 460;
    const dir = (Math.floor(worldTicks / 1080) & 1) === 0 ? 1 : -1;
    const cx = dir === 1 ? -680 + progress * 1360 : 680 - progress * 1360;
    const baseY = stageId === 'kv_gate' ? -2 : stageId === 'rooftop' || stageId === 'sports' ? -10 : -24;
    const walkBob = Math.abs(Math.sin(worldTicks * 0.22)) * -3.5;

    ctx.save();
    ctx.translate(cx, baseY + walkBob);
    ctx.scale(dir * 1.14, 1.14);

    // Shadow
    ctx.fillStyle = 'rgba(20, 14, 10, 0.32)';
    ctx.beginPath();
    ctx.ellipse(0, -walkBob + 2, 16, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dhoti / Kurta legs & torso
    const step = Math.sin(worldTicks * 0.22) * 5;
    ctx.fillStyle = '#F8FAFC';
    ctx.strokeStyle = '#181310';
    ctx.lineWidth = 2;
    ctx.fillRect(-6 + step * 0.5, -24, 6, 24);
    ctx.strokeRect(-6 + step * 0.5, -24, 6, 24);
    ctx.fillRect(1 - step * 0.5, -24, 6, 24);
    ctx.strokeRect(1 - step * 0.5, -24, 6, 24);

    ctx.fillStyle = '#F59E0B';
    this.roundRect(ctx, -12, -56, 24, 34, 6);
    ctx.fill();
    ctx.stroke();

    // Head + cheerful grin + side towel
    ctx.fillStyle = '#E5B692';
    ctx.beginPath();
    ctx.arc(0, -68, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1C1917';
    ctx.beginPath();
    ctx.arc(0, -71, 10.8, Math.PI, Math.PI * 2);
    ctx.fill();

    // Aluminum tea kettle held out forward with steaming wisps!
    ctx.fillStyle = '#CBD5E1';
    this.roundRect(ctx, 11, -43, 14, 13, 4);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(25, -39);
    ctx.lineTo(30, -45);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(29, -48);
    ctx.quadraticCurveTo(32 + Math.sin(worldTicks * 0.2) * 3, -55, 29, -62);
    ctx.stroke();

    // Unmirrored "Chai! Chai!" comic bubble
    ctx.scale(dir, 1);
    ctx.translate(0, -96);
    ctx.fillStyle = '#FEF3C7';
    ctx.strokeStyle = '#181310';
    ctx.lineWidth = 2;
    this.roundRect(ctx, -38, -11, 76, 21, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#B45309';
    ctx.font = '900 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CHAI! CHAI!', 0, 0);

    ctx.restore();
  }

  private drawGroundShadow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    bodyWidth: number
  ): void {
    const heightAboveGround = Math.max(0, -y);
    const scale = Math.max(0.35, 1 - heightAboveGround / 280);
    const opacity = Math.max(0.14, 0.44 * scale);

    ctx.save();
    ctx.fillStyle = `rgba(16, 11, 8, ${opacity.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, 4, bodyWidth * 0.68 * scale, 11 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawAfterimages(ctx: CanvasRenderingContext2D, engine: FightingGameEngine): void {
    const items = engine.afterimages.items;
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (!a.active) continue;
      const ratio = a.life / a.maxLife;
      ctx.save();
      ctx.globalAlpha = ratio * 0.38;
      this.drawFighterBody(
        ctx,
        a.fighterId,
        a.x,
        a.y,
        a.facing,
        a.state,
        a.stateTick,
        a.scaleX,
        a.scaleY,
        false,
        0,
        false,
        false,
        'none',
        engine.worldTicks,
        a.tint
      );
      ctx.restore();
    }
  }

  private drawFighter(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    x: number,
    y: number,
    worldTicks: number
  ): void {
    const cfg = FIGHTER_ROSTER[f.id];
    const freezeWarn = Boolean(
      cfg.periodicFreezeTicks &&
        f.freezeRemainingTicks === 0 &&
        cfg.periodicFreezeTicks - f.freezeCycleTick <= 90
    );
    const stumbleWarn = Boolean(
      cfg.periodicStumbleTicks &&
        cfg.periodicStumbleTicks - f.stumbleCycleTick <= 75
    );

    // Character spiky energy aura behind fighter during specials or Kutta turbo sprint!
    if (
      (f.id === 'kutta' && (f.state === 'sprint' || f.state === 'special')) ||
      (f.id === 'gg' && f.state === 'special') ||
      (f.id === 'teju' && f.state === 'special') ||
      (f.id === 'aloo' && f.state === 'special') ||
      (f.id === 'elu' && f.state === 'special') ||
      (f.id === 'brush' && f.state === 'special') ||
      (f.id === 'landu' && (f.state === 'special' || f.superheroTicks > 0))
    ) {
      this.drawSpikyAura(ctx, x, y, cfg.bodyHeight * 0.92, cfg.palette.accent, cfg.palette.energy, worldTicks);
    }

    // Landu's divine chant levitation rings + golden superhero halo!
    if (f.id === 'landu' && f.state === 'special') {
      ctx.save();
      ctx.translate(x, y);
      if (f.landuPhase === 'chant_levitate' || f.landuPhase === 'smoke_transform') {
        for (let r = 0; r < 3; r++) {
          const pulse = ((worldTicks * 3 + r * 26) % 78);
          ctx.globalAlpha = Math.max(0.12, 1 - pulse / 78);
          ctx.strokeStyle = r % 2 === 0 ? '#FACC15' : '#FB923C';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.ellipse(0, -24 - pulse * 1.15, 56 - r * 7, 13, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Aloo's signature FLOWEY AMBUSH golden-green ground summon aura!
    if (f.id === 'aloo' && f.state === 'special') {
      ctx.save();
      ctx.translate(x, y - 54);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 34, 58, 15, Math.sin(worldTicks * 0.22) * 0.1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.8)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 12, 46, 12, -Math.sin(worldTicks * 0.22) * 0.1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Elu's signature UFO RAY STRIKE alien beacon rings!
    if (f.id === 'elu' && f.state === 'special') {
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.82)';
      ctx.lineWidth = 2.8;
      for (let r = 0; r < 2; r++) {
        const lift = ((worldTicks * 4 + r * 28) % 64);
        ctx.globalAlpha = Math.max(0.15, 1 - lift / 64);
        ctx.beginPath();
        ctx.ellipse(0, -18 - lift * 1.4, 48 - lift * 0.25, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(163, 230, 53, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -128);
      ctx.lineTo(0, -210);
      ctx.stroke();
      ctx.restore();
    }

    // Bacchesh blue agility swoosh trail during kicks / heavy strikes / sprint
    if (
      f.id === 'bacchesh' &&
      (f.state === 'sprint' || f.state === 'heavy_punch' || f.state === 'kick')
    ) {
      this.drawBlueSpeedSwoosh(ctx, x, y - 54, f.facing, worldTicks);
    }

    // Bacchesh comic levitation spotlight halo during Funny Levitation Prank
    if (f.id === 'bacchesh' && f.prankPhase === 'levitate') {
      ctx.save();
      const grad = ctx.createRadialGradient(x, y - 54, 12, x, y - 54, 82);
      grad.addColorStop(0, 'rgba(244, 114, 182, 0.36)');
      grad.addColorStop(0.65, 'rgba(56, 189, 248, 0.18)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y - 54, 82, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this.drawFighterBody(
      ctx,
      f.id,
      x,
      y,
      f.facing,
      f.state,
      f.stateTick,
      f.scaleX,
      f.scaleY,
      f.hitFlashTicks > 0,
      f.walkCycle,
      f.crouching,
      f.exhausted,
      f.prankPhase,
      worldTicks,
      null,
      f.landuPhase,
      f.landuPhase === 'superhero_laser' || f.landuPhase === 'descend' || f.superheroTicks > 0
    );

    // Confused overhead animation: orbiting spinning golden stars + floating ? question marks!
    if (f.state === 'confused' || f.confusedTicks > 0) {
      this.drawConfusedHalo(ctx, x, y - cfg.bodyHeight - 16, worldTicks);
      this.drawStatusPillOverhead(ctx, x, y - cfg.bodyHeight - 44, 'CONFUSED?!', '#FDE047');
    }

    // Frozen solid ice crystal encasement for Elu
    if (f.state === 'frozen') {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-36, 2);
      ctx.lineTo(-42, -96);
      ctx.lineTo(-14, -138);
      ctx.lineTo(24, -134);
      ctx.lineTo(42, -88);
      ctx.lineTo(36, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glint line
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-22, -108);
      ctx.lineTo(6, -124);
      ctx.moveTo(-18, -72);
      ctx.lineTo(14, -92);
      ctx.stroke();
      ctx.restore();
    } else if (freezeWarn) {
      const blink = Math.sin(worldTicks * 0.45) > 0;
      if (blink) {
        this.drawStatusPillOverhead(ctx, x, y - cfg.bodyHeight - 24, 'FREEZE SOON!', '#38BDF8');
      }
    }

    // Pre-stumble warning indicator above Brush
    if (stumbleWarn && f.state !== 'stumble') {
      const blink = Math.sin(worldTicks * 0.45) > 0;
      if (blink) {
        this.drawStatusPillOverhead(ctx, x, y - cfg.bodyHeight - 24, 'LACES LOOSE!', '#FACC15');
      }
    }

    // Tejpav 3-combo vulnerability glowing marker
    if (cfg.comboFinisherVulnerable && f.completedCombosReceived > 0) {
      const isArmed = f.completedCombosReceived >= 3;
      const label = isArmed
        ? 'SPECIAL = INSTANT KO!'
        : `COMBO CHAIN ${f.completedCombosReceived}/3`;
      this.drawStatusPillOverhead(
        ctx,
        x,
        y - cfg.bodyHeight - 24,
        label,
        isArmed ? '#FDE047' : '#FCA5A5'
      );
    }

    // Subtle P1 / P2 triangular foot marker so players never lose track in scrambles
    ctx.save();
    ctx.fillStyle = f.slot === 0 ? '#F59E0B' : '#38BDF8';
    ctx.strokeStyle = '#181310';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x - 7, 20);
    ctx.lineTo(x + 7, 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawSpikyAura(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    height: number,
    outerColor: string,
    innerColor: string,
    worldTicks: number
  ): void {
    ctx.save();
    ctx.translate(x, y - height * 0.48);
    const spikes = 14;
    const flicker = Math.sin(worldTicks * 0.65) * 6;
    ctx.fillStyle = outerColor;
    ctx.globalAlpha = 0.34;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const ang = (i / (spikes * 2)) * Math.PI * 2 + worldTicks * 0.04;
      const isPeak = i % 2 === 0;
      const rx = (isPeak ? 54 + flicker : 34) * (1 + Math.sin(ang * 3 + worldTicks * 0.3) * 0.08);
      const ry = (isPeak ? height * 0.72 + flicker : height * 0.48);
      const px = Math.cos(ang) * rx;
      const py = Math.sin(ang) * ry;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = innerColor;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, height * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBlueSpeedSwoosh(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    facing: 1 | -1,
    worldTicks: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing, 1);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    const shift = Math.sin(worldTicks * 0.6) * 5;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(-8, (i - 1) * 14, 34 + i * 6 + shift * 0.4, Math.PI * 0.72, Math.PI * 1.28);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawConfusedHalo(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    worldTicks: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    // Dashed dizzy ring
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 32, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3 orbiting spinning stars + 2 bold question marks
    for (let i = 0; i < 3; i++) {
      const ang = worldTicks * 0.14 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(ang) * 32;
      const sy = Math.sin(ang) * 10;
      this.drawStarShape(ctx, sx, sy, 6.5, 3, '#FDE047', '#181310', worldTicks * 0.2 + i);
    }

    ctx.font = '900 20px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let q = 0; q < 2; q++) {
      const qAng = -worldTicks * 0.09 + q * Math.PI;
      const qx = Math.cos(qAng) * 38;
      const qy = -12 + Math.sin(worldTicks * 0.16 + q * 2.2) * 5;
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 4;
      ctx.strokeText('?', qx, qy);
      ctx.fillStyle = q === 0 ? '#FDE047' : '#F472B6';
      ctx.fillText('?', qx, qy);
    }
    ctx.restore();
  }

  private drawStarShape(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    outerR: number,
    innerR: number,
    fill: string,
    stroke: string,
    rot = 0
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawStatusPillOverhead(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    color: string
  ): void {
    ctx.save();
    ctx.font = '800 13px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#16110E';
    ctx.lineWidth = 4;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  private drawFighterBody(
    ctx: CanvasRenderingContext2D,
    id: FighterState['id'],
    x: number,
    y: number,
    facing: 1 | -1,
    state: AnimationState,
    stateTick: number,
    scaleX: number,
    scaleY: number,
    hitFlash: boolean,
    walkCycle: number,
    crouching: boolean,
    exhausted: boolean,
    prankPhase: PrankPhase,
    worldTicks: number,
    tintOverride: string | null,
    landuPhase: LanduPhase = 'none',
    isSuperhero = false
  ): void {
    const cfg = FIGHTER_ROSTER[id];
    const pal = cfg.palette;
    const s = cfg.visualScale * 1.28;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing * scaleX * s, scaleY * s);

    // Pose kinematics computed smoothly from state + stateTick
    const idlePhase = worldTicks * 0.13 + (id.charCodeAt(0) % 7);
    const breath = state === 'idle' ? Math.sin(idlePhase) * 2.2 : Math.sin(stateTick * 0.12) * 1.8;
    const kneeBob = state === 'idle' ? Math.sin(idlePhase) * 1.6 : 0;
    let bodyTilt = state === 'idle' ? 0.04 + Math.sin(idlePhase) * 0.015 : 0.04;
    let torsoY = -74 + breath;
    let hipY = state === 'idle' ? -47 + kneeBob * 0.7 : -47;
    let legL = state === 'idle' ? -17 : -6;
    let legR = state === 'idle' ? 17 : 7;
    let legLY = -3;
    let legRY = -3;
    let armBackAng = state === 'idle' ? -0.35 + Math.sin(idlePhase * 1.1) * 0.06 : 0.4;
    let armFrontAng = state === 'idle' ? 0.35 - Math.cos(idlePhase * 1.1) * 0.06 : 0.45;
    let frontArmReach = 0;
    let kickExtend = 0;
    let wholeRotation = 0;
    let wholeOffsetY = 0;

    if (crouching && state === 'idle') {
      torsoY += 16;
      hipY += 14;
      bodyTilt = 0.16;
    }

    switch (state) {
      case 'walk_forward':
        legL = Math.sin(walkCycle) * 16;
        legR = -legL;
        bodyTilt = 0.08;
        torsoY += Math.abs(Math.cos(walkCycle)) * -3;
        armFrontAng = -0.4 + Math.sin(walkCycle) * 0.35;
        armBackAng = 0.5 - Math.sin(walkCycle) * 0.35;
        break;
      case 'walk_backward':
        legL = Math.sin(walkCycle) * 12;
        legR = -legL;
        bodyTilt = -0.06;
        armFrontAng = -0.6;
        break;
      case 'sprint':
        legL = Math.sin(walkCycle * 1.35) * 24;
        legR = -legL;
        bodyTilt = 0.24;
        torsoY += 4 + Math.abs(Math.cos(walkCycle * 1.35)) * -5;
        armFrontAng = -0.8 + Math.sin(walkCycle * 1.35) * 0.8;
        armBackAng = 0.7 - Math.sin(walkCycle * 1.35) * 0.8;
        break;
      case 'jump_rise':
        bodyTilt = 0.06;
        legL = -10;
        legR = 14;
        legRY = -16;
        armFrontAng = -1.2;
        armBackAng = -0.8;
        break;
      case 'jump_peak':
        legL = -6;
        legR = 8;
        legRY = -12;
        armFrontAng = -0.9;
        break;
      case 'fall':
        bodyTilt = -0.08;
        legL = 8;
        legR = -12;
        armFrontAng = -1.5;
        armBackAng = -1.1;
        break;
      case 'land':
        torsoY += 10;
        hipY += 8;
        bodyTilt = 0.14;
        break;
      case 'light_punch': {
        const atk = cfg.attacks.light_punch;
        const endActive = atk.startup + atk.active;
        if (stateTick < atk.startup) {
          const w = stateTick / Math.max(1, atk.startup);
          bodyTilt = -0.1 * w;
          frontArmReach = -8 * w;
          armFrontAng = -0.25;
        } else if (stateTick < endActive) {
          bodyTilt = 0.2;
          frontArmReach = 40;
          armFrontAng = -0.05;
        } else {
          const rec = Math.max(0, 1 - (stateTick - endActive) / Math.max(1, atk.recovery));
          bodyTilt = 0.2 * rec;
          frontArmReach = 40 * rec;
          armFrontAng = -0.05;
        }
        armBackAng = 1.05;
        break;
      }
      case 'heavy_punch': {
        const atk = cfg.attacks.heavy_punch;
        const endActive = atk.startup + atk.active;
        if (stateTick < atk.startup) {
          const w = stateTick / Math.max(1, atk.startup);
          bodyTilt = -0.26 * w;
          frontArmReach = -12 * w;
          armFrontAng = -0.35;
        } else if (stateTick < endActive) {
          bodyTilt = 0.3;
          frontArmReach = 50;
          armFrontAng = -0.1;
        } else {
          const rec = Math.max(0, 1 - (stateTick - endActive) / Math.max(1, atk.recovery));
          bodyTilt = 0.3 * rec;
          frontArmReach = 50 * rec;
          armFrontAng = -0.1;
        }
        armBackAng = 1.45;
        break;
      }
      case 'kick': {
        const atk = cfg.attacks.kick;
        const endActive = atk.startup + atk.active;
        if (stateTick < atk.startup) {
          const w = stateTick / Math.max(1, atk.startup);
          bodyTilt = -0.1 * w;
          torsoY += 5 * w;
          legRY = -12 * w;
          kickExtend = -6 * w;
        } else if (stateTick < endActive) {
          bodyTilt = -0.22;
          torsoY += 12;
          kickExtend = 54;
        } else {
          const rec = Math.max(0, 1 - (stateTick - endActive) / Math.max(1, atk.recovery));
          bodyTilt = -0.22 * rec;
          torsoY += 12 * rec;
          kickExtend = 54 * rec;
        }
        armFrontAng = -0.9;
        armBackAng = 0.9;
        break;
      }
      case 'jump_attack':
        bodyTilt = 0.24;
        kickExtend = 40;
        armFrontAng = -0.35;
        break;
      case 'block':
        bodyTilt = -0.1;
        torsoY += 5;
        armFrontAng = -1.45;
        armBackAng = -1.15;
        break;
      case 'hit_stun':
        bodyTilt = -0.28;
        torsoY -= 2;
        armFrontAng = -1.8;
        armBackAng = 1.2;
        break;
      case 'confused': {
        // Hilarious startled "WHAT ON EARTH?!" bewildered stance
        const wobble = Math.sin(worldTicks * 0.25) * 0.08;
        bodyTilt = -0.12 + wobble;
        torsoY += Math.sin(worldTicks * 0.3) * 2;
        armFrontAng = -1.65;
        armBackAng = -1.4;
        break;
      }
      case 'silly_land': {
        // Exaggerated goofy splayed-knee jazz-hands landing pose!
        const jiggle = Math.sin(stateTick * 0.7) * 0.09;
        bodyTilt = 0.1 + jiggle;
        torsoY += 15;
        hipY += 13;
        legL = -16;
        legR = 16;
        armFrontAng = -2.1;
        armBackAng = -1.9;
        break;
      }
      case 'slip':
        wholeRotation = -1.22 + Math.sin(stateTick * 0.55) * 0.18;
        wholeOffsetY = -18;
        armFrontAng = -2.2;
        armBackAng = -1.7;
        legL = 22;
        legR = 28;
        break;
      case 'stumble':
        wholeRotation = 1.38;
        wholeOffsetY = -12;
        armFrontAng = 0.4;
        break;
      case 'knockdown':
      case 'defeat':
        wholeRotation = -1.48;
        wholeOffsetY = -10;
        break;
      case 'get_up':
        wholeRotation = -1.2 * Math.max(0, 1 - stateTick / 14);
        torsoY += 12 * Math.max(0, 1 - stateTick / 14);
        break;
      case 'special':
        if (id === 'gg') {
          // GG: Raises both hands skyward focusing purple energy, then slams down as Giant G drops!
          const isCast = stateTick >= 16;
          bodyTilt = isCast ? 0.24 : -0.1;
          torsoY += isCast ? 8 : -4;
          legL = -14;
          legR = 14;
          armFrontAng = isCast ? 0.35 : -1.45;
          armBackAng = isCast ? 0.25 : -1.35;
          frontArmReach = isCast ? 36 : 10;
        } else if (id === 'bacchesh') {
          if (prankPhase === 'pose') {
            bodyTilt = -0.12 + Math.sin(stateTick * 0.5) * 0.06;
            torsoY += 6;
            legL = -10;
            legR = 10;
            armFrontAng = -2.2;
            armBackAng = 0.75;
          } else if (prankPhase === 'levitate') {
            const kickPhase = stateTick * 0.62;
            bodyTilt = Math.sin(stateTick * 0.25) * 0.18;
            legL = Math.sin(kickPhase) * 24;
            legR = Math.sin(kickPhase + Math.PI) * 24;
            legLY = -12 - Math.max(0, Math.cos(kickPhase)) * 18;
            legRY = -12 - Math.max(0, Math.cos(kickPhase + Math.PI)) * 18;
            armFrontAng = -1.9 + Math.sin(kickPhase * 0.7) * 0.45;
            armBackAng = -1.6 - Math.sin(kickPhase * 0.7) * 0.45;
          } else {
            bodyTilt = 0.14;
            torsoY += 14;
            hipY += 12;
            legL = -14;
            legR = 14;
            armFrontAng = -2.0;
            armBackAng = -1.8;
          }
        } else if (id === 'kutta') {
          // Kutta: Beast-tamer whistle crouch -> fierce forward point as Wild Dog leaps!
          const isCast = stateTick >= 16;
          bodyTilt = isCast ? 0.28 : -0.06;
          torsoY += isCast ? 6 : 2;
          frontArmReach = isCast ? 44 : 12;
          armFrontAng = isCast ? -0.08 : -1.35;
          armBackAng = isCast ? 1.25 : 0.85;
          legL = -16;
          legR = 18;
        } else if (id === 'aloo') {
          // Aloo: Raises arms high then drops into a deep floor-slam squat summoning Flowey!
          const isSlam = stateTick >= 16;
          bodyTilt = isSlam ? 0.28 : -0.12;
          torsoY += isSlam ? 18 : -6;
          hipY += isSlam ? 12 : 0;
          frontArmReach = isSlam ? 38 : 12;
          armFrontAng = isSlam ? 0.65 : -1.5;
          armBackAng = isSlam ? 0.55 : -1.3;
          legL = -16;
          legR = 16;
        } else if (id === 'elu') {
          // Elu: Crosses arms coolly then points straight to the sky calling down the UFO!
          const isCall = stateTick >= 16;
          bodyTilt = isCall ? -0.12 : 0.04;
          legL = -12;
          legR = 12;
          frontArmReach = isCall ? 14 : 6;
          armFrontAng = isCall ? -1.65 : 0.6;
          armBackAng = isCall ? -0.6 : -1.2;
        } else if (id === 'teju') {
          // Tejpav: Rapid alternating throwing-arm pitches for Upma Ball Barrage!
          const isThrow = stateTick >= 15;
          const throwWave = isThrow ? Math.sin((stateTick - 15) * 0.95) : 0;
          bodyTilt = isThrow ? 0.18 + throwWave * 0.12 : -0.12;
          frontArmReach = isThrow ? 28 + Math.max(0, throwWave) * 20 : 8;
          armFrontAng = isThrow ? -0.1 + throwWave * 0.35 : -1.1;
          armBackAng = isThrow ? 1.1 - throwWave * 0.5 : 0.8;
          legL = -14;
          legR = 15;
        } else if (id === 'landu') {
          // Landu: Floating chant levitation arms -> superhero hover & laser glare!
          if (landuPhase === 'chant_levitate' || landuPhase === 'smoke_transform') {
            bodyTilt = -0.06;
            torsoY += Math.sin(stateTick * 0.14) * 2.2;
            armFrontAng = -1.25 + Math.sin(stateTick * 0.1) * 0.12;
            armBackAng = -0.85 - Math.sin(stateTick * 0.1) * 0.12;
            frontArmReach = 10;
            legL = -8;
            legR = 10;
          } else if (landuPhase === 'superhero_laser') {
            bodyTilt = 0.14;
            armFrontAng = 0.72;
            armBackAng = -0.68;
            frontArmReach = 18;
            legL = -12;
            legR = 14;
          } else {
            bodyTilt = 0.06;
            armFrontAng = 0.35;
            armBackAng = -0.4;
          }
        } else {
          // Brush: sweeping 360-style calligraphy slash!
          bodyTilt = 0.24;
          frontArmReach = 42;
          armFrontAng = -0.12 + Math.sin(stateTick * 0.4) * 0.25;
        }
        break;
      case 'victory':
        torsoY += Math.sin(stateTick * 0.18) * -4;
        armFrontAng = -2.3;
        armBackAng = -2.0;
        break;
      default:
        if (exhausted) {
          bodyTilt = 0.2;
          torsoY += 7 + Math.sin(stateTick * 0.26) * 2.5;
        }
        break;
    }

    if (wholeRotation !== 0) {
      ctx.translate(0, wholeOffsetY);
      ctx.rotate(wholeRotation);
    }

    const fillColor = (c: string) => (hitFlash ? '#FFFFFF' : tintOverride ?? c);
    const outline = hitFlash ? '#FFFFFF' : tintOverride ?? '#181310';
    const isPrankPuffed = id === 'bacchesh' && prankPhase === 'levitate';

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // -------------------------------------------------------------
    // 1. BACK LEG & SHOE (Natural braced wide stance, tapered anatomy)
    // -------------------------------------------------------------
    const isStandingGuard = state === 'idle' || state === 'block';
    const legThickness = isPrankPuffed ? 21 : 13.5;
    const bFootX = -9 + legL;
    const bKneeX = isStandingGuard ? -16 : -7 + legL * 0.55;
    const bKneeY = (hipY + legLY) * 0.5 + (isPrankPuffed ? 2 : -1);
    this.drawLimb(
      ctx,
      -6,
      hipY + 1,
      bKneeX,
      bKneeY,
      bFootX,
      legLY,
      legThickness,
      fillColor(pal.bottom),
      outline
    );
    this.drawFighterShoe(ctx, id, bFootX, legLY + 1, fillColor(pal.shoes), outline, hitFlash || Boolean(tintOverride));

    // -------------------------------------------------------------
    // 2. LEAD / FAR ARM (Forward boxing guard — clear of head & chin!)
    // -------------------------------------------------------------
    const shoulderY = torsoY - 12;
    let bShX: number;
    let bElbowX: number;
    let bElbowY: number;
    let bHandX: number;
    let bHandY: number;
    if (isStandingGuard) {
      const gWave = Math.sin(idlePhase * 1.1) * 1.6;
      bShX = 11;
      bElbowX = 20;
      bElbowY = shoulderY + 13 + gWave;
      bHandX = 30;
      bHandY = shoulderY - 3 + gWave * 1.2;
    } else {
      bShX = 7;
      bElbowX = 8 + Math.cos(armBackAng) * 14;
      bElbowY = shoulderY + Math.sin(armBackAng) * 14;
      const bForearmAng = armBackAng > 0.2 ? -0.95 : armBackAng - 0.5;
      bHandX = bElbowX + Math.cos(bForearmAng) * 15;
      bHandY = bElbowY + Math.sin(bForearmAng) * 15;
    }
    this.drawLimb(ctx, bShX, shoulderY, bElbowX, bElbowY, bHandX, bHandY, 9.2, fillColor(pal.skinShadow), outline);
    if (!hitFlash && !tintOverride) {
      // Back upper sleeve
      ctx.strokeStyle = outline;
      ctx.lineWidth = 12.2;
      ctx.beginPath();
      ctx.moveTo(bShX, shoulderY);
      ctx.lineTo(bElbowX, bElbowY);
      ctx.stroke();
      ctx.strokeStyle = id === 'kutta' ? '#D5E0EE' : id === 'bacchesh' ? '#E2E8F0' : pal.top;
      ctx.lineWidth = 8.4;
      ctx.beginPath();
      ctx.moveTo(bShX, shoulderY);
      ctx.lineTo(bElbowX, bElbowY);
      ctx.stroke();
    }
    ctx.fillStyle = fillColor(pal.skinShadow);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(bHandX, bHandY, 5.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // -------------------------------------------------------------
    // 3. FRONT LEG, PELVIS JOIN & SHOE (Bent athletic guard knee!)
    // -------------------------------------------------------------
    const fFootX = isStandingGuard ? 19 + kickExtend : 10 + legR + kickExtend;
    const fFootY = kickExtend > 6 ? -14 : legRY;
    const fKneeX = isStandingGuard ? 22 + kickExtend * 0.45 : 8 + (legR + kickExtend) * 0.55;
    const fKneeY = kickExtend > 6 ? -20 : (hipY + fFootY) * 0.5 - 1.5;
    this.drawLimb(ctx, 6, hipY + 1, fKneeX, fKneeY, fFootX, fFootY, isPrankPuffed ? 22 : 14, fillColor(pal.bottom), outline);

    // Sculpted pelvis/hip bridge joining thighs seamlessly to torso waist
    ctx.fillStyle = fillColor(pal.bottom);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4;
    this.roundRect(ctx, -14, hipY - 5, 28, 12, 5);
    ctx.fill();
    ctx.stroke();

    // GG & Elu signature black cargo pant side pockets!
    if ((id === 'gg' || id === 'elu') && !hitFlash && !tintOverride) {
      ctx.fillStyle = id === 'elu' ? '#1E1E24' : '#1E1E22';
      ctx.strokeStyle = '#0F0F12';
      ctx.lineWidth = 1.6;
      this.roundRect(ctx, fKneeX - 5, fKneeY - 12, 10, 12, 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(fKneeX - 5, fKneeY - 8);
      ctx.lineTo(fKneeX + 5, fKneeY - 8);
      ctx.stroke();
    }

    // Bacchesh's COMICAL PUFFED-UP OVERSIZED TROUSERS + BRIGHT PINK POLKA-DOT SHORTS & BELT OVER THEM!
    // (100% fully covered, pure cartoon comedy during Funny Levitation Prank!)
    if (isPrankPuffed && !hitFlash && !tintOverride) {
      ctx.save();
      const puffPulse = 1 + Math.sin(stateTick * 0.45) * 0.08;
      ctx.translate(0, hipY + 6);
      ctx.scale(puffPulse, puffPulse);

      // Comically huge puffy white trouser bloom underneath (fully covering legs/hips)
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(-10, 12, 18, 17, -0.2, 0, Math.PI * 2);
      ctx.ellipse(10, 12, 18, 17, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Oversized bright pink polka-dot shorts visibly worn OVER the puffed-up trousers!
      ctx.fillStyle = '#EC4899';
      ctx.strokeStyle = '#831843';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-25, -10);
      ctx.lineTo(25, -10);
      ctx.quadraticCurveTo(32, 6, 26, 20);
      ctx.lineTo(4, 20);
      ctx.lineTo(0, 11);
      ctx.lineTo(-4, 20);
      ctx.lineTo(-26, 20);
      ctx.quadraticCurveTo(-32, 6, -25, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crisp bright white polka dots on the oversized pink shorts!
      ctx.fillStyle = '#FFF1F2';
      const dots: Array<[number, number, number]> = [
        [-17, 2, 4.2],
        [-7, 11, 3.8],
        [4, 3, 4.4],
        [17, 11, 4.0],
        [19, -1, 3.4],
        [-18, 14, 3.2],
      ];
      for (let d = 0; d < dots.length; d++) {
        ctx.beginPath();
        ctx.arc(dots[d][0], dots[d][1], dots[d][2], 0, Math.PI * 2);
        ctx.fill();
      }

      // Ridiculous oversized bright pink polka-dot waistband belt with giant gold buckle!
      ctx.fillStyle = '#F43F9E';
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 2.2;
      this.roundRect(ctx, -26, -13, 52, 8.5, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-16, -8.8, 2.2, 0, Math.PI * 2);
      ctx.arc(-8, -8.8, 2.2, 0, Math.PI * 2);
      ctx.arc(10, -8.8, 2.2, 0, Math.PI * 2);
      ctx.arc(18, -8.8, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Chunky yellow comedy belt buckle
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 2;
      this.roundRect(ctx, -6, -14.5, 12, 11, 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    this.drawFighterShoe(ctx, id, fFootX, fFootY + 1, fillColor(pal.shoes), outline, hitFlash || Boolean(tintOverride));

    // -------------------------------------------------------------
    // 4. TORSO & FAITHFUL CHARACTER SIGNATURE OUTFIT
    // -------------------------------------------------------------
    ctx.save();
    ctx.translate(0, hipY);
    ctx.rotate(bodyTilt);

    const torsoTop = torsoY - hipY - 22;

    // Landu Superhero Crimson & Gold Flowing Cape (behind torso when transformed!)
    if (id === 'landu' && isSuperhero && !hitFlash && !tintOverride) {
      const waveA = Math.sin(worldTicks * 0.24) * 8;
      const waveB = Math.cos(worldTicks * 0.19) * 6;
      ctx.save();
      ctx.fillStyle = '#B91C1C';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-12, torsoTop + 4);
      ctx.quadraticCurveTo(-36 + waveA * 0.4, torsoTop + 34, -48 + waveA, torsoTop + 82 + waveB);
      ctx.lineTo(-18 + waveA * 0.5, torsoTop + 76);
      ctx.lineTo(-4, torsoTop + 56);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gold Boss collar flares
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-15, torsoTop + 3);
      ctx.lineTo(-24, torsoTop - 10);
      ctx.lineTo(-6, torsoTop);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = fillColor(pal.top);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.8;
    this.traceTorsoPath(ctx, torsoTop);
    ctx.fill();

    if (!hitFlash && !tintOverride) {
      // Clip interior outfit patterns cleanly inside sculpted athletic torso silhouette
      ctx.save();
      this.traceTorsoPath(ctx, torsoTop);
      ctx.clip();

      if (id === 'gg') {
        // GG's dusty maroon "Yes!" crewneck tee with crisp splatter flecks
        ctx.fillStyle = 'rgba(255, 232, 240, 0.34)';
        ctx.beginPath();
        ctx.arc(-8, torsoTop + 31, 2.8, 0, Math.PI * 2);
        ctx.arc(10, torsoTop + 17, 2.2, 0, Math.PI * 2);
        ctx.arc(5, torsoTop + 34, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(2, torsoTop + 26);
        ctx.scale(facing, 1);
        ctx.font = '900 13px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(255, 224, 235, 0.35)';
        ctx.lineWidth = 1.6;
        ctx.strokeText('Yes!', 0, 0);
        ctx.fillStyle = '#181014';
        ctx.fillText('Yes!', 0, 0);
        ctx.restore();
        // Dark crewneck collar trim
        ctx.strokeStyle = '#581D2B';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(2, torsoTop + 1, 8, 0.15, Math.PI - 0.15);
        ctx.stroke();
      } else if (id === 'bacchesh') {
        // Bacchesh's crisp BLACK-AND-WHITE VERTICAL STRIPED COLLARED SHIRT!
        ctx.fillStyle = '#18181B';
        const stripeXs = [-14, -6, 2, 10];
        for (let st = 0; st < stripeXs.length; st++) {
          ctx.fillRect(stripeXs[st], torsoTop, 4.2, 48);
        }
        // Crisp white open shirt collar
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-8, torsoTop);
        ctx.lineTo(1, torsoTop + 11);
        ctx.lineTo(10, torsoTop);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (id === 'kutta') {
        // Kutta's LIGHT BLUE-AND-WHITE PLAID COLLARED BUTTON-UP SHIRT!
        ctx.fillStyle = '#B8CBE0';
        for (let gx = -16; gx <= 16; gx += 8) {
          ctx.fillRect(gx, torsoTop, 3.2, 48);
        }
        ctx.fillStyle = 'rgba(147, 176, 212, 0.55)';
        for (let gy = torsoTop + 6; gy <= torsoTop + 44; gy += 9) {
          ctx.fillRect(-18, gy, 36, 3.2);
        }
        // Center button placket & left chest pocket
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(2, torsoTop + 6);
        ctx.lineTo(2, torsoTop + 46);
        ctx.stroke();
        ctx.fillStyle = '#DCE6F2';
        ctx.strokeStyle = '#475569';
        ctx.fillRect(5, torsoTop + 14, 9, 9);
        ctx.strokeRect(5, torsoTop + 14, 9, 9);
        // Open shirt collar
        ctx.fillStyle = '#F1F5F9';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-8, torsoTop);
        ctx.lineTo(2, torsoTop + 10);
        ctx.lineTo(11, torsoTop);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (id === 'teju') {
        // Varsity jacket gold lapel, center zip & hem trim
        ctx.fillStyle = '#FBBF24';
        ctx.fillRect(-3, torsoTop, 6, 46);
        ctx.fillRect(-17, torsoTop + 39, 34, 6);
        ctx.save();
        ctx.translate(9, torsoTop + 20);
        ctx.scale(facing, 1);
        ctx.fillStyle = '#FEF08A';
        ctx.font = '900 10px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('T', 0, 0);
        ctx.restore();
      } else if (id === 'brush') {
        // Art apron bib & vibrant paint smudges
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(-10, torsoTop + 10, 20, 34);
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(-10, torsoTop + 10, 20, 34);
        ctx.fillStyle = '#EC4899';
        ctx.beginPath();
        ctx.arc(-3, torsoTop + 26, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(5, torsoTop + 32, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (id === 'aloo') {
        // Aloo's sky-blue printed traditional kurta: subtle white sparkle dots, mandarin collar & front button placket!
        ctx.fillStyle = 'rgba(240, 249, 255, 0.55)';
        const weaveDots: Array<[number, number]> = [
          [-10, 10], [-2, 15], [8, 12], [-12, 23], [0, 26], [11, 24], [-8, 36], [5, 38],
        ];
        for (let wd = 0; wd < weaveDots.length; wd++) {
          ctx.beginPath();
          ctx.arc(weaveDots[wd][0], torsoTop + weaveDots[wd][1], 1.25, 0, Math.PI * 2);
          ctx.fill();
        }
        // Center button placket & 3 tiny kurta buttons
        ctx.strokeStyle = '#0284C7';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(2, torsoTop + 5);
        ctx.lineTo(2, torsoTop + 26);
        ctx.stroke();
        ctx.fillStyle = '#E0F2FE';
        for (let b = 0; b < 3; b++) {
          ctx.beginPath();
          ctx.arc(2, torsoTop + 10 + b * 6, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
        // Mandarin stand collar
        ctx.fillStyle = '#38BDF8';
        ctx.strokeStyle = '#0369A1';
        ctx.lineWidth = 1.6;
        ctx.fillRect(-7, torsoTop - 1, 16, 6);
        ctx.strokeRect(-7, torsoTop - 1, 16, 6);
      } else if (id === 'elu') {
        // Elu's iconic black pullover "GAP" hoodie: white drawstrings, bold grey-white "GAP" lettering, kangaroo pocket!
        ctx.fillStyle = '#27272E';
        ctx.strokeStyle = '#0B0B0E';
        ctx.lineWidth = 1.5;
        this.roundRect(ctx, -11, torsoTop + 31, 22, 12, 3);
        ctx.fill();
        ctx.stroke();

        // Crisp white hood drawstrings
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-2, torsoTop + 3);
        ctx.lineTo(-3, torsoTop + 15);
        ctx.moveTo(5, torsoTop + 3);
        ctx.lineTo(6, torsoTop + 15);
        ctx.stroke();

        // Bold "GAP" chest lettering (un-mirrored so it reads cleanly facing left or right)
        ctx.save();
        ctx.translate(2, torsoTop + 25);
        ctx.scale(facing, 1);
        ctx.font = '900 12px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#D4D4D8';
        ctx.fillText('GAP', 0, 0);
        ctx.restore();
      } else if (id === 'landu') {
        // Landu's normal crisp white formal shirt + chest pocket with blue & red pens + Superhero 'L' crest!
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(2, torsoTop + 6);
        ctx.lineTo(2, torsoTop + 46);
        ctx.stroke();
        // Shirt collar
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-9, torsoTop);
        ctx.lineTo(2, torsoTop + 11);
        ctx.lineTo(12, torsoTop);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Left chest pocket + signature blue & red pens
        ctx.fillStyle = '#E2E8F0';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.2;
        ctx.fillRect(6, torsoTop + 15, 10, 10);
        ctx.strokeRect(6, torsoTop + 15, 10, 10);
        ctx.fillStyle = '#2563EB';
        ctx.fillRect(8, torsoTop + 9, 2.3, 8);
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(12, torsoTop + 9, 2.3, 8);
        // Superhero golden emblem appears once smoke cloud transforms him!
        if (isSuperhero) {
          ctx.save();
          ctx.fillStyle = '#DC2626';
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-9, torsoTop + 16);
          ctx.lineTo(5, torsoTop + 16);
          ctx.lineTo(3, torsoTop + 29);
          ctx.lineTo(-2, torsoTop + 34);
          ctx.lineTo(-7, torsoTop + 29);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.translate(-2, torsoTop + 27);
          ctx.scale(facing, 1);
          ctx.fillStyle = '#FEF08A';
          ctx.font = '900 10px "Barlow Condensed", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('L', 0, 0);
          ctx.restore();
        }
      }
      ctx.restore();
    }
    // Crisp 2D cel-shaded highlight & shadow volume on torso
    if (!hitFlash && !tintOverride) {
      ctx.save();
      this.traceTorsoPath(ctx, torsoTop);
      ctx.clip();
      const grad = ctx.createLinearGradient(-20, torsoTop, 20, torsoTop + 46);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.22)');
      grad.addColorStop(0.38, 'rgba(255, 255, 255, 0.06)');
      grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.18)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
      ctx.fillStyle = grad;
      ctx.fillRect(-22, torsoTop - 4, 44, 54);
      ctx.restore();
    }
    // Re-stroke crisp outer ink contour over clipped torso details
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.8;
    this.traceTorsoPath(ctx, torsoTop);
    ctx.stroke();

    // Aloo's flowing knee-length sky-blue kurta skirt flaps (side-slit over white pajama!)
    if (id === 'aloo') {
      ctx.save();
      const sway = Math.sin(walkCycle) * (state === 'walk_forward' || state === 'sprint' ? 4.5 : 0);
      ctx.fillStyle = fillColor('#7DD3FC');
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.4;
      // Back flap
      ctx.beginPath();
      ctx.moveTo(-16, torsoTop + 38);
      ctx.lineTo(-22 - sway * 0.5, torsoTop + 62);
      ctx.lineTo(-2, torsoTop + 62);
      ctx.lineTo(-3, torsoTop + 42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Front flap
      ctx.beginPath();
      ctx.moveTo(-2, torsoTop + 40);
      ctx.lineTo(16, torsoTop + 38);
      ctx.lineTo(21 + sway * 0.6, torsoTop + 63);
      ctx.lineTo(-1, torsoTop + 63);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Elu's draped black pullover hood bunched behind the collar
    if (id === 'elu') {
      ctx.save();
      ctx.fillStyle = fillColor('#1E1E24');
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(-8, torsoTop + 2, 11, 6, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // -------------------------------------------------------------
    // 5. 2D ANIME-BRAWLER HEAD, JAWLINE, HAIR & SIGNATURE LIKENESS
    // -------------------------------------------------------------
    const headY = torsoY - hipY - 37;
    // Neck with crisp chin cast shadow
    ctx.fillStyle = fillColor(pal.skin);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.0;
    this.roundRect(ctx, -5, torsoTop - 9, 10, 12, 3);
    ctx.fill();
    ctx.stroke();
    if (!hitFlash && !tintOverride) {
      ctx.fillStyle = pal.skinShadow;
      ctx.beginPath();
      ctx.moveTo(-4.5, torsoTop - 9);
      ctx.lineTo(4.5, torsoTop - 9);
      ctx.lineTo(4.5, torsoTop - 3);
      ctx.closePath();
      ctx.fill();
    }

    // Sculpted 3/4 anime-brawler jawline & head silhouette (facing +X!)
    ctx.fillStyle = fillColor(pal.skin);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-11, headY + 4);
    ctx.quadraticCurveTo(-14, headY - 12, 0, headY - 16);
    ctx.quadraticCurveTo(13, headY - 15, 14, headY - 2);
    ctx.lineTo(15.2, headY + 3);
    ctx.lineTo(13.2, headY + 6.5);
    ctx.quadraticCurveTo(12, headY + 13, 6.5, headY + 15.5);
    ctx.quadraticCurveTo(-2, headY + 15, -8.5, headY + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle cheek cel shadow along back jaw
    if (!hitFlash && !tintOverride) {
      ctx.fillStyle = pal.skinShadow;
      ctx.beginPath();
      ctx.ellipse(-6.5, headY + 5, 4, 7.5, -0.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // Back ear with inner lobe tick
    ctx.fillStyle = fillColor(pal.skin);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.ellipse(-9.5, headY + 2, 3.3, 4.6, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tailored 2D hairstyle per friend & original fighter!
    ctx.fillStyle = fillColor(pal.hair);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    if (id === 'gg') {
      ctx.moveTo(-13, headY + 1);
      ctx.lineTo(-16, headY - 8);
      ctx.quadraticCurveTo(-16, headY - 20, -3, headY - 22);
      ctx.lineTo(2, headY - 24);
      ctx.quadraticCurveTo(12, headY - 22, 17, headY - 13);
      ctx.lineTo(19, headY - 8);
      ctx.lineTo(13, headY - 7);
      ctx.lineTo(8, headY - 11);
      ctx.lineTo(3, headY - 6);
      ctx.lineTo(-2, headY - 11);
      ctx.lineTo(-8, headY - 6);
      ctx.lineTo(-13, headY + 1);
    } else if (id === 'bacchesh') {
      ctx.moveTo(-12, headY - 1);
      ctx.quadraticCurveTo(-15, headY - 16, -3, headY - 20);
      ctx.lineTo(2, headY - 22);
      ctx.quadraticCurveTo(12, headY - 20, 17, headY - 12);
      ctx.lineTo(15, headY - 8);
      ctx.quadraticCurveTo(7, headY - 12, -4, headY - 10);
      ctx.lineTo(-9, headY - 6);
      ctx.lineTo(-12, headY - 1);
    } else if (id === 'kutta') {
      ctx.moveTo(-14, headY + 2);
      ctx.lineTo(-16, headY - 8);
      ctx.quadraticCurveTo(-16, headY - 21, -2, headY - 23);
      ctx.quadraticCurveTo(11, headY - 22, 18, headY - 12);
      ctx.lineTo(15, headY - 6);
      ctx.lineTo(9, headY - 10);
      ctx.lineTo(4, headY - 5);
      ctx.lineTo(-2, headY - 10);
      ctx.lineTo(-8, headY - 5);
      ctx.lineTo(-14, headY + 2);
    } else if (id === 'aloo') {
      ctx.moveTo(-13, headY + 1);
      ctx.lineTo(-15, headY - 9);
      ctx.quadraticCurveTo(-15, headY - 21, -1, headY - 23);
      ctx.quadraticCurveTo(12, headY - 22, 17, headY - 12);
      ctx.lineTo(14, headY - 7);
      ctx.lineTo(8, headY - 11);
      ctx.lineTo(2, headY - 6);
      ctx.lineTo(-5, headY - 10);
      ctx.lineTo(-10, headY - 6);
      ctx.lineTo(-13, headY + 1);
    } else if (id === 'elu') {
      // Elu: Clean thick dark wavy top with tapered sides
      ctx.moveTo(-13, headY);
      ctx.lineTo(-15, headY - 8);
      ctx.quadraticCurveTo(-14, headY - 20, -1, headY - 22);
      ctx.quadraticCurveTo(11, headY - 21, 16, headY - 11);
      ctx.lineTo(13, headY - 7);
      ctx.lineTo(7, headY - 10);
      ctx.lineTo(1, headY - 6);
      ctx.lineTo(-5, headY - 9);
      ctx.lineTo(-10, headY - 5);
      ctx.lineTo(-13, headY);
    } else if (id === 'landu') {
      // Landu: Neatly side-parted short black hair matching his photo
      ctx.moveTo(-13, headY - 1);
      ctx.lineTo(-15, headY - 9);
      ctx.quadraticCurveTo(-14, headY - 21, 0, headY - 22);
      ctx.quadraticCurveTo(13, headY - 21, 16, headY - 11);
      ctx.lineTo(13, headY - 8);
      ctx.quadraticCurveTo(5, headY - 13, -7, headY - 10);
      ctx.lineTo(-11, headY - 5);
      ctx.lineTo(-13, headY - 1);
    } else {
      ctx.moveTo(-14, headY - 3);
      ctx.quadraticCurveTo(-10, headY - 21, 5, headY - 20);
      ctx.quadraticCurveTo(16, headY - 17, 16, headY - 6);
      ctx.lineTo(-14, headY - 3);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hair highlight shine arc for crisp 2D cel polish
    if (!hitFlash && !tintOverride) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(1, headY - 11, 9, Math.PI * 1.15, Math.PI * 1.65);
      ctx.stroke();
    }

    if (!hitFlash && !tintOverride) {
      const isShocked = state === 'confused';
      const isWincing = state === 'hit_stun' || state === 'slip' || state === 'defeat' || state === 'knockdown';
      const isFierce = state === 'special' || state === 'heavy_punch' || state === 'sprint';
      const isPrankWink = id === 'bacchesh' && (prankPhase === 'pose' || prankPhase === 'levitate' || state === 'silly_land');
      const isBlinking = !isWincing && !isShocked && !isFierce && !isPrankWink && (worldTicks + id.charCodeAt(0) * 19) % 190 >= 185;

      // Expressive eyebrow
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = id === 'kutta' ? 2.4 : 1.9;
      ctx.beginPath();
      if (isShocked) {
        ctx.moveTo(4, headY - 8);
        ctx.quadraticCurveTo(8.5, headY - 12, 13, headY - 8);
      } else if (isFierce && !isPrankWink) {
        ctx.moveTo(4, headY - 7.5);
        ctx.lineTo(13, headY - 4.5);
      } else {
        ctx.moveTo(4, headY - 6.5);
        ctx.lineTo(13, headY - 7);
      }
      ctx.stroke();

      // Anime eye with sharp upper lash & sparkle (or glowing laser eyes for Superhero Landu!)
      if (id === 'landu' && landuPhase === 'superhero_laser') {
        ctx.fillStyle = '#FEF08A';
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(9, headY - 1.5, 4.2, 3.0, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (isWincing) {
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(5, headY - 3.5);
        ctx.lineTo(11, headY + 1);
        ctx.moveTo(11, headY - 3.5);
        ctx.lineTo(5, headY + 1);
        ctx.stroke();
      } else if (isBlinking) {
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(5.5, headY - 1.5);
        ctx.lineTo(12.5, headY - 1.5);
        ctx.stroke();
      } else if (isShocked) {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(9, headY - 1.5, 4.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#181310';
        ctx.beginPath();
        ctx.arc(9.5, headY - 1.5, 1.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (isPrankWink) {
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(9, headY - 0.5, 3.4, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(9, headY - 1.5, 3.1, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(5.5, headY - 3.5);
        ctx.quadraticCurveTo(9, headY - 4.8, 12.2, headY - 2.8);
        ctx.stroke();
        ctx.fillStyle = '#181310';
        ctx.beginPath();
        ctx.arc(9.6, headY - 1.5, 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(10.1, headY - 2.3, 0.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glasses matching their real look!
      if (id === 'gg') {
        ctx.fillStyle = state === 'special' ? 'rgba(192, 132, 252, 0.45)' : 'rgba(255, 255, 255, 0.22)';
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.1;
        ctx.fillRect(3.5, headY - 5, 11.5, 6);
        ctx.strokeRect(3.5, headY - 5, 11.5, 6);
        ctx.beginPath();
        ctx.moveTo(-4, headY - 3);
        ctx.lineTo(3.5, headY - 3);
        ctx.stroke();
      } else if (id === 'kutta') {
        ctx.fillStyle = state === 'special' ? 'rgba(192, 132, 252, 0.35)' : 'rgba(241, 245, 249, 0.24)';
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.9;
        ctx.fillRect(3.5, headY - 5, 11.5, 6);
        ctx.strokeRect(3.5, headY - 5, 11.5, 6);
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 0.9;
        ctx.strokeRect(3.5, headY - 5, 11.5, 6);
        ctx.beginPath();
        ctx.moveTo(-4, headY - 3);
        ctx.lineTo(3.5, headY - 3);
        ctx.stroke();
      } else if (id === 'teju') {
        ctx.fillStyle = '#18181B';
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 1.6;
        ctx.fillRect(3, headY - 5, 12.5, 5.5);
        ctx.strokeRect(3, headY - 5, 12.5, 5.5);
      }

      // Subtle teen mustache detail matching Elu, Kutta & Landu's photos
      if (id === 'elu' || id === 'kutta' || id === 'landu') {
        ctx.strokeStyle = 'rgba(24, 19, 16, 0.45)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(6.5, headY + 5.2);
        ctx.lineTo(12, headY + 5.6);
        ctx.stroke();
      }

      // Mouth / expressions
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 1.7;
      if (isShocked || state === 'hit_stun' || state === 'slip') {
        ctx.fillStyle = '#7F1D1D';
        ctx.beginPath();
        ctx.ellipse(8.5, headY + 8.5, 3.0, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (id === 'bacchesh' || state === 'victory' || state === 'silly_land') {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(8.5, headY + 6.8, 4.4, 0.05, Math.PI - 0.05);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (isFierce) {
        ctx.beginPath();
        ctx.moveTo(5, headY + 9);
        ctx.quadraticCurveTo(8.5, headY + 6.5, 12.2, headY + 9);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(5.5, headY + 8.5);
        ctx.quadraticCurveTo(9, headY + 9.8, 12.2, headY + 7.6);
        ctx.stroke();
      }
    }

    // -------------------------------------------------------------
    // 6. FRONT / REAR ARM (Cocked Boxer Guard -> Dynamic Strikes!)
    // -------------------------------------------------------------
    const fShY = torsoY - hipY - 13;
    let fShX = 6;
    let fElbowX: number;
    let fElbowY: number;
    let fHandX: number;
    let fHandY: number;

    if (frontArmReach > 8) {
      fElbowX = 10 + frontArmReach * 0.48;
      fElbowY = fShY + 3;
      fHandX = 14 + frontArmReach;
      fHandY = fShY + Math.sin(armFrontAng) * 10;
    } else if (state === 'block') {
      fElbowX = 14;
      fElbowY = fShY + 12;
      fHandX = 17;
      fHandY = fShY - 10;
    } else if (state === 'confused') {
      // Hands up in bewildered "what?!" shrug
      fElbowX = 12;
      fElbowY = fShY + 6;
      fHandX = 20;
      fHandY = fShY - 12 + Math.sin(worldTicks * 0.35) * 3;
    } else if (state === 'victory' || state === 'silly_land' || (id === 'bacchesh' && prankPhase === 'pose')) {
      fElbowX = 15;
      fElbowY = fShY - 12;
      fHandX = 20;
      fHandY = fShY - 30;
    } else if (id === 'bacchesh' && prankPhase === 'levitate') {
      // Flailing balancing arms during comical midair prank!
      const wave = Math.sin(stateTick * 0.55) * 12;
      fElbowX = 16;
      fElbowY = fShY - 4 + wave * 0.4;
      fHandX = 26;
      fHandY = fShY - 18 + wave;
    } else {
      // Cocked athletic rear guard at shoulder/chest!
      const guardBobY = Math.sin(idlePhase) * 1.8;
      const guardBobX = Math.cos(idlePhase) * 1.4;
      fShX = -9;
      fElbowX = -12 + guardBobX * 0.4;
      fElbowY = fShY + 17 + guardBobY * 0.5;
      fHandX = 9 + guardBobX;
      fHandY = fShY + 2 + guardBobY;
    }

    // Arm + rolled-up sleeve styling!
    this.drawLimb(ctx, fShX, fShY, fElbowX, fElbowY, fHandX, fHandY, 9.6, fillColor(pal.skin), outline);
    if (!hitFlash && !tintOverride) {
      // Rolled-up 3/4 sleeve on upper arm
      ctx.strokeStyle = outline;
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.moveTo(fShX, fShY);
      ctx.lineTo(fElbowX, fElbowY);
      ctx.stroke();

      ctx.strokeStyle = pal.top;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(fShX, fShY);
      ctx.lineTo(fElbowX, fElbowY);
      ctx.stroke();

      // Stripe detail on Bacchesh's rolled sleeve & plaid tick on Kutta's sleeve
      if (id === 'bacchesh') {
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(fShX, fShY);
        ctx.lineTo(fElbowX, fElbowY);
        ctx.stroke();
      } else if (id === 'kutta') {
        ctx.strokeStyle = '#93B0D4';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(fShX, fShY);
        ctx.lineTo(fElbowX, fElbowY);
        ctx.stroke();
      }
    }

    // Fist / Hand (enlarged comic pop + smear motion arcs during punches!)
    const isPunchActive =
      (state === 'light_punch' || state === 'heavy_punch') &&
      stateTick >= cfg.attacks[state].startup &&
      stateTick < cfg.attacks[state].startup + cfg.attacks[state].active;
    const fistR = isPunchActive ? (state === 'heavy_punch' ? 10.5 : 8.6) : 6.2;

    if (isPunchActive && !hitFlash && !tintOverride) {
      // Punch smear crescent & speed streaks
      ctx.save();
      ctx.strokeStyle = state === 'heavy_punch' ? '#FBBF24' : '#FFFFFF';
      ctx.lineWidth = state === 'heavy_punch' ? 4.5 : 3;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.arc(fHandX - 10, fHandY, state === 'heavy_punch' ? 22 : 16, -0.85, 0.85);
      ctx.stroke();
      ctx.strokeStyle = pal.energy;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(fHandX - 28, fHandY - 5);
      ctx.lineTo(fHandX - 8, fHandY - 5);
      ctx.moveTo(fHandX - 24, fHandY + 5);
      ctx.lineTo(fHandX - 6, fHandY + 5);
      ctx.stroke();
      ctx.restore();
    }

    if (
      (state === 'kick' || state === 'jump_attack') &&
      stateTick >= cfg.attacks[state].startup &&
      stateTick < cfg.attacks[state].startup + cfg.attacks[state].active &&
      !hitFlash &&
      !tintOverride
    ) {
      // Crisp floor/air kick sweep motion arc!
      ctx.save();
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 3.5;
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.arc(fFootX - 8, fFootY - hipY - 4, 24, -0.65, 0.75);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = fillColor(pal.skin);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(fHandX, fHandY, fistR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Articulated thumb curl on fighting fist
    if (!hitFlash && !tintOverride) {
      ctx.beginPath();
      ctx.arc(fHandX - 1.8, fHandY - fistR * 0.5, fistR * 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Glowing translucent energy guard barrier when blocking!
    if (state === 'block' && !hitFlash && !tintOverride) {
      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(24, fShY + 6, 10, 34, 0.08, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (!hitFlash && !tintOverride) {
      // GG & Bacchesh signature BLACK WRISTWATCH!
      if (id === 'gg' || id === 'bacchesh') {
        ctx.fillStyle = '#18181B';
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.4;
        ctx.fillRect(fHandX - 9, fHandY - 4, 5.5, 8);
        ctx.strokeRect(fHandX - 9, fHandY - 4, 5.5, 8);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(fHandX - 7.5, fHandY - 2, 2.5, 4);
      }

      // Kutta glowing PURPLE ENERGY HAND during Sprint Limit / Special / Heavy!
      if (id === 'kutta' && (state === 'special' || state === 'heavy_punch' || state === 'sprint')) {
        ctx.fillStyle = 'rgba(192, 132, 252, 0.58)';
        ctx.beginPath();
        ctx.arc(fHandX + 2, fHandY, 12 + Math.sin(worldTicks * 0.6) * 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Brush's giant calligraphy brush!
      if (id === 'brush') {
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(fHandX - 10, fHandY + 12);
        ctx.lineTo(fHandX + 26, fHandY - 18);
        ctx.stroke();
        ctx.fillStyle = '#4F46E5';
        ctx.beginPath();
        ctx.ellipse(fHandX + 30, fHandY - 22, 9, 5, -0.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // GG Bada Wala G hand-seal energy blast flare!
      if (id === 'gg' && state === 'special') {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.62)';
        ctx.beginPath();
        ctx.arc(fHandX + 8, fHandY, 18 + Math.sin(stateTick * 0.6) * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(245, 208, 254, 0.78)';
        ctx.beginPath();
        ctx.arc(fHandX + 8, fHandY, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore(); // Torso transform
    ctx.restore(); // Fighter transform
  }

  private traceTorsoPath(ctx: CanvasRenderingContext2D, torsoTop: number): void {
    ctx.beginPath();
    ctx.moveTo(-12, torsoTop);
    ctx.quadraticCurveTo(0, torsoTop - 3, 12, torsoTop);
    ctx.quadraticCurveTo(21, torsoTop + 3, 20, torsoTop + 13);
    ctx.lineTo(15, torsoTop + 42);
    ctx.quadraticCurveTo(14, torsoTop + 47, 8, torsoTop + 47);
    ctx.lineTo(-9, torsoTop + 47);
    ctx.quadraticCurveTo(-15, torsoTop + 47, -15, torsoTop + 42);
    ctx.lineTo(-20, torsoTop + 13);
    ctx.quadraticCurveTo(-21, torsoTop + 3, -12, torsoTop);
    ctx.closePath();
  }

  private drawTaperedSegment(
    ctx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) {
      ctx.beginPath();
      ctx.arc(x0, y0, Math.max(r0, r1), 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const nx = -dy / len;
    const ny = dx / len;
    const baseAng = Math.atan2(dy, dx);

    ctx.beginPath();
    ctx.arc(x0, y0, r0, baseAng + Math.PI * 0.5, baseAng + Math.PI * 1.5);
    ctx.lineTo(x1 - nx * r1, y1 - ny * r1);
    ctx.arc(x1, y1, r1, baseAng - Math.PI * 0.5, baseAng + Math.PI * 0.5);
    ctx.closePath();
    ctx.fill();
  }

  private drawLimb(
    ctx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    color: string,
    outline: string
  ): void {
    const r0 = thickness * 0.6;
    const r1 = thickness * 0.48;
    const r2 = thickness * 0.36;
    const border = 2.3;

    // Pass 1: Continuous comic ink outline across both limb segments (zero joint seam!)
    ctx.fillStyle = outline;
    this.drawTaperedSegment(ctx, x0, y0, r0 + border, x1, y1, r1 + border);
    this.drawTaperedSegment(ctx, x1, y1, r1 + border, x2, y2, r2 + border);

    // Pass 2: Anatomical tapered interior fill
    ctx.fillStyle = color;
    this.drawTaperedSegment(ctx, x0, y0, r0, x1, y1, r1);
    this.drawTaperedSegment(ctx, x1, y1, r1, x2, y2, r2);
  }

  private drawFighterShoe(
    ctx: CanvasRenderingContext2D,
    id: FighterState['id'],
    x: number,
    y: number,
    color: string,
    outline: string,
    isTinted: boolean
  ): void {
    ctx.fillStyle = color;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4;
    this.roundRect(ctx, x - 7, y - 6, 20, 10, 4);
    ctx.fill();
    ctx.stroke();

    if (!isTinted) {
      if (id === 'gg' || id === 'bacchesh') {
        // Signature black-and-white sneakers (crisp white sole & toe stripe!)
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(x - 6, y + 1, 18, 3);
        ctx.fillRect(x + 6, y - 3, 5, 4);
      } else if (id === 'kutta') {
        // Clean white sneakers with light grey sole trim
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(x - 6, y + 1.5, 18, 2.5);
      } else if (id === 'elu') {
        // Grey-and-white athletic sneakers with dark swoosh stripe
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x - 6, y + 1.2, 18, 2.8);
        ctx.fillStyle = '#3F3F46';
        ctx.fillRect(x - 3, y - 2.8, 10, 2.2);
      } else if (id === 'aloo') {
        // Sleek black shoes with subtle gloss toe accent
        ctx.fillStyle = '#3F3F46';
        ctx.fillRect(x + 3, y - 4, 7, 2);
      } else if (id === 'brush') {
        // Untied golden shoelaces!
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 6, y - 2);
        ctx.quadraticCurveTo(x + 15, y + 4, x + 20, y + 2);
        ctx.stroke();
      }
    }
  }

  private drawProjectiles(
    ctx: CanvasRenderingContext2D,
    projectiles: Projectile[],
    alpha: number,
    worldTicks: number
  ): void {
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (!p.active) continue;
      const x = lerp(p.prevX, p.x, alpha);
      const y = lerp(p.prevY, p.y, alpha);

      if (p.kind === 'purple_g') {
        // GG's GIANT "G" falling onto the opponent + ground warning shadow!
        ctx.save();
        const heightRatio = Math.max(0.25, Math.min(1, 1 + y / 280));
        ctx.fillStyle = 'rgba(147, 51, 234, 0.34)';
        ctx.strokeStyle = '#C084FC';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(x, 0, 52 * heightRatio, 13 * heightRatio, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Vertical drop speed streaks
        ctx.strokeStyle = 'rgba(216, 180, 254, 0.52)';
        ctx.lineWidth = 2.4;
        for (let s = -1; s <= 1; s++) {
          ctx.beginPath();
          ctx.moveTo(x + s * 24, y - 34);
          ctx.lineTo(x + s * 24, y - 96);
          ctx.stroke();
        }
        ctx.restore();

        ctx.save();
        ctx.translate(x, y);
        const pulse = 1 + Math.sin(worldTicks * 0.45) * 0.06;
        ctx.scale(pulse, pulse);

        const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, p.radius * 1.9);
        glow.addColorStop(0, 'rgba(233, 213, 255, 0.95)');
        glow.addColorStop(0.5, 'rgba(147, 51, 234, 0.72)');
        glow.addColorStop(1, 'rgba(147, 51, 234, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 1.9, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#E9D5FF';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 1.05, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = '900 74px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#2E1065';
        ctx.lineWidth = 10;
        ctx.strokeText('G', 0, 4);
        ctx.fillStyle = '#F5D0FE';
        ctx.fillText('G', 0, 4);
        ctx.restore();
        continue;
      }

      ctx.save();
      ctx.translate(x, y);

      if (p.kind === 'flowey_pellet') {
        // Undertale Flowey's spinning white "Friendliness Pellet"!
        ctx.rotate(p.rotation * 1.4);
        const r = p.radius;
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.5);
        glow.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
        glow.addColorStop(0.55, 'rgba(253, 224, 71, 0.45)');
        glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
        ctx.fill();

        // Crisp 4-point pellet / seed shape
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.92);
        ctx.lineTo(r * 0.42, -r * 0.28);
        ctx.lineTo(r * 0.92, 0);
        ctx.lineTo(r * 0.42, r * 0.28);
        ctx.lineTo(0, r * 0.92);
        ctx.lineTo(-r * 0.42, r * 0.28);
        ctx.lineTo(-r * 0.92, 0);
        ctx.lineTo(-r * 0.42, -r * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'upma_ball') {
        // Tejpav's steaming golden-cream canteen Upma Ball!
        ctx.rotate(p.rotation);
        const r = p.radius;
        const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.15, 0, 0, r);
        grad.addColorStop(0, '#FEF9C3');
        grad.addColorStop(0.6, '#FDE68A');
        grad.addColorStop(1, '#D97706');
        ctx.fillStyle = grad;
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Mustard seeds, curry leaf & carrot speckles inside the upma ball
        const specks = [
          { sx: -0.35, sy: -0.25, c: '#1E1B18', sz: 2.1 },
          { sx: 0.3, sy: -0.35, c: '#16A34A', sz: 2.6 },
          { sx: 0.15, sy: 0.3, c: '#EA580C', sz: 2.5 },
          { sx: -0.25, sy: 0.28, c: '#1E1B18', sz: 2.0 },
          { sx: 0.42, sy: 0.08, c: '#16A34A', sz: 2.2 },
          { sx: -0.05, sy: -0.05, c: '#EA580C', sz: 2.2 },
        ];
        for (let s = 0; s < specks.length; s++) {
          ctx.fillStyle = specks[s].c;
          ctx.beginPath();
          ctx.arc(specks[s].sx * r, specks[s].sy * r, specks[s].sz, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'wild_dog') {
        // Kutta's ferocious galloping Wild Street Dog!
        const dir = p.vx >= 0 ? 1 : -1;
        ctx.scale(dir, 1);
        ctx.rotate(p.rotation);
        const stride = Math.sin(worldTicks * 0.8) * 9;

        // Ground shadow
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(0, 24, 28, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Bristled tail
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-22, -4);
        ctx.quadraticCurveTo(-36, -18 + stride * 0.4, -30, -24);
        ctx.stroke();
        ctx.strokeStyle = '#92400E';
        ctx.lineWidth = 3;
        ctx.stroke();

        // Back & front running legs
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(-14, 8);
        ctx.lineTo(-18 - stride, 22);
        ctx.moveTo(14, 8);
        ctx.lineTo(18 + stride, 22);
        ctx.stroke();
        ctx.strokeStyle = '#B45309';
        ctx.lineWidth = 4;
        ctx.stroke();

        // Muscular body
        ctx.fillStyle = '#D97706';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(-2, 0, 24, 13, -0.06, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Dark fur patch on back
        ctx.fillStyle = '#78350F';
        ctx.beginPath();
        ctx.ellipse(-5, -5, 13, 6, -0.1, 0, Math.PI * 2);
        ctx.fill();

        // Purple bandana collar (Kutta's signature color!)
        ctx.fillStyle = '#9333EA';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(12, -10);
        ctx.lineTo(20, -6);
        ctx.lineTo(16, 10);
        ctx.lineTo(8, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Snarling dog head & open jaws
        ctx.fillStyle = '#D97706';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(22, -8, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Pointed ears
        ctx.fillStyle = '#78350F';
        ctx.beginPath();
        ctx.moveTo(15, -17);
        ctx.lineTo(12, -29);
        ctx.lineTo(22, -19);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Snout & chomping teeth
        const jawOpen = 4 + Math.abs(Math.sin(worldTicks * 0.7)) * 5;
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.roundRect(24, -12, 16, 7, 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(24, -4 + jawOpen * 0.4, 14, 5, 2);
        ctx.fill();
        ctx.stroke();

        // White fangs
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(31, -5);
        ctx.lineTo(33, 0);
        ctx.lineTo(35, -5);
        ctx.moveTo(36, -5);
        ctx.lineTo(38, 0);
        ctx.lineTo(39, -5);
        ctx.fill();

        // Nose & fierce eye
        ctx.fillStyle = '#181310';
        ctx.beginPath();
        ctx.arc(39, -10, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(25, -11, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.arc(25.5, -11, 1.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'pink_paint') {
        // Bacchesh's glowing neon-pink paint burst!
        ctx.rotate(p.rotation);
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, p.radius * 1.6);
        glow.addColorStop(0, 'rgba(249, 168, 212, 0.95)');
        glow.addColorStop(0.55, 'rgba(236, 72, 153, 0.72)');
        glow.addColorStop(1, 'rgba(236, 72, 153, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 1.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#F43F9E';
        ctx.strokeStyle = '#831843';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          const rad = p.radius * (a % 2 === 0 ? 1.05 : 0.72);
          const px = Math.cos(ang) * rad;
          const py = Math.sin(ang) * rad;
          if (a === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Brush & other distinctive energy projectiles
        ctx.rotate(p.rotation);
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, p.radius * 1.6);
        glow.addColorStop(0, p.secondaryColor);
        glow.addColorStop(0.6, p.color);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 1.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = p.secondaryColor;
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 0.75, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawFloweyAmbushes(
    ctx: CanvasRenderingContext2D,
    ambushes: FloweyAmbush[],
    worldTicks: number
  ): void {
    for (let i = 0; i < ambushes.length; i++) {
      const fl = ambushes[i];
      if (!fl.active) continue;

      ctx.save();

      // Dirt mound / soil crack at canteen floor
      ctx.fillStyle = '#57361C';
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(fl.x, 2, 24, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Green curving stem rising from ground up to Flowey's head
      const swayX = Math.sin(worldTicks * 0.26) * 4;
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fl.x, 0);
      ctx.quadraticCurveTo(fl.x - swayX * 1.4, fl.y * 0.5, fl.x + swayX, fl.y);
      ctx.stroke();
      ctx.strokeStyle = '#22C55E';
      ctx.lineWidth = 6;
      ctx.stroke();

      // Two green stem leaves near ground
      if (fl.y < -18) {
        ctx.fillStyle = '#22C55E';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(fl.x - 12, fl.y * 0.35, 11, 5, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(fl.x + 12, fl.y * 0.42, 11, 5, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Flowey's Head (6 plump golden yellow petals + white Undertale face!)
      ctx.translate(fl.x + swayX, fl.y);
      ctx.scale(fl.facing, 1);

      const petalRadius = 14;
      const petalDist = 20;
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 2.6;
      for (let p = 0; p < 6; p++) {
        const ang = (p / 6) * Math.PI * 2 + Math.sin(worldTicks * 0.12) * 0.05;
        const px = Math.cos(ang) * petalDist;
        const py = Math.sin(ang) * petalDist;
        ctx.beginPath();
        ctx.ellipse(px, py, petalRadius, petalRadius * 0.78, ang, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Pure white circular Flowey face
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Iconic tall black eyes + mischievous Undertale grin!
      ctx.fillStyle = '#181310';
      if (fl.pelletsFired) {
        // Wicked =) eyes & wide jagged grin!
        ctx.beginPath();
        ctx.ellipse(-5, -5, 2.6, 5.2, 0.1, 0, Math.PI * 2);
        ctx.ellipse(6, -5, 2.6, 5.2, -0.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-10, 3);
        ctx.quadraticCurveTo(0, 14, 11, 3);
        ctx.closePath();
        ctx.fillStyle = '#181310';
        ctx.fill();
        // Little white evil smile teeth line
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-7, 6);
        ctx.quadraticCurveTo(0, 10, 8, 6);
        ctx.stroke();
      } else {
        // Friendly "Howdy!" eyes & smile!
        ctx.beginPath();
        ctx.ellipse(-5, -4, 2.3, 4.4, 0, 0, Math.PI * 2);
        ctx.ellipse(6, -4, 2.3, 4.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0.5, 3, 7, 0.15, Math.PI - 0.15);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawUfoStrikes(
    ctx: CanvasRenderingContext2D,
    strikes: UfoStrike[],
    worldTicks: number
  ): void {
    for (let i = 0; i < strikes.length; i++) {
      const u = strikes[i];
      if (!u.active) continue;

      const isHover = u.tick <= u.hoverTicks;
      const isBeaming = u.tick > u.hoverTicks && u.tick <= u.hoverTicks + u.beamTicks;
      const hoverBob = Math.sin(worldTicks * 0.35) * 4;
      const ufoY = u.y + hoverBob;

      ctx.save();

      // Ground target reticle / scorch glow
      ctx.fillStyle = isBeaming ? 'rgba(34, 211, 238, 0.38)' : 'rgba(163, 230, 53, 0.24)';
      ctx.strokeStyle = isBeaming ? '#22D3EE' : '#A3E635';
      ctx.lineWidth = isBeaming ? 3 : 2;
      ctx.beginPath();
      ctx.ellipse(u.x, 0, isBeaming ? 54 : 44, isBeaming ? 14 : 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Faint lock-on preview beam while hovering
      if (isHover) {
        const previewGrad = ctx.createLinearGradient(u.x, ufoY + 14, u.x, 0);
        previewGrad.addColorStop(0, 'rgba(34, 211, 238, 0.28)');
        previewGrad.addColorStop(1, 'rgba(163, 230, 53, 0.05)');
        ctx.fillStyle = previewGrad;
        ctx.beginPath();
        ctx.moveTo(u.x - 16, ufoY + 14);
        ctx.lineTo(u.x + 16, ufoY + 14);
        ctx.lineTo(u.x + 42, 0);
        ctx.lineTo(u.x - 42, 0);
        ctx.closePath();
        ctx.fill();
      }

      // Active alien laser rays!
      if (isBeaming) {
        const beamGrad = ctx.createLinearGradient(u.x - 44, 0, u.x + 44, 0);
        beamGrad.addColorStop(0, 'rgba(34, 211, 238, 0)');
        beamGrad.addColorStop(0.25, 'rgba(34, 211, 238, 0.68)');
        beamGrad.addColorStop(0.5, 'rgba(236, 253, 245, 0.94)');
        beamGrad.addColorStop(0.75, 'rgba(163, 230, 53, 0.68)');
        beamGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(u.x - 22, ufoY + 14);
        ctx.lineTo(u.x + 22, ufoY + 14);
        ctx.lineTo(u.x + 48, 0);
        ctx.lineTo(u.x - 48, 0);
        ctx.closePath();
        ctx.fill();

        // 3 zapping jagged alien ray bolts inside the beam
        const rayColors = ['#22D3EE', '#A3E635', '#E879F9'];
        for (let r = 0; r < 3; r++) {
          const offsetX = (r - 1) * 18;
          ctx.strokeStyle = rayColors[(r + Math.floor(worldTicks / 2)) % rayColors.length];
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(u.x + offsetX * 0.5, ufoY + 16);
          for (let seg = 1; seg <= 6; seg++) {
            const sy = lerp(ufoY + 16, 0, seg / 6);
            const jitter = Math.sin(worldTicks * 1.4 + seg * 2.1 + r * 1.7) * 9;
            ctx.lineTo(u.x + offsetX + jitter, sy);
          }
          ctx.stroke();
        }
      }

      // UFO Saucer Body
      ctx.translate(u.x, ufoY);
      const scale = u.tick > u.hoverTicks + u.beamTicks ? Math.max(0.2, 1 - (u.tick - u.hoverTicks - u.beamTicks) / u.exitTicks) : 1;
      ctx.scale(scale, scale);

      // Glowing under-emitter
      ctx.fillStyle = isBeaming ? '#22D3EE' : '#A3E635';
      ctx.beginPath();
      ctx.ellipse(0, 12, 20, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Glass dome with tiny alien silhouette
      ctx.fillStyle = 'rgba(103, 232, 249, 0.72)';
      ctx.strokeStyle = '#0E7490';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -6, 22, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Metallic saucer disc
      const discGrad = ctx.createLinearGradient(0, -10, 0, 12);
      discGrad.addColorStop(0, '#E2E8F0');
      discGrad.addColorStop(0.5, '#64748B');
      discGrad.addColorStop(1, '#334155');
      ctx.fillStyle = discGrad;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 2, 48, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Spinning rim lights
      const lightColors = ['#A3E635', '#22D3EE', '#FDE047', '#E879F9'];
      for (let l = 0; l < 6; l++) {
        const lx = -34 + l * 13.6;
        const activeColor = lightColors[(l + Math.floor(worldTicks / 4)) % lightColors.length];
        ctx.fillStyle = activeColor;
        ctx.beginPath();
        ctx.arc(lx, 3, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawLanduBeams(
    ctx: CanvasRenderingContext2D,
    beams: LanduLaserBeam[],
    worldTicks: number
  ): void {
    for (let i = 0; i < beams.length; i++) {
      const b = beams[i];
      if (!b.active) continue;

      const dx = b.targetX - b.startX;
      const dy = b.targetY - b.startY;
      const len = Math.max(1, Math.hypot(dx, dy));
      const ang = Math.atan2(dy, dx);
      const pulse = 1 + Math.sin(worldTicks * 0.8) * 0.14;

      ctx.save();
      ctx.translate(b.startX, b.startY);
      ctx.rotate(ang);

      // Outer crimson heat-ray glow
      ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
      ctx.beginPath();
      ctx.ellipse(len * 0.5, 0, len * 0.54, 24 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();

      // Golden superhero energy beam body
      const beamGrad = ctx.createLinearGradient(0, -14, 0, 14);
      beamGrad.addColorStop(0, 'rgba(239, 68, 68, 0)');
      beamGrad.addColorStop(0.25, '#EF4444');
      beamGrad.addColorStop(0.5, '#FEF9C3');
      beamGrad.addColorStop(0.75, '#F59E0B');
      beamGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(len, -17 * pulse);
      ctx.lineTo(len, 17 * pulse);
      ctx.lineTo(0, 5);
      ctx.closePath();
      ctx.fill();

      // White-hot core beam
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(0, -2.2);
      ctx.lineTo(len, -6.5 * pulse);
      ctx.lineTo(len, 6.5 * pulse);
      ctx.lineTo(0, 2.2);
      ctx.closePath();
      ctx.fill();

      // Eye flare origin orb
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(0, 0, 11 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Blazing impact scorch burst on target
      ctx.save();
      ctx.translate(b.targetX, b.targetY);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.52)';
      ctx.beginPath();
      ctx.arc(0, 0, 32 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 14 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, engine: FightingGameEngine): void {
    const items = engine.particles.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.active) continue;
      const t = 1 - p.life / p.maxLife;
      const size = lerp(p.size, p.endSize, t);
      const alpha = Math.max(0, 1 - t);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 6 * (1 - t));
        ctx.beginPath();
        ctx.arc(0, 0, size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'spark') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(size * 2.1, 0);
        ctx.lineTo(0, size * 0.45);
        ctx.lineTo(-size * 1.2, 0);
        ctx.lineTo(0, -size * 0.45);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'frost') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(size * 0.7, 0);
        ctx.lineTo(0, size);
        ctx.lineTo(-size * 0.7, 0);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'star') {
        this.drawStarShape(ctx, 0, 0, Math.max(3, size), Math.max(1.5, size * 0.45), p.color, '#181310', p.rotation);
      } else if (p.kind === 'note') {
        ctx.font = `900 ${Math.max(11, Math.round(size))}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 3;
        const sym = i % 2 === 0 ? '♪' : '♫';
        ctx.strokeText(sym, 0, 0);
        ctx.fillStyle = p.color;
        ctx.fillText(sym, 0, 0);
      } else if (p.kind === 'question') {
        ctx.font = `900 ${Math.max(12, Math.round(size))}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 3.5;
        ctx.strokeText('?', 0, 0);
        ctx.fillStyle = p.color;
        ctx.fillText('?', 0, 0);
      } else if (p.kind === 'petal') {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#181310';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(2, size), Math.max(1, size * 0.55), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'smoke') {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, size), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'steam') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, size), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1, size), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, engine: FightingGameEngine): void {
    const items = engine.floatingTexts.items;
    for (let i = 0; i < items.length; i++) {
      const ft = items[i];
      if (!ft.active) continue;
      const t = 1 - ft.life / ft.maxLife;
      const alpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ft.x, ft.y);
      const pop = t < 0.14 ? 0.75 + (t / 0.14) * 0.4 : 1.0;
      ctx.scale(ft.scale * pop, ft.scale * pop);
      ctx.textAlign = 'center';

      ctx.font = '800 24px "Barlow Condensed", sans-serif';
      ctx.strokeStyle = '#140F0C';
      ctx.lineWidth = 5;
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);

      if (ft.subText) {
        ctx.font = '800 15px "Barlow Condensed", sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeText(ft.subText, 0, 18);
        ctx.fillStyle = '#FEF08A';
        ctx.fillText(ft.subText, 0, 18);
      }
      ctx.restore();
    }
  }

  private drawForegroundAccents(ctx: CanvasRenderingContext2D, worldTicks: number): void {
    // Gentle drifting sunlit dust motes in front of the action plane
    ctx.save();
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      const mx = ((m.x + worldTicks * m.speed + 700) % 1400) - 700;
      const my = m.y + Math.sin(worldTicks * 0.025 + m.phase) * 14;
      const alpha = 0.18 + Math.sin(worldTicks * 0.04 + m.phase) * 0.1;
      ctx.fillStyle = `rgba(255, 240, 200, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawScreenOverlays(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    engine: FightingGameEngine,
    isTitleMode: boolean
  ): void {
    // GG's Signature Mechanic: "Restricted Vision" — central 60% of arena crystal clear,
    // outer 20% left & right flanks softly shaded/focused without affecting physical bounds.
    if (!isTitleMode && FIGHTER_ROSTER[engine.fighters[0].id].restrictedVision) {
      const flankW = w * 0.22;

      const leftGrad = ctx.createLinearGradient(0, 0, flankW, 0);
      leftGrad.addColorStop(0, 'rgba(14, 10, 22, 0.72)');
      leftGrad.addColorStop(0.75, 'rgba(18, 12, 28, 0.34)');
      leftGrad.addColorStop(1, 'rgba(18, 12, 28, 0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, flankW, h);

      const rightGrad = ctx.createLinearGradient(w - flankW, 0, w, 0);
      rightGrad.addColorStop(0, 'rgba(18, 12, 28, 0)');
      rightGrad.addColorStop(0.25, 'rgba(18, 12, 28, 0.34)');
      rightGrad.addColorStop(1, 'rgba(14, 10, 22, 0.72)');
      ctx.fillStyle = rightGrad;
      ctx.fillRect(w - flankW, 0, flankW, h);

      // Subtle rectangular eyeglass focus frame cues at the 20% / 80% optical edges
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.2, h * 0.22);
      ctx.lineTo(w * 0.2, h * 0.84);
      ctx.moveTo(w * 0.8, h * 0.22);
      ctx.lineTo(w * 0.8, h * 0.84);
      ctx.stroke();
    }

    // Dramatic Slow-Mo K.O. letterbox + Counter-Hit 0.08s white flash overlay + FightKaro Cinematic Special Overlay
    if (!isTitleMode) {
      renderJuiceScreenOverlays(ctx, w, h, engine.counterFlash, engine.slowMoFinisher);

      // Sleek cinema letterbox bars during any special attack camera sequence
      if (engine.specialCamTicks > 0 && !engine.slowMoFinisher.active) {
        const barEase = Math.min(1, engine.specialCamTicks / 10);
        const barH = Math.round(36 * barEase);
        ctx.fillStyle = '#09070B';
        ctx.fillRect(0, 0, w, barH);
        ctx.fillRect(0, h - barH, w, barH);
      }

      if (engine.superFlashTicks > 0 && engine.superFlashLabel) {
        const caster = engine.fighters[engine.superFlashCasterSlot];
        const cfg = FIGHTER_ROSTER[caster.id];
        const accent = cfg.palette.energy;
        const fade = Math.min(1, engine.superFlashTicks / 10);
        const slideProgress = Math.min(1, (32 - engine.superFlashTicks + 1) / 7);
        const slideOffset = (1 - slideProgress) * (engine.superFlashCasterSlot === 0 ? -180 : 180);
        const bannerY = h * 0.28;

        ctx.save();
        ctx.globalAlpha = fade;

        // Slanted glowing FightKaro special cut-in ribbon
        ctx.fillStyle = 'rgba(14, 10, 22, 0.92)';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(0, bannerY - 34);
        ctx.lineTo(w, bannerY - 42);
        ctx.lineTo(w, bannerY + 34);
        ctx.lineTo(0, bannerY + 42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Diagonal arcade speed-streaks inside the cut-in ribbon
        ctx.strokeStyle = accent;
        ctx.globalAlpha = fade * 0.35;
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 6; i++) {
          const sy = bannerY - 26 + i * 11;
          ctx.beginPath();
          ctx.moveTo(0, sy);
          ctx.lineTo(w, sy - 10);
          ctx.stroke();
        }
        ctx.globalAlpha = fade;

        // Slanted Hero Cut-In Portrait Box on caster's side
        const port = this.portraitImages[caster.id];
        const portX = (engine.superFlashCasterSlot === 0 ? w * 0.14 : w * 0.86) + slideOffset;
        const boxW = 92;
        const boxH = 74;
        ctx.save();
        ctx.translate(portX, bannerY);
        ctx.transform(1, 0, -0.18, 1, 0, 0);
        ctx.fillStyle = '#1C1410';
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 3;
        ctx.fillRect(-boxW * 0.5, -boxH * 0.5, boxW, boxH);
        if (port && port.complete && port.naturalWidth > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(-boxW * 0.5 + 2, -boxH * 0.5 + 2, boxW - 4, boxH - 4);
          ctx.clip();
          const crop = cfg.portraitCrop;
          if (crop) {
            const sx = crop.xFrac * port.naturalWidth;
            const sy = crop.yFrac * port.naturalHeight;
            const sw = crop.wFrac * port.naturalWidth;
            const sh = sw;
            ctx.drawImage(port, sx, sy, sw, sh, -boxW * 0.5, -boxH * 0.5 - 6, boxW, boxW);
          } else {
            ctx.drawImage(port, -boxW * 0.5, -boxH * 0.5 - 8, boxW, boxW);
          }
          ctx.restore();
        }
        ctx.strokeRect(-boxW * 0.5, -boxH * 0.5, boxW, boxH);
        ctx.restore();

        // Crisp Giant Cut-In Move Title
        ctx.font = '900 34px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#09070B';
        ctx.lineWidth = 7;
        const bannerTxt = `${cfg.name.toUpperCase()} — ${engine.superFlashLabel}`;
        ctx.strokeText(bannerTxt, w * 0.5 + slideOffset * 0.35, bannerY + 2);
        ctx.fillStyle = '#FAF5EC';
        ctx.fillText(bannerTxt, w * 0.5 + slideOffset * 0.35, bannerY + 2);
        ctx.restore();
      }
    }

    // Gentle bottom warm grounding gradient on title mode for crisp control hint legibility
    if (isTitleMode) {
      const scrim = ctx.createLinearGradient(0, 0, 0, h);
      scrim.addColorStop(0, 'rgba(16, 12, 10, 0.56)');
      scrim.addColorStop(0.42, 'rgba(16, 12, 10, 0.14)');
      scrim.addColorStop(0.74, 'rgba(16, 12, 10, 0.16)');
      scrim.addColorStop(1, 'rgba(16, 12, 10, 0.78)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, w, h);
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
