import assert from 'node:assert/strict';
import {
  applyFormationStatBonuses,
  buildDefaultSkillQueueForTeam,
  buildRoundTurnOrder,
  canActivateUltimate,
  consumeUltimateEnergy,
  createDefaultCombatSettings,
  createDefaultFormationFromTeam,
  createEmptyFormationSlots,
  createEnergyGrantLedger,
  createExtraTurnLedger,
  createPersistentQueueCursor,
  createUnitCooldownState,
  DEFAULT_COMBAT_CONFIG,
  deriveTeamIdsFromFormation,
  getIndividualCooldown,
  grantEnergySafely,
  MAX_ACTIVE_RIDERS,
  MAX_NORMAL_QUEUE_SLOTS,
  MAX_REPEAT_QUEUE_SLOTS,
  moveRiderToRow,
  normalizeCombatSettings,
  normalizeFormationSlots,
  placeRiderInFormation,
  popNextLivingExtraTurn,
  resolveActivePresetForMode,
  resolveTargetsByRule,
  selectSkillFromQueue,
  startActiveSkillCooldown,
  startUltimateCooldown,
  tickCooldownsOnOwnerTurn,
  tryEnqueueExtraTurn,
} from '../src/combat';
import { CHARACTER_MAP } from '../src/data/characters';
import {
  createInitialSaveState,
  CURRENT_SAVE_VERSION,
  normalizeSaveState,
} from '../src/utils/gameLogic';
import { getTeamEraSyncInfo } from '../src/utils/patrolFarming';
import { SkillQueueEntry } from '../src/types/game';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

const FOUR_RIDERS: [string, string, string, string] = ['PR-001', 'PR-002', 'PR-003', 'PR-004'];

test('5.1-1 Combat 5.1 config enforces 4 active Riders, 3 Normal Queue, 10 Repeat Queue', () => {
  assert.equal(DEFAULT_COMBAT_CONFIG.version, '5.1');
  assert.equal(MAX_ACTIVE_RIDERS, 4);
  assert.equal(DEFAULT_COMBAT_CONFIG.formation.maxActiveRiders, 4);
  assert.equal(MAX_NORMAL_QUEUE_SLOTS, 3);
  assert.equal(MAX_REPEAT_QUEUE_SLOTS, 10);
  assert.equal(DEFAULT_COMBAT_CONFIG.formation.frontRowDefBonusPct, 10);
  assert.equal(DEFAULT_COMBAT_CONFIG.formation.backRowAtkBonusPct, 10);
});

test('5.1-2 Default formation places 4 Riders into 2 Front / 2 Back inside 6-slot battlefield array', () => {
  const slots = createDefaultFormationFromTeam(FOUR_RIDERS, CHARACTER_MAP);
  assert.equal(slots.length, 6);
  const occupied = slots.filter(Boolean);
  assert.equal(occupied.length, 4);
  assert.equal(new Set(occupied).size, 4, 'No duplicate Rider allowed');
  const derived = deriveTeamIdsFromFormation(slots);
  assert.equal(derived.length, 4);
  assert.equal(new Set(derived.filter(Boolean)).size, 4);
});

test('5.1-3 Strictly blocks 5th Rider and prevents duplicate character selection', () => {
  let slots = createDefaultFormationFromTeam(FOUR_RIDERS, CHARACTER_MAP);
  const openIdx = slots.findIndex((s) => s === null);
  assert.ok(openIdx !== -1);
  const over = placeRiderInFormation(slots, openIdx, 'PR-005');
  assert.equal(over.error, 'MAX_ACTIVE_REACHED');
  assert.equal(over.nextSlots.filter(Boolean).length, 4);
  assert.ok(!over.nextSlots.includes('PR-005'));

  // Swapping onto an occupied slot succeeds without exceeding 4
  const occupiedIdx = slots.findIndex((s) => s === 'PR-001');
  const swapped = placeRiderInFormation(slots, occupiedIdx, 'PR-005');
  assert.equal(swapped.error, undefined);
  assert.equal(swapped.nextSlots.filter(Boolean).length, 4);
  assert.ok(swapped.nextSlots.includes('PR-005'));
  assert.ok(!swapped.nextSlots.includes('PR-001'));
});

