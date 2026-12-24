import assert from 'node:assert/strict';
import {
  advanceUnitInTurnOrder,
  applyFormationStatBonuses,
  buildRoundTurnOrder,
  calculateCombatDamage,
  canActivateUltimate,
  clampCooldown,
  clampEnergy,
  computeStartOfTurnDots,
  consumeUltimateEnergy,
  createDefaultCombatSettings,
  createDefaultFormationFromTeam,
  createEnergyGrantLedger,
  createExtraTurnLedger,
  createPersistentQueueCursor,
  createUnitCooldownState,
  decayUnitTurnState,
  DEFAULT_COMBAT_CONFIG,
  delayUnitInTurnOrder,
  deriveTeamIdsFromFormation,
  getCanonicalActiveCooldown,
  getCanonicalGlobalCooldown,
  getCanonicalUltimateCooldown,
  getCooldownByTier,
  grantEnergySafely,
  HEISEI_20_COMBAT_AUDIT,
  isActiveSkillReady,
  isDebuffResisted,
  MAX_PERSISTENT_QUEUE_SLOTS,
  normalizeCombatSettings,
  normalizeFormationSlots,
  placeRiderInFormation,
  popNextLivingExtraTurn,
  recalculateRemainingInitiative,
  resetExtraTurnLedgerForNewRound,
  resolveSingleEnemyTarget,
  resolveSingleHeroTarget,
  resolveTargetsByRule,
  selectSkillFromQueue,
  startActiveSkillCooldown,
  startUltimateCooldown,
  tickCooldownsOnOwnerTurn,
  tryEnqueueExtraTurn,
  validateHeroAction,
} from '../src/combat';
import { CHARACTER_MAP, CHARACTERS } from '../src/data/characters';
import { INITIAL_BUFF_TRACKERS } from '../src/utils/combatBuffEngine';
import { createInitialSaveState, CURRENT_SAVE_VERSION, normalizeSaveState } from '../src/utils/gameLogic';
import { SkillQueueEntry } from '../src/types/game';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

// ==================================================
// 1. FORMATION SYSTEM (6 slots, 3 active, row bonuses, non-mutation)
// ==================================================
test('1.1 Default formation maps 3 riders into 6-slot array cleanly', () => {
  const team = ['PR-001', 'PR-005', 'PR-004'];
  const slots = createDefaultFormationFromTeam(team, CHARACTER_MAP);
  assert.equal(slots.length, 6);
  assert.equal(slots.filter(Boolean).length, 3);
  assert.deepEqual(new Set(deriveTeamIdsFromFormation(slots).filter(Boolean)), new Set(team));
});

test('1.2 Formation strictly enforces max 4 active riders and allows free row swap', () => {
  const initial: (string | null)[] = ['PR-001', 'PR-002', null, 'PR-005', 'PR-004', null];
  const blocked = placeRiderInFormation(initial, 2, 'PR-009');
  assert.equal(blocked.error, 'MAX_ACTIVE_REACHED');
  assert.equal(blocked.nextSlots.filter(Boolean).length, 4);

  const swapped = placeRiderInFormation(initial, 2, 'PR-005');
  assert.equal(swapped.error, undefined);
  assert.equal(swapped.nextSlots[2], 'PR-005');
  assert.equal(swapped.nextSlots[3], null);
  assert.equal(swapped.nextSlots.filter(Boolean).length, 4);
});

test('1.3 Row bonuses apply dynamically (+10% DEF Front / +10% ATK Back) without mutating base stats', () => {
  const base = { atk: 1000, def: 500 };
  const front = applyFormationStatBonuses(base, 'FRONT');
  const back = applyFormationStatBonuses(base, 'BACK');
  assert.equal(front.atk, 1000);
  assert.equal(front.def, 550);
  assert.equal(back.atk, 1100);
  assert.equal(back.def, 500);
  // Original object untouched
  assert.equal(base.atk, 1000);
  assert.equal(base.def, 500);
});

