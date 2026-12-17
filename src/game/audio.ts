// Procedural Web Audio API sound controller with master volume control & voice channel limiting

export type SoundCue =
  | 'ui_hover'
  | 'ui_select'
  | 'jump'
  | 'land'
  | 'whiff'
  | 'hit_light'
  | 'hit_heavy'
  | 'counter_hit'
  | 'block'
  | 'special_gg'
  | 'special_gg_slam'
  | 'special_aloo'
  | 'flowey_pellets'
  | 'flower_hit'
  | 'special_kutta'
  | 'dog_bite'
  | 'smoke_poof'
  | 'special_elu'
  | 'ufo_ray'
  | 'special_brush'
  | 'special_teju'
  | 'upma_splat'
  | 'special_paint'
  | 'special_generic'
  | 'prank_start'
  | 'prank_rise'
  | 'prank_jingle'
  | 'prank_surprise'
  | 'prank_land'
  | 'bacchesh_song_clip'
  | 'landu_chant_clip'
  | 'landu_transform'
  | 'landu_laser'
  | 'crowd_laugh'
  | 'slip'
  | 'freeze'
  | 'stumble'
  | 'ko'
  | 'ko_finisher'
  | 'ghee_khatam'
  | 'voice_round_1'
  | 'voice_round_2'
  | 'voice_final_round'
  | 'voice_fight_karo'
  | 'voice_ghee_khatam'
  | 'voice_instant_ghee_khatam'
  | 'round_start'
  | 'crowd_cheer';

export const MATCH_BGM_URL = '/assets/audio/match_bgm.mp3';
export const BACCHESH_SPECIAL_BGM_URL = '/assets/audio/bacchesh_special.mp3';
export const LANDU_SPECIAL_BGM_URL = '/assets/audio/landu_special.mp3';
export const BACCHESH_CLIP_START_SEC = 0.0;
export const BACCHESH_CLIP_END_SEC = 5.5;

export type VoiceClipKey =
  | 'round_1'
  | 'round_2'
  | 'final_round'
  | 'fight_karo'
  | 'ghee_khatam'
  | 'instant_ghee_khatam';

export const VOICE_CLIP_URLS: Record<VoiceClipKey, string> = {
  round_1: '/assets/audio/round_1.mp3',
  round_2: '/assets/audio/round_2.mp3',
  final_round: '/assets/audio/final_round.mp3',
  fight_karo: '/assets/audio/fight_karo.mp3',
  ghee_khatam: '/assets/audio/ghee_khatam.mp3',
  instant_ghee_khatam: '/assets/audio/instant_ghee_khatam.mp3',
};

