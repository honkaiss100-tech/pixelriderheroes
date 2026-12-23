import assert from 'node:assert/strict';
import {
  addSkillQueueEntry,
  advanceSideInTurnOrder,
  buildDefaultSkillQueueForTeam,
  buildRoundTurnOrder,
  chooseUnifiedEnemySkill,
  clampTeamAp,
  clampUnitEnergy,
  computeCanonicalSkillScale,
  computeStartOfTurnDots,
  consumeBonusApBudget,
  createActionExecutionLock,
  createExtraTurnLedger,
  createRoundApGuard,
  createSeededRng,
  decayUnitTurnState,
  evaluateBossPhase,
  getCanonicalActiveCooldown,
  getTurnOrderPreview,
  isDebuffResisted,
  markReceiptApplied,
  normalizeCombatSettings,
  popNextLivingExtraTurn,
  releaseActionLock,
  removeSkillQueueEntry,
  reorderSkillQueueEntry,
  resetExtraTurnLedgerForNewRound,
  resolveActivePresetForMode,
  resolveSingleEnemyTarget,
  resolveSingleHeroTarget,
  selectSkillFromQueue,
  toggleSkillQueueEntry,
  tryAcquireActionLock,
  tryEnqueueExtraTurn,
  validateHeroAction,
} from '../src/combat';
import { CHARACTER_MAP } from '../src/data/characters';
import { computeFinalElementalDamage, getElementalMatchup } from '../src/utils/elementSystem';
import { resolveEnemyKit } from '../src/data/enemySkillSystem';
import { CHARACTERS } from '../src/data/characters';
import { INITIAL_BUFF_TRACKERS } from '../src/utils/combatBuffEngine';
import { CURRENT_SAVE_VERSION, normalizeSaveState } from '../src/utils/gameLogic';
import type { CombatStatAdapter, BaseCombatUnit } from '../src/utils/skillEffectResolver';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// 1. Deterministic SPD ordering & tie-breaking
test('SPD initiative orders descending and breaks ties deterministically', () => {
  const units = [
    { uid: 'e1', name: 'EnemyA', side: 'ENEMY' as const, hp: 100, spd: 120, enemyDef: { id: 'EN-1', isBoss: false } },
    { uid: 'h2', name: 'Tank', side: 'HERO' as const, hp: 100, spd: 120, charDef: { id: 'PR-010', role: 'Tank' as const } },
    { uid: 'h1', name: 'DPS', side: 'HERO' as const, hp: 100, spd: 120, charDef: { id: 'PR-001', role: 'DPS' as const } },
    { uid: 'h3', name: 'Fast', side: 'HERO' as const, hp: 100, spd: 150, charDef: { id: 'PR-009', role: 'Support' as const } },
    { uid: 'd1', name: 'Dead', side: 'HERO' as const, hp: 0, spd: 999, charDef: { id: 'PR-002', role: 'DPS' as const } },
  ];
  const order = buildRoundTurnOrder(units, (u) => u.spd);
  assert.deepEqual(order, ['h3', 'h1', 'h2', 'e1']);
});

// 2. Extra-turn cap & FIFO queue
test('Extra turn ledger caps per unit & per round to prevent infinite loops', () => {
  const ledger = createExtraTurnLedger();
  const units = [
    { uid: 'faiz', side: 'HERO' as const, hp: 100 },
    { uid: 'zio', side: 'HERO' as const, hp: 100 },
    { uid: 'kabuto', side: 'HERO' as const, hp: 100 },
    { uid: 'kuuga', side: 'HERO' as const, hp: 100 },
  ];
  assert.equal(tryEnqueueExtraTurn(ledger, 'faiz'), true);
  assert.equal(tryEnqueueExtraTurn(ledger, 'faiz'), false); // capped at 1 per unit per round
  assert.equal(tryEnqueueExtraTurn(ledger, 'zio'), true);
  assert.equal(tryEnqueueExtraTurn(ledger, 'kabuto'), true);
  assert.equal(tryEnqueueExtraTurn(ledger, 'kuuga'), false); // capped at 3 per round

  assert.equal(popNextLivingExtraTurn(ledger, units), 'faiz');
  assert.equal(popNextLivingExtraTurn(ledger, units), 'zio');
  assert.equal(popNextLivingExtraTurn(ledger, units), 'kabuto');
  assert.equal(popNextLivingExtraTurn(ledger, units), null);

  resetExtraTurnLedgerForNewRound(ledger);
  assert.equal(tryEnqueueExtraTurn(ledger, 'faiz'), true);
});