test('5.1-4 Supports flexible 6-slot row arrangements (2/2, 1/3, 3/1) and blocks 4th in one row', () => {
  const checkArrangement = (frontCount: number, backCount: number) => {
    let slots = createEmptyFormationSlots();
    FOUR_RIDERS.forEach((id, idx) => {
      const row = idx < frontCount ? 'FRONT' : 'BACK';
      const res = moveRiderToRow(slots, id, row);
      assert.equal(res.error, undefined, `Failed placing ${id} in ${row}`);
      slots = res.nextSlots;
    });
    assert.equal(slots.slice(0, 3).filter(Boolean).length, frontCount);
    assert.equal(slots.slice(3, 6).filter(Boolean).length, backCount);
    assert.equal(slots.filter(Boolean).length, 4);
  };

  checkArrangement(2, 2);
  checkArrangement(1, 3);
  checkArrangement(3, 1);

  // Attempting to cram a 4th Rider into a 3-slot Front row returns ROW_FULL
  let fullFront = createEmptyFormationSlots();
  ['PR-001', 'PR-002', 'PR-003'].forEach((id) => {
    fullFront = moveRiderToRow(fullFront, id, 'FRONT').nextSlots;
  });
  const overflow = moveRiderToRow(fullFront, 'PR-004', 'FRONT');
  assert.equal(overflow.error, 'ROW_FULL');
});

test('5.1-5 Row bonuses apply dynamically (+10% DEF Front / +10% ATK Back) without mutating base stats', () => {
  const base = { atk: 1000, def: 500 };
  const front = applyFormationStatBonuses(base, 'FRONT');
  const back = applyFormationStatBonuses(base, 'BACK');
  assert.equal(front.def, 550);
  assert.equal(front.atk, 1000);
  assert.equal(back.atk, 1100);
  assert.equal(back.def, 500);
  assert.equal(base.atk, 1000);
  assert.equal(base.def, 500);
});

test('5.1-6 Normal Queue caps at 3 entries, Repeat Queue caps at 10, ACTIVE-only, Ultimates auto-managed', () => {
  const normalDefault = buildDefaultSkillQueueForTeam(FOUR_RIDERS, CHARACTER_MAP, 'NORMAL');
  const repeatDefault = buildDefaultSkillQueueForTeam(FOUR_RIDERS, CHARACTER_MAP, 'REPEAT');
  assert.ok(normalDefault.length <= 3 && normalDefault.length >= 1);
  assert.ok(normalDefault.every((e) => e.skillSlot === 'ACTIVE'), 'Normal default queue MUST be ACTIVE-only');
  assert.ok(repeatDefault.length <= 10 && repeatDefault.length >= 8);
  assert.ok(repeatDefault.every((e) => e.skillSlot === 'ACTIVE'), 'Repeat default queue MUST be ACTIVE-only');

  const settings = createDefaultCombatSettings(FOUR_RIDERS, CHARACTER_MAP);
  // Build 12 ACTIVE entries and verify independent capping
  const manyEntries: SkillQueueEntry[] = Array.from({ length: 12 }, (_, i) => ({
    id: `entry-${i + 1}`,
    riderId: FOUR_RIDERS[i % 4],
    skillSlot: 'ACTIVE',
    skillId: `${FOUR_RIDERS[i % 4]}:ACTIVE`,
    skillName: `Skill ${i + 1}`,
    priority: i + 1,
    targetingPolicy: 'AUTO',
    requiredEnergy: 0,
    cooldownRequired: 0,
    condition: 'ALWAYS',
    enabled: true,
  }));

  const normalized = normalizeCombatSettings(
    {
      ...settings,
      presets: [{ ...settings.presets[0], entries: manyEntries }],
      repeatPresets: [{ ...settings.repeatPresets![0], entries: manyEntries }],
    },
    FOUR_RIDERS,
    CHARACTER_MAP
  );

  assert.equal(normalized.presets[0].entries.length, 3, 'Normal Queue MUST cap at 3');
  assert.equal(normalized.repeatPresets![0].entries.length, 10, 'Repeat Queue MUST cap at 10');

  // Legacy BASIC / ULTIMATE entries are stripped safely on normalize
  const withLegacyNonActive = normalizeCombatSettings(
    {
      ...settings,
      presets: [
        {
          ...settings.presets[0],
          entries: [
            manyEntries[0],
            { ...manyEntries[1], id: 'legacy-b', skillSlot: 'BASIC' },
            { ...manyEntries[2], id: 'legacy-u', skillSlot: 'ULTIMATE' },
          ],
        },
      ],
    },
    FOUR_RIDERS,
    CHARACTER_MAP
  );
  assert.equal(withLegacyNonActive.presets[0].entries.length, 1);
  assert.equal(withLegacyNonActive.presets[0].entries[0].skillSlot, 'ACTIVE');

  // Mutating Normal preset must NEVER affect Repeat preset
  const editedNormal = normalizeCombatSettings(
    {
      ...normalized,
      presets: [{ ...normalized.presets[0], name: 'BOSS NORMAL', entries: [manyEntries[0]] }],
    },
    FOUR_RIDERS,
    CHARACTER_MAP
  );
  assert.equal(editedNormal.presets[0].entries.length, 1);
  assert.equal(editedNormal.repeatPresets![0].entries.length, 10);

  const normResolved = resolveActivePresetForMode(editedNormal, 'STORY', 'NORMAL');
  const repResolved = resolveActivePresetForMode(editedNormal, 'INFINITE', 'REPEAT');
  assert.equal(normResolved?.queueMode, 'NORMAL');
  assert.equal(repResolved?.queueMode, 'REPEAT');
  assert.notEqual(normResolved?.id, repResolved?.id);
});

