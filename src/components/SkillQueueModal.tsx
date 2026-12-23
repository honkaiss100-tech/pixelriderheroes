import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ListOrdered,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { CHARACTER_MAP } from '../data/characters';
import {
  BattleControlMode,
  CombatSettingsState,
  SkillQueueCondition,
  SkillQueueEntry,
  SkillQueuePreset,
  SkillQueueScope,
  SkillQueueSlot,
  SkillQueueTargetPolicy,
} from '../types/game';
import {
  addSkillQueueEntry,
  buildDefaultSkillQueueForTeam,
  getCanonicalActiveCooldown,
  normalizeCombatSettings,
  removeSkillQueueEntry,
  reorderSkillQueueEntry,
  toggleSkillQueueEntry,
  updateSkillQueueEntry,
} from '../combat';
import { getActiveSkillApCost } from '../utils/combatBuffEngine';
import { soundFx } from '../utils/soundFx';

interface SkillQueueModalProps {
  isOpen: boolean;
  modeScope: SkillQueueScope;
  teamIds: (string | null)[];
  combatSettings?: CombatSettingsState;
  onSave: (next: CombatSettingsState) => void;
  onClose: () => void;
}

const CONTROL_MODES: Array<{ id: BattleControlMode; label: string; desc: string }> = [
  { id: 'AUTO', label: 'AUTO', desc: 'Full Auto Skill Queue' },
  { id: 'HYBRID', label: 'HYBRID', desc: 'Auto + Manual Override' },
  { id: 'MANUAL', label: 'MANUAL', desc: 'Full Manual Control' },
];

const TARGET_POLICIES: Array<{ id: SkillQueueTargetPolicy; label: string }> = [
  { id: 'AUTO', label: 'AUTO' },
  { id: 'LOWEST_HP_ENEMY', label: 'LOW HP FOE' },
  { id: 'HIGHEST_ATK_ENEMY', label: 'HIGH ATK FOE' },
  { id: 'BOSS_FIRST', label: 'BOSS FIRST' },
  { id: 'LOWEST_HP_ALLY', label: 'LOW HP ALLY' },
  { id: 'SELF', label: 'SELF' },
];

const CONDITIONS: Array<{ id: SkillQueueCondition; label: string }> = [
  { id: 'ALWAYS', label: 'ALWAYS' },
  { id: 'BOSS_PRESENT', label: 'BOSS' },
  { id: 'ENEMY_COUNT_GE_2', label: '2+ FOES' },
  { id: 'ENEMY_COUNT_EQ_1', label: '1 FOE' },
  { id: 'ENERGY_FULL', label: 'EN 100' },
  { id: 'AP_GE_3', label: 'AP ≥ 3' },
  { id: 'SELF_HP_BELOW_60', label: 'SELF <60%' },
  { id: 'ALLY_HP_BELOW_60', label: 'ALLY <60%' },
  { id: 'ENEMY_DEBUFFED', label: 'DEBUFFED' },
];

const MODE_SCOPES: SkillQueueScope[] = [
  'GLOBAL',
  'INFINITE',
  'STORY',
  'DIMENSION',
  'CRISIS',
  'RAID',
  'TOWER',
  'ARENA',
];

