import {
  BattleControlMode,
  CharacterDefinition,
  CombatSettingsState,
  SkillQueueCondition,
  SkillQueueEntry,
  SkillQueuePreset,
  SkillQueueScope,
  SkillQueueSlot,
  SkillQueueTargetPolicy,
} from '../types/game';
import { getActiveSkillApCost } from '../utils/combatBuffEngine';
import { getCanonicalActiveCooldown, validateHeroAction } from './skillRules';

export interface QueueEvalUnit {
  uid: string;
  charId?: string;
  side: 'HERO' | 'ENEMY';
  hp: number;
  maxHp: number;
  atk: number;
  energy: number;
  skillCooldown: number;
  silenceTurns: number;
  freezeTurns: number;
  isBoss?: boolean;
  tauntTurns?: number;
  defDebuffTurns?: number;
  atkDebuffTurns?: number;
  burnTurns?: number;
  poisonTurns?: number;
  bleedTurns?: number;
  markTurns?: number;
}

export interface SkillQueueSelectionResult {
  action: SkillQueueSlot;
  entryId: string | null;
  entryName: string | null;
  targetUid: string | null;
  source: 'QUEUE' | 'FALLBACK_BASIC' | 'FALLBACK_GUARD';
  reason: string;
  skippedEntries: Array<{ id: string; reason: string }>;
}

export interface QueueConditionContext {
  actor: QueueEvalUnit;
  aliveEnemies: QueueEvalUnit[];
  aliveHeroes: QueueEvalUnit[];
  teamAp: number;
}

export function isEnemyDebuffed(u: QueueEvalUnit): boolean {
  return (
    (u.defDebuffTurns ?? 0) > 0 ||
    (u.atkDebuffTurns ?? 0) > 0 ||
    (u.burnTurns ?? 0) > 0 ||
    (u.poisonTurns ?? 0) > 0 ||
    (u.bleedTurns ?? 0) > 0 ||
    (u.markTurns ?? 0) > 0
  );
}

export function evaluateSkillQueueCondition(
  condition: SkillQueueCondition,
  ctx: QueueConditionContext
): boolean {
  switch (condition) {
    case 'ALWAYS':
      return true;
    case 'ENEMY_COUNT_GE_2':
      return ctx.aliveEnemies.length >= 2;
    case 'ENEMY_COUNT_EQ_1':
      return ctx.aliveEnemies.length === 1;
    case 'BOSS_PRESENT':
      return ctx.aliveEnemies.some((e) => Boolean(e.isBoss));
    case 'SELF_HP_BELOW_60':
      return ctx.actor.hp / Math.max(1, ctx.actor.maxHp) < 0.6;
    case 'ALLY_HP_BELOW_60':
      return ctx.aliveHeroes.some((h) => h.hp / Math.max(1, h.maxHp) < 0.6);
    case 'AP_GE_3':
      return ctx.teamAp >= 3;
    case 'ENERGY_FULL':
      return ctx.actor.energy >= 100;
    case 'ENEMY_DEBUFFED':
      return ctx.aliveEnemies.some(isEnemyDebuffed);
    default:
      return true;
  }
}