test('5.1-7 Repeat Queue (10 ACTIVE entries) loops persistently across waves without deadlock or duplicate actions', () => {
  const entries: SkillQueueEntry[] = Array.from({ length: 10 }, (_, i) => ({
    id: `rq-${i + 1}`,
    riderId: FOUR_RIDERS[0],
    skillSlot: 'ACTIVE',
    skillId: `${FOUR_RIDERS[0]}:ACTIVE`,
    skillName: `Loop ${i + 1}`,
    priority: i + 1,
    targetingPolicy: 'AUTO',
    requiredEnergy: 0,
    cooldownRequired: 0,
    condition: 'ALWAYS',
    enabled: true,
  }));

  const actor = {
    uid: 'hero-1',
    charId: FOUR_RIDERS[0],
    side: 'HERO' as const,
    row: 'FRONT' as const,
    hp: 1000,
    maxHp: 1000,
    atk: 300,
    energy: 0,
    skillCooldown: 0,
    globalSkillCooldown: 0,
    ultimateCooldown: 0,
    silenceTurns: 0,
    freezeTurns: 0,
  };
  const enemies = [
    {
      uid: 'enemy-1',
      side: 'ENEMY' as const,
      row: 'FRONT' as const,
      hp: 5000,
      maxHp: 5000,
      atk: 200,
      energy: 0,
      skillCooldown: 0,
      silenceTurns: 0,
      freezeTurns: 0,
    },
  ];
  const cursor = createPersistentQueueCursor();

  // Simulate Wave 1 (6 actions) -> Wave 2 (6 actions) preserving cursor
  const fired: string[] = [];
  for (let turn = 0; turn < 12; turn++) {
    const res = selectSkillFromQueue({
      actor,
      charDef: CHARACTER_MAP[FOUR_RIDERS[0]],
      activePartyIds: [...FOUR_RIDERS],
      basicSkill: CHARACTER_MAP[FOUR_RIDERS[0]].basicSkill,
      activeSkill: CHARACTER_MAP[FOUR_RIDERS[0]].activeSkill,
      ultimateSkill: CHARACTER_MAP[FOUR_RIDERS[0]].ultimateSkill,
      aliveEnemies: enemies,
      aliveHeroes: [actor],
      entries,
      executedEntryIds: new Set<string>(),
      cursor,
    });
    assert.equal(res.source, 'QUEUE');
    fired.push(res.entryId!);
  }
  assert.equal(fired[0], 'rq-1');
  assert.equal(fired[9], 'rq-10');
  assert.equal(fired[10], 'rq-1', 'Queue MUST loop back to entry 1 after entry 10');
  assert.equal(fired[11], 'rq-2');
  assert.equal(cursor.loopsCompleted, 1);
});

