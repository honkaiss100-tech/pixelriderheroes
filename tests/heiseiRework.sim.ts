import assert from 'node:assert/strict';
import {
  applyFormationStatBonuses,
  buildDefaultSkillQueueForTeam,
  buildRoundTurnOrder,
  calculateCombatDamage,
  computeStartOfTurnDots,
  consumeUltimateEnergy,
  createEnergyGrantLedger,
  createPersistentQueueCursor,
  createUnitCooldownState,
  decayUnitTurnState,
  DEFAULT_COMBAT_CONFIG,
  getCanonicalActiveCooldown,
  getCanonicalGlobalCooldown,
  getCanonicalSkillDamageType,
  getCanonicalUltimateCooldown,
  grantEnergySafely,
  HEISEI_20_COMBAT_AUDIT,
  resolveSingleEnemyTarget,
  resolveSingleHeroTarget,
  selectSkillFromQueue,
  startActiveSkillCooldown,
  startUltimateCooldown,
  tickCooldownsOnOwnerTurn,
  UnitCooldownState,
} from '../src/combat';
import { CHARACTER_MAP, HEISEI_REWORK_BASE_STATS } from '../src/data/characters';
import { CharacterDefinition, FormationRow, SkillDefinition } from '../src/types/game';
import { INITIAL_BUFF_TRACKERS, getEffectiveUnitSpd } from '../src/utils/combatBuffEngine';
import {
  applyHitDebuffsToTarget,
  applySkillUtilityEffects,
  BaseCombatUnit,
  CombatStatAdapter,
  computeConditionalDamageMult,
} from '../src/utils/skillEffectResolver';

interface SimUnit extends BaseCombatUnit {
  charId: string;
  role: 'DPS' | 'Tank' | 'Support';
  element: string;
  row: FormationRow;
  isBoss?: boolean;
  atkBuffPct: number;
  defBuffPct: number;
  defDebuffPct: number;
  skillCooldown: number;
  globalSkillCooldown: number;
  ultimateCooldown: number;
  cdState: UnitCooldownState;
  charDef?: CharacterDefinition;
  // Per-battle telemetry
  totalDmg: number;
  maxSingleHit: number;
  totalHeal: number;
  totalShield: number;
  dmgTaken: number;
  turns: number;
  activeCasts: number;
  ultCasts: number;
  basicCasts: number;
  aliveTurns: number;
}

const ADAPTER: CombatStatAdapter<SimUnit> = {
  getAtkBuffPct: (u) => u.atkBuffPct,
  setAtkBuff: (u, pct, turns) => ({ ...u, atkBuffPct: pct, atkBuffTurns: turns }),
  getDefBuffPct: (u) => u.defBuffPct,
  setDefBuff: (u, pct, turns) => ({ ...u, defBuffPct: pct, defBuffTurns: turns }),
  getDefDebuffPct: (u) => u.defDebuffPct,
  setDefDebuff: (u, pct, turns) => ({ ...u, defDebuffPct: pct, defDebuffTurns: turns }),
};

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeHeroUnit(charId: string, uid: string, row: FormationRow): SimUnit {
  const ch = CHARACTER_MAP[charId];
  assert.ok(ch, `Unknown Rider ${charId}`);
  const formed = applyFormationStatBonuses(
    { atk: ch.baseStats.atk, def: ch.baseStats.def },
    row
  );
  return {
    ...INITIAL_BUFF_TRACKERS,
    uid,
    charId: ch.id,
    name: ch.name,
    side: 'HERO',
    role: ch.role,
    element: ch.element,
    row,
    hp: ch.baseStats.hp,
    maxHp: ch.baseStats.hp,
    atk: formed.atk,
    def: formed.def,
    spd: ch.baseStats.spd,
    energy: DEFAULT_COMBAT_CONFIG.energy.startEnergyDefault,
    atkBuffPct: 0,
    atkBuffTurns: 0,
    defBuffPct: 0,
    defBuffTurns: 0,
    defDebuffPct: 0,
    defDebuffTurns: 0,
    invincibleTurns: 0,
    skillCooldown: 0,
    globalSkillCooldown: 0,
    ultimateCooldown: 0,
    cdState: createUnitCooldownState(),
    charDef: ch,
    totalDmg: 0,
    maxSingleHit: 0,
    totalHeal: 0,
    totalShield: 0,
    dmgTaken: 0,
    turns: 0,
    activeCasts: 0,
    ultCasts: 0,
    basicCasts: 0,
    aliveTurns: 0,
  };
}