// ==================================================
// 2. TARGETING RULES (Front priority, Back bypass, Taunt, AoE, Random, Highest ATK, Lowest HP, Self, Allies)
// ==================================================
test('2.1 Targeting rules cover all 9 Combat 5.0 modes + Taunt', () => {
  const enemies = [
    { uid: 'e1', hp: 900, maxHp: 1000, atk: 200, row: 'FRONT' as const, tauntTurns: 0 },
    { uid: 'e2', hp: 300, maxHp: 1000, atk: 150, row: 'FRONT' as const, tauntTurns: 0 },
    { uid: 'e3', hp: 200, maxHp: 1000, atk: 500, row: 'BACK' as const, tauntTurns: 0 },
  ];
  const allies = [
    { uid: 'h1', hp: 800, maxHp: 1000, atk: 300, row: 'FRONT' as const },
    { uid: 'h2', hp: 500, maxHp: 1000, atk: 450, row: 'BACK' as const },
  ];

  // Normal attack prioritizes Front Row even when Back Row has lower HP
  const normal = resolveSingleEnemyTarget(enemies, null, true);
  assert.equal(normal?.uid, 'e2');

  // Front Row / Back Row / All / Highest ATK / Lowest HP / Random / Self / All Allies
  assert.deepEqual(
    resolveTargetsByRule({ rule: 'FRONT_ROW', actorUid: 'h1', aliveEnemies: enemies, aliveAllies: allies }).map((u) => u.uid),
    ['e1', 'e2']
  );
  assert.deepEqual(
    resolveTargetsByRule({ rule: 'BACK_ROW', actorUid: 'h1', aliveEnemies: enemies, aliveAllies: allies }).map((u) => u.uid),
    ['e3']
  );
  assert.equal(
    resolveTargetsByRule({ rule: 'ALL_ENEMIES', actorUid: 'h1', aliveEnemies: enemies, aliveAllies: allies }).length,
    3
  );
  assert.equal(
    resolveTargetsByRule({ rule: 'HIGHEST_ATK', actorUid: 'h1', aliveEnemies: enemies, aliveAllies: allies })[0].uid,
    'e3'
  );
  assert.equal(
    resolveTargetsByRule({ rule: 'LOWEST_HP', actorUid: 'h1', aliveEnemies: enemies, aliveAllies: allies })[0].uid,
    'e3'
  );
  assert.equal(
    resolveTargetsByRule({ rule: 'RANDOM_ENEMY', actorUid: 'h1', aliveEnemies: enemies, aliveAllies: allies, rng: () => 0.0 })[0].uid,
    'e1'
  );
  assert.equal(
    resolveTargetsByRule({ rule: 'SELF', actorUid: 'h2', aliveEnemies: enemies, aliveAllies: allies })[0].uid,
    'h2'
  );
  assert.equal(
    resolveTargetsByRule({ rule: 'ALL_ALLIES', actorUid: 'h1', aliveEnemies: enemies, aliveAllies: allies }).length,
    2
  );

  // Enemy bypass Back Row vs prefer Front Row
  const bypassed = resolveSingleHeroTarget(allies, () => 0, { bypassToBackRow: true });
  assert.equal(bypassed?.uid, 'h2');
  const fronted = resolveSingleHeroTarget(allies, () => 0, { preferFrontRow: true });
  assert.equal(fronted?.uid, 'h1');

  // Taunt overrides single-target selection
  const taunted = enemies.map((e) => (e.uid === 'e1' ? { ...e, tauntTurns: 1 } : e));
  assert.equal(resolveSingleEnemyTarget(taunted, 'e3', true)?.uid, 'e1');
});

