import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_MAX_X,
  ARENA_MIN_X,
  computeComboDamageScale,
  computeComboHitStun,
  FightingGameEngine,
  FIXED_DT,
} from './engine';
import {
  AudioController,
  BACCHESH_CLIP_START_SEC,
  BACCHESH_SPECIAL_BGM_URL,
  LANDU_SPECIAL_BGM_URL,
  MATCH_BGM_URL,
  VOICE_CLIP_URLS,
} from './audio';
import { createEmptyInput } from './input';
import { BOSS_ROSTER_ORDER, FIGHTER_ROSTER } from './roster';

function stepN(
  engine: FightingGameEngine,
  ticks: number,
  p1 = createEmptyInput(),
  p2 = createEmptyInput()
): void {
  for (let i = 0; i < ticks; i++) {
    engine.stepFixed(p1, p2, false);
  }
}

test('fixed timestep clamps large dt spikes after tab switching', () => {
  const engine = new FightingGameEngine('gg', 'bacchesh');
  engine.startMatch('gg', 'bacchesh', 'local_2p', 'medium', true);
  // Simulate a 5-second tab switch spike
  const steps = engine.advanceFrame(5.0, createEmptyInput(), createEmptyInput());
  // MAX_FRAME_DT = 0.05 -> floor(0.05 / (1/60)) = 3 steps max, zero physics tunneling
  assert.ok(steps <= 4 && steps >= 2, `expected clamped steps, got ${steps}`);
  assert.ok(engine.renderAlpha >= 0 && engine.renderAlpha < 1);
});

test('movement, jumping, squash-and-stretch, and arena bounds work cleanly', () => {
  const engine = new FightingGameEngine('gg', 'bacchesh');
  engine.startMatch('gg', 'bacchesh', 'local_2p', 'medium', true);

  // Jump liftoff triggers vertical velocity & stretch
  const jumpIn = createEmptyInput();
  jumpIn.up = true;
  jumpIn.justUp = true;
  engine.stepFixed(jumpIn, createEmptyInput());
  assert.equal(engine.fighters[0].grounded, false);
  assert.ok(engine.fighters[0].vy < 0);
  assert.ok(engine.fighters[0].scaleY > 1.0);

  // Advance until grounded again
  stepN(engine, 60);
  assert.equal(engine.fighters[0].grounded, true);
  assert.equal(engine.fighters[0].y, 0);

  // Walk far left and verify hard arena clamp
  const leftIn = createEmptyInput();
  leftIn.left = true;
  stepN(engine, 200, leftIn);
  assert.ok(engine.fighters[0].x >= ARENA_MIN_X);
  assert.ok(engine.fighters[1].x <= ARENA_MAX_X);
});

test('combo protection applies progressive damage scaling and hitstun decay', () => {
  assert.equal(computeComboDamageScale(1), 1.0);
  assert.ok(computeComboDamageScale(4) < computeComboDamageScale(2));
  assert.equal(computeComboDamageScale(20), 0.35);

  const baseStun = 22;
  assert.ok(computeComboHitStun(baseStun, 5) < computeComboHitStun(baseStun, 2));
});