export const SkillQueueModal: React.FC<SkillQueueModalProps> = ({
  isOpen,
  modeScope,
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
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    initialSettings.modePresetMap[modeScope] || initialSettings.activePresetId
  );
  const [addRiderId, setAddRiderId] = useState<string>(
    teamIds.find((id) => Boolean(id && CHARACTER_MAP[id])) || ''
  );
  const [addSlot, setAddSlot] = useState<SkillQueueSlot>('ACTIVE');
  const [newPresetName, setNewPresetName] = useState('');

  if (!isOpen) return null;

  const activePreset =
    draft.presets.find((p) => p.id === selectedPresetId) ?? draft.presets[0];

  const teamRiders = teamIds
    .map((id) => (id ? CHARACTER_MAP[id] : null))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const mutatePreset = (updater: (preset: SkillQueuePreset) => SkillQueuePreset) => {
    setDraft((prev) => ({
      ...prev,
      presets: prev.presets.map((p) =>
        p.id === activePreset.id ? { ...updater(p), updatedAt: Date.now() } : p
      ),
    }));
  };

  const handleAddSkill = () => {
    const rider = CHARACTER_MAP[addRiderId] ?? teamRiders[0];
    if (!rider) return;
    soundFx.tap();
    const skillObj =
      addSlot === 'ULTIMATE'
        ? rider.ultimateSkill
        : addSlot === 'ACTIVE'
          ? rider.activeSkill
          : addSlot === 'BASIC'
            ? rider.basicSkill
            : null;
    const isHeal = skillObj?.target === 'TEAM_HEAL' || Boolean(skillObj?.teamHealPct);
    const entry: Omit<SkillQueueEntry, 'priority'> = {
      id: `q-${rider.id}-${addSlot.toLowerCase()}-${Date.now().toString(36)}`,
      riderId: rider.id,
      skillSlot: addSlot,
      skillName: skillObj?.name || 'GUARD',
      targetingPolicy: isHeal ? 'LOWEST_HP_ALLY' : addSlot === 'GUARD' ? 'SELF' : 'AUTO',
      requiredAp: addSlot === 'ACTIVE' && skillObj ? getActiveSkillApCost(skillObj) : 0,
      requiredEnergy: addSlot === 'ULTIMATE' ? Math.max(1, skillObj?.energyCost ?? 100) : 0,
      cooldownRequired:
        addSlot === 'ACTIVE' && skillObj ? getCanonicalActiveCooldown(rider, skillObj) : 0,
      condition: addSlot === 'ULTIMATE' ? 'ENERGY_FULL' : isHeal ? 'ALLY_HP_BELOW_60' : 'ALWAYS',
      enabled: true,
    };
    mutatePreset((p) => ({ ...p, entries: addSkillQueueEntry(p.entries, entry) }));
  };

  const handleCreatePreset = () => {
    soundFx.tap();
    const id = `preset-${modeScope.toLowerCase()}-${Date.now().toString(36)}`;
    const name = newPresetName.trim() || `${modeScope} PRESET ${draft.presets.length + 1}`;
    const preset: SkillQueuePreset = {
      id,
      name: name.toUpperCase(),
      modeScope,
      teamIds: [...teamIds],
      entries: buildDefaultSkillQueueForTeam(teamIds, CHARACTER_MAP),
      controlMode: draft.controlMode,
      updatedAt: Date.now(),
    };
    setDraft((prev) => ({
      ...prev,
      activePresetId: id,
      modePresetMap: { ...prev.modePresetMap, [modeScope]: id },
      presets: [...prev.presets, preset],
    }));
    setSelectedPresetId(id);
    setNewPresetName('');
  };

  const handleResetPreset = () => {
    soundFx.tap();
    mutatePreset((p) => ({
      ...p,
      teamIds: [...teamIds],
      entries: buildDefaultSkillQueueForTeam(teamIds, CHARACTER_MAP),
    }));
  };

  const handleDeletePreset = () => {
    if (draft.presets.length <= 1) return;
    soundFx.tap();
    const remaining = draft.presets.filter((p) => p.id !== activePreset.id);
    setDraft((prev) => ({
      ...prev,
      activePresetId: remaining[0].id,
      presets: remaining,
    }));
    setSelectedPresetId(remaining[0].id);
  };

  const handleSaveClose = () => {
    soundFx.tap();
    onSave({
      ...draft,
      activePresetId: activePreset.id,
      modePresetMap: { ...draft.modePresetMap, [modeScope]: activePreset.id },
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-[#0B0F1A] border-2 border-cyan-400/70 shadow-2xl flex flex-col overflow-hidden text-white">
        {/* Header */}
        <div className="px-3 py-2 bg-[#111827] border-b border-white/15 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ListOrdered className="w-4 h-4 text-cyan-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-black tracking-wide text-cyan-200 truncate">
                SKILL QUEUE · HYBRID AUTO (v3.1)
              </div>
              <div className="text-[9.5px] font-mono text-slate-400 truncate">
                MODE: {modeScope} · PRESET: {activePreset.name}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 bg-slate-800 hover:bg-slate-700 border border-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-2.5 sm:p-3 space-y-2.5">
          {/* Control Mode Row */}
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
                    mutatePreset((p) => ({ ...p, controlMode: m.id }));
                  }}
                  className={`px-2 py-1.5 border text-left transition cursor-pointer ${
                    active
                      ? m.id === 'AUTO'
                        ? 'bg-emerald-600/90 border-emerald-300 text-white'
                        : m.id === 'HYBRID'
                          ? 'bg-cyan-600/90 border-cyan-300 text-white'
                          : 'bg-amber-500 border-amber-200 text-[#090B10]'
                      : 'bg-[#12192A] border-white/15 text-slate-300 hover:border-white/35'
                  }`}
                >
                  <div className="text-[11px] font-black leading-tight">{m.label}</div>
                  <div className={`text-[8.5px] font-mono truncate ${active && m.id === 'MANUAL' ? 'text-amber-950' : 'text-slate-300/80'}`}>
                    {m.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Preset Bar */}
          <div className="flex flex-wrap items-center gap-1.5 bg-[#101625] border border-white/10 p-2">
            <select
              value={activePreset.id}
              onChange={(e) => setSelectedPresetId(e.target.value)}
              className="bg-[#090D16] border border-cyan-500/50 text-[11px] font-mono px-2 py-1 text-cyan-100"
            >
              {draft.presets.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.modeScope}] {p.name}
                </option>
              ))}
            </select>
            <select
              value={activePreset.modeScope}
              onChange={(e) =>
                mutatePreset((p) => ({ ...p, modeScope: e.target.value as SkillQueueScope }))
              }
              className="bg-[#090D16] border border-white/20 text-[10px] font-mono px-1.5 py-1 text-slate-200"
            >
              {MODE_SCOPES.map((sc) => (
                <option key={sc} value={sc}>
                  SCOPE: {sc}
                </option>
              ))}
            </select>
            <input
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              placeholder="New preset name..."
              className="bg-[#090D16] border border-white/20 text-[10.5px] px-2 py-1 text-white w-32 sm:w-40"
            />
            <button
              type="button"
              onClick={handleCreatePreset}
              className="px-2 py-1 bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> NEW
            </button>
            <button
              type="button"
              onClick={handleResetPreset}
              className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> RESET
            </button>
            {draft.presets.length > 1 && (
              <button
                type="button"
                onClick={handleDeletePreset}
                className="px-2 py-1 bg-rose-900/80 hover:bg-rose-800 text-rose-100 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Priority Queue Entries */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[9.5px] font-mono text-slate-400 px-1">
              <span>PRIORITY ORDER (TOP CHECKED FIRST ON RIDER&apos;S TURN)</span>
              <span>{activePreset.entries.filter((e) => e.enabled).length}/{activePreset.entries.length} ENABLED</span>
            </div>
            {activePreset.entries.length === 0 ? (
              <div className="text-center py-4 text-[11px] font-mono text-slate-400 border border-dashed border-white/15">
                No queued skills — Riders will use default smart Auto priority.
              </div>
            ) : (
              activePreset.entries.map((entry, idx) => {
                const rider = CHARACTER_MAP[entry.riderId];
                const slotBadge =
                  entry.skillSlot === 'ULTIMATE'
                    ? 'bg-amber-500/25 border-amber-400/70 text-amber-200'
                    : entry.skillSlot === 'ACTIVE'
                      ? 'bg-sky-500/25 border-sky-400/70 text-sky-200'
                      : entry.skillSlot === 'GUARD'
                        ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200'
                        : 'bg-slate-600/30 border-slate-400/50 text-slate-200';
                return (
                  <div
                    key={entry.id}
                    className={`flex flex-wrap sm:flex-nowrap items-center gap-1.5 px-2 py-1.5 border ${
                      entry.enabled
                        ? 'bg-[#12192B] border-white/15'
                        : 'bg-[#0C101B] border-white/5 opacity-55'
                    }`}
                  >
                    <span className="w-5 text-[10px] font-black font-mono text-cyan-300 shrink-0">
                      #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        mutatePreset((p) => ({
                          ...p,
                          entries: toggleSkillQueueEntry(p.entries, entry.id),
                        }))
                      }
                      className={`px-1.5 py-0.5 text-[9px] font-black border cursor-pointer shrink-0 ${
                        entry.enabled
                          ? 'bg-emerald-600 border-emerald-300 text-white'
                          : 'bg-slate-800 border-slate-600 text-slate-400'
                      }`}
                    >
                      {entry.enabled ? 'ON' : 'OFF'}
                    </button>
                    <span className={`px-1.5 py-0.5 text-[9px] font-black border inline-flex items-center gap-0.5 shrink-0 ${slotBadge}`}>
                      {entry.skillSlot === 'ULTIMATE' ? (
                        <Sparkles className="w-2.5 h-2.5" />
                      ) : entry.skillSlot === 'GUARD' ? (
                        <Shield className="w-2.5 h-2.5" />
                      ) : (
                        <Swords className="w-2.5 h-2.5" />
                      )}
                      {entry.skillSlot.slice(0, 3)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10.5px] font-bold truncate">
                        {rider?.name || entry.riderId}{' '}
                        <span className="text-slate-400 font-normal">— {entry.skillName}</span>
                      </div>
                      <div className="text-[8.5px] font-mono text-slate-400">
                        AP:{entry.requiredAp} · EN:{entry.requiredEnergy}
                        {entry.cooldownRequired > 0 ? ` · CD:${entry.cooldownRequired}T` : ''}
                      </div>
                    </div>
                    <select
                      value={entry.targetingPolicy}
                      onChange={(e) =>
                        mutatePreset((p) => ({
                          ...p,
                          entries: updateSkillQueueEntry(p.entries, entry.id, {
                            targetingPolicy: e.target.value as SkillQueueTargetPolicy,
                          }),
                        }))
                      }
                      className="bg-[#090D16] border border-white/15 text-[9.5px] font-mono px-1 py-0.5 text-amber-100"
                    >
                      {TARGET_POLICIES.map((tp) => (
                        <option key={tp.id} value={tp.id}>
                          {tp.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={entry.condition}
                      onChange={(e) =>
                        mutatePreset((p) => ({
                          ...p,
                          entries: updateSkillQueueEntry(p.entries, entry.id, {
                            condition: e.target.value as SkillQueueCondition,
                          }),
                        }))
                      }
                      className="bg-[#090D16] border border-white/15 text-[9.5px] font-mono px-1 py-0.5 text-cyan-100"
                    >
                      {CONDITIONS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          mutatePreset((p) => ({
                            ...p,
                            entries: reorderSkillQueueEntry(p.entries, entry.id, 'UP'),
                          }))
                        }
                        className="p-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activePreset.entries.length - 1}
                        onClick={() =>
                          mutatePreset((p) => ({
                            ...p,
                            entries: reorderSkillQueueEntry(p.entries, entry.id, 'DOWN'),
                          }))
                        }
                        className="p-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          mutatePreset((p) => ({
                            ...p,
                            entries: removeSkillQueueEntry(p.entries, entry.id),
                          }))
                        }
                        className="p-1 bg-rose-950/90 hover:bg-rose-800 text-rose-200 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Add Skill Row */}
          {teamRiders.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 bg-[#101625] border border-white/10 p-2">
              <span className="text-[9.5px] font-mono text-slate-400">ADD:</span>
              <select
                value={addRiderId || teamRiders[0]?.id || ''}
                onChange={(e) => setAddRiderId(e.target.value)}
                className="bg-[#090D16] border border-white/20 text-[10px] font-mono px-1.5 py-1 text-white"
              >
                {teamRiders.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.role})
                  </option>
                ))}
              </select>
              <select
                value={addSlot}
                onChange={(e) => setAddSlot(e.target.value as SkillQueueSlot)}
                className="bg-[#090D16] border border-white/20 text-[10px] font-mono px-1.5 py-1 text-white"
              >
                <option value="ULTIMATE">ULTIMATE</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="BASIC">BASIC</option>
                <option value="GUARD">GUARD</option>
              </select>
              <button
                type="button"
                onClick={handleAddSkill}
                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> ADD TO QUEUE
              </button>
              <label className="ml-auto inline-flex items-center gap-1.5 text-[9.5px] font-mono text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.globalSkillIntervalEnabled}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      globalSkillIntervalEnabled: e.target.checked,
                    }))
                  }
                />
                <span>Global Skill Interval (Balance)</span>
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-3 py-2 bg-[#111827] border-t border-white/15 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
          >
            CANCEL
          </button>
          <button
            type="button"
            onClick={handleSaveClose}
            className="px-3 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-[#090B10] text-xs font-black inline-flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> SAVE & APPLY
          </button>
        </div>
      </div>
    </div>
  );
};