// 3. Mid-round Action Advance deduplication
test('advanceSideInTurnOrder brings allies forward without duplicating UIDs', () => {
  const units = [
    { uid: 'h1', side: 'HERO' as const, hp: 100 },
    { uid: 'e1', side: 'ENEMY' as const, hp: 100 },
    { uid: 'h2', side: 'HERO' as const, hp: 100 },
    { uid: 'e2', side: 'ENEMY' as const, hp: 100 },
  ];
  const next = advanceSideInTurnOrder(['h1', 'e1', 'h2', 'e2', 'h2'], 0, units, 'HERO');
  assert.deepEqual(next, ['h1', 'h2', 'e1', 'e2']);
});

// 4. Turn preview
test('getTurnOrderPreview shows current and next-round units', () => {
  const units = [
    { uid: 'h1', name: 'Kuuga', side: 'HERO' as const, hp: 100, spd: 144 },
    { uid: 'e1', name: 'Boss', side: 'ENEMY' as const, hp: 100, spd: 110 },
  ];
  const preview = getTurnOrderPreview(['h1', 'e1'], 0, units, (u) => u.spd, 4);
  assert.equal(preview.length, 4);
  assert.equal(preview[0].isCurrent, true);
  assert.equal(preview[2].isNextRound, true);
});

// 5. Roster preservation & varied per-Rider cooldowns
test('All 31 characters preserved and Heisei 20 have non-identical individual Active cooldowns', () => {
  assert.equal(CHARACTERS.length, 31);
  const heisei = CHARACTERS.filter((c) => c.codexIndex >= 1 && c.codexIndex <= 20);
  assert.equal(heisei.length, 20);
  const cds = new Set(heisei.map((c) => getCanonicalActiveCooldown(c, c.activeSkill)));
  assert.ok(cds.size >= 3, `Expected varied cooldowns (1-3T), got ${[...cds].join(',')}`);
  for (const c of heisei) {
    const cd = getCanonicalActiveCooldown(c, c.activeSkill);
    assert.ok(cd >= 1 && cd <= 3, `${c.id} cooldown out of range: ${cd}`);
  }
});

// 6. Action validation
test('validateHeroAction enforces AP, Energy, Cooldown, Silence, and Freeze', () => {
  assert.equal(
    validateHeroAction({
      action: 'ACTIVE',
      actorAlive: true,
      actorEnergy: 50,
      actorSkillCooldown: 2,
      actorSilenceTurns: 0,
      actorFreezeTurns: 0,
      teamAp: 5,
      hasLivingEnemy: true,
    }).reason,
    'ON_COOLDOWN'
  );
  assert.equal(
    validateHeroAction({
      action: 'ACTIVE',
      actorAlive: true,
      actorEnergy: 50,
      actorSkillCooldown: 0,
      actorSilenceTurns: 0,
      actorFreezeTurns: 0,
      teamAp: 0,
      hasLivingEnemy: true,
    }).reason,
    'INSUFFICIENT_AP'
  );
  assert.equal(
    validateHeroAction({
      action: 'ULTIMATE',
      actorAlive: true,
      actorEnergy: 99,
      actorSkillCooldown: 0,
      actorSilenceTurns: 0,
      actorFreezeTurns: 0,
      teamAp: 0,
      hasLivingEnemy: true,
    }).reason,
    'INSUFFICIENT_ENERGY'
  );
  assert.equal(
    validateHeroAction({
      action: 'ULTIMATE',
      actorAlive: true,
      actorEnergy: 100,
      actorSkillCooldown: 0,
      actorSilenceTurns: 1,
      actorFreezeTurns: 0,
      teamAp: 0,
      hasLivingEnemy: true,
    }).reason,
    'SILENCED'
  );
  assert.equal(
    validateHeroAction({
      action: 'BASIC',
      actorAlive: true,
      actorEnergy: 0,
      actorSkillCooldown: 0,
      actorSilenceTurns: 0,
      actorFreezeTurns: 1,
      teamAp: 3,
      hasLivingEnemy: true,
    }).reason,
    'FROZEN'
  );
  assert.equal(
    validateHeroAction({
      action: 'ULTIMATE',
      actorAlive: true,
      actorEnergy: 100,
      actorSkillCooldown: 0,
      actorSilenceTurns: 0,
      actorFreezeTurns: 0,
      teamAp: 0,
      hasLivingEnemy: true,
    }).allowed,
    true
  );
});