test('Bacchesh Funny Levitation Prank levitates, confuses opponent temporarily, lands cleanly, and enforces cooldown', () => {
  const bacCfg = FIGHTER_ROSTER.bacchesh;
  const ggCfg = FIGHTER_ROSTER.gg;
  assert.ok(bacCfg.bodyHeight < ggCfg.bodyHeight);
  assert.ok(bacCfg.reachMultiplier < ggCfg.reachMultiplier);

  const engine = new FightingGameEngine('bacchesh', 'gg');
  engine.startMatch('bacchesh', 'gg', 'local_2p', 'medium', true);
  engine.fighters[0].x = -90;
  engine.fighters[1].x = 90;
  engine.fighters[0].meter = 100;

  const sp = createEmptyInput();
  sp.special = true;
  sp.justSpecial = true;
  engine.stepFixed(sp, createEmptyInput());

  assert.equal(engine.fighters[0].prankPhase, 'pose', 'Prank starts with activation pose');
  assert.ok(engine.fighters[0].specialCooldownTicks > 0, 'Prank starts a clear special cooldown');

  let sawLevitation = false;
  let sawConfused = false;
  let sawSillyLand = false;
  let opponentCouldAttackWhileConfused = false;

  const p2Attack = createEmptyInput();
  p2Attack.light = true;
  p2Attack.justLight = true;

  for (let i = 0; i < 340; i++) {
    engine.stepFixed(createEmptyInput(), p2Attack);
    const p1Phase: string = engine.fighters[0].prankPhase;
    if (p1Phase === 'levitate' && engine.fighters[0].y < -40) {
      sawLevitation = true;
    }
    if (engine.fighters[1].state === 'confused') {
      sawConfused = true;
      if (engine.fighters[1].activeAttack !== null) {
        opponentCouldAttackWhileConfused = true;
      }
    }
    if (engine.fighters[0].state === 'silly_land') {
      sawSillyLand = true;
    }
  }

  assert.equal(sawLevitation, true, 'Bacchesh should levitate during Funny Levitation Prank');
  assert.equal(sawConfused, true, 'Opponent should enter confused state');
  assert.equal(opponentCouldAttackWhileConfused, false, 'Confused opponent must be temporarily unable to attack');
  assert.equal(sawSillyLand, true, 'Bacchesh should perform silly landing animation');
  assert.equal(engine.fighters[0].grounded, true, 'Bacchesh must return cleanly to ground');
  assert.equal(engine.fighters[0].y, 0, 'Bacchesh Y position must return to 0');
  assert.equal(engine.fighters[0].prankPhase, 'none', 'prankPhase must reset cleanly');

  // Trying to recast immediately while cooldown is active must be rejected
  engine.fighters[0].meter = 100;
  assert.ok(engine.fighters[0].specialCooldownTicks > 0);
  engine.stepFixed(sp, createEmptyInput());
  assert.notEqual(engine.fighters[0].activeAttack, 'special', 'Cooldown must prevent spamming special');

  // After remaining confusion ticks expire, opponent resumes normal fighting cleanly
  stepN(engine, 120);
  assert.equal(engine.fighters[1].confusedTicks, 0);
  assert.notEqual(engine.fighters[1].state, 'confused');
});

test('Aloo cannot block low attacks while GG can block low attacks', () => {
  const engine = new FightingGameEngine('gg', 'aloo');
  engine.startMatch('gg', 'aloo', 'local_2p', 'medium', true);
  engine.fighters[0].x = -30;
  engine.fighters[1].x = 42;

  const kickIn = createEmptyInput();
  kickIn.kick = true;
  kickIn.justKick = true;
  const blockIn = createEmptyInput();
  blockIn.block = true;

  // Put Aloo into block stance first
  engine.stepFixed(createEmptyInput(), blockIn);
  assert.equal(engine.fighters[1].state, 'block');

  const hpBefore = engine.fighters[1].hp;
  engine.stepFixed(kickIn, blockIn);
  stepN(engine, 12, createEmptyInput(), blockIn);

  // Aloo's guard must be bypassed by low kick (full hitstun + full damage, not chip)
  assert.ok(engine.fighters[1].hp < hpBefore - 30, 'Aloo must take full low kick damage even when blocking');
  assert.equal(engine.fighters[1].state, 'hit_stun');
});

test('Kutta sprint drains stamina and triggers exhaustion slowdown until recovery', () => {
  const engine = new FightingGameEngine('kutta', 'gg');
  engine.startMatch('kutta', 'gg', 'local_2p', 'medium', true);
  engine.fighters[0].x = -480;
  engine.fighters[1].x = 480;

  const sprintIn = createEmptyInput();
  sprintIn.right = true;
  sprintIn.sprint = true;

  stepN(engine, 85, sprintIn);
  assert.equal(engine.fighters[0].exhausted, true, 'Kutta should become exhausted after prolonged sprinting');
  assert.ok(engine.fighters[0].stamina < 45);

  // Rest and confirm stamina recovers and clears exhaustion
  stepN(engine, 120);
  assert.equal(engine.fighters[0].exhausted, false, 'Kutta should recover from exhaustion after resting');
});

