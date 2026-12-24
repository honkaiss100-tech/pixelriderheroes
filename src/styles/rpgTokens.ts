import { CharacterDefinition, HeroProgress, RiderRole, ElementType } from '../types/game';
import { getRiderFormDef } from '../data/riderForms';

export type RiderEraFilter = 'ALL' | 'HEISEI' | 'REIWA' | 'SPECIAL';
export type OwnershipFilter = 'ALL' | 'OWNED' | 'UNOWNED' | 'FAVORITES';

export interface TeamFormationPreset {
  id: string;
  name: string;
  teamIds: (string | null)[];
  formationSlots?: (string | null)[];
  createdAt: number;
}

const FAVORITES_KEY = 'prh_favorite_riders_v1';
const TEAM_PRESETS_KEY = 'prh_team_presets_v1';

/**
 * Shared design tokens for the unified PIXEL RIDER HEROES RPG UI (Heroes, Team, Codex).
 */
export const RPG_UI = {
  shell: 'rpg-ui-shell w-full max-w-[1920px] mx-auto min-w-0',
  panel: 'bg-[#0B0F1E]/95 border-2 border-[#1E2942] shadow-[inset_0_1px_0_rgba(56,189,248,0.12),0_4px_14px_rgba(0,0,0,0.45)]',
  panelCyan: 'bg-[#0B0F1E]/95 border-2 border-cyan-500/55 shadow-[inset_0_1px_0_rgba(34,211,238,0.18),0_4px_16px_rgba(0,0,0,0.5)]',
  panelGold: 'bg-[#0B0F1E]/95 border-2 border-[#D9B675]/75 shadow-[inset_0_1px_0_rgba(253,230,138,0.22),0_6px_20px_rgba(0,0,0,0.55)]',
  panelPurple: 'bg-[#120E24]/95 border-2 border-purple-500/50 shadow-[inset_0_1px_0_rgba(192,132,252,0.18),0_4px_14px_rgba(0,0,0,0.5)]',
  headerBar: 'bg-[#0E1428]/95 border-b border-cyan-500/25',
  subSurface: 'bg-[#080C18] border border-[#22304D]',
  filterBtnBase: 'min-h-[30px] px-2.5 text-[10.5px] font-mono font-bold border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400',
  filterBtnActive: 'bg-[#D9B675] text-[#090B14] border-[#FDE68A]',
  filterBtnActiveCyan: 'bg-cyan-500 text-[#090B14] border-cyan-200',
  filterBtnActivePurple: 'bg-purple-500 text-white border-purple-200',
  filterBtnIdle: 'bg-[#12192E] text-slate-300 border-[#263352] hover:border-cyan-400/55 hover:text-white',
  actionBtnPrimary: 'min-h-[36px] px-4 py-1.5 text-xs font-bold bg-[#D9B675] hover:bg-[#FDE68A] text-[#090B14] border-2 border-[#090A0F] shadow-[inset_0_2px_0_rgba(255,255,255,0.35),0_3px_0_#090A0F] cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed',
  actionBtnCyan: 'min-h-[36px] px-3 py-1.5 text-xs font-bold bg-cyan-600 hover:bg-cyan-500 text-white border-2 border-[#090A0F] shadow-[inset_0_2px_0_rgba(255,255,255,0.22),0_3px_0_#090A0F] cursor-pointer whitespace-nowrap disabled:opacity-40',
  actionBtnPurple: 'min-h-[36px] px-3 py-1.5 text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white border-2 border-[#090A0F] shadow-[inset_0_2px_0_rgba(255,255,255,0.22),0_3px_0_#090A0F] cursor-pointer whitespace-nowrap disabled:opacity-40',
  actionBtnGhost: 'min-h-[36px] px-3 py-1.5 text-xs font-semibold bg-[#131B32] hover:bg-[#1C2747] text-slate-200 border border-[#2C3A5E] hover:border-cyan-400/50 cursor-pointer whitespace-nowrap disabled:opacity-40',
  metaRow: 'text-[10.5px] font-mono text-slate-400 flex items-center flex-wrap gap-1.5',
} as const;

/**
 * Shared era resolver reading strictly from existing CharacterDefinition records.
 */
