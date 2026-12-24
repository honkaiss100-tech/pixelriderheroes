import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  ListOrdered,
  Plus,
  RefreshCw,
  Repeat,
  Shield,
  SlidersHorizontal,
  Swords,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { CHARACTER_MAP, CHARACTERS } from '../data/characters';
import { isCharLocked } from '../data/contentLocks';
import { getDisplayRiderName, getEffectiveSkills, getRiderFormDef } from '../data/riderForms';
import {
  BattleControlMode,
  CombatSettingsState,
  ElementType,
  FormationRow,
  PlayerSaveState,
  Rarity,
  RiderFormMode,
  RiderRole,
  SkillQueueMode,
  TutorialStep,
} from '../types/game';
import { computeHeroStats, computeTeamPower, RARITY_COLORS } from '../utils/gameLogic';
import { getConflictingTeamHeroId } from '../utils/mutekiUnlock';
import { soundFx } from '../utils/soundFx';
import {
  ALL_FORMATION_SLOTS,
  applyFormationStatBonuses,
  createDefaultFormationFromTeam,
  createEmptyFormationSlots,
  DEFAULT_COMBAT_CONFIG,
  deriveTeamIdsFromFormation,
  FORMATION_SLOT_META,
  getCanonicalActiveCooldown,
  getCanonicalGlobalCooldown,
  getCanonicalUltimateCooldown,
  MAX_ACTIVE_RIDERS,
  MAX_NORMAL_QUEUE_SLOTS,
  MAX_REPEAT_QUEUE_SLOTS,
  moveRiderToRow,
  normalizeCombatSettings,
  normalizeFormationSlots,
  placeRiderInFormation,
  resolveActivePresetForMode,
} from '../combat';
import {
  loadTeamPresets,
  persistTeamPresets,
  TeamFormationPreset,
} from '../styles/rpgTokens';
import { PixelSprite } from './PixelSprite';
import { RoleIcon } from './RoleBadge';
import { ElementIcon } from './ElementBadge';
import { SkillQueueModal } from './SkillQueueModal';

interface TeamViewProps {
  save: PlayerSaveState;
  tutorialStep?: TutorialStep;
  onUpdateTeam: (nextTeam: (string | null)[]) => void;
  onUpdateFormation?: (nextSlots: (string | null)[]) => void;
  onUpdateCombatSettings?: (next: CombatSettingsState) => void;
  onStartBattle: () => void;
}

const ROLE_FILTERS: Array<{ id: 'ALL' | RiderRole; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'DPS', label: 'DPS' },
  { id: 'Tank', label: 'Tank' },
  { id: 'Support', label: 'Support' },
];

const ELEMENTS: ElementType[] = [
  'Fire',
  'Water',
  'Earth',
  'Wind',
  'Lightning',
  'Light',
  'Shadow',
  'Psychic',
];

const RARITIES: Rarity[] = ['SECRET', 'UR', 'SSR', 'SR', 'R'];

const RARITY_ACCENT_BAR: Record<Rarity, string> = {
  SECRET: 'bg-[#E8C477]',
  UR: 'bg-[#E8C477]',
  SSR: 'bg-[#42CBE8]',
  SR: 'bg-[#94A3B8]',
  R: 'bg-slate-600',
};

