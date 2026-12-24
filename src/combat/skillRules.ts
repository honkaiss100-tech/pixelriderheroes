import { CharacterDefinition, SkillDefinition } from '../types/game';
import { DEFAULT_COMBAT_CONFIG } from './config';
import { DamageType } from './damageEngine';
import { canActivateUltimate } from './energyManager';
import { RngFn, defaultRng } from './rng';

export type CombatActionType = 'BASIC' | 'ACTIVE' | 'ULTIMATE' | 'GUARD';

export const GUARD_ENERGY_GAIN = DEFAULT_COMBAT_CONFIG.energy.guardGain;
export const GUARD_SHIELD_PCT = 0.14;
export const GUARD_DEF_BUFF_PCT = 25;
export const GUARD_DEF_BUFF_TURNS = 2;

export interface HeiseiRiderAuditMeta {
  id: string;
  rider: string;
  baseFormVerified: boolean;
  activeTier: 'LIGHT' | 'MEDIUM' | 'HEAVY';
  activeCooldownTurns: number;
  globalCooldownTurns: number;
  ultimateCooldownTurns: number;
  damageType: DamageType;
  reviewFlag?: string;
}

/**
 * Heisei 20 Rider Combat Architecture 5.1 — Heisei Skill Rework 1.0 Audit.
 * Individual Active Skill Cooldowns:
 * - Light: 2 turns
 * - Medium: 3 turns
 * - Heavy: 4 turns
 * Ultimate Cooldown: 3–5 owner turns (default 3T, heavy 4T, extreme survival/revive/reset 5T).
 * AP system permanently removed. Only Active Skills occupy Skill Queue slots.
 */
