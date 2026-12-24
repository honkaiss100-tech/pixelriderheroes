import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Heart,
  Info,
  ListOrdered,
  Repeat,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { CHARACTER_MAP } from '../data/characters';
import {
  BattleControlMode,
  CharacterDefinition,
  CombatSettingsState,
  SkillDefinition,
  SkillQueueEntry,
  SkillQueueMode,
  SkillQueuePreset,
  SkillQueueScope,
  SkillQueueSlot,
} from '../types/game';
import {
  addSkillQueueEntry,
  buildDefaultSkillQueueForTeam,
  getCanonicalActiveCooldown,
  getCanonicalGlobalCooldown,
  getMaxSlotsForQueueMode,
  MAX_NORMAL_QUEUE_SLOTS,
  MAX_REPEAT_QUEUE_SLOTS,
  normalizeCombatSettings,
  normalizeQueuePriorities,
  removeSkillQueueEntry,
  reorderSkillQueueEntry,
} from '../combat';
import { soundFx } from '../utils/soundFx';
import { PixelSprite } from './PixelSprite';
import { ElementIcon } from './ElementBadge';
import { RoleIcon } from './RoleBadge';

interface SkillQueueModalProps {
  isOpen: boolean;
  modeScope: SkillQueueScope;
  defaultQueueMode?: SkillQueueMode;
  teamIds: (string | null)[];
  combatSettings?: CombatSettingsState;
  onSave: (next: CombatSettingsState) => void;
  onClose: () => void;
}

const CONTROL_MODES: Array<{ id: BattleControlMode; label: string; desc: string }> = [
  { id: 'AUTO', label: 'AUTO', desc: 'Queue loops automatically' },
  { id: 'HYBRID', label: 'HYBRID', desc: 'Auto + Manual override' },
  { id: 'MANUAL', label: 'MANUAL', desc: 'Full manual control' },
];

function getSkillVisual(skill: SkillDefinition | null | undefined, slot: SkillQueueSlot) {
  if (slot === 'GUARD') {
    return { Icon: Shield, accent: '#35C99A', bg: 'bg-[#102E2B]', border: 'border-[#35C99A]/45', tag: 'GUARD' };
  }
  if (slot === 'BASIC') {
    return { Icon: Swords, accent: '#94A3B8', bg: 'bg-[#162235]', border: 'border-slate-500/40', tag: 'BASIC' };
  }
  if (slot === 'ULTIMATE') {
    return { Icon: Sparkles, accent: '#E8C477', bg: 'bg-[#2B2214]', border: 'border-[#E8C477]/55', tag: 'ULT' };
  }
  const target = skill?.target;
  if (target === 'TEAM_HEAL' || skill?.teamHealPct) {
    return { Icon: Heart, accent: '#35C99A', bg: 'bg-[#102C2A]', border: 'border-[#35C99A]/50', tag: 'HEAL' };
  }
  if (target === 'SELF_SHIELD' || target === 'TEAM_DEF_BUFF' || skill?.teamShieldPct) {
    return { Icon: Shield, accent: '#42CBE8', bg: 'bg-[#10283A]', border: 'border-[#42CBE8]/50', tag: 'SHLD' };
  }
  if (target === 'TEAM_ATK_BUFF') {
    return { Icon: Zap, accent: '#E8C477', bg: 'bg-[#2A2216]', border: 'border-[#E8C477]/50', tag: 'BUFF' };
  }
  if (target === 'ALL_ENEMIES') {
    return { Icon: Sparkles, accent: '#42CBE8', bg: 'bg-[#12263C]', border: 'border-[#42CBE8]/50', tag: 'AOE' };
  }
  return { Icon: Swords, accent: '#42CBE8', bg: 'bg-[#14253B]', border: 'border-[#42CBE8]/45', tag: 'ATK' };
}

function resolveSkillObject(rider: CharacterDefinition | undefined, slot: SkillQueueSlot): SkillDefinition | null {
  if (!rider) return null;
  if (slot === 'ACTIVE') return rider.activeSkill;
  if (slot === 'ULTIMATE') return rider.ultimateSkill;
  if (slot === 'BASIC') return rider.basicSkill;
  return null;
}