// ==================================================
// 3. SPEED INITIATIVE ENGINE (order, deterministic tie, advance, delay, recalc, extra action cap)
// ==================================================
test('3.1 Speed order is deterministic on SPD ties (HERO > ENEMY, then UID)', () => {
  const units = [
    { uid: 'enemy-a', side: 'ENEMY' as const, hp: 100, spd: 120 },
    { uid: 'hero-b', side: 'HERO' as const, hp: 100, spd: 120 },
    { uid: 'hero-a', side: 'HERO' as const, hp: 100, spd: 120 },
    { uid: 'hero-fast', side: 'HERO' as const, hp: 100, spd: 150 },
  ];
  const order = buildRoundTurnOrder(units, (u) => u.spd);
  assert.deepEqual(order, ['hero-fast', 'hero-a', 'hero-b', 'enemy-a']);
});

test('3.2 Action Advance, Turn Delay, and remaining initiative recalculation work properly', () => {
  const units = [
    { uid: 'u1', side: 'HERO' as const, hp: 100, spd: 140 },
    { uid: 'u2', side: 'HERO' as const, hp: 100, spd: 110 },
    { uid: 'u3', side: 'ENEMY' as const, hp: 100, spd: 100 },
    { uid: 'u4', side: 'HERO' as const, hp: 100, spd: 90 },
  ];
  const baseOrder = ['u1', 'u2', 'u3', 'u4'];
  const advanced = advanceUnitInTurnOrder(baseOrder, 0, 'u4', 2);
  assert.deepEqual(advanced, ['u1', 'u4', 'u2', 'u3']);

  const delayed = delayUnitInTurnOrder(baseOrder, 0, 'u2', 2);
  assert.deepEqual(delayed, ['u1', 'u3', 'u4', 'u2']);

  // Dynamic SPD buff recalculates only upcoming tail
  const recalc = recalculateRemainingInitiative(baseOrder, 0, units, (u) => (u.uid === 'u4' ? 200 : u.spd));
  assert.deepEqual(recalc, ['u1', 'u4', 'u2', 'u3']);
});

test('3.3 Extra Action ledger prevents infinite loops per unit and per round', () => {
  const ledger = createExtraTurnLedger();
  assert.equal(tryEnqueueExtraTurn(ledger, 'hero-1', 1, 2), true);
  assert.equal(tryEnqueueExtraTurn(ledger, 'hero-1', 1, 2), false); // per-unit cap
  assert.equal(tryEnqueueExtraTurn(ledger, 'hero-2', 1, 2), true);
  assert.equal(tryEnqueueExtraTurn(ledger, 'hero-3', 1, 2), false); // per-round cap
  const alive = [
    { uid: 'hero-1', side: 'HERO' as const, hp: 10, spd: 100 },
    { uid: 'hero-2', side: 'HERO' as const, hp: 10, spd: 100 },
  ];
  assert.equal(popNextLivingExtraTurn(ledger, alive), 'hero-1');
  assert.equal(popNextLivingExtraTurn(ledger, alive), 'hero-2');
  assert.equal(popNextLivingExtraTurn(ledger, alive), null);
  resetExtraTurnLedgerForNewRound(ledger);
  assert.equal(tryEnqueueExtraTurn(ledger, 'hero-1', 1, 2), true);
});