export function getRiderEra(char: Pick<CharacterDefinition, 'id' | 'codexIndex'>): Exclude<RiderEraFilter, 'ALL'> {
  if (char.id.startsWith('PR-R')) return 'REIWA';
  if (char.codexIndex >= 1 && char.codexIndex <= 20) return 'HEISEI';
  if (char.id === 'PR-020M') return 'HEISEI';
  return 'SPECIAL';
}

export function getRiderEraLabel(char: Pick<CharacterDefinition, 'id' | 'codexIndex'>): string {
  const era = getRiderEra(char);
  if (era === 'HEISEI') return 'HEISEI';
  if (era === 'REIWA') return 'REIWA';
  return 'SPECIAL';
}

/**
 * Shared search matcher used across Heroes and Codex so filtering behaves identically.
 */
export function matchesRiderSearch(
  char: CharacterDefinition,
  rawQuery: string,
  extraTerms: string[] = []
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const form = getRiderFormDef(char.id);
  return (
    char.name.toLowerCase().includes(q) ||
    char.id.toLowerCase().includes(q) ||
    char.title.toLowerCase().includes(q) ||
    char.element.toLowerCase().includes(q) ||
    char.role.toLowerCase().includes(q) ||
    getRiderEraLabel(char).toLowerCase().includes(q) ||
    (form?.formName.toLowerCase().includes(q) ?? false) ||
    char.activeSkill.name.toLowerCase().includes(q) ||
    char.ultimateSkill.name.toLowerCase().includes(q) ||
    extraTerms.some((t) => t.toLowerCase().includes(q))
  );
}

/**
 * Shared view-model adapter ensuring Heroes, Team, and Codex derive consistent fields
 * directly from the canonical CHARACTERS dataset without duplicating records.
 */
export interface SharedRiderSummary {
  id: string;
  name: string;
  era: Exclude<RiderEraFilter, 'ALL'>;
  rarity: CharacterDefinition['rarity'];
  element: ElementType;
  role: RiderRole;
  level: number;
  unlocked: boolean;
  isFinalForm: boolean;
  inTeamSlot: number;
}

export function buildSharedRiderSummary(
  char: CharacterDefinition,
  prog: HeroProgress | undefined,
  teamIds: (string | null)[]
): SharedRiderSummary {
  return {
    id: char.id,
    name: char.name,
    era: getRiderEra(char),
    rarity: char.rarity,
    element: char.element,
    role: char.role,
    level: prog?.level ?? 1,
    unlocked: Boolean(prog?.unlocked),
    isFinalForm: Boolean(prog?.formUnlocked && prog?.activeForm === 'FINAL'),
    inTeamSlot: teamIds.indexOf(char.id),
  };
}

/**
 * Lightweight favorites persistence (localStorage only; never mutates player save schema).
 */
export function loadFavoriteRiderIds(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteRiderId(current: string[], charId: string): string[] {
  const next = current.includes(charId)
    ? current.filter((id) => id !== charId)
    : [...current, charId];
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors safely
  }
  return next;
}

/**
 * Lightweight team formation presets (stores Rider IDs only — never duplicates or moves equipment).
 */
export function loadTeamPresets(): TeamFormationPreset[] {
  try {
    const raw = window.localStorage.getItem(TEAM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (p): p is TeamFormationPreset =>
          Boolean(
            p &&
              typeof p.id === 'string' &&
              typeof p.name === 'string' &&
              Array.isArray(p.teamIds) &&
              (p.teamIds.length === 3 || p.teamIds.length === 4)
          )
      )
      .map((p) => ({
        ...p,
        teamIds:
          p.teamIds.length === 3
            ? [p.teamIds[0] ?? null, p.teamIds[1] ?? null, p.teamIds[2] ?? null, null]
            : [p.teamIds[0] ?? null, p.teamIds[1] ?? null, p.teamIds[2] ?? null, p.teamIds[3] ?? null],
      }));
  } catch {
    return [];
  }
}

export function persistTeamPresets(presets: TeamFormationPreset[]): void {
  try {
    window.localStorage.setItem(TEAM_PRESETS_KEY, JSON.stringify(presets.slice(0, 12)));
  } catch {
    // ignore storage quota errors safely
  }
}