export const HEISEI_20_COMBAT_AUDIT: Record<string, HeiseiRiderAuditMeta> = {
  'PR-001': {
    id: 'PR-001',
    rider: 'Kuuga',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 3,
    damageType: 'PHYSICAL',
    reviewFlag: 'Ultimate keeps existing animation key "Rising Mighty Kick" while kit delivers pure single-target boss burst.',
  },
  'PR-002': {
    id: 'PR-002',
    rider: 'Agito',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 3,
    damageType: 'PHYSICAL',
    reviewFlag: 'Ultimate keeps existing animation key "Shining Rider Kick"; ramping stacks capped at 4.',
  },
  'PR-015': {
    id: 'PR-015',
    rider: 'Ryuki',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 3,
    damageType: 'PHYSICAL',
  },
  'PR-013': {
    id: 'PR-013',
    rider: 'Faiz',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 3,
    damageType: 'PHYSICAL',
    reviewFlag: 'Replaced unthrottled Accel Mode extra turn with Photon Break DEF-debuff & Armor Pen boss finisher (capped at 30%).',
  },
  'PR-006': {
    id: 'PR-006',
    rider: 'Blade',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 4,
    damageType: 'PHYSICAL',
    reviewFlag: 'Ultimate keeps existing animation key "Royal Straight Flush" while active uses Thunder Slash crit setup.',
  },
  'PR-004': {
    id: 'PR-004',
    rider: 'Hibiki',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 4,
    damageType: 'MAGIC',
  },
  'PR-009': {
    id: 'PR-009',
    rider: 'Kabuto',
    baseFormVerified: true,
    activeTier: 'HEAVY',
    activeCooldownTurns: 4,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 3,
    damageType: 'PHYSICAL',
    reviewFlag: 'DB role is Support (preserved). Clock Up SPD+ capped at 25% with bounded turn advance.',
  },
  'PR-014': {
    id: 'PR-014',
    rider: 'Den-O',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 4,
    damageType: 'PHYSICAL',
    reviewFlag: 'DB role is Support (preserved). Multi-hit slashes grant Energy once per action.',
  },
  'PR-007': {
    id: 'PR-007',
    rider: 'Kiva',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 3,
    damageType: 'PHYSICAL',
    reviewFlag: 'Lifesteal capped at 20% to prevent immortal sustain loops.',
  },
  'PR-011': {
    id: 'PR-011',
    rider: 'Decade',
    baseFormVerified: true,
    activeTier: 'HEAVY',
    activeCooldownTurns: 4,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 4,
    damageType: 'PHYSICAL',
    reviewFlag: 'Attack Ride copies best eligible team buff within caps (no unrestricted skill copy).',
  },
  'PR-016': {
    id: 'PR-016',
    rider: 'W',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 3,
    damageType: 'MAGIC',
    reviewFlag: 'Ultimate keeps existing animation key "Joker Extreme".',
  },
  'PR-005': {
    id: 'PR-005',
    rider: 'OOO',
    baseFormVerified: true,
    activeTier: 'LIGHT',
    activeCooldownTurns: 2,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 4,
    damageType: 'PHYSICAL',
    reviewFlag: 'Ultimate keeps existing animation key "Scanning Charge" with Idle drop boost.',
  },
  'PR-010': {
    id: 'PR-010',
    rider: 'Fourze',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 3,
    damageType: 'PHYSICAL',
    reviewFlag: 'Team shield capped at 25% caster Max HP (engine global cap 30%).',
  },
  'PR-017': {
    id: 'PR-017',
    rider: 'Wizard',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 4,
    damageType: 'MAGIC',
    reviewFlag: 'ROLE CONFLICT NOTE: DB role is Tank (element Psychic, preserved); kit blends AoE Magic/Burn with protective Barrier/Cleanse.',
  },
  'PR-012': {
    id: 'PR-012',
    rider: 'Gaim',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 4,
    damageType: 'PHYSICAL',
    reviewFlag: 'ROLE NOTE: DB role is Tank (preserved); kit delivers AoE wave clear + team Damage Reduction & Ult heal.',
  },
  'PR-008': {
    id: 'PR-008',
    rider: 'Drive',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 3,
    damageType: 'PHYSICAL',
    reviewFlag: 'DB role is Support (preserved). Heavy Acceleration SPD- capped at 25%.',
  },
  'PR-018': {
    id: 'PR-018',
    rider: 'Ghost',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 5,
    damageType: 'MAGIC',
    reviewFlag: 'Omega Drive Extra Life (1x revive) paced at 5T Ultimate CD to prevent immortality loops.',
  },
  'PR-020': {
    id: 'PR-020',
    rider: 'Ex-Aid',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 4,
    damageType: 'PHYSICAL',
    reviewFlag: 'DB role is Support (preserved). Ultimate grants +15 Energy to allies excluding self.',
  },
  'PR-019': {
    id: 'PR-019',
    rider: 'Build',
    baseFormVerified: true,
    activeTier: 'MEDIUM',
    activeCooldownTurns: 3,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 3,
    damageType: 'MAGIC',
    reviewFlag: 'DB role is Support (preserved). Best Match buffs 1 ally (ATK+25% / DEF+25%) cleanly under caps.',
  },
  'PR-003': {
    id: 'PR-003',
    rider: 'Zi-O',
    baseFormVerified: true,
    activeTier: 'HEAVY',
    activeCooldownTurns: 4,
    globalCooldownTurns: 1,
    ultimateCooldownTurns: 4,
    damageType: 'MAGIC',
    reviewFlag: 'DB role is Support (preserved). Time Manipulation reduces ally CDs by max 1T (excluding self) — no cooldown resets.',
  },
};

/**
 * Tailored per-Rider Active Skill cooldowns (Combat 5.0: Light 2T / Medium 3T / Heavy 4T).
 * Respects explicit `skill.cooldown` override first.
 */
const EXTRA_RIDER_ACTIVE_COOLDOWN_MAP: Record<string, number> = {
  'PR-020M': 4, // Hyper Muteki
  'PR-L01': 3, // Zeztz
  'PR-M01': 3, // RID
  'PR-M02': 4, // Mao (Cristal)
  'PR-R01': 2, // Zero-One
  'PR-R02': 3, // Saber
  'PR-R03': 3, // Revi
  'PR-R04': 3, // Geats
  'PR-R05': 2, // Gotchard
  'PR-R06': 2, // Gavv
  'PR-R07': 4, // My-th
};