test('Elu freezes for exactly 1.75s (105 ticks) every 10s (600 fixed ticks)', () => {
  const engine = new FightingGameEngine('elu', 'gg');
  engine.startMatch('elu', 'gg', 'local_2p', 'medium', true);

  // Advance 599 ticks -> not frozen yet
  stepN(engine, 599);
  assert.equal(engine.fighters[0].state !== 'frozen', true);

  // Tick 600 -> freezes for exactly 105 ticks
  engine.stepFixed(createEmptyInput(), createEmptyInput());
  assert.equal(engine.fighters[0].state, 'frozen');
  assert.equal(engine.fighters[0].freezeRemainingTicks, 105);

  // Advance 104 ticks -> still frozen with 1 tick left
  stepN(engine, 104);
  assert.equal(engine.fighters[0].state, 'frozen');
  assert.equal(engine.fighters[0].freezeRemainingTicks, 1);

  // 105th tick -> thaws cleanly
  engine.stepFixed(createEmptyInput(), createEmptyInput());
  assert.equal(engine.fighters[0].freezeRemainingTicks, 0);
  assert.notEqual(engine.fighters[0].state, 'frozen');
});

test('Brush trips into clumsy stumble once every 10s (600 fixed ticks)', () => {
  const engine = new FightingGameEngine('brush', 'gg');
  engine.startMatch('brush', 'gg', 'local_2p', 'medium', true);

  stepN(engine, 599);
  assert.notEqual(engine.fighters[0].state, 'stumble');

  engine.stepFixed(createEmptyInput(), createEmptyInput());
  assert.equal(engine.fighters[0].state, 'stumble');
  assert.ok(engine.fighters[0].knockdownTicks > 0);
});

test('Tejpav suffers Instant KO on special after 3 completed combos, and ordinary hit resets counter', () => {
  assert.equal(FIGHTER_ROSTER.teju.name, 'Tejpav');
  // Part A: Special after 3 completed combos -> Instant KO
  const engineA = new FightingGameEngine('gg', 'teju');
  engineA.startMatch('gg', 'teju', 'local_2p', 'medium', true);
  engineA.fighters[0].x = -35;
  engineA.fighters[1].x = 40;
  engineA.fighters[0].meter = 100;
  engineA.fighters[1].completedCombosReceived = 3;
  engineA.fighters[1].hp = 900; // High HP remaining

  const sp = createEmptyInput();
  sp.special = true;
  sp.justSpecial = true;
  engineA.stepFixed(sp, createEmptyInput());
  stepN(engineA, 40);

  assert.equal(engineA.fighters[1].hp, 0, 'Tejpav must suffer Instant KO from Special after 3 completed combos');
  assert.equal(engineA.roundPhase, 'ko');

  // Part B: Ordinary hit after 3 completed combos resets the chain counter instead of Instant KO
  const engineB = new FightingGameEngine('gg', 'teju');
  engineB.startMatch('gg', 'teju', 'local_2p', 'medium', true);
  engineB.fighters[0].x = -25;
  engineB.fighters[1].x = 35;
  engineB.fighters[1].completedCombosReceived = 3;
  engineB.fighters[1].hp = 900;

  const jab = createEmptyInput();
  jab.light = true;
  jab.justLight = true;
  engineB.stepFixed(jab, createEmptyInput());
  stepN(engineB, 10);

  assert.ok(engineB.fighters[1].hp > 500, 'Ordinary attack must not Instant KO Tejpav');
  assert.equal(engineB.fighters[1].completedCombosReceived, 0, 'Ordinary attack after 3 combos must reset Tejpav combo chain counter');
});

