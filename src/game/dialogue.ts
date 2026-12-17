import type { FighterId } from './types';

export interface DialogueLine {
  character: string;
  situation: string;
  hinglish: string;
  english: string;
}

export interface RoundCallout {
  announcement: string;
  subAnnouncement: string;
  hinglish: string;
  english: string;
}

/** 1. School-themed Round Start Announcer Callouts */
export const ROUND_START_CALLOUTS: RoundCallout[] = [
  {
    announcement: 'PERIOD 1... FIGHT!',
    subAnnouncement: 'Bell baj gayi — shuru ho jao!',
    hinglish: 'Period 1... Fight!',
    english: 'Period 1... Fight!',
  },
  {
    announcement: 'RECESS BELL... GO!',
    subAnnouncement: 'Canteen khali karo, ladai shuru!',
    hinglish: 'Recess Bell... Go!',
    english: 'Recess Bell... Go!',
  },
  {
    announcement: 'FINAL PERIOD... SHOWDOWN!',
    subAnnouncement: 'Aaj hisaab barabar hoga!',
    hinglish: 'Final Period... Showdown!',
    english: 'Final Period... Showdown!',
  },
  {
    announcement: 'PT PERIOD... BRAWL!',
    subAnnouncement: 'Sir chai peene gaye hain — maaro!',
    hinglish: 'PT Period... Brawl!',
    english: 'PT Period... Brawl!',
  },
];

/** 2. Authentic Indian High School Pre-Fight Character Banter (2 lines per fighter) */
export const PRE_FIGHT_BANTER: Record<FighterId, DialogueLine[]> = {
  gg: [
    {
      character: 'GG',
      situation: 'Pre-Fight (Adjusting Glasses)',
      hinglish: 'Formula galat laga diya tune... ab Bada Wala G kha!',
      english: 'You used the wrong formula... now eat my Giant G!',
    },
    {
      character: 'GG',
      situation: 'Pre-Fight (Adjusting Glasses)',
      hinglish: 'Chashma seedha karne de, teri copy abhi check karta hoon!',
      english: 'Let me adjust my glasses, I am about to grade your paper right now!',
    },
  ],
  bacchesh: [
    {
      character: 'Bacchesh',
      situation: 'Pre-Fight (Canteen Prankster)',
      hinglish: 'Teri uniform pe sambar giraunga, pakad ke dikha!',
      english: 'I am going to spill sambar on your uniform, try catching me!',
    },
    {
      character: 'Bacchesh',
      situation: 'Pre-Fight (Canteen Prankster)',
      hinglish: 'Height chhoti hai, par prank full syllabus ke bahar hai!',
      english: 'I might be short, but my prank is completely out of syllabus!',
    },
  ],
  aloo: [
    {
      character: 'Aloo',
      situation: 'Pre-Fight (Tall Backbencher)',
      hinglish: 'Bahar mil school gate pe, abhi batata hoon!',
      english: 'Meet me outside at the school gate, I will show you!',
    },
    {
      character: 'Aloo',
      situation: 'Pre-Fight (Tall Backbencher)',
      hinglish: 'Oye chhotu, upar dekh — yahan se pankha haath mein aata hai!',
      english: 'Hey shorty, look up — I can touch the ceiling fan from here!',
    },
  ],
  kutta: [
    {
      character: 'Kutta',
      situation: 'Pre-Fight (Sprinter)',
      hinglish: 'Pakad ke dikha! Main toh recess mein bhi full sprint maarta hoon!',
      english: 'Try catching me! I even sprint at full speed during recess!',
    },
    {
      character: 'Kutta',
      situation: 'Pre-Fight (Sprinter)',
      hinglish: 'Palkein jhapki nahi ki mera samosa aur teri HP dono gayab!',
      english: 'Blink once and both my samosa and your HP will vanish!',
    },
  ],
  elu: [
    {
      character: 'Elu',
      situation: 'Pre-Fight (Freeze Master)',
      hinglish: 'Thanda paani piya hai maine, ab tera dimaag freeze karunga!',
      english: 'I just drank ice water, now I am going to freeze your brain!',
    },
    {
      character: 'Elu',
      situation: 'Pre-Fight (Freeze Master)',
      hinglish: 'Hoodie tight hai, mood cold hai — zyada hawa mat dikha!',
      english: 'Hoodie is sharp, mood is icy — do not act too cocky!',
    },
  ],
  brush: [
    {
      character: 'Brush',
      situation: 'Pre-Fight (Clumsy Art Rebel)',
      hinglish: 'Tere muh pe poster colour maar ke drawing bana dunga!',
      english: 'I will slap poster paint on your face and turn you into art!',
    },
    {
      character: 'Brush',
      situation: 'Pre-Fight (Clumsy Art Rebel)',
      hinglish: 'Ruk jaa bhai, pehle shoelace baandh loon — phir pitai pakki!',
      english: 'Hold on bro, let me tie my shoelace first — then the beating is guaranteed!',
    },
  ],
  teju: [
    {
      character: 'Tejpav',
      situation: 'Pre-Fight (Canteen Boss)',
      hinglish: 'Canteen ka asli monitor main hoon, line mein lag jaa!',
      english: 'I am the real canteen boss, get back in line!',
    },
    {
      character: 'Tejpav',
      situation: 'Pre-Fight (Canteen Boss)',
      hinglish: 'Chashma utaarna bhi nahi padega, ek shot mein chhutti!',
      english: 'I will not even need to take off my shades, one hit and class is dismissed!',
    },
  ],
  landu: [
    {
      character: 'Landu',
      situation: 'Pre-Fight (Supreme Boss)',
      hinglish: 'Mantra shuru hone de... lauden bhujem bolte hi tera game khatam!',
      english: 'Wait till the chant starts... the second Lauden Bhujem drops, your game is over!',
    },
    {
      character: 'Landu',
      situation: 'Pre-Fight (Supreme Boss)',
      hinglish: 'Pocket mein laal-neela pen aur aankhon mein laser — aaj final attendance lagegi!',
      english: 'Red and blue pens in the pocket, laser beams in the eyes — final attendance is today!',
    },
  ],
};

