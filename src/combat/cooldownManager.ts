import { CooldownBalanceConfig, DEFAULT_COMBAT_CONFIG } from './config';

/**
 * Per-unit Hybrid Cooldown state:
 * - individual: Independent cooldown per Active Skill ID (never resets other Active skills).
 * - globalSkillCooldown: Blocks other Active Skills on this Rider after using an Active Skill.
 *   Does NOT block Basic Attack or Ultimate!
 * - ultimateCooldown: Cooldown applied after activating Ultimate.
 * - lastTickedTurnToken: Prevents double-decrementing within the same owner turn.
 */
export interface UnitCooldownState {
  individual: Record<string, number>;
  globalSkillCooldown: number;
  ultimateCooldown: number;
  lastTickedTurnToken?: string;
}

export function createUnitCooldownState(
  initialActiveSkillId?: string,
  initialActiveCd = 0
): UnitCooldownState {
  const individual: Record<string, number> = {};
  if (initialActiveSkillId && initialActiveCd > 0) {
    individual[initialActiveSkillId] = Math.max(0, Math.round(initialActiveCd));
  }
  return {
    individual,
    globalSkillCooldown: 0,
    ultimateCooldown: 0,
  };
}

export function clampCooldown(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
}

export function getIndividualCooldown(state: UnitCooldownState, skillId: string): number {
  return clampCooldown(state.individual[skillId]);
}

export function isActiveSkillReady(state: UnitCooldownState, skillId: string): boolean {
  if (clampCooldown(state.globalSkillCooldown) > 0) return false;
  if (getIndividualCooldown(state, skillId) > 0) return false;
  return true;
}

export function isUltimateCooldownReady(state: UnitCooldownState): boolean {
  return clampCooldown(state.ultimateCooldown) <= 0;
}

/**
 * Applies cooldowns when an Active Skill is committed.
 * Sets ONLY that skill's individual cooldown + the Rider's Global Skill Cooldown.
 * Does NOT reset any other Active Skill's cooldown or Ultimate cooldown.
 */
export function startActiveSkillCooldown(
  state: UnitCooldownState,
  skillId: string,
  individualTurns: number,
  config: CooldownBalanceConfig = DEFAULT_COMBAT_CONFIG.cooldown,
  globalOverrideTurns?: number
): UnitCooldownState {
  const nextIndividual = { ...state.individual };
  nextIndividual[skillId] = clampCooldown(individualTurns);
  const gcdTurns =
    typeof globalOverrideTurns === 'number'
      ? clampCooldown(globalOverrideTurns)
      : clampCooldown(config.globalSkillCooldownTurns);
  return {
    ...state,
    individual: nextIndividual,
    globalSkillCooldown: Math.max(clampCooldown(state.globalSkillCooldown), gcdTurns),
  };
}

/**
 * Applies Ultimate cooldown when an Ultimate is successfully activated.
 */
export function startUltimateCooldown(
  state: UnitCooldownState,
  ultimateTurns: number
): UnitCooldownState {
  return {
    ...state,
    ultimateCooldown: clampCooldown(ultimateTurns),
  };
}

/**
 * Reduces all cooldowns for the acting unit on a NORMAL owner turn cycle ONLY.
 * Guards against:
 * - Extra Actions reducing cooldowns
 * - Follow-up attacks reducing cooldowns
 * - Double-ticking in the same owner turn (via turnToken)
 * - Negative cooldown values
 */
export function tickCooldownsOnOwnerTurn(
  state: UnitCooldownState,
  options: {
    turnToken: string;
    isExtraTurn?: boolean;
    isFollowUp?: boolean;
    excludeSkillIds?: string[];
  }
): UnitCooldownState {
  if (options.isExtraTurn || options.isFollowUp) return state;
  if (state.lastTickedTurnToken === options.turnToken) return state;

  const excluded = new Set(options.excludeSkillIds || []);
  const nextIndividual: Record<string, number> = {};
  for (const [id, cd] of Object.entries(state.individual)) {
    nextIndividual[id] = excluded.has(id) ? clampCooldown(cd) : Math.max(0, clampCooldown(cd) - 1);
  }

  return {
    individual: nextIndividual,
    globalSkillCooldown: Math.max(0, clampCooldown(state.globalSkillCooldown) - 1),
    ultimateCooldown: Math.max(0, clampCooldown(state.ultimateCooldown) - 1),
    lastTickedTurnToken: options.turnToken,
  };
}

/**
 * Explicitly reduces cooldowns by a configured amount (e.g. Time Reset mechanic).
 * Still guarantees non-negative values.
 */
export function modifyCooldownsBy(
  state: UnitCooldownState,
  deltaTurns: number,
  options?: { includeGlobal?: boolean; includeUltimate?: boolean }
): UnitCooldownState {
  const nextIndividual: Record<string, number> = {};
  for (const [id, cd] of Object.entries(state.individual)) {
    nextIndividual[id] = Math.max(0, clampCooldown(cd) + deltaTurns);
  }
  return {
    ...state,
    individual: nextIndividual,
    globalSkillCooldown: options?.includeGlobal
      ? Math.max(0, clampCooldown(state.globalSkillCooldown) + deltaTurns)
      : state.globalSkillCooldown,
    ultimateCooldown: options?.includeUltimate
      ? Math.max(0, clampCooldown(state.ultimateCooldown) + deltaTurns)
      : state.ultimateCooldown,
  };
}

/**
 * Helper to categorize cooldown tier (Light 2T / Medium 3T / Heavy 4T).
 */
export function getCooldownByTier(
  tier: 'LIGHT' | 'MEDIUM' | 'HEAVY',
  config: CooldownBalanceConfig = DEFAULT_COMBAT_CONFIG.cooldown
): number {
  if (tier === 'LIGHT') return config.lightSkillTurns;
  if (tier === 'HEAVY') return config.heavySkillTurns;
  return config.mediumSkillTurns;
}