function makeEnemyUnit(opts: {
  uid: string;
  name: string;
  row: FormationRow;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  element: string;
  isBoss?: boolean;
}): SimUnit {
  return {
    ...INITIAL_BUFF_TRACKERS,
    uid: opts.uid,
    charId: opts.uid,
    name: opts.name,
    side: 'ENEMY',
    role: opts.isBoss ? 'Tank' : 'DPS',
    element: opts.element,
    row: opts.row,
    isBoss: opts.isBoss,
    hp: opts.hp,
    maxHp: opts.hp,
    atk: opts.atk,
    def: opts.def,
    spd: opts.spd,
    energy: 0,
    atkBuffPct: 0,
    atkBuffTurns: 0,
    defBuffPct: 0,
    defBuffTurns: 0,
    defDebuffPct: 0,
    defDebuffTurns: 0,
    invincibleTurns: 0,
    skillCooldown: 0,
    globalSkillCooldown: 0,
    ultimateCooldown: 0,
    cdState: createUnitCooldownState(),
    totalDmg: 0,
    maxSingleHit: 0,
    totalHeal: 0,
    totalShield: 0,
    dmgTaken: 0,
    turns: 0,
    activeCasts: 0,
    ultCasts: 0,
    basicCasts: 0,
    aliveTurns: 0,
  };
}

function applyShieldSafe(u: SimUnit, rawDmg: number): { next: SimUnit; absorbed: number; hpDmg: number } {
  if (rawDmg <= 0) return { next: u, absorbed: 0, hpDmg: 0 };
  const absorbed = Math.min(u.shieldHp, rawDmg);
  const rem = Math.max(0, rawDmg - absorbed);
  let nextHp = Math.max(0, u.hp - rem);
  let extraLife = u.extraLife;
  if (nextHp === 0 && extraLife) {
    nextHp = Math.max(1, Math.round(u.maxHp * 0.2));
    extraLife = false;
  }
  return {
    next: {
      ...u,
      shieldHp: Math.max(0, u.shieldHp - absorbed),
      hp: nextHp,
      extraLife,
      dmgTaken: u.dmgTaken + rawDmg,
    },
    absorbed,
    hpDmg: rem,
  };
}

interface SimBattleResult {
  winner: 'HERO' | 'ENEMY' | 'DRAW';
  rounds: number;
  units: SimUnit[];
}

