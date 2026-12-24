import { CharacterDefinition, FormationRow, FormationSlotId } from '../types/game';
import { DEFAULT_COMBAT_CONFIG, FormationBalanceConfig } from './config';
import { RngFn, defaultRng } from './rng';

/**
 * Combat 5.1 Two-Row Battlefield Formation:
 * - 6 total deployment positions: Front Row [F1, F2, F3] + Back Row [B1, B2, B3].
 * - Maximum 4 active Riders deployed across both rows (supports 2/2, 3/1, 1/3, etc.).
 * - Safely migrates legacy length-8 arrays [F1..F4, B1..B4] without losing any Rider.
 */
export const MAX_ACTIVE_RIDERS = DEFAULT_COMBAT_CONFIG.formation.maxActiveRiders; // 4
export const SLOTS_PER_ROW = DEFAULT_COMBAT_CONFIG.formation.slotsPerRow; // 3
export const FORMATION_ARRAY_LENGTH = 6;

export const FRONT_ROW_SLOTS: readonly FormationSlotId[] = [
  'FRONT_1',
  'FRONT_2',
  'FRONT_3',
] as const;

export const BACK_ROW_SLOTS: readonly FormationSlotId[] = [
  'BACK_1',
  'BACK_2',
  'BACK_3',
] as const;

export const ALL_FORMATION_SLOTS: readonly FormationSlotId[] = [
  ...FRONT_ROW_SLOTS,
  ...BACK_ROW_SLOTS,
] as const;

export const FORMATION_SLOT_META: Record<
  FormationSlotId,
  { id: FormationSlotId; row: FormationRow; index: number; shortLabel: string; label: string }
> = {
  FRONT_1: { id: 'FRONT_1', row: 'FRONT', index: 0, shortLabel: 'F1', label: 'Front 1' },
  FRONT_2: { id: 'FRONT_2', row: 'FRONT', index: 1, shortLabel: 'F2', label: 'Front 2' },
  FRONT_3: { id: 'FRONT_3', row: 'FRONT', index: 2, shortLabel: 'F3', label: 'Front 3' },
  BACK_1: { id: 'BACK_1', row: 'BACK', index: 3, shortLabel: 'B1', label: 'Back 1' },
  BACK_2: { id: 'BACK_2', row: 'BACK', index: 4, shortLabel: 'B2', label: 'Back 2' },
  BACK_3: { id: 'BACK_3', row: 'BACK', index: 5, shortLabel: 'B3', label: 'Back 3' },
};

export function createEmptyFormationSlots(): (string | null)[] {
  return Array.from({ length: FORMATION_ARRAY_LENGTH }, () => null);
}

export function getRowForSlot(slot: FormationSlotId): FormationRow {
  return slot.startsWith('FRONT_') ? 'FRONT' : 'BACK';
}

export function isFrontRowSlot(slot?: FormationSlotId | null): boolean {
  return Boolean(slot && slot.startsWith('FRONT_'));
}

export function isBackRowSlot(slot?: FormationSlotId | null): boolean {
  return Boolean(slot && slot.startsWith('BACK_'));
}

export function getFormationRowBonuses(
  row: FormationRow,
  config: FormationBalanceConfig = DEFAULT_COMBAT_CONFIG.formation
): { atkBonusPct: number; defBonusPct: number } {
  if (row === 'FRONT') {
    return { atkBonusPct: 0, defBonusPct: config.frontRowDefBonusPct };
  }
  return { atkBonusPct: config.backRowAtkBonusPct, defBonusPct: 0 };
}

/**
 * Computes effective ATK/DEF with Front/Back row bonuses applied dynamically.
 * NEVER mutates base character stats.
 */
export function applyFormationStatBonuses(
  stats: { atk: number; def: number },
  row: FormationRow,
  config: FormationBalanceConfig = DEFAULT_COMBAT_CONFIG.formation
): { atk: number; def: number; atkBonusPct: number; defBonusPct: number } {
  const bonuses = getFormationRowBonuses(row, config);
  return {
    atk: Math.round(stats.atk * (1 + bonuses.atkBonusPct / 100)),
    def: Math.round(stats.def * (1 + bonuses.defBonusPct / 100)),
    atkBonusPct: bonuses.atkBonusPct,
    defBonusPct: bonuses.defBonusPct,
  };
}

