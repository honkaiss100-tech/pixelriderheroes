import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  BookmarkPlus,
  Check,
  Flame,
  Gauge,
  Layers,
  ListOrdered,
  RefreshCw,
  Shield,
  Swords,
  Trash2,
  Users,
} from 'lucide-react';
import { CHARACTER_MAP, CHARACTERS } from '../data/characters';
import { isCharLocked } from '../data/contentLocks';
import { getDisplayRiderName, getEffectiveSkills, getRiderFormDef } from '../data/riderForms';
import {
  BattleControlMode,
  CombatSettingsState,
  PlayerSaveState,
  RiderFormMode,
  TutorialStep,
} from '../types/game';
import { computeHeroStats, computeTeamPower, RARITY_COLORS } from '../utils/gameLogic';
import { getConflictingTeamHeroId } from '../utils/mutekiUnlock';
import { soundFx } from '../utils/soundFx';
import { getActiveSkillApCost } from '../utils/combatBuffEngine';
import {
  getCanonicalActiveCooldown,
  GLOBAL_MAX_AP,
  GLOBAL_START_AP,
  normalizeCombatSettings,
} from '../combat';
import {
  getRiderEraLabel,
  loadTeamPresets,
  persistTeamPresets,
  RPG_UI,
  TeamFormationPreset,
} from '../styles/rpgTokens';
import { PixelSprite } from './PixelSprite';
import { RoleBadge, RoleIcon } from './RoleBadge';
import { ElementIcon } from './ElementBadge';
import { SkillQueueModal } from './SkillQueueModal';

interface TeamViewProps {
  save: PlayerSaveState;
  tutorialStep?: TutorialStep;
  onUpdateTeam: (nextTeam: (string | null)[]) => void;
  onUpdateCombatSettings?: (next: CombatSettingsState) => void;
  onStartBattle: () => void;
}

const SLOT_LABELS = [
  { code: '01', name: 'SLOT 1', desc: 'Flexible Position · Tie-break #1' },
  { code: '02', name: 'SLOT 2', desc: 'Flexible Position · Tie-break #2' },
  { code: '03', name: 'SLOT 3', desc: 'Flexible Position · Tie-break #3' },
];

