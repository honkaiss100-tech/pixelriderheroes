/**
 * Pixel Rider Heroes — Combat Architecture 5.0
 * Centralized configurable balance & mechanics constants.
 * Change tuning values here instead of hardcoding inside UI or battle loops.
 */

export interface FormationBalanceConfig {
  maxActiveRiders: number;
  slotsPerRow: number;
  frontRowDefBonusPct: number;
  backRowAtkBonusPct: number;
}

export interface CooldownBalanceConfig {
  lightSkillTurns: number;
  mediumSkillTurns: number;
  heavySkillTurns: number;
  globalSkillCooldownTurns: number;
  defaultUltimateCooldownTurns: number;
  heavyUltimateCooldownTurns: number;
}

export interface EnergyBalanceConfig {
  maxEnergy: number;
  startEnergyDefault: number;
  startEnergySpecial: number;
  basicAttackGain: number;
  activeSkillGain: number;
  guardGain: number;
  damageTakenGain: number;
  ultimateCost: number;
}

export interface DamageBalanceConfig {
  minDamageFloor: number;
  minSkillPowerFloorPct: number;
  maxIgnoreDefPct: number;
  maxDmgReductionPct: number;
  blockChanceBasePct: number;
  blockDamageReductionPct: number;
  varianceMin: number;
  varianceSpan: number;
}

export interface ControlBalanceConfig {
  bossControlResistancePct: number;
  maxEffectResistancePct: number;
  maxExtraTurnsPerUnitPerRound: number;
  maxExtraTurnsPerRound: number;
  maxSkillQueueSlots: number;
  maxNormalQueueSlots: number;
  maxRepeatQueueSlots: number;
}

export interface ElementBalanceConfig {
  oppositeMultiplier: number;
  strongMultiplier: number;
  sameMultiplier: number;
  weakMultiplier: number;
  neutralMultiplier: number;
  psychicIgnoreDefBonusPct: number;
}

export interface StatusCapBalanceConfig {
  maxAtkBuffPct: number;
  maxDefBuffPct: number;
  maxDefDebuffPct: number;
  maxSpdModPct: number;
  maxArmorPenPct: number;
  maxDmgCutPct: number;
  maxLifestealPct: number;
  maxShieldPctOfMaxHp: number;
  maxStunTurns: number;
  maxTauntTurns: number;
  maxCdReductionTurns: number;
}

export interface CombatEngineConfig {
  version: '5.1';
  formation: FormationBalanceConfig;
  cooldown: CooldownBalanceConfig;
  energy: EnergyBalanceConfig;
  damage: DamageBalanceConfig;
  control: ControlBalanceConfig;
  element: ElementBalanceConfig;
  caps: StatusCapBalanceConfig;
}

export const DEFAULT_COMBAT_CONFIG: CombatEngineConfig = {
  version: '5.1',
  formation: {
    maxActiveRiders: 4,
    slotsPerRow: 3,
    frontRowDefBonusPct: 10,
    backRowAtkBonusPct: 10,
  },
  cooldown: {
    lightSkillTurns: 2,
    mediumSkillTurns: 3,
    heavySkillTurns: 4,
    globalSkillCooldownTurns: 1,
    defaultUltimateCooldownTurns: 3,
    heavyUltimateCooldownTurns: 4,
  },
  energy: {
    maxEnergy: 100,
    startEnergyDefault: 20,
    startEnergySpecial: 40,
    basicAttackGain: 20,
    activeSkillGain: 30,
    guardGain: 15,
    damageTakenGain: 5,
    ultimateCost: 100,
  },
  damage: {
    minDamageFloor: 15,
    minSkillPowerFloorPct: 0.15,
    maxIgnoreDefPct: 90,
    maxDmgReductionPct: 50,
    blockChanceBasePct: 0,
    blockDamageReductionPct: 30,
    varianceMin: 0.94,
    varianceSpan: 0.12,
  },
  control: {
    bossControlResistancePct: 55,
    maxEffectResistancePct: 85,
    maxExtraTurnsPerUnitPerRound: 1,
    maxExtraTurnsPerRound: 3,
    maxSkillQueueSlots: 3,
    maxNormalQueueSlots: 3,
    maxRepeatQueueSlots: 10,
  },
  element: {
    oppositeMultiplier: 2.0,
    strongMultiplier: 1.5,
    sameMultiplier: 1.2,
    weakMultiplier: 0.75,
    neutralMultiplier: 1.0,
    psychicIgnoreDefBonusPct: 20,
  },
  caps: {
    maxAtkBuffPct: 30,
    maxDefBuffPct: 40,
    maxDefDebuffPct: 35,
    maxSpdModPct: 25,
    maxArmorPenPct: 30,
    maxDmgCutPct: 50,
    maxLifestealPct: 20,
    maxShieldPctOfMaxHp: 30,
    maxStunTurns: 1,
    maxTauntTurns: 2,
    maxCdReductionTurns: 1,
  },
};

export interface ModeCombatOverrides {
  enemyStatMult?: number;
  battleSpeedCap?: number;
  allowAuto?: boolean;
  activeCooldownModifier?: number;
  ultimateCooldownModifier?: number;
  globalCooldownModifier?: number;
  specialObjective?: string;
}

export function mergeCombatConfig(
  overrides?: Partial<{
    formation: Partial<FormationBalanceConfig>;
    cooldown: Partial<CooldownBalanceConfig>;
    energy: Partial<EnergyBalanceConfig>;
    damage: Partial<DamageBalanceConfig>;
    control: Partial<ControlBalanceConfig>;
    element: Partial<ElementBalanceConfig>;
    caps: Partial<StatusCapBalanceConfig>;
  }>
): CombatEngineConfig {
  if (!overrides) return DEFAULT_COMBAT_CONFIG;
  return {
    version: '5.1',
    formation: { ...DEFAULT_COMBAT_CONFIG.formation, ...overrides.formation },
    cooldown: { ...DEFAULT_COMBAT_CONFIG.cooldown, ...overrides.cooldown },
    energy: { ...DEFAULT_COMBAT_CONFIG.energy, ...overrides.energy },
    damage: { ...DEFAULT_COMBAT_CONFIG.damage, ...overrides.damage },
    control: { ...DEFAULT_COMBAT_CONFIG.control, ...overrides.control },
    element: { ...DEFAULT_COMBAT_CONFIG.element, ...overrides.element },
    caps: { ...DEFAULT_COMBAT_CONFIG.caps, ...overrides.caps },
  };
}
