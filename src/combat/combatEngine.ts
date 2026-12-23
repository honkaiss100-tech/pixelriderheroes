import { EnemyDebuffApply, EnemyKitDefinition, EnemySkillSpec } from '../data/enemySkillSystem';
import { BaseCombatUnit, CombatStatAdapter } from '../utils/skillEffectResolver';
import { decayExtendedTrackers } from '../utils/skillEffectResolver';
import { RngFn, defaultRng } from './rng';
import { GLOBAL_BONUS_AP_PER_ROUND_CAP } from './skillRules';

/**
 * Prevents duplicate action execution from rapid clicks / overlapping callbacks.
 */
export interface ActionExecutionLock {
  locked: boolean;
  activeToken: number;
}

export function createActionExecutionLock(): ActionExecutionLock {
  return { locked: false, activeToken: 0 };
}

export function tryAcquireActionLock(lock: ActionExecutionLock): number | null {
  if (lock.locked) return null;
  lock.locked = true;
  lock.activeToken += 1;
  return lock.activeToken;
}

export function releaseActionLock(lock: ActionExecutionLock, token?: number): void {
  if (token !== undefined && token !== lock.activeToken) return;
  lock.locked = false;
}

/**
 * Round-scoped bonus AP budget guard to prevent runaway AP loops from multi-hit,
 * follow-up, counter, or extra-turn triggers.
 */
export interface RoundApGuard {
  round: number;
  bonusApGranted: number;
}

export function createRoundApGuard(round = 1): RoundApGuard {
  return { round, bonusApGranted: 0 };
}

export function consumeBonusApBudget(
  guard: RoundApGuard,
  requestedDelta: number,
  currentRound: number
): number {
  if (guard.round !== currentRound) {
    guard.round = currentRound;
    guard.bonusApGranted = 0;
  }
  if (requestedDelta <= 0) return requestedDelta;
  const remaining = Math.max(0, GLOBAL_BONUS_AP_PER_ROUND_CAP - guard.bonusApGranted);
  const allowed = Math.min(requestedDelta, remaining);
  guard.bonusApGranted += allowed;
  return allowed;
}

/**
 * Tracks committed action receipts so skipping or failing an animation NEVER
 * re-applies damage, Energy, AP, or status effects.
 */
export interface CommittedActionReceipt {
  actionId: string;
  applied: boolean;
  totalDamage: number;
}

export function markReceiptApplied(
  receipts: Set<string>,
  actionId: string
): boolean {
  if (receipts.has(actionId)) return false;
  receipts.add(actionId);
  return true;
}

/**
 * Unified resistance check for Effect Resistance (`effectResPct`) and
 * Boss Control Resistance (55% resistance against Freeze / Silence).
 */
export function isDebuffResisted(params: {
  kind: EnemyDebuffApply['kind'];
  targetEffectResPct?: number;
  targetIsBoss?: boolean;
  rng?: RngFn;
}): boolean {
  const rng = params.rng ?? defaultRng;
  const isControl = params.kind === 'FREEZE' || params.kind === 'SILENCE_BUFF';
  const baseRes = Math.max(0, Math.min(80, params.targetEffectResPct ?? 0));
  const bossControlRes = params.targetIsBoss && isControl ? 55 : 0;
  const totalResPct = Math.min(85, baseRes + bossControlRes);
  if (totalResPct <= 0) return false;
  return rng() * 100 < totalResPct;
}

/**
 * Unified start-of-turn DoT calculator for BOTH heroes and enemies across all modes.
 */
export function computeStartOfTurnDots(params: {
  maxHp: number;
  isEnemy: boolean;
  isBoss?: boolean;
  burnTurns: number;
  poisonTurns: number;
  bleedTurns: number;
}): { totalDmg: number; tags: string[] } {
  let totalDmg = 0;
  const tags: string[] = [];
  if (params.burnTurns > 0) {
    const pct = params.isEnemy ? (params.isBoss ? 0.035 : 0.07) : 0.05;
    const dmg = Math.max(params.isEnemy ? 20 : 15, Math.round(params.maxHp * pct));
    totalDmg += dmg;
    tags.push(`BURN -${dmg}`);
  }
  if (params.poisonTurns > 0) {
    const pct = params.isEnemy ? (params.isBoss ? 0.025 : 0.05) : 0.04;
    const dmg = Math.max(params.isEnemy ? 16 : 12, Math.round(params.maxHp * pct));
    totalDmg += dmg;
    tags.push(`POISON -${dmg}`);
  }
  if (params.bleedTurns > 0) {
    const pct = params.isEnemy ? (params.isBoss ? 0.025 : 0.045) : 0.035;
    const dmg = Math.max(params.isEnemy ? 16 : 12, Math.round(params.maxHp * pct));
    totalDmg += dmg;
    tags.push(`BLEED -${dmg}`);
  }
  return { totalDmg, tags };
}

/**
 * Unified turn-based status & cooldown decay.
 * When `isExtraTurn` is true, buffs/debuffs and cooldowns do NOT prematurely expire.
 */