function runSingleBattle(params: {
  heroes: SimUnit[];
  enemies: SimUnit[];
  seed: number;
  maxRounds?: number;
  pvp?: boolean;
}): SimBattleResult {
  const rng = makeSeededRng(params.seed);
  const maxRounds = params.maxRounds ?? 20;
  let units: SimUnit[] = [...params.heroes, ...params.enemies].map((u) => ({ ...u }));
  const energyLedger = createEnergyGrantLedger();
  const heroQueue = buildDefaultSkillQueueForTeam(
    params.heroes.map((h) => h.charId),
    CHARACTER_MAP,
    'NORMAL'
  );
  const heroCursor = createPersistentQueueCursor();
  const enemyQueue = params.pvp
    ? buildDefaultSkillQueueForTeam(
        params.enemies.map((e) => e.charId),
        CHARACTER_MAP,
        'NORMAL'
      )
    : [];
  const enemyCursor = createPersistentQueueCursor();

  const syncCooldownFields = (u: SimUnit): SimUnit => ({
    ...u,
    skillCooldown: u.charDef ? u.cdState.individual[`${u.charId}:ACTIVE`] ?? 0 : u.skillCooldown,
    globalSkillCooldown: u.cdState.globalSkillCooldown,
    ultimateCooldown: u.cdState.ultimateCooldown,
  });

  let actionSeq = 0;

  for (let round = 1; round <= maxRounds; round++) {
    const alive = units.filter((u) => u.hp > 0);
    if (!alive.some((u) => u.side === 'HERO')) return { winner: 'ENEMY', rounds: round - 1, units };
    if (!alive.some((u) => u.side === 'ENEMY')) return { winner: 'HERO', rounds: round - 1, units };

    const order = buildRoundTurnOrder(alive, (u) => getEffectiveUnitSpd(u));

    for (const uid of order) {
      const aIdx = units.findIndex((u) => u.uid === uid);
      if (aIdx === -1 || units[aIdx].hp <= 0) continue;

      let actor = units[aIdx];
      actionSeq += 1;
      const actionId = `r${round}-a${actionSeq}-${uid}`;

      // Owner-turn cooldown tick (single boundary, non-negative!)
      actor = syncCooldownFields({
        ...actor,
        cdState: tickCooldownsOnOwnerTurn(actor.cdState, { turnToken: actionId }),
        turns: actor.turns + 1,
        aliveTurns: actor.aliveTurns + 1,
      });
      assert.ok(actor.skillCooldown >= 0, 'Negative skillCooldown');
      assert.ok(actor.globalSkillCooldown >= 0, 'Negative globalSkillCooldown');
      assert.ok(actor.ultimateCooldown >= 0, 'Negative ultimateCooldown');

      // Start-of-turn Regen & Energy Regen
      if (actor.regenTurns > 0 && actor.regenPct > 0) {
        const healAmt = Math.round((actor.maxHp * actor.regenPct) / 100);
        const nextHp = Math.min(actor.maxHp, actor.hp + healAmt);
        actor = { ...actor, hp: nextHp, totalHeal: actor.totalHeal + (nextHp - actor.hp) };
      }
      if (actor.energyRegenTurns > 0 && actor.energyRegenAmt > 0) {
        const nextEn = Math.min(100, actor.energy + actor.energyRegenAmt);
        actor = { ...actor, energy: nextEn };
      }

      // DoTs
      const dots = computeStartOfTurnDots({
        maxHp: actor.maxHp,
        isEnemy: actor.side === 'ENEMY',
        isBoss: Boolean(actor.isBoss),
        burnTurns: actor.burnTurns,
        poisonTurns: actor.poisonTurns,
        bleedTurns: actor.bleedTurns,
        shockTurns: actor.shockTurns,
      });
      if (dots.totalDmg > 0) {
        actor = applyShieldSafe(actor, dots.totalDmg).next;
      }
      units[aIdx] = actor;
      if (actor.hp <= 0) continue;

      const aliveEnemies = units.filter((u) => u.side !== actor.side && u.hp > 0);
      const aliveAllies = units.filter((u) => u.side === actor.side && u.hp > 0);
      if (aliveEnemies.length === 0) {
        return { winner: actor.side === 'HERO' ? 'HERO' : 'ENEMY', rounds: round, units };
      }

      let actionType: 'BASIC' | 'ACTIVE' | 'ULTIMATE' | 'GUARD' = 'BASIC';
      let chosenSkill: SkillDefinition | null = null;
      let targetUid: string | null = null;

      if (actor.charDef) {
        const sel = selectSkillFromQueue({
          actor,
          charDef: actor.charDef,
          activePartyIds: aliveAllies.map((a) => a.charId),
          basicSkill: actor.charDef.basicSkill,
          activeSkill: actor.charDef.activeSkill,
          ultimateSkill: actor.charDef.ultimateSkill,
          aliveEnemies,
          aliveHeroes: aliveAllies,
          entries: actor.side === 'HERO' ? heroQueue : enemyQueue,
          cursor: actor.side === 'HERO' ? heroCursor : enemyCursor,
        });
        actionType = sel.action;
        targetUid = sel.targetUid;
        chosenSkill =
          actionType === 'ULTIMATE'
            ? actor.charDef.ultimateSkill
            : actionType === 'ACTIVE'
              ? actor.charDef.activeSkill
              : actor.charDef.basicSkill;

        // Track action energy & cooldowns (no double grants!)
        if (actionType === 'ULTIMATE') {
          const cons = consumeUltimateEnergy(actor.energy);
          assert.equal(cons.ok, true, 'Ultimate must consume 100 Energy');
          const ultCd = getCanonicalUltimateCooldown(actor.charDef, chosenSkill);
          actor = syncCooldownFields({
            ...actor,
            energy: cons.nextEnergy,
            cdState: startUltimateCooldown(actor.cdState, ultCd),
            ultCasts: actor.ultCasts + 1,
          });
        } else if (actionType === 'ACTIVE') {
          const enRes = grantEnergySafely({
            currentEnergy: actor.energy,
            source: 'ACTIVE_SKILL',
            actionId,
            unitUid: actor.uid,
            ledger: energyLedger,
          });
          const actCd = getCanonicalActiveCooldown(actor.charDef, chosenSkill);
          const gcd = getCanonicalGlobalCooldown(actor.charDef, chosenSkill);
          actor = syncCooldownFields({
            ...actor,
            energy: enRes.nextEnergy,
            cdState: startActiveSkillCooldown(
              actor.cdState,
              `${actor.charId}:ACTIVE`,
              actCd,
              DEFAULT_COMBAT_CONFIG.cooldown,
              gcd
            ),
            activeCasts: actor.activeCasts + 1,
          });
        } else if (actionType === 'BASIC') {
          const enRes = grantEnergySafely({
            currentEnergy: actor.energy,
            source: 'BASIC_ATTACK',
            actionId,
            unitUid: actor.uid,
            ledger: energyLedger,
          });
          actor = { ...actor, energy: enRes.nextEnergy, basicCasts: actor.basicCasts + 1 };
        }
        units[aIdx] = actor;
      } else {
        // Simple AI enemy
        const tgt = resolveSingleHeroTarget(aliveEnemies, rng, { preferFrontRow: true });
        targetUid = tgt?.uid ?? null;
        const mult = actor.isBoss && round % 3 === 0 ? 1.35 : 0.95;
        chosenSkill = {
          name: actor.isBoss ? 'Boss Strike' : 'Mob Hit',
          description: '',
          multiplier: mult,
          target: actor.isBoss && round % 3 === 0 ? 'ALL_ENEMIES' : 'SINGLE_ENEMY',
          damageType: 'PHYSICAL',
        };
      }

      assert.ok(actor.energy >= 0 && actor.energy <= 100, `Energy out of bounds: ${actor.energy}`);

      const isSupportTarget =
        chosenSkill.target === 'TEAM_HEAL' ||
        chosenSkill.target === 'TEAM_ATK_BUFF' ||
        chosenSkill.target === 'TEAM_DEF_BUFF' ||
        chosenSkill.target === 'SELF_SHIELD';

      let totalDmgDealt = 0;
      let consumedStacks = 0;

      if (!isSupportTarget && chosenSkill.multiplier > 0) {
        const targets =
          chosenSkill.target === 'ALL_ENEMIES'
            ? aliveEnemies
            : (() => {
                const picked =
                  (targetUid ? aliveEnemies.find((e) => e.uid === targetUid) : undefined) ??
                  resolveSingleEnemyTarget(aliveEnemies, null, true);
                return picked ? [picked] : [];
              })();

        const counteredOnce = new Set<string>();
        const effAtk = actor.atk * (1 + actor.atkBuffPct / 100) * (1 - actor.atkDebuffPct / 100);
        const critRate = 12 + actor.critBuffPct + (chosenSkill.bonusCritRatePct ?? 0);

        for (const tgtRef of targets) {
          const tIdx = units.findIndex((u) => u.uid === tgtRef.uid);
          if (tIdx === -1 || units[tIdx].hp <= 0) continue;
          let target = units[tIdx];

          const cond = computeConditionalDamageMult({
            actor,
            target,
            allies: aliveAllies,
            enemies: aliveEnemies,
            skill: chosenSkill,
            isUltimate: actionType === 'ULTIMATE',
          });
          consumedStacks = Math.max(consumedStacks, cond.consumedStacks);

          const isCrit = rng() * 100 < critRate;
          const dmgRes = calculateCombatDamage({
            damageType: getCanonicalSkillDamageType(actor.charDef, chosenSkill),
            attackerAtk: effAtk,
            skillMultiplier: chosenSkill.multiplier * cond.mult,
            defenderDef: target.def * (1 + target.defBuffPct / 100),
            defDebuffPct: target.defDebuffPct,
            defPenPct: chosenSkill.ignoreDefPct ?? 0,
            attackerElement: actor.element,
            defenderElement: target.element,
            isCrit,
            critDmgPct: 150,
            damageReductionPct: target.dmgCutPct,
            hitCount: chosenSkill.hits ?? 1,
            rng,
          });

          const hitRes = applyShieldSafe(target, dmgRes.totalDamage);
          target = hitRes.next;
          totalDmgDealt += dmgRes.totalDamage;
          actor = {
            ...actor,
            totalDmg: actor.totalDmg + dmgRes.totalDamage,
            maxSingleHit: Math.max(actor.maxSingleHit, dmgRes.totalDamage),
          };

          // Defender gains +5 Energy once per action hit
          if (target.hp > 0 && target.charDef) {
            const defEn = grantEnergySafely({
              currentEnergy: target.energy,
              source: 'DAMAGE_TAKEN',
              actionId,
              unitUid: target.uid,
              ledger: energyLedger,
            });
            target = { ...target, energy: defEn.nextEnergy };
          }

          // Hit debuffs
          const debRes = applyHitDebuffsToTarget(target, chosenSkill, ADAPTER);
          target = debRes.next;

          // Counterattack fires AT MOST ONCE per originating action
          if (
            target.hp > 0 &&
            target.counterTurns > 0 &&
            !counteredOnce.has(target.uid) &&
            actor.hp > 0
          ) {
            counteredOnce.add(target.uid);
            const cDmg = Math.max(25, Math.round(target.atk * 1.0));
            actor = applyShieldSafe(actor, cDmg).next;
            target = { ...target, totalDmg: target.totalDmg + cDmg };
          }

          units[tIdx] = target;
        }
        units[aIdx] = actor;
      }

      // Apply utility effects (shields/heals/buffs/CD reduction/energy regen)
      const hpBefore = new Map(units.filter((u) => u.side === actor.side).map((u) => [u.uid, u.hp]));
      const shBefore = new Map(units.filter((u) => u.side === actor.side).map((u) => [u.uid, u.shieldHp]));
      const util = applySkillUtilityEffects({
        units,
        actorUid: actor.uid,
        skill: chosenSkill,
        adapter: ADAPTER,
        totalDamageDealt: totalDmgDealt,
        isSupportAction: isSupportTarget,
        consumedStacks,
        isUltimate: actionType === 'ULTIMATE',
        rng,
      });

      // Verify ordinary status effect caps never breached
      for (const u of util.units) {
        assert.ok(u.shieldHp <= Math.round(u.maxHp * 0.30) + 1, `Shield cap exceeded on ${u.name}: ${u.shieldHp}/${u.maxHp}`);
        assert.ok(u.atkBuffPct <= 30, `ATK+ cap exceeded on ${u.name}: ${u.atkBuffPct}`);
        assert.ok(u.defBuffPct <= 40, `DEF+ cap exceeded on ${u.name}: ${u.defBuffPct}`);
        assert.ok(u.defDebuffPct <= 35, `DEF- cap exceeded on ${u.name}: ${u.defDebuffPct}`);
        assert.ok(u.spdBuffPct <= 25, `SPD+ cap exceeded on ${u.name}: ${u.spdBuffPct}`);
        assert.ok(u.spdDebuffPct <= 25, `SPD- cap exceeded on ${u.name}: ${u.spdDebuffPct}`);
        assert.ok(u.dmgCutPct <= 50, `DmgCut cap exceeded on ${u.name}: ${u.dmgCutPct}`);
        assert.ok(u.tauntTurns <= 2, `Taunt cap exceeded on ${u.name}: ${u.tauntTurns}`);
        assert.ok(u.energy >= 0 && u.energy <= 100, `Energy out of range on ${u.name}: ${u.energy}`);
      }

      let gainedHeal = 0;
      let gainedShield = 0;
      units = util.units.map((u) => {
        if (u.side !== actor.side) return u;
        const dh = Math.max(0, u.hp - (hpBefore.get(u.uid) ?? u.hp));
        const ds = Math.max(0, u.shieldHp - (shBefore.get(u.uid) ?? u.shieldHp));
        gainedHeal += dh;
        gainedShield += ds;
        return u;
      });
      // Sync reduced cooldowns from Zi-O Time Manipulation back to cdState
      units = units.map((u) => {
        if (u.charDef && u.uid !== actor.uid && chosenSkill?.reduceTeamCooldownTurns) {
          const prevAct = u.cdState.individual[`${u.charId}:ACTIVE`] ?? 0;
          const nextAct = typeof u.skillCooldown === 'number' ? u.skillCooldown : prevAct;
          const nextUlt = typeof u.ultimateCooldown === 'number' ? u.ultimateCooldown : u.cdState.ultimateCooldown;
          return {
            ...u,
            cdState: {
              ...u.cdState,
              individual: { ...u.cdState.individual, [`${u.charId}:ACTIVE`]: Math.max(0, nextAct) },
              ultimateCooldown: Math.max(0, nextUlt),
            },
          };
        }
        return u;
      });

      const aIdxAfter = units.findIndex((u) => u.uid === actor.uid);
      if (aIdxAfter !== -1) {
        units[aIdxAfter] = {
          ...units[aIdxAfter],
          totalHeal: units[aIdxAfter].totalHeal + gainedHeal,
          totalShield: units[aIdxAfter].totalShield + gainedShield,
        };
      }

      // Decay owner turn buffs/debuffs
      if (aIdxAfter !== -1) {
        units[aIdxAfter] = decayUnitTurnState(units[aIdxAfter], ADAPTER);
      }

      if (!units.some((u) => u.side === 'ENEMY' && u.hp > 0)) {
        return { winner: 'HERO', rounds: round, units };
      }
      if (!units.some((u) => u.side === 'HERO' && u.hp > 0)) {
        return { winner: 'ENEMY', rounds: round, units };
      }
    }
  }
  return { winner: 'DRAW', rounds: maxRounds, units };
}