test('5.1-8 4-Rider SPD initiative order, Hybrid CD, Energy + Ult CD, and extra turn cap work cleanly', () => {
  const units = [
    { uid: 'h1', side: 'HERO' as const, hp: 1000, spd: 110 },
    { uid: 'h2', side: 'HERO' as const, hp: 1000, spd: 145 },
    { uid: 'h3', side: 'HERO' as const, hp: 1000, spd: 120 },
    { uid: 'h4', side: 'HERO' as const, hp: 1000, spd: 145 },
    { uid: 'e1', side: 'ENEMY' as const, hp: 1000, spd: 130 },
  ];
  const order = buildRoundTurnOrder(units, (u) => u.spd);
  assert.deepEqual(order, ['h2', 'h4', 'e1', 'h3', 'h1']);

  const extraLedger = createExtraTurnLedger();
  assert.equal(tryEnqueueExtraTurn(extraLedger, 'h2', 1, 3), true);
  assert.equal(tryEnqueueExtraTurn(extraLedger, 'h2', 1, 3), false, 'Per-unit cap blocks loop');
  assert.equal(popNextLivingExtraTurn(extraLedger, units), 'h2');

  // Hybrid CD: GCD blocks active but never blocks basic or ultimate
  let cd = createUnitCooldownState();
  cd = startActiveSkillCooldown(cd, 'PR-001:ACTIVE', 3, DEFAULT_COMBAT_CONFIG.cooldown, 1);
  assert.equal(cd.globalSkillCooldown, 1);
  assert.equal(getIndividualCooldown(cd, 'PR-001:ACTIVE'), 3);
  cd = tickCooldownsOnOwnerTurn(cd, { turnToken: 'turn-1', isExtraTurn: false });
  assert.equal(cd.globalSkillCooldown, 0);
  assert.equal(getIndividualCooldown(cd, 'PR-001:ACTIVE'), 2);
  // Extra turn must NOT reduce cooldown
  cd = tickCooldownsOnOwnerTurn(cd, { turnToken: 'turn-extra', isExtraTurn: true });
  assert.equal(getIndividualCooldown(cd, 'PR-001:ACTIVE'), 2);

  // Energy + Ultimate gate
  const ledger = createEnergyGrantLedger();
  const granted = grantEnergySafely({
    currentEnergy: 80,
    source: 'BASIC_ATTACK',
    actionId: 'a1',
    unitUid: 'h1',
    ledger,
  });
  let en = granted.nextEnergy;
  assert.equal(en, 100);
  assert.equal(canActivateUltimate({ energy: en, ultimateCooldown: 1 }).allowed, false);
  assert.equal(canActivateUltimate({ energy: en, ultimateCooldown: 0 }).allowed, true);
  const consumed = consumeUltimateEnergy(en);
  assert.equal(consumed.ok, true);
  assert.equal(consumed.consumed, 100);
  assert.equal(consumed.nextEnergy, 0);
  cd = startUltimateCooldown(cd, 2);
  assert.equal(cd.ultimateCooldown, 2);

  // Targeting Front vs Back
  const foeF = { uid: 'f1', hp: 500, maxHp: 500, atk: 100, row: 'FRONT' as const };
  const foeB = { uid: 'b1', hp: 300, maxHp: 300, atk: 300, row: 'BACK' as const };
  assert.equal(
    resolveTargetsByRule({
      rule: 'FRONT_ROW',
      actorUid: 'h1',
      aliveEnemies: [foeF, foeB],
      aliveAllies: [],
    })[0].uid,
    'f1'
  );
  assert.equal(
    resolveTargetsByRule({
      rule: 'BACK_ROW',
      actorUid: 'h1',
      aliveEnemies: [foeF, foeB],
      aliveAllies: [],
    })[0].uid,
    'b1'
  );
});