export const TeamView: React.FC<TeamViewProps> = ({
  save,
  tutorialStep,
  onUpdateTeam,
  onUpdateFormation,
  onUpdateCombatSettings,
  onStartBattle,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<number>(0);
  const [teamNotice, setTeamNotice] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [queueModalMode, setQueueModalMode] = useState<SkillQueueMode | null>(null);
  const [presetName, setPresetName] = useState('');
  const [presets, setPresets] = useState<TeamFormationPreset[]>(() => loadTeamPresets());
  const [dragCharId, setDragCharId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  // Roster filters
  const [roleFilter, setRoleFilter] = useState<'ALL' | RiderRole>('ALL');
  const [elementFilter, setElementFilter] = useState<'ALL' | ElementType>('ALL');
  const [rarityFilter, setRarityFilter] = useState<'ALL' | Rarity>('ALL');

  const [localCombatSettings, setLocalCombatSettings] = useState<CombatSettingsState>(() =>
    normalizeCombatSettings(save.combatSettings, save.teamIds, CHARACTER_MAP)
  );

  const formationSlots = useMemo(
    () => normalizeFormationSlots(save.formationSlots, save.teamIds, CHARACTER_MAP),
    [save.formationSlots, save.teamIds]
  );

  const combatSettings = useMemo(
    () => normalizeCombatSettings(save.combatSettings ?? localCombatSettings, save.teamIds, CHARACTER_MAP),
    [save.combatSettings, localCombatSettings, save.teamIds]
  );

  const normalPreset = useMemo(
    () => resolveActivePresetForMode(combatSettings, 'GLOBAL', 'NORMAL'),
    [combatSettings]
  );
  const repeatPreset = useMemo(
    () => resolveActivePresetForMode(combatSettings, 'GLOBAL', 'REPEAT'),
    [combatSettings]
  );

  const applyFormation = (nextSlots: (string | null)[]) => {
    const derivedTeam = deriveTeamIdsFromFormation(nextSlots);
    if (onUpdateFormation) {
      onUpdateFormation(nextSlots);
    } else {
      onUpdateTeam(derivedTeam);
    }
  };

  const applyCombatSettings = (next: CombatSettingsState) => {
    setLocalCombatSettings(next);
    onUpdateCombatSettings?.(next);
  };

  const unlockedChars = useMemo(
    () => CHARACTERS.filter((c) => !isCharLocked(c.id) && save.heroes[c.id]?.unlocked),
    [save.heroes]
  );

  const filteredChars = useMemo(() => {
    return unlockedChars.filter((c) => {
      if (roleFilter !== 'ALL' && c.role !== roleFilter) return false;
      if (elementFilter !== 'ALL' && c.element !== elementFilter) return false;
      if (rarityFilter !== 'ALL' && c.rarity !== rarityFilter) return false;
      return true;
    });
  }, [unlockedChars, roleFilter, elementFilter, rarityFilter]);

  const teamPower = computeTeamPower(save);
  const activeCount = formationSlots.filter(Boolean).length;
  const isTutorialTeam = tutorialStep === 'NEED_TEAM';
  const requiredTeamCount = Math.min(3, unlockedChars.length);
  const isTutorialTeamReady = !isTutorialTeam || activeCount >= requiredTeamCount;

  const activeEntries = useMemo(() => {
    return formationSlots
      .map((id, slotIdx) => {
        if (!id) return null;
        const char = CHARACTER_MAP[id];
        const prog = save.heroes[id];
        if (!char || !prog) return null;
        const slotId = ALL_FORMATION_SLOTS[slotIdx];
        const slotMeta = FORMATION_SLOT_META[slotId];
        const formMode: RiderFormMode = prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
        const baseStats = computeHeroStats(char, prog, save.inventory, save.base?.research);
        const rowBonus = applyFormationStatBonuses(baseStats, slotMeta.row);
        const effSkills = getEffectiveSkills(char, formMode);
        const startEnergy = Math.min(
          DEFAULT_COMBAT_CONFIG.energy.maxEnergy,
          (char.id === 'PR-L01' || char.id === 'PR-020M'
            ? DEFAULT_COMBAT_CONFIG.energy.startEnergySpecial
            : DEFAULT_COMBAT_CONFIG.energy.startEnergyDefault) +
            (baseStats.startEnergyBonus || 0)
        );
        return {
          slotIdx,
          slotId,
          row: slotMeta.row as FormationRow,
          slotMeta,
          char,
          prog,
          formMode,
          formDef: formMode === 'FINAL' ? getRiderFormDef(char.id) : null,
          baseStats,
          stats: { ...baseStats, atk: rowBonus.atk, def: rowBonus.def },
          rowBonus,
          startEnergy,
          effSkills,
          activeCd: getCanonicalActiveCooldown(char, effSkills.activeSkill),
          globalCd: getCanonicalGlobalCooldown(char, effSkills.activeSkill),
          ultCd: getCanonicalUltimateCooldown(char, effSkills.ultimateSkill),
        };
      })
      .filter((e): e is NonNullable<typeof e> => Boolean(e));
  }, [formationSlots, save.heroes, save.inventory, save.base?.research]);

  const teamAvgSpd =
    activeEntries.length > 0
      ? Math.round(activeEntries.reduce((sum, e) => sum + e.baseStats.spd, 0) / activeEntries.length)
      : 0;

  const turnOrderPreview = useMemo(() => {
    return [...activeEntries].sort((a, b) => b.baseStats.spd - a.baseStats.spd || a.slotIdx - b.slotIdx);
  }, [activeEntries]);

  const frontIndices = [0, 1, 2];
  const backIndices = [3, 4, 5];
  const frontCount = frontIndices.filter((i) => Boolean(formationSlots[i])).length;
  const backCount = backIndices.filter((i) => Boolean(formationSlots[i])).length;

  const showNotice = (msg: string) => {
    setTeamNotice(msg);
    window.setTimeout(() => {
      setTeamNotice((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const assignHeroToSlot = (charId: string, targetSlot = selectedSlot, closeSheetOnMobile = false) => {
    soundFx.tap();
    const conflictId = getConflictingTeamHeroId(charId);
    const result = placeRiderInFormation(formationSlots, targetSlot, charId, conflictId);
    if (result.error === 'MAX_ACTIVE_REACHED') {
      showNotice(`Max ${MAX_ACTIVE_RIDERS} Riders deployed. Tap an occupied slot to swap or remove.`);
      return;
    }
    if (conflictId && formationSlots.includes(conflictId) && !result.nextSlots.includes(conflictId)) {
      showNotice('Ex-Aid & Hyper Muteki cannot share a squad — swapped automatically.');
    }
    applyFormation(result.nextSlots);

    if (closeSheetOnMobile) {
      const nextEmptyIdx = [0, 1, 3, 4, 2, 5].find(
        (idx) => idx !== targetSlot && !result.nextSlots[idx]
      );
      if (result.nextSlots.filter(Boolean).length >= MAX_ACTIVE_RIDERS) {
        setMobileSheetOpen(false);
      } else if (nextEmptyIdx !== undefined) {
        setSelectedSlot(nextEmptyIdx);
      }
    } else if (isTutorialTeam && !formationSlots[targetSlot] && result.nextSlots[targetSlot]) {
      const nextEmptyIdx = [0, 1, 3, 4, 2, 5].find((idx) => idx !== targetSlot && !result.nextSlots[idx]);
      if (nextEmptyIdx !== undefined) setSelectedSlot(nextEmptyIdx);
    }
  };

  const handleTapFormationSlot = (idx: number) => {
    soundFx.tap();
    const tappedOccupant = formationSlots[idx];
    const selectedOccupant = formationSlots[selectedSlot];

    // Touch-friendly move / swap: if a deployed Rider slot is selected and user taps another slot
    if (selectedSlot !== idx && selectedOccupant) {
      const res = placeRiderInFormation(formationSlots, idx, selectedOccupant, getConflictingTeamHeroId(selectedOccupant));
      if (!res.error) {
        applyFormation(res.nextSlots);
        setSelectedSlot(idx);
        return;
      }
    }

    setSelectedSlot(idx);
    // On mobile viewports, open the Rider picker sheet immediately when tapping an empty slot
    if (!tappedOccupant && typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileSheetOpen(true);
    }
  };

  const handleDropOnRow = (charId: string, row: FormationRow) => {
    soundFx.tap();
    const conflictId = getConflictingTeamHeroId(charId);
    const res = moveRiderToRow(formationSlots, charId, row, conflictId);
    if (res.error === 'MAX_ACTIVE_REACHED') {
      showNotice(`Max ${MAX_ACTIVE_RIDERS} Riders deployed. Drop onto an occupied slot to swap.`);
      return;
    }
    if (res.error === 'ROW_FULL') {
      showNotice(`${row === 'FRONT' ? 'Front' : 'Back'} row is full (3/3 slots).`);
      return;
    }
    applyFormation(res.nextSlots);
    showNotice(
      `Moved ${CHARACTER_MAP[charId]?.name || charId} to ${
        row === 'FRONT'
          ? `Front Row (DEF +${DEFAULT_COMBAT_CONFIG.formation.frontRowDefBonusPct}%)`
          : `Back Row (ATK +${DEFAULT_COMBAT_CONFIG.formation.backRowAtkBonusPct}%)`
      }.`
    );
  };

  const applyPresetLayout = (frontTarget: number) => {
    soundFx.tap();
    const currentIds = Array.from(new Set(formationSlots.filter((id): id is string => Boolean(id)))).slice(
      0,
      MAX_ACTIVE_RIDERS
    );
    const next = createEmptyFormationSlots();
    const frontPool = [0, 1, 2];
    const backPool = [3, 4, 5];
    currentIds.forEach((id, i) => {
      if (i < frontTarget && frontPool.length > 0) next[frontPool.shift()!] = id;
      else if (backPool.length > 0) next[backPool.shift()!] = id;
      else if (frontPool.length > 0) next[frontPool.shift()!] = id;
    });
    applyFormation(next);
    showNotice(`Formation shifted to ${Math.min(frontTarget, 3)} Front / ${Math.max(0, Math.min(3, currentIds.length - frontTarget))} Back.`);
  };

  const handleAutoBestTeam = () => {
    soundFx.buff();
    const sorted = [...unlockedChars].sort((a, b) => {
      const pa = computeHeroStats(a, save.heroes[a.id], save.inventory, save.base?.research).power;
      const pb = computeHeroStats(b, save.heroes[b.id], save.inventory, save.base?.research).power;
      return pb - pa;
    });
    const picked: string[] = [];
    for (const c of sorted) {
      if (picked.length >= MAX_ACTIVE_RIDERS) break;
      const conflict = getConflictingTeamHeroId(c.id);
      if (conflict && picked.includes(conflict)) continue;
      picked.push(c.id);
    }
    const nextSlots = createDefaultFormationFromTeam(picked, CHARACTER_MAP);
    applyFormation(nextSlots);
    showNotice('Auto-formed optimal 4-Rider squad.');
  };

  const handleSavePreset = () => {
    soundFx.tap();
    const label = presetName.trim() || `SQUAD ${presets.length + 1}`;
    const entry: TeamFormationPreset = {
      id: `tp-${Date.now().toString(36)}`,
      name: label.toUpperCase(),
      teamIds: deriveTeamIdsFromFormation(formationSlots),
      formationSlots: [...formationSlots],
      createdAt: Date.now(),
    };
    const next = [entry, ...presets].slice(0, 12);
    setPresets(next);
    persistTeamPresets(next);
    setPresetName('');
    showNotice(`Saved squad preset "${entry.name}".`);
  };

  const handleLoadPreset = (preset: TeamFormationPreset) => {
    soundFx.tap();
    const sanitizedTeam = preset.teamIds.map((id) =>
      id && CHARACTER_MAP[id] && !isCharLocked(id) && save.heroes[id]?.unlocked ? id : null
    );
    const sanitizedSlots = preset.formationSlots
      ? preset.formationSlots.map((id) =>
          id && CHARACTER_MAP[id] && !isCharLocked(id) && save.heroes[id]?.unlocked ? id : null
        )
      : undefined;
    applyFormation(normalizeFormationSlots(sanitizedSlots, sanitizedTeam, CHARACTER_MAP));
    showNotice(`Loaded preset "${preset.name}".`);
  };

  const handleDeletePreset = (id: string) => {
    soundFx.tap();
    const next = presets.filter((p) => p.id !== id);
    setPresets(next);
    persistTeamPresets(next);
  };

  const renderFormationSlotCard = (idx: number) => {
    const slotId = ALL_FORMATION_SLOTS[idx];
    const slotMeta = FORMATION_SLOT_META[slotId];
    const isFront = slotMeta.row === 'FRONT';
    const isSelected = selectedSlot === idx;
    const isDragOver = dragOverTarget === slotId;
    const entry = activeEntries.find((e) => e.slotIdx === idx);

    return (
      <div
        key={slotId}
        draggable={Boolean(entry)}
        onDragStart={(e) => {
          if (!entry) return;
          setDragCharId(entry.char.id);
          e.dataTransfer.setData('text/plain', entry.char.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDragCharId(null);
          setDragOverTarget(null);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setDragOverTarget(slotId);
        }}
        onDragLeave={() => {
          if (dragOverTarget === slotId) setDragOverTarget(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const droppedId = e.dataTransfer.getData('text/plain') || dragCharId;
          setDragOverTarget(null);
          setDragCharId(null);
          if (droppedId && CHARACTER_MAP[droppedId]) {
            assignHeroToSlot(droppedId, idx);
          }
        }}
        onClick={() => handleTapFormationSlot(idx)}
        role="button"
        tabIndex={0}
        aria-label={entry ? `${slotMeta.label}: ${entry.char.name}` : `Empty ${slotMeta.label}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') handleTapFormationSlot(idx);
        }}
        className={`relative rounded-xl border transition-all cursor-pointer select-none overflow-hidden min-h-[124px] sm:min-h-[160px] flex flex-col justify-between p-1.5 sm:p-2 ${
          isDragOver
            ? 'border-[#35C99A] bg-[#35C99A]/15 scale-[1.02]'
            : isSelected
              ? 'border-[#E8C477] bg-[#1F3047] shadow-[0_0_0_1px_rgba(232,196,119,0.5)]'
              : entry
                ? 'border-white/15 bg-[#192638] hover:border-[#42CBE8]/60'
                : 'border-dashed border-white/15 bg-[#0F1928]/80 hover:border-[#42CBE8]/50'
        }`}
      >
        {/* Top Rarity Hairline Accent */}
        {entry && (
          <div className={`absolute top-0 left-0 right-0 h-[2px] ${RARITY_ACCENT_BAR[entry.char.rarity]}`} />
        )}

        {/* Top Row: Slot label + Remove */}
        <div className="flex items-center justify-between gap-1 z-10">
          <span
            className={`text-[10px] font-mono font-bold leading-none ${
              isFront ? 'text-[#42CBE8]' : 'text-[#E8C477]'
            }`}
          >
            {slotMeta.shortLabel}
          </span>
          {entry ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                soundFx.tap();
                const res = placeRiderInFormation(formationSlots, idx, null);
                applyFormation(res.nextSlots);
              }}
              aria-label={`Remove ${entry.char.name}`}
              className="w-6 h-6 rounded-md bg-black/30 hover:bg-rose-600/80 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition"
            >
              <X className="w-3 h-3" />
            </button>
          ) : (
            <span className="text-[9.5px] font-mono text-slate-500">
              {isFront ? 'DEF+' : 'ATK+'}
            </span>
          )}
        </div>

        {entry ? (
          <>
            {/* Center Stage: Large crisp pixel-art idle sprite */}
            <div className="flex-1 flex items-center justify-center my-0.5 relative overflow-hidden">
              <div className="absolute bottom-1 w-12 sm:w-16 h-2 rounded-full bg-black/45 blur-[2px]" />
              <div className="relative z-10 max-w-full flex items-center justify-center">
                <PixelSprite
                  character={entry.char}
                  mode="FULL_BODY"
                  anim="IDLE"
                  size={60}
                  formMode={entry.formMode}
                  customImageUrl={entry.prog.customFullBodyImage}
                  className="sm:scale-[1.22] origin-bottom"
                />
              </div>
            </div>

            {/* Footer: Name, Level, Role icon, Element icon */}
            <div className="space-y-1 z-10 min-w-0">
              <div className="text-[11px] sm:text-xs font-bold text-white truncate text-center leading-tight">
                {getDisplayRiderName(entry.char, entry.formMode)}
              </div>
              <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                <div className="flex items-center gap-1 min-w-0">
                  <RoleIcon role={entry.char.role} size={13} glow={false} />
                  <ElementIcon element={entry.char.element} size={13} glow={false} />
                </div>
                <span className="text-slate-300 tabular-nums shrink-0">
                  Lv.{entry.prog.level}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-1.5 text-slate-500 py-2">
            <div className="w-11 h-11 rounded-full border border-dashed border-white/15 bg-[#0B1220]/70 flex items-center justify-center">
              <Plus className="w-5 h-5 text-slate-400" />
            </div>
            <span className="text-[10.5px] font-medium text-slate-400">
              {activeCount >= MAX_ACTIVE_RIDERS ? 'Swap' : 'Assign'}
            </span>
          </div>
        )}
      </div>
    );
  };

  const renderRiderCard = (char: (typeof CHARACTERS)[number], compactHorizontal = false) => {
    const prog = save.heroes[char.id];
    const inSlotIdx = formationSlots.indexOf(char.id);
    const conflictId = getConflictingTeamHeroId(char.id);
    const hasConflictInTeam = Boolean(conflictId && formationSlots.includes(conflictId));
    const rc = RARITY_COLORS[char.rarity];

    return (
      <button
        key={char.id}
        type="button"
        draggable
        onDragStart={(e) => {
          setDragCharId(char.id);
          e.dataTransfer.setData('text/plain', char.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDragCharId(null);
          setDragOverTarget(null);
        }}
        onClick={() => assignHeroToSlot(char.id, selectedSlot, mobileSheetOpen)}
        className={`relative rounded-xl border text-left transition cursor-pointer overflow-hidden flex flex-col justify-between p-2 active:scale-[0.98] ${
          compactHorizontal ? 'w-[106px] shrink-0 snap-start' : 'w-full'
        } ${
          inSlotIdx !== -1
            ? 'bg-[#1F3145] border-[#35C99A]/80 shadow-[0_0_0_1px_rgba(53,201,154,0.35)]'
            : 'bg-[#192638] border-white/10 hover:border-[#42CBE8]/60'
        }`}
      >
        <div className={`absolute top-0 left-0 right-0 h-[2px] ${RARITY_ACCENT_BAR[char.rarity]}`} />

        {/* Top row: Rarity & Deployed slot / Level */}
        <div className="w-full flex items-center justify-between gap-1 text-[9.5px] font-mono">
          <span className={`font-bold ${char.isLimited ? 'text-[#42CBE8]' : rc.text}`}>
            {char.rarity === 'SECRET' ? 'SEC' : char.rarity}
          </span>
          {inSlotIdx !== -1 ? (
            <span className="font-bold text-[#35C99A] inline-flex items-center gap-0.5">
              <Check className="w-2.5 h-2.5" />
              {FORMATION_SLOT_META[ALL_FORMATION_SLOTS[inSlotIdx]].shortLabel}
            </span>
          ) : hasConflictInTeam ? (
            <span className="text-[#E8C477] font-bold">SWAP</span>
          ) : (
            <span className="tabular-nums text-slate-400">Lv.{prog.level}</span>
          )}
        </div>

        {/* Artwork-first Sprite */}
        <div className="flex items-center justify-center my-1 min-h-[58px]">
          <PixelSprite
            character={char}
            mode="FULL_BODY"
            anim="IDLE"
            size={56}
            formMode={prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE'}
            customImageUrl={prog.customFullBodyImage}
          />
        </div>

        {/* Compact Identity */}
        <div className="w-full space-y-0.5 min-w-0">
          <div className="text-[11px] font-bold text-white truncate text-center leading-tight">
            {char.name}
          </div>
          <div className="flex items-center justify-center gap-1.5">
            <RoleIcon role={char.role} size={13} glow={false} />
            <ElementIcon element={char.element} size={13} glow={false} />
          </div>
        </div>
      </button>
    );
  };

  const renderFilters = () => (
    <div className="space-y-2">
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
        {ROLE_FILTERS.map((rf) => {
          const active = roleFilter === rf.id;
          return (
            <button
              key={rf.id}
              type="button"
              onClick={() => {
                soundFx.tap();
                setRoleFilter(rf.id);
              }}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#E8C477] border-[#E8C477] text-[#0B1220]'
                  : 'bg-[#0F1928] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              {rf.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <select
          aria-label="Filter by element"
          value={elementFilter}
          onChange={(e) => setElementFilter(e.target.value as 'ALL' | ElementType)}
          className="min-h-[36px] rounded-lg bg-[#0F1928] border border-white/10 px-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#42CBE8]"
        >
          <option value="ALL">All Elements</option>
          {ELEMENTS.map((el) => (
            <option key={el} value={el}>
              {el}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by rarity"
          value={rarityFilter}
          onChange={(e) => setRarityFilter(e.target.value as 'ALL' | Rarity)}
          className="min-h-[36px] rounded-lg bg-[#0F1928] border border-white/10 px-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#42CBE8]"
        >
          <option value="ALL">All Rarities</option>
          {RARITIES.map((rar) => (
            <option key={rar} value={rar}>
              {rar}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const selectedSlotMeta = FORMATION_SLOT_META[ALL_FORMATION_SLOTS[selectedSlot]];
  const enterCombatDisabled = activeCount === 0 || (isTutorialTeam && !isTutorialTeamReady);

  return (
    <div className="w-full max-w-[1440px] mx-auto px-2.5 sm:px-4 pt-2 pb-20 lg:pb-6 space-y-3 text-slate-100">
      {/* Tutorial Banner */}
      {isTutorialTeam && (
        <section
          className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
            isTutorialTeamReady
              ? 'bg-[#102E2B] border-[#35C99A]'
              : 'bg-[#2B2214] border-[#E8C477]'
          }`}
        >
          <div className="min-w-0">
            <div
              className="text-xs sm:text-sm font-bold"
              style={{ fontFamily: 'var(--font-display)', color: isTutorialTeamReady ? '#35C99A' : '#E8C477' }}
            >
              {isTutorialTeamReady
                ? `SQUAD READY (${activeCount}/${MAX_ACTIVE_RIDERS})`
                : `BUILD SQUAD (${activeCount}/${requiredTeamCount}+)`}
            </div>
            <p className="text-xs text-slate-200 mt-0.5">
              {isTutorialTeamReady
                ? 'Press Enter Combat when ready to deploy your Riders.'
                : `Tap Riders to deploy into ${selectedSlotMeta.label}.`}
            </p>
          </div>
          <span className="font-mono text-sm font-bold tabular-nums text-white shrink-0">
            {activeCount}/{MAX_ACTIVE_RIDERS}
          </span>
        </section>
      )}

      {/* Main Responsive Split: Desktop 2-col, Tablet & Mobile stacked */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(340px,0.75fr)] gap-3 items-start">
        {/* LEFT COLUMN: BATTLEFIELD FORMATION + QUEUES + DETAILS */}
        <div className="space-y-3 min-w-0">
          {/* Header & Squad Metrics */}
          <section className="rounded-2xl bg-[#192638] border border-white/10 p-3 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <h1
                  className="text-base sm:text-xl font-bold text-[#E8C477] leading-tight truncate"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  TEAM FORMATION
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-300 mt-0.5 font-mono tabular-nums">
                  <span>
                    PWR <strong className="text-white">{teamPower.toLocaleString()}</strong>
                  </span>
                  <span>
                    SPD <strong className="text-[#42CBE8]">{teamAvgSpd}</strong>
                  </span>
                  <span className={activeCount === MAX_ACTIVE_RIDERS ? 'text-[#35C99A]' : 'text-slate-300'}>
                    {activeCount}/{MAX_ACTIVE_RIDERS} Deployed
                  </span>
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={unlockedChars.length === 0}
                  onClick={handleAutoBestTeam}
                  className="min-h-[40px] px-3 rounded-xl bg-[#0F1928] hover:bg-[#22344D] border border-white/10 text-xs font-semibold text-[#E8C477] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Auto</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundFx.tap();
                    setShowDetails((v) => !v);
                  }}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition ${
                    showDetails
                      ? 'bg-[#42CBE8]/15 border-[#42CBE8] text-[#42CBE8]'
                      : 'bg-[#0F1928] hover:bg-[#22344D] border-white/10 text-slate-200'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Details</span>
                  {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {/* Desktop Enter Combat CTA */}
                <button
                  type="button"
                  disabled={enterCombatDisabled}
                  onClick={() => {
                    if (enterCombatDisabled) return;
                    soundFx.tap();
                    onStartBattle();
                  }}
                  className="hidden lg:inline-flex min-h-[40px] px-4 rounded-xl bg-[#E8C477] hover:bg-[#F2D391] disabled:bg-slate-700 disabled:text-slate-400 text-[#0B1220] text-xs font-bold items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 transition active:scale-[0.98]"
                >
                  <Swords className="w-4 h-4" />
                  <span>Enter Combat</span>
                </button>
              </div>
            </div>

            {teamNotice && (
              <div className="rounded-lg bg-[#123244] border border-[#42CBE8]/45 px-3 py-1.5 text-xs text-[#E0F7FF]">
                {teamNotice}
              </div>
            )}

            {/* 6-Position Battlefield Grid (Back Row 3 + Front Row 3, Max 4 Active) */}
            <div className="rounded-xl bg-[#0B1220] border border-white/10 p-2.5 sm:p-3 space-y-2.5">
              {/* BACK ROW */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverTarget('ROW_BACK');
                }}
                onDragLeave={() => {
                  if (dragOverTarget === 'ROW_BACK') setDragOverTarget(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const droppedId = e.dataTransfer.getData('text/plain') || dragCharId;
                  setDragOverTarget(null);
                  setDragCharId(null);
                  if (droppedId && CHARACTER_MAP[droppedId]) {
                    handleDropOnRow(droppedId, 'BACK');
                  }
                }}
                className={`rounded-xl p-1.5 -m-1.5 transition ${
                  dragOverTarget === 'ROW_BACK' ? 'bg-[#E8C477]/10 ring-1 ring-[#E8C477]/50' : ''
                }`}
              >
                <div className="flex items-center justify-between px-1 mb-1.5 text-[10.5px] font-mono">
                  <span className="font-bold text-[#E8C477] tracking-wide">
                    BACK ROW · ATK +{DEFAULT_COMBAT_CONFIG.formation.backRowAtkBonusPct}%
                  </span>
                  <span className="text-slate-400 tabular-nums">{backCount}/3</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {backIndices.map((idx) => renderFormationSlotCard(idx))}
                </div>
              </div>

              {/* Subtle Battlefield Divider */}
              <div className="flex items-center gap-2 px-1">
                <div className="h-px flex-1 bg-white/10" />
                <span className="text-[9.5px] font-mono uppercase tracking-widest text-slate-500">
                  Max {MAX_ACTIVE_RIDERS} Active
                </span>
                <div className="h-px flex-1 bg-white/10" />
              </div>

              {/* FRONT ROW */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverTarget('ROW_FRONT');
                }}
                onDragLeave={() => {
                  if (dragOverTarget === 'ROW_FRONT') setDragOverTarget(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const droppedId = e.dataTransfer.getData('text/plain') || dragCharId;
                  setDragOverTarget(null);
                  setDragCharId(null);
                  if (droppedId && CHARACTER_MAP[droppedId]) {
                    handleDropOnRow(droppedId, 'FRONT');
                  }
                }}
                className={`rounded-xl p-1.5 -m-1.5 transition ${
                  dragOverTarget === 'ROW_FRONT' ? 'bg-[#42CBE8]/10 ring-1 ring-[#42CBE8]/50' : ''
                }`}
              >
                <div className="flex items-center justify-between px-1 mb-1.5 text-[10.5px] font-mono">
                  <span className="font-bold text-[#42CBE8] tracking-wide">
                    FRONT ROW · DEF +{DEFAULT_COMBAT_CONFIG.formation.frontRowDefBonusPct}%
                  </span>
                  <span className="text-slate-400 tabular-nums">{frontCount}/3</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {frontIndices.map((idx) => renderFormationSlotCard(idx))}
                </div>
              </div>
            </div>

            {/* Compact Dual Skill Queue Launchers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  soundFx.tap();
                  setQueueModalMode('NORMAL');
                }}
                className="min-h-[56px] rounded-xl bg-[#0F1928] hover:bg-[#15243A] border border-white/10 hover:border-[#42CBE8]/55 px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#10283A] border border-[#42CBE8]/40 flex items-center justify-center shrink-0">
                    <ListOrdered className="w-4 h-4 text-[#42CBE8]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white leading-tight">Normal Queue</div>
                    <div className="text-[10.5px] text-slate-400 truncate mt-0.5">
                      {(normalPreset?.entries ?? []).length === 0
                        ? 'Auto priority fallback'
                        : normalPreset!.entries
                            .map((e) => CHARACTER_MAP[e.riderId]?.name ?? e.riderId)
                            .join(' → ')}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-[#42CBE8] tabular-nums shrink-0">
                  {normalPreset?.entries.length ?? 0}/{MAX_NORMAL_QUEUE_SLOTS}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFx.tap();
                  setQueueModalMode('REPEAT');
                }}
                className="min-h-[56px] rounded-xl bg-[#0F1928] hover:bg-[#15243A] border border-white/10 hover:border-[#E8C477]/55 px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#2A2216] border border-[#E8C477]/40 flex items-center justify-center shrink-0">
                    <Repeat className="w-4 h-4 text-[#E8C477]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white leading-tight">Repeat Queue</div>
                    <div className="text-[10.5px] text-slate-400 truncate mt-0.5">
                      {(repeatPreset?.entries ?? []).length === 0
                        ? 'Auto multi-wave fallback'
                        : `${repeatPreset!.entries.length} queued skills`}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-[#E8C477] tabular-nums shrink-0">
                  {repeatPreset?.entries.length ?? 0}/{MAX_REPEAT_QUEUE_SLOTS}
                </span>
              </button>
            </div>
          </section>

          {/* Expandable Squad Details, Turn Order & Presets Panel */}
          {showDetails && (
            <section className="rounded-2xl bg-[#192638] border border-white/10 p-3 sm:p-4 space-y-3.5">
              {/* Control Mode + Quick Layouts + Clear */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(['AUTO', 'HYBRID', 'MANUAL'] as BattleControlMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        soundFx.tap();
                        applyCombatSettings({ ...combatSettings, controlMode: m });
                      }}
                      className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                        combatSettings.controlMode === m
                          ? 'bg-[#35C99A]/20 border-[#35C99A] text-[#35C99A]'
                          : 'bg-[#0F1928] border-white/10 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { f: 2, label: '2F / 2B' },
                    { f: 3, label: '3F / 1B' },
                    { f: 1, label: '1F / 3B' },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => applyPresetLayout(opt.f)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#0F1928] hover:bg-white/10 border border-white/10 text-[11px] font-mono text-slate-200 cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.tap();
                      applyFormation(createEmptyFormationSlots());
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-400/35 text-[11px] font-semibold text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Clear
                  </button>
                </div>
              </div>

              {/* Turn Order */}
              <div className="rounded-xl bg-[#0F1928] border border-white/10 px-3 py-2 text-xs font-mono flex flex-wrap items-center gap-1.5">
                <span className="text-[#42CBE8] font-bold mr-1">TURN ORDER:</span>
                {turnOrderPreview.length === 0 ? (
                  <span className="text-slate-500">Deploy Riders to preview</span>
                ) : (
                  turnOrderPreview.map((e, i) => (
                    <span key={e.char.id} className="text-slate-200">
                      {i + 1}. {e.char.name} ({e.baseStats.spd})
                      {i < turnOrderPreview.length - 1 ? ' →' : ''}
                    </span>
                  ))
                )}
              </div>

              {/* Detailed Stats Table */}
              {activeEntries.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0B1220]">
                  <table className="w-full text-[11px] font-mono tabular-nums text-left">
                    <thead className="bg-[#0F1928] text-slate-300 border-b border-white/10">
                      <tr>
                        <th className="px-3 py-2">Rider</th>
                        <th className="px-2 py-2">Pos</th>
                        <th className="px-2 py-2">HP</th>
                        <th className="px-2 py-2">ATK</th>
                        <th className="px-2 py-2">DEF</th>
                        <th className="px-2 py-2">SPD</th>
                        <th className="px-2 py-2">EN</th>
                        <th className="px-2 py-2">CD</th>
                        <th className="px-2 py-2">ULT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeEntries.map((e) => (
                        <tr key={e.char.id} className="border-b border-white/5 last:border-0 text-slate-200">
                          <td className="px-3 py-2 font-sans font-semibold text-white whitespace-nowrap">
                            {e.char.name}
                          </td>
                          <td className={`px-2 py-2 font-bold ${e.row === 'FRONT' ? 'text-[#42CBE8]' : 'text-[#E8C477]'}`}>
                            {e.slotMeta.shortLabel}
                          </td>
                          <td className="px-2 py-2 text-[#35C99A]">{e.stats.hp}</td>
                          <td className="px-2 py-2 text-white">
                            {e.stats.atk}
                            {e.rowBonus.atkBonusPct > 0 && (
                              <span className="text-[#E8C477] text-[9.5px] ml-0.5">+{e.rowBonus.atkBonusPct}%</span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-white">
                            {e.stats.def}
                            {e.rowBonus.defBonusPct > 0 && (
                              <span className="text-[#42CBE8] text-[9.5px] ml-0.5">+{e.rowBonus.defBonusPct}%</span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-slate-300">{e.stats.spd}</td>
                          <td className="px-2 py-2 text-[#42CBE8]">{e.startEnergy}</td>
                          <td className="px-2 py-2 text-slate-300">{e.activeCd}T/{e.globalCd}G</td>
                          <td className="px-2 py-2 text-[#E8C477]">{e.ultCd}T</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Squad Presets */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-slate-300">Saved Squad Presets</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Preset name..."
                    className="min-h-[38px] rounded-lg bg-[#0F1928] border border-white/15 px-2.5 text-xs text-white w-36 sm:w-44 focus:outline-none focus:border-[#E8C477]"
                  />
                  <button
                    type="button"
                    onClick={handleSavePreset}
                    className="min-h-[38px] px-3 rounded-lg bg-[#42CBE8] hover:bg-[#5AD4EE] text-[#0B1220] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" /> Save
                  </button>
                </div>
                {presets.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {presets.map((p) => (
                      <div
                        key={p.id}
                        className="inline-flex items-center rounded-lg border border-white/15 bg-[#0F1928] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadPreset(p)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white cursor-pointer"
                        >
                          {p.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePreset(p.id)}
                          aria-label={`Delete preset ${p.name}`}
                          className="px-2 py-1.5 text-rose-300 hover:bg-rose-900/50 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* TABLET: Horizontally scrollable Rider strip */}
        <section className="hidden md:block lg:hidden rounded-2xl bg-[#192638] border border-white/10 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-[#E8C477] inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#42CBE8]" />
              <span>Assign to {selectedSlotMeta.label}</span>
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              {filteredChars.length}/{unlockedChars.length} Riders
            </span>
          </div>
          {renderFilters()}
          {filteredChars.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              No Riders match the selected filters.
            </div>
          ) : (
            <div className="flex overflow-x-auto snap-x gap-2 pb-1 no-scrollbar">
              {filteredChars.map((c) => renderRiderCard(c, true))}
            </div>
          )}
        </section>

        {/* DESKTOP: Sticky Right-Hand Rider Selection Grid */}
        <section className="hidden lg:flex lg:flex-col rounded-2xl bg-[#192638] border border-white/10 p-3.5 space-y-2.5 lg:sticky lg:top-3 lg:max-h-[calc(100vh-88px)]">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <h2 className="text-xs font-bold text-[#E8C477] inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#42CBE8]" />
              <span>Assign to {selectedSlotMeta.label}</span>
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              {filteredChars.length}/{unlockedChars.length}
            </span>
          </div>
          <div className="shrink-0">{renderFilters()}</div>
          <div className="flex-1 overflow-y-auto pr-0.5">
            {unlockedChars.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No unlocked Riders yet — visit <strong className="text-[#E8C477]">Summon</strong>.
              </div>
            ) : filteredChars.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No Riders match these filters.
              </div>
            ) : (
              <div className="grid grid-cols-2 xl:grid-cols-3 gap-2">
                {filteredChars.map((c) => renderRiderCard(c, false))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* MOBILE / TABLET STICKY BOTTOM ACTION BAR */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0B1220]/95 backdrop-blur-md border-t border-white/10 px-3 py-2 pb-safe flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            soundFx.tap();
            setMobileSheetOpen(true);
          }}
          className="md:hidden min-h-[46px] px-3.5 rounded-xl bg-[#192638] hover:bg-[#22344D] border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <UserPlus className="w-4 h-4 text-[#42CBE8]" />
          <span>Riders</span>
        </button>

        <div className="hidden md:flex flex-col leading-tight min-w-0 mr-auto pl-1">
          <span className="text-[10px] font-mono text-slate-400">
            SQUAD {activeCount}/{MAX_ACTIVE_RIDERS}
          </span>
          <span className="text-sm font-mono font-bold text-[#E8C477] tabular-nums">
            PWR {teamPower.toLocaleString()}
          </span>
        </div>

        <button
          type="button"
          disabled={enterCombatDisabled}
          onClick={() => {
            if (enterCombatDisabled) return;
            soundFx.tap();
            onStartBattle();
          }}
          className="flex-1 md:flex-initial md:min-w-[200px] min-h-[46px] px-5 rounded-xl bg-[#E8C477] hover:bg-[#F2D391] disabled:bg-slate-700 disabled:text-slate-400 text-[#0B1220] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition active:scale-[0.98]"
        >
          <Swords className="w-4 h-4" />
          <span>
            {isTutorialTeam && !isTutorialTeamReady
              ? `Fill Team (${activeCount}/${requiredTeamCount})`
              : 'Enter Combat'}
          </span>
        </button>
      </div>

      {/* MOBILE BOTTOM-SHEET RIDER PICKER */}
      {mobileSheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-[90] bg-[#040812]/80 backdrop-blur-sm flex items-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileSheetOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Select Rider"
            className="w-full max-h-[82vh] rounded-t-2xl bg-[#0B1220] border-t border-white/15 flex flex-col overflow-hidden pb-safe"
          >
            <div className="pt-2 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1 rounded-full bg-white/20" />
            </div>
            <div className="px-4 py-2 bg-[#192638] border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#E8C477]">
                  Assign to {selectedSlotMeta.label}
                </div>
                <div className="text-[11px] font-mono text-slate-300">
                  {selectedSlotMeta.row === 'FRONT'
                    ? `Front Row · DEF +${DEFAULT_COMBAT_CONFIG.formation.frontRowDefBonusPct}%`
                    : `Back Row · ATK +${DEFAULT_COMBAT_CONFIG.formation.backRowAtkBonusPct}%`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Close rider picker"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0F1928] border border-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-200" />
              </button>
            </div>
            <div className="p-3 bg-[#192638]/50 border-b border-white/10 shrink-0">
              {renderFilters()}
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {unlockedChars.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No unlocked Riders yet — visit <strong className="text-[#E8C477]">Summon</strong>.
                </div>
              ) : filteredChars.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No Riders match these filters.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {filteredChars.map((c) => renderRiderCard(c, false))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DUAL SKILL QUEUE EDITOR MODAL */}
      {queueModalMode && (
        <SkillQueueModal
          isOpen={Boolean(queueModalMode)}
          modeScope="GLOBAL"
          defaultQueueMode={queueModalMode}
          teamIds={deriveTeamIdsFromFormation(formationSlots)}
          combatSettings={combatSettings}
          onSave={applyCombatSettings}
          onClose={() => setQueueModalMode(null)}
        />
      )}
    </div>
  );
};