/**
 * Builds a clean, valid 6-slot formation (default balanced 2 Front / 2 Back, max 4 occupied)
 * from a 3- or 4-element `teamIds` array. Preserves every existing Rider ID.
 */
export function createDefaultFormationFromTeam(
  teamIds: (string | null)[],
  charMap?: Record<string, CharacterDefinition>
): (string | null)[] {
  const slots = createEmptyFormationSlots();
  const maxActive = DEFAULT_COMBAT_CONFIG.formation.maxActiveRiders;
  const validIds = Array.from(new Set(teamIds.filter((id): id is string => Boolean(id)))).slice(
    0,
    maxActive
  );

  // Fill balanced Front / Back positions first (F1, F2, B1, B2) then remaining (F3, B3)
  const frontQueue: number[] = [0, 1, 2];
  const backQueue: number[] = [3, 4, 5];

  validIds.forEach((charId) => {
    const role = charMap?.[charId]?.role;
    const prefersFront = role === 'Tank';
    const prefersBack = role === 'Support';
    const frontUsed = SLOTS_PER_ROW - frontQueue.length;
    const backUsed = SLOTS_PER_ROW - backQueue.length;
    let targetIdx: number | undefined;

    if (prefersFront && frontQueue.length > 0 && frontUsed < 2) {
      targetIdx = frontQueue.shift();
    } else if (prefersBack && backQueue.length > 0 && backUsed < 2) {
      targetIdx = backQueue.shift();
    } else if (frontUsed <= backUsed && frontQueue.length > 0) {
      targetIdx = frontQueue.shift();
    } else if (backQueue.length > 0) {
      targetIdx = backQueue.shift();
    } else {
      targetIdx = frontQueue.shift();
    }

    if (targetIdx !== undefined) {
      slots[targetIdx] = charId;
    }
  });

  return slots;
}

/**
 * Normalizes a persisted formation array (supports length-6 and legacy length-8):
 * - Always returns length 6: [F1, F2, F3, B1, B2, B3]
 * - Migrates length-8 [F1, F2, F3, F4, B1, B2, B3, B4] cleanly, relocating F4/B4 into open slots
 * - Zero duplicate Rider IDs
 * - At most 4 active Riders occupied
 * - Synced with `teamIds` when upgrading legacy saves (never silently drops owned team members)
 */
export function normalizeFormationSlots(
  rawSlots: (string | null)[] | undefined,
  teamIds: (string | null)[],
  charMap?: Record<string, CharacterDefinition>
): (string | null)[] {
  const maxActive = DEFAULT_COMBAT_CONFIG.formation.maxActiveRiders;

  let baseRaw: (string | null)[] | undefined;
  const overflowFromLegacy8: Array<{ id: string; preferredRow: FormationRow }> = [];

  if (Array.isArray(rawSlots) && rawSlots.length === 6) {
    baseRaw = rawSlots;
  } else if (Array.isArray(rawSlots) && rawSlots.length === 8) {
    baseRaw = [
      rawSlots[0] ?? null, // F1
      rawSlots[1] ?? null, // F2
      rawSlots[2] ?? null, // F3
      rawSlots[4] ?? null, // B1
      rawSlots[5] ?? null, // B2
      rawSlots[6] ?? null, // B3
    ];
    if (rawSlots[3]) overflowFromLegacy8.push({ id: rawSlots[3], preferredRow: 'FRONT' });
    if (rawSlots[7]) overflowFromLegacy8.push({ id: rawSlots[7], preferredRow: 'BACK' });
  }

  if (!baseRaw) {
    return createDefaultFormationFromTeam(teamIds, charMap);
  }

  const cleanTeamSet = new Set(teamIds.filter((id): id is string => Boolean(id)));
  const seen = new Set<string>();
  const normalized: (string | null)[] = Array.from({ length: FORMATION_ARRAY_LENGTH }, (_, i) => {
    const id = baseRaw![i];
    if (!id || seen.has(id)) return null;
    if (cleanTeamSet.size > 0 && !cleanTeamSet.has(id)) return null;
    if (seen.size >= maxActive) return null;
    seen.add(id);
    return id;
  });

  // Relocate any F4 / B4 occupants from legacy length-8 saves into the nearest open slot
  for (const item of overflowFromLegacy8) {
    if (seen.size >= maxActive) break;
    if (seen.has(item.id)) continue;
    if (cleanTeamSet.size > 0 && !cleanTeamSet.has(item.id)) continue;
    const order = item.preferredRow === 'FRONT' ? [0, 1, 2, 3, 4, 5] : [3, 4, 5, 0, 1, 2];
    const openIdx = order.find((idx) => normalized[idx] === null);
    if (openIdx !== undefined) {
      normalized[openIdx] = item.id;
      seen.add(item.id);
    }
  }

  // Ensure any team member missing from rawSlots gets placed into an open slot (prefer 2/2 layout)
  for (const id of cleanTeamSet) {
    if (seen.size >= maxActive) break;
    if (seen.has(id)) continue;
    const role = charMap?.[id]?.role;
    const preferredOrder =
      role === 'Tank' ? [0, 1, 3, 4, 2, 5] : [3, 4, 0, 1, 5, 2];
    const openIdx = preferredOrder.find((idx) => normalized[idx] === null);
    if (openIdx !== undefined) {
      normalized[openIdx] = id;
      seen.add(id);
    }
  }

  return normalized;
}