export const SkillQueueModal: React.FC<SkillQueueModalProps> = ({
  isOpen,
  modeScope,
  defaultQueueMode = 'NORMAL',
  teamIds,
  combatSettings,
  onSave,
  onClose,
}) => {
  const initialSettings = useMemo(
    () => normalizeCombatSettings(combatSettings, teamIds, CHARACTER_MAP),
    [combatSettings, teamIds]
  );

  const [draft, setDraft] = useState<CombatSettingsState>(initialSettings);
  const [queueMode, setQueueMode] = useState<SkillQueueMode>(defaultQueueMode);
  const [selectedNormalPresetId, setSelectedNormalPresetId] = useState<string>(
    initialSettings.modePresetMap[modeScope] || initialSettings.activePresetId
  );
  const [selectedRepeatPresetId, setSelectedRepeatPresetId] = useState<string>(
    initialSettings.repeatModePresetMap?.[modeScope] ||
      initialSettings.activeRepeatPresetId ||
      initialSettings.repeatPresets?.[0]?.id ||
      'repeat-global-default'
  );
  const [focusedEntryId, setFocusedEntryId] = useState<string | null>(null);
  const [inspectedSkillKey, setInspectedSkillKey] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const synced = normalizeCombatSettings(combatSettings, teamIds, CHARACTER_MAP);
    setDraft(synced);
    setQueueMode(defaultQueueMode);
    setSelectedNormalPresetId(synced.modePresetMap[modeScope] || synced.activePresetId);
    setSelectedRepeatPresetId(
      synced.repeatModePresetMap?.[modeScope] ||
        synced.activeRepeatPresetId ||
        synced.repeatPresets?.[0]?.id ||
        'repeat-global-default'
    );
    setFocusedEntryId(null);
    setDragIndex(null);
    setDragOverIndex(null);
    setNotice(null);
  }, [isOpen, defaultQueueMode, modeScope]);

  if (!isOpen) return null;

  const isRepeat = queueMode === 'REPEAT';
  const maxSlots = getMaxSlotsForQueueMode(queueMode);
  const currentPresetList = isRepeat ? (draft.repeatPresets ?? []) : draft.presets;
  const selectedPresetId = isRepeat ? selectedRepeatPresetId : selectedNormalPresetId;
  const activePreset =
    currentPresetList.find((p) => p.id === selectedPresetId) ?? currentPresetList[0];

  const deployedTeamSet = new Set(teamIds.filter((id): id is string => Boolean(id)));
  const teamRiders = teamIds
    .map((id) => (id ? CHARACTER_MAP[id] : null))
    .filter((c): c is CharacterDefinition => Boolean(c));

  const entries = activePreset?.entries ?? [];
  const canAddMore = entries.length < maxSlots;

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 2400);
  };

  const mutateActivePreset = (updater: (preset: SkillQueuePreset) => SkillQueuePreset) => {
    if (!activePreset) return;
    setDraft((prev) => {
      if (isRepeat) {
        return {
          ...prev,
          repeatPresets: (prev.repeatPresets ?? []).map((p) =>
            p.id === activePreset.id
              ? { ...updater(p), queueMode: 'REPEAT', updatedAt: Date.now() }
              : p
          ),
        };
      }
      return {
        ...prev,
        presets: prev.presets.map((p) =>
          p.id === activePreset.id
            ? { ...updater(p), queueMode: 'NORMAL', updatedAt: Date.now() }
            : p
        ),
      };
    });
  };

  const handleTapSkillToAdd = (rider: CharacterDefinition) => {
    if (!activePreset) return;
    if (entries.length >= maxSlots) {
      soundFx.tap();
      flashNotice(`Queue full (${maxSlots}/${maxSlots}). Tap a slot to remove one first.`);
      return;
    }
    const slot = 'ACTIVE' as const;
    const skillObj = rider.activeSkill;
    const isHeal = skillObj.target === 'TEAM_HEAL' || Boolean(skillObj.teamHealPct);
    const isSelf = skillObj.target === 'SELF_SHIELD';
    const entry: Omit<SkillQueueEntry, 'priority'> = {
      id: `${isRepeat ? 'rq' : 'q'}-${rider.id}-act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      riderId: rider.id,
      skillSlot: slot,
      skillId: `${rider.id}:ACTIVE`,
      skillName: skillObj.name,
      targetingPolicy: isHeal ? 'LOWEST_HP_ALLY' : isSelf ? 'SELF' : 'AUTO',
      requiredEnergy: 0,
      cooldownRequired: getCanonicalActiveCooldown(rider, skillObj),
      condition: isHeal ? 'ALLY_HP_BELOW_60' : 'ALWAYS',
      enabled: true,
    };
    soundFx.tap();
    mutateActivePreset((p) => ({
      ...p,
      entries: addSkillQueueEntry(p.entries, entry, maxSlots),
    }));
    setFocusedEntryId(entry.id);
    setInspectedSkillKey(`${rider.id}:ACTIVE`);
  };

  const handleRemoveEntry = (entryId: string) => {
    soundFx.tap();
    mutateActivePreset((p) => ({
      ...p,
      entries: removeSkillQueueEntry(p.entries, entryId),
    }));
    if (focusedEntryId === entryId) setFocusedEntryId(null);
  };

  const handleMoveEntry = (entryId: string, dir: 'LEFT' | 'RIGHT') => {
    soundFx.tap();
    mutateActivePreset((p) => ({
      ...p,
      entries: reorderSkillQueueEntry(p.entries, entryId, dir === 'LEFT' ? 'UP' : 'DOWN'),
    }));
  };

  const handleDropReorder = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= entries.length || toIdx >= entries.length) {
      return;
    }
    soundFx.tap();
    mutateActivePreset((p) => {
      const ordered = normalizeQueuePriorities(p.entries);
      const [moved] = ordered.splice(fromIdx, 1);
      ordered.splice(toIdx, 0, moved);
      return {
        ...p,
        entries: ordered.map((e, i) => ({ ...e, priority: i + 1 })),
      };
    });
  };

  const handleClearQueue = () => {
    soundFx.tap();
    mutateActivePreset((p) => ({ ...p, entries: [] }));
    setFocusedEntryId(null);
    flashNotice(`Cleared ${isRepeat ? 'Repeat' : 'Normal'} Queue.`);
  };

  const handleResetDefault = () => {
    soundFx.tap();
    mutateActivePreset((p) => ({
      ...p,
      teamIds: [...teamIds],
      entries: buildDefaultSkillQueueForTeam(teamIds, CHARACTER_MAP, queueMode),
    }));
    flashNotice(`Loaded recommended ${isRepeat ? 'Repeat' : 'Normal'} rotation.`);
  };

  const handleCreatePreset = () => {
    soundFx.tap();
    const prefix = isRepeat ? 'repeat' : 'preset';
    const id = `${prefix}-${modeScope.toLowerCase()}-${Date.now().toString(36)}`;
    const name =
      newPresetName.trim() ||
      `${isRepeat ? 'REPEAT' : 'NORMAL'} ${currentPresetList.length + 1}`;
    const preset: SkillQueuePreset = {
      id,
      name: name.toUpperCase(),
      modeScope,
      queueMode,
      teamIds: [...teamIds],
      entries: buildDefaultSkillQueueForTeam(teamIds, CHARACTER_MAP, queueMode),
      controlMode: draft.controlMode,
      updatedAt: Date.now(),
    };
    if (isRepeat) {
      setDraft((prev) => ({
        ...prev,
        activeRepeatPresetId: id,
        repeatModePresetMap: { ...(prev.repeatModePresetMap || {}), [modeScope]: id },
        repeatPresets: [...(prev.repeatPresets ?? []), preset],
      }));
      setSelectedRepeatPresetId(id);
    } else {
      setDraft((prev) => ({
        ...prev,
        activePresetId: id,
        modePresetMap: { ...prev.modePresetMap, [modeScope]: id },
        presets: [...prev.presets, preset],
      }));
      setSelectedNormalPresetId(id);
    }
    setNewPresetName('');
    flashNotice(`Saved preset "${preset.name}".`);
  };

  const handleDeletePreset = () => {
    if (!activePreset || currentPresetList.length <= 1) return;
    soundFx.tap();
    const remaining = currentPresetList.filter((p) => p.id !== activePreset.id);
    if (isRepeat) {
      setDraft((prev) => ({
        ...prev,
        activeRepeatPresetId: remaining[0].id,
        repeatPresets: remaining,
      }));
      setSelectedRepeatPresetId(remaining[0].id);
    } else {
      setDraft((prev) => ({
        ...prev,
        activePresetId: remaining[0].id,
        presets: remaining,
      }));
      setSelectedNormalPresetId(remaining[0].id);
    }
  };

  const handleSaveAndApply = () => {
    soundFx.tap();
    const normalId = draft.presets.some((p) => p.id === selectedNormalPresetId)
      ? selectedNormalPresetId
      : draft.presets[0].id;
    const repeatList = draft.repeatPresets ?? [];
    const repeatId = repeatList.some((p) => p.id === selectedRepeatPresetId)
      ? selectedRepeatPresetId
      : repeatList[0]?.id;
    onSave({
      ...draft,
      activePresetId: normalId,
      modePresetMap: { ...draft.modePresetMap, [modeScope]: normalId },
      activeRepeatPresetId: repeatId,
      repeatModePresetMap: repeatId
        ? { ...(draft.repeatModePresetMap || {}), [modeScope]: repeatId }
        : draft.repeatModePresetMap,
    });
    onClose();
  };

  const normalCount =
    (draft.presets.find((p) => p.id === selectedNormalPresetId) ?? draft.presets[0])?.entries.length ?? 0;
  const repeatCount =
    ((draft.repeatPresets ?? []).find((p) => p.id === selectedRepeatPresetId) ?? draft.repeatPresets?.[0])?.entries.length ?? 0;

  const focusedIdx = focusedEntryId ? entries.findIndex((e) => e.id === focusedEntryId) : -1;
  const focusedEntry = focusedIdx >= 0 ? entries[focusedIdx] : null;

  // Skill info line for hover / tap preview
  const inspectedInfo = useMemo(() => {
    if (!inspectedSkillKey) return null;
    const [riderId, slotStr] = inspectedSkillKey.split(':');
    const rider = CHARACTER_MAP[riderId];
    if (!rider) return null;
    const slot = (slotStr === 'BASIC' || slotStr === 'ULTIMATE' ? slotStr : 'ACTIVE') as SkillQueueSlot;
    const skill = resolveSkillObject(rider, slot);
    if (!skill) return null;
    return {
      rider,
      slot,
      skill,
      cd: slot === 'ACTIVE' ? getCanonicalActiveCooldown(rider, skill) : 0,
      gcd: slot === 'ACTIVE' ? getCanonicalGlobalCooldown(rider, skill) : 0,
    };
  }, [inspectedSkillKey]);

  const accentHex = isRepeat ? '#E8C477' : '#42CBE8';

  return (
    <div
      className="fixed inset-0 z-[95] bg-[#040812]/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Skill Queue Editor"
        className="w-full sm:max-w-3xl max-h-[92vh] sm:max-h-[88vh] bg-[#0B1220] border-t sm:border border-white/15 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-4 py-2.5 sm:py-3 bg-[#192638] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              className="text-sm sm:text-base font-bold tracking-wide truncate"
              style={{ fontFamily: 'var(--font-display)', color: accentHex }}
            >
              SKILL QUEUE
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-300 truncate">
              Tap skills below to build your looping rotation · Saved per mode
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close skill queue"
            className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-xl bg-[#0F1928] hover:bg-white/10 border border-white/10 flex items-center justify-center cursor-pointer shrink-0 transition"
          >
            <X className="w-4 h-4 text-slate-200" />
          </button>
        </div>

        {/* Dual Queue Tabs (Normal max 3 / Repeat max 10) */}
        <div className="grid grid-cols-2 bg-[#0F1928] border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              setQueueMode('NORMAL');
              setFocusedEntryId(null);
            }}
            className={`min-h-[52px] px-3 py-2 flex items-center justify-between gap-2 border-b-2 transition cursor-pointer ${
              !isRepeat
                ? 'border-[#42CBE8] bg-[#192638]/90 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <ListOrdered className={`w-4 h-4 shrink-0 ${!isRepeat ? 'text-[#42CBE8]' : 'text-slate-500'}`} />
              <div className="text-left min-w-0">
                <div className="text-xs font-bold leading-tight whitespace-nowrap">NORMAL</div>
                <div className="text-[10px] text-slate-400 truncate">Story · Boss · Arena</div>
              </div>
            </div>
            <span
              className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                !isRepeat ? 'text-[#42CBE8]' : 'text-slate-400'
              }`}
            >
              {normalCount}/{MAX_NORMAL_QUEUE_SLOTS}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              setQueueMode('REPEAT');
              setFocusedEntryId(null);
            }}
            className={`min-h-[52px] px-3 py-2 flex items-center justify-between gap-2 border-b-2 border-l border-l-white/10 transition cursor-pointer ${
              isRepeat
                ? 'border-[#E8C477] bg-[#192638]/90 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Repeat className={`w-4 h-4 shrink-0 ${isRepeat ? 'text-[#E8C477]' : 'text-slate-500'}`} />
              <div className="text-left min-w-0">
                <div className="text-xs font-bold leading-tight whitespace-nowrap">REPEAT</div>
                <div className="text-[10px] text-slate-400 truncate">Auto-Farm · Multi-Wave</div>
              </div>
            </div>
            <span
              className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                isRepeat ? 'text-[#E8C477]' : 'text-slate-400'
              }`}
            >
              {repeatCount}/{MAX_REPEAT_QUEUE_SLOTS}
            </span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-3.5 space-y-4">
          {/* Active Queue Slots Track */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold tracking-wide text-slate-100 whitespace-nowrap">
                  {isRepeat ? 'REPEAT ROTATION' : 'NORMAL ROTATION'}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {entries.length}/{maxSlots}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResetDefault}
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#192638] hover:bg-[#22344D] border border-white/10 text-[11px] font-medium text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Auto Fill</span>
                </button>
                <button
                  type="button"
                  disabled={entries.length === 0}
                  onClick={handleClearQueue}
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#192638] hover:bg-rose-950/60 border border-white/10 hover:border-rose-400/40 text-[11px] font-medium text-rose-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            {/* Numbered Skill-Icon Slot Grid */}
            <div
              className={`grid gap-2 ${
                isRepeat ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-3'
              }`}
            >
              {Array.from({ length: maxSlots }).map((_, slotIdx) => {
                const entry = entries[slotIdx];
                const isDragTarget = dragOverIndex === slotIdx && dragIndex !== slotIdx;
                if (!entry) {
                  return (
                    <div
                      key={`empty-${slotIdx}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverIndex(slotIdx);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverIndex(null);
                        if (dragIndex !== null && entries.length > 0) {
                          handleDropReorder(dragIndex, Math.min(slotIdx, entries.length - 1));
                        }
                        setDragIndex(null);
                      }}
                      className={`min-h-[96px] rounded-xl border border-dashed ${
                        isDragTarget
                          ? 'border-[#E8C477] bg-[#E8C477]/10'
                          : 'border-white/12 bg-[#0F1928]/80'
                      } p-2 flex flex-col items-center justify-center gap-1 text-slate-500 transition`}
                    >
                      <span className="text-[11px] font-mono tabular-nums font-bold opacity-60">
                        {slotIdx + 1}
                      </span>
                      <span className="text-[10px] text-slate-500">Empty</span>
                    </div>
                  );
                }

                const rider = CHARACTER_MAP[entry.riderId];
                const isDeployed = deployedTeamSet.size === 0 || deployedTeamSet.has(entry.riderId);
                const skillObj = resolveSkillObject(rider, entry.skillSlot);
                const vis = getSkillVisual(skillObj, entry.skillSlot);
                const IconComp = vis.Icon;
                const isFocused = focusedEntryId === entry.id;

                return (
                  <div
                    key={entry.id}
                    draggable
                    onDragStart={(e) => {
                      setDragIndex(slotIdx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(slotIdx));
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverIndex(slotIdx);
                    }}
                    onDragLeave={() => {
                      if (dragOverIndex === slotIdx) setDragOverIndex(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const raw = e.dataTransfer.getData('text/plain');
                      const from = dragIndex ?? (raw !== '' ? Number(raw) : -1);
                      setDragOverIndex(null);
                      setDragIndex(null);
                      if (Number.isInteger(from) && from >= 0) {
                        handleDropReorder(from, slotIdx);
                      }
                    }}
                    onClick={() => {
                      soundFx.tap();
                      if (isFocused) {
                        handleRemoveEntry(entry.id);
                      } else {
                        setFocusedEntryId(entry.id);
                        setInspectedSkillKey(`${entry.riderId}:${entry.skillSlot}`);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Backspace' || e.key === 'Delete') handleRemoveEntry(entry.id);
                      if (e.key === 'Enter' || e.key === ' ') setFocusedEntryId(entry.id);
                    }}
                    title={isFocused ? 'Tap again to remove' : 'Tap to select · Drag to reorder'}
                    className={`relative min-h-[96px] rounded-xl p-2 flex flex-col justify-between cursor-pointer select-none border transition ${
                      !isDeployed
                        ? 'bg-[#1D1520] border-rose-400/50 opacity-75'
                        : isDragTarget
                          ? 'bg-[#22344D] border-[#E8C477] scale-[1.03]'
                          : isFocused
                            ? 'bg-[#203048] border-[#E8C477] shadow-[0_0_0_1px_rgba(232,196,119,0.45)]'
                            : `${vis.bg} ${vis.border} hover:border-white/35`
                    }`}
                  >
                    {/* Top row: Slot number + Remove button */}
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="text-[11px] font-mono font-bold tabular-nums leading-none"
                        style={{ color: isFocused ? '#E8C477' : accentHex }}
                      >
                        {slotIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveEntry(entry.id);
                        }}
                        aria-label={`Remove slot ${slotIdx + 1}`}
                        className="w-6 h-6 rounded-md bg-black/30 hover:bg-rose-600/80 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Center: Rider pixel thumbnail + skill icon */}
                    <div className="flex items-center justify-center gap-1.5 my-1">
                      {rider ? (
                        <div className="w-9 h-9 rounded-lg bg-[#0B1220] border border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                          <PixelSprite character={rider} mode="FULL_BODY" anim="IDLE" size={34} />
                        </div>
                      ) : null}
                      <div
                        className="w-8 h-8 rounded-lg bg-[#0B1220]/90 border border-white/15 flex items-center justify-center shrink-0"
                        style={{ color: vis.accent }}
                      >
                        <IconComp className="w-4 h-4" />
                      </div>
                    </div>

                    {/* Bottom: concise skill & Rider name */}
                    <div className="min-w-0 text-center leading-tight">
                      <div className="text-[10.5px] font-semibold text-white truncate">
                        {entry.skillName}
                      </div>
                      <div className="text-[9.5px] text-slate-400 truncate flex items-center justify-center gap-1">
                        <span>{isDeployed ? (rider?.name ?? entry.riderId) : 'Not deployed'}</span>
                        {entry.cooldownRequired > 0 && isDeployed && (
                          <span className="font-mono text-[#42CBE8]">· {entry.cooldownRequired}T</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Accessible Reorder Controls Bar for Selected Slot (Touch-friendly!) */}
            {focusedEntry && (
              <div className="rounded-xl bg-[#192638] border border-[#E8C477]/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 text-xs">
                  <span className="font-mono font-bold text-[#E8C477] mr-1.5">
                    #{focusedIdx + 1}
                  </span>
                  <span className="font-semibold text-white truncate">
                    {focusedEntry.skillName}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={focusedIdx <= 0}
                    onClick={() => handleMoveEntry(focusedEntry.id, 'LEFT')}
                    aria-label="Move slot left"
                    className="min-h-[40px] min-w-[44px] px-2.5 rounded-lg bg-[#0F1928] hover:bg-white/10 border border-white/15 text-xs font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span className="hidden sm:inline">Left</span>
                  </button>
                  <button
                    type="button"
                    disabled={focusedIdx >= entries.length - 1}
                    onClick={() => handleMoveEntry(focusedEntry.id, 'RIGHT')}
                    aria-label="Move slot right"
                    className="min-h-[40px] min-w-[44px] px-2.5 rounded-lg bg-[#0F1928] hover:bg-white/10 border border-white/15 text-xs font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-30 cursor-pointer"
                  >
                    <span className="hidden sm:inline">Right</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveEntry(focusedEntry.id)}
                    aria-label="Remove selected slot"
                    className="min-h-[40px] min-w-[44px] px-2.5 rounded-lg bg-rose-950/70 hover:bg-rose-800/80 border border-rose-400/40 text-xs font-semibold text-rose-100 inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            )}

            {/* Quiet Automatic Ultimate & Active-Only Queue Notice */}
            <div className="flex items-center gap-2 text-[11px] text-slate-300 bg-[#0F1928] border border-white/10 rounded-lg px-3 py-2">
              <Sparkles className="w-3.5 h-3.5 text-[#E8C477] shrink-0" />
              <span>
                <strong className="text-[#42CBE8]">Active Skills only.</strong>{' '}
                <strong className="text-[#E8C477]">Auto Ultimate</strong> triggers at{' '}
                <span className="font-mono text-white">100 Energy</span> &amp;{' '}
                <span className="font-mono text-white">0 CD</span> · Basic Attack is automatic fallback.
              </span>
            </div>

            {notice && (
              <div className="rounded-lg bg-[#123244] border border-[#42CBE8]/45 px-3 py-1.5 text-xs text-[#E0F7FF]">
                {notice}
              </div>
            )}
          </section>

          {/* Skill Description Preview (when tapping / hovering a skill) */}
          {inspectedInfo && (
            <div className="rounded-xl bg-[#132033] border border-white/10 px-3 py-2.5 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-[#42CBE8] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-xs font-bold text-white">{inspectedInfo.skill.name}</span>
                  <span className="text-[10.5px] text-slate-400">{inspectedInfo.rider.name}</span>
                  {inspectedInfo.cd > 0 && (
                    <span className="text-[10.5px] font-mono text-[#42CBE8]">
                      CD {inspectedInfo.cd}T · GCD {inspectedInfo.gcd}T
                    </span>
                  )}
                </div>
                <p className="text-[11.5px] text-slate-300 leading-relaxed mt-0.5">
                  {inspectedInfo.skill.description}
                </p>
              </div>
            </div>
          )}

          {/* Deployed Riders' Eligible Skill Picker */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold tracking-wide text-slate-200">
                TAP A SKILL TO ADD {!canAddMore && <span className="text-[#E8C477] ml-1">(FULL)</span>}
              </h3>
              <span className="text-[11px] text-slate-400">
                {teamRiders.length} deployed
              </span>
            </div>

            {teamRiders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 bg-[#0F1928] p-5 text-center text-xs text-slate-400">
                Deploy at least one Rider on the Team Formation screen first.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {teamRiders.map((rider) => {
                  const activeSkill = rider.activeSkill;
                  const activeCd = getCanonicalActiveCooldown(rider, activeSkill);
                  const activeVis = getSkillVisual(activeSkill, 'ACTIVE');
                  const ActiveIcon = activeVis.Icon;

                  return (
                    <div
                      key={rider.id}
                      className="rounded-xl bg-[#192638] border border-white/10 p-2.5 space-y-2"
                    >
                      {/* Rider Mini Header */}
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-lg bg-[#0B1220] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden">
                          <PixelSprite character={rider} mode="FULL_BODY" anim="IDLE" size={38} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">{rider.name}</div>
                          <div className="flex items-center gap-1.5 text-[10.5px] text-slate-300 mt-0.5">
                            <RoleIcon role={rider.role} size={13} glow={false} />
                            <ElementIcon element={rider.element} size={13} glow={false} />
                            <span className="truncate">{rider.role}</span>
                          </div>
                        </div>
                      </div>

                      {/* Eligible Active Skill Button */}
                      <button
                        type="button"
                        onMouseEnter={() => setInspectedSkillKey(`${rider.id}:ACTIVE`)}
                        onFocus={() => setInspectedSkillKey(`${rider.id}:ACTIVE`)}
                        onClick={() => handleTapSkillToAdd(rider)}
                        className={`w-full min-h-[48px] rounded-xl px-2.5 py-2 border text-left flex items-center gap-2.5 transition cursor-pointer active:scale-[0.98] ${
                          canAddMore
                            ? `${activeVis.bg} ${activeVis.border} hover:border-[#42CBE8]`
                            : 'bg-[#0F1928] border-white/10 opacity-55'
                        }`}
                      >
                        <div
                          className="w-9 h-9 rounded-lg bg-[#0B1220] border border-white/15 flex items-center justify-center shrink-0"
                          style={{ color: activeVis.accent }}
                        >
                          <ActiveIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">
                            {activeSkill.name}
                          </div>
                          <div className="text-[10.5px] text-slate-300 flex items-center gap-1.5 font-mono">
                            <span style={{ color: activeVis.accent }}>{activeVis.tag}</span>
                            <span>·</span>
                            <span>CD {activeCd}T</span>
                            <span>·</span>
                            <span>+30 EN</span>
                          </div>
                        </div>
                        <span className="text-[11px] font-bold text-[#42CBE8] shrink-0 whitespace-nowrap">
                          + Add
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Optional Advanced Settings & Presets (collapsed by default) */}
          <section className="rounded-xl bg-[#0F1928] border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => {
                soundFx.tap();
                setShowAdvanced((v) => !v);
              }}
              className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white cursor-pointer transition"
            >
              <span>Advanced Presets &amp; Control Settings</span>
              {showAdvanced ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {showAdvanced && (
              <div className="px-3.5 pb-3.5 pt-2 border-t border-white/10 space-y-3">
                {/* Control mode */}
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                    Combat Control Mode
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CONTROL_MODES.map((m) => {
                      const active = draft.controlMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            soundFx.tap();
                            setDraft((prev) => ({ ...prev, controlMode: m.id }));
                            mutateActivePreset((p) => ({ ...p, controlMode: m.id }));
                          }}
                          className={`min-h-[44px] px-2 py-1.5 rounded-lg border text-left transition cursor-pointer ${
                            active
                              ? 'bg-[#35C99A]/15 border-[#35C99A] text-white'
                              : 'bg-[#192638] border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <div className="text-[11px] font-bold leading-tight">{m.label}</div>
                          <div className="text-[9.5px] text-slate-400 truncate">{m.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Preset Switch / Create / Delete */}
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                    Saved {isRepeat ? 'Repeat' : 'Normal'} Presets
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {currentPresetList.map((p) => {
                      const active = p.id === activePreset?.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            soundFx.tap();
                            if (isRepeat) setSelectedRepeatPresetId(p.id);
                            else setSelectedNormalPresetId(p.id);
                          }}
                          className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition ${
                            active
                              ? isRepeat
                                ? 'bg-[#E8C477]/20 border-[#E8C477] text-[#E8C477]'
                                : 'bg-[#42CBE8]/20 border-[#42CBE8] text-[#42CBE8]'
                              : 'bg-[#192638] border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {p.name} ({p.entries.length}/{maxSlots})
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      placeholder="New preset name..."
                      className="flex-1 min-w-0 min-h-[40px] rounded-lg bg-[#192638] border border-white/15 px-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#42CBE8]"
                    />
                    <button
                      type="button"
                      onClick={handleCreatePreset}
                      className="min-h-[40px] px-3 rounded-lg bg-[#42CBE8] hover:bg-[#5CD5EE] text-[#0B1220] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Save New
                    </button>
                    {currentPresetList.length > 1 && (
                      <button
                        type="button"
                        onClick={handleDeletePreset}
                        aria-label="Delete selected preset"
                        className="min-h-[40px] min-w-[40px] rounded-lg bg-rose-950/70 hover:bg-rose-800/80 border border-rose-400/40 text-rose-200 flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Infinite Auto-Next Repeat toggle */}
                <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.preferRepeatQueueInInfinite)}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        preferRepeatQueueInInfinite: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[#E8C477]"
                  />
                  <span>Use Repeat Queue automatically during Infinite Auto-Next</span>
                </label>
              </div>
            )}
          </section>
        </div>

        {/* Sticky Footer */}
        <div className="px-4 py-3 bg-[#192638] border-t border-white/10 pb-safe flex items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-400 hidden sm:block">
            Drag to reorder · Tap slot to select / remove
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl bg-[#0F1928] hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAndApply}
              className="flex-1 sm:flex-initial min-h-[44px] px-5 rounded-xl bg-[#E8C477] hover:bg-[#F1D28E] text-[#0B1220] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition active:scale-[0.98]"
            >
              <Save className="w-4 h-4" />
              <span>Save &amp; Apply</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