export function resolveQueueTarget(
  policy: SkillQueueTargetPolicy,
  aliveEnemies: QueueEvalUnit[],
  aliveHeroes: QueueEvalUnit[],
  selfUid: string,
  preferredEnemyUid?: string | null
): string | null {
  if (policy === 'SELF') return selfUid;
  if (policy === 'LOWEST_HP_ALLY') {
    if (aliveHeroes.length === 0) return selfUid;
    const sorted = [...aliveHeroes].sort(
      (a, b) =>
        a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp) ||
        a.uid.localeCompare(b.uid)
    );
    return sorted[0].uid;
  }

  if (aliveEnemies.length === 0) return null;
  const taunting = aliveEnemies.filter((e) => (e.tauntTurns ?? 0) > 0);
  const pool = taunting.length > 0 ? taunting : aliveEnemies;

  if (policy === 'HIGHEST_ATK_ENEMY') {
    return [...pool].sort((a, b) => b.atk - a.atk || a.uid.localeCompare(b.uid))[0].uid;
  }
  if (policy === 'BOSS_FIRST') {
    const boss = pool.find((e) => Boolean(e.isBoss));
    if (boss) return boss.uid;
    return [...pool].sort((a, b) => a.hp - b.hp || a.uid.localeCompare(b.uid))[0].uid;
  }
  if (policy === 'LOWEST_HP_ENEMY') {
    return [...pool].sort((a, b) => a.hp - b.hp || a.uid.localeCompare(b.uid))[0].uid;
  }

  // AUTO: respect manual preferred target if alive (and allowed by taunt)
  if (preferredEnemyUid) {
    const preferred = pool.find((e) => e.uid === preferredEnemyUid);
    if (preferred) return preferred.uid;
  }
  return [...pool].sort((a, b) => a.hp - b.hp || a.uid.localeCompare(b.uid))[0].uid;
}

/**
 * Generates an intelligent default Seven Knights Re:BIRTH-style Skill Queue
 * for the given 3-Rider team:
 *   1. Ultimates (Boss/Finishers first)
 *   2. Support / Tank Active Skills (heal/shield/advance)
 *   3. DPS Active Skills
 */
export function buildDefaultSkillQueueForTeam(
  teamIds: (string | null)[],
  charMap: Record<string, CharacterDefinition>
): SkillQueueEntry[] {
  const riders = teamIds
    .map((id) => (id ? charMap[id] : null))
    .filter((c): c is CharacterDefinition => Boolean(c));

  const entries: SkillQueueEntry[] = [];
  let priority = 1;

  // Priority pass 1: Ultimates
  for (const r of riders) {
    const isHeal = r.ultimateSkill.target === 'TEAM_HEAL' || Boolean(r.ultimateSkill.teamHealPct);
    entries.push({
      id: `q-${r.id}-ult`,
      riderId: r.id,
      skillSlot: 'ULTIMATE',
      skillName: r.ultimateSkill.name,
      priority: priority++,
      targetingPolicy: isHeal ? 'LOWEST_HP_ALLY' : 'BOSS_FIRST',
      requiredAp: 0,
      requiredEnergy: Math.max(1, r.ultimateSkill.energyCost ?? 100),
      cooldownRequired: 0,
      condition: isHeal ? 'ALLY_HP_BELOW_60' : 'ENERGY_FULL',
      enabled: true,
    });
  }

  // Priority pass 2: Support & Tank Actives first, then DPS Actives
  const orderedActives = [...riders].sort((a, b) => {
    const rank = (role: string) => (role === 'Support' ? 0 : role === 'Tank' ? 1 : 2);
    return rank(a.role) - rank(b.role);
  });
  for (const r of orderedActives) {
    const isHeal = r.activeSkill.target === 'TEAM_HEAL' || Boolean(r.activeSkill.teamHealPct);
    const isSelf = r.activeSkill.target === 'SELF_SHIELD';
    const apCost = getActiveSkillApCost(r.activeSkill);
    entries.push({
      id: `q-${r.id}-act`,
      riderId: r.id,
      skillSlot: 'ACTIVE',
      skillName: r.activeSkill.name,
      priority: priority++,
      targetingPolicy: isHeal ? 'LOWEST_HP_ALLY' : isSelf ? 'SELF' : 'LOWEST_HP_ENEMY',
      requiredAp: apCost,
      requiredEnergy: 0,
      cooldownRequired: getCanonicalActiveCooldown(r, r.activeSkill),
      condition: isHeal ? 'ALLY_HP_BELOW_60' : 'ALWAYS',
      enabled: true,
    });
  }

  return normalizeQueuePriorities(entries);
}

export function normalizeQueuePriorities(entries: SkillQueueEntry[]): SkillQueueEntry[] {
  return [...entries]
    .sort((a, b) => a.priority - b.priority)
    .map((entry, idx) => ({ ...entry, priority: idx + 1 }));
}