export class AudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private volume = 0.8; // 0.0 .. 1.0
  private activeVoices = 0;
  private readonly maxVoices = 24;

  // Background match song element + dynamic special/KO ducking state
  private bgmEl: HTMLAudioElement | null = null;
  private bgmShouldPlay = false;
  private bgmDuckFactor = 1.0;
  private bgmDuckTimer: ReturnType<typeof setTimeout> | null = null;

  // Bacchesh special track element (pre-cut 5.5s clip starting cleanly at 0:00 while ducking main BGM)
  private baccheshEl: HTMLAudioElement | null = null;
  private baccheshStopTimer: ReturnType<typeof setTimeout> | null = null;

  // Landu boss Modiji-chant special track element (12.6s viral meme voice audio while ducking main BGM)
  private landuEl: HTMLAudioElement | null = null;
  private landuStopTimer: ReturnType<typeof setTimeout> | null = null;

  // Studio Hindi announcer voice clips
  private voiceEls: Partial<Record<VoiceClipKey, HTMLAudioElement>> = {};

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (m) {
      this.stopAllVoiceClips();
    }
    this.syncMasterGain();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopAllVoiceClips();
    }
    this.syncMasterGain();
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.8));
    this.volume = clamped;
    if (clamped > 0 && this.muted) {
      this.muted = false;
    }
    this.syncMasterGain();
  }

  private ensureBgm(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.bgmEl) {
      const el = new Audio(MATCH_BGM_URL);
      el.loop = true;
      el.preload = 'auto';
      el.muted = this.muted;
      el.volume = this.computeBgmVolume();
      this.bgmEl = el;
    }
    return this.bgmEl;
  }

  private ensureBaccheshClip(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.baccheshEl) {
      const el = new Audio(BACCHESH_SPECIAL_BGM_URL);
      el.preload = 'auto';
      el.muted = this.muted;
      el.volume = this.computeBaccheshClipVolume();
      el.addEventListener('ended', () => {
        this.stopBaccheshClip();
      });
      this.baccheshEl = el;
    }
    return this.baccheshEl;
  }

  private ensureLanduClip(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.landuEl) {
      const el = new Audio(LANDU_SPECIAL_BGM_URL);
      el.preload = 'auto';
      el.muted = this.muted;
      el.volume = this.computeBaccheshClipVolume();
      el.addEventListener('ended', () => {
        this.stopLanduClip();
      });
      this.landuEl = el;
    }
    return this.landuEl;
  }

  private computeBgmVolume(): number {
    if (this.muted || this.volume <= 0.001) return 0;
    return Math.max(0, Math.min(1, this.volume * 0.42 * this.bgmDuckFactor));
  }

  private computeBaccheshClipVolume(): number {
    if (this.muted || this.volume <= 0.001) return 0;
    return Math.max(0, Math.min(1, this.volume * 0.96));
  }

  private syncMasterGain(): void {
    if (this.ctx && this.masterGain) {
      const target = this.muted ? 0 : this.volume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }
    if (this.bgmEl) {
      this.bgmEl.muted = this.muted;
      this.bgmEl.volume = this.computeBgmVolume();
    }
    if (this.baccheshEl) {
      this.baccheshEl.muted = this.muted;
      this.baccheshEl.volume = this.computeBaccheshClipVolume();
    }
    if (this.landuEl) {
      this.landuEl.muted = this.muted;
      this.landuEl.volume = this.computeBaccheshClipVolume();
    }
    for (const k of Object.keys(this.voiceEls) as VoiceClipKey[]) {
      const vel = this.voiceEls[k];
      if (vel) {
        vel.muted = this.muted;
        vel.volume = this.muted ? 0 : Math.min(1, this.volume);
      }
    }
  }

  private preloadVoiceClips(): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    (Object.keys(VOICE_CLIP_URLS) as VoiceClipKey[]).forEach((key) => {
      if (!this.voiceEls[key]) {
        const el = new Audio(VOICE_CLIP_URLS[key]);
        el.preload = 'auto';
        el.muted = this.muted;
        el.volume = this.muted ? 0 : Math.min(1, this.volume);
        this.voiceEls[key] = el;
      }
    });
  }

  private stopAllVoiceClips(): void {
    for (const k of Object.keys(this.voiceEls) as VoiceClipKey[]) {
      const vel = this.voiceEls[k];
      if (vel && !vel.paused) {
        vel.pause();
        try {
          vel.currentTime = 0;
        } catch {
          // Ignore seek errors
        }
      }
    }
  }

  playVoiceClip(key: VoiceClipKey): void {
    if (this.muted || this.volume <= 0.001 || typeof window === 'undefined' || typeof Audio === 'undefined') return;
    this.preloadVoiceClips();
    const el = this.voiceEls[key];
    if (!el) return;
    this.stopAllVoiceClips();
    this.duckBgm(key === 'final_round' ? 1900 : 1250, 0.16);
    el.muted = this.muted;
    el.volume = Math.min(1, this.volume);
    try {
      el.currentTime = 0;
    } catch {
      // Ignore seek error before ready
    }
    el.play().catch(() => {});
  }

  startMatchBgm(restart = false): void {
    this.bgmShouldPlay = true;
    const el = this.ensureBgm();
    this.ensureBaccheshClip();
    this.ensureLanduClip();
    if (restart) {
      this.stopBaccheshClip();
      this.stopLanduClip();
    }
    if (!el) return;
    if (restart) {
      try {
        el.currentTime = 0;
      } catch {
        // Ignore seek errors before metadata loads
      }
    }
    el.muted = this.muted;
    el.volume = this.computeBgmVolume();
    if (el.paused || restart) {
      el.play().catch(() => {});
    }
  }

  pauseMatchBgm(): void {
    this.bgmShouldPlay = false;
    if (this.bgmEl && !this.bgmEl.paused) {
      this.bgmEl.pause();
    }
    if (this.baccheshEl && !this.baccheshEl.paused) {
      this.baccheshEl.pause();
    }
    if (this.landuEl && !this.landuEl.paused) {
      this.landuEl.pause();
    }
  }

  stopBaccheshClip(): void {
    if (this.baccheshStopTimer) {
      clearTimeout(this.baccheshStopTimer);
      this.baccheshStopTimer = null;
    }
    if (this.baccheshEl) {
      this.baccheshEl.pause();
      try {
        this.baccheshEl.currentTime = 0;
      } catch {
        // Ignore seek errors
      }
    }
  }

  stopLanduClip(): void {
    if (this.landuStopTimer) {
      clearTimeout(this.landuStopTimer);
      this.landuStopTimer = null;
    }
    if (this.landuEl) {
      this.landuEl.pause();
      try {
        this.landuEl.currentTime = 0;
      } catch {
        // Ignore seek errors
      }
    }
  }

  stopMatchBgm(): void {
    this.bgmShouldPlay = false;
    if (this.bgmDuckTimer) {
      clearTimeout(this.bgmDuckTimer);
      this.bgmDuckTimer = null;
      this.bgmDuckFactor = 1.0;
    }
    this.stopBaccheshClip();
    this.stopLanduClip();
    this.stopAllVoiceClips();
    if (this.bgmEl) {
      this.bgmEl.pause();
      try {
        this.bgmEl.currentTime = 0;
      } catch {
        // Ignore seek errors
      }
    }
  }

  duckBgm(durationMs = 1050, duckFactor = 0.2): void {
    this.bgmDuckFactor = Math.min(this.bgmDuckFactor, Math.max(0.05, Math.min(1, duckFactor)));
    if (this.bgmEl) {
      this.bgmEl.volume = this.computeBgmVolume();
    }
    if (this.bgmDuckTimer) {
      clearTimeout(this.bgmDuckTimer);
    }
    this.bgmDuckTimer = setTimeout(() => {
      this.bgmDuckFactor = 1.0;
      if (this.bgmEl) {
        this.bgmEl.volume = this.computeBgmVolume();
      }
      this.bgmDuckTimer = null;
    }, durationMs);
  }

  playBaccheshSongClip(): void {
    if (this.muted || this.volume <= 0.001 || typeof window === 'undefined') return;
    // Lower background match music strongly so Bacchesh's pre-cut 5.5s special song plays immediately from 0:00!
    this.duckBgm(5600, 0.08);
    const el = this.ensureBaccheshClip();
    if (!el) return;

    this.stopBaccheshClip();
    el.muted = this.muted;
    el.volume = this.computeBaccheshClipVolume();

    try {
      el.currentTime = 0;
    } catch {
      // Ignore seek error before ready
    }
    el.play().catch(() => {});

    this.baccheshStopTimer = setTimeout(() => {
      this.stopBaccheshClip();
    }, 5700);
  }

  playLanduChantClip(): void {
    if (this.muted || this.volume <= 0.001 || typeof window === 'undefined') return;
    // Duck background match music strongly while the 12.6s Modiji viral chant builds up to "Lauden Bhujem"!
    this.duckBgm(13000, 0.07);
    const el = this.ensureLanduClip();
    if (!el) return;

    this.stopLanduClip();
    el.muted = this.muted;
    el.volume = this.computeBaccheshClipVolume();

    try {
      el.currentTime = 0;
    } catch {
      // Ignore seek error before ready
    }
    el.play().catch(() => {});

    this.landuStopTimer = setTimeout(() => {
      this.stopLanduClip();
    }, 13200);
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.ensureBaccheshClip();
    this.ensureLanduClip();
    this.preloadVoiceClips();
    if (this.bgmShouldPlay) {
      const el = this.ensureBgm();
      if (el && el.paused) {
        el.play().catch(() => {});
      }
    }
    this.syncMasterGain();
  }

  play(cue: SoundCue): void {
    if (this.muted || this.volume <= 0.001 || typeof window === 'undefined') return;

    if (cue === 'bacchesh_song_clip') {
      this.playBaccheshSongClip();
      return;
    }
    if (cue === 'landu_chant_clip') {
      this.playLanduChantClip();
      return;
    }
    if (cue === 'voice_round_1') {
      this.playVoiceClip('round_1');
      return;
    }
    if (cue === 'voice_round_2') {
      this.playVoiceClip('round_2');
      return;
    }
    if (cue === 'voice_final_round') {
      this.playVoiceClip('final_round');
      return;
    }
    if (cue === 'voice_fight_karo') {
      this.playVoiceClip('fight_karo');
      return;
    }
    if (cue === 'voice_ghee_khatam') {
      this.playVoiceClip('ghee_khatam');
      return;
    }
    if (cue === 'voice_instant_ghee_khatam') {
      this.playVoiceClip('instant_ghee_khatam');
      return;
    }

    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
      return;
    }
    if (ctx.state !== 'running') return;
    // Ensure priority special, prank, counter-hit & KO cues NEVER drop against BGM
    const isPriority =
      cue === 'prank_start' ||
      cue === 'prank_rise' ||
      cue === 'prank_jingle' ||
      cue === 'prank_surprise' ||
      cue === 'prank_land' ||
      cue === 'crowd_laugh' ||
      cue === 'counter_hit' ||
      cue === 'ko_finisher' ||
      cue === 'ko' ||
      cue === 'ghee_khatam' ||
      cue === 'round_start' ||
      cue === 'special_gg' ||
      cue === 'special_gg_slam' ||
      cue === 'special_aloo' ||
      cue === 'flowey_pellets' ||
      cue === 'flower_hit' ||
      cue === 'special_kutta' ||
      cue === 'dog_bite' ||
      cue === 'smoke_poof' ||
      cue === 'special_elu' ||
      cue === 'ufo_ray' ||
      cue === 'special_teju' ||
      cue === 'upma_splat' ||
      cue === 'special_brush' ||
      cue === 'special_paint' ||
      cue === 'special_generic';
    if (!isPriority && this.activeVoices >= this.maxVoices) return;

    if (
      cue.startsWith('special_') ||
      cue === 'prank_start' ||
      cue === 'dog_bite' ||
      cue === 'ufo_ray' ||
      cue === 'flowey_pellets' ||
      cue === 'ko_finisher' ||
      cue === 'ko'
    ) {
      this.duckBgm(cue === 'ko_finisher' || cue === 'ko' ? 1600 : 1200, 0.14);
    }

    const now = ctx.currentTime;
    const pitchVar = 0.94 + Math.random() * 0.12;

    switch (cue) {
      case 'ui_hover':
        this.tone(ctx, 'triangle', 520 * pitchVar, 640 * pitchVar, now, 0.05, 0.06);
        break;
      case 'ui_select':
        this.tone(ctx, 'square', 440, 880, now, 0.11, 0.09);
        break;
      case 'jump':
        this.tone(ctx, 'sine', 210 * pitchVar, 460 * pitchVar, now, 0.11, 0.08);
        break;
      case 'land':
        this.tone(ctx, 'triangle', 120 * pitchVar, 55, now, 0.08, 0.1);
        break;
      case 'whiff':
        this.noise(ctx, now, 0.08, 0.06, 950 * pitchVar);
        break;
      case 'hit_light':
        this.noise(ctx, now, 0.08, 0.16, 1500 * pitchVar);
        this.tone(ctx, 'triangle', 310 * pitchVar, 95, now, 0.1, 0.16);
        break;
      case 'hit_heavy':
        this.noise(ctx, now, 0.14, 0.22, 650 * pitchVar);
        this.tone(ctx, 'sawtooth', 190 * pitchVar, 48, now, 0.18, 0.18);
        break;
      case 'counter_hit':
        // Crisp FightKaro-inspired eye-zing metallic flash chime + impact crack
        this.tone(ctx, 'triangle', 2400, 360, now, 0.17, 0.22);
        this.tone(ctx, 'sine', 3400, 680, now, 0.15, 0.16);
        this.tone(ctx, 'square', 1520, 290, now + 0.01, 0.12, 0.1);
        this.noise(ctx, now, 0.09, 0.18, 2700);
        break;
      case 'ko_finisher':
      case 'ghee_khatam':
        // Dramatic GHEE KHATAM! slow-mo sub-drop + arcade brass gong + studio Hindi announcer MP3!
        this.tone(ctx, 'sawtooth', 260, 32, now, 0.62, 0.26);
        this.tone(ctx, 'sine', 125, 26, now, 0.72, 0.28);
        this.tone(ctx, 'triangle', 523.25, 261.63, now + 0.06, 0.35, 0.2);
        this.noise(ctx, now, 0.32, 0.24, 520);
        this.playVoiceClip('ghee_khatam');
        break;
      case 'block':
        this.tone(ctx, 'square', 320 * pitchVar, 180, now, 0.08, 0.11);
        break;

      // ---- Character Signature Specials (Multi-Layered Super Flash + Impact SFX) ----
      case 'special_gg':
        // Anime super-flash ring + cosmic violet gravity buildup + meteor plummet whistle!
        this.superFlashCue(ctx, now);
        this.tone(ctx, 'sawtooth', 140, 620, now, 0.24, 0.21);
        this.tone(ctx, 'triangle', 1080, 260, now + 0.12, 0.36, 0.19);
        this.tone(ctx, 'sine', 95, 48, now, 0.25, 0.24);
        break;
      case 'special_gg_slam':
        // Colossal Giant G seismic meteor impact + purple crystalline ring!
        this.tone(ctx, 'sine', 125, 28, now, 0.48, 0.34);
        this.tone(ctx, 'sawtooth', 195, 34, now, 0.4, 0.29);
        this.tone(ctx, 'triangle', 980, 240, now, 0.22, 0.16);
        this.noise(ctx, now, 0.34, 0.28, 390);
        break;
      case 'special_aloo':
        // Super flash + soil erupt rumble + Flowey maniacal retro 8-bit chiptune arpeggio!
        this.superFlashCue(ctx, now);
        this.noise(ctx, now, 0.16, 0.18, 420);
        this.tone(ctx, 'square', 493.88, 493.88, now + 0.04, 0.055, 0.15); // B4
        this.tone(ctx, 'square', 659.25, 659.25, now + 0.10, 0.055, 0.15); // E5
        this.tone(ctx, 'square', 739.99, 739.99, now + 0.16, 0.055, 0.15); // F#5
        this.tone(ctx, 'square', 783.99, 783.99, now + 0.22, 0.055, 0.16); // G5
        this.tone(ctx, 'square', 987.77, 1174.66, now + 0.28, 0.12, 0.17); // B5 -> D6!
        break;
      case 'flowey_pellets':
        // Twinkling Undertale bullet-hell pellet fanfare burst!
        this.tone(ctx, 'square', 987.77, 1318.5, now, 0.07, 0.15);
        this.tone(ctx, 'triangle', 1318.5, 1760, now + 0.04, 0.09, 0.16);
        this.tone(ctx, 'square', 1567.98, 2093.0, now + 0.08, 0.11, 0.15);
        this.noise(ctx, now + 0.02, 0.08, 0.13, 2100);
        break;
      case 'flower_hit':
        // Snappy retro 8-bit boss damage hit!
        this.tone(ctx, 'square', 960 * pitchVar, 190 * pitchVar, now, 0.11, 0.22);
        this.tone(ctx, 'sawtooth', 320 * pitchVar, 80, now, 0.12, 0.18);
        this.noise(ctx, now, 0.08, 0.19, 1750 * pitchVar);
        break;
      case 'special_kutta':
        // Super flash + shrill summons whistle + fierce double street-dog bark & paw gallop!
        this.superFlashCue(ctx, now);
        this.tone(ctx, 'sine', 1240, 1720, now, 0.1, 0.16);
        this.tone(ctx, 'sawtooth', 360, 145, now + 0.09, 0.1, 0.22);
        this.tone(ctx, 'sawtooth', 430, 155, now + 0.2, 0.12, 0.23);
        this.tone(ctx, 'triangle', 130, 58, now + 0.14, 0.08, 0.18);
        this.noise(ctx, now + 0.08, 0.18, 0.18, 920);
        break;
      case 'dog_bite':
        // Crisp bone-crunching twin jaw snap + aggressive snarl!
        this.tone(ctx, 'sawtooth', 460, 95, now, 0.14, 0.26);
        this.tone(ctx, 'square', 290, 75, now + 0.03, 0.12, 0.22);
        this.noise(ctx, now, 0.11, 0.28, 1650);
        this.noise(ctx, now + 0.07, 0.14, 0.22, 950);
        break;
      case 'smoke_poof':
        // Crisp anime smoke-bomb "POOF!" thump + airy cloud burst
        this.tone(ctx, 'sine', 240, 72, now, 0.15, 0.19);
        this.noise(ctx, now, 0.22, 0.2, 620);
        break;
      case 'special_elu':
        // Super flash + iconic sci-fi oscillating flying-saucer warble + tractor beam shimmer!
        this.superFlashCue(ctx, now);
        this.tone(ctx, 'sine', 380, 760, now + 0.02, 0.12, 0.2);
        this.tone(ctx, 'sine', 760, 410, now + 0.13, 0.12, 0.2);
        this.tone(ctx, 'sine', 410, 860, now + 0.24, 0.15, 0.2);
        this.tone(ctx, 'triangle', 1120, 1680, now + 0.04, 0.3, 0.12);
        break;
      case 'ufo_ray':
        // High-voltage plasma cannon blast + deep beam hum!
        this.tone(ctx, 'sawtooth', 1920 * pitchVar, 160, now, 0.18, 0.25);
        this.tone(ctx, 'square', 1180 * pitchVar, 120, now + 0.02, 0.16, 0.18);
        this.tone(ctx, 'sine', 145, 58, now, 0.22, 0.24);
        this.noise(ctx, now, 0.12, 0.21, 2500);
        break;
      case 'special_brush':
        // Super flash + sweeping calligraphy ink-whip whoosh!
        this.superFlashCue(ctx, now);
        this.noise(ctx, now + 0.02, 0.18, 0.19, 1450);
        this.tone(ctx, 'triangle', 520, 210, now + 0.03, 0.16, 0.19);
        this.tone(ctx, 'sine', 340, 860, now + 0.12, 0.14, 0.17);
        break;
      case 'special_teju':
        // Super flash + fiery festive horn + rapid triple upma-cannon launch pops!
        this.superFlashCue(ctx, now);
        this.tone(ctx, 'sawtooth', 293.66, 587.33, now + 0.02, 0.15, 0.19);
        this.tone(ctx, 'sine', 340, 740, now + 0.05, 0.08, 0.2);
        this.tone(ctx, 'sine', 390, 820, now + 0.12, 0.08, 0.2);
        this.tone(ctx, 'sine', 450, 920, now + 0.19, 0.09, 0.21);
        this.noise(ctx, now + 0.04, 0.16, 0.15, 1300);
        break;
      case 'upma_splat':
        // Juicy sizzling hot upma impact thwack + pan splat!
        this.tone(ctx, 'triangle', 310 * pitchVar, 82, now, 0.13, 0.24);
        this.tone(ctx, 'sine', 160, 52, now, 0.14, 0.2);
        this.noise(ctx, now, 0.11, 0.22, 1050 * pitchVar);
        break;
      case 'special_paint':
        this.tone(ctx, 'sine', 340, 780, now, 0.16, 0.19);
        this.tone(ctx, 'triangle', 760, 290, now + 0.11, 0.18, 0.16);
        this.noise(ctx, now + 0.04, 0.12, 0.14, 1400);
        break;
      case 'special_generic':
        this.superFlashCue(ctx, now);
        this.tone(ctx, 'sawtooth', 240, 580, now, 0.24, 0.2);
        break;
      case 'landu_transform':
        // Thick smoke burst + ascending golden superhero chord!
        this.noise(ctx, now, 0.28, 0.24, 520);
        this.tone(ctx, 'sawtooth', 220, 660, now + 0.04, 0.34, 0.2);
        this.tone(ctx, 'triangle', 440, 880, now + 0.08, 0.36, 0.16);
        break;
      case 'landu_laser':
        // Blazing crimson-gold eye laser beam cannon!
        this.superFlashCue(ctx, now);
        this.tone(ctx, 'sawtooth', 1680 * pitchVar, 180, now, 0.32, 0.28);
        this.tone(ctx, 'square', 880 * pitchVar, 130, now + 0.03, 0.3, 0.22);
        this.noise(ctx, now, 0.24, 0.26, 2200);
        break;

      // ---- Bacchesh Funny Levitation Prank Original Comedy Sound Suite ----
      case 'prank_start':
        // Cheeky cartoon pop + spring wink startup
        this.tone(ctx, 'sine', 280, 560, now, 0.07, 0.14);
        this.tone(ctx, 'triangle', 560, 410, now + 0.06, 0.07, 0.12);
        this.tone(ctx, 'sine', 420, 790, now + 0.11, 0.09, 0.13);
        break;

      case 'prank_rise':
        // Silly slide-whistle cartoon levitation lift with wobble
        this.tone(ctx, 'sine', 260, 940, now, 0.34, 0.14);
        this.tone(ctx, 'triangle', 520, 1280, now + 0.06, 0.26, 0.07);
        break;

      case 'prank_jingle': {
        // 100% ORIGINAL short bouncy 10-note comedic prank jingle (~1.05s)
        // Quirky playground-circus bounce in C Lydian/major with oom-pah bass plucks
        const melody: Array<[number, number, number]> = [
          // [freqHz, startOffsetSec, durationSec]
          [523.25, 0.0, 0.09],  // C5
          [659.25, 0.1, 0.09],  // E5
          [739.99, 0.2, 0.09],  // F#5 (cheeky quirky lift!)
          [783.99, 0.3, 0.11],  // G5
          [659.25, 0.42, 0.08], // E5
          [880.0, 0.51, 0.09],  // A5
          [783.99, 0.61, 0.09], // G5
          [587.33, 0.71, 0.08], // D5
          [659.25, 0.8, 0.09],  // E5
          [1046.5, 0.9, 0.16],  // C6 playful ding!
        ];
        for (let i = 0; i < melody.length; i++) {
          const [freq, off, dur] = melody[i];
          this.tone(ctx, 'triangle', freq, freq * 1.015, now + off, dur, 0.13);
        }
        // Bouncy tuba-like oom-pah bass pulses
        this.tone(ctx, 'sine', 130.81, 126, now + 0.0, 0.12, 0.14);
        this.tone(ctx, 'sine', 196.0, 190, now + 0.22, 0.12, 0.13);
        this.tone(ctx, 'sine', 146.83, 142, now + 0.48, 0.12, 0.14);
        this.tone(ctx, 'sine', 196.0, 130.81, now + 0.76, 0.18, 0.14);
        break;
      }

      case 'prank_surprise':
        // Comedic double-take "BWUH?!" horn + dizzy star sparkle
        this.tone(ctx, 'sawtooth', 480, 210, now, 0.11, 0.14);
        this.tone(ctx, 'square', 220, 620, now + 0.09, 0.12, 0.11);
        this.tone(ctx, 'sine', 960, 1480, now + 0.16, 0.14, 0.09);
        break;

      case 'prank_land':
        // Goofy rubbery boing-splat landing
        this.tone(ctx, 'triangle', 180, 72, now, 0.11, 0.16);
        this.tone(ctx, 'sine', 140, 420, now + 0.07, 0.14, 0.14);
        this.tone(ctx, 'sine', 380, 220, now + 0.18, 0.11, 0.1);
        break;

      case 'crowd_laugh':
        // Layered rhythmic crowd chuckles + canteen cheering
        this.noise(ctx, now, 0.11, 0.09, 1250);
        this.noise(ctx, now + 0.13, 0.11, 0.1, 1420);
        this.noise(ctx, now + 0.26, 0.13, 0.1, 1180);
        this.noise(ctx, now + 0.4, 0.24, 0.09, 1080);
        this.tone(ctx, 'triangle', 460, 380, now + 0.02, 0.09, 0.06);
        this.tone(ctx, 'triangle', 510, 410, now + 0.15, 0.09, 0.06);
        this.tone(ctx, 'triangle', 440, 340, now + 0.28, 0.1, 0.06);
        break;

      case 'slip':
        this.tone(ctx, 'sine', 680, 220, now, 0.18, 0.13);
        this.tone(ctx, 'sine', 240, 520, now + 0.12, 0.12, 0.09);
        break;
      case 'freeze':
        this.tone(ctx, 'sine', 1240, 1780, now, 0.18, 0.11);
        this.tone(ctx, 'triangle', 880, 1320, now + 0.06, 0.22, 0.08);
        break;
      case 'stumble':
        this.tone(ctx, 'triangle', 260, 90, now, 0.16, 0.14);
        break;
      case 'ko':
        // Round Ghee Khatam knockout drum crash + brass sting + studio Hindi announcer MP3!
        this.tone(ctx, 'sawtooth', 195, 38, now, 0.58, 0.25);
        this.tone(ctx, 'triangle', 440, 220, now + 0.04, 0.28, 0.18);
        this.noise(ctx, now, 0.28, 0.22, 460);
        this.playVoiceClip('ghee_khatam');
        break;
      case 'round_start':
        // Double school/boxing ring bell chime
        this.tone(ctx, 'triangle', 587.33, 587.33, now, 0.11, 0.16);
        this.tone(ctx, 'triangle', 880, 880, now + 0.14, 0.24, 0.18);
        this.tone(ctx, 'sine', 1760, 1320, now + 0.14, 0.22, 0.09);
        break;
      case 'crowd_cheer':
        this.noise(ctx, now, 0.28, 0.08, 1100);
        break;
    }
  }

  private superFlashCue(ctx: AudioContext, startTime: number): void {
    // Arcade Super-Flash dramatic metallic "SHING!" + chest sub punch
    this.tone(ctx, 'sine', 135, 38, startTime, 0.19, 0.24);
    this.tone(ctx, 'triangle', 1567.98, 2637.02, startTime, 0.18, 0.17);
    this.tone(ctx, 'sine', 2093.0, 3135.96, startTime + 0.02, 0.16, 0.12);
  }

  private getOutputNode(ctx: AudioContext): AudioNode {
    return this.masterGain ?? ctx.destination;
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    volume: number
  ): void {
    this.activeVoices += 1;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, startFreq), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), startTime + duration);
    gain.gain.setValueAtTime(Math.max(0.001, volume), startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.getOutputNode(ctx));
    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      osc.disconnect();
      gain.disconnect();
    };
  }

  private noise(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    volume: number,
    filterFreq: number
  ): void {
    this.activeVoices += 1;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, startTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, volume), startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOutputNode(ctx));
    src.start(startTime);
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }
}
