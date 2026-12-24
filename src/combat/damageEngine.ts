import { ElementalMatchup, getElementalMatchup } from '../utils/elementSystem';
import { DEFAULT_COMBAT_CONFIG, DamageBalanceConfig } from './config';
import { RngFn, defaultRng } from './rng';

export type DamageType = 'PHYSICAL' | 'MAGIC';

export interface DamageCalculationInput {
  damageType?: DamageType;
  attackerAtk: number;
  skillMultiplier: number;
  defenderDef: number;
  defDebuffPct?: number;
  defPenPct?: number;
  attackerElement?: string | null;
  defenderElement?: string | null;
  isCrit?: boolean;
  critDmgPct?: number;
  damageBonusPct?: number;
  damageReductionPct?: number;
  canBlock?: boolean;
  blockChancePct?: number;
  blockReductionPct?: number;
  varianceOverride?: number;
  hitCount?: number;
  rng?: RngFn;
  config?: DamageBalanceConfig;
}

export interface DamageCalculationResult {
  totalDamage: number;
  perHitDamages: number[];
  damageType: DamageType;
  matchup: ElementalMatchup;
  effectiveDef: number;
  totalDefPenPct: number;
  isCrit: boolean;
  isBlocked: boolean;
  variance: number;
}

/**
 * Centralized Combat 5.0 damage calculation engine.
 * Supports:
 * - Physical / Magic damage types
 * - Defense & Defense Penetration (including Psychic +20% DEF ignore)
 * - 8-Element Multipliers (delegated to `elementSystem.ts`)
 * - Critical Damage
 * - Damage Bonus & Damage Reduction
 * - Block mitigation
 * - Variance
 * - Guarantees non-negative integer damage
 */
export function calculateCombatDamage(input: DamageCalculationInput): DamageCalculationResult {
  const config = input.config ?? DEFAULT_COMBAT_CONFIG.damage;
  const rng = input.rng ?? defaultRng;
  const damageType: DamageType = input.damageType ?? 'PHYSICAL';

  const safeAtk = Math.max(0, input.attackerAtk);
  const safeMult = Math.max(0, input.skillMultiplier);
  if (safeMult === 0) {
    const neutralMatchup = getElementalMatchup(input.attackerElement, input.defenderElement);
    return {
      totalDamage: 0,
      perHitDamages: [0],
      damageType,
      matchup: neutralMatchup,
      effectiveDef: Math.max(0, input.defenderDef),
      totalDefPenPct: 0,
      isCrit: false,
      isBlocked: false,
      variance: 1,
    };
  }

  const matchup = getElementalMatchup(input.attackerElement, input.defenderElement);
  // Magic attacks slightly soften physical DEF by 10% naturally before penetration
  const magicDefAdjust = damageType === 'MAGIC' ? 10 : 0;
  const totalDefPenPct = Math.min(
    config.maxIgnoreDefPct,
    Math.max(0, (input.defPenPct ?? 0) + matchup.ignoreDefBonusPct + magicDefAdjust)
  );
  const defAfterDebuff = Math.max(0, input.defenderDef * Math.max(0, 1 - (input.defDebuffPct ?? 0) / 100));
  const effectiveDef = Math.max(0, defAfterDebuff * Math.max(0, 1 - totalDefPenPct / 100));

  const skillPower = safeAtk * safeMult;
  const rawFloor = Math.max(config.minDamageFloor, skillPower * config.minSkillPowerFloorPct);
  const baseDamage = Math.max(rawFloor, skillPower - effectiveDef);

  const isCrit = Boolean(input.isCrit);
  const critMult = isCrit ? Math.max(1.2, (input.critDmgPct ?? 150) / 100) : 1;

  const bonusMult = Math.max(0.1, 1 + (input.damageBonusPct ?? 0) / 100);
  const cappedReduction = Math.min(config.maxDmgReductionPct, Math.max(0, input.damageReductionPct ?? 0));
  const reductionMult = Math.max(0.1, 1 - cappedReduction / 100);

  const blockChance = input.canBlock ? Math.max(0, input.blockChancePct ?? config.blockChanceBasePct) : 0;
  const isBlocked = blockChance > 0 && rng() * 100 < blockChance;
  const blockMult = isBlocked
    ? Math.max(0.2, 1 - (input.blockReductionPct ?? config.blockDamageReductionPct) / 100)
    : 1;

  const variance =
    typeof input.varianceOverride === 'number'
      ? Math.max(0.5, input.varianceOverride)
      : config.varianceMin + rng() * config.varianceSpan;

  const totalDamage = Math.max(
    config.minDamageFloor,
    Math.round(
      baseDamage *
        bonusMult *
        reductionMult *
        blockMult *
        matchup.multiplier *
        critMult *
        variance
    )
  );

  // Split deterministically across multi-hits so sum(perHitDamages) === totalDamage exactly
  const hits = Math.max(1, Math.round(input.hitCount ?? 1));
  const perHitDamages: number[] = [];
  if (hits === 1) {
    perHitDamages.push(totalDamage);
  } else {
    const baseHit = Math.floor(totalDamage / hits);
    let remainder = totalDamage - baseHit * hits;
    for (let i = 0; i < hits; i++) {
      const add = remainder > 0 ? 1 : 0;
      remainder -= add;
      perHitDamages.push(Math.max(1, baseHit + add));
    }
  }

  return {
    totalDamage,
    perHitDamages,
    damageType,
    matchup,
    effectiveDef,
    totalDefPenPct,
    isCrit,
    isBlocked,
    variance,
  };
}