export function getCanonicalActiveCooldown(
  charDef?: Pick<CharacterDefinition, 'id' | 'role'> | null,
  skill?: SkillDefinition | null,
  modeModifier = 0
): number {
  let base = DEFAULT_COMBAT_CONFIG.cooldown.mediumSkillTurns;
  if (typeof skill?.cooldown === 'number' && Number.isFinite(skill.cooldown)) {
    base = Math.max(1, Math.round(skill.cooldown));
  } else if (charDef?.id && HEISEI_20_COMBAT_AUDIT[charDef.id]) {
    base = HEISEI_20_COMBAT_AUDIT[charDef.id].activeCooldownTurns;
  } else if (charDef?.id && EXTRA_RIDER_ACTIVE_COOLDOWN_MAP[charDef.id] !== undefined) {
    base = EXTRA_RIDER_ACTIVE_COOLDOWN_MAP[charDef.id];
  } else if (charDef?.role === 'Support' || charDef?.role === 'Tank') {
    base = DEFAULT_COMBAT_CONFIG.cooldown.mediumSkillTurns;
  }
  return Math.max(1, base + Math.round(modeModifier));
}

export function getCanonicalGlobalCooldown(
  charDef?: Pick<CharacterDefinition, 'id'> | null,
  skill?: SkillDefinition | null,
  modeModifier = 0
): number {
  let base = DEFAULT_COMBAT_CONFIG.cooldown.globalSkillCooldownTurns;
  if (typeof skill?.globalCooldownTurns === 'number' && Number.isFinite(skill.globalCooldownTurns)) {
    base = Math.max(0, Math.round(skill.globalCooldownTurns));
  } else if (charDef?.id && HEISEI_20_COMBAT_AUDIT[charDef.id]) {
    base = HEISEI_20_COMBAT_AUDIT[charDef.id].globalCooldownTurns;
  }
  return Math.max(0, base + Math.round(modeModifier));
}

export function getCanonicalUltimateCooldown(
  charDef?: Pick<CharacterDefinition, 'id' | 'rarity'> | null,
  skill?: SkillDefinition | null,
  modeModifier = 0
): number {
  let base = DEFAULT_COMBAT_CONFIG.cooldown.defaultUltimateCooldownTurns;
  if (typeof skill?.ultimateCooldown === 'number' && Number.isFinite(skill.ultimateCooldown)) {
    base = Math.max(0, Math.round(skill.ultimateCooldown));
  } else if (charDef?.id && HEISEI_20_COMBAT_AUDIT[charDef.id]) {
    base = HEISEI_20_COMBAT_AUDIT[charDef.id].ultimateCooldownTurns;
  } else if (charDef?.rarity === 'SECRET') {
    base = DEFAULT_COMBAT_CONFIG.cooldown.heavyUltimateCooldownTurns;
  }
  return Math.max(0, base + Math.round(modeModifier));
}

export function getCanonicalSkillDamageType(
  charDef?: Pick<CharacterDefinition, 'id' | 'element'> | null,
  skill?: SkillDefinition | null
): DamageType {
  if (skill?.damageType) return skill.damageType;
  if (charDef?.id && HEISEI_20_COMBAT_AUDIT[charDef.id]) {
    return HEISEI_20_COMBAT_AUDIT[charDef.id].damageType;
  }
  if (charDef?.element === 'Psychic' || charDef?.element === 'Light') return 'MAGIC';
  return 'PHYSICAL';
}

export function getCanonicalActionEnergyGain(action: 'BASIC' | 'ACTIVE' | 'GUARD'): number {
  if (action === 'ACTIVE') return DEFAULT_COMBAT_CONFIG.energy.activeSkillGain;
  if (action === 'GUARD') return DEFAULT_COMBAT_CONFIG.energy.guardGain;
  return DEFAULT_COMBAT_CONFIG.energy.basicAttackGain;
}