test('GG has restrictedVision enabled and spawns Bada Wala G special projectile', () => {
  assert.equal(FIGHTER_ROSTER.gg.restrictedVision, true);
  assert.equal(FIGHTER_ROSTER.gg.specialName, 'Bada Wala G');
  const engine = new FightingGameEngine('gg', 'bacchesh');
  engine.startMatch('gg', 'bacchesh', 'local_2p', 'medium', true);
  engine.fighters[0].meter = 100;
  const sp = createEmptyInput();
  sp.special = true;
  sp.justSpecial = true;
  engine.stepFixed(sp, createEmptyInput());
  stepN(engine, 16);

  const activeG = engine.projectiles.items.find((p) => p.active && p.kind === 'purple_g');
  assert.ok(activeG, 'GG special should spawn a Bada Wala G projectile');
  assert.equal(FIXED_DT, 1 / 60);
});

test('Spectator Crowd Cheering enters HYPE mode for 2.5s (150 ticks) with speech bubbles when comboCount >= 4', () => {
  const engine = new FightingGameEngine('gg', 'bacchesh');
  engine.startMatch('gg', 'bacchesh', 'local_2p', 'medium', true);
  engine.fighters[0].x = -24;
  engine.fighters[1].x = 30;
  // Pre-load 3 hits on defender so the next connecting hit pushes comboCount to 4
  engine.fighters[1].comboHitsTaken = 3;
  engine.fighters[1].hitStunTicks = 30;
  engine.fighters[1].state = 'hit_stun';

  const jab = createEmptyInput();
  jab.light = true;
  jab.justLight = true;
  engine.stepFixed(jab, createEmptyInput());
  stepN(engine, 8);

  assert.equal(engine.crowd.mood, 'hype', 'Crowd must switch to HYPE mode at 4+ hit combo');
  assert.ok(engine.crowd.moodTimerTicks >= 135 && engine.crowd.moodTimerTicks <= 150, `Expected ~150 ticks HYPE duration, got ${engine.crowd.moodTimerTicks}`);

  const activeBubbles = engine.crowd.spectators.filter((s) => s.hypeBubbleTimer > 0 && s.hypeBubble.length > 0);
  assert.ok(activeBubbles.length >= 1, 'HYPE cheer must pop exclamation bubbles above spectators');
});

test('Counter-Hit system triggers on opponent startup with 1.2x bonus damage/hitstun, 0.08s flash, and golden COUNTER! banner', () => {
  // Baseline normal hit damage
  const baseEngine = new FightingGameEngine('gg', 'aloo');
  baseEngine.startMatch('gg', 'aloo', 'local_2p', 'medium', true);
  baseEngine.fighters[0].x = -26;
  baseEngine.fighters[1].x = 34;
  const baseHpBefore = baseEngine.fighters[1].hp;
  const p1Heavy = createEmptyInput();
  p1Heavy.heavy = true;
  p1Heavy.justHeavy = true;
  baseEngine.stepFixed(p1Heavy, createEmptyInput());
  stepN(baseEngine, 12);
  const normalDamage = baseHpBefore - baseEngine.fighters[1].hp;
  const normalStun = baseEngine.fighters[1].hitStunTicks;

  // Counter-hit scenario: defender starts a slow heavy attack right before P1's active frame lands
  const chEngine = new FightingGameEngine('gg', 'aloo');
  chEngine.startMatch('gg', 'aloo', 'local_2p', 'medium', true);
  chEngine.fighters[0].x = -26;
  chEngine.fighters[1].x = 34;
  const chHpBefore = chEngine.fighters[1].hp;
  chEngine.stepFixed(p1Heavy, createEmptyInput());
  // Step P1 to tick 7 (just before active frame 8), then trigger P2 heavy startup
  stepN(chEngine, 6);
  const p2Heavy = createEmptyInput();
  p2Heavy.heavy = true;
  p2Heavy.justHeavy = true;
  chEngine.stepFixed(createEmptyInput(), p2Heavy);
  stepN(chEngine, 5);

  const counterDamage = chHpBefore - chEngine.fighters[1].hp;
  const counterStun = chEngine.fighters[1].hitStunTicks;

  assert.ok(counterDamage > normalDamage, `Counter-hit damage (${counterDamage}) should exceed normal (${normalDamage}) by ~1.2x`);
  assert.ok(counterStun >= normalStun, `Counter-hit hitstun (${counterStun}) should exceed normal (${normalStun})`);
  assert.ok(chEngine.counterFlash.remainingSec > 0 && chEngine.counterFlash.remainingSec <= 0.08, 'Counter-hit must trigger 0.08s white flash overlay');

  const counterBanner = chEngine.comicImpacts.items.find((fx) => fx.active && fx.isCounterBanner && fx.word === 'COUNTER!');
  assert.ok(counterBanner, 'Counter-hit must spawn golden COUNTER! comic banner');
});