// ==================================================
// 4. HYBRID COOLDOWN SYSTEM (Individual + Global CD + Ultimate CD + guards)
// ==================================================
test('4.1 Individual CD tiers (Light 2T / Medium 3T / Heavy 4T) and independent tracking', () => {
  assert.equal(getCooldownByTier('LIGHT'), 2);
  assert.equal(getCooldownByTier('MEDIUM'), 3);
  assert.equal(getCooldownByTier('HEAVY'), 4);

  let state = createUnitCooldownState();
  state = startActiveSkillCooldown(state, 'skill-A', 3);
  assert.equal(state.individual['skill-A'], 3);
  assert.equal(state.globalSkillCooldown, 1);
  assert.equal(state.individual['skill-B'] ?? 0, 0);
  // GCD blocks skill-B temporarily
  assert.equal(isActiveSkillReady(state, 'skill-B'), false);

  // One normal owner turn clears GCD (1->0) and ticks skill-A (3->2)
  state = tickCooldownsOnOwnerTurn(state, { turnToken: 'r1-t1' });
  assert.equal(state.globalSkillCooldown, 0);
  assert.equal(state.individual['skill-A'], 2);
  assert.equal(isActiveSkillReady(state, 'skill-B'), true);
  assert.equal(isActiveSkillReady(state, 'skill-A'), false);

  // Duplicate turnToken does NOT double-tick
  state = tickCooldownsOnOwnerTurn(state, { turnToken: 'r1-t1' });
  assert.equal(state.individual['skill-A'], 2);

  // Extra Action & Follow-up do NOT tick CD
  state = tickCooldownsOnOwnerTurn(state, { turnToken: 'r1-extra', isExtraTurn: true });
  state = tickCooldownsOnOwnerTurn(state, { turnToken: 'r1-fu', isFollowUp: true });
  assert.equal(state.individual['skill-A'], 2);

  // Using skill-B must NOT reset skill-A's remaining cooldown
  state = startActiveSkillCooldown(state, 'skill-B', 4);
  assert.equal(state.individual['skill-A'], 2);
  assert.equal(state.individual['skill-B'], 4);
  assert.equal(state.globalSkillCooldown, 1);

  // Cooldown never goes negative
  assert.equal(clampCooldown(-5), 0);
});

test('4.2 Global Skill CD blocks Active but NEVER blocks Basic or Ultimate', () => {
  const basic = validateHeroAction({
    action: 'BASIC',
    actorAlive: true,
    actorEnergy: 0,
    actorSkillCooldown: 3,
    actorGlobalCooldown: 1,
    actorUltimateCooldown: 2,
    actorSilenceTurns: 0,
    actorFreezeTurns: 0,
    hasLivingEnemy: true,
  });
  assert.equal(basic.allowed, true);

  const active = validateHeroAction({
    action: 'ACTIVE',
    actorAlive: true,
    actorEnergy: 50,
    actorSkillCooldown: 0,
    actorGlobalCooldown: 1,
    actorUltimateCooldown: 0,
    actorSilenceTurns: 0,
    actorFreezeTurns: 0,
    hasLivingEnemy: true,
  });
  assert.equal(active.allowed, false);
  assert.equal(active.reason, 'GLOBAL_COOLDOWN');

  const ult = validateHeroAction({
    action: 'ULTIMATE',
    actorAlive: true,
    actorEnergy: 100,
    actorSkillCooldown: 3,
    actorGlobalCooldown: 1,
    actorUltimateCooldown: 0,
    actorSilenceTurns: 0,
    actorFreezeTurns: 0,
    hasLivingEnemy: true,
  });
  assert.equal(ult.allowed, true);
});

// ==================================================
// 5. INDIVIDUAL ENERGY & ULTIMATE COOLDOWN
// ==================================================
test('5.1 Energy defaults (+20 Basic, +30 Active, +15 Guard, +5 Damage Taken) and exploit guards', () => {
  const ledger = createEnergyGrantLedger();
  assert.equal(grantEnergySafely({ currentEnergy: 0, source: 'BASIC_ATTACK', actionId: 'a1', unitUid: 'h1', ledger }).gained, 20);
  // Duplicate multi-hit grant for same actionId blocked
  assert.equal(grantEnergySafely({ currentEnergy: 20, source: 'BASIC_ATTACK', actionId: 'a1', unitUid: 'h1', ledger }).gained, 0);
  assert.equal(grantEnergySafely({ currentEnergy: 20, source: 'ACTIVE_SKILL', actionId: 'a2', unitUid: 'h1', ledger }).gained, 30);
  assert.equal(grantEnergySafely({ currentEnergy: 50, source: 'GUARD', actionId: 'a3', unitUid: 'h1', ledger }).gained, 15);
  assert.equal(grantEnergySafely({ currentEnergy: 65, source: 'DAMAGE_TAKEN', actionId: 'a4', unitUid: 'h1', ledger }).gained, 5);

  // Blocked non-qualifying sources
  assert.equal(grantEnergySafely({ currentEnergy: 65, source: 'FOLLOW_UP', actionId: 'a5', unitUid: 'h1', ledger }).gained, 0);
  assert.equal(grantEnergySafely({ currentEnergy: 65, source: 'COUNTER', actionId: 'a6', unitUid: 'h1', ledger }).gained, 0);
  assert.equal(grantEnergySafely({ currentEnergy: 65, source: 'EXTRA_ACTION', actionId: 'a7', unitUid: 'h1', ledger }).gained, 0);
  assert.equal(grantEnergySafely({ currentEnergy: 65, source: 'ANIMATION', actionId: 'a8', unitUid: 'h1', ledger }).gained, 0);
  assert.equal(clampEnergy(150), 100);
  assert.equal(clampEnergy(-20), 0);
});