/**
 * Derives the compact 4-element `teamIds` array from a 6-slot formation
 * so legacy systems & save fields remain 100% synchronized.
 */
export function deriveTeamIdsFromFormation(formationSlots: (string | null)[]): (string | null)[] {
  const maxActive = DEFAULT_COMBAT_CONFIG.formation.maxActiveRiders;
  const active = Array.from(
    new Set(formationSlots.filter((id): id is string => Boolean(id)))
  ).slice(0, maxActive);
  return Array.from({ length: maxActive }, (_, i) => active[i] ?? null);
}

/**
 * Pads a legacy 3-element (or arbitrary-length) teamIds array to length 4 without duplicates.
 */
export function normalizeTeamIdsTo4(teamIds: (string | null)[] | undefined): (string | null)[] {
  const maxActive = DEFAULT_COMBAT_CONFIG.formation.maxActiveRiders;
  const result: (string | null)[] = Array.from({ length: maxActive }, () => null);
  if (!Array.isArray(teamIds)) return result;
  const seen = new Set<string>();
  let writeIdx = 0;
  for (const raw of teamIds) {
    if (writeIdx >= maxActive) break;
    if (raw && !seen.has(raw)) {
      seen.add(raw);
      result[writeIdx] = raw;
      writeIdx += 1;
    } else if (raw === null && writeIdx < maxActive) {
      writeIdx += 1;
    }
  }
  return result;
}

/**
 * Looks up a Rider's assigned FormationSlotId and Row inside a 6-slot (or legacy 8-slot) formation.
 */
export function findRiderFormationPosition(
  charId: string,
  formationSlots: (string | null)[] | undefined,
  fallbackTeamIndex = 0
): { slotId: FormationSlotId; slotIndex: number; row: FormationRow } {
  if (Array.isArray(formationSlots)) {
    if (formationSlots.length === 6) {
      const foundIdx = formationSlots.indexOf(charId);
      if (foundIdx !== -1) {
        const slotId = ALL_FORMATION_SLOTS[foundIdx];
        return { slotId, slotIndex: foundIdx, row: getRowForSlot(slotId) };
      }
    } else if (formationSlots.length === 8) {
      const normalized = normalizeFormationSlots(formationSlots, formationSlots);
      const foundIdx = normalized.indexOf(charId);
      if (foundIdx !== -1) {
        const slotId = ALL_FORMATION_SLOTS[foundIdx];
        return { slotId, slotIndex: foundIdx, row: getRowForSlot(slotId) };
      }
    }
  }
  // Deterministic 2/2 default fallback: idx 0,1 -> Front 1,2 | idx 2,3 -> Back 1,2
  const fallbackIdx =
    fallbackTeamIndex === 0 ? 0 : fallbackTeamIndex === 1 ? 1 : fallbackTeamIndex === 2 ? 3 : 4;
  const slotId = ALL_FORMATION_SLOTS[fallbackIdx] ?? 'FRONT_1';
  return { slotId, slotIndex: fallbackIdx, row: getRowForSlot(slotId) };
}

/**
 * Assigns a default enemy row based on count/position/role so Front vs Back Row
 * tactics matter in every wave and boss encounter.
 */