test('Comic Book Impact pops on heavy attacks and expires cleanly after 0.5s', () => {
  const engine = new FightingGameEngine('aloo', 'elu');
  engine.startMatch('aloo', 'elu', 'local_2p', 'medium', true);
  engine.fighters[0].x = -28;
  engine.fighters[1].x = 36;

  const heavy = createEmptyInput();
  heavy.heavy = true;
  heavy.justHeavy = true;
  engine.stepFixed(heavy, createEmptyInput());
  stepN(engine, 14);

  const comic = engine.comicImpacts.items.find((fx) => fx.active && !fx.isCounterBanner);
  assert.ok(comic, 'Heavy hit must spawn a Comic Book Impact starburst');
  assert.ok(['BAM!', 'CRACK!', 'WHACK!', 'SPLASH!'].includes(comic.word));

  // Advance 0.6s in real time -> comic impact must expire cleanly
  for (let i = 0; i < 36; i++) {
    engine.advanceFrame(FIXED_DT, createEmptyInput(), createEmptyInput());
  }
  assert.equal(comic.active, false, 'Comic Book Impact must expire cleanly after 0.5s');
});

test('Dramatic Slow-Mo K.O. Finisher freezes 0.35s, zooms 1.25x on impact, slows to 0.25x for 1.5s, then finishes match', () => {
  const engine = new FightingGameEngine('aloo', 'elu');
  engine.startMatch('aloo', 'elu', 'local_2p', 'medium', true);
  // Put P1 on match point (final deciding round) and P2 on low HP
  engine.roundsWon = [1, 0];
  engine.fighters[0].x = -26;
  engine.fighters[1].x = 34;
  engine.fighters[1].hp = 15;

  const heavy = createEmptyInput();
  heavy.heavy = true;
  heavy.justHeavy = true;
  engine.stepFixed(heavy, createEmptyInput());
  stepN(engine, 14);

  assert.equal(engine.slowMoFinisher.active, true, 'Fatal blow on deciding round must trigger Slow-Mo K.O. Finisher');
  assert.equal(engine.slowMoFinisher.isHitStop, true, 'Finisher must start in 0.35s freeze frame');
  assert.equal(engine.camera.focusActive, true, 'Camera must lock onto fatal impact coordinates');
  assert.equal(engine.camera.focusZoom, 1.25, 'Camera focus zoom target must be 1.25x');

  // Advance 0.40s real time -> freeze frame finishes, enters 0.25x slow-mo phase
  for (let i = 0; i < 24; i++) {
    engine.advanceFrame(FIXED_DT, createEmptyInput(), createEmptyInput());
  }
  assert.equal(engine.slowMoFinisher.active, true);
  assert.equal(engine.slowMoFinisher.isHitStop, false, 'Hitstop must conclude after 0.35s');
  assert.equal(engine.slowMoFinisher.timeScale, 0.25, 'Slow-mo phase must run at timeScale = 0.25');

  // Advance another 1.6s real time -> slow-mo finishes cleanly & shows match_over K.O.
  for (let i = 0; i < 96; i++) {
    engine.advanceFrame(FIXED_DT, createEmptyInput(), createEmptyInput());
  }
  assert.equal(engine.slowMoFinisher.active, false);
  assert.equal(engine.slowMoFinisher.timeScale, 1.0);
  assert.equal(engine.camera.focusActive, false);
  assert.equal(engine.roundPhase, 'match_over');
  assert.equal(engine.winnerSlot, 0);
  const hud = engine.getHudSnapshot();
  assert.ok(hud.victoryCallout !== null, 'Match end must attach Hinglish victory callout');
});