test('5.2 Ultimate requires BOTH Energy >= 100 AND Ultimate Cooldown === 0, consumes 100 once', () => {
  assert.equal(canActivateUltimate({ energy: 99, ultimateCooldown: 0 }).allowed, false);
  assert.equal(canActivateUltimate({ energy: 100, ultimateCooldown: 1 }).allowed, false);
  assert.equal(canActivateUltimate({ energy: 100, ultimateCooldown: 0, silenceTurns: 1 }).allowed, false);
  assert.equal(canActivateUltimate({ energy: 100, ultimateCooldown: 0 }).allowed, true);

  const consumed = consumeUltimateEnergy(100);
  assert.equal(consumed.ok, true);
  assert.equal(consumed.nextEnergy, 0);
  assert.equal(consumed.consumed, 100);

  const twice = consumeUltimateEnergy(consumed.nextEnergy);
  assert.equal(twice.ok, false);
  assert.equal(twice.consumed, 0);

  const cdState = startUltimateCooldown(createUnitCooldownState(), 2);
  assert.equal(cdState.ultimateCooldown, 2);
});

// ==================================================
// 6. PERSISTENT LOOPING 3-SLOT SKILL QUEUE
// ==================================================
test('6.1 3-slot Active-only queue loops Q1 -> Q2 -> Q3 -> Q1, skips non-ACTIVE & unavailable, falls back to BASIC', () => {
  assert.equal(MAX_PERSISTENT_QUEUE_SLOTS, 3);
  const queue: SkillQueueEntry[] = [
    {
      id: 'q1',
      riderId: 'PR-001',
      skillSlot: 'ACTIVE',
      skillName: 'Q1',
      priority: 1,
      targetingPolicy: 'LOWEST_HP_ENEMY',
      requiredEnergy: 0,
      cooldownRequired: 0,
      condition: 'ALWAYS',
      enabled: true,
    },
    {
      id: 'q2',
      riderId: 'PR-001',
      skillSlot: 'ULTIMATE', // Legacy entry must be skipped safely!
      skillName: 'Q2',
      priority: 2,
      targetingPolicy: 'BOSS_FIRST',
      requiredEnergy: 100,
      cooldownRequired: 0,
      condition: 'ENERGY_FULL',
      enabled: true,
    },
    {
      id: 'q3',
      riderId: 'PR-001',
      skillSlot: 'ACTIVE',
      skillName: 'Q3',
      priority: 3,
      targetingPolicy: 'LOWEST_HP_ENEMY',
      requiredEnergy: 0,
      cooldownRequired: 0,
      condition: 'ALWAYS',
      enabled: true,
    },
  ];
  const cursor = createPersistentQueueCursor();
  const enemies = [{ uid: 'e1', side: 'ENEMY' as const, hp: 500, maxHp: 500, atk: 50, energy: 0, skillCooldown: 0, silenceTurns: 0, freezeTurns: 0, isBoss: true }];
  const readyHero = { uid: 'h1', charId: 'PR-001', side: 'HERO' as const, hp: 500, maxHp: 500, atk: 100, energy: 40, skillCooldown: 0, globalSkillCooldown: 0, ultimateCooldown: 0, silenceTurns: 0, freezeTurns: 0 };

  const s1 = selectSkillFromQueue({ actor: readyHero, charDef: CHARACTER_MAP['PR-001'], aliveEnemies: enemies, aliveHeroes: [readyHero], entries: queue, cursor });
  assert.equal(s1.entryId, 'q1');
  // q2 (legacy ULT) skipped -> advances straight to q3 and loops
  const s2 = selectSkillFromQueue({ actor: readyHero, charDef: CHARACTER_MAP['PR-001'], aliveEnemies: enemies, aliveHeroes: [readyHero], entries: queue, cursor });
  assert.equal(s2.entryId, 'q3');
  assert.equal(s2.didLoop, true);
  assert.equal(cursor.index, 0);
  assert.equal(cursor.loopsCompleted, 1);

  // Automatic Ultimate fires separately when Energy >= 100 and Ultimate CD === 0 without needing a queue slot
  const fullEnergyHero = { ...readyHero, energy: 100, ultimateCooldown: 0 };
  const autoUlt = selectSkillFromQueue({ actor: fullEnergyHero, charDef: CHARACTER_MAP['PR-001'], aliveEnemies: enemies, aliveHeroes: [fullEnergyHero], entries: [queue[0]], cursor });
  assert.equal(autoUlt.action, 'ULTIMATE');
  assert.equal(autoUlt.reason, 'AUTO_ULTIMATE');

  // If silenced + low energy, skips all non-basic and falls back to BASIC without deleting queue
  const silencedHero = { ...readyHero, energy: 10, silenceTurns: 1, skillCooldown: 2 };
  const fb = selectSkillFromQueue({ actor: silencedHero, charDef: CHARACTER_MAP['PR-001'], aliveEnemies: enemies, aliveHeroes: [silencedHero], entries: [queue[0], queue[1]], cursor: createPersistentQueueCursor() });
  assert.equal(fb.action, 'BASIC');
  assert.equal(fb.source, 'FALLBACK_BASIC');
});