/** 3. Short 1–2 Word Hit & Counter-Hit Exclamations */
export const HEAVY_HIT_EXCLAMATIONS: DialogueLine[] = [
  { character: 'Fighter', situation: 'Heavy Hit Taken', hinglish: 'AREY YAAR!', english: 'Oh man!' },
  { character: 'Fighter', situation: 'Heavy Hit Taken', hinglish: 'LAG GAYI!', english: 'That landed!' },
  { character: 'Fighter', situation: 'Heavy Hit Taken', hinglish: 'OYE HOYE!', english: 'Whoa, big hit!' },
  { character: 'Fighter', situation: 'Heavy Hit Taken', hinglish: 'BAAP RE!', english: 'Good grief!' },
];

export const COUNTER_HIT_EXCLAMATIONS: DialogueLine[] = [
  { character: 'Fighter', situation: 'Counter-Hit Landed', hinglish: 'PAKDA GAYA!', english: 'Caught red-handed!' },
  { character: 'Fighter', situation: 'Counter-Hit Landed', hinglish: 'SEEDHA MUH PE!', english: 'Right in the face!' },
  { character: 'Fighter', situation: 'Counter-Hit Landed', hinglish: 'KHATAM!', english: 'Finished!' },
  { character: 'Fighter', situation: 'Counter-Hit Landed', hinglish: 'GALAT MOVE!', english: 'Wrong move!' },
];

/** 4. Match End, Victory & Time-Out Callouts */
export const VICTORY_CALLOUTS: DialogueLine[] = [
  { character: 'Announcer', situation: 'Match Victory', hinglish: 'Class Topper!', english: 'Top of the class!' },
  { character: 'Announcer', situation: 'Match Victory', hinglish: 'First Rank!', english: 'First rank secured!' },
  { character: 'Announcer', situation: 'Match Victory', hinglish: 'Staff Room chal!', english: 'Off to the staff room!' },
  { character: 'Announcer', situation: 'Match Victory', hinglish: 'Principal ke paas jaa!', english: 'Go report to the Principal!' },
];

export const TIMEOUT_CALLOUTS: DialogueLine[] = [
  { character: 'Announcer', situation: 'Time Out / Draw', hinglish: 'Bell baj gayi, bhago!', english: 'The bell rang, scatter!' },
  { character: 'Announcer', situation: 'Time Out / Draw', hinglish: 'PT sir aa rahe hain!', english: 'The P.E. teacher is coming!' },
];

export function getRoundStartCallout(roundNumber: number, isTraining: boolean): RoundCallout {
  if (isTraining) {
    return {
      announcement: 'PRACTICE PERIOD!',
      subAnnouncement: 'Free canteen sparring — test your combos!',
      hinglish: 'Practice Period — khul ke haath saaf kar!',
      english: 'Practice Period — warm up your combos freely!',
    };
  }
  const idx = Math.max(0, roundNumber - 1) % ROUND_START_CALLOUTS.length;
  return ROUND_START_CALLOUTS[idx];
}

export function getPreFightBanter(fighterId: FighterId, roundNumber: number): DialogueLine {
  const lines = PRE_FIGHT_BANTER[fighterId];
  return lines[Math.max(0, roundNumber - 1) % lines.length];
}

export function pickVictoryCallout(seed: number): DialogueLine {
  return VICTORY_CALLOUTS[Math.abs(seed) % VICTORY_CALLOUTS.length];
}

export function pickTimeoutCallout(seed: number): DialogueLine {
  return TIMEOUT_CALLOUTS[Math.abs(seed) % TIMEOUT_CALLOUTS.length];
}

export function pickCounterExclamation(seed: number): DialogueLine {
  return COUNTER_HIT_EXCLAMATIONS[Math.abs(seed) % COUNTER_HIT_EXCLAMATIONS.length];
}

export function pickHeavyExclamation(seed: number): DialogueLine {
  return HEAVY_HIT_EXCLAMATIONS[Math.abs(seed) % HEAVY_HIT_EXCLAMATIONS.length];
}
