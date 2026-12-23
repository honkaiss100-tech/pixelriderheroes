import { RiderRole } from '../types/game';

export const MAX_EXTRA_TURNS_PER_UNIT_PER_ROUND = 1;
export const MAX_EXTRA_TURNS_PER_ROUND = 3;

export interface TurnSortableUnit {
  uid: string;
  side: 'HERO' | 'ENEMY';
  hp: number;
  slotIndex?: number;
  charDef?: { id: string; role?: RiderRole } | null;
  enemyDef?: { id: string; isBoss?: boolean } | null;
}

function getRolePriority(unit: TurnSortableUnit): number {
  if (unit.side === 'HERO') {
    const role = unit.charDef?.role;
    if (role === 'DPS') return 1;
    if (role === 'Support') return 2;
    if (role === 'Tank') return 3;
    return 4;
  }
  return unit.enemyDef?.isBoss ? 1 : 2;
}

function getStableEntityId(unit: TurnSortableUnit): string {
  return unit.charDef?.id || unit.enemyDef?.id || unit.uid;
}

/**
 * Deterministic round-based speed initiative sort:
 * 1. Highest effective live SPD
 * 2. Player Heroes before Enemies on exact SPD tie
 * 3. Stable Role / Boss priority
 * 4. Stable Character ID / Enemy ID ascending
 * 5. UID fallback (never random)
 */
export function compareTurnInitiative<T extends TurnSortableUnit>(
  a: T,
  b: T,
  getLiveSpd: (unit: T) => number
): number {
  const spdDiff = getLiveSpd(b) - getLiveSpd(a);
  if (spdDiff !== 0) return spdDiff;

  if (a.side !== b.side) {
    return a.side === 'HERO' ? -1 : 1;
  }

  if (
    typeof a.slotIndex === 'number' &&
    typeof b.slotIndex === 'number' &&
    a.slotIndex !== b.slotIndex
  ) {
    return a.slotIndex - b.slotIndex;
  }

  const roleDiff = getRolePriority(a) - getRolePriority(b);
  if (roleDiff !== 0) return roleDiff;

  const idDiff = getStableEntityId(a).localeCompare(getStableEntityId(b));
  if (idDiff !== 0) return idDiff;

  return a.uid.localeCompare(b.uid);
}

/**
 * Builds a deduplicated list of living unit UIDs sorted by deterministic SPD initiative.
 */
export function buildRoundTurnOrder<T extends TurnSortableUnit>(
  units: T[],
  getLiveSpd: (unit: T) => number
): string[] {
  const seen = new Set<string>();
  return units
    .filter((u) => {
      if (u.hp <= 0 || seen.has(u.uid)) return false;
      seen.add(u.uid);
      return true;
    })
    .sort((a, b) => compareTurnInitiative(a, b, getLiveSpd))
    .map((u) => u.uid);
}

export interface ExtraTurnLedger {
  queue: string[];
  usedByUidThisRound: Record<string, number>;
  totalUsedThisRound: number;
}

export function createExtraTurnLedger(): ExtraTurnLedger {
  return {
    queue: [],
    usedByUidThisRound: {},
    totalUsedThisRound: 0,
  };
}

export function resetExtraTurnLedgerForNewRound(ledger: ExtraTurnLedger): void {
  ledger.queue = [];
  ledger.usedByUidThisRound = {};
  ledger.totalUsedThisRound = 0;
}

/**
 * Safely queues an extra turn with per-unit and per-round caps to guarantee
 * zero infinite turn loops (e.g., Faiz Accel Mode / Zi-O / Clock Reset chains).
 */
export function tryEnqueueExtraTurn(
  ledger: ExtraTurnLedger,
  uid: string,
  maxPerUnit = MAX_EXTRA_TURNS_PER_UNIT_PER_ROUND,
  maxPerRound = MAX_EXTRA_TURNS_PER_ROUND
): boolean {
  if (!uid) return false;
  if (ledger.totalUsedThisRound >= maxPerRound) return false;
  const used = ledger.usedByUidThisRound[uid] || 0;
  if (used >= maxPerUnit) return false;
  if (ledger.queue.includes(uid)) return false;

  ledger.queue.push(uid);
  ledger.usedByUidThisRound[uid] = used + 1;
  ledger.totalUsedThisRound += 1;
  return true;
}

/**
 * Pops the next living unit from the FIFO extra-turn queue (skipping defeated units).
 */
export function popNextLivingExtraTurn(
  ledger: ExtraTurnLedger,
  units: TurnSortableUnit[]
): string | null {
  while (ledger.queue.length > 0) {
    const uid = ledger.queue.shift()!;
    if (units.some((u) => u.uid === uid && u.hp > 0)) {
      return uid;
    }
  }
  return null;
}

/**
 * Reorders remaining entries in the active round queue to bring living allies forward
 * without duplicating or dropping any unit.
 */
export function advanceSideInTurnOrder(
  order: string[],
  afterIdx: number,
  units: TurnSortableUnit[],
  side: 'HERO' | 'ENEMY'
): string[] {
  if (afterIdx + 1 >= order.length) return order;
  const byUid = new Map(units.map((u) => [u.uid, u]));
  const head = order.slice(0, afterIdx + 1);
  const tail = order.slice(afterIdx + 1);
  const seen = new Set(head);
  const dedupTail = tail.filter((uid) => {
    if (seen.has(uid)) return false;
    seen.add(uid);
    return true;
  });
  const allies = dedupTail.filter((uid) => {
    const live = byUid.get(uid);
    return Boolean(live && live.hp > 0 && live.side === side);
  });
  const rest = dedupTail.filter((uid) => {
    const live = byUid.get(uid);
    return !(live && live.hp > 0 && live.side === side);
  });
  return [...head, ...allies, ...rest];
}

export interface TurnPreviewSlot {
  uid: string;
  label: string;
  side: 'HERO' | 'ENEMY';
  isCurrent: boolean;
  isNextRound: boolean;
}

/**
 * Returns upcoming living turn slots for UI Turn Order Indicator rendering.
 */
export function getTurnOrderPreview<T extends TurnSortableUnit & { name: string }>(
  order: string[],
  activeIdx: number,
  units: T[],
  getLiveSpd: (unit: T) => number,
  maxCount = 6
): TurnPreviewSlot[] {
  const byUid = new Map(units.map((u) => [u.uid, u]));
  const slots: TurnPreviewSlot[] = [];

  for (let i = Math.max(0, activeIdx); i < order.length && slots.length < maxCount; i++) {
    const u = byUid.get(order[i]);
    if (!u || u.hp <= 0) continue;
    slots.push({
      uid: u.uid,
      label: u.name,
      side: u.side,
      isCurrent: i === activeIdx,
      isNextRound: false,
    });
  }

  if (slots.length < maxCount) {
    const nextOrder = buildRoundTurnOrder(units, getLiveSpd);
    for (let i = 0; i < nextOrder.length && slots.length < maxCount; i++) {
      const u = byUid.get(nextOrder[i]);
      if (!u || u.hp <= 0) continue;
      slots.push({
        uid: u.uid,
        label: u.name,
        side: u.side,
        isCurrent: false,
        isNextRound: true,
      });
    }
  }

  return slots;
}