export function assignEnemyFormationPosition(
  idx: number,
  total: number,
  isBoss = false
): { slotId: FormationSlotId; row: FormationRow } {
  if (isBoss) {
    return total > 1 && idx === total - 1
      ? { slotId: 'BACK_2', row: 'BACK' }
      : { slotId: 'FRONT_2', row: 'FRONT' };
  }
  if (total === 1) return { slotId: 'FRONT_2', row: 'FRONT' };
  if (total === 2) {
    return idx === 0
      ? { slotId: 'FRONT_1', row: 'FRONT' }
      : { slotId: 'BACK_1', row: 'BACK' };
  }
  if (idx < 2) {
    return { slotId: idx === 0 ? 'FRONT_1' : 'FRONT_2', row: 'FRONT' };
  }
  const backIdx = Math.min(2, idx - 2);
  const slotId = BACK_ROW_SLOTS[backIdx] ?? 'BACK_1';
  return { slotId, row: 'BACK' };
}

/**
 * Safely places or swaps a Rider into one of the 6 formation slots while
 * strictly enforcing the 4-active-Rider limit and zero duplicate selection.
 */
export function placeRiderInFormation(
  currentSlots: (string | null)[],
  targetSlotIdx: number,
  charId: string | null,
  conflictCharId?: string | null,
  maxActive = DEFAULT_COMBAT_CONFIG.formation.maxActiveRiders
): { nextSlots: (string | null)[]; error?: 'MAX_ACTIVE_REACHED' | 'INVALID_SLOT' } {
  if (targetSlotIdx < 0 || targetSlotIdx >= FORMATION_ARRAY_LENGTH) {
    return { nextSlots: [...currentSlots], error: 'INVALID_SLOT' };
  }
  const next =
    currentSlots.length === FORMATION_ARRAY_LENGTH
      ? [...currentSlots]
      : normalizeFormationSlots(currentSlots, currentSlots);

  if (charId === null) {
    next[targetSlotIdx] = null;
    return { nextSlots: next };
  }

  const existingIdx = next.indexOf(charId);
  if (existingIdx !== -1 && existingIdx !== targetSlotIdx) {
    // Move or swap freely across Front/Back rows without violating max active count
    const displaced = next[targetSlotIdx];
    next[existingIdx] = displaced;
    next[targetSlotIdx] = charId;
    return { nextSlots: next };
  }

  if (existingIdx === targetSlotIdx) {
    // Re-selecting the same occupied slot removes the Rider
    next[targetSlotIdx] = null;
    return { nextSlots: next };
  }

  // Handle mutual exclusion conflict (e.g. Ex-Aid <-> Hyper Muteki)
  const conflictIdx = conflictCharId ? next.indexOf(conflictCharId) : -1;
  if (conflictIdx !== -1 && conflictIdx !== targetSlotIdx) {
    next[conflictIdx] = null;
  }

  const occupiedCount = next.filter(Boolean).length;
  const replacingOccupied = next[targetSlotIdx] !== null;
  if (!replacingOccupied && occupiedCount >= maxActive) {
    return { nextSlots: [...next], error: 'MAX_ACTIVE_REACHED' };
  }

  next[targetSlotIdx] = charId;
  return { nextSlots: next };
}

/**
 * Moves or adds a Rider to the first open slot in the specified row (`FRONT` or `BACK`),
 * enabling seamless 2/2, 3/1, 1/3, 3/0, and 0/3 arrangements within the 6-position grid.
 */
export function moveRiderToRow(
  currentSlots: (string | null)[],
  charId: string,
  targetRow: FormationRow,
  conflictCharId?: string | null,
  maxActive = DEFAULT_COMBAT_CONFIG.formation.maxActiveRiders
): { nextSlots: (string | null)[]; error?: 'MAX_ACTIVE_REACHED' | 'ROW_FULL' } {
  const next =
    currentSlots.length === FORMATION_ARRAY_LENGTH
      ? [...currentSlots]
      : normalizeFormationSlots(currentSlots, currentSlots);

  const rowIndices = targetRow === 'FRONT' ? [0, 1, 2] : [3, 4, 5];
  const existingIdx = next.indexOf(charId);

  // Already in target row -> no-op
  if (existingIdx !== -1 && rowIndices.includes(existingIdx)) {
    return { nextSlots: next };
  }

  const openIdx = rowIndices.find((idx) => next[idx] === null);
  if (openIdx === undefined) {
    return { nextSlots: next, error: 'ROW_FULL' };
  }

  if (existingIdx !== -1) {
    next[existingIdx] = null;
    next[openIdx] = charId;
    return { nextSlots: next };
  }

  // Adding a brand new Rider from the roster
  const conflictIdx = conflictCharId ? next.indexOf(conflictCharId) : -1;
  if (conflictIdx !== -1) {
    next[conflictIdx] = null;
  }

  if (next.filter(Boolean).length >= maxActive) {
    return { nextSlots: [...next], error: 'MAX_ACTIVE_REACHED' };
  }

  next[openIdx] = charId;
  return { nextSlots: next };
}