// ==================================================
// PART 1: Verify Rarity Stat Budget Ratio (R 100 / SR 103 / SSR 106 / UR 110)
// ==================================================
console.log('=== HEISEI SKILL REWORK 1.0 — DETERMINISTIC SIMULATION REPORT ===\n');
const rBase = HEISEI_REWORK_BASE_STATS.R;
for (const rar of ['R', 'SR', 'SSR', 'UR'] as const) {
  const b = HEISEI_REWORK_BASE_STATS[rar];
  const avgRatio = ((b.hp / rBase.hp + b.atk / rBase.atk + b.def / rBase.def + b.spd / rBase.spd) / 4) * 100;
  console.log(`Rarity ${rar.padEnd(3)}: HP=${b.hp} ATK=${b.atk} DEF=${b.def} SPD=${b.spd} | Avg Ratio=${avgRatio.toFixed(1)}%`);
}

// ==================================================
// PART 2: Individual 20-Rider Solo Benchmark vs Training Boss (250 sims each)
// ==================================================
console.log('\n--- SOLO 20-RIDER BENCHMARK (Neutral Boss, 250 sims x 20 = 5,000 sims) ---');
console.log('ID     Name     Rarity Role    | AvgDPT  MaxHit  Heal    Shield  Ult/10T  Act/10T  CD_Eff');
const heiseiIds = Object.keys(HEISEI_20_COMBAT_AUDIT);
for (const id of heiseiIds) {
  const ch = CHARACTER_MAP[id];
  let sumDmg = 0;
  let sumMax = 0;
  let sumHeal = 0;
  let sumShld = 0;
  let sumTurns = 0;
  let sumUlt = 0;
  let sumAct = 0;
  const N = 250;
  for (let i = 0; i < N; i++) {
    const hero = makeHeroUnit(id, 'h1', ch.role === 'Tank' ? 'FRONT' : 'BACK');
    const boss = makeEnemyUnit({
      uid: 'boss',
      name: 'Neutral Boss',
      row: 'FRONT',
      hp: 999999,
      atk: 265,
      def: 150,
      spd: 110,
      element: 'Neutral',
      isBoss: true,
    });
    const res = runSingleBattle({ heroes: [hero], enemies: [boss], seed: 1000 + i + ch.codexIndex * 5000, maxRounds: 12 });
    const h = res.units.find((u) => u.uid === 'h1')!;
    sumDmg += h.totalDmg;
    sumMax += h.maxSingleHit;
    sumHeal += h.totalHeal;
    sumShld += h.totalShield;
    sumTurns += Math.max(1, h.turns);
    sumUlt += h.ultCasts;
    sumAct += h.activeCasts;
  }
  const avgDpt = sumDmg / sumTurns;
  const avgMax = sumMax / N;
  const avgHeal = sumHeal / N;
  const avgShld = sumShld / N;
  const ultPer10 = (sumUlt / sumTurns) * 10;
  const actPer10 = (sumAct / sumTurns) * 10;
  const actCd = getCanonicalActiveCooldown(ch, ch.activeSkill);
  const theoreticalMaxActPer10 = 10 / (actCd + 1);
  const cdEff = Math.min(100, (actPer10 / Math.max(0.1, theoreticalMaxActPer10)) * 100);
  console.log(
    `${id.padEnd(6)} ${ch.name.padEnd(8)} ${ch.rarity.padEnd(6)} ${ch.role.padEnd(7)} | ` +
      `${avgDpt.toFixed(0).padStart(6)}  ${avgMax.toFixed(0).padStart(6)}  ` +
      `${avgHeal.toFixed(0).padStart(6)}  ${avgShld.toFixed(0).padStart(6)}  ` +
      `${ultPer10.toFixed(2).padStart(7)}  ${actPer10.toFixed(2).padStart(7)}  ${cdEff.toFixed(0).padStart(5)}%`
  );
}