test('Custom Specials: GG Giant G falls on opponent, Aloo spawns flowers, Tejpav throws multiple upma balls, Kutta wild dog bites & vanishes in smoke, Elu UFO zaps rays', () => {
  const sp = createEmptyInput();
  sp.special = true;
  sp.justSpecial = true;

  // 1. GG: Giant G looms then falls from above onto opponent
  {
    const engine = new FightingGameEngine('gg', 'bacchesh');
    engine.startMatch('gg', 'bacchesh', 'local_2p', 'medium', true);
    engine.fighters[0].x = -200;
    engine.fighters[1].x = 180;
    engine.fighters[0].meter = 100;
    const hpBefore = engine.fighters[1].hp;
    engine.stepFixed(sp, createEmptyInput());
    stepN(engine, 28);
    const g = engine.projectiles.items.find((p) => p.active && p.kind === 'purple_g');
    assert.ok(g, 'GG special should spawn falling Giant G');
    assert.equal(g.vx, 0, 'Falling Giant G drops vertically onto opponent');
    assert.ok(g.vy > 0, 'Falling Giant G moves downward after looming');
    stepN(engine, 20);
    assert.ok(engine.fighters[1].hp < hpBefore, 'Giant G must damage opponent on impact');
  }

  // 2. Aloo: Summons Undertale Flowey who fires spinning Friendliness Pellets
  {
    const engine = new FightingGameEngine('aloo', 'gg');
    engine.startMatch('aloo', 'gg', 'local_2p', 'medium', true);
    engine.fighters[0].x = -260;
    engine.fighters[1].x = 260;
    engine.fighters[0].meter = 100;
    engine.stepFixed(sp, createEmptyInput());
    stepN(engine, 18);
    assert.equal(engine.floweyAmbushes.length, 1, 'Aloo special must summon Flowey out of the floor');
    stepN(engine, 30);
    const pellets = engine.projectiles.items.filter((p) => p.active && p.kind === 'flowey_pellet');
    assert.ok(pellets.length >= 4, `Flowey must launch multiple Friendliness Pellets, got ${pellets.length}`);
  }

  // 3. Tejpav: Multiple upma balls attack
  {
    const engine = new FightingGameEngine('teju', 'gg');
    engine.startMatch('teju', 'gg', 'local_2p', 'medium', true);
    engine.fighters[0].x = -350;
    engine.fighters[1].x = 350;
    engine.fighters[0].meter = 100;
    engine.stepFixed(sp, createEmptyInput());
    stepN(engine, 42);
    const upmaBalls = engine.projectiles.items.filter((p) => p.active && p.kind === 'upma_ball');
    assert.ok(upmaBalls.length >= 4, `Tejpav special must spawn multiple upma balls, got ${upmaBalls.length}`);
  }

  // 4. Kutta: Spawns one wild dog that bites opponent and disappears with smoke
  {
    const engine = new FightingGameEngine('kutta', 'gg');
    engine.startMatch('kutta', 'gg', 'local_2p', 'medium', true);
    engine.fighters[0].x = -120;
    engine.fighters[1].x = 120;
    engine.fighters[0].meter = 100;
    const hpBefore = engine.fighters[1].hp;
    engine.stepFixed(sp, createEmptyInput());
    stepN(engine, 18);
    const dogs = engine.projectiles.items.filter((p) => p.active && p.kind === 'wild_dog');
    assert.equal(dogs.length, 1, 'Kutta special must spawn exactly one wild dog');
    stepN(engine, 32);
    assert.ok(engine.fighters[1].hp < hpBefore, 'Wild dog must bite and damage opponent');
    assert.equal(engine.projectiles.items.filter((p) => p.active && p.kind === 'wild_dog').length, 0, 'Wild dog must disappear after biting');
    const smokeCount = engine.particles.items.filter((pt) => pt.active && pt.kind === 'smoke').length;
    assert.ok(smokeCount > 0, 'Wild dog must disappear with smoke particles');
  }

  // 5. Elu: Spawns UFO on top of opponent and hits with rays
  {
    const engine = new FightingGameEngine('elu', 'gg');
    engine.startMatch('elu', 'gg', 'local_2p', 'medium', true);
    engine.fighters[0].x = -250;
    engine.fighters[1].x = 190;
    engine.fighters[0].meter = 100;
    const hpBefore = engine.fighters[1].hp;
    engine.stepFixed(sp, createEmptyInput());
    stepN(engine, 20);
    assert.equal(engine.ufoStrikes.length, 1, 'Elu special must spawn a UFO above opponent');
    assert.ok(Math.abs(engine.ufoStrikes[0].x - engine.fighters[1].x) < 40, 'UFO must spawn above opponent');
    assert.ok(engine.crowd.spectators.length >= 30, 'Canteen crowd should have 30+ lively spectators');
    stepN(engine, 36);
    assert.ok(engine.fighters[1].hp < hpBefore, 'UFO rays must hit and damage opponent');
  }
});