export function decayUnitTurnState<T extends BaseCombatUnit & { skillCooldown: number }>(
  unit: T,
  adapter: CombatStatAdapter<T>,
  options: { isExtraTurn?: boolean; skipCooldownDecay?: boolean } = {}
): T {
  if (options.isExtraTurn) return unit;

  let next: T = { ...unit };
  if (next.atkBuffTurns > 0) {
    const t = next.atkBuffTurns - 1;
    next = adapter.setAtkBuff(next, t > 0 ? adapter.getAtkBuffPct(next) : 0, t);
  }
  if (next.defBuffTurns > 0) {
    const t = next.defBuffTurns - 1;
    next = adapter.setDefBuff(next, t > 0 ? adapter.getDefBuffPct(next) : 0, t);
  }
  if (next.defDebuffTurns > 0) {
    const t = next.defDebuffTurns - 1;
    next = adapter.setDefDebuff(next, t > 0 ? adapter.getDefDebuffPct(next) : 0, t);
  }
  if (next.spdBuffTurns > 0) {
    next.spdBuffTurns -= 1;
    if (next.spdBuffTurns === 0) next.spdBuffPct = 0;
  }
  if (next.critBuffTurns > 0) {
    next.critBuffTurns -= 1;
    if (next.critBuffTurns === 0) next.critBuffPct = 0;
  }
  if (next.regenTurns > 0) {
    next.regenTurns -= 1;
    if (next.regenTurns === 0) next.regenPct = 0;
  }
  if (next.energyRegenTurns > 0) {
    next.energyRegenTurns -= 1;
    if (next.energyRegenTurns === 0) next.energyRegenAmt = 0;
  }
  if (next.invincibleTurns > 0) next.invincibleTurns -= 1;
  if (next.immunityTurns > 0 && next.immunityTurns < 50) next.immunityTurns -= 1;
  if (!options.skipCooldownDecay && next.skillCooldown > 0) {
    next.skillCooldown -= 1;
  }
  return decayExtendedTrackers(next);
}

/**
 * Unified boss phase evaluator across all battle modes.
 * Phase 1: > 60% HP | Phase 2: <= 60% HP | Phase 3: <= 30% HP
 */
export interface BossPhaseTransition {
  nextPhase: 1 | 2 | 3;
  triggered: boolean;
  label?: string;
  shieldPct?: number;
  atkBuffPct?: number;
  atkBuffTurns?: number;
  cleanseSelf?: boolean;
}

export function evaluateBossPhase(
  currentHp: number,
  maxHp: number,
  previousPhase: 1 | 2 | 3 = 1
): BossPhaseTransition {
  const ratio = currentHp / Math.max(1, maxHp);
  if (currentHp <= 0) return { nextPhase: previousPhase, triggered: false };

  if (ratio <= 0.3 && previousPhase < 3) {
    return {
      nextPhase: 3,
      triggered: true,
      label: 'PHASE 3 · OVERDRIVE!',
      shieldPct: 18,
      atkBuffPct: 22,
      atkBuffTurns: 3,
      cleanseSelf: true,
    };
  }
  if (ratio <= 0.6 && previousPhase < 2) {
    return {
      nextPhase: 2,
      triggered: true,
      label: 'PHASE 2 · ENRAGED!',
      shieldPct: 12,
      atkBuffPct: 12,
      atkBuffTurns: 2,
      cleanseSelf: false,
    };
  }
  return { nextPhase: previousPhase, triggered: false };
}

/**
 * Unified role-aware Enemy AI selector respecting Silence, cooldowns, Energy,
 * healing opportunities, and enemy archetype behavior.
 */
export function chooseUnifiedEnemySkill(params: {
  actorEnergy: number;
  actorSkillCooldown: number;
  actorSilenceTurns: number;
  actorHpRatio: number;
  allyLowHpRatio: number;
  kit: EnemyKitDefinition;
  rng?: RngFn;
}): { slot: 'BASIC' | 'ACTIVE' | 'ULTIMATE'; skill: EnemySkillSpec } {
  const rng = params.rng ?? defaultRng;
  const { kit } = params;

  if (params.actorSilenceTurns > 0) {
    return { slot: 'BASIC', skill: kit.basic };
  }

  if (kit.ultimate && params.actorEnergy >= 100) {
    return { slot: 'ULTIMATE', skill: kit.ultimate };
  }

  if (kit.active && params.actorSkillCooldown <= 0) {
    const active = kit.active;
    const isHealingSkill = Boolean(active.healSelfPct && active.healSelfPct > 0);
    const isSupportBuff = Boolean(active.allyBuffs && active.allyBuffs.length > 0 && active.multiplier <= 0);
    if (isHealingSkill && params.actorHpRatio > 0.78) {
      return { slot: 'BASIC', skill: kit.basic };
    }
    if (isHealingSkill || (isSupportBuff && params.allyLowHpRatio < 0.75)) {
      return { slot: 'ACTIVE', skill: active };
    }
    const activeChance = kit.tier === 'MYTHIC_BOSS' || kit.tier === 'FINAL_BOSS' ? 0.75 : 0.62;
    if (rng() < activeChance) {
      return { slot: 'ACTIVE', skill: active };
    }
  }

  return { slot: 'BASIC', skill: kit.basic };
}