// ==================================================
// PART 3: 1,000-Matchup Team Simulations (Boss, AoE Farm, 4v4 PvP)
// ==================================================
const TEAMS: Record<string, { front: string[]; back: string[] }> = {
  Balanced_Mix: { front: ['PR-015', 'PR-004'], back: ['PR-001', 'PR-020'] },       // Ryuki, Hibiki / Kuuga, Ex-Aid
  Boss_Burst: { front: ['PR-010', 'PR-019'], back: ['PR-001', 'PR-013'] },         // Fourze, Build / Kuuga, Faiz
  AoE_WaveClear: { front: ['PR-012', 'PR-017'], back: ['PR-005', 'PR-014'] },      // Gaim, Wizard / OOO, Den-O
  Speed_Control: { front: ['PR-009', 'PR-008'], back: ['PR-003', 'PR-002'] },      // Kabuto, Drive / Zi-O, Agito
  Sustain_Counter: { front: ['PR-018', 'PR-015'], back: ['PR-007', 'PR-020'] },    // Ghost, Ryuki / Kiva, Ex-Aid
  Debuff_Crit: { front: ['PR-011', 'PR-016'], back: ['PR-006', 'PR-013'] },        // Decade, W / Blade, Faiz
  All_R_Team: { front: ['PR-015', 'PR-017'], back: ['PR-016', 'PR-019'] },         // Ryuki, Wizard / W, Build
  All_UR_Core: { front: ['PR-010', 'PR-003'], back: ['PR-001', 'PR-002'] },        // Fourze, Zi-O / Kuuga, Agito
};