test('AudioController configures match BGM track, ducking, mute/volume, and special SFX safely', () => {
  const audio = new AudioController();
  assert.equal(MATCH_BGM_URL, '/assets/audio/match_bgm.mp3');
  assert.equal(BACCHESH_SPECIAL_BGM_URL, '/assets/audio/bacchesh_special.mp3');
  assert.equal(BACCHESH_CLIP_START_SEC, 0);
  assert.equal(LANDU_SPECIAL_BGM_URL, '/assets/audio/landu_special.mp3');
  assert.equal(VOICE_CLIP_URLS.ghee_khatam, '/assets/audio/ghee_khatam.mp3');
  assert.equal(VOICE_CLIP_URLS.fight_karo, '/assets/audio/fight_karo.mp3');
  audio.startMatchBgm(true);
  audio.duckBgm(800);
  audio.play('bacchesh_song_clip');
  audio.play('landu_chant_clip');
  audio.play('landu_transform');
  audio.play('landu_laser');
  audio.play('voice_round_1');
  audio.play('voice_fight_karo');
  audio.play('voice_ghee_khatam');
  audio.setVolume(0.65);
  assert.equal(audio.getVolume(), 0.65);
  assert.equal(audio.toggleMute(), true);
  assert.equal(audio.isMuted(), true);
  assert.equal(audio.toggleMute(), false);
  audio.play('special_gg');
  audio.play('special_aloo');
  audio.play('special_kutta');
  audio.play('special_elu');
  audio.play('special_teju');
  audio.pauseMatchBgm();
  audio.stopMatchBgm();
});

test('Boss Roster Landu levitates slowly on chant, transforms in smoke, and blasts eye lasers on Lauden Bhujem', () => {
  assert.ok(BOSS_ROSTER_ORDER.includes('landu'));
  assert.equal(FIGHTER_ROSTER.landu.category, 'boss');
  assert.equal(FIGHTER_ROSTER.landu.name, 'Landu');
  assert.equal(FIGHTER_ROSTER.landu.maxHp, 1220);

  const engine = new FightingGameEngine('landu', 'gg');
  engine.startMatch('landu', 'gg', 'local_2p', 'medium', true);
  engine.fighters[0].x = -200;
  engine.fighters[1].x = 180;
  engine.fighters[0].meter = 100;
  const hpBefore = engine.fighters[1].hp;

  const sp = createEmptyInput();
  sp.special = true;
  sp.justSpecial = true;
  engine.stepFixed(sp, createEmptyInput());
  assert.equal(engine.fighters[0].landuPhase, 'chant_levitate');

  // Step through slow chant levitation
  stepN(engine, 240);
  assert.ok(engine.fighters[0].y < -50, 'Landu must slowly levitate skyward during chant');

  // Step into smoke transformation phase
  stepN(engine, 260);
  assert.equal(engine.fighters[0].landuPhase, 'smoke_transform');
  const smokeParticles = engine.particles.items.filter((p) => p.active && p.kind === 'smoke').length;
  assert.ok(smokeParticles > 0, 'Smoke cloud must appear during superhero transformation');
  assert.ok(engine.fighters[0].superheroTicks > 0, 'Superhero cape state must activate');

  // Step to "Lauden Bhujem!" eye laser drop (~615 ticks total)
  stepN(engine, 140);
  assert.equal(engine.fighters[0].landuPhase, 'superhero_laser');
  assert.ok(engine.landuBeams.length > 0, 'Eye laser beam must fire when Lauden Bhujem drops');
  assert.ok(engine.fighters[1].hp < hpBefore, 'Laser beam must damage opponent');

  // Step past end of beam & descent — verify Landu never gets stuck in mid-air!
  stepN(engine, 200);
  assert.equal(engine.fighters[0].y, 0, 'Landu must land cleanly back at ground level (y === 0)');
  assert.equal(engine.fighters[0].grounded, true, 'Landu must be grounded after special completes');
  assert.equal(engine.fighters[0].landuPhase, 'none', 'Landu phase must reset cleanly');
  assert.equal(engine.fighters[0].activeAttack, null, 'Active attack must clear cleanly after landing');
});

