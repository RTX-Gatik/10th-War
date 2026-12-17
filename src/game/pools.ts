import type {
  Afterimage,
  AnimationState,
  FighterId,
  FloatingText,
  Particle,
  ParticleKind,
  Projectile,
} from './types';

export class ParticlePool {
  readonly items: Particle[];
  private cursor = 0;

  constructor(capacity = 240) {
    this.items = new Array<Particle>(capacity);
    for (let i = 0; i < capacity; i++) {
      this.items[i] = {
        active: false,
        kind: 'spark',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        endSize: 0,
        life: 0,
        maxLife: 1,
        color: '#ffffff',
        gravity: 0,
        rotation: 0,
        vRot: 0,
      };
    }
  }

  clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }

  spawn(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    endSize: number,
    maxLife: number,
    color: string,
    gravity = 0.25,
    rotation = 0,
    vRot = 0
  ): void {
    const len = this.items.length;
    let p = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % len;
    // Prefer an inactive slot if nearby
    for (let i = 0; i < 8 && p.active; i++) {
      p = this.items[this.cursor];
      this.cursor = (this.cursor + 1) % len;
    }
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.endSize = endSize;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.gravity = gravity;
    p.rotation = rotation;
    p.vRot = vRot;
  }

  spawnHitBurst(x: number, y: number, color: string, count = 14, dirX = 1): void {
    // Central expanding impact ring
    this.spawn('ring', x, y, 0, 0, 12, 64, 14, color, 0, 0, 0);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.9;
      const speed = 4 + Math.random() * 9;
      const angle = (dirX >= 0 ? 0 : Math.PI) + spread;
      this.spawn(
        'spark',
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 1.5,
        5 + Math.random() * 6,
        1,
        12 + Math.floor(Math.random() * 12),
        i % 3 === 0 ? '#FFFBEB' : color,
        0.22,
        angle,
        0
      );
    }
  }

  spawnPaintSplash(x: number, y: number, count = 22): void {
    this.spawn('ring', x, y, 0, 0, 18, 92, 18, '#F43F9E', 0, 0, 0);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.5 + Math.random() * 8.5;
      this.spawn(
        'paint',
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 3,
        6 + Math.random() * 9,
        2,
        24 + Math.floor(Math.random() * 20),
        i % 3 === 0 ? '#F9A8D4' : '#EC4899',
        0.32,
        Math.random() * 6.28,
        (Math.random() - 0.5) * 0.25
      );
    }
  }

  spawnPurpleShockwave(x: number, y: number): void {
    this.spawn('ring', x, y, 0, 0, 20, 128, 22, '#A855F7', 0, 0, 0);
    this.spawn('ring', x, y, 0, 0, 10, 82, 16, '#F5D0FE', 0, 0, 0);
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2 + Math.random() * 0.2;
      const speed = 3.5 + Math.random() * 8.5;
      this.spawn(
        'energy',
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        7 + Math.random() * 6,
        1,
        18 + Math.floor(Math.random() * 14),
        i % 2 === 0 ? '#C084FC' : '#7E22CE',
        0.04,
        angle,
        0.1
      );
    }
  }

  spawnSmokePoof(x: number, y: number, count = 16): void {
    this.spawn('ring', x, y, 0, 0, 14, 72, 16, 'rgba(226, 232, 240, 0.85)', 0, 0, 0);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 1.6 + Math.random() * 4.4;
      this.spawn(
        'smoke',
        x + (Math.random() - 0.5) * 18,
        y + (Math.random() - 0.5) * 18,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd * 0.7 - 0.9,
        12 + Math.random() * 12,
        24 + Math.random() * 10,
        20 + Math.floor(Math.random() * 14),
        i % 3 === 0 ? '#F1F5F9' : i % 3 === 1 ? '#CBD5E1' : '#94A3B8',
        -0.04,
        Math.random() * 6.28,
        (Math.random() - 0.5) * 0.08
      );
    }
  }

  spawnFlowerBurst(x: number, y: number, count = 18): void {
    const petalColors = ['#F472B6', '#FBBF24', '#38BDF8', '#FB7185', '#C084FC', '#34D399'];
    this.spawn('ring', x, y, 0, 0, 14, 80, 16, '#F472B6', 0, 0, 0);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 6.5;
      this.spawn(
        'petal',
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 2.2,
        7 + Math.random() * 5,
        3,
        24 + Math.floor(Math.random() * 16),
        petalColors[i % petalColors.length],
        0.14,
        Math.random() * 6.28,
        (Math.random() - 0.5) * 0.28
      );
    }
  }

  spawnDust(x: number, y: number, count = 5, dirX = 0): void {
    for (let i = 0; i < count; i++) {
      this.spawn(
        'dust',
        x + (Math.random() - 0.5) * 26,
        y - 2,
        dirX * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.4,
        -0.8 - Math.random() * 2.2,
        6 + Math.random() * 7,
        18,
        14 + Math.floor(Math.random() * 10),
        'rgba(229, 212, 186, 0.7)',
        -0.02,
        0,
        0
      );
    }
  }

  update(): void {
    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      if (!p.active) continue;
      p.life -= 1;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      if (p.kind === 'paint' && p.y > 0) {
        p.y = 0;
        p.vx *= 0.6;
        p.vy = 0;
      }
      p.rotation += p.vRot;
    }
  }
}