function instantiateTeam(key: string, side: 'HERO' | 'ENEMY'): SimUnit[] {
  const cfg = TEAMS[key];
  const out: SimUnit[] = [];
  cfg.front.forEach((id, i) => {
    const u = makeHeroUnit(id, `${side}-F${i + 1}`, 'FRONT');
    out.push({ ...u, side });
  });
  cfg.back.forEach((id, i) => {
    const u = makeHeroUnit(id, `${side}-B${i + 1}`, 'BACK');
    out.push({ ...u, side });
  });
  return out;
}

const SIMS_PER_MATCHUP = 1000;

console.log(`\n--- BOSS SCENARIO (${SIMS_PER_MATCHUP} sims per team vs Raid Boss) ---`);
console.log('Team             | Win%   AvgRounds  AvgTeamDmg  AvgDmgTaken');
for (const teamKey of Object.keys(TEAMS)) {
  let wins = 0;
  let sumRounds = 0;
  let sumDmg = 0;
  let sumTaken = 0;
  for (let i = 0; i < SIMS_PER_MATCHUP; i++) {
    const heroes = instantiateTeam(teamKey, 'HERO');
    const boss = makeEnemyUnit({
      uid: 'BOSS',
      name: 'Heisei Raid Boss',
      row: 'FRONT',
      hp: 11000,
      atk: 465,
      def: 160,
      spd: 132,
      element: 'Neutral',
      isBoss: true,
    });
    const res = runSingleBattle({ heroes, enemies: [boss], seed: 20000 + i + teamKey.length * 100, maxRounds: 20 });
    if (res.winner === 'HERO') wins += 1;
    sumRounds += res.rounds;
    sumDmg += res.units.filter((u) => u.side === 'HERO').reduce((s, u) => s + u.totalDmg, 0);
    sumTaken += res.units.filter((u) => u.side === 'HERO').reduce((s, u) => s + u.dmgTaken, 0);
  }
  console.log(
    `${teamKey.padEnd(16)} | ${((wins / SIMS_PER_MATCHUP) * 100).toFixed(1).padStart(5)}%  ` +
      `${(sumRounds / SIMS_PER_MATCHUP).toFixed(2).padStart(8)}  ` +
      `${(sumDmg / SIMS_PER_MATCHUP).toFixed(0).padStart(10)}  ` +
      `${(sumTaken / SIMS_PER_MATCHUP).toFixed(0).padStart(11)}`
  );
}