// ==================================================
// 7. CENTRALIZED DAMAGE ENGINE (Phys/Magic, Element, Crit, Block, Multi-hit, non-negative)
// ==================================================
test('7.1 Damage engine handles Phys/Magic, Element mult, Crit, Block, Psychic +20%, exact multi-hit split', () => {
  const phys = calculateCombatDamage({
    attackerAtk: 500,
    skillMultiplier: 1.5,
    damageType: 'PHYSICAL',
    defenderDef: 200,
    attackerElement: 'Fire',
    defenderElement: 'Wind',
    isCrit: false,
    varianceOverride: 1,
  });
  const weak = calculateCombatDamage({
    attackerAtk: 500,
    skillMultiplier: 1.5,
    damageType: 'PHYSICAL',
    defenderDef: 200,
    attackerElement: 'Fire',
    defenderElement: 'Water',
    isCrit: false,
    varianceOverride: 1,
  });
  assert.ok(phys.totalDamage > weak.totalDamage, 'Elemental advantage must deal more damage');

  const multi = calculateCombatDamage({
    attackerAtk: 400,
    skillMultiplier: 2.0,
    damageType: 'MAGIC',
    defenderDef: 100,
    hitCount: 4,
    attackerElement: 'Psychic',
    defenderElement: 'Physical',
    isCrit: true,
    critDmgPct: 180,
    canBlock: false,
    varianceOverride: 1,
  });
  assert.equal(multi.isCrit, true);
  assert.equal(multi.perHitDamages.length, 4);
  assert.equal(multi.perHitDamages.reduce((a, b) => a + b, 0), multi.totalDamage);
  assert.ok(multi.totalDefPenPct >= 20, 'Psychic element grants bonus DEF penetration');

  const blocked = calculateCombatDamage({
    attackerAtk: 500,
    skillMultiplier: 1.0,
    defenderDef: 100,
    canBlock: true,
    blockChancePct: 100,
    isCrit: false,
    varianceOverride: 1,
    rng: () => 0,
  });
  assert.equal(blocked.isBlocked, true);
  assert.ok(blocked.totalDamage < phys.totalDamage);

  const zeroFloor = calculateCombatDamage({
    attackerAtk: 0,
    skillMultiplier: 0,
    defenderDef: 999,
    varianceOverride: 1,
  });
  assert.equal(zeroFloor.totalDamage, 0);
});

