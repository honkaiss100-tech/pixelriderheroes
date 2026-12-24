import {
  BattleControlMode,
  CharacterDefinition,
  CombatSettingsState,
  FormationRow,
  SkillQueueCondition,
  SkillQueueEntry,
  SkillQueueMode,
  SkillQueuePreset,
  SkillQueueScope,
  SkillQueueSlot,
  SkillQueueTargetPolicy,
} from '../types/game';
import { DEFAULT_COMBAT_CONFIG } from './config';
import { normalizeTeamIdsTo4 } from './formation';
import { getCanonicalActiveCooldown, validateHeroAction } from './skillRules';

export const MAX_NORMAL_QUEUE_SLOTS = DEFAULT_COMBAT_CONFIG.control.maxNormalQueueSlots; // 3
export const MAX_REPEAT_QUEUE_SLOTS = DEFAULT_COMBAT_CONFIG.control.maxRepeatQueueSlots; // 10
export const MAX_PERSISTENT_QUEUE_SLOTS = MAX_NORMAL_QUEUE_SLOTS;

export function getMaxSlotsForQueueMode(queueMode: SkillQueueMode = 'NORMAL'): number {
  return queueMode === 'REPEAT' ? MAX_REPEAT_QUEUE_SLOTS : MAX_NORMAL_QUEUE_SLOTS;
}

export interface QueueEvalUnit {
  uid: string;
  charId?: string;
  side: 'HERO' | 'ENEMY';
  row?: FormationRow;
  hp: number;
  maxHp: number;
  atk: number;
  energy: number;
  skillCooldown: number;
  globalSkillCooldown?: number;
  ultimateCooldown?: number;
  silenceTurns: number;
  freezeTurns: number;
  stunTurns?: number;
  isBoss?: boolean;
  tauntTurns?: number;
  defDebuffTurns?: number;
  atkDebuffTurns?: number;
  burnTurns?: number;
  poisonTurns?: number;
  bleedTurns?: number;
  markTurns?: number;
  shockTurns?: number;
}

export interface PersistentQueueCursor {
  index: number;
  loopsCompleted: number;
  lastEntryId: string | null;
}

export function createPersistentQueueCursor(): PersistentQueueCursor {
  return { index: 0, loopsCompleted: 0, lastEntryId: null };
}

export interface SkillQueueSelectionResult {
  action: SkillQueueSlot;
  entryId: string | null;
  entryName: string | null;
  targetUid: string | null;
  source: 'QUEUE' | 'FALLBACK_BASIC' | 'FALLBACK_GUARD';
  reason: string;
  skippedEntries: Array<{ id: string; reason: string }>;
  nextCursorIndex: number;
  didLoop: boolean;
}

export interface QueueConditionContext {
  actor: QueueEvalUnit;
  aliveEnemies: QueueEvalUnit[];
  aliveHeroes: QueueEvalUnit[];
}

export function isEnemyDebuffed(u: QueueEvalUnit): boolean {
  return (
    (u.defDebuffTurns ?? 0) > 0 ||
    (u.atkDebuffTurns ?? 0) > 0 ||
    (u.burnTurns ?? 0) > 0 ||
    (u.poisonTurns ?? 0) > 0 ||
    (u.bleedTurns ?? 0) > 0 ||
    (u.markTurns ?? 0) > 0 ||
    (u.shockTurns ?? 0) > 0
  );
}