// 7. Manual target selection + Taunt priority
test('resolveSingleEnemyTarget respects manual pick and Taunt override', () => {
  const enemies = [
    { uid: 'e1', hp: 50, maxHp: 100, tauntTurns: 0 },
    { uid: 'e2', hp: 100, maxHp: 100, tauntTurns: 0 },
  ];
  assert.equal(resolveSingleEnemyTarget(enemies, 'e2')?.uid, 'e2');
  const taunted = [
    { uid: 'e1', hp: 50, maxHp: 100, tauntTurns: 1 },
    { uid: 'e2', hp: 100, maxHp: 100, tauntTurns: 0 },
  ];
  assert.equal(resolveSingleEnemyTarget(taunted, 'e2')?.uid, 'e1');
  assert.equal(resolveSingleHeroTarget([{ uid: 'h1', hp: 50, maxHp: 100, tauntTurns: 1 }, { uid: 'h2', hp: 50, maxHp: 100 }])?.uid, 'h1');
});

// 8. AP budget cap & clamps
test('AP and Energy clamps + round bonus AP guard', () => {
  assert.equal(clampTeamAp(9), 5);
  assert.equal(clampTeamAp(-2), 0);
  assert.equal(clampUnitEnergy(140), 100);
  const guard = createRoundApGuard(1);
  assert.equal(consumeBonusApBudget(guard, 2, 1), 2);
  assert.equal(consumeBonusApBudget(guard, 2, 1), 1); // capped at 3/round
  assert.equal(consumeBonusApBudget(guard, 1, 1), 0);
  assert.equal(consumeBonusApBudget(guard, 2, 2), 2); // resets next round
});

// 9. Deterministic elemental damage + STAB + Psychic DEF ignore
test('Elemental matrix & deterministic seeded RNG damage', () => {
  assert.equal(getElementalMatchup('Light', 'Shadow').multiplier, 2.0);
  assert.equal(getElementalMatchup('Fire', 'Wind').multiplier, 1.5);
  assert.equal(getElementalMatchup('Fire', 'Water').multiplier, 0.75);
  assert.equal(getElementalMatchup('Fire', 'Fire').multiplier, 1.2);
  assert.equal(getElementalMatchup('Psychic', 'Fire').ignoreDefBonusPct, 20);

  const r1 = computeFinalElementalDamage({
    atk: 1000,
    skillMult: 1.5,
    defenderDef: 300,
    attackerElement: 'Fire',
    defenderElement: 'Wind',
    rng: createSeededRng(42),
  });
  const r2 = computeFinalElementalDamage({
    atk: 1000,
    skillMult: 1.5,
    defenderDef: 300,
    attackerElement: 'Fire',
    defenderElement: 'Wind',
    rng: createSeededRng(42),
  });
  assert.equal(r1.damage, r2.damage);
  assert.equal(computeCanonicalSkillScale(5), 1.2);
});

// 10. Action lock & receipt dedup
test('Action lock and receipt prevent double execution on rapid taps / skip', () => {
  const lock = createActionExecutionLock();
  const tok = tryAcquireActionLock(lock);
  assert.notEqual(tok, null);
  assert.equal(tryAcquireActionLock(lock), null);
  releaseActionLock(lock, tok!);
  assert.notEqual(tryAcquireActionLock(lock), null);

  const receipts = new Set<string>();
  assert.equal(markReceiptApplied(receipts, 'ult-1'), true);
  assert.equal(markReceiptApplied(receipts, 'ult-1'), false);
});

