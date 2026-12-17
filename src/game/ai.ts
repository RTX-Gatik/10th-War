import { FIGHTER_ROSTER } from './roster';
import type { AIDifficulty, FighterState, InputSnapshot } from './types';

type AIState = 'neutral' | 'approach' | 'pressure' | 'defend' | 'retreat' | 'punish';

export class FighterAI {
  private difficulty: AIDifficulty;
  private state: AIState = 'neutral';
  private decisionCooldown = 0;
  private comboStep = 0;
  private rngSeed: number;

  constructor(difficulty: AIDifficulty = 'medium', seed = 1337) {
    this.difficulty = difficulty;
    this.rngSeed = seed;
  }

  setDifficulty(diff: AIDifficulty): void {
    this.difficulty = diff;
  }

  private rand(): number {
    this.rngSeed = (this.rngSeed * 1664525 + 1013904223) >>> 0;
    return this.rngSeed / 4294967296;
  }

  fillInput(
    self: FighterState,
    opponent: FighterState,
    out: InputSnapshot
  ): void {
    // Reset output in-place (zero GC)
    out.left = false;
    out.right = false;
    out.up = false;
    out.down = false;
    out.sprint = false;
    out.block = false;
    out.light = false;
    out.heavy = false;
    out.kick = false;
    out.special = false;
    out.justUp = false;
    out.justLight = false;
    out.justHeavy = false;
    out.justKick = false;
    out.justSpecial = false;

    const cfg = FIGHTER_ROSTER[self.id];
    const oppCfg = FIGHTER_ROSTER[opponent.id];
    const dx = opponent.x - self.x;
    const dist = Math.abs(dx);
    const towardLeft = dx < 0;

    // Difficulty parameters
    const reactDelay =
      this.difficulty === 'easy' ? 24 : this.difficulty === 'medium' ? 12 : 5;
    const blockChance =
      this.difficulty === 'easy' ? 0.2 : this.difficulty === 'medium' ? 0.52 : 0.8;
    const specialChance =
      this.difficulty === 'easy' ? 0.14 : this.difficulty === 'medium' ? 0.34 : 0.62;
    const aggression =
      this.difficulty === 'easy' ? 0.35 : this.difficulty === 'medium' ? 0.62 : 0.84;

    const idealRange = 88 * cfg.reachMultiplier;
    const closeRange = 64 * cfg.reachMultiplier;

    // Immediate punish opportunities (frozen Elu, stumbled Brush, slipped/confused opponent, or Topaar Teju 3-combo finisher!)
    const oppVulnerable =
      opponent.state === 'frozen' ||
      opponent.state === 'stumble' ||
      opponent.state === 'slip' ||
      opponent.state === 'confused';

    const canUseSpecial =
      self.specialsUsed < 2 &&
      self.meter >= cfg.attacks.special.meterCost &&
      self.specialCooldownTicks === 0 &&
      opponent.activeAttack !== 'special';

    const tejuFinisherReady =
      Boolean(oppCfg.comboFinisherVulnerable) &&
      opponent.completedCombosReceived >= 3 &&
      canUseSpecial;

    if (this.decisionCooldown > 0) {
      this.decisionCooldown -= 1;
    }

    // Reactive blocking when opponent swings nearby
    if (
      opponent.activeAttack !== null &&
      dist < idealRange + 75 &&
      self.grounded &&
      this.decisionCooldown <= 0
    ) {
      if (this.rand() < blockChance) {
        this.state = 'defend';
        this.decisionCooldown = reactDelay + 6;
      }
    }

    // State selection when cooldown expires
    if (this.decisionCooldown <= 0) {
      if (tejuFinisherReady && dist < 340) {
        this.state = 'punish';
        this.decisionCooldown = 14;
      } else if (oppVulnerable) {
        this.state = 'punish';
        this.decisionCooldown = 12;
      } else if (dist > idealRange + 45) {
        const r = this.rand();
        if (canUseSpecial && r < specialChance * 0.45 && dist < 440) {
          this.state = 'punish';
          this.decisionCooldown = reactDelay + 12;
        } else if (r < aggression + 0.15) {
          this.state = 'approach';
          this.decisionCooldown = reactDelay + 10;
        } else {
          this.state = 'neutral';
          this.decisionCooldown = reactDelay + 14;
        }
      } else if (dist <= idealRange + 45) {
        const r = this.rand();
        if (r < aggression) {
          this.state = 'pressure';
          this.comboStep = 0;
          this.decisionCooldown = reactDelay + 6;
        } else if (r < aggression + 0.25) {
          this.state = 'retreat';
          this.decisionCooldown = reactDelay + 10;
        } else {
          this.state = 'defend';
          this.decisionCooldown = reactDelay + 8;
        }
      }
    }

    // Execute state policy
    switch (this.state) {
      case 'approach': {
        if (towardLeft) out.left = true;
        else out.right = true;
        // Kutta conserves stamina when low so he avoids unnecessary exhaustion
        const canSprint = !cfg.hasSprintStamina || (!self.exhausted && self.stamina > 35);
        if (dist > 220 && canSprint && this.difficulty !== 'easy') {
          out.sprint = true;
        }
        // Occasional jump-in approach
        if (dist > 150 && dist < 240 && self.grounded && this.rand() < 0.025) {
          out.up = true;
          out.justUp = true;
        }
        break;
      }

      case 'retreat': {
        if (towardLeft) out.right = true;
        else out.left = true;
        break;
      }

      case 'defend': {
        out.block = true;
        if (opponent.activeAttack === 'kick') {
          out.down = true;
        }
        break;
      }

      case 'punish': {
        if (
          tejuFinisherReady ||
          (canUseSpecial &&
            dist < 380 &&
            !(self.id === 'bacchesh' && opponent.state === 'confused'))
        ) {
          out.special = true;
          out.justSpecial = true;
          this.state = 'neutral';
          this.decisionCooldown = reactDelay + 18;
        } else if (dist > idealRange) {
          if (towardLeft) out.left = true;
          else out.right = true;
        } else {
          out.heavy = true;
          out.justHeavy = true;
          this.state = 'pressure';
          this.decisionCooldown = reactDelay + 10;
        }
        break;
      }

      case 'pressure': {
        if (!self.grounded) {
          // Aerial jump attack on descent
          if (self.vy > 0 && dist < 110) {
            out.light = true;
            out.justLight = true;
          }
          break;
        }

        if (dist > idealRange + 15) {
          if (towardLeft) out.left = true;
          else out.right = true;
          break;
        }

        // Matchup awareness: exploit Aloo's low-block weakness!
        if (oppCfg.cannotBlockLow && this.rand() < (this.difficulty === 'hard' ? 0.45 : 0.25)) {
          out.kick = true;
          out.justKick = true;
          this.decisionCooldown = reactDelay + 8;
          break;
        }

        // Structured cancel string: Light -> Kick -> Heavy/Special
        if (this.comboStep === 0 && dist <= closeRange + 28) {
          out.light = true;
          out.justLight = true;
          this.comboStep = 1;
          this.decisionCooldown = this.difficulty === 'hard' ? 7 : 12;
        } else if (this.comboStep === 1) {
          if (this.rand() < 0.55) {
            out.kick = true;
            out.justKick = true;
          } else {
            out.heavy = true;
            out.justHeavy = true;
          }
          this.comboStep = 2;
          this.decisionCooldown = this.difficulty === 'hard' ? 10 : 16;
        } else {
          if (canUseSpecial && this.rand() < specialChance) {
            out.special = true;
            out.justSpecial = true;
          } else {
            out.heavy = true;
            out.justHeavy = true;
          }
          this.comboStep = 0;
          this.state = 'neutral';
          this.decisionCooldown = reactDelay + 14;
        }
        break;
      }

      case 'neutral':
      default: {
        // Gentle spacing micro-walk
        if (dist > idealRange + 80) {
          if (towardLeft) out.left = true;
          else out.right = true;
        } else if (dist < 48) {
          if (towardLeft) out.right = true;
          else out.left = true;
        }
        break;
      }
    }
  }
}
