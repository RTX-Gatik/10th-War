import type { CrowdMood, Spectator } from './types';

export interface CrowdController {
  spectators: Spectator[];
  mood: CrowdMood;
  moodTimerTicks: number;
  sharedTick: number;
}

const SHIRT_COLORS = [
  '#D97706',
  '#2563EB',
  '#059669',
  '#9333EA',
  '#DC2626',
  '#E11D48',
  '#0D9488',
  '#CA8A04',
  '#4F46E5',
  '#EA580C',
];

const SKIN_TONES = ['#F2C9A8', '#E5B692', '#D49E76', '#C68B63', '#F5D3B8'];
const HAIR_COLORS = ['#1C1917', '#292524', '#3F2A1D', '#1E293B', '#451A03'];

const PROPS: Array<Spectator['prop']> = [
  'phone',
  'sign',
  'samosa',
  'none',
  'pompom',
  'chai',
  'phone',
  'sign',
  'none',
  'pompom',
  'samosa',
  'phone',
  'sign',
  'chai',
];
const SIGN_WORDS = ['10-B!', 'CHAI!', 'KO?!', 'OP!!', 'VIRAL', 'MAAR!', 'HYPE!', 'SHOT!'];
const HEADWEARS: Array<Spectator['headwear']> = ['none', 'cap', 'none', 'headband', 'none', 'cap'];

export function createCrowdController(): CrowdController {
  // 32 lively students packed across 3 depth rows behind the fighting plane!
  const xs = [
    -615, -578, -540, -502, -464, -425, -386, -348,
    -310, -272, -234, -196, -158, -120, -82, -44,
    -6, 32, 70, 108, 146, 184, 222, 260,
    298, 336, 374, 412, 450, 488, 526, 566, 606,
  ];
  const spectators: Spectator[] = xs.map((x, idx) => {
    const seed = (idx * 37 + 13) % 100;
    const row = idx % 3; // 0 = front, 1 = mid, 2 = back
    const rowY = row === 2 ? -34 : row === 1 ? -20 : -6;
    const rowScale = row === 2 ? 0.78 : row === 1 ? 0.88 : 0.98;
    return {
      x: x + ((seed % 11) - 5),
      y: rowY,
      height: 76 + (seed % 16),
      shirtColor: SHIRT_COLORS[idx % SHIRT_COLORS.length],
      accentColor: idx % 2 === 0 ? '#FEF3C7' : '#F8FAFC',
      hairColor: HAIR_COLORS[idx % HAIR_COLORS.length],
      skinColor: SKIN_TONES[idx % SKIN_TONES.length],
      phaseOffset: (idx * 17 + (seed % 11)) % 60,
      hairStyle: (idx % 3) as 0 | 1 | 2,
      hasGlasses: idx % 5 === 2,
      prop: PROPS[idx % PROPS.length],
      signText: SIGN_WORDS[idx % SIGN_WORDS.length],
      headwear: HEADWEARS[idx % HEADWEARS.length],
      flashTimer: 0,
      depthScale: rowScale,
      hypeBubble: '',
      hypeBubbleTimer: 0,
    };
  });
  // Sort back-to-front so front row cleanly overlaps back row
  spectators.sort((a, b) => a.y - b.y);

  return {
    spectators,
    mood: 'idle_cheer',
    moodTimerTicks: 0,
    sharedTick: 0,
  };
}

const HYPE_WORDS = ['OOH!', 'HYPE!', 'DAMN!', 'OHHH!', 'FIRE!', 'VIRAL!', 'DHISHOOM!'];

/**
 * Triggers the 2.5s (150 ticks at 60Hz) Spectator HYPE cheering state when comboCount >= 4.
 * Assigns energetic exclamation bubbles ("OOH!", "HYPE!", "DAMN!") above random spectators.
 */
export function triggerCrowdHype(crowd: CrowdController, durationTicks = 150): void {
  crowd.mood = 'hype';
  crowd.moodTimerTicks = Math.max(crowd.moodTimerTicks, durationTicks);
  spawnRandomHypeBubbles(crowd, 4);
  triggerPhoneFlashes(crowd);
}

function triggerPhoneFlashes(crowd: CrowdController): void {
  for (let i = 0; i < crowd.spectators.length; i++) {
    const s = crowd.spectators[i];
    if (s.prop === 'phone') {
      s.flashTimer = 10 + (i % 5) * 4;
    }
  }
}

function spawnRandomHypeBubbles(crowd: CrowdController, count: number): void {
  const total = crowd.spectators.length;
  for (let n = 0; n < count; n++) {
    const idx = Math.floor(Math.random() * total);
    const s = crowd.spectators[idx];
    s.hypeBubble = HYPE_WORDS[Math.floor(Math.random() * HYPE_WORDS.length)];
    s.hypeBubbleTimer = 54 + Math.floor(Math.random() * 42);
  }
}

export function triggerCrowdReaction(
  crowd: CrowdController,
  mood: CrowdMood,
  durationTicks = 95
): void {
  // Higher-intensity events override lower ones
  const priority: Record<CrowdMood, number> = {
    idle_cheer: 0,
    applause: 1,
    laugh: 2,
    shock: 3,
    hype: 4,
    celebrate: 5,
  };
  if (crowd.moodTimerTicks <= 0 || priority[mood] >= priority[crowd.mood]) {
    crowd.mood = mood;
    crowd.moodTimerTicks = durationTicks;
    if (mood === 'hype') {
      spawnRandomHypeBubbles(crowd, 4);
    }
    if (mood === 'shock' || mood === 'celebrate' || mood === 'hype') {
      triggerPhoneFlashes(crowd);
    }
  }
}

export function updateCrowd(crowd: CrowdController): void {
  crowd.sharedTick = (crowd.sharedTick + 1) % 36000;

  for (let i = 0; i < crowd.spectators.length; i++) {
    const s = crowd.spectators[i];
    if (s.flashTimer > 0) {
      s.flashTimer -= 1;
    }
    if (s.hypeBubbleTimer > 0) {
      s.hypeBubbleTimer -= 1;
      if (s.hypeBubbleTimer === 0) {
        s.hypeBubble = '';
      }
    }
  }

  if (crowd.moodTimerTicks > 0) {
    crowd.moodTimerTicks -= 1;
    // Periodically pop fresh speech bubbles on random spectators throughout the 2.5s HYPE cheer
    if (crowd.mood === 'hype' && crowd.moodTimerTicks % 32 === 0 && crowd.moodTimerTicks > 16) {
      spawnRandomHypeBubbles(crowd, 2);
    }
    if (crowd.moodTimerTicks <= 0) {
      crowd.mood = 'idle_cheer';
    }
  }
}