test('Each fighter is limited to maximum 2 special moves per round silently and resets per round', () => {
  const engine = new FightingGameEngine('gg', 'bacchesh');
  engine.startMatch('gg', 'bacchesh', 'local_2p', 'medium', true);

  const sp = createEmptyInput();
  sp.special = true;
  sp.justSpecial = true;

  // Round 1 Special #1 succeeds
  engine.fighters[0].meter = 100;
  engine.stepFixed(sp, createEmptyInput());
  assert.equal(engine.fighters[0].specialsUsed, 1);
  assert.equal(engine.fighters[0].activeAttack, 'special');

  // Finish special & clear cooldown -> Round 1 Special #2 succeeds
  stepN(engine, 250);
  engine.fighters[0].meter = 100;
  engine.fighters[0].specialCooldownTicks = 0;
  engine.stepFixed(sp, createEmptyInput());
  assert.equal(engine.fighters[0].specialsUsed, 2);
  assert.equal(engine.fighters[0].activeAttack, 'special');

  // Round 1 Special #3 must be blocked silently!
  stepN(engine, 250);
  engine.fighters[0].meter = 100;
  engine.fighters[0].specialCooldownTicks = 0;
  engine.stepFixed(sp, createEmptyInput());
  assert.equal(engine.fighters[0].specialsUsed, 2);
  assert.notEqual(engine.fighters[0].activeAttack, 'special', '3rd special in one round must be blocked');

  // Advance to Round 2 -> resets to 0 so fighter can do 2 fresh specials in Round 2!
  engine.roundNumber = 2;
  engine.startRound('gg', 'bacchesh', true);
  assert.equal(engine.fighters[0].specialsUsed, 0);
  engine.fighters[0].meter = 100;
  engine.stepFixed(sp, createEmptyInput());
  assert.equal(engine.fighters[0].specialsUsed, 1);
  assert.equal(engine.fighters[0].activeAttack, 'special');
});

test('Dual special interruption is prevented: opponent cannot interrupt or stack another special mid-cast', () => {
  const engine = new FightingGameEngine('gg', 'teju');
  engine.startMatch('gg', 'teju', 'local_2p', 'medium', true);
  engine.fighters[0].meter = 100;
  engine.fighters[1].meter = 100;
  engine.fighters[0].x = -24;
  engine.fighters[1].x = 24;

  const sp = createEmptyInput();
  sp.special = true;
  sp.justSpecial = true;

  // Both try to cast special on exact same frame -> P1 casts, P2 dual special is blocked cleanly
  engine.stepFixed(sp, sp);
  assert.equal(engine.fighters[0].activeAttack, 'special');
  assert.notEqual(engine.fighters[1].activeAttack, 'special');
  assert.equal(engine.fighters[1].specialsUsed, 0);

  // Even a melee punch while P1 is casting special does not interrupt P1 activeAttack
  const punch = createEmptyInput();
  punch.light = true;
  punch.justLight = true;
  engine.stepFixed(createEmptyInput(), punch);
  stepN(engine, 7);
  assert.equal(engine.fighters[0].activeAttack, 'special');
});