export const TeamView: React.FC<TeamViewProps> = ({
  save,
  tutorialStep,
  onUpdateTeam,
  onUpdateCombatSettings,
  onStartBattle,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<number>(0);
  const [teamNotice, setTeamNotice] = useState<string | null>(null);
  const [showCompare, setShowCompare] = useState(false);
  const [showQueueModal, setShowQueueModal] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [presets, setPresets] = useState<TeamFormationPreset[]>(() => loadTeamPresets());
  const [localCombatSettings, setLocalCombatSettings] = useState<CombatSettingsState>(() =>
    normalizeCombatSettings(save.combatSettings, save.teamIds, CHARACTER_MAP)
  );

  const combatSettings = useMemo(
    () => normalizeCombatSettings(save.combatSettings ?? localCombatSettings, save.teamIds, CHARACTER_MAP),
    [save.combatSettings, localCombatSettings, save.teamIds]
  );

  const applyCombatSettings = (next: CombatSettingsState) => {
    setLocalCombatSettings(next);
    onUpdateCombatSettings?.(next);
  };

  const unlockedChars = CHARACTERS.filter((c) => !isCharLocked(c.id) && save.heroes[c.id]?.unlocked);
  const teamPower = computeTeamPower(save);
  const activeCount = save.teamIds.filter(Boolean).length;
  const isTutorialTeam = tutorialStep === 'NEED_TEAM';
  const requiredTeamCount = Math.min(3, unlockedChars.length);
  const isTutorialTeamReady = !isTutorialTeam || activeCount >= requiredTeamCount;

  const activeEntries = useMemo(() => {
    return save.teamIds
      .map((id, slotIdx) => {
        if (!id) return null;
        const char = CHARACTER_MAP[id];
        const prog = save.heroes[id];
        if (!char || !prog) return null;
        const formMode: RiderFormMode = prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
        const stats = computeHeroStats(char, prog, save.inventory, save.base?.research);
        const effSkills = getEffectiveSkills(char, formMode);
        return {
          slotIdx,
          char,
          prog,
          formMode,
          formDef: formMode === 'FINAL' ? getRiderFormDef(char.id) : null,
          stats,
          effSkills,
          activeApCost: getActiveSkillApCost(effSkills.activeSkill),
          activeCd: getCanonicalActiveCooldown(char, effSkills.activeSkill),
        };
      })
      .filter((e): e is NonNullable<typeof e> => Boolean(e));
  }, [save.teamIds, save.heroes, save.inventory, save.base?.research]);

  const teamAvgSpd = activeEntries.length > 0
    ? Math.round(activeEntries.reduce((sum, e) => sum + e.stats.spd, 0) / activeEntries.length)
    : 0;

  const turnOrderPreview = useMemo(() => {
    return [...activeEntries].sort((a, b) => b.stats.spd - a.stats.spd || a.slotIdx - b.slotIdx);
  }, [activeEntries]);

  const hasTeamSupport = activeEntries.some(
    (e) => e.char.activeSkill.target === 'TEAM_HEAL' || e.char.activeSkill.target === 'TEAM_DEF_BUFF'
  );

  const showNotice = (msg: string) => {
    setTeamNotice(msg);
    window.setTimeout(() => setTeamNotice(null), 3200);
  };

  const assignHeroToSlot = (charId: string) => {
    soundFx.tap();
    const next = [...save.teamIds];
    const existingIdx = next.indexOf(charId);
    const conflictId = getConflictingTeamHeroId(charId);
    const conflictIdx = conflictId ? next.indexOf(conflictId) : -1;

    const wasSlotEmpty = !next[selectedSlot];
    if (existingIdx !== -1 && existingIdx !== selectedSlot) {
      const prevInTarget = next[selectedSlot];
      next[existingIdx] = prevInTarget;
      next[selectedSlot] = charId;
    } else if (existingIdx === selectedSlot) {
      next[selectedSlot] = null;
    } else {
      next[selectedSlot] = charId;
      if (conflictIdx !== -1 && conflictIdx !== selectedSlot) {
        next[conflictIdx] = null;
        showNotice('Ex-Aid and Hyper Muteki cannot share a squad — swapped automatically.');
      }
    }
    onUpdateTeam(next);

    if (isTutorialTeam && wasSlotEmpty && next[selectedSlot]) {
      const nextEmptyIdx = next.findIndex((id, idx) => idx !== selectedSlot && !id);
      if (nextEmptyIdx !== -1) setSelectedSlot(nextEmptyIdx);
    }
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
      if (picked.length >= 3) break;
      const conflict = getConflictingTeamHeroId(c.id);
      if (conflict && picked.includes(conflict)) continue;
      picked.push(c.id);
    }
    onUpdateTeam([picked[0] || null, picked[1] || null, picked[2] || null]);
    showNotice('Auto-formed highest-power valid 3-Rider team.');
  };

  const handleSavePreset = () => {
    soundFx.tap();
    const label = presetName.trim() || `SQUAD ${presets.length + 1}`;
    const entry: TeamFormationPreset = {
      id: `tp-${Date.now().toString(36)}`,
      name: label.toUpperCase(),
      teamIds: [...save.teamIds],
      createdAt: Date.now(),
    };
    const next = [entry, ...presets].slice(0, 12);
    setPresets(next);
    persistTeamPresets(next);
    setPresetName('');
    showNotice(`Saved team preset "${entry.name}".`);
  };

  const handleLoadPreset = (preset: TeamFormationPreset) => {
    soundFx.tap();
    const sanitized = preset.teamIds.map((id) =>
      id && CHARACTER_MAP[id] && !isCharLocked(id) && save.heroes[id]?.unlocked ? id : null
    );
    onUpdateTeam(sanitized);
    showNotice(`Loaded preset "${preset.name}".`);
  };

  const handleDeletePreset = (id: string) => {
    soundFx.tap();
    const next = presets.filter((p) => p.id !== id);
    setPresets(next);
    persistTeamPresets(next);
  };

  return (
    <div className={`${RPG_UI.shell} team-root space-y-3`}>
      {isTutorialTeam && (
        <section
          className={`border-2 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
            isTutorialTeamReady
              ? 'bg-emerald-950/90 border-emerald-400'
              : 'bg-amber-950/90 border-amber-400'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <div
              className={`text-xs sm:text-sm font-bold ${
                isTutorialTeamReady ? 'text-emerald-300' : 'text-amber-300'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isTutorialTeamReady
                ? `TUTORIAL 2/2 · TEAM READY (${activeCount}/${requiredTeamCount})`
                : `TUTORIAL 2/2 · BUILD YOUR TEAM (${activeCount}/${requiredTeamCount})`}
            </div>
            <p className="text-[11px] text-slate-200">
              {isTutorialTeamReady
                ? 'Press ENTER COMBAT when ready to deploy your squad.'
                : `Select Riders below to fill ${SLOT_LABELS[selectedSlot].name} (${activeCount}/${requiredTeamCount}).`}
            </p>
          </div>
          <span className="font-mono text-xs font-bold px-2.5 py-1 bg-[#090C14]/85 border border-white/15 text-amber-200 shrink-0 tabular-nums">
            {activeCount}/{requiredTeamCount}
          </span>
        </section>
      )}

      {/* UNIFIED PARTY COMMAND HEADER + METRICS */}
      <section className={`team-setup-section ${RPG_UI.panelCyan} p-3 sm:p-4 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-500/20 pb-2.5">
          <div className="min-w-0">
            <div className="text-[10px] font-mono tracking-widest text-cyan-300">
              3-RIDER SQUAD · FLEXIBLE FORMATION (NO ROLE LOCK)
            </div>
            <h1
              className="team-title text-base sm:text-xl font-bold text-[#F1EDE4] leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              TEAM FORMATION
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              disabled={unlockedChars.length === 0}
              onClick={handleAutoBestTeam}
              className={RPG_UI.actionBtnGhost + ' inline-flex items-center gap-1.5 text-[#FDE68A] border-[#D9B675]/45'}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Auto-Form Best</span>
            </button>

            <button
              onClick={() => {
                soundFx.tap();
                setShowCompare((v) => !v);
              }}
              className={`${
                showCompare ? RPG_UI.actionBtnCyan : RPG_UI.actionBtnGhost
              } inline-flex items-center gap-1.5`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Compare Stats</span>
            </button>

            <button
              onClick={() => {
                soundFx.tap();
                setShowQueueModal(true);
              }}
              className={RPG_UI.actionBtnPurple + ' inline-flex items-center gap-1.5'}
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>Skill Queue</span>
            </button>

            <button
              onClick={() => {
                soundFx.tap();
                onUpdateTeam([null, null, null]);
              }}
              className={RPG_UI.actionBtnGhost + ' inline-flex items-center gap-1.5'}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>

            <button
              disabled={activeCount === 0 || (isTutorialTeam && !isTutorialTeamReady)}
              onClick={() => {
                if (activeCount === 0 || (isTutorialTeam && !isTutorialTeamReady)) return;
                soundFx.tap();
                onStartBattle();
              }}
              className={`${RPG_UI.actionBtnPrimary} inline-flex items-center gap-1.5 ${
                isTutorialTeam && isTutorialTeamReady ? 'ring-2 ring-amber-200 animate-pulse' : ''
              }`}
            >
              <Swords className="w-4 h-4" />
              <span>
                {isTutorialTeam && !isTutorialTeamReady
                  ? `Fill Team (${activeCount}/${requiredTeamCount})`
                  : 'Enter Combat'}
              </span>
            </button>
          </div>
        </div>

        {/* Summary Metrics Bar: Team Power, Team SPD, Shared AP Preview, Control Mode */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <div className={`${RPG_UI.subSurface} px-3 py-2 flex items-center justify-between`}>
            <span className="text-[10px] font-mono text-slate-400">TEAM POWER</span>
            <strong className="text-sm font-mono tabular-nums text-[#FDE68A]">
              {teamPower.toLocaleString()}
            </strong>
          </div>
          <div className={`${RPG_UI.subSurface} px-3 py-2 flex items-center justify-between`}>
            <span className="text-[10px] font-mono text-slate-400 inline-flex items-center gap-1">
              <Gauge className="w-3 h-3 text-cyan-300" /> AVG SPD
            </span>
            <strong className="text-sm font-mono tabular-nums text-cyan-200">{teamAvgSpd}</strong>
          </div>
          <div className={`${RPG_UI.subSurface} px-3 py-2 flex items-center justify-between`}>
            <span className="text-[10px] font-mono text-slate-400 inline-flex items-center gap-1">
              <Layers className="w-3 h-3 text-purple-300" /> SHARED AP
            </span>
            <strong className="text-sm font-mono tabular-nums text-purple-200">
              {GLOBAL_START_AP} / {GLOBAL_MAX_AP}
            </strong>
          </div>
          <div className={`${RPG_UI.subSurface} px-2.5 py-1.5 flex items-center justify-between gap-1`}>
            <span className="text-[10px] font-mono text-slate-400">MODE</span>
            <div className="flex items-center gap-1">
              {(['AUTO', 'HYBRID', 'MANUAL'] as BattleControlMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => {
                    soundFx.tap();
                    applyCombatSettings({ ...combatSettings, controlMode: m });
                  }}
                  className={`px-1.5 py-0.5 text-[9px] font-mono font-bold border cursor-pointer ${
                    combatSettings.controlMode === m
                      ? m === 'AUTO'
                        ? 'bg-emerald-600 text-white border-emerald-300'
                        : m === 'HYBRID'
                          ? 'bg-cyan-600 text-white border-cyan-300'
                          : 'bg-amber-500 text-[#090B14] border-amber-200'
                      : 'bg-[#12192E] text-slate-400 border-white/10'
                  }`}
                >
                  {m.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 3 FLEXIBLE RIDER PEDESTALS */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {save.teamIds.map((charId, idx) => {
            const isSelected = selectedSlot === idx;
            const entry = activeEntries.find((e) => e.slotIdx === idx);
            const slotMeta = SLOT_LABELS[idx];

            return (
              <div
                key={idx}
                onClick={() => {
                  soundFx.tap();
                  setSelectedSlot(idx);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedSlot(idx);
                }}
                className={`team-slot-card relative p-2.5 sm:p-3 border-2 transition-all cursor-pointer flex flex-col justify-start min-h-[146px] ${
                  isSelected
                    ? 'border-[#FDE68A] bg-[radial-gradient(circle_at_top,rgba(217,182,117,0.16),rgba(11,15,30,0.98))]'
                    : 'border-[#253252] bg-[#0D1325] hover:border-cyan-400/60'
                }`}
              >
                <div className="flex items-center justify-between text-xs border-b border-white/10 pb-1.5">
                  <div>
                    <span className="font-mono font-bold text-[#FDE68A] mr-1.5">{slotMeta.code}</span>
                    <span className="font-bold text-slate-100">{slotMeta.name}</span>
                  </div>
                  {entry && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        soundFx.tap();
                        const next = [...save.teamIds];
                        next[idx] = null;
                        onUpdateTeam(next);
                      }}
                      className="text-[10.5px] text-rose-300 hover:text-rose-200 underline cursor-pointer px-1"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {entry ? (
                  <div className="space-y-2 my-2">
                    <div className="flex items-center gap-2.5">
                      <div className="p-1 bg-[#070B14] border border-cyan-500/25 shrink-0">
                        <PixelSprite
                          character={entry.char}
                          mode="FULL_BODY"
                          anim="IDLE"
                          size={74}
                          formMode={entry.formMode}
                          customImageUrl={entry.prog.customFullBodyImage}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-bold text-[#F1EDE4] truncate flex items-center gap-1.5">
                          <span className="truncate">{getDisplayRiderName(entry.char, entry.formMode)}</span>
                          {entry.formDef && (
                            <span className="px-1 bg-amber-400/20 border border-amber-400 text-amber-300 font-mono text-[9px] shrink-0">
                              {entry.formDef.badgeLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] font-mono text-cyan-200 flex items-center gap-1.5 flex-wrap">
                          <RoleBadge role={entry.char.role} size="xs" />
                          <span className="inline-flex items-center gap-1">
                            <ElementIcon element={entry.char.element} size={12} />
                            {entry.char.rarity} · Lv.{entry.prog.level} · {getRiderEraLabel(entry.char)}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums pt-0.5">
                          <span className="text-emerald-300">HP {entry.stats.hp}</span>
                          <span className="text-rose-300">ATK {entry.stats.atk}</span>
                          <span className="text-sky-300">DEF {entry.stats.def}</span>
                          <span className="text-amber-300">SPD {entry.stats.spd}</span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-[#070B14] border border-[#22304D] p-1.5 text-[9.5px] font-mono space-y-0.5">
                      <div className="flex items-center justify-between text-cyan-300 truncate">
                        <span>
                          [{entry.activeApCost} AP · {entry.activeCd}T]{' '}
                          {entry.formDef ? entry.formDef.enhancedSkillName : entry.effSkills.activeSkill.name}
                        </span>
                        <span className="text-slate-500">ACT</span>
                      </div>
                      <div className="flex items-center justify-between text-amber-300 truncate">
                        <span className="inline-flex items-center gap-1">
                          <Flame className="w-3 h-3 shrink-0" />
                          <span>{entry.formDef ? entry.formDef.enhancedUltimateName : entry.effSkills.ultimateSkill.name}</span>
                        </span>
                        <span className="text-amber-200">100 EN</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="my-auto flex flex-col items-center justify-center gap-1 text-slate-500 py-5 text-center">
                    <Users className="w-6 h-6" />
                    <span className="text-xs font-semibold text-slate-300">Empty Slot</span>
                    <span className="text-[10px] text-slate-500">{slotMeta.desc}</span>
                  </div>
                )}

                {isSelected && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#FDE68A]" />}
              </div>
            );
          })}
        </div>

        {/* Turn Order Preview + Support Status */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#080C18] border border-cyan-500/25 px-3 py-1.5 text-[10.5px] font-mono">
          <div className="flex flex-wrap items-center gap-1.5 text-slate-300">
            <span className="text-cyan-300 font-bold">SPD ORDER:</span>
            {turnOrderPreview.length === 0 ? (
              <span className="text-slate-500">Add Riders to preview turn order</span>
            ) : (
              turnOrderPreview.map((e, i) => (
                <span key={e.char.id} className="text-white">
                  {i + 1}. {e.char.name} ({e.stats.spd})
                  {i < turnOrderPreview.length - 1 ? ' → ' : ''}
                </span>
              ))
            )}
          </div>
          <span className={hasTeamSupport ? 'text-emerald-300' : 'text-amber-300'}>
            {hasTeamSupport ? 'Support Ready (Heal/Shield)' : 'Offense Focus'}
          </span>
        </div>

        {/* Compare Stats Table */}
        {showCompare && activeEntries.length > 0 && (
          <div className="overflow-x-auto bg-[#070B14] border border-cyan-500/35">
            <table className="w-full text-[10.5px] font-mono tabular-nums text-left">
              <thead className="bg-[#10182F] text-cyan-200 border-b border-white/10">
                <tr>
                  <th className="px-2.5 py-1.5">RIDER</th>
                  <th className="px-2 py-1.5">HP</th>
                  <th className="px-2 py-1.5">ATK</th>
                  <th className="px-2 py-1.5">DEF</th>
                  <th className="px-2 py-1.5">SPD</th>
                  <th className="px-2 py-1.5">AP</th>
                  <th className="px-2 py-1.5">CD</th>
                  <th className="px-2 py-1.5">PWR</th>
                </tr>
              </thead>
              <tbody>
                {activeEntries.map((e) => (
                  <tr key={e.char.id} className="border-b border-white/5 last:border-0 text-slate-200">
                    <td className="px-2.5 py-1.5 font-bold text-white whitespace-nowrap">{e.char.name}</td>
                    <td className="px-2 py-1.5 text-emerald-300">{e.stats.hp}</td>
                    <td className="px-2 py-1.5 text-rose-300">{e.stats.atk}</td>
                    <td className="px-2 py-1.5 text-sky-300">{e.stats.def}</td>
                    <td className="px-2 py-1.5 text-amber-300">{e.stats.spd}</td>
                    <td className="px-2 py-1.5 text-cyan-200">{e.activeApCost}</td>
                    <td className="px-2 py-1.5 text-purple-200">{e.activeCd}T</td>
                    <td className="px-2 py-1.5 font-bold text-[#FDE68A]">{e.stats.power.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Team Formation Presets Bar (IDs only — never duplicates gear) */}
        <div className="flex flex-wrap items-center gap-1.5 bg-[#080C18] border border-purple-500/30 p-2">
          <input
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Preset name..."
            className="bg-[#0D1325] border border-white/15 px-2 py-1 text-[10.5px] text-white w-32 sm:w-40 focus:outline-none focus:border-purple-400"
          />
          <button
            onClick={handleSavePreset}
            className="px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <BookmarkPlus className="w-3 h-3" /> Save Preset
          </button>
          <div className="flex flex-wrap items-center gap-1 ml-1">
            {presets.map((p) => (
              <div key={p.id} className="inline-flex items-center border border-purple-400/40 bg-[#14112B]">
                <button
                  onClick={() => handleLoadPreset(p)}
                  className="px-2 py-0.5 text-[10px] font-mono text-purple-100 hover:text-white cursor-pointer"
                >
                  {p.name}
                </button>
                <button
                  onClick={() => handleDeletePreset(p.id)}
                  aria-label={`Delete preset ${p.name}`}
                  className="px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-900/60 cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>

        {teamNotice && (
          <div className="bg-cyan-950/70 border border-cyan-400/60 px-3 py-1.5 text-[11px] font-mono text-cyan-100">
            {teamNotice}
          </div>
        )}
      </section>

      {/* ROSTER SELECTOR GRID */}
      <section className={`team-setup-section ${RPG_UI.panel} p-3 sm:p-4 space-y-2.5`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs sm:text-sm font-bold text-[#FDE68A] inline-flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-cyan-300" />
            <span>Assign Rider to {SLOT_LABELS[selectedSlot].name}</span>
          </h2>
          <span className="text-[11px] font-mono text-slate-400">{unlockedChars.length} Unlocked</span>
        </div>

        {unlockedChars.length === 0 ? (
          <div className="bg-[#0E1220] border border-[#242B42] p-6 text-center text-xs text-slate-300">
            No unlocked Riders yet — visit <strong className="text-[#FDE68A]">SUMMON</strong> first.
          </div>
        ) : (
          <div className="team-roster-grid grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-1.5 sm:gap-2">
            {unlockedChars.map((char) => {
              const prog = save.heroes[char.id];
              const stats = computeHeroStats(char, prog, save.inventory, save.base?.research);
              const inSlotIdx = save.teamIds.indexOf(char.id);
              const conflictId = getConflictingTeamHeroId(char.id);
              const hasConflictInTeam = Boolean(conflictId && save.teamIds.includes(conflictId));
              const rc = RARITY_COLORS[char.rarity];

              return (
                <button
                  key={char.id}
                  onClick={() => assignHeroToSlot(char.id)}
                  className={`team-roster-card p-1.5 sm:p-2 border text-left transition-all cursor-pointer flex flex-col items-center ${
                    inSlotIdx !== -1
                      ? 'border-[#FDE68A] bg-[#1C233D] ring-1 ring-[#D9B675]/60'
                      : `${rc.border} bg-[#0F1426] hover:bg-[#17203A]`
                  }`}
                >
                  <div className="w-full flex items-center justify-between text-[9.5px] font-mono">
                    <span className={`font-bold ${char.isLimited ? 'text-teal-300' : rc.text}`}>
                      {char.rarity === 'SECRET' ? 'SEC' : char.rarity}
                    </span>
                    {inSlotIdx !== -1 ? (
                      <span className="font-bold text-[#FDE68A] inline-flex items-center gap-0.5">
                        <Check className="w-2.5 h-2.5" /> S{inSlotIdx + 1}
                      </span>
                    ) : hasConflictInTeam ? (
                      <span className="text-[8.5px] text-amber-300">SWAP</span>
                    ) : (
                      <span className="tabular-nums text-slate-400">Lv.{prog.level}</span>
                    )}
                  </div>

                  <span className="inline-flex relative my-0.5">
                    <PixelSprite
                      character={char}
                      mode="FULL_BODY"
                      anim="IDLE"
                      size={56}
                      formMode={prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE'}
                      customImageUrl={prog.customFullBodyImage}
                    />
                    <span className="absolute -bottom-0.5 -right-1 bg-[#090B14]/90 border border-white/15 p-[1px] leading-none">
                      <RoleIcon role={char.role} size={13} glow={false} />
                    </span>
                  </span>

                  <div className="w-full text-center">
                    <div className="text-[11px] font-bold text-[#F1EDE4] truncate">
                      {getDisplayRiderName(char, prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE')}
                    </div>
                    <div className="text-[9.5px] font-mono tabular-nums text-slate-400">
                      SPD {stats.spd} · {stats.power.toLocaleString()}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {showQueueModal && (
        <SkillQueueModal
          isOpen={showQueueModal}
          modeScope="GLOBAL"
          teamIds={save.teamIds}
          combatSettings={combatSettings}
          onSave={applyCombatSettings}
          onClose={() => setShowQueueModal(false)}
        />
      )}
    </div>
  );
};