export function reorderSkillQueueEntry(
  entries: SkillQueueEntry[],
  entryId: string,
  direction: 'UP' | 'DOWN'
): SkillQueueEntry[] {
  const ordered = normalizeQueuePriorities(entries);
  const idx = ordered.findIndex((e) => e.id === entryId);
  if (idx === -1) return ordered;
  const swapIdx = direction === 'UP' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= ordered.length) return ordered;
  const copy = [...ordered];
  const tmp = copy[idx];
  copy[idx] = copy[swapIdx];
  copy[swapIdx] = tmp;
  return copy.map((e, i) => ({ ...e, priority: i + 1 }));
}

export function toggleSkillQueueEntry(
  entries: SkillQueueEntry[],
  entryId: string
): SkillQueueEntry[] {
  return entries.map((e) => (e.id === entryId ? { ...e, enabled: !e.enabled } : e));
}

export function updateSkillQueueEntry(
  entries: SkillQueueEntry[],
  entryId: string,
  patch: Partial<Pick<SkillQueueEntry, 'targetingPolicy' | 'condition' | 'enabled' | 'requiredAp' | 'requiredEnergy'>>
): SkillQueueEntry[] {
  return entries.map((e) => (e.id === entryId ? { ...e, ...patch } : e));
}

export function addSkillQueueEntry(
  entries: SkillQueueEntry[],
  entry: Omit<SkillQueueEntry, 'priority'>
): SkillQueueEntry[] {
  const nextPriority = entries.length > 0 ? Math.max(...entries.map((e) => e.priority)) + 1 : 1;
  return normalizeQueuePriorities([...entries, { ...entry, priority: nextPriority }]);
}

export function removeSkillQueueEntry(
  entries: SkillQueueEntry[],
  entryId: string
): SkillQueueEntry[] {
  return normalizeQueuePriorities(entries.filter((e) => e.id !== entryId));
}

export function createDefaultCombatSettings(
  teamIds: (string | null)[],
  charMap: Record<string, CharacterDefinition>
): CombatSettingsState {
  const defaultPreset: SkillQueuePreset = {
    id: 'preset-global-default',
    name: 'DEFAULT QUEUE',
    modeScope: 'GLOBAL',
    teamIds: [...teamIds],
    entries: buildDefaultSkillQueueForTeam(teamIds, charMap),
    controlMode: 'AUTO',
    updatedAt: Date.now(),
  };
  return {
    controlMode: 'AUTO',
    activePresetId: defaultPreset.id,
    modePresetMap: { GLOBAL: defaultPreset.id },
    presets: [defaultPreset],
    globalSkillIntervalEnabled: false,
  };
}

export function normalizeCombatSettings(
  raw: Partial<CombatSettingsState> | undefined,
  teamIds: (string | null)[],
  charMap: Record<string, CharacterDefinition>
): CombatSettingsState {
  const fallback = createDefaultCombatSettings(teamIds, charMap);
  if (!raw || typeof raw !== 'object') return fallback;

  const validMode = (m: unknown): BattleControlMode =>
    m === 'HYBRID' || m === 'MANUAL' ? m : 'AUTO';

  const presets = Array.isArray(raw.presets) && raw.presets.length > 0
    ? raw.presets.map((p, idx) => ({
        id: p.id || `preset-${idx + 1}`,
        name: p.name || `PRESET ${idx + 1}`,
        modeScope: (p.modeScope || 'GLOBAL') as SkillQueueScope,
        teamIds: Array.isArray(p.teamIds) && p.teamIds.length === 3 ? [...p.teamIds] : [...teamIds],
        entries: Array.isArray(p.entries)
          ? normalizeQueuePriorities(
              p.entries.filter((e) => Boolean(e && e.riderId && e.skillSlot && charMap[e.riderId]))
            )
          : buildDefaultSkillQueueForTeam(teamIds, charMap),
        controlMode: validMode(p.controlMode),
        updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
      }))
    : fallback.presets;

  const activePresetId =
    raw.activePresetId && presets.some((p) => p.id === raw.activePresetId)
      ? raw.activePresetId
      : presets[0].id;

  return {
    controlMode: validMode(raw.controlMode),
    activePresetId,
    modePresetMap: { ...(raw.modePresetMap || {}), GLOBAL: raw.modePresetMap?.GLOBAL || presets[0].id },
    presets,
    globalSkillIntervalEnabled: Boolean(raw.globalSkillIntervalEnabled),
  };
}