// 11. DoT, Resistance, Boss Phases & Extra-Turn Decay Protection
test('DoT ticks, Boss control resistance, Boss phases & Extra-turn decay protection', () => {
  const dot = computeStartOfTurnDots({
    maxHp: 1000,
    isEnemy: false,
    burnTurns: 1,
    poisonTurns: 1,
    bleedTurns: 1,
  });
  assert.equal(dot.totalDmg, 125); // 50 + 40 + 35

  const alwaysLow = () => 0.1; // 10%
  assert.equal(isDebuffResisted({ kind: 'FREEZE', targetIsBoss: true, rng: alwaysLow }), true);
  assert.equal(isDebuffResisted({ kind: 'BURN', targetEffectResPct: 30, rng: alwaysLow }), true);
  assert.equal(isDebuffResisted({ kind: 'BURN', targetEffectResPct: 0, rng: alwaysLow }), false);

  assert.equal(evaluateBossPhase(550, 1000, 1).nextPhase, 2);
  assert.equal(evaluateBossPhase(250, 1000, 2).nextPhase, 3);
  assert.equal(evaluateBossPhase(250, 1000, 3).triggered, false);

  type MockUnit = BaseCombatUnit & { skillCooldown: number; atkPct: number; defPct: number; defDebPct: number };
  const adapter: CombatStatAdapter<MockUnit> = {
    getAtkBuffPct: (u) => u.atkPct,
    setAtkBuff: (u, pct, turns) => ({ ...u, atkPct: pct, atkBuffTurns: turns }),
    getDefBuffPct: (u) => u.defPct,
    setDefBuff: (u, pct, turns) => ({ ...u, defPct: pct, defBuffTurns: turns }),
    getDefDebuffPct: (u) => u.defDebPct,
    setDefDebuff: (u, pct, turns) => ({ ...u, defDebPct: pct, defDebuffTurns: turns }),
  };
  const sample: MockUnit = {
    uid: 'u1',
    name: 'Kuuga',
    side: 'HERO',
    hp: 100,
    maxHp: 100,
    atk: 100,
    def: 50,
    spd: 144,
    energy: 50,
    atkBuffTurns: 2,
    defBuffTurns: 2,
    defDebuffTurns: 2,
    invincibleTurns: 1,
    skillCooldown: 2,
    atkPct: 20,
    defPct: 20,
    defDebPct: 20,
    ...INITIAL_BUFF_TRACKERS,
  };
  const afterExtra = decayUnitTurnState(sample, adapter, { isExtraTurn: true });
  assert.equal(afterExtra.atkBuffTurns, 2);
  assert.equal(afterExtra.skillCooldown, 2);
  const afterNormal = decayUnitTurnState(sample, adapter, { isExtraTurn: false });
  assert.equal(afterNormal.atkBuffTurns, 1);
  assert.equal(afterNormal.skillCooldown, 1);
});

// 12. Unified Enemy AI
test('chooseUnifiedEnemySkill respects Silence, Energy, and Cooldown', () => {
  const kit = resolveEnemyKit({
    id: 'test-boss',
    name: 'Evolto',
    isBoss: true,
    spriteId: 'evolto-ultimate',
    level: 50,
    element: 'Shadow',
    hp: 50000,
    atk: 500,
    def: 200,
    spd: 130,
    skillName: 'Black Hole',
    skillMultiplier: 2.0,
    palette: { body: '#000', dark: '#000', accent: '#f00', eye: '#ff0' },
  });
  assert.equal(
    chooseUnifiedEnemySkill({
      actorEnergy: 100,
      actorSkillCooldown: 0,
      actorSilenceTurns: 1,
      actorHpRatio: 0.5,
      allyLowHpRatio: 0.5,
      kit,
    }).slot,
    'BASIC'
  );
  assert.equal(
    chooseUnifiedEnemySkill({
      actorEnergy: 100,
      actorSkillCooldown: 2,
      actorSilenceTurns: 0,
      actorHpRatio: 0.5,
      allyLowHpRatio: 0.5,
      kit,
    }).slot,
    'ULTIMATE'
  );
});