/**
 * Unified skill scaling across all game modes (+5% per level above Lv 1).
 */
export function computeCanonicalSkillScale(skillLevel = 1): number {
  return 1 + Math.max(0, skillLevel - 1) * 0.05;
}

export interface ActionValidationInput {
  action: CombatActionType;
  actorAlive: boolean;
  actorEnergy: number;
  actorSkillCooldown: number;
  actorGlobalCooldown?: number;
  actorUltimateCooldown?: number;
  actorSilenceTurns: number;
  actorFreezeTurns: number;
  actorStunTurns?: number;
  activeSkill?: SkillDefinition | null;
  basicSkill?: SkillDefinition | null;
  ultimateSkill?: SkillDefinition | null;
  hasLivingEnemy: boolean;
}

export interface ActionValidationResult {
  allowed: boolean;
  reason?: string;
  energyCost: number;
  energyGain: number;
}

/**
 * Strict validation for player combat commands under Combat Architecture 5.0.
 * - ZERO Shared AP dependency.
 * - Enforces Individual Active Cooldown AND Global Skill Cooldown on Active Skills.
 * - Global Skill Cooldown does NOT block Basic Attack or Ultimate!
 * - Ultimate requires BOTH Energy >= cost AND Ultimate Cooldown === 0.
 */
export function validateHeroAction(input: ActionValidationInput): ActionValidationResult {
  if (!input.actorAlive) {
    return { allowed: false, reason: 'UNIT_DEAD', energyCost: 0, energyGain: 0 };
  }
  if (input.actorFreezeTurns > 0) {
    return { allowed: false, reason: 'FROZEN', energyCost: 0, energyGain: 0 };
  }
  if ((input.actorStunTurns ?? 0) > 0) {
    return { allowed: false, reason: 'STUNNED', energyCost: 0, energyGain: 0 };
  }

  const isOffensive = (skill?: SkillDefinition | null) =>
    !skill || skill.target === 'SINGLE_ENEMY' || skill.target === 'ALL_ENEMIES';

  if (input.action === 'GUARD') {
    return { allowed: true, energyCost: 0, energyGain: getCanonicalActionEnergyGain('GUARD') };
  }

  if (input.action === 'BASIC') {
    if (isOffensive(input.basicSkill) && !input.hasLivingEnemy) {
      return { allowed: false, reason: 'NO_TARGET', energyCost: 0, energyGain: 0 };
    }
    return { allowed: true, energyCost: 0, energyGain: getCanonicalActionEnergyGain('BASIC') };
  }

  if (input.action === 'ACTIVE') {
    if (input.actorSilenceTurns > 0) {
      return { allowed: false, reason: 'SILENCED', energyCost: 0, energyGain: 0 };
    }
    if ((input.actorGlobalCooldown ?? 0) > 0) {
      return { allowed: false, reason: 'GLOBAL_COOLDOWN', energyCost: 0, energyGain: 0 };
    }
    if (input.actorSkillCooldown > 0) {
      return { allowed: false, reason: 'ON_COOLDOWN', energyCost: 0, energyGain: 0 };
    }
    if (isOffensive(input.activeSkill) && !input.hasLivingEnemy) {
      return { allowed: false, reason: 'NO_TARGET', energyCost: 0, energyGain: 0 };
    }
    return { allowed: true, energyCost: 0, energyGain: getCanonicalActionEnergyGain('ACTIVE') };
  }

  // ULTIMATE: requires Energy >= 100 AND Ultimate Cooldown === 0 (NOT blocked by GCD)
  const ultCost = Math.max(1, input.ultimateSkill?.energyCost ?? DEFAULT_COMBAT_CONFIG.energy.ultimateCost);
  const ultCheck = canActivateUltimate({
    energy: input.actorEnergy,
    ultimateCooldown: input.actorUltimateCooldown ?? 0,
    silenceTurns: input.actorSilenceTurns,
    freezeTurns: input.actorFreezeTurns,
    stunTurns: input.actorStunTurns,
    energyCost: ultCost,
  });
  if (!ultCheck.allowed) {
    return { allowed: false, reason: ultCheck.reason, energyCost: ultCost, energyGain: 0 };
  }
  if (isOffensive(input.ultimateSkill) && !input.hasLivingEnemy) {
    return { allowed: false, reason: 'NO_TARGET', energyCost: ultCost, energyGain: 0 };
  }
  return { allowed: true, energyCost: ultCost, energyGain: 0 };
}

