import { CharacterDefinition, SkillDefinition } from '../types/game';
import { getActiveSkillApCost, getBasicSkillApGain } from '../utils/combatBuffEngine';
import { RngFn, defaultRng } from './rng';

export type CombatActionType = 'BASIC' | 'ACTIVE' | 'ULTIMATE' | 'GUARD';

export const GLOBAL_START_AP = 3;
export const GLOBAL_MAX_AP = 5;
export const GLOBAL_BONUS_AP_PER_ROUND_CAP = 3;
export const GUARD_AP_GAIN = 1;
export const GUARD_ENERGY_GAIN = 20;
export const GUARD_SHIELD_PCT = 0.14;
export const GUARD_DEF_BUFF_PCT = 25;
export const GUARD_DEF_BUFF_TURNS = 2;

/**
 * Tailored per-Rider Active Skill cooldowns (1-3 turns) so characters do not all share
 * an identical hardcoded cooldown. Respects an explicit `skill.cooldown` override first.
 */
const RIDER_ACTIVE_COOLDOWN_MAP: Record<string, number> = {
  // 20 Heisei Riders
  'PR-001': 2, // Kuuga (heavy burn / breaker)
  'PR-002': 2, // Agito (flame strike / crit burst)
  'PR-003': 3, // Zi-O (100% ally action advance — strong tactical CD)
  'PR-004': 2, // Hibiki (sound break / team buff)
  'PR-005': 1, // OOO (flexible medal rotation)
  'PR-006': 2, // Blade (card stack builder)
  'PR-007': 2, // Kiva (lifesteal / bleed strike)
  'PR-008': 2, // Drive (SPD-scaling chase)
  'PR-009': 3, // Kabuto (Clock Up team advance / counter)
  'PR-010': 2, // Fourze (team shield / guard)
  'PR-011': 3, // Decade (spread best buff)
  'PR-012': 2, // Gaim (taunt / DEF wall)
  'PR-013': 3, // Faiz (Accel Mode extra turn — strictly paced)
  'PR-014': 2, // Den-O (team ATK/SPD cheer)
  'PR-015': 2, // Ryuki (burn / counter guard)
  'PR-016': 1, // W (fast combo / wind breaker)
  'PR-017': 2, // Wizard (barrier / magic shield)
  'PR-018': 2, // Ghost (Soul Link heal + cleanse)
  'PR-019': 2, // Build (formula debuff / AP control)
  'PR-020': 2, // Ex-Aid (team heal / clean-up)
  // Non-Heisei & Special (preserved data, individual pacing)
  'PR-020M': 3, // Hyper Muteki
  'PR-L01': 2, // Zeztz
  'PR-M01': 2, // RID
  'PR-M02': 3, // Mao (Cristal)
  'PR-R01': 2, // Zero-One
  'PR-R02': 2, // Saber
  'PR-R03': 2, // Revi
  'PR-R04': 2, // Geats
  'PR-R05': 1, // Gotchard
  'PR-R06': 2, // Gavv
  'PR-R07': 3, // My-th
};

export function getCanonicalActiveCooldown(
  charDef?: Pick<CharacterDefinition, 'id' | 'role'> | null,
  skill?: SkillDefinition | null
): number {
  if (typeof skill?.cooldown === 'number' && Number.isFinite(skill.cooldown)) {
    return Math.max(0, Math.round(skill.cooldown));
  }
  if (charDef?.id && RIDER_ACTIVE_COOLDOWN_MAP[charDef.id] !== undefined) {
    return RIDER_ACTIVE_COOLDOWN_MAP[charDef.id];
  }
  if (charDef?.role === 'Support') return 2;
  if (charDef?.role === 'Tank') return 2;
  return 2;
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
  actorSilenceTurns: number;
  actorFreezeTurns: number;
  teamAp: number;
  activeSkill?: SkillDefinition | null;
  basicSkill?: SkillDefinition | null;
  ultimateSkill?: SkillDefinition | null;
  hasLivingEnemy: boolean;
}

export interface ActionValidationResult {
  allowed: boolean;
  reason?: string;
  apCost: number;
  apGain: number;
  energyCost: number;
}

/**
 * Strict validation for player combat commands before execution.
 * Prevents silent mis-execution or double-spending AP/Energy.
 */