// 13. Versioned Save Migration
test('normalizeSaveState upgrades legacy save to v3 while preserving all player data', () => {
  const migrated = normalizeSaveState({
    playerName: 'LegacyTester',
    gold: 77777,
    gems: 5555,
    teamIds: ['PR-001', 'PR-018', 'PR-013'],
    heroes: {
      'PR-001': { charId: 'PR-001', unlocked: true, level: 80, exp: 0, evolution: 4, skillLevel: 7, awakening: 3, shards: 12 },
      'PR-018': { charId: 'PR-018', unlocked: true, level: 60, exp: 0, evolution: 2, skillLevel: 5, awakening: 1, shards: 5 },
    },
  });
  assert.equal(migrated.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(migrated.gold, 77777);
  assert.equal(migrated.gems, 5555);
  assert.deepEqual(migrated.teamIds, ['PR-001', 'PR-018', 'PR-013']);
  assert.equal(migrated.heroes['PR-001'].level, 80);
  assert.equal(migrated.heroes['PR-018'].level, 60);
  assert.equal(Object.keys(migrated.heroes).length, 31);
  assert.ok(migrated.combatSettings && migrated.combatSettings.presets.length >= 1);
});

// 14. v3.1 Formation slotIndex tie-breaking
test('v3.1 SPD tie-breaking honors lower formation slotIndex before role/ID', () => {
  const units = [
    { uid: 'h-slot2', name: 'DPS-Slot2', side: 'HERO' as const, hp: 100, spd: 120, slotIndex: 2, charDef: { id: 'PR-001', role: 'DPS' as const } },
    { uid: 'h-slot0', name: 'Tank-Slot0', side: 'HERO' as const, hp: 100, spd: 120, slotIndex: 0, charDef: { id: 'PR-010', role: 'Tank' as const } },
    { uid: 'h-slot1', name: 'Support-Slot1', side: 'HERO' as const, hp: 100, spd: 120, slotIndex: 1, charDef: { id: 'PR-018', role: 'Support' as const } },
  ];
  assert.deepEqual(buildRoundTurnOrder(units, (u) => u.spd), ['h-slot0', 'h-slot1', 'h-slot2']);
});

// 15. v3.1 Default Skill Queue generation
test('v3.1 buildDefaultSkillQueueForTeam creates ordered Ultimates & Actives for 3 Riders', () => {
  const queue = buildDefaultSkillQueueForTeam(['PR-001', 'PR-018', 'PR-010'], CHARACTER_MAP);
  assert.equal(queue.length, 6);
  assert.equal(queue[0].skillSlot, 'ULTIMATE');
  assert.equal(queue[1].skillSlot, 'ULTIMATE');
  assert.equal(queue[2].skillSlot, 'ULTIMATE');
  assert.equal(queue[3].riderId, 'PR-018'); // Support active prioritized before DPS
  assert.equal(queue[3].skillSlot, 'ACTIVE');
});

// 16. v3.1 Skill Queue selection, owner isolation, skipping, dedup & BASIC fallback
test('v3.1 selectSkillFromQueue enforces owner isolation, priority skip, dedup, and fallback', () => {
  const kuuga = CHARACTER_MAP['PR-001'];
  const ghost = CHARACTER_MAP['PR-018'];
  const actor = {
    uid: 'hero-kuuga',
    charId: 'PR-001',
    side: 'HERO' as const,
    hp: 1000,
    maxHp: 1000,
    atk: 300,
    energy: 50,
    skillCooldown: 0,
    silenceTurns: 0,
    freezeTurns: 0,
  };
  const enemies = [
    { uid: 'e1', side: 'ENEMY' as const, hp: 500, maxHp: 500, atk: 120, energy: 0, skillCooldown: 0, silenceTurns: 0, freezeTurns: 0 },
  ];
  const entries = [
    // Belongs to Ghost — MUST NEVER execute on Kuuga's turn
    {
      id: 'q-ghost-act',
      riderId: ghost.id,
      skillSlot: 'ACTIVE' as const,
      skillName: ghost.activeSkill.name,
      priority: 1,
      targetingPolicy: 'AUTO' as const,
      requiredAp: 0,
      requiredEnergy: 0,
      cooldownRequired: 0,
      condition: 'ALWAYS' as const,
      enabled: true,
    },
    // Requires 100 EN (actor only has 50) — must skip
    {
      id: 'q-kuuga-ult',
      riderId: kuuga.id,
      skillSlot: 'ULTIMATE' as const,
      skillName: kuuga.ultimateSkill.name,
      priority: 2,
      targetingPolicy: 'BOSS_FIRST' as const,
      requiredAp: 0,
      requiredEnergy: 100,
      cooldownRequired: 0,
      condition: 'ENERGY_FULL' as const,
      enabled: true,
    },
    // Valid Active
    {
      id: 'q-kuuga-act',
      riderId: kuuga.id,
      skillSlot: 'ACTIVE' as const,
      skillName: kuuga.activeSkill.name,
      priority: 3,
      targetingPolicy: 'LOWEST_HP_ENEMY' as const,
      requiredAp: 1,
      requiredEnergy: 0,
      cooldownRequired: 2,
      condition: 'ALWAYS' as const,
      enabled: true,
    },
  ];
  const executed = new Set<string>();
  const r1 = selectSkillFromQueue({
    actor,
    charDef: kuuga,
    basicSkill: kuuga.basicSkill,
    activeSkill: kuuga.activeSkill,
    ultimateSkill: kuuga.ultimateSkill,
    aliveEnemies: enemies,
    aliveHeroes: [actor],
    teamAp: 3,
    entries,
    executedEntryIds: executed,
  });
  assert.equal(r1.action, 'ACTIVE');
  assert.equal(r1.entryId, 'q-kuuga-act');
  assert.equal(r1.source, 'QUEUE');

  // Calling again with same executed set skips already-executed entry and falls back to BASIC
  const r2 = selectSkillFromQueue({
    actor,
    charDef: kuuga,
    basicSkill: kuuga.basicSkill,
    activeSkill: kuuga.activeSkill,
    ultimateSkill: kuuga.ultimateSkill,
    aliveEnemies: enemies,
    aliveHeroes: [actor],
    teamAp: 3,
    entries,
    executedEntryIds: executed,
  });
  assert.equal(r2.action, 'BASIC');
  assert.equal(r2.source, 'FALLBACK_BASIC');

  // Insufficient AP falls back safely to BASIC
  const r3 = selectSkillFromQueue({
    actor,
    charDef: kuuga,
    basicSkill: kuuga.basicSkill,
    activeSkill: kuuga.activeSkill,
    ultimateSkill: kuuga.ultimateSkill,
    aliveEnemies: enemies,
    aliveHeroes: [actor],
    teamAp: 0,
    entries,
  });
  assert.equal(r3.action, 'BASIC');
  assert.equal(r3.source, 'FALLBACK_BASIC');
});

// 17. v3.1 Targeting policies + Taunt override
test('v3.1 Skill Queue targeting policies pick BOSS_FIRST, HIGHEST_ATK_ENEMY, LOWEST_HP_ALLY, and respect Taunt', () => {
  const kuuga = CHARACTER_MAP['PR-001'];
  const actor = {
    uid: 'h1',
    charId: 'PR-001',
    side: 'HERO' as const,
    hp: 900,
    maxHp: 1000,
    atk: 300,
    energy: 100,
    skillCooldown: 0,
    silenceTurns: 0,
    freezeTurns: 0,
  };
  const allyLow = { ...actor, uid: 'h2', hp: 200, maxHp: 1000 };
  const enemies = [
    { uid: 'e-low', side: 'ENEMY' as const, hp: 100, maxHp: 500, atk: 50, energy: 0, skillCooldown: 0, silenceTurns: 0, freezeTurns: 0 },
    { uid: 'e-atk', side: 'ENEMY' as const, hp: 400, maxHp: 500, atk: 900, energy: 0, skillCooldown: 0, silenceTurns: 0, freezeTurns: 0 },
    { uid: 'e-boss', side: 'ENEMY' as const, hp: 800, maxHp: 1000, atk: 400, isBoss: true, energy: 0, skillCooldown: 0, silenceTurns: 0, freezeTurns: 0 },
  ];
  const makeEntry = (targetingPolicy: 'BOSS_FIRST' | 'HIGHEST_ATK_ENEMY' | 'LOWEST_HP_ENEMY' | 'LOWEST_HP_ALLY') => [
    {
      id: `q-${targetingPolicy}`,
      riderId: 'PR-001',
      skillSlot: 'ULTIMATE' as const,
      skillName: kuuga.ultimateSkill.name,
      priority: 1,
      targetingPolicy,
      requiredAp: 0,
      requiredEnergy: 100,
      cooldownRequired: 0,
      condition: 'ALWAYS' as const,
      enabled: true,
    },
  ];
  assert.equal(
    selectSkillFromQueue({ actor, charDef: kuuga, ultimateSkill: kuuga.ultimateSkill, aliveEnemies: enemies, aliveHeroes: [actor, allyLow], teamAp: 3, entries: makeEntry('BOSS_FIRST') }).targetUid,
    'e-boss'
  );
  assert.equal(
    selectSkillFromQueue({ actor, charDef: kuuga, ultimateSkill: kuuga.ultimateSkill, aliveEnemies: enemies, aliveHeroes: [actor, allyLow], teamAp: 3, entries: makeEntry('HIGHEST_ATK_ENEMY') }).targetUid,
    'e-atk'
  );
  assert.equal(
    selectSkillFromQueue({ actor, charDef: kuuga, ultimateSkill: kuuga.ultimateSkill, aliveEnemies: enemies, aliveHeroes: [actor, allyLow], teamAp: 3, entries: makeEntry('LOWEST_HP_ALLY') }).targetUid,
    'h2'
  );
  // Taunt overrides BOSS_FIRST
  const taunted = enemies.map((e) => (e.uid === 'e-low' ? { ...e, tauntTurns: 1 } : e));
  assert.equal(
    selectSkillFromQueue({ actor, charDef: kuuga, ultimateSkill: kuuga.ultimateSkill, aliveEnemies: taunted, aliveHeroes: [actor], teamAp: 3, entries: makeEntry('BOSS_FIRST') }).targetUid,
    'e-low'
  );
});

// 18. v3.1 Queue editing helpers
test('v3.1 Queue reorder, toggle, add, and remove preserve contiguous priority ordering', () => {
  const base = buildDefaultSkillQueueForTeam(['PR-001', 'PR-018', 'PR-010'], CHARACTER_MAP);
  const moved = reorderSkillQueueEntry(base, base[1].id, 'UP');
  assert.equal(moved[0].id, base[1].id);
  assert.deepEqual(moved.map((e) => e.priority), [1, 2, 3, 4, 5, 6]);

  const toggled = toggleSkillQueueEntry(moved, moved[0].id);
  assert.equal(toggled[0].enabled, false);

  const added = addSkillQueueEntry(toggled, {
    id: 'q-extra',
    riderId: 'PR-001',
    skillSlot: 'GUARD',
    skillName: 'GUARD',
    targetingPolicy: 'SELF',
    requiredAp: 0,
    requiredEnergy: 0,
    cooldownRequired: 0,
    condition: 'SELF_HP_BELOW_60',
    enabled: true,
  });
  assert.equal(added.length, 7);
  assert.equal(added[6].priority, 7);

  const removed = removeSkillQueueEntry(added, 'q-extra');
  assert.equal(removed.length, 6);
  assert.deepEqual(removed.map((e) => e.priority), [1, 2, 3, 4, 5, 6]);
});

// 19. v3.1 Optional Global Skill Action Interval (default disabled)
test('v3.1 globalSkillIntervalEnabled blocks repeated Active/Ult same round only when enabled', () => {
  const kuuga = CHARACTER_MAP['PR-001'];
  const actor = {
    uid: 'h1',
    charId: 'PR-001',
    side: 'HERO' as const,
    hp: 1000,
    maxHp: 1000,
    atk: 300,
    energy: 100,
    skillCooldown: 0,
    silenceTurns: 0,
    freezeTurns: 0,
  };
  const enemies = [{ uid: 'e1', side: 'ENEMY' as const, hp: 500, maxHp: 500, atk: 100, energy: 0, skillCooldown: 0, silenceTurns: 0, freezeTurns: 0 }];
  const entries = buildDefaultSkillQueueForTeam(['PR-001'], CHARACTER_MAP);

  const offRes = selectSkillFromQueue({
    actor, charDef: kuuga, ultimateSkill: kuuga.ultimateSkill, aliveEnemies: enemies, aliveHeroes: [actor], teamAp: 3, entries,
    lastGlobalSkillRound: 2, currentRound: 2, globalSkillIntervalEnabled: false,
  });
  assert.equal(offRes.action, 'ULTIMATE');

  const onRes = selectSkillFromQueue({
    actor, charDef: kuuga, ultimateSkill: kuuga.ultimateSkill, aliveEnemies: enemies, aliveHeroes: [actor], teamAp: 3, entries,
    lastGlobalSkillRound: 2, currentRound: 2, globalSkillIntervalEnabled: true,
  });
  assert.equal(onRes.action, 'BASIC');
});

// 20. v3.1 Preset normalization & mode scope resolution
test('v3.1 normalizeCombatSettings upgrades missing settings and resolves mode-scoped presets', () => {
  const norm = normalizeCombatSettings(undefined, ['PR-001', 'PR-018', 'PR-010'], CHARACTER_MAP);
  assert.equal(norm.controlMode, 'AUTO');
  assert.equal(norm.globalSkillIntervalEnabled, false);
  const preset = resolveActivePresetForMode(norm, 'STORY');
  assert.ok(preset && preset.entries.length === 6);
  assert.equal(CURRENT_SAVE_VERSION, 4);
});

console.log(`\nALL ${passed} COMBAT SYSTEM 3.1 TESTS PASSED!`);