test('5.1-9 Save migration (v5 3-Rider / 6-slot -> v6 4-Rider / 8-slot + Dual Queues) preserves all data', () => {
  const base = createInitialSaveState();
  const legacyV5 = {
    ...base,
    saveVersion: 5,
    gold: 555555,
    gems: 4321,
    teamIds: ['PR-001', 'PR-002', 'PR-003'],
    formationSlots: ['PR-001', null, null, 'PR-002', 'PR-003', null], // legacy length-6
    arena: {
      ...base.arena,
      defenseTeamIds: ['PR-001', 'PR-002', 'PR-003'],
    },
    combatSettings: {
      controlMode: 'AUTO' as const,
      activePresetId: 'old-nrm',
      modePresetMap: { GLOBAL: 'old-nrm' },
      globalSkillIntervalEnabled: false,
      presets: [
        {
          id: 'old-nrm',
          name: 'MY SAVED NORMAL',
          modeScope: 'GLOBAL' as const,
          teamIds: ['PR-001', 'PR-002', 'PR-003'],
          controlMode: 'AUTO' as const,
          updatedAt: 100,
          entries: [
            {
              id: 'keep-1',
              riderId: 'PR-001',
              skillSlot: 'ACTIVE' as const,
              skillName: 'Keep Active',
              priority: 1,
              targetingPolicy: 'AUTO' as const,
              requiredEnergy: 0,
              cooldownRequired: 2,
              condition: 'ALWAYS' as const,
              enabled: true,
            },
          ],
        },
      ],
    },
  };

  const migrated = normalizeSaveState(legacyV5);
  assert.equal(migrated.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(CURRENT_SAVE_VERSION, 6);
  assert.equal(migrated.gold, 555555);
  assert.equal(migrated.gems, 4321);
  assert.deepEqual(migrated.teamIds, ['PR-001', 'PR-002', 'PR-003', null]);
  assert.deepEqual(migrated.arena.defenseTeamIds, ['PR-001', 'PR-002', 'PR-003', null]);
  assert.equal(migrated.formationSlots?.length, 6);
  // Preserved Front/Back row positions from legacy 6-slot array!
  assert.equal(migrated.formationSlots?.[0], 'PR-001'); // F1 -> F1
  assert.equal(migrated.formationSlots?.[3], 'PR-002'); // B1 (idx 3) -> B1 (idx 3)
  assert.equal(migrated.formationSlots?.[4], 'PR-003'); // B2 (idx 4) -> B2 (idx 4)

  // Verify legacy length-8 array (with F4/B4 occupied) compacts losslessly into 6 slots
  const migratedFrom8 = normalizeFormationSlots(
    ['PR-001', null, null, 'PR-002', 'PR-003', null, null, 'PR-004'],
    FOUR_RIDERS,
    CHARACTER_MAP
  );
  assert.equal(migratedFrom8.length, 6);
  assert.equal(new Set(migratedFrom8.filter(Boolean)).size, 4);
  for (const id of FOUR_RIDERS) {
    assert.ok(migratedFrom8.includes(id), `Rider ${id} must not be dropped during 8->6 migration`);
  }

  // Normal queue preserved AND Repeat queue created independently
  assert.equal(migrated.combatSettings?.presets[0].name, 'MY SAVED NORMAL');
  assert.equal(migrated.combatSettings?.presets[0].entries[0].id, 'keep-1');
  assert.ok((migrated.combatSettings?.repeatPresets?.length ?? 0) >= 1);
  assert.ok((migrated.combatSettings?.repeatPresets?.[0].entries.length ?? 0) >= 1);

  // Era sync supports 4-Rider bonus
  const sync = getTeamEraSyncInfo(FOUR_RIDERS);
  assert.equal(sync.bonusPct, 50);
});

console.log(`\nALL COMBAT 5.1 CHECKS PASSED (${passed} test suites)`);