console.log(`\n--- 4-ENEMY AOE FARM SCENARIO (${SIMS_PER_MATCHUP} sims per team) ---`);
console.log('Team             | Win%   AvgRounds  AvgTeamDmg');
for (const teamKey of Object.keys(TEAMS)) {
  let wins = 0;
  let sumRounds = 0;
  let sumDmg = 0;
  for (let i = 0; i < SIMS_PER_MATCHUP; i++) {
    const heroes = instantiateTeam(teamKey, 'HERO');
    const foes = [
      makeEnemyUnit({ uid: 'E1', name: 'Grunt1', row: 'FRONT', hp: 2300, atk: 165, def: 115, spd: 118, element: 'Fire' }),
      makeEnemyUnit({ uid: 'E2', name: 'Grunt2', row: 'FRONT', hp: 2300, atk: 165, def: 115, spd: 116, element: 'Earth' }),
      makeEnemyUnit({ uid: 'E3', name: 'Caster1', row: 'BACK', hp: 1950, atk: 185, def: 95, spd: 124, element: 'Water' }),
      makeEnemyUnit({ uid: 'E4', name: 'Caster2', row: 'BACK', hp: 1950, atk: 185, def: 95, spd: 122, element: 'Wind' }),
    ];
    const res = runSingleBattle({ heroes, enemies: foes, seed: 40000 + i + teamKey.length * 100, maxRounds: 20 });
    if (res.winner === 'HERO') wins += 1;
    sumRounds += res.rounds;
    sumDmg += res.units.filter((u) => u.side === 'HERO').reduce((s, u) => s + u.totalDmg, 0);
  }
  console.log(
    `${teamKey.padEnd(16)} | ${((wins / SIMS_PER_MATCHUP) * 100).toFixed(1).padStart(5)}%  ` +
      `${(sumRounds / SIMS_PER_MATCHUP).toFixed(2).padStart(8)}  ` +
      `${(sumDmg / SIMS_PER_MATCHUP).toFixed(0).padStart(10)}`
  );
}