export type CombatTargetRule =
  | 'FRONT_ROW'
  | 'BACK_ROW'
  | 'SINGLE_TARGET'
  | 'ALL_ENEMIES'
  | 'RANDOM_ENEMY'
  | 'HIGHEST_ATK'
  | 'LOWEST_HP'
  | 'SELF'
  | 'ALL_ALLIES';

export interface FormationTargetUnit {
  uid: string;
  hp: number;
  maxHp: number;
  atk: number;
  row?: FormationRow;
  tauntTurns?: number;
  isBoss?: boolean;
}

/**
 * Resolves valid target UIDs according to Combat 5.1 formation targeting rules.
 * Honors Taunt for single-target hostile actions and falls back across rows when
 * the preferred row has no living units.
 */
export function resolveTargetsByRule<T extends FormationTargetUnit>(params: {
  rule: CombatTargetRule;
  actorUid: string;
  aliveEnemies: T[];
  aliveAllies: T[];
  preferredTargetUid?: string | null;
  prioritizeFrontRow?: boolean;
  rng?: RngFn;
}): T[] {
  const { rule, aliveEnemies, aliveAllies, preferredTargetUid } = params;
  const rng = params.rng ?? defaultRng;

  if (rule === 'SELF') {
    const self = aliveAllies.find((a) => a.uid === params.actorUid);
    return self ? [self] : [];
  }
  if (rule === 'ALL_ALLIES') {
    return [...aliveAllies];
  }
  if (aliveEnemies.length === 0) return [];

  if (rule === 'ALL_ENEMIES') {
    return [...aliveEnemies];
  }

  const taunting = aliveEnemies.filter((e) => (e.tauntTurns ?? 0) > 0);
  const frontAlive = aliveEnemies.filter((e) => (e.row ?? 'FRONT') === 'FRONT');
  const backAlive = aliveEnemies.filter((e) => e.row === 'BACK');

  if (rule === 'FRONT_ROW') {
    if (taunting.length > 0) return taunting;
    return frontAlive.length > 0 ? frontAlive : [...aliveEnemies];
  }
  if (rule === 'BACK_ROW') {
    if (backAlive.length > 0) return backAlive;
    return frontAlive.length > 0 ? frontAlive : [...aliveEnemies];
  }

  // Single-target pool respects Taunt first
  let pool = taunting.length > 0 ? taunting : aliveEnemies;
  if (rule === 'HIGHEST_ATK') {
    return [[...pool].sort((a, b) => b.atk - a.atk || a.uid.localeCompare(b.uid))[0]];
  }
  if (rule === 'LOWEST_HP') {
    return [
      [...pool].sort(
        (a, b) =>
          a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp) ||
          a.hp - b.hp ||
          a.uid.localeCompare(b.uid)
      )[0],
    ];
  }
  if (rule === 'RANDOM_ENEMY') {
    const idx = Math.floor(rng() * pool.length) % pool.length;
    return [pool[idx]];
  }

  // SINGLE_TARGET / normal attack: prioritize valid Front Row when configured
  if (params.prioritizeFrontRow && taunting.length === 0 && frontAlive.length > 0) {
    if (preferredTargetUid) {
      const pickedFront = frontAlive.find((e) => e.uid === preferredTargetUid);
      if (pickedFront) return [pickedFront];
    }
    pool = frontAlive;
  }

  if (preferredTargetUid) {
    const manual = pool.find((e) => e.uid === preferredTargetUid);
    if (manual) return [manual];
  }

  return [[...pool].sort((a, b) => a.hp - b.hp || a.uid.localeCompare(b.uid))[0]];
}