export function evaluateSkillQueueCondition(
  condition: SkillQueueCondition,
  ctx: QueueConditionContext
): boolean {
  switch (condition) {
    case 'ALWAYS':
    case 'AP_GE_3': // Legacy saved condition gracefully treated as ALWAYS
      return true;
    case 'ENEMY_COUNT_GE_2':
      return ctx.aliveEnemies.length >= 2;
    case 'ENEMY_COUNT_EQ_1':
      return ctx.aliveEnemies.length === 1;
    case 'BOSS_PRESENT':
      return ctx.aliveEnemies.some((e) => Boolean(e.isBoss));
    case 'FRONT_ROW_PRESENT':
      return ctx.aliveEnemies.some((e) => (e.row ?? 'FRONT') === 'FRONT');
    case 'BACK_ROW_PRESENT':
      return ctx.aliveEnemies.some((e) => e.row === 'BACK');
    case 'SELF_HP_BELOW_60':
      return ctx.actor.hp / Math.max(1, ctx.actor.maxHp) < 0.6;
    case 'ALLY_HP_BELOW_60':
      return ctx.aliveHeroes.some((h) => h.hp / Math.max(1, h.maxHp) < 0.6);
    case 'ENERGY_FULL':
      return ctx.actor.energy >= DEFAULT_COMBAT_CONFIG.energy.ultimateCost;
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
  const frontAlive = aliveEnemies.filter((e) => (e.row ?? 'FRONT') === 'FRONT');
  const pool = taunting.length > 0 ? taunting : aliveEnemies;

  if (policy === 'HIGHEST_ATK_ENEMY') {
    return [...pool].sort((a, b) => b.atk - a.atk || a.uid.localeCompare(b.uid))[0].uid;
  }
  if (policy === 'BOSS_FIRST') {
    const boss = pool.find((e) => Boolean(e.isBoss));
    if (boss) return boss.uid;
    const fallbackPool = taunting.length === 0 && frontAlive.length > 0 ? frontAlive : pool;
    return [...fallbackPool].sort((a, b) => a.hp - b.hp || a.uid.localeCompare(b.uid))[0].uid;
  }
  if (policy === 'LOWEST_HP_ENEMY') {
    return [...pool].sort((a, b) => a.hp - b.hp || a.uid.localeCompare(b.uid))[0].uid;
  }

  // AUTO: honor manual preferred target if alive & allowed by taunt, else prioritize Front Row
  if (preferredEnemyUid) {
    const preferred = pool.find((e) => e.uid === preferredEnemyUid);
    if (preferred) return preferred.uid;
  }
  const autoPool = taunting.length === 0 && frontAlive.length > 0 ? frontAlive : pool;
  return [...autoPool].sort((a, b) => a.hp - b.hp || a.uid.localeCompare(b.uid))[0].uid;
}

/**
 * Builds a default Persistent Priority Skill Queue for up to 4 active Riders.
 * Combat Architecture 5.1 (Heisei Skill Rework 1.0):
 * - ONLY Active Skills can occupy Skill Queue entries.
 * - Ultimates are managed automatically by the Ultimate system (100 Energy + 0 CD).
 * - Basic Attacks remain the automatic fallback action.
 * - NORMAL mode (max 3): Up to 3 Active skills (Support/Tank first, then DPS).
 * - REPEAT mode (max 10): Sustained multi-wave rotation cycling only Active skills up to 10 slots.
 */
export function buildDefaultSkillQueueForTeam(
  teamIds: (string | null)[],
  charMap: Record<string, CharacterDefinition>,
  queueMode: SkillQueueMode = 'NORMAL'
): SkillQueueEntry[] {
  const maxSlots = getMaxSlotsForQueueMode(queueMode);
  const riders = teamIds
    .map((id) => (id ? charMap[id] : null))
    .filter((c): c is CharacterDefinition => Boolean(c));

  const entries: SkillQueueEntry[] = [];
  let priority = 1;
  const suffix = queueMode === 'REPEAT' ? 'rq' : 'q';

  // Active Skills: Support/Tank first, then DPS
  const orderedActives = [...riders].sort((a, b) => {
    const rank = (role: string) => (role === 'Support' ? 0 : role === 'Tank' ? 1 : 2);
    return rank(a.role) - rank(b.role);
  });

  if (orderedActives.length === 0) return [];

  const maxCycles = queueMode === 'REPEAT' ? Math.ceil(maxSlots / orderedActives.length) : 1;
  for (let cycle = 0; cycle < maxCycles && entries.length < maxSlots; cycle++) {
    for (const r of orderedActives) {
      if (entries.length >= maxSlots) break;
      const isHeal = r.activeSkill.target === 'TEAM_HEAL' || Boolean(r.activeSkill.teamHealPct);
      const isSelf = r.activeSkill.target === 'SELF_SHIELD';
      const cycleSuffix = cycle === 0 ? '' : `${cycle + 1}`;
      entries.push({
        id: `${suffix}-${r.id}-act${cycleSuffix}`,
        riderId: r.id,
        skillSlot: 'ACTIVE',
        skillId: `${r.id}:ACTIVE`,
        skillName: r.activeSkill.name,
        priority: priority++,
        targetingPolicy: isHeal ? 'LOWEST_HP_ALLY' : isSelf ? 'SELF' : 'LOWEST_HP_ENEMY',
        requiredEnergy: 0,
        cooldownRequired: getCanonicalActiveCooldown(r, r.activeSkill),
        condition: isHeal ? 'ALLY_HP_BELOW_60' : 'ALWAYS',
        enabled: true,
      });
    }
  }

  return normalizeQueuePriorities(entries).slice(0, maxSlots);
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
  patch: Partial<Pick<SkillQueueEntry, 'targetingPolicy' | 'condition' | 'enabled' | 'requiredEnergy'>>
): SkillQueueEntry[] {
  return entries.map((e) => (e.id === entryId ? { ...e, ...patch } : e));
}

export function addSkillQueueEntry(
  entries: SkillQueueEntry[],
  entry: Omit<SkillQueueEntry, 'priority'>,
  maxSlots = MAX_PERSISTENT_QUEUE_SLOTS
): SkillQueueEntry[] {
  if (entries.length >= maxSlots) {
    return normalizeQueuePriorities(entries);
  }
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
  const paddedTeam = normalizeTeamIdsTo4(teamIds);
  const defaultNormalPreset: SkillQueuePreset = {
    id: 'preset-global-default',
    name: 'DEFAULT NORMAL',
    modeScope: 'GLOBAL',
    queueMode: 'NORMAL',
    teamIds: [...paddedTeam],
    entries: buildDefaultSkillQueueForTeam(paddedTeam, charMap, 'NORMAL'),
    controlMode: 'AUTO',
    updatedAt: Date.now(),
  };
  const defaultRepeatPreset: SkillQueuePreset = {
    id: 'repeat-global-default',
    name: 'DEFAULT REPEAT',
    modeScope: 'GLOBAL',
    queueMode: 'REPEAT',
    teamIds: [...paddedTeam],
    entries: buildDefaultSkillQueueForTeam(paddedTeam, charMap, 'REPEAT'),
    controlMode: 'AUTO',
    updatedAt: Date.now(),
  };
  return {
    controlMode: 'AUTO',
    activePresetId: defaultNormalPreset.id,
    modePresetMap: { GLOBAL: defaultNormalPreset.id },
    presets: [defaultNormalPreset],
    activeRepeatPresetId: defaultRepeatPreset.id,
    repeatModePresetMap: { GLOBAL: defaultRepeatPreset.id },
    repeatPresets: [defaultRepeatPreset],
    preferRepeatQueueInInfinite: true,
    globalSkillIntervalEnabled: false,
  };
}

function normalizePresetList(
  rawPresets: SkillQueuePreset[] | undefined,
  fallbackPresets: SkillQueuePreset[],
  paddedTeam: (string | null)[],
  charMap: Record<string, CharacterDefinition>,
  queueMode: SkillQueueMode
): SkillQueuePreset[] {
  const maxSlots = getMaxSlotsForQueueMode(queueMode);
  const validMode = (m: unknown): BattleControlMode =>
    m === 'HYBRID' || m === 'MANUAL' ? m : 'AUTO';

  if (!Array.isArray(rawPresets) || rawPresets.length === 0) {
    return fallbackPresets;
  }

  return rawPresets.map((p, idx) => ({
    id: p.id || `${queueMode.toLowerCase()}-preset-${idx + 1}`,
    name: p.name || `${queueMode} PRESET ${idx + 1}`,
    modeScope: (p.modeScope || 'GLOBAL') as SkillQueueScope,
    queueMode,
    teamIds:
      Array.isArray(p.teamIds) && (p.teamIds.length === 3 || p.teamIds.length === 4)
        ? normalizeTeamIdsTo4(p.teamIds)
        : [...paddedTeam],
    entries: Array.isArray(p.entries)
      ? normalizeQueuePriorities(
          p.entries
            .filter(
              (e) =>
                Boolean(e && e.riderId && e.skillSlot === 'ACTIVE' && charMap[e.riderId])
            )
            .map((e) => ({
              ...e,
              skillSlot: 'ACTIVE' as const,
              skillId: `${e.riderId}:ACTIVE`,
              skillName: charMap[e.riderId]?.activeSkill.name || e.skillName,
              condition: e.condition === 'AP_GE_3' ? 'ALWAYS' : e.condition,
              requiredAp: undefined,
            }))
        ).slice(0, maxSlots)
      : buildDefaultSkillQueueForTeam(paddedTeam, charMap, queueMode),
    controlMode: validMode(p.controlMode),
    updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
  }));
}

export function normalizeCombatSettings(
  raw: Partial<CombatSettingsState> | undefined,
  teamIds: (string | null)[],
  charMap: Record<string, CharacterDefinition>
): CombatSettingsState {
  const paddedTeam = normalizeTeamIdsTo4(teamIds);
  const fallback = createDefaultCombatSettings(paddedTeam, charMap);
  if (!raw || typeof raw !== 'object') return fallback;

  const validMode = (m: unknown): BattleControlMode =>
    m === 'HYBRID' || m === 'MANUAL' ? m : 'AUTO';

  // Normal Battle Queue (max 3) — strictly independent
  const presets = normalizePresetList(raw.presets, fallback.presets, paddedTeam, charMap, 'NORMAL');
  const activePresetId =
    raw.activePresetId && presets.some((p) => p.id === raw.activePresetId)
      ? raw.activePresetId
      : presets[0].id;

  // Repeat Battle Queue (max 10) — strictly independent; seeded safely when migrating legacy saves
  const repeatPresets = normalizePresetList(
    raw.repeatPresets,
    fallback.repeatPresets!,
    paddedTeam,
    charMap,
    'REPEAT'
  );
  const activeRepeatPresetId =
    raw.activeRepeatPresetId && repeatPresets.some((p) => p.id === raw.activeRepeatPresetId)
      ? raw.activeRepeatPresetId
      : repeatPresets[0].id;

  return {
    controlMode: validMode(raw.controlMode),
    activePresetId,
    modePresetMap: {
      ...(raw.modePresetMap || {}),
      GLOBAL: raw.modePresetMap?.GLOBAL || presets[0].id,
    },
    presets,
    activeRepeatPresetId,
    repeatModePresetMap: {
      ...(raw.repeatModePresetMap || {}),
      GLOBAL: raw.repeatModePresetMap?.GLOBAL || repeatPresets[0].id,
    },
    repeatPresets,
    preferRepeatQueueInInfinite: raw.preferRepeatQueueInInfinite ?? true,
    globalSkillIntervalEnabled: Boolean(raw.globalSkillIntervalEnabled),
  };
}

export function resolveActivePresetForMode(
  settings: CombatSettingsState | undefined,
  modeScope: SkillQueueScope,
  queueMode: SkillQueueMode = 'NORMAL'
): SkillQueuePreset | null {
  if (!settings) return null;
  if (queueMode === 'REPEAT') {
    const rPresets = settings.repeatPresets ?? [];
    if (rPresets.length === 0) return null;
    const mappedId = settings.repeatModePresetMap?.[modeScope];
    if (mappedId) {
      const found = rPresets.find((p) => p.id === mappedId);
      if (found) return found;
    }
    const scoped = rPresets.find((p) => p.modeScope === modeScope);
    if (scoped) return scoped;
    const active = rPresets.find((p) => p.id === settings.activeRepeatPresetId);
    return active ?? rPresets[0];
  }

  if (settings.presets.length === 0) return null;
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
 * Authoritative Persistent Looping Priority Skill Queue Selector (Combat 5.0).
 *
 * Guarantees:
 * - Evaluates enabled entries starting from `cursorIndex` and WRAPS around (loops!) after the final entry.
 * - Never executes inactive Riders' entries or the same entry twice in one action (`executedEntryIds`).
 * - Strictly validates ownership, Individual CD, Global Skill CD, Energy, Ultimate CD, Silence, Freeze, Stun, target, condition.
 * - Zero Shared AP checks.
 * - Safely falls back to BASIC Attack when no queued skill can fire.
 * - Preserves queue cleanly for Manual Override!
 */
export function selectSkillFromQueue(params: {
  actor: QueueEvalUnit;
  charDef: CharacterDefinition | null | undefined;
  activePartyIds?: string[];
  activeSkill?: CharacterDefinition['activeSkill'] | null;
  basicSkill?: CharacterDefinition['basicSkill'] | null;
  ultimateSkill?: CharacterDefinition['ultimateSkill'] | null;
  aliveEnemies: QueueEvalUnit[];
  aliveHeroes: QueueEvalUnit[];
  entries?: SkillQueueEntry[];
  preferredEnemyUid?: string | null;
  executedEntryIds?: Set<string>;
  cursor?: PersistentQueueCursor;
}): SkillQueueSelectionResult {
  const { actor, aliveEnemies, aliveHeroes } = params;
  const skippedEntries: Array<{ id: string; reason: string }> = [];
  const hasLivingEnemy = aliveEnemies.length > 0;
  const riderId = actor.charId ?? params.charDef?.id ?? '';
  const partySet = new Set(
    params.activePartyIds ?? aliveHeroes.map((h) => h.charId).filter((id): id is string => Boolean(id))
  );

  const curIdx = params.cursor ? Math.max(0, params.cursor.index) : 0;

  if (actor.hp <= 0) {
    return {
      action: 'GUARD',
      entryId: null,
      entryName: null,
      targetUid: null,
      source: 'FALLBACK_GUARD',
      reason: 'UNIT_DEAD',
      skippedEntries,
      nextCursorIndex: curIdx,
      didLoop: false,
    };
  }

  if (actor.freezeTurns > 0 || (actor.stunTurns ?? 0) > 0) {
    return {
      action: 'GUARD',
      entryId: null,
      entryName: null,
      targetUid: null,
      source: 'FALLBACK_GUARD',
      reason: actor.freezeTurns > 0 ? 'FROZEN' : 'STUNNED',
      skippedEntries,
      nextCursorIndex: curIdx,
      didLoop: false,
    };
  }

  // Automatic Ultimate System (Combat 5.1):
  // Ultimates are managed separately from Active skill queue slots.
  // Activate automatically when 100 Energy + 0 Ultimate CD + eligible, unless explicitly disabled by user.
  const allEntries = params.entries ?? [];
  const explicitlyDisabledUlt = allEntries.some(
    (e) => e.riderId === riderId && e.skillSlot === 'ULTIMATE' && !e.enabled
  );
  const autoUltCheck = validateHeroAction({
    action: 'ULTIMATE',
    actorAlive: actor.hp > 0,
    actorEnergy: actor.energy,
    actorSkillCooldown: actor.skillCooldown,
    actorGlobalCooldown: actor.globalSkillCooldown ?? 0,
    actorUltimateCooldown: actor.ultimateCooldown ?? 0,
    actorSilenceTurns: actor.silenceTurns,
    actorFreezeTurns: actor.freezeTurns,
    actorStunTurns: actor.stunTurns ?? 0,
    basicSkill: params.basicSkill,
    activeSkill: params.activeSkill,
    ultimateSkill: params.ultimateSkill,
    hasLivingEnemy,
  });
  if (!explicitlyDisabledUlt && autoUltCheck.allowed) {
    const isHealUlt =
      params.ultimateSkill?.target === 'TEAM_HEAL' || Boolean(params.ultimateSkill?.teamHealPct);
    return {
      action: 'ULTIMATE',
      entryId: null,
      entryName: params.ultimateSkill?.name ?? 'ULTIMATE',
      targetUid: resolveQueueTarget(
        isHealUlt ? 'LOWEST_HP_ALLY' : 'BOSS_FIRST',
        aliveEnemies,
        aliveHeroes,
        actor.uid,
        params.preferredEnemyUid
      ),
      source: 'QUEUE',
      reason: 'AUTO_ULTIMATE',
      skippedEntries,
      nextCursorIndex: curIdx,
      didLoop: false,
    };
  }

  // Normalize full active queue (Normal max 3 / Repeat max 10) and start scanning at cursor modulo length (TRUE LOOP!)
  const enabledAll = normalizeQueuePriorities(
    allEntries.filter((e) => e.enabled)
  );

  if (enabledAll.length > 0) {
    const startIdx = curIdx % enabledAll.length;
    for (let offset = 0; offset < enabledAll.length; offset++) {
      const i = (startIdx + offset) % enabledAll.length;
      const entry = enabledAll[i];

      // Only execute entries for the currently acting Rider in the active party
      if (entry.riderId !== riderId) {
        continue;
      }
      if (partySet.size > 0 && !partySet.has(entry.riderId)) {
        skippedEntries.push({ id: entry.id, reason: 'NOT_IN_ACTIVE_PARTY' });
        continue;
      }
      if (entry.skillSlot !== 'ACTIVE') {
        skippedEntries.push({ id: entry.id, reason: 'ACTIVE_ONLY_QUEUE' });
        continue;
      }
      if (params.executedEntryIds?.has(entry.id)) {
        skippedEntries.push({ id: entry.id, reason: 'ALREADY_EXECUTED' });
        continue;
      }

      const validation = validateHeroAction({
        action: entry.skillSlot,
        actorAlive: actor.hp > 0,
        actorEnergy: actor.energy,
        actorSkillCooldown: actor.skillCooldown,
        actorGlobalCooldown: actor.globalSkillCooldown ?? 0,
        actorUltimateCooldown: actor.ultimateCooldown ?? 0,
        actorSilenceTurns: actor.silenceTurns,
        actorFreezeTurns: actor.freezeTurns,
        actorStunTurns: actor.stunTurns ?? 0,
        basicSkill: params.basicSkill,
        activeSkill: params.activeSkill,
        ultimateSkill: params.ultimateSkill,
        hasLivingEnemy,
      });

      if (!validation.allowed) {
        skippedEntries.push({ id: entry.id, reason: validation.reason || 'INVALID' });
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
        entry.targetingPolicy !== 'SELF' &&
        entry.targetingPolicy !== 'LOWEST_HP_ALLY' &&
        !targetUid
      ) {
        skippedEntries.push({ id: entry.id, reason: 'NO_TARGET' });
        continue;
      }

      params.executedEntryIds?.add(entry.id);
      const nextCursorIndex = (i + 1) % enabledAll.length;
      const didLoop = nextCursorIndex === 0;
      if (params.cursor) {
        params.cursor.index = nextCursorIndex;
        params.cursor.lastEntryId = entry.id;
        if (didLoop) params.cursor.loopsCompleted += 1;
      }

      return {
        action: entry.skillSlot,
        entryId: entry.id,
        entryName: entry.skillName,
        targetUid,
        source: 'QUEUE',
        reason: 'OK',
        skippedEntries,
        nextCursorIndex,
        didLoop,
      };
    }
  }

  // Fallback for Riders without an eligible queued skill (always checks Hybrid Cooldown + Ultimate CD!)
  const ultCheck = validateHeroAction({
    action: 'ULTIMATE',
    actorAlive: actor.hp > 0,
    actorEnergy: actor.energy,
    actorSkillCooldown: actor.skillCooldown,
    actorGlobalCooldown: actor.globalSkillCooldown ?? 0,
    actorUltimateCooldown: actor.ultimateCooldown ?? 0,
    actorSilenceTurns: actor.silenceTurns,
    actorFreezeTurns: actor.freezeTurns,
    actorStunTurns: actor.stunTurns ?? 0,
    basicSkill: params.basicSkill,
    activeSkill: params.activeSkill,
    ultimateSkill: params.ultimateSkill,
    hasLivingEnemy,
  });
  if (enabledAll.every((e) => e.riderId !== riderId) && ultCheck.allowed) {
    return {
      action: 'ULTIMATE',
      entryId: null,
      entryName: params.ultimateSkill?.name ?? 'ULTIMATE',
      targetUid: resolveQueueTarget('BOSS_FIRST', aliveEnemies, aliveHeroes, actor.uid, params.preferredEnemyUid),
      source: 'QUEUE',
      reason: 'DEFAULT_ULTIMATE',
      skippedEntries,
      nextCursorIndex: curIdx,
      didLoop: false,
    };
  }

  const activeCheck = validateHeroAction({
    action: 'ACTIVE',
    actorAlive: actor.hp > 0,
    actorEnergy: actor.energy,
    actorSkillCooldown: actor.skillCooldown,
    actorGlobalCooldown: actor.globalSkillCooldown ?? 0,
    actorUltimateCooldown: actor.ultimateCooldown ?? 0,
    actorSilenceTurns: actor.silenceTurns,
    actorFreezeTurns: actor.freezeTurns,
    actorStunTurns: actor.stunTurns ?? 0,
    basicSkill: params.basicSkill,
    activeSkill: params.activeSkill,
    ultimateSkill: params.ultimateSkill,
    hasLivingEnemy,
  });
  if (enabledAll.every((e) => e.riderId !== riderId) && activeCheck.allowed) {
    return {
      action: 'ACTIVE',
      entryId: null,
      entryName: params.activeSkill?.name ?? 'ACTIVE',
      targetUid: resolveQueueTarget('AUTO', aliveEnemies, aliveHeroes, actor.uid, params.preferredEnemyUid),
      source: 'QUEUE',
      reason: 'DEFAULT_ACTIVE',
      skippedEntries,
      nextCursorIndex: curIdx,
      didLoop: false,
    };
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
      nextCursorIndex: curIdx,
      didLoop: false,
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
    nextCursorIndex: curIdx,
    didLoop: false,
  };
}
