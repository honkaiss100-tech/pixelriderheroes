import { DEFAULT_COMBAT_CONFIG, EnergyBalanceConfig } from './config';

export type EnergyGainSource =
  | 'BASIC_ATTACK'
  | 'ACTIVE_SKILL'
  | 'GUARD'
  | 'DAMAGE_TAKEN'
  | 'ENERGY_REGEN'
  | 'SKILL_EFFECT'
  | 'PASSIVE'
  | 'FOLLOW_UP'
  | 'COUNTER'
  | 'EXTRA_ACTION'
  | 'ANIMATION';

/**
 * Sources that are STRICTLY BLOCKED from generating Energy to prevent exploits.
 */
const BLOCKED_ENERGY_SOURCES = new Set<EnergyGainSource>([
  'FOLLOW_UP',
  'COUNTER',
  'EXTRA_ACTION',
  'ANIMATION',
]);

export interface EnergyGrantLedger {
  grantedActionKeys: Set<string>;
}

export function createEnergyGrantLedger(): EnergyGrantLedger {
  return { grantedActionKeys: new Set() };
}

export function clampEnergy(
  value: number,
  config: EnergyBalanceConfig = DEFAULT_COMBAT_CONFIG.energy
): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(config.maxEnergy, Math.round(value)));
}

/**
 * Authoritative Energy grant function.
 * Prevents duplicate generation from multi-hit attacks, follow-ups, counters,
 * extra actions, passive recursion, and animation events.
 */
export function grantEnergySafely(params: {
  currentEnergy: number;
  source: EnergyGainSource;
  actionId: string;
  unitUid: string;
  ledger?: EnergyGrantLedger;
  overrideAmount?: number;
  bonusPct?: number;
  config?: EnergyBalanceConfig;
}): { nextEnergy: number; gained: number; blockedReason?: string } {
  const config = params.config ?? DEFAULT_COMBAT_CONFIG.energy;

  if (BLOCKED_ENERGY_SOURCES.has(params.source)) {
    return { nextEnergy: clampEnergy(params.currentEnergy, config), gained: 0, blockedReason: `BLOCKED_SOURCE_${params.source}` };
  }

  const dedupeKey = `${params.actionId}:${params.unitUid}:${params.source}`;
  if (params.ledger) {
    if (params.ledger.grantedActionKeys.has(dedupeKey)) {
      return {
        nextEnergy: clampEnergy(params.currentEnergy, config),
        gained: 0,
        blockedReason: 'DUPLICATE_ACTION_ENERGY',
      };
    }
    params.ledger.grantedActionKeys.add(dedupeKey);
  }

  let baseAmount = 0;
  if (typeof params.overrideAmount === 'number') {
    baseAmount = Math.max(0, params.overrideAmount);
  } else if (params.source === 'BASIC_ATTACK') {
    baseAmount = config.basicAttackGain;
  } else if (params.source === 'ACTIVE_SKILL') {
    baseAmount = config.activeSkillGain;
  } else if (params.source === 'GUARD') {
    baseAmount = config.guardGain;
  } else if (params.source === 'DAMAGE_TAKEN') {
    baseAmount = config.damageTakenGain;
  }

  const mult = Math.max(0, 1 + (params.bonusPct ?? 0) / 100);
  const rawGain = Math.round(baseAmount * mult);
  const before = clampEnergy(params.currentEnergy, config);
  const nextEnergy = clampEnergy(before + rawGain, config);
  return {
    nextEnergy,
    gained: Math.max(0, nextEnergy - before),
  };
}

/**
 * Checks whether Ultimate can be activated (Energy >= cost AND Ultimate Cooldown === 0).
 */
export function canActivateUltimate(params: {
  energy: number;
  ultimateCooldown: number;
  silenceTurns?: number;
  freezeTurns?: number;
  stunTurns?: number;
  energyCost?: number;
  config?: EnergyBalanceConfig;
}): { allowed: boolean; reason?: string } {
  const config = params.config ?? DEFAULT_COMBAT_CONFIG.energy;
  const required = Math.max(1, params.energyCost ?? config.ultimateCost);
  if ((params.freezeTurns ?? 0) > 0) return { allowed: false, reason: 'FROZEN' };
  if ((params.stunTurns ?? 0) > 0) return { allowed: false, reason: 'STUNNED' };
  if ((params.silenceTurns ?? 0) > 0) return { allowed: false, reason: 'SILENCED' };
  if (params.ultimateCooldown > 0) return { allowed: false, reason: 'ULT_ON_COOLDOWN' };
  if (params.energy < required) return { allowed: false, reason: 'INSUFFICIENT_ENERGY' };
  return { allowed: true };
}

/**
 * Consumes Ultimate Energy exactly once per activation receipt.
 */
export function consumeUltimateEnergy(
  currentEnergy: number,
  cost = DEFAULT_COMBAT_CONFIG.energy.ultimateCost,
  config: EnergyBalanceConfig = DEFAULT_COMBAT_CONFIG.energy
): { ok: boolean; nextEnergy: number; consumed: number } {
  const required = Math.max(1, cost);
  if (currentEnergy < required) {
    return { ok: false, nextEnergy: clampEnergy(currentEnergy, config), consumed: 0 };
  }
  return {
    ok: true,
    nextEnergy: clampEnergy(currentEnergy - required, config),
    consumed: required,
  };
}