export interface TargetableUnit {
  uid: string;
  hp: number;
  maxHp: number;
  tauntTurns?: number;
  row?: 'FRONT' | 'BACK';
}

/**
 * Resolves a single enemy target for normal/player attacks:
 * 1. If an enemy has Taunt active, prioritize Taunt target.
 * 2. Else if `prioritizeFrontRow` is true and Front Row has living enemies, restrict to Front Row.
 * 3. Else if player manually selected a valid living enemy UID, target it.
 * 4. Else fallback deterministically to lowest-HP living enemy (UID tie-break).
 */
export function resolveSingleEnemyTarget<T extends TargetableUnit>(
  aliveEnemies: T[],
  preferredTargetUid?: string | null,
  prioritizeFrontRow = true
): T | undefined {
  if (aliveEnemies.length === 0) return undefined;
  const taunting = aliveEnemies.filter((e) => (e.tauntTurns ?? 0) > 0);
  if (taunting.length > 0) {
    if (preferredTargetUid) {
      const pickedTaunt = taunting.find((e) => e.uid === preferredTargetUid);
      if (pickedTaunt) return pickedTaunt;
    }
    return [...taunting].sort((a, b) => a.hp - b.hp || a.uid.localeCompare(b.uid))[0];
  }

  const frontAlive = aliveEnemies.filter((e) => (e.row ?? 'FRONT') === 'FRONT');
  const pool = prioritizeFrontRow && frontAlive.length > 0 ? frontAlive : aliveEnemies;

  if (preferredTargetUid) {
    const manual = pool.find((e) => e.uid === preferredTargetUid);
    if (manual) return manual;
    // Allow manual focus fire on back row if not blocked by taunt
    const manualAny = aliveEnemies.find((e) => e.uid === preferredTargetUid);
    if (manualAny && !prioritizeFrontRow) return manualAny;
  }
  return [...pool].sort((a, b) => a.hp - b.hp || a.uid.localeCompare(b.uid))[0];
}

/**
 * Resolves a single hero target for enemy attacks (honors hero Taunt and optionally prefers Front Row).
 */
export function resolveSingleHeroTarget<T extends TargetableUnit>(
  aliveHeroes: T[],
  rng: RngFn = defaultRng,
  options?: { preferFrontRow?: boolean; bypassToBackRow?: boolean }
): T | undefined {
  if (aliveHeroes.length === 0) return undefined;
  const taunting = aliveHeroes.filter((h) => (h.tauntTurns ?? 0) > 0);
  if (taunting.length > 0) {
    return taunting[Math.floor(rng() * taunting.length) % taunting.length];
  }

  const frontAlive = aliveHeroes.filter((h) => (h.row ?? 'FRONT') === 'FRONT');
  const backAlive = aliveHeroes.filter((h) => h.row === 'BACK');

  let pool = aliveHeroes;
  if (options?.bypassToBackRow && backAlive.length > 0) {
    pool = backAlive;
  } else if (options?.preferFrontRow && frontAlive.length > 0) {
    pool = frontAlive;
  }
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

export function clampUnitEnergy(value: number): number {
  return Math.max(0, Math.min(DEFAULT_COMBAT_CONFIG.energy.maxEnergy, Math.round(value)));
}