export class ProjectilePool {
  readonly items: Projectile[];

  constructor(capacity = 24) {
    this.items = new Array<Projectile>(capacity);
    for (let i = 0; i < capacity; i++) {
      this.items[i] = {
        active: false,
        ownerSlot: 0,
        ownerId: 'gg',
        kind: 'purple_g',
        x: 0,
        y: 0,
        prevX: 0,
        prevY: 0,
        vx: 0,
        vy: 0,
        gravity: 0,
        radius: 26,
        damage: 100,
        chipDamage: 15,
        hitStun: 24,
        knockbackX: 10,
        knockbackY: -4,
        hitStop: 5,
        lifeTicks: 0,
        maxLifeTicks: 90,
        causesSlip: false,
        causesKnockdown: false,
        isSpecial: true,
        hitGroundBehavior: 'none',
        variantSeed: 0,
        color: '#9333EA',
        secondaryColor: '#F3E8FF',
        rotation: 0,
      };
    }
  }

  clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }

  spawn(
    config: Omit<Projectile, 'active' | 'prevX' | 'prevY' | 'rotation' | 'gravity' | 'causesKnockdown' | 'hitGroundBehavior' | 'variantSeed'> &
      Partial<Pick<Projectile, 'gravity' | 'causesKnockdown' | 'hitGroundBehavior' | 'variantSeed'>>
  ): Projectile | null {
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (!item.active) {
        item.active = true;
        item.ownerSlot = config.ownerSlot;
        item.ownerId = config.ownerId;
        item.kind = config.kind;
        item.x = config.x;
        item.y = config.y;
        item.prevX = config.x;
        item.prevY = config.y;
        item.vx = config.vx;
        item.vy = config.vy;
        item.gravity = config.gravity ?? 0;
        item.radius = config.radius;
        item.damage = config.damage;
        item.chipDamage = config.chipDamage;
        item.hitStun = config.hitStun;
        item.knockbackX = config.knockbackX;
        item.knockbackY = config.knockbackY;
        item.hitStop = config.hitStop;
        item.lifeTicks = config.lifeTicks;
        item.maxLifeTicks = config.maxLifeTicks;
        item.causesSlip = config.causesSlip;
        item.causesKnockdown = config.causesKnockdown ?? false;
        item.isSpecial = config.isSpecial;
        item.hitGroundBehavior = config.hitGroundBehavior ?? 'none';
        item.variantSeed = config.variantSeed ?? 0;
        item.color = config.color;
        item.secondaryColor = config.secondaryColor;
        item.rotation = 0;
        return item;
      }
    }
    return null;
  }
}

export class FloatingTextPool {
  readonly items: FloatingText[];
  private cursor = 0;

  constructor(capacity = 24) {
    this.items = new Array<FloatingText>(capacity);
    for (let i = 0; i < capacity; i++) {
      this.items[i] = {
        active: false,
        x: 0,
        y: 0,
        vy: -1.4,
        text: '',
        subText: '',
        color: '#FEF3C7',
        scale: 1,
        life: 0,
        maxLife: 45,
      };
    }
  }

  clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }

  spawn(x: number, y: number, text: string, color: string, scale = 1, subText = '', maxLife = 44): void {
    const item = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    item.active = true;
    item.x = x;
    item.y = y;
    item.vy = -1.55;
    item.text = text;
    item.subText = subText;
    item.color = color;
    item.scale = scale;
    item.life = maxLife;
    item.maxLife = maxLife;
  }

  update(): void {
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (!item.active) continue;
      item.life -= 1;
      if (item.life <= 0) {
        item.active = false;
        continue;
      }
      item.y += item.vy;
      item.vy *= 0.94;
    }
  }
}

export class AfterimagePool {
  readonly items: Afterimage[];
  private cursor = 0;

  constructor(capacity = 36) {
    this.items = new Array<Afterimage>(capacity);
    for (let i = 0; i < capacity; i++) {
      this.items[i] = {
        active: false,
        slot: 0,
        fighterId: 'gg',
        x: 0,
        y: 0,
        facing: 1,
        state: 'idle',
        stateTick: 0,
        scaleX: 1,
        scaleY: 1,
        tint: '#C084FC',
        life: 0,
        maxLife: 12,
      };
    }
  }

  clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }

  spawn(
    slot: 0 | 1,
    fighterId: FighterId,
    x: number,
    y: number,
    facing: 1 | -1,
    state: AnimationState,
    stateTick: number,
    scaleX: number,
    scaleY: number,
    tint: string,
    maxLife = 12
  ): void {
    const item = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    item.active = true;
    item.slot = slot;
    item.fighterId = fighterId;
    item.x = x;
    item.y = y;
    item.facing = facing;
    item.state = state;
    item.stateTick = stateTick;
    item.scaleX = scaleX;
    item.scaleY = scaleY;
    item.tint = tint;
    item.life = maxLife;
    item.maxLife = maxLife;
  }

  update(): void {
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (!item.active) continue;
      item.life -= 1;
      if (item.life <= 0) {
        item.active = false;
      }
    }
  }
}