export function resolveActivePresetForMode(
  settings: CombatSettingsState | undefined,
  modeScope: SkillQueueScope
): SkillQueuePreset | null {
  if (!settings || settings.presets.length === 0) return null;
  const mappedId = settings.modePresetMap[modeScope];
  if (mappedId) {
    const found = settings.presets.find((p) => p.id === mappedId);
    if (found) return found;
  }
  const scoped = settings.presets.find((p) => p.modeScope === modeScope);
  if (scoped) return scoped;
  const active = settings.presets.find((p) => p.id === settings.activePresetId);
  return active ?? settings.presets[0];
}

/**
 * Authoritative Skill Queue Action Selector for Hybrid Auto Turn-Based RPG (v3.1).
 *
 * Guarantees:
 * - Strictly inspects ONLY enabled entries belonging to the current acting Rider.
 * - Never executes the same queue entry twice in one action (`executedEntryIds`).
 * - Strictly validates AP, Energy, Cooldown, Silence, Freeze, target alive, and condition.
 * - Falls back safely to BASIC (or GUARD if frozen / no living enemy) when nothing qualifies.
 */
export function selectSkillFromQueue(params: {
  actor: QueueEvalUnit;
  charDef: CharacterDefinition | null | undefined;
  activeSkill?: CharacterDefinition['activeSkill'] | null;
  basicSkill?: CharacterDefinition['basicSkill'] | null;
  ultimateSkill?: CharacterDefinition['ultimateSkill'] | null;
  aliveEnemies: QueueEvalUnit[];
  aliveHeroes: QueueEvalUnit[];
  teamAp: number;
  entries?: SkillQueueEntry[];
  preferredEnemyUid?: string | null;
  executedEntryIds?: Set<string>;
  lastGlobalSkillRound?: number | null;
  currentRound?: number;
  globalSkillIntervalEnabled?: boolean;
}): SkillQueueSelectionResult {
  const { actor, aliveEnemies, aliveHeroes, teamAp } = params;
  const skippedEntries: Array<{ id: string; reason: string }> = [];
  const hasLivingEnemy = aliveEnemies.length > 0;
  const riderId = actor.charId ?? params.charDef?.id ?? '';

  if (actor.hp <= 0) {
    return {
      action: 'GUARD',
      entryId: null,
      entryName: null,
      targetUid: null,
      source: 'FALLBACK_GUARD',
      reason: 'UNIT_DEAD',
      skippedEntries,
    };
  }

  if (actor.freezeTurns > 0) {
    return {
      action: 'GUARD',
      entryId: null,
      entryName: null,
      targetUid: null,
      source: 'FALLBACK_GUARD',
      reason: 'FROZEN',
      skippedEntries,
    };
  }

  const orderedEntries = normalizeQueuePriorities(
    (params.entries ?? []).filter((e) => e.enabled && e.riderId === riderId)
  );

  for (const entry of orderedEntries) {
    if (params.executedEntryIds?.has(entry.id)) {
      skippedEntries.push({ id: entry.id, reason: 'ALREADY_EXECUTED' });
      continue;
    }

    if (
      params.globalSkillIntervalEnabled &&
      (entry.skillSlot === 'ACTIVE' || entry.skillSlot === 'ULTIMATE') &&
      params.lastGlobalSkillRound != null &&
      params.currentRound != null &&
      params.lastGlobalSkillRound === params.currentRound
    ) {
      skippedEntries.push({ id: entry.id, reason: 'GLOBAL_INTERVAL' });
      continue;
    }

    const validation = validateHeroAction({
      action: entry.skillSlot,
      actorAlive: actor.hp > 0,
      actorEnergy: actor.energy,
      actorSkillCooldown: actor.skillCooldown,
      actorSilenceTurns: actor.silenceTurns,
      actorFreezeTurns: actor.freezeTurns,
      teamAp,
      basicSkill: params.basicSkill,
      activeSkill: params.activeSkill,
      ultimateSkill: params.ultimateSkill,
      hasLivingEnemy,
    });

    if (!validation.allowed) {
      skippedEntries.push({ id: entry.id, reason: validation.reason || 'INVALID' });
      continue;
    }

    if (teamAp < entry.requiredAp) {
      skippedEntries.push({ id: entry.id, reason: 'QUEUE_MIN_AP' });
      continue;
    }

    if (actor.energy < entry.requiredEnergy) {
      skippedEntries.push({ id: entry.id, reason: 'QUEUE_MIN_ENERGY' });
      continue;
    }

    const condOk = evaluateSkillQueueCondition(entry.condition, {
      actor,
      aliveEnemies,
      aliveHeroes,
      teamAp,
    });
    if (!condOk) {
      skippedEntries.push({ id: entry.id, reason: `CONDITION_${entry.condition}` });
      continue;
    }

    const targetUid = resolveQueueTarget(
      entry.targetingPolicy,
      aliveEnemies,
      aliveHeroes,
      actor.uid,
      params.preferredEnemyUid
    );

    if (
      (entry.skillSlot === 'BASIC' || entry.skillSlot === 'ACTIVE' || entry.skillSlot === 'ULTIMATE') &&
      entry.targetingPolicy !== 'SELF' &&
      entry.targetingPolicy !== 'LOWEST_HP_ALLY' &&
      !targetUid
    ) {
      skippedEntries.push({ id: entry.id, reason: 'NO_TARGET' });
      continue;
    }

    params.executedEntryIds?.add(entry.id);
    return {
      action: entry.skillSlot,
      entryId: entry.id,
      entryName: entry.skillName,
      targetUid,
      source: 'QUEUE',
      reason: 'OK',
      skippedEntries,
    };
  }

  // If no custom queue entries exist for this Rider at all, apply smart v3.1 default priority
  if (orderedEntries.length === 0) {
    if (actor.silenceTurns === 0 && actor.energy >= 100 && hasLivingEnemy) {
      return {
        action: 'ULTIMATE',
        entryId: null,
        entryName: params.ultimateSkill?.name ?? 'ULTIMATE',
        targetUid: resolveQueueTarget('BOSS_FIRST', aliveEnemies, aliveHeroes, actor.uid, params.preferredEnemyUid),
        source: 'QUEUE',
        reason: 'DEFAULT_ULTIMATE',
        skippedEntries,
      };
    }
    const activeCost = params.activeSkill ? getActiveSkillApCost(params.activeSkill) : 1;
    if (actor.silenceTurns === 0 && actor.skillCooldown <= 0 && teamAp >= activeCost && hasLivingEnemy) {
      return {
        action: 'ACTIVE',
        entryId: null,
        entryName: params.activeSkill?.name ?? 'ACTIVE',
        targetUid: resolveQueueTarget('AUTO', aliveEnemies, aliveHeroes, actor.uid, params.preferredEnemyUid),
        source: 'QUEUE',
        reason: 'DEFAULT_ACTIVE',
        skippedEntries,
      };
    }
  }

  if (hasLivingEnemy) {
    return {
      action: 'BASIC',
      entryId: null,
      entryName: params.basicSkill?.name ?? 'BASIC',
      targetUid: resolveQueueTarget('AUTO', aliveEnemies, aliveHeroes, actor.uid, params.preferredEnemyUid),
      source: 'FALLBACK_BASIC',
      reason: 'QUEUE_FALLBACK_BASIC',
      skippedEntries,
    };
  }

  return {
    action: 'GUARD',
    entryId: null,
    entryName: 'GUARD',
    targetUid: actor.uid,
    source: 'FALLBACK_GUARD',
    reason: 'NO_LIVING_ENEMY',
    skippedEntries,
  };
}