// ==================================================
// 8. STATUS EFFECTS & BOSS CONTROL RESISTANCE
// ==================================================
test('8.1 DoT ticks (Burn/Poison/Shock/Bleed), Boss control resistance, and decay', () => {
  const dots = computeStartOfTurnDots({
    maxHp: 1000,
    isEnemy: true,
    isBoss: false,
    burnTurns: 1,
    poisonTurns: 1,
    bleedTurns: 1,
    shockTurns: 1,
  });
  assert.ok(dots.totalDmg > 0);
  assert.equal(dots.tags.length, 4);

  // Boss has strong resistance to Stun/Freeze/Silence
  assert.equal(isDebuffResisted({ kind: 'STUN', targetIsBoss: true, rng: () => 0.2 }), true);
  assert.equal(isDebuffResisted({ kind: 'FREEZE', targetIsBoss: true, rng: () => 0.2 }), true);
  assert.equal(isDebuffResisted({ kind: 'CONFUSION', targetIsBoss: true, rng: () => 0.2 }), true);

  const unitToDecay = {
    ...INITIAL_BUFF_TRACKERS,
    uid: 'h1',
    name: 'Kuuga',
    side: 'HERO' as const,
    hp: 1000,
    maxHp: 1000,
    atk: 300,
    def: 150,
    spd: 110,
    energy: 50,
    skillCooldown: 1,
    globalSkillCooldown: 1,
    ultimateCooldown: 2,
    atkBuffTurns: 1,
    atkBuffPct: 20,
    defBuffTurns: 0,
    defBuffPct: 0,
    defDebuffTurns: 1,
    defDebuffPct: 20,
    invincibleTurns: 0,
    immunityTurns: 0,
    burnTurns: 1,
    silenceTurns: 1,
    freezeTurns: 1,
    stunTurns: 1,
    shockTurns: 1,
    confusionTurns: 1,
  };
  type DecayUnit = typeof unitToDecay;
  const decayed = decayUnitTurnState<DecayUnit>(unitToDecay, {
    getAtkBuffPct: (u) => u.atkBuffPct,
    setAtkBuff: (u, pct, turns) => ({ ...u, atkBuffPct: pct, atkBuffTurns: turns }),
    getDefBuffPct: (u) => u.defBuffPct,
    setDefBuff: (u, pct, turns) => ({ ...u, defBuffPct: pct, defBuffTurns: turns }),
    getDefDebuffPct: (u) => u.defDebuffPct,
    setDefDebuff: (u, pct, turns) => ({ ...u, defDebuffPct: pct, defDebuffTurns: turns }),
  });
  assert.equal(decayed.skillCooldown, 0);
  assert.equal(decayed.globalSkillCooldown, 0);
  assert.equal(decayed.ultimateCooldown, 1);
  assert.equal(decayed.stunTurns, 0);
  assert.equal(decayed.shockTurns, 0);
  assert.equal(decayed.confusionTurns, 0);
});