console.log(`\n--- 4v4 PVP MATCHUPS (${SIMS_PER_MATCHUP} sims per matchup) ---`);
const PVP_PAIRS: Array<[string, string]> = [
  ['All_R_Team', 'All_UR_Core'],
  ['Boss_Burst', 'Sustain_Counter'],
  ['Speed_Control', 'Debuff_Crit'],
  ['AoE_WaveClear', 'Balanced_Mix'],
  ['Balanced_Mix', 'All_UR_Core'],
];
console.log('Matchup                               | LeftWin%  AvgRounds  Draws');
for (const [left, right] of PVP_PAIRS) {
  let leftWins = 0;
  let draws = 0;
  let sumRounds = 0;
  for (let i = 0; i < SIMS_PER_MATCHUP; i++) {
    const res = runSingleBattle({
      heroes: instantiateTeam(left, 'HERO'),
      enemies: instantiateTeam(right, 'ENEMY'),
      seed: 60000 + i + left.length * 31 + right.length * 17,
      maxRounds: 20,
      pvp: true,
    });
    if (res.winner === 'HERO') leftWins += 1;
    if (res.winner === 'DRAW') draws += 1;
    sumRounds += res.rounds;
  }
  console.log(
    `${`${left} vs ${right}`.padEnd(37)} | ${((leftWins / SIMS_PER_MATCHUP) * 100).toFixed(1).padStart(7)}%  ` +
      `${(sumRounds / SIMS_PER_MATCHUP).toFixed(2).padStart(8)}  ${String(draws).padStart(5)}`
  );
}

console.log('\nALL DETERMINISTIC SIMULATIONS & INVARIANT ASSERTIONS PASSED!');