export function validateHeroAction(input: ActionValidationInput): ActionValidationResult {
  if (!input.actorAlive) {
    return { allowed: false, reason: 'UNIT_DEAD', apCost: 0, apGain: 0, energyCost: 0 };
  }
  if (input.actorFreezeTurns > 0) {
    return { allowed: false, reason: 'FROZEN', apCost: 0, apGain: 0, energyCost: 0 };
  }

  const isOffensive = (skill?: SkillDefinition | null) =>
    !skill || skill.target === 'SINGLE_ENEMY' || skill.target === 'ALL_ENEMIES';

  if (input.action === 'GUARD') {
    return { allowed: true, apCost: 0, apGain: GUARD_AP_GAIN, energyCost: 0 };
  }

  if (input.action === 'BASIC') {
    if (isOffensive(input.basicSkill) && !input.hasLivingEnemy) {
      return { allowed: false, reason: 'NO_TARGET', apCost: 0, apGain: 0, energyCost: 0 };
    }
    return {
      allowed: true,
      apCost: 0,
      apGain: getBasicSkillApGain(input.basicSkill),
      energyCost: 0,
    };
  }

  if (input.action === 'ACTIVE') {
    const cost = getActiveSkillApCost(input.activeSkill);
    if (input.actorSilenceTurns > 0) {
      return { allowed: false, reason: 'SILENCED', apCost: cost, apGain: 0, energyCost: 0 };
    }
    if (input.actorSkillCooldown > 0) {
      return { allowed: false, reason: 'ON_COOLDOWN', apCost: cost, apGain: 0, energyCost: 0 };
    }
    if (input.teamAp < cost) {
      return { allowed: false, reason: 'INSUFFICIENT_AP', apCost: cost, apGain: 0, energyCost: 0 };
    }
    if (isOffensive(input.activeSkill) && !input.hasLivingEnemy) {
      return { allowed: false, reason: 'NO_TARGET', apCost: cost, apGain: 0, energyCost: 0 };
    }
    return { allowed: true, apCost: cost, apGain: 0, energyCost: 0 };
  }

  // ULTIMATE
  const energyCost = Math.max(1, input.ultimateSkill?.energyCost ?? 100);
  if (input.actorSilenceTurns > 0) {
    return { allowed: false, reason: 'SILENCED', apCost: 0, apGain: 0, energyCost };
  }
  if (input.actorEnergy < energyCost) {
    return { allowed: false, reason: 'INSUFFICIENT_ENERGY', apCost: 0, apGain: 0, energyCost };
  }
  if (isOffensive(input.ultimateSkill) && !input.hasLivingEnemy) {
    return { allowed: false, reason: 'NO_TARGET', apCost: 0, apGain: 0, energyCost };
  }
  return {
    allowed: true,
    apCost: 0,
    apGain: (input.ultimateSkill?.apDelta ?? 0) > 0 ? Math.min(2, input.ultimateSkill!.apDelta!) : 0,
    energyCost,
  };
}

export interface TargetableUnit {
  uid: string;
  hp: number;
  maxHp: number;
  tauntTurns?: number;
}

/**
 * Resolves a single enemy target for player attacks:
 * 1. If an enemy has Taunt active, prioritize Taunt target.
 * 2. Else if player manually selected a living enemy UID, target it.
 * 3. Else fallback deterministically to lowest-HP living enemy (UID tie-break).
 */
export function resolveSingleEnemyTarget<T extends TargetableUnit>(
  aliveEnemies: T[],
  preferredTargetUid?: string | null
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
  if (preferredTargetUid) {
    const manual = aliveEnemies.find((e) => e.uid === preferredTargetUid);
    if (manual) return manual;
  }
  return [...aliveEnemies].sort((a, b) => a.hp - b.hp || a.uid.localeCompare(b.uid))[0];
}

/**
 * Resolves a single hero target for enemy attacks (honors hero Taunt).
 */
export function resolveSingleHeroTarget<T extends TargetableUnit>(
  aliveHeroes: T[],
  rng: RngFn = defaultRng
): T | undefined {
  if (aliveHeroes.length === 0) return undefined;
  const taunting = aliveHeroes.filter((h) => (h.tauntTurns ?? 0) > 0);
  const pool = taunting.length > 0 ? taunting : aliveHeroes;
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

export function clampTeamAp(value: number): number {
  return Math.max(0, Math.min(GLOBAL_MAX_AP, Math.round(value)));
}

export function clampUnitEnergy(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}