// ==================================================
// 9. HEISEI 20 AUDIT & SAVE MIGRATION v4 -> v5
// ==================================================
test('9.1 All 20 Heisei Riders have valid Rework 1.0 CDs, GCD, Ult CD (3-5T), Energy, and zero AP fields', () => {
  const auditIds = Object.keys(HEISEI_20_COMBAT_AUDIT);
  assert.equal(auditIds.length, 20);
  for (const id of auditIds) {
    const ch = CHARACTER_MAP[id];
    assert.ok(ch, `Missing Rider ${id}`);
    const actCd = getCanonicalActiveCooldown(ch, ch.activeSkill);
    const ultCd = getCanonicalUltimateCooldown(ch, ch.ultimateSkill);
    assert.ok(actCd >= 2 && actCd <= 4, `${id} Active CD out of range: ${actCd}`);
    assert.equal(getCanonicalGlobalCooldown(ch, ch.activeSkill), 1);
    assert.ok(ultCd >= 3 && ultCd <= 5, `${id} Ult CD out of range: ${ultCd}`);
    assert.equal(ch.basicSkill.energyGain, 20, `${id} Basic Energy must be 20`);
    assert.equal(ch.activeSkill.energyGain, 30, `${id} Active Energy must be 30`);
    assert.equal(ch.ultimateSkill.energyCost, 100, `${id} Ult Energy cost must be 100`);
    assert.equal(ch.ultimateSkill.energyGain, 0, `${id} Ult Energy gain must be 0`);
    assert.equal(ch.basicSkill.apDelta, undefined, `${id} Basic must have no apDelta`);
    assert.equal(ch.activeSkill.apDelta, undefined, `${id} Active must have no apDelta`);
    assert.equal(ch.ultimateSkill.apDelta, undefined, `${id} Ult must have no apDelta`);
    assert.equal(ch.basicSkill.bonusApAmount, undefined, `${id} Basic must have no bonusApAmount`);
  }
  assert.ok(CHARACTERS.length >= 20);
});

test('9.2 Legacy save migration (v4 -> v5) preserves heroes, currencies, and migrates AP_GE_3 queue condition', () => {
  const base = createInitialSaveState();
  const sampleTeamIds: [string, string, string] = ['PR-001', 'PR-002', 'PR-003'];
  const legacyV4 = {
    ...base,
    saveVersion: 4,
    gold: 123456,
    gems: 789,
    teamIds: sampleTeamIds,
    formationSlots: undefined,
    combatSettings: {
      ...createDefaultCombatSettings(sampleTeamIds, CHARACTER_MAP),
      presets: [
        {
          id: 'legacy-p1',
          name: 'LEGACY',
          modeScope: 'GLOBAL' as const,
          teamIds: [...sampleTeamIds],
          entries: [
            {
              id: 'legacy-q1',
              riderId: sampleTeamIds[0],
              skillSlot: 'ACTIVE' as const,
              skillName: 'Legacy Active',
              priority: 1,
              targetingPolicy: 'AUTO' as const,
              requiredAp: 2,
              requiredEnergy: 0,
              cooldownRequired: 0,
              condition: 'AP_GE_3' as const,
              enabled: true,
            },
          ],
          controlMode: 'AUTO' as const,
          updatedAt: 1,
        },
      ],
    },
  };

  const migrated = normalizeSaveState(legacyV4);
  assert.equal(migrated.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(migrated.gold, 123456);
  assert.equal(migrated.gems, 789);
  assert.equal(migrated.formationSlots?.length, 6);
  assert.equal(migrated.formationSlots?.filter(Boolean).length, 3);
  assert.deepEqual(migrated.teamIds, [...sampleTeamIds, null]);

  const normSettings = normalizeCombatSettings(migrated.combatSettings, migrated.teamIds, CHARACTER_MAP);
  assert.equal(normSettings.presets[0].entries[0].condition, 'ALWAYS');
  assert.equal(normSettings.presets[0].entries[0].requiredAp, undefined);

  // Verify config stays configurable and sane
  assert.equal(DEFAULT_COMBAT_CONFIG.formation.frontRowDefBonusPct, 10);
  assert.equal(DEFAULT_COMBAT_CONFIG.formation.backRowAtkBonusPct, 10);
  assert.equal(normalizeFormationSlots(undefined, sampleTeamIds, CHARACTER_MAP).length, 6);
});

console.log(`\nALL COMBAT 5.0 CHECKS PASSED (${passed} test suites)`);
