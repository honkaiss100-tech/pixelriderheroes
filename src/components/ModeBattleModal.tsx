import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, FastForward, ListOrdered, Pause, Play, ScrollText, Shield, Skull, Sparkles, Star, Swords, Trophy, X, Zap } from 'lucide-react';
import { CHARACTER_MAP } from '../data/characters';
import { getDisplayRiderName, getEffectiveSkills, getRiderFormDef } from '../data/riderForms';
import {
  AnimState,
  BattleControlMode,
  CharacterDefinition,
  CombatSettingsState,
  DimensionBlessing,
  ElementType,
  EnemyDefinition,
  FormationRow,
  FormationSlotId,
  PlayerSaveState,
  RelicSetId,
  RiderFormMode,
  SkillQueueScope,
} from '../types/game';
import { computeHeroStats } from '../utils/gameLogic';
import { soundFx } from '../utils/soundFx';
import { ArenaBeamFx, ArenaBeamFxProps, PixelImpactVfx, PixelSprite, VfxKind } from './PixelSprite';
import { resolveOooAttackAnim, resolveOooOnHitVfxKind } from './OooImpactVfx';
import { isEvoltoBlackHoleBoss } from '../data/evoltoAnimSprites';
import { hasCinematicUltimate, UltimateCutscene } from './UltimateCutscene';
import { EvoltoUltimateCutscene, EvoltoUltimateTargetHero } from './EvoltoUltimateCutscene';
import { PixelExplosionEffect, UltimateTargetEnemy } from './CutsceneEffects';
import { BattleBuffStrip, HeroBuffDetailModal, HeroBuffInspectorTarget } from './BuffIcon';
import { RoleIcon } from './RoleBadge';
import { SkillQueueModal } from './SkillQueueModal';
import { computeFinalElementalDamage, getElementalMatchup } from '../utils/elementSystem';
import { UnitBuffVfxOverlay } from './PixelBuffVfx';
import { ArenaAttackTravelVfx, UnitAttackPhaseVfx } from './PixelAttackVfx';
import { BuffIconId, resolveRiderBuffProfile } from '../data/buffSystem';
import { extractBuffBurstsFromPopups, resolveUnitVisualBuffs } from '../data/buffVfxSpec';
import {
  AttackVfxPalette,
  AttackVfxType,
  classifyAttackVfxType,
  resolveImpactAttackVfxType,
  resolveRiderAttackPalette,
} from '../data/attackVfxSpec';
import { getCurrentGraphicsSettings } from '../utils/graphicsSettings';
import {
  applyShieldDamageAbsorption,
  buildUnitActiveBuffBadges,
  computeTeamAuraSummary,
  getEffectiveUnitSpd,
  INITIAL_BUFF_TRACKERS,
  UnitBuffTrackers,
} from '../utils/combatBuffEngine';
import {
  applyHitDebuffsToTarget,
  applySkillUtilityEffects,
  CombatStatAdapter,
  computeConditionalDamageMult,
  decayExtendedTrackers,
  popupKindToTone,
  reorderUidOrderAdvanceTeam,
} from '../utils/skillEffectResolver';
import {
  applyBattleStartRelicEffects,
  applyOnHitRelicDefenses,
  applyPostActionRelicEffects,
  applyPostHitRelicEffects,
  applyTurnStartRelicEffects,
  createRelicTriggerState,
  has4PcSet,
} from '../utils/relicSetMechanics';
import { resolveEnemyKit } from '../data/enemySkillSystem';
import {
  advanceSideInTurnOrder,
  applyFormationStatBonuses,
  assignEnemyFormationPosition,
  buildRoundTurnOrder,
  chooseUnifiedEnemySkill,
  computeCanonicalSkillScale,
  computeStartOfTurnDots,
  consumeUltimateEnergy,
  createActionExecutionLock,
  createEnergyGrantLedger,
  createExtraTurnLedger,
  createPersistentQueueCursor,
  DEFAULT_COMBAT_CONFIG,
  evaluateBossPhase,
  findRiderFormationPosition,
  getCanonicalActionEnergyGain,
  getCanonicalActiveCooldown,
  getCanonicalGlobalCooldown,
  getCanonicalUltimateCooldown,
  getTurnOrderPreview,
  grantEnergySafely,
  GUARD_DEF_BUFF_PCT,
  GUARD_DEF_BUFF_TURNS,
  GUARD_ENERGY_GAIN,
  GUARD_SHIELD_PCT,
  isDebuffResisted,
  normalizeCombatSettings,
  normalizeFormationSlots,
  popNextLivingExtraTurn,
  releaseActionLock,
  resetExtraTurnLedgerForNewRound,
  resolveActivePresetForMode,
  resolveSingleEnemyTarget,
  resolveSingleHeroTarget,
  selectSkillFromQueue,
  tryAcquireActionLock,
  tryEnqueueExtraTurn,
  validateHeroAction,
} from '../combat';

export interface RivalRiderEnemy {
  uid: string;
  charDef: CharacterDefinition;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  formMode?: RiderFormMode;
}

export interface ModeBattleConfig {
  modeTitle: string;
  stageTitle: string;
  subtitle?: string;
  backgroundImage: string;
  enemies?: EnemyDefinition[];
  rivalRiders?: RivalRiderEnemy[];
  blessings?: DimensionBlessing[];
  initialHpRatio?: number;
  startEnergyBonus?: number;
  heroAtkModPct?: number;
  heroDefModPct?: number;
  maxWaves?: number; // max rounds for Raid (e.g. 12)
  isRaid?: boolean;
  isRepeatBattle?: boolean;
  onFinish: (result: {
    outcome: 'VICTORY' | 'DEFEAT';
    damageDealt: number;
    remainingHpRatio: number;
    turnsUsed: number;
  }) => void;
  onCancel: () => void;
}

interface CombatUnit extends UnitBuffTrackers {
  uid: string;
  side: 'HERO' | 'ENEMY';
  slotIndex?: number;
  row?: FormationRow;
  formationSlotId?: FormationSlotId;
  name: string;
  charDef?: CharacterDefinition;
  enemyDef?: EnemyDefinition;
  formMode?: RiderFormMode;
  isRivalRider?: boolean;
  customImageUrl?: string;
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  critRatePct?: number;
  critDmgPct?: number;
  energy: number;
  skillCooldown: number;
  globalSkillCooldown: number;
  ultimateCooldown: number;
  defBuffPct: number;
  defBuffTurns: number;
  defDebuffPct: number;
  defDebuffTurns: number;
  atkBuffPct: number;
  atkBuffTurns: number;
  invincibleTurns: number;
  bossPhase?: 1 | 2 | 3;
  anim: AnimState;
  relicBonuses?: ReturnType<typeof computeHeroStats>['relicBonuses'];
  relic4PcSets?: RelicSetId[];
}

const MODE_UNIT_ADAPTER: CombatStatAdapter<CombatUnit> = {
  getAtkBuffPct: (u) => u.atkBuffPct,
  setAtkBuff: (u, pct, turns) => ({ ...u, atkBuffPct: pct, atkBuffTurns: turns }),
  getDefBuffPct: (u) => u.defBuffPct,
  setDefBuff: (u, pct, turns) => ({ ...u, defBuffPct: pct, defBuffTurns: turns }),
  getDefDebuffPct: (u) => u.defDebuffPct,
  setDefDebuff: (u, pct, turns) => ({ ...u, defDebuffPct: pct, defDebuffTurns: turns }),
};

interface PopupMsg {
  id: string;
  uid: string;
  text: string;
  tone: 'damage' | 'crit' | 'heal' | 'buff';
}

interface VfxMsg {
  id: string;
  uid: string;
  kind: VfxKind;
}

interface ActiveBeam {
  id: string;
  direction: 'HERO_TO_ENEMY' | 'ENEMY_TO_HERO';
  tone: ArenaBeamFxProps['tone'];
}

function getElementVfxKind(element?: ElementType, isCrit = false): VfxKind {
  if (isCrit) return 'CRIT_BURST';
  if (element === 'Fire') return 'FLAME';
  if (element === 'Shadow') return 'VOID';
  if (element === 'Lightning' || element === 'Water' || element === 'Wind') return 'LIGHTNING';
  return 'SLASH';
}

function getElementBeamTone(element?: ElementType): ArenaBeamFxProps['tone'] {
  if (element === 'Fire') return 'crimson';
  if (element === 'Shadow' || element === 'Psychic') return 'violet';
  if (element === 'Lightning' || element === 'Water' || element === 'Wind') return 'cyan';
  return 'amber';
}

function getModeElementalAdvantage(attacker?: ElementType, defender?: ElementType) {
  return getElementalMatchup(attacker, defender);
}

type ActionKind = 'BASIC' | 'ACTIVE' | 'ULTIMATE' | 'GUARD';

function resolveModeQueueScope(config: ModeBattleConfig): SkillQueueScope {
  if (config.isRaid) return 'RAID';
  const title = (config.modeTitle || '').toUpperCase();
  if (title.includes('STORY')) return 'STORY';
  if (title.includes('DIM')) return 'DIMENSION';
  if (title.includes('CRISIS')) return 'CRISIS';
  if (title.includes('TOWER')) return 'TOWER';
  if (title.includes('ARENA')) return 'ARENA';
  return 'GLOBAL';
}

export const ModeBattleModal: React.FC<{
  save: PlayerSaveState;
  config: ModeBattleConfig;
  onUpdateCombatSettings?: (next: CombatSettingsState) => void;
}> = ({ save, config, onUpdateCombatSettings }) => {
  const modeScope = useMemo(() => resolveModeQueueScope(config), [config]);
  const [localCombatSettings, setLocalCombatSettings] = useState<CombatSettingsState>(() =>
    normalizeCombatSettings(save.combatSettings, save.teamIds, CHARACTER_MAP)
  );
  const combatSettings = useMemo(
    () => normalizeCombatSettings(save.combatSettings ?? localCombatSettings, save.teamIds, CHARACTER_MAP),
    [save.combatSettings, localCombatSettings, save.teamIds]
  );
  const controlMode: BattleControlMode = combatSettings.controlMode;
  const [manualOverrideArmed, setManualOverrideArmed] = useState(false);
  const autoBattle = controlMode === 'AUTO' || (controlMode === 'HYBRID' && !manualOverrideArmed);
  const [showQueueModal, setShowQueueModal] = useState(false);
  const [showCombatLog, setShowCombatLog] = useState(false);
  const updateCombatSettings = useCallback(
    (next: CombatSettingsState) => {
      setLocalCombatSettings(next);
      onUpdateCombatSettings?.(next);
      if (next.controlMode !== 'HYBRID') setManualOverrideArmed(false);
    },
    [onUpdateCombatSettings]
  );
  const cycleControlMode = useCallback(() => {
    const order: BattleControlMode[] = ['AUTO', 'HYBRID', 'MANUAL'];
    const nextMode = order[(order.indexOf(controlMode) + 1) % order.length];
    updateCombatSettings({ ...combatSettings, controlMode: nextMode });
  }, [combatSettings, controlMode, updateCombatSettings]);
  const [isPaused, setIsPaused] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2>(1);
  const [roundNum, setRoundNum] = useState(1);
  const [damageDealt, setDamageDealt] = useState(0);
  const [outcome, setOutcome] = useState<'FIGHTING' | 'VICTORY' | 'DEFEAT'>('FIGHTING');
  const [waitingHeroUid, setWaitingHeroUid] = useState<string | null>(null);
  const [selectedEnemyUid, setSelectedEnemyUid] = useState<string | null>(null);
  const [activeUid, setActiveUid] = useState<string | null>(null);
  const [popups, setPopups] = useState<PopupMsg[]>([]);
  const [vfxList, setVfxList] = useState<VfxMsg[]>([]);
  const [beamFx, setBeamFx] = useState<ActiveBeam | null>(null);
  const [arenaAttackFx, setArenaAttackFx] = useState<{
    id: string;
    kind: AttackVfxType;
    palette: AttackVfxPalette;
    direction: 'HERO_TO_ENEMY' | 'ENEMY_TO_HERO';
  } | null>(null);
  const [attackPhaseFx, setAttackPhaseFx] = useState<
    Array<{
      id: string;
      unitUid: string;
      kind: AttackVfxType;
      palette: AttackVfxPalette;
      mode: 'START' | 'IMPACT_END';
      flipX?: boolean;
    }>
  >([]);
  const [arenaShake, setArenaShake] = useState(false);
  const [arenaFlash, setArenaFlash] = useState<'amber' | 'crimson' | 'violet' | null>(null);
  const [battleExplosions, setBattleExplosions] = useState<
    {
      id: string;
      uid: string;
      variant: 'BASE' | 'MUTEKI' | 'ZEZTZ';
      accentPrimary?: string;
      accentSecondary?: string;
    }[]
  >([]);
  const [ultimateCutscene, setUltimateCutscene] = useState<{
    charDef: CharacterDefinition;
    formMode: RiderFormMode;
    customImageUrl?: string;
    skillName: string;
    targetEnemies?: UltimateTargetEnemy[];
    targetUids?: string[];
    allowAudio?: boolean;
    onDone: () => void;
  } | null>(null);
  const [evoltoCutscene, setEvoltoCutscene] = useState<{
    bossName: string;
    skillName: string;
    enemyDef: EnemyDefinition;
    targetHeroes: EvoltoUltimateTargetHero[];
    onDone: () => void;
  } | null>(null);
  const evoltoUltShownRef = useRef(false);
  const [logs, setLogs] = useState<string[]>([`▶ เริ่มการต่อสู้: ${config.stageTitle}`]);
  const [inspectBuffTarget, setInspectBuffTarget] = useState<{ uid: string; focusBuffId?: BuffIconId } | null>(null);

  const blessingTotals = useMemo(() => {
    const list = config.blessings || [];
    return {
      atkPct: list.reduce((s, b) => s + (b.atkPct || 0), 0),
      hpPct: list.reduce((s, b) => s + (b.hpPct || 0), 0),
      defPct: list.reduce((s, b) => s + (b.defPct || 0), 0),
      spdPct: list.reduce((s, b) => s + (b.spdPct || 0), 0),
      critPct: list.reduce((s, b) => s + (b.critPct || 0), 0),
      lifestealPct: list.reduce((s, b) => s + (b.lifestealPct || 0), 0),
      startEnergy: list.reduce((s, b) => s + (b.startEnergy || 0), 0),
    };
  }, [config.blessings]);

  const unitsRef = useRef<CombatUnit[]>([]);
  const [units, setUnits] = useState<CombatUnit[]>([]);
  const orderRef = useRef<string[]>([]);
  const cursorRef = useRef(0);
  const roundRef = useRef(1);
  const damageRef = useRef(0);
  const outcomeRef = useRef<'FIGHTING' | 'VICTORY' | 'DEFEAT'>('FIGHTING');
  const autoRef = useRef(autoBattle);
  const pausedRef = useRef(isPaused);
  const speedRef = useRef(speedMult);
  const timerRef = useRef<number | null>(null);
  const pendingBonusTurnUidRef = useRef<string | null>(null);
  const extraTurnLedgerRef = useRef(createExtraTurnLedger());
  const energyLedgerRef = useRef(createEnergyGrantLedger());
  const queueCursorRef = useRef(createPersistentQueueCursor());
  const actionSeqRef = useRef(0);
  const actionLockRef = useRef(createActionExecutionLock());
  const isCurrentActionExtraTurnRef = useRef(false);
  const selectedEnemyUidRef = useRef<string | null>(null);
  const combatSettingsRef = useRef(combatSettings);
  const manualAdvanceRef = useRef<(() => void) | null>(null);
  const heroDmgRef = useRef<Record<string, number>>({});
  const ultAudioUsedInStageRef = useRef(false);
  const oooHitCountRef = useRef<Record<string, number>>({});
  const relicTriggerRef = useRef(createRelicTriggerState());

  autoRef.current = autoBattle;
  pausedRef.current = isPaused || showQueueModal;
  speedRef.current = speedMult;
  selectedEnemyUidRef.current = selectedEnemyUid;
  combatSettingsRef.current = combatSettings;

  const pushLog = useCallback((msg: string) => {
    setLogs((prev) => [msg, ...prev].slice(0, 24));
  }, []);

  const spawnPopup = useCallback((uid: string, text: string, tone: PopupMsg['tone']) => {
    const id = `mp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setPopups((prev) => [...prev, { id, uid, text, tone }]);
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 850);
  }, []);

  const spawnVfx = useCallback((uid: string, kind: VfxMsg['kind']) => {
    const id = `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setVfxList((prev) => [...prev, { id, uid, kind }]);
    window.setTimeout(() => {
      setVfxList((prev) => prev.filter((v) => v.id !== id));
    }, 560);
  }, []);

  const spawnBattleExplosion = useCallback(
    (
      uid: string,
      variant: 'BASE' | 'MUTEKI' | 'ZEZTZ',
      accentPrimary?: string,
      accentSecondary?: string
    ) => {
      const id = `mexp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setBattleExplosions((prev) => [...prev, { id, uid, variant, accentPrimary, accentSecondary }]);
      window.setTimeout(() => {
        setBattleExplosions((prev) => prev.filter((e) => e.id !== id));
      }, 1150);
    },
    []
  );

  const spawnAttackPhase = useCallback(
    (
      unitUid: string,
      kind: AttackVfxType,
      palette: AttackVfxPalette,
      mode: 'START' | 'IMPACT_END',
      flipX = false
    ) => {
      if (!getCurrentGraphicsSettings().battleVfx) return;
      const id = `matk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setAttackPhaseFx((prev) => [...prev.slice(-14), { id, unitUid, kind, palette, mode, flipX }]);
      const ttl =
        mode === 'START'
          ? Math.max(160, Math.round(250 / speedRef.current))
          : Math.max(380, Math.round(580 / speedRef.current));
      window.setTimeout(() => {
        setAttackPhaseFx((prev) => prev.filter((e) => e.id !== id));
      }, ttl);
    },
    []
  );

  const spawnArenaAttack = useCallback(
    (kind: AttackVfxType, palette: AttackVfxPalette, direction: 'HERO_TO_ENEMY' | 'ENEMY_TO_HERO') => {
      if (!getCurrentGraphicsSettings().battleVfx) return;
      const id = `maatk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setArenaAttackFx({ id, kind, palette, direction });
      const ttl = Math.max(220, Math.round(330 / speedRef.current));
      window.setTimeout(() => {
        setArenaAttackFx((prev) => (prev?.id === id ? null : prev));
      }, ttl);
    },
    []
  );

  const triggerArenaImpact = useCallback(
    (opts: {
      shake?: boolean;
      flash?: 'amber' | 'crimson' | 'violet';
      beam?: { direction: 'HERO_TO_ENEMY' | 'ENEMY_TO_HERO'; tone: ArenaBeamFxProps['tone'] };
    }) => {
      if (opts.shake) {
        setArenaShake(false);
        window.requestAnimationFrame(() => setArenaShake(true));
        window.setTimeout(() => setArenaShake(false), 380);
      }
      if (opts.flash) {
        setArenaFlash(opts.flash);
        window.setTimeout(() => setArenaFlash(null), 320);
      }
      if (opts.beam) {
        const id = `mbeam-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        setBeamFx({ id, ...opts.beam });
        window.setTimeout(() => {
          setBeamFx((prev) => (prev?.id === id ? null : prev));
        }, 400);
      }
    },
    []
  );

  const buildInitialUnits = useCallback((): CombatUnit[] => {
    const normalizedFormation = normalizeFormationSlots(
      save.formationSlots,
      save.teamIds,
      CHARACTER_MAP
    );
    const heroes: CombatUnit[] = [];
    const hpRatio = Math.max(0.2, Math.min(1, config.initialHpRatio ?? 1));
    const atkMult = 1 + ((blessingTotals.atkPct + (config.heroAtkModPct || 0)) / 100);
    const hpMult = 1 + blessingTotals.hpPct / 100;
    const defMult = 1 + ((blessingTotals.defPct + (config.heroDefModPct || 0)) / 100);
    const spdMult = 1 + blessingTotals.spdPct / 100;
    const initEnergy = Math.min(
      DEFAULT_COMBAT_CONFIG.energy.maxEnergy,
      DEFAULT_COMBAT_CONFIG.energy.startEnergyDefault + blessingTotals.startEnergy + (config.startEnergyBonus || 0)
    );

    save.teamIds.forEach((charId, idx) => {
      if (!charId) return;
      const char = CHARACTER_MAP[charId];
      const prog = save.heroes[charId];
      if (!char || !prog || !prog.unlocked) return;
      const formMode: RiderFormMode = prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
      const isMuteki = char.id === 'PR-020M';
      const st = computeHeroStats(char, prog, save.inventory, save.base?.research);
      const profile = resolveRiderBuffProfile(char, formMode);
      const ironDefMult = profile.passive === 'IRON_BODY' ? 1.1 : 1;
      const masteryCritAdd = profile.passive === 'TACTICAL_MASTERY' ? 10 : 0;
      const maxHp = Math.max(100, Math.round(st.hp * hpMult));
      const pos = findRiderFormationPosition(charId, normalizedFormation, idx);
      const formed = applyFormationStatBonuses(
        {
          atk: Math.max(30, Math.round(st.atk * atkMult)),
          def: Math.max(10, Math.round(st.def * defMult * ironDefMult)),
        },
        pos.row
      );
      heroes.push({
        uid: `m-hero-${char.id}-${idx}`,
        side: 'HERO',
        slotIndex: pos.slotIndex,
        row: pos.row,
        formationSlotId: pos.slotId,
        name: getDisplayRiderName(char, formMode),
        charDef: char,
        formMode,
        customImageUrl: prog.customBattleImage,
        maxHp,
        hp: Math.max(1, Math.round(maxHp * hpRatio)),
        atk: formed.atk,
        def: formed.def,
        spd: Math.max(40, Math.round(st.spd * spdMult)),
        critRatePct: (st.critRatePct ?? 16) + masteryCritAdd,
        critDmgPct: st.critDmgPct,
        energy: Math.min(
          DEFAULT_COMBAT_CONFIG.energy.maxEnergy,
          (isMuteki ? Math.max(initEnergy, DEFAULT_COMBAT_CONFIG.energy.startEnergySpecial) : initEnergy) +
            (st.startEnergyBonus || 0)
        ),
        skillCooldown: 0,
        globalSkillCooldown: 0,
        ultimateCooldown: 0,
        defBuffPct: 0,
        defBuffTurns: 0,
        defDebuffPct: 0,
        defDebuffTurns: 0,
        atkBuffPct: 0,
        atkBuffTurns: 0,
        invincibleTurns: isMuteki ? 1 : 0,
        ...INITIAL_BUFF_TRACKERS,
        anim: 'IDLE',
        relicBonuses: st.relicBonuses,
        relic4PcSets: st.activeFourPieceSetIds,
      });
    });

    const enemies: CombatUnit[] = [];
    if (config.rivalRiders && config.rivalRiders.length > 0) {
      config.rivalRiders.forEach((rv, idx) => {
        const pos = assignEnemyFormationPosition(idx, config.rivalRiders!.length, false);
        enemies.push({
          uid: rv.uid,
          side: 'ENEMY',
          row: pos.row,
          formationSlotId: pos.slotId,
          name: rv.formMode === 'FINAL' ? getDisplayRiderName(rv.charDef, 'FINAL') : rv.charDef.name,
          charDef: rv.charDef,
          formMode: rv.formMode || 'BASE',
          isRivalRider: true,
          maxHp: rv.hp,
          hp: rv.hp,
          atk: rv.atk,
          def: rv.def,
          spd: rv.spd,
          energy: 35,
          skillCooldown: 0,
          globalSkillCooldown: 0,
          ultimateCooldown: 0,
          defBuffPct: 0,
          defBuffTurns: 0,
          defDebuffPct: 0,
          defDebuffTurns: 0,
          atkBuffPct: 0,
          atkBuffTurns: 0,
          invincibleTurns: 0,
          ...INITIAL_BUFF_TRACKERS,
          anim: 'IDLE',
        });
      });
    } else if (config.enemies) {
      config.enemies.forEach((en, idx) => {
        const pos = assignEnemyFormationPosition(idx, config.enemies!.length, Boolean(en.isBoss));
        enemies.push({
          uid: `m-enemy-${en.id}-${idx}`,
          side: 'ENEMY',
          row: pos.row,
          formationSlotId: pos.slotId,
          name: en.name,
          enemyDef: en,
          maxHp: en.hp,
          hp: en.hp,
          atk: en.atk,
          def: en.def,
          spd: en.spd,
          energy: 0,
          skillCooldown: 0,
          globalSkillCooldown: 0,
          ultimateCooldown: 0,
          defBuffPct: 0,
          defBuffTurns: 0,
          defDebuffPct: 0,
          defDebuffTurns: 0,
          atkBuffPct: 0,
          atkBuffTurns: 0,
          invincibleTurns: 0,
          ...INITIAL_BUFF_TRACKERS,
          anim: 'IDLE',
        });
      });
    }

    return [...heroes, ...enemies];
  }, [save, config, blessingTotals]);

  const finishBattle = useCallback((res: 'VICTORY' | 'DEFEAT') => {
    outcomeRef.current = res;
    setOutcome(res);
    pendingBonusTurnUidRef.current = null;
    manualAdvanceRef.current = null;
    setActiveUid(null);
    setWaitingHeroUid(null);
    setUltimateCutscene(null);
    setEvoltoCutscene(null);
    setArenaAttackFx(null);
    setAttackPhaseFx([]);
    if (res === 'VICTORY') {
      soundFx.victory();
      unitsRef.current = unitsRef.current.map((u) => (u.side === 'HERO' && u.hp > 0 ? { ...u, anim: 'VICTORY' } : u));
      setUnits(unitsRef.current);
    }
  }, []);

  const stepTurnRef = useRef<(idx: number, rnd: number) => void>(() => {});

  const unitAnimTimerRef = useRef<Record<string, number>>({});

  const setUnitAnim = useCallback((uid: string, anim: AnimState, durationMs = 520) => {
    if (unitAnimTimerRef.current[uid]) {
      window.clearTimeout(unitAnimTimerRef.current[uid]);
      delete unitAnimTimerRef.current[uid];
    }
    unitsRef.current = unitsRef.current.map((u) => (u.uid === uid ? { ...u, anim } : u));
    setUnits([...unitsRef.current]);
    if (anim !== 'VICTORY' && anim !== 'IDLE') {
      unitAnimTimerRef.current[uid] = window.setTimeout(() => {
        delete unitAnimTimerRef.current[uid];
        if (outcomeRef.current !== 'FIGHTING') return;
        unitsRef.current = unitsRef.current.map((u) => (u.uid === uid && u.hp > 0 ? { ...u, anim: 'IDLE' } : u));
        setUnits([...unitsRef.current]);
      }, durationMs);
    }
  }, []);

  const executeHeroAction = useCallback(
    (heroUid: string, action: ActionKind, next: () => void) => {
      const all = unitsRef.current;
      const idx = all.findIndex((u) => u.uid === heroUid);
      if (idx === -1 || all[idx].hp <= 0 || !all[idx].charDef) {
        next();
        return;
      }
      let actor = { ...all[idx] };
      const char = actor.charDef!;
      const prog = save.heroes[char.id];
      const effSkills = getEffectiveSkills(char, actor.formMode || 'BASE');
      const isExtraTurn = isCurrentActionExtraTurnRef.current;
      const actionId = `m-act-h-${++actionSeqRef.current}`;
      const aliveEnemiesCheck = all.filter((u) => u.side === 'ENEMY' && u.hp > 0);

      let resolvedAction: ActionKind = action;
      const validation = validateHeroAction({
        action: resolvedAction,
        actorAlive: actor.hp > 0,
        actorEnergy: actor.energy,
        actorSkillCooldown: actor.skillCooldown,
        actorGlobalCooldown: actor.globalSkillCooldown,
        actorUltimateCooldown: actor.ultimateCooldown,
        actorSilenceTurns: actor.silenceTurns,
        actorFreezeTurns: actor.freezeTurns,
        actorStunTurns: actor.stunTurns ?? 0,
        activeSkill: effSkills.activeSkill,
        basicSkill: effSkills.basicSkill,
        ultimateSkill: effSkills.ultimateSkill,
        hasLivingEnemy: aliveEnemiesCheck.length > 0,
      });
      if (!validation.allowed && validation.reason !== 'FROZEN' && validation.reason !== 'STUNNED') {
        if (validation.reason === 'SILENCED') {
          spawnPopup(actor.uid, 'SILENCED', 'damage');
        }
        resolvedAction = 'BASIC';
      }

      // Start-of-turn Freeze / Stop / Stun check
      if (actor.freezeTurns > 0 || (actor.stunTurns ?? 0) > 0) {
        const wasFrozen = actor.freezeTurns > 0;
        let frozen = { ...actor };
        if (!isExtraTurn) {
          frozen = decayExtendedTrackers(frozen);
          if (frozen.atkBuffTurns > 0) {
            frozen.atkBuffTurns -= 1;
            if (frozen.atkBuffTurns === 0) frozen.atkBuffPct = 0;
          }
          if (frozen.defBuffTurns > 0) {
            frozen.defBuffTurns -= 1;
            if (frozen.defBuffTurns === 0) frozen.defBuffPct = 0;
          }
          if (frozen.defDebuffTurns > 0) {
            frozen.defDebuffTurns -= 1;
            if (frozen.defDebuffTurns === 0) frozen.defDebuffPct = 0;
          }
          if (frozen.invincibleTurns > 0) frozen.invincibleTurns -= 1;
          if (frozen.immunityTurns > 0) frozen.immunityTurns -= 1;
          frozen.skillCooldown = Math.max(0, frozen.skillCooldown - 1);
          frozen.globalSkillCooldown = Math.max(0, frozen.globalSkillCooldown - 1);
          frozen.ultimateCooldown = Math.max(0, frozen.ultimateCooldown - 1);
        }
        const frozenUnits = all.map((u, i) => (i === idx ? frozen : { ...u }));
        unitsRef.current = frozenUnits;
        setUnits(frozenUnits);
        spawnPopup(actor.uid, wasFrozen ? 'PAUSED / FROZEN!' : 'STUNNED!', 'damage');
        pushLog(wasFrozen ? `❄ ${actor.name} ถูกแช่แข็ง / หยุดเวลา ข้ามเทิร์นนี้!` : `⚡ ${actor.name} มึนงง ข้ามเทิร์นนี้!`);
        timerRef.current = window.setTimeout(next, Math.round(420 / speedRef.current));
        return;
      }

      // Start-of-turn Burn / Poison / Bleed DoT ticks on hero (unified engine parity)
      const heroDots = computeStartOfTurnDots({
        maxHp: actor.maxHp,
        isEnemy: false,
        burnTurns: actor.burnTurns,
        poisonTurns: actor.poisonTurns,
        bleedTurns: actor.bleedTurns,
      });
      if (heroDots.totalDmg > 0) {
        actor.hp = Math.max(0, actor.hp - heroDots.totalDmg);
        spawnPopup(actor.uid, heroDots.tags.join(' · '), 'damage');
        if (actor.hp <= 0) {
          const deadUnits = all.map((u, i) => (i === idx ? actor : { ...u }));
          unitsRef.current = deadUnits;
          setUnits(deadUnits);
          pushLog(`☠ ${actor.name} พ่ายแพ้จากสถานะผิดปกติ (${heroDots.tags.join(', ')})!`);
          if (!deadUnits.some((u) => u.side === 'HERO' && u.hp > 0)) {
            window.setTimeout(() => finishBattle('DEFEAT'), 360);
          } else {
            timerRef.current = window.setTimeout(next, Math.round(320 / speedRef.current));
          }
          return;
        }
      }

      const teamAuras = computeTeamAuraSummary(all.filter((u) => u.side === 'HERO' && u.hp > 0));
      const skillScale = computeCanonicalSkillScale(prog?.skillLevel || 1);
      const atkDebuffPct = actor.atkDebuffTurns > 0 ? actor.atkDebuffPct : 0;
      const atkBonus = Math.max(
        0.4,
        1 + (actor.atkBuffPct + teamAuras.atkPct - atkDebuffPct) / 100
      );
      const effAtk = actor.atk * atkBonus;

      const skill =
        resolvedAction === 'ULTIMATE'
          ? effSkills.ultimateSkill
          : resolvedAction === 'ACTIVE'
            ? effSkills.activeSkill
            : effSkills.basicSkill;

      const passiveCritAdd =
        (char.id === 'PR-020M' ? 0.15 : 0) +
        (actor.critBuffTurns > 0 ? actor.critBuffPct / 100 : 0) +
        teamAuras.critPct / 100 +
        (skill.bonusCritRatePct ?? 0) / 100;
      const critChance = Math.min(0.95, (actor.critRatePct ?? 16) / 100 + blessingTotals.critPct / 100 + passiveCritAdd);
      const critMult = ((actor.critDmgPct ?? 150) + teamAuras.critDmgPct) / 100;

      const formDef = actor.formMode === 'FINAL' ? getRiderFormDef(char.id) : null;
      const displaySkillName =
        formDef && resolvedAction === 'ULTIMATE'
          ? formDef.enhancedUltimateName
          : formDef && resolvedAction === 'ACTIVE'
            ? formDef.enhancedSkillName
            : skill.name;
      const formUltMult =
        formDef && resolvedAction === 'ULTIMATE' ? 1 + formDef.enhancedUltimateMultBonus : 1;

      const spdScale = speedRef.current;
      const isOffensiveSkill = skill.target === 'ALL_ENEMIES' || skill.target === 'SINGLE_ENEMY';

      // Turn-start Relic 4-Pc effects (Hibiki 4-Pc + cooldown ticks)
      const turnStartAll = all.map((u, i) => (i === idx ? actor : { ...u }));
      const turnRelicRes = applyTurnStartRelicEffects(turnStartAll, actor.uid, relicTriggerRef.current);
      if (turnRelicRes.popups.length > 0 || turnRelicRes.logs.length > 0) {
        turnStartAll.splice(0, turnStartAll.length, ...turnRelicRes.units);
        actor = turnStartAll[idx];
        turnRelicRes.popups.forEach((p) => spawnPopup(p.uid, p.text, p.kind));
        turnRelicRes.logs.forEach((l) => pushLog(l));
      }

      // Start-of-turn Regen / HoT & Recovery Aura ticks (respects HEAL_BLOCK)
      const totalRegenPct = (actor.regenTurns > 0 ? actor.regenPct : 0) + teamAuras.regenPct;
      const healBlockMult = actor.healBlockTurns > 0 ? Math.max(0.25, 1 - actor.healBlockPct / 100) : 1;
      const regenMult = (1 + (actor.relicBonuses?.regenEffPct || 0) / 100) * healBlockMult;
      const startTurnHeal =
        totalRegenPct > 0 && actor.hp < actor.maxHp
          ? Math.max(12, Math.round(((actor.maxHp * totalRegenPct) / 100) * regenMult))
          : 0;
      if (startTurnHeal > 0) {
        spawnPopup(actor.uid, `+${startTurnHeal} HoT`, 'heal');
      }

      const plannedActiveCd = getCanonicalActiveCooldown(char, effSkills.activeSkill);
      const plannedGlobalCd = getCanonicalGlobalCooldown(char, effSkills.activeSkill);
      const plannedUltCd = getCanonicalUltimateCooldown(char, effSkills.ultimateSkill);

      // GUARD immediate path
      if (resolvedAction === 'GUARD') {
        soundFx.buff('sfx');
        const guardShield = Math.round(actor.maxHp * GUARD_SHIELD_PCT);
        const enRegenBonusPct = actor.relicBonuses?.energyRegenEffPct || 0;
        const nextUnits = turnStartAll.map((u, i) => (i === idx ? { ...actor } : { ...u }));
        const guardEnRes = grantEnergySafely({
          currentEnergy: nextUnits[idx].energy,
          source: isExtraTurn ? 'EXTRA_ACTION' : 'GUARD',
          actionId,
          unitUid: actor.uid,
          ledger: energyLedgerRef.current,
          overrideAmount: GUARD_ENERGY_GAIN + (nextUnits[idx].energyRegenTurns > 0 ? nextUnits[idx].energyRegenAmt : 0),
          bonusPct: enRegenBonusPct,
        });
        let updatedGuard = {
          ...nextUnits[idx],
          hp: Math.min(nextUnits[idx].maxHp, nextUnits[idx].hp + startTurnHeal),
          energy: guardEnRes.nextEnergy,
          defBuffPct: Math.max(nextUnits[idx].defBuffPct, GUARD_DEF_BUFF_PCT),
          defBuffTurns: GUARD_DEF_BUFF_TURNS,
          shieldHp: Math.max(nextUnits[idx].shieldHp, guardShield),
          maxShieldHp: Math.max(nextUnits[idx].maxShieldHp, guardShield),
          ...(isExtraTurn
            ? {}
            : {
                atkBuffTurns: Math.max(0, nextUnits[idx].atkBuffTurns - 1),
                spdBuffTurns: Math.max(0, nextUnits[idx].spdBuffTurns - 1),
                critBuffTurns: Math.max(0, nextUnits[idx].critBuffTurns - 1),
                regenTurns: Math.max(0, nextUnits[idx].regenTurns - 1),
                energyRegenTurns: Math.max(0, nextUnits[idx].energyRegenTurns - 1),
                immunityTurns: Math.max(0, nextUnits[idx].immunityTurns - 1),
                invincibleTurns: Math.max(0, nextUnits[idx].invincibleTurns - 1),
                defDebuffTurns: Math.max(0, nextUnits[idx].defDebuffTurns - 1),
                skillCooldown: Math.max(0, nextUnits[idx].skillCooldown - 1),
                globalSkillCooldown: Math.max(0, nextUnits[idx].globalSkillCooldown - 1),
                ultimateCooldown: Math.max(0, nextUnits[idx].ultimateCooldown - 1),
              }),
        };
        if (!isExtraTurn) {
          if (updatedGuard.atkBuffTurns === 0) updatedGuard.atkBuffPct = 0;
          if (updatedGuard.spdBuffTurns === 0) updatedGuard.spdBuffPct = 0;
          if (updatedGuard.critBuffTurns === 0) updatedGuard.critBuffPct = 0;
          if (updatedGuard.regenTurns === 0) updatedGuard.regenPct = 0;
          if (updatedGuard.energyRegenTurns === 0) updatedGuard.energyRegenAmt = 0;
          if (updatedGuard.defDebuffTurns === 0) updatedGuard.defDebuffPct = 0;
          updatedGuard = decayExtendedTrackers(updatedGuard);
        }
        nextUnits[idx] = updatedGuard;
        unitsRef.current = nextUnits;
        setUnitAnim(actor.uid, 'SKILL', Math.round(520 / spdScale));
        spawnPopup(actor.uid, `SHLD+${guardShield}${guardEnRes.gained > 0 ? ` · +${guardEnRes.gained} EN` : ''}`, 'buff');
        spawnVfx(actor.uid, 'SHIELD');
        pushLog(`🛡 ${actor.name} Guard (Shield +${guardShield}, DEF +25%, +${guardEnRes.gained} EN)`);

        timerRef.current = window.setTimeout(() => {
          if (outcomeRef.current !== 'FIGHTING') return;
          next();
        }, Math.round(560 / spdScale));
        return;
      }

      // Prepare actor Energy / Hybrid Cooldowns (ZERO Shared AP)
      const preUnits = turnStartAll.map((u, i) => (i === idx ? { ...actor } : { ...u }));
      if (startTurnHeal > 0) {
        preUnits[idx].hp = Math.min(preUnits[idx].maxHp, preUnits[idx].hp + startTurnHeal);
      }
      const enRegenMult = 1 + (actor.relicBonuses?.energyRegenEffPct || 0) / 100;
      if (preUnits[idx].energyRegenTurns > 0) {
        preUnits[idx].energy = Math.min(100, preUnits[idx].energy + Math.round(preUnits[idx].energyRegenAmt * enRegenMult));
      }
      if (resolvedAction === 'BASIC') {
        const basicEnRes = grantEnergySafely({
          currentEnergy: preUnits[idx].energy,
          source: isExtraTurn ? 'EXTRA_ACTION' : 'BASIC_ATTACK',
          actionId,
          unitUid: actor.uid,
          ledger: energyLedgerRef.current,
          overrideAmount: getCanonicalActionEnergyGain('BASIC'),
          bonusPct: (actor.relicBonuses?.basicEnergyGainPct || 0) + (actor.relicBonuses?.energyRegenEffPct || 0),
        });
        preUnits[idx].energy = basicEnRes.nextEnergy;
      } else if (resolvedAction === 'ACTIVE') {
        const actEnRes = grantEnergySafely({
          currentEnergy: preUnits[idx].energy,
          source: isExtraTurn ? 'EXTRA_ACTION' : 'ACTIVE_SKILL',
          actionId,
          unitUid: actor.uid,
          ledger: energyLedgerRef.current,
          overrideAmount: getCanonicalActionEnergyGain('ACTIVE'),
          bonusPct: actor.relicBonuses?.energyRegenEffPct || 0,
        });
        preUnits[idx].energy = actEnRes.nextEnergy;
        preUnits[idx].skillCooldown = plannedActiveCd;
        preUnits[idx].globalSkillCooldown = plannedGlobalCd;
      } else {
        const consumed = consumeUltimateEnergy(
          preUnits[idx].energy,
          effSkills.ultimateSkill.energyCost ?? DEFAULT_COMBAT_CONFIG.energy.ultimateCost
        );
        preUnits[idx].energy = consumed.nextEnergy;
        preUnits[idx].ultimateCooldown = plannedUltCd;
      }

      let decayed = isExtraTurn
        ? { ...preUnits[idx] }
        : {
            ...preUnits[idx],
            atkBuffTurns: Math.max(0, preUnits[idx].atkBuffTurns - 1),
            defBuffTurns: Math.max(0, preUnits[idx].defBuffTurns - 1),
            spdBuffTurns: Math.max(0, preUnits[idx].spdBuffTurns - 1),
            critBuffTurns: Math.max(0, preUnits[idx].critBuffTurns - 1),
            regenTurns: Math.max(0, preUnits[idx].regenTurns - 1),
            energyRegenTurns: Math.max(0, preUnits[idx].energyRegenTurns - 1),
            immunityTurns: Math.max(0, preUnits[idx].immunityTurns - 1),
            invincibleTurns: Math.max(0, preUnits[idx].invincibleTurns - 1),
            defDebuffTurns: Math.max(0, preUnits[idx].defDebuffTurns - 1),
          };
      if (!isExtraTurn) {
        if (decayed.atkBuffTurns === 0) decayed.atkBuffPct = 0;
        if (decayed.defBuffTurns === 0) decayed.defBuffPct = 0;
        if (decayed.spdBuffTurns === 0) decayed.spdBuffPct = 0;
        if (decayed.critBuffTurns === 0) decayed.critBuffPct = 0;
        if (decayed.regenTurns === 0) decayed.regenPct = 0;
        if (decayed.energyRegenTurns === 0) decayed.energyRegenAmt = 0;
        if (decayed.defDebuffTurns === 0) decayed.defDebuffPct = 0;
        if (resolvedAction !== 'ACTIVE') {
          decayed.skillCooldown = Math.max(0, decayed.skillCooldown - 1);
          decayed.globalSkillCooldown = Math.max(0, decayed.globalSkillCooldown - 1);
        }
        if (resolvedAction !== 'ULTIMATE') {
          decayed.ultimateCooldown = Math.max(0, decayed.ultimateCooldown - 1);
        }
        decayed = decayExtendedTrackers(decayed);
      }
      preUnits[idx] = decayed;
      unitsRef.current = preUnits;

      const isCinematicUlt = resolvedAction === 'ULTIMATE' && hasCinematicUltimate(char.id);
      const allowUltAudio =
        resolvedAction === 'ULTIMATE'
          ? soundFx.shouldPlayUltimateAudio(ultAudioUsedInStageRef.current)
          : true;
      if (resolvedAction === 'ULTIMATE') {
        ultAudioUsedInStageRef.current = true;
      }

      const oooHitIdx =
        char.id === 'PR-005'
          ? (oooHitCountRef.current[actor.uid] = (oooHitCountRef.current[actor.uid] || 0) + 1)
          : 0;

      const attackPalette = resolveRiderAttackPalette(char, actor.formMode || 'BASE');
      const attackVfxType = classifyAttackVfxType({
        actionType: resolvedAction,
        skill,
        skillName: displaySkillName,
        charDef: char,
      });

      // Multi-phase Pose Choreography
      if (resolvedAction === 'BASIC') {
        soundFx.attack();
        const basicPose =
          char.id === 'PR-005'
            ? resolveOooAttackAnim({ action: 'BASIC', hitCount: oooHitIdx, formMode: actor.formMode })
            : 'ATTACK';
        setUnitAnim(actor.uid, 'DASH', Math.round(280 / spdScale));
        if (isOffensiveSkill) {
          spawnAttackPhase(actor.uid, attackVfxType, attackPalette, 'START');
        }
        window.setTimeout(() => {
          if (outcomeRef.current !== 'FIGHTING') return;
          setUnitAnim(actor.uid, basicPose, Math.round(520 / spdScale));
          if (isOffensiveSkill) {
            spawnArenaAttack(attackVfxType, attackPalette, 'HERO_TO_ENEMY');
          }
        }, Math.round(120 / spdScale));
      } else if (resolvedAction === 'ACTIVE') {
        soundFx.skill();
        if (isOffensiveSkill) {
          setUnitAnim(actor.uid, 'DASH', Math.round(280 / spdScale));
          spawnAttackPhase(actor.uid, attackVfxType, attackPalette, 'START');
          window.setTimeout(() => {
            if (outcomeRef.current !== 'FIGHTING') return;
            setUnitAnim(actor.uid, 'SLASH', Math.round(520 / spdScale));
            spawnArenaAttack(attackVfxType, attackPalette, 'HERO_TO_ENEMY');
            triggerArenaImpact({
              shake: skill.target === 'ALL_ENEMIES' && skill.multiplier > 0,
            });
          }, Math.round(120 / spdScale));
        } else {
          setUnitAnim(actor.uid, 'SKILL', Math.round(540 / spdScale));
        }
      } else if (!isCinematicUlt) {
        if (allowUltAudio) {
          soundFx.ultimate();
        }
        setUnitAnim(actor.uid, 'SKILL', Math.round(380 / spdScale));
        if (isOffensiveSkill) {
          spawnAttackPhase(actor.uid, attackVfxType, attackPalette, 'START');
          window.setTimeout(() => {
            if (outcomeRef.current !== 'FIGHTING') return;
            setUnitAnim(actor.uid, 'FINISHER', Math.round(640 / spdScale));
            spawnArenaAttack(attackVfxType, attackPalette, 'HERO_TO_ENEMY');
            triggerArenaImpact({
              shake: true,
              flash: 'amber',
            });
          }, Math.round(200 / spdScale));
        } else {
          triggerArenaImpact({ shake: true, flash: 'amber' });
        }
      } else {
        setUnitAnim(actor.uid, 'SKILL', Math.round(600 / spdScale));
      }

      const contactDelayMs = Math.round(
        (resolvedAction === 'ULTIMATE' && isOffensiveSkill ? 350 : isOffensiveSkill ? 210 : 140) / spdScale
      );

      const resolveImpactAndAdvance = (contactDelay: number, turnEndDelay: number) => {
        window.setTimeout(() => {
          if (outcomeRef.current !== 'FIGHTING') return;
        let nextUnits = unitsRef.current.map((u) => ({ ...u }));
        let dmgSum = 0;
        let consumedStacks = 0;
        const isSupportTarget = !isOffensiveSkill;

        if (isSupportTarget && skill.explicitEffectsOnly) {
          soundFx.buff('sfx');
          spawnVfx(actor.uid, 'SHIELD');
          pushLog(`✦ ${actor.name} ใช้ ${displaySkillName}`);
        } else if (skill.target === 'TEAM_HEAL') {
          soundFx.buff('sfx');
          let sampleHeal = 0;
          nextUnits = nextUnits.map((u) => {
            if (u.side === 'HERO' && u.hp > 0) {
              const healAmt = Math.round((effAtk * 1.15 + u.maxHp * 0.14) * ((skill.healPercent || 22) / 22));
              sampleHeal = healAmt;
              spawnPopup(u.uid, `+${healAmt} · CLEANSE · HoT`, 'heal');
              spawnVfx(u.uid, 'SHIELD');
              return {
                ...u,
                hp: Math.min(u.maxHp, u.hp + healAmt),
                defDebuffPct: 0,
                defDebuffTurns: 0,
                regenPct: Math.max(u.regenPct, 8),
                regenTurns: Math.max(u.regenTurns, 2),
              };
            }
            return u;
          });
          pushLog(`💚 ${actor.name} ใช้ ${displaySkillName} ฟื้นฟูทีม +${sampleHeal} · Cleanse & HoT 2T`);
        } else if (skill.target === 'TEAM_DEF_BUFF' || skill.target === 'TEAM_ATK_BUFF' || skill.target === 'SELF_SHIELD') {
          soundFx.buff('sfx');
          const pct = skill.buffPercent || 22;
          const turns = skill.buffTurns || 2;
          nextUnits = nextUnits.map((u) => {
            if (u.side !== 'HERO' || u.hp <= 0) return u;
            if (skill.target === 'SELF_SHIELD' && u.uid !== actor.uid) return u;
            spawnVfx(u.uid, 'SHIELD');
            if (skill.target === 'TEAM_ATK_BUFF') {
              spawnPopup(u.uid, `ATK+${pct}% · CRIT+15%`, 'buff');
              return {
                ...u,
                atkBuffPct: Math.max(u.atkBuffPct, pct),
                atkBuffTurns: turns,
                spdBuffPct: Math.max(u.spdBuffPct, 15),
                spdBuffTurns: turns,
                critBuffPct: Math.max(u.critBuffPct, 15),
                critBuffTurns: turns,
              };
            }
            const shieldAmt = Math.round(u.maxHp * 0.24);
            spawnPopup(u.uid, `SHLD+${shieldAmt} · DEF+${pct}%`, 'buff');
            return {
              ...u,
              defBuffPct: Math.max(u.defBuffPct, pct),
              defBuffTurns: turns,
              shieldHp: Math.max(u.shieldHp, shieldAmt),
              maxShieldHp: Math.max(u.maxShieldHp, shieldAmt),
              immunityTurns: Math.max(u.immunityTurns, skill.target === 'TEAM_DEF_BUFF' ? 2 : 1),
            };
          });
          pushLog(`✦ ${actor.name} ใช้ ${displaySkillName}`);
        } else {
          const aliveHeroesNow = nextUnits.filter((u) => u.side === 'HERO' && u.hp > 0);
          const aliveEnemies = nextUnits.filter((u) => u.side === 'ENEMY' && u.hp > 0);
          const targets =
            skill.target === 'ALL_ENEMIES'
              ? aliveEnemies.slice(0, skill.maxTargets ?? aliveEnemies.length)
              : aliveEnemies.length > 0
                ? (() => {
                    const picked = resolveSingleEnemyTarget(aliveEnemies, selectedEnemyUidRef.current);
                    return picked ? [picked] : [];
                  })()
                : [];

          const totalMult = skill.multiplier * formUltMult;
          const heroVfx = getElementVfxKind(char.element, false);
          let anyCrit = false;

          if (totalMult <= 0) {
            soundFx.buff('sfx');
            targets.forEach((t) => {
              const tIdx = nextUnits.findIndex((u) => u.uid === t.uid);
              if (tIdx === -1) return;
              const deb = applyHitDebuffsToTarget(nextUnits[tIdx], skill, MODE_UNIT_ADAPTER);
              nextUnits[tIdx] = deb.next;
              spawnAttackPhase(t.uid, 'DEBUFF_SUPPORT_ATTACK', attackPalette, 'IMPACT_END');
              if (deb.tags.length > 0) spawnPopup(t.uid, deb.tags.join(' '), 'damage');
            });
            pushLog(`✦ ${actor.name} ใช้ ${displaySkillName}`);
          } else {
            soundFx.hit();
            targets.forEach((t, targetOrder) => {
              const tIdx = nextUnits.findIndex((u) => u.uid === t.uid);
              if (tIdx === -1) return;
              const isCrit = Math.random() < critChance;
              if (isCrit) anyCrit = true;
              const targetEl = t.enemyDef?.element || t.charDef?.element;
              const cond = computeConditionalDamageMult({
                actor,
                target: nextUnits[tIdx],
                allies: aliveHeroesNow,
                enemies: aliveEnemies,
                skill,
                isUltimate: resolvedAction === 'ULTIMATE',
              });
              consumedStacks = Math.max(consumedStacks, cond.consumedStacks);
              const targetBefore = nextUnits[tIdx];
              const wasDebuffedBefore = targetBefore.defDebuffTurns > 0 || targetBefore.atkDebuffTurns > 0 || targetBefore.spdDebuffTurns > 0 || targetBefore.burnTurns > 0 || targetBefore.vulnTurns > 0 || targetBefore.silenceTurns > 0;
              const wasBurningBefore = targetBefore.burnTurns > 0;
              const wasDefDownBefore = targetBefore.defDebuffTurns > 0;
              const wasMarkedBefore = targetBefore.vulnTurns > 0;
              const hadBuffBefore = targetBefore.atkBuffTurns > 0 || targetBefore.defBuffTurns > 0 || targetBefore.spdBuffTurns > 0 || targetBefore.shieldHp > 0;
              const rb = actor.relicBonuses;
              const bonusDefPen = rb?.defPenPct || 0;
              const relicDmgMult =
                1 +
                (wasDebuffedBefore ? (rb?.debuffedDmgPct || 0) : 0) / 100 +
                (wasBurningBefore ? (rb?.burnDmgPct || 0) : 0) / 100 +
                ((skill.hits ?? 1) > 1 ? (rb?.multiHitDmgPct || 0) : 0) / 100 +
                (getEffectiveUnitSpd(actor) > getEffectiveUnitSpd(targetBefore) ? (rb?.spdDiffDmgPct || 0) : 0) / 100;
              const dmgRes = computeFinalElementalDamage({
                atk: effAtk,
                skillMult: totalMult,
                defenderDef: t.def,
                defDebuffPct: t.defDebuffPct || 0,
                ignoreDefPct: (skill.ignoreDefPct || 0) + bonusDefPen,
                attackerElement: char.element,
                defenderElement: targetEl,
                critMult: isCrit ? critMult : 1,
                extraMult: skillScale * cond.mult * relicDmgMult,
                minDamageFloor: 15,
              });
              const elMult = dmgRes.matchup.multiplier;
              const elTag = dmgRes.matchup.relation === 'OPPOSITE' ? 'COUNTER! ' : elMult >= 1.5 ? 'WEAK! ' : elMult < 1 ? 'RESIST ' : '';
              const dmg = dmgRes.damage;
              let followUpDmg = 0;
              if (skill.followUpMult && skill.followUpMult > 0) {
                const fuMult = 1 + (rb?.followUpDmgPct || 0) / 100;
                followUpDmg = computeFinalElementalDamage({
                  atk: effAtk,
                  skillMult: skill.followUpMult,
                  defenderDef: t.def,
                  defDebuffPct: t.defDebuffPct || 0,
                  ignoreDefPct: (skill.ignoreDefPct || 0) + bonusDefPen,
                  attackerElement: char.element,
                  defenderElement: targetEl,
                  extraMult: fuMult * skillScale,
                  minDamageFloor: 10,
                }).damage;
              }
              let combined = dmg + followUpDmg;
              const enemyShieldRes = applyShieldDamageAbsorption(nextUnits[tIdx].shieldHp, combined);
              const deb = applyHitDebuffsToTarget(
                {
                  ...nextUnits[tIdx],
                  hp: Math.max(0, nextUnits[tIdx].hp - enemyShieldRes.remainingDmg),
                  shieldHp: enemyShieldRes.nextShieldHp,
                  gaugeGuard: enemyShieldRes.nextShieldHp > 0 ? nextUnits[tIdx].gaugeGuard : false,
                  energy: Math.min(100, nextUnits[tIdx].energy + (enemyShieldRes.absorbed > 0 && nextUnits[tIdx].gaugeGuard ? 15 : 5)),
                  anim: 'DAMAGE' as const,
                },
                skill,
                MODE_UNIT_ADAPTER
              );
              if (deb.next.hp > 0 && deb.next.enemyDef?.isBoss) {
                const phaseRes = evaluateBossPhase(deb.next.hp, deb.next.maxHp, deb.next.bossPhase || 1);
                if (phaseRes.triggered) {
                  const pShield = Math.round(deb.next.maxHp * ((phaseRes.shieldPct || 0) / 100));
                  deb.next = {
                    ...deb.next,
                    bossPhase: phaseRes.nextPhase,
                    atkBuffPct: Math.max(deb.next.atkBuffPct, phaseRes.atkBuffPct || 0),
                    atkBuffTurns: Math.max(deb.next.atkBuffTurns, phaseRes.atkBuffTurns || 0),
                    shieldHp: Math.max(deb.next.shieldHp, pShield),
                    maxShieldHp: Math.max(deb.next.maxShieldHp, pShield),
                  };
                  if (phaseRes.label) {
                    spawnPopup(deb.next.uid, phaseRes.label, 'buff');
                    pushLog(`⚠ ${deb.next.name} ${phaseRes.label}`);
                  }
                }
              }
              nextUnits[tIdx] = deb.next;
              const appliedDefDown = Boolean(skill.enemyDefDownPct && skill.enemyDefDownPct > 0);
              const postHit = applyPostHitRelicEffects({
                units: nextUnits,
                actorUid: actor.uid,
                targetUid: t.uid,
                actionType: resolvedAction === 'ULTIMATE' ? 'ULTIMATE' : resolvedAction === 'ACTIVE' ? 'ACTIVE' : 'BASIC',
                isCrit,
                wasDebuffedBefore,
                wasBurningBefore,
                wasDefDownBefore,
                wasMarkedBefore,
                hadBuffBefore,
                dispelledCount: deb.dispelled,
                appliedDefDown,
                targetCount: targets.length,
                adapter: MODE_UNIT_ADAPTER,
                state: relicTriggerRef.current,
                lifestealPct: rb?.lifestealPct || 0,
                damageDealt: combined,
              });
              nextUnits = postHit.units;
              if (postHit.bonusDamage > 0) {
                const bonusIdx = nextUnits.findIndex((u) => u.uid === t.uid);
                if (bonusIdx !== -1) {
                  nextUnits[bonusIdx] = {
                    ...nextUnits[bonusIdx],
                    hp: Math.max(0, nextUnits[bonusIdx].hp - postHit.bonusDamage),
                  };
                  combined += postHit.bonusDamage;
                }
              }
              postHit.popups.forEach((p) => spawnPopup(p.uid, p.text, p.kind));
              postHit.logs.forEach((l) => pushLog(l));
              dmgSum += combined;
              const isKill = nextUnits[tIdx].hp <= 0;
              const isOverkill = isKill && (combined - t.hp) / Math.max(1, t.maxHp) >= 0.25;
              const isLastEnemy = isKill && nextUnits.filter((u) => u.side === 'ENEMY' && u.hp > 0).length === 0;
              const impactType = resolveImpactAttackVfxType(attackVfxType, {
                isCrit,
                isKill,
                isOverkill,
                isLastEnemy,
              });
              setUnitAnim(t.uid, 'DAMAGE', Math.round(380 / spdScale));
              const hitsTag = skill.hits && skill.hits > 1 ? ` x${skill.hits}` : '';
              const debTag = deb.tags.length > 0 ? ` ${deb.tags[0]}` : '';
              spawnPopup(
                t.uid,
                `${isCrit ? 'CRIT! ' : elTag}-${dmg}${hitsTag}${debTag}`,
                isCrit ? 'crit' : 'damage'
              );
              if (followUpDmg > 0) {
                window.setTimeout(() => spawnPopup(t.uid, `VICE -${followUpDmg}`, 'damage'), 140);
              }
              spawnAttackPhase(t.uid, impactType, attackPalette, 'IMPACT_END');
              if (char.id === 'PR-005') {
                spawnVfx(
                  t.uid,
                  resolveOooOnHitVfxKind({
                    action: resolvedAction === 'ULTIMATE' ? 'ULTIMATE' : resolvedAction === 'ACTIVE' ? 'ACTIVE' : 'BASIC',
                    formMode: actor.formMode,
                    isCrit,
                    isWeak: elMult > 1,
                    hitIndex: oooHitIdx,
                    targetIndex: targetOrder,
                  })
                );
              }
            });
            if (anyCrit && resolvedAction === 'BASIC') {
              triggerArenaImpact({ shake: true });
            }
            pushLog(`⚔ ${actor.name} ใช้ ${displaySkillName} สร้างความเสียหาย ${dmgSum.toLocaleString()}`);
          }
        }

        if (skill.grantsSelfInvincibleTurns && skill.grantsSelfInvincibleTurns > 0) {
          const aIdx = nextUnits.findIndex((u) => u.uid === actor.uid);
          if (aIdx !== -1 && nextUnits[aIdx].hp > 0) {
            const aegisShield = Math.round(nextUnits[aIdx].maxHp * 0.35);
            nextUnits[aIdx] = {
              ...nextUnits[aIdx],
              invincibleTurns: Math.max(nextUnits[aIdx].invincibleTurns, skill.grantsSelfInvincibleTurns),
              immunityTurns: Math.max(nextUnits[aIdx].immunityTurns, 2),
              shieldHp: Math.max(nextUnits[aIdx].shieldHp, aegisShield),
              maxShieldHp: Math.max(nextUnits[aIdx].maxShieldHp, aegisShield),
              energyRegenAmt: Math.max(nextUnits[aIdx].energyRegenAmt, 15),
              energyRegenTurns: Math.max(nextUnits[aIdx].energyRegenTurns, 2),
            };
            spawnVfx(actor.uid, 'SHIELD');
            spawnPopup(actor.uid, 'AEGIS · INVINCIBLE!', 'buff');
            pushLog(`★ ${actor.name} เข้าสู่สถานะอมตะ MUTEKI + Aegis Shield (${skill.grantsSelfInvincibleTurns} เทิร์น)!`);
          }
        }

        const util = applySkillUtilityEffects({
          units: nextUnits,
          actorUid: actor.uid,
          skill,
          adapter: MODE_UNIT_ADAPTER,
          totalDamageDealt: dmgSum,
          isSupportAction: isSupportTarget,
          consumedStacks,
          isUltimate: resolvedAction === 'ULTIMATE',
        });
        nextUnits = util.units;
        util.popups.forEach((p) => spawnPopup(p.uid, p.text, popupKindToTone(p.kind)));
        util.logs.forEach((l) => pushLog(l));
        if (util.extraTurnUid) {
          if (tryEnqueueExtraTurn(extraTurnLedgerRef.current, util.extraTurnUid)) {
            pendingBonusTurnUidRef.current = util.extraTurnUid;
          }
        }
        if (util.advanceTeamPct > 0) {
          orderRef.current = advanceSideInTurnOrder(orderRef.current, cursorRef.current, nextUnits, 'HERO');
        }

        const postAction = applyPostActionRelicEffects({
          units: nextUnits,
          actorUid: actor.uid,
          actionType: resolvedAction === 'ULTIMATE' ? 'ULTIMATE' : resolvedAction === 'ACTIVE' ? 'ACTIVE' : 'BASIC',
          didHealAlly: skill.target === 'TEAM_HEAL' || Boolean(skill.healPercent && skill.healPercent > 0),
          didCleanseTeam: Boolean(skill.cleanseTeamDebuffs) || skill.target === 'TEAM_HEAL',
          didCleanseAlly: Boolean(skill.cleanseLowestAlly),
          didGrantShield: Boolean(skill.teamShieldPct || skill.selfShieldPct) || skill.target === 'TEAM_DEF_BUFF' || skill.target === 'SELF_SHIELD',
          didGrantAtkOrDefBuff: Boolean(skill.teamAtkBuffPercent || skill.teamDefBuffPct || skill.selfAtkBuffPct || skill.selfDefBuffPct) || skill.target === 'TEAM_ATK_BUFF' || skill.target === 'TEAM_DEF_BUFF',
          didAdvanceAction: util.advanceTeamPct > 0 || Boolean(skill.actionAdvanceAllyPct || skill.actionAdvanceTeamPct),
          didGrantDmgCut: Boolean(skill.teamDmgCutPct),
          didSpreadBuff: Boolean(skill.spreadBestAllyBuff),
          didGrantSpdBuff: Boolean(skill.teamSpdBuffPct || skill.selfSpdBuffPct),
          lastShieldAmount: Math.round(actor.maxHp * ((skill.teamShieldPct || skill.selfShieldPct || 16) / 100)),
          adapter: MODE_UNIT_ADAPTER,
          state: relicTriggerRef.current,
        });
        nextUnits = postAction.units;
        postAction.popups.forEach((p) => spawnPopup(p.uid, p.text, p.kind));
        postAction.logs.forEach((l) => pushLog(l));

        if (dmgSum > 0) {
          damageRef.current += dmgSum;
          heroDmgRef.current[actor.uid] = (heroDmgRef.current[actor.uid] || 0) + dmgSum;
          setDamageDealt(damageRef.current);
          if (blessingTotals.lifestealPct > 0) {
            const hIdx = nextUnits.findIndex((u) => u.uid === actor.uid);
            if (hIdx !== -1) {
              const heal = Math.max(10, Math.round((dmgSum * blessingTotals.lifestealPct) / 100));
              nextUnits[hIdx].hp = Math.min(nextUnits[hIdx].maxHp, nextUnits[hIdx].hp + heal);
              spawnPopup(actor.uid, `+${heal}`, 'heal');
            }
          }
        }

        unitsRef.current = nextUnits;
        setUnits(nextUnits);

        const enemiesLeft = nextUnits.some((u) => u.side === 'ENEMY' && u.hp > 0);
        if (!enemiesLeft) {
          window.setTimeout(() => finishBattle('VICTORY'), Math.round(360 / spdScale));
        }
      }, contactDelay);

        timerRef.current = window.setTimeout(() => {
          if (outcomeRef.current !== 'FIGHTING') return;
          if (unitsRef.current.some((u) => u.side === 'ENEMY' && u.hp > 0)) {
            next();
          }
        }, turnEndDelay);
      };

      if (isCinematicUlt) {
        const aliveEnemies = unitsRef.current.filter((u) => u.side === 'ENEMY' && u.hp > 0);
        const pickedTargets =
          skill.target === 'ALL_ENEMIES'
            ? aliveEnemies.slice(0, 3)
            : aliveEnemies.length > 0
              ? (() => {
                  const picked = resolveSingleEnemyTarget(aliveEnemies, selectedEnemyUidRef.current);
                  return picked ? [picked] : [];
                })()
              : [];
        const targetEnemies: UltimateTargetEnemy[] = pickedTargets.map((u) => ({
          name: u.name,
          enemyDef: u.enemyDef,
          charDef: u.charDef,
          formMode: u.formMode,
          isRivalRider: u.isRivalRider,
        }));
        const targetUids = pickedTargets.map((u) => u.uid);
        const actorForm = actor.formMode || 'BASE';
        const explosionVariant: 'BASE' | 'MUTEKI' | 'ZEZTZ' =
          char.id === 'PR-L01'
            ? 'ZEZTZ'
            : char.id === 'PR-020M' || (char.id === 'PR-020' && actorForm === 'FINAL')
              ? 'MUTEKI'
              : 'BASE';
        const hasExternalExplosionTail =
          char.id === 'PR-L01' ||
          (char.id === 'PR-020' && actorForm !== 'FINAL') ||
          (char.id === 'PR-019' && actorForm !== 'FINAL') ||
          (char.id === 'PR-005' && actorForm !== 'FINAL') ||
          char.id === 'PR-011';

        setUltimateCutscene({
          charDef: char,
          formMode: actorForm,
          customImageUrl: actor.customImageUrl,
          skillName: displaySkillName,
          targetEnemies,
          targetUids,
          allowAudio: allowUltAudio,
          onDone: () => {
            setUltimateCutscene(null);
            if (outcomeRef.current !== 'FIGHTING') return;
            const s = speedRef.current;
            setUnitAnim(actor.uid, 'FINISHER', Math.round(560 / s));
            targetUids.forEach((uid) =>
              spawnBattleExplosion(uid, explosionVariant, attackPalette.primary, attackPalette.secondary)
            );
            if (isOffensiveSkill) {
              spawnArenaAttack(attackVfxType, attackPalette, 'HERO_TO_ENEMY');
            }
            if (allowUltAudio && !hasExternalExplosionTail) {
              soundFx.explosion();
            }
            triggerArenaImpact({
              shake: true,
              flash: 'amber',
            });
            resolveImpactAndAdvance(Math.round(130 / s), Math.round(740 / s));
          },
        });
      } else {
        resolveImpactAndAdvance(
          contactDelayMs,
          Math.round((resolvedAction === 'ULTIMATE' && isOffensiveSkill ? 960 : resolvedAction === 'ACTIVE' && isOffensiveSkill ? 760 : 680) / spdScale)
        );
      }
    },
    [save.heroes, blessingTotals, finishBattle, pushLog, setUnitAnim, spawnArenaAttack, spawnAttackPhase, spawnBattleExplosion, spawnPopup, spawnVfx, triggerArenaImpact]
  );

  const executeEnemyAction = useCallback(
    (enemyUid: string, next: () => void) => {
      const all = unitsRef.current;
      const idx = all.findIndex((u) => u.uid === enemyUid);
      if (idx === -1 || all[idx].hp <= 0) {
        next();
        return;
      }
      const actor = { ...all[idx] };
      const aliveHeroes = all.filter((u) => u.side === 'HERO' && u.hp > 0);
      if (aliveHeroes.length === 0) {
        finishBattle('DEFEAT');
        return;
      }

      // Start-of-turn Burn / Poison / Bleed DoT ticks on enemy (unified engine)
      const enemyDots = computeStartOfTurnDots({
        maxHp: actor.maxHp,
        isEnemy: true,
        isBoss: Boolean(actor.enemyDef?.isBoss),
        burnTurns: actor.burnTurns,
        poisonTurns: actor.poisonTurns,
        bleedTurns: actor.bleedTurns,
      });
      if (enemyDots.totalDmg > 0) {
        actor.hp = Math.max(0, actor.hp - enemyDots.totalDmg);
        damageRef.current += enemyDots.totalDmg;
        setDamageDealt(damageRef.current);
        spawnVfx(actor.uid, 'FLAME');
        spawnPopup(actor.uid, enemyDots.tags.join(' · '), 'damage');
        pushLog(`🔥 ${actor.name} โดนดาเมจต่อเนื่อง (${enemyDots.tags.join(', ')})`);
        if (actor.hp <= 0) {
          const deadUnits = all.map((u, i) => (i === idx ? actor : { ...u }));
          unitsRef.current = deadUnits;
          setUnits(deadUnits);
          if (!deadUnits.some((u) => u.side === 'ENEMY' && u.hp > 0)) {
            window.setTimeout(() => finishBattle('VICTORY'), Math.round(360 / speedRef.current));
          } else {
            timerRef.current = window.setTimeout(next, Math.round(340 / speedRef.current));
          }
          return;
        }
      }

      if (actor.freezeTurns > 0 || (actor.stunTurns ?? 0) > 0) {
        let frozen = decayExtendedTrackers(actor);
        frozen.skillCooldown = Math.max(0, frozen.skillCooldown - 1);
        frozen.ultimateCooldown = Math.max(0, frozen.ultimateCooldown - 1);
        const frozenUnits = all.map((u, i) => (i === idx ? frozen : { ...u }));
        unitsRef.current = frozenUnits;
        setUnits(frozenUnits);
        spawnPopup(actor.uid, actor.freezeTurns > 0 ? 'FROZEN!' : 'STUNNED!', 'damage');
        pushLog(`⚡ ${actor.name} ติดสถานะควบคุม ข้ามเทิร์นนี้!`);
        timerRef.current = window.setTimeout(next, Math.round(400 / speedRef.current));
        return;
      }

      const wasSilenced = actor.silenceTurns > 0;
      const effEnemyAtk = actor.atk * Math.max(0.45, 1 - (actor.atkDebuffTurns > 0 ? actor.atkDebuffPct : 0) / 100);
      if (wasSilenced) {
        spawnPopup(actor.uid, 'SILENCED', 'damage');
      }

      // Unified Enemy AI via resolveEnemyKit() + chooseUnifiedEnemySkill()
      const enemyKit = actor.enemyDef ? resolveEnemyKit(actor.enemyDef) : null;
      const aliveEnemiesSide = all.filter((u) => u.side === 'ENEMY' && u.hp > 0);
      const allyLowHpRatio = aliveEnemiesSide.reduce(
        (min, e) => Math.min(min, e.hp / Math.max(1, e.maxHp)),
        1
      );
      const chosenMeta = enemyKit
        ? chooseUnifiedEnemySkill({
            actorEnergy: actor.energy,
            actorSkillCooldown: actor.skillCooldown,
            actorUltimateCooldown: actor.ultimateCooldown,
            actorSilenceTurns: actor.silenceTurns,
            actorHpRatio: actor.hp / Math.max(1, actor.maxHp),
            allyLowHpRatio,
            kit: enemyKit,
          })
        : null;
      const chosenSkill = chosenMeta?.skill ?? null;
      const actionSlot = chosenMeta?.slot ?? (!wasSilenced && actor.skillCooldown <= 0 && Math.random() < 0.45 ? 'ACTIVE' : 'BASIC');
      const useSpecial = actionSlot !== 'BASIC';
      if (actionSlot === 'ULTIMATE') {
        actor.energy = 0;
        actor.ultimateCooldown = actor.enemyDef?.isBoss ? 3 : 2;
        actor.skillCooldown = Math.max(0, actor.skillCooldown - 1);
      } else if (actionSlot === 'ACTIVE') {
        actor.energy = Math.min(100, actor.energy + DEFAULT_COMBAT_CONFIG.energy.activeSkillGain);
        actor.skillCooldown = chosenSkill?.cooldownTurns ?? 2;
        actor.ultimateCooldown = Math.max(0, actor.ultimateCooldown - 1);
      } else {
        actor.energy = Math.min(100, actor.energy + DEFAULT_COMBAT_CONFIG.energy.basicAttackGain);
        actor.skillCooldown = Math.max(0, actor.skillCooldown - 1);
        actor.ultimateCooldown = Math.max(0, actor.ultimateCooldown - 1);
      }

      if (chosenSkill?.healSelfPct && chosenSkill.healSelfPct > 0 && actor.hp < actor.maxHp) {
        const hAmt = Math.round(actor.maxHp * (chosenSkill.healSelfPct / 100));
        actor.hp = Math.min(actor.maxHp, actor.hp + hAmt);
        spawnPopup(actor.uid, `+${hAmt} HP`, 'heal');
      }
      if (chosenSkill?.selfShieldPct && chosenSkill.selfShieldPct > 0) {
        const sAmt = Math.round(actor.maxHp * (chosenSkill.selfShieldPct / 100));
        actor.shieldHp = Math.min(Math.round(actor.maxHp * 0.65), Math.max(actor.shieldHp, sAmt));
        actor.maxShieldHp = Math.max(actor.maxShieldHp, actor.shieldHp);
        spawnPopup(actor.uid, `SHD+${sAmt}`, 'buff');
      }

      const isNonAttackTarget =
        chosenSkill?.target === 'SELF' || chosenSkill?.target === 'ALL_ALLIES';
      const isAoe = chosenSkill ? chosenSkill.target === 'ALL' : Boolean(actor.enemyDef?.isBoss && useSpecial);
      const bypassToBack = actionSlot === 'ACTIVE' && (actor.enemyDef?.element === 'Shadow' || actor.enemyDef?.element === 'Psychic');
      const pickedHero =
        chosenSkill?.target === 'LOWEST_HP_HERO'
          ? [...aliveHeroes].sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))[0] ?? null
          : chosenSkill?.target === 'HIGHEST_ATK_HERO'
            ? [...aliveHeroes].sort((a, b) => b.atk - a.atk)[0] ?? null
            : resolveSingleHeroTarget(aliveHeroes, Math.random, {
                preferFrontRow: !bypassToBack,
                bypassToBackRow: bypassToBack,
              });
      const targets = isNonAttackTarget
        ? []
        : isAoe
          ? aliveHeroes
          : chosenSkill?.target === 'TWO'
            ? aliveHeroes.slice(0, 2)
            : pickedHero
              ? [pickedHero]
              : [];
      const mult = chosenSkill
        ? chosenSkill.multiplier
        : useSpecial
          ? actor.enemyDef?.skillMultiplier || 1.45
          : 1.0;

      const isEvoltoApex = isEvoltoBlackHoleBoss(actor.enemyDef);
      const shouldPlayEvoltoCutscene = isEvoltoApex && useSpecial && !evoltoUltShownRef.current;

      const executeEnemyHit = () => {
        if (outcomeRef.current !== 'FIGHTING') return;
        soundFx.hit();
        const nextUnits = unitsRef.current.map((u, i) => (i === idx ? { ...actor } : { ...u }));
        nextUnits[idx].anim = useSpecial ? (isEvoltoApex ? 'FINISHER' : 'SKILL') : 'ATTACK';

        const enemyAtkPalette = resolveRiderAttackPalette(
          actor.charDef,
          actor.formMode || 'BASE',
          actor.enemyDef?.element
        );
        const enemyAtkType: AttackVfxType = useSpecial
          ? isAoe
            ? 'AREA_ATTACK'
            : actor.enemyDef?.isBoss
              ? 'SPECIAL_ATTACK'
              : 'SKILL_ATTACK'
          : 'NORMAL_ATTACK';

        spawnAttackPhase(actor.uid, enemyAtkType, enemyAtkPalette, 'START', true);
        if (useSpecial) {
          spawnArenaAttack(enemyAtkType, enemyAtkPalette, 'ENEMY_TO_HERO');
          triggerArenaImpact({
            shake: Boolean(actor.enemyDef?.isBoss),
            flash: actor.enemyDef?.isBoss ? 'crimson' : undefined,
          });
        }

        if (nextUnits[idx].defDebuffTurns > 0) {
          nextUnits[idx].defDebuffTurns -= 1;
          if (nextUnits[idx].defDebuffTurns === 0) nextUnits[idx].defDebuffPct = 0;
        }
        nextUnits[idx] = decayExtendedTrackers(nextUnits[idx]);

        const enemyHitTeamAuras = computeTeamAuraSummary(aliveHeroes);
        targets.forEach((t) => {
        const tIdx = nextUnits.findIndex((u) => u.uid === t.uid);
        if (tIdx === -1) return;
        const heroTarget = nextUnits[tIdx];
        const targetProfile = heroTarget.charDef
          ? resolveRiderBuffProfile(heroTarget.charDef, heroTarget.formMode || 'BASE')
          : null;
        if (heroTarget.invincibleTurns > 0) {
          nextUnits[tIdx] = {
            ...heroTarget,
            energy: Math.min(100, heroTarget.energy + 10),
            anim: 'DAMAGE',
          };
          spawnPopup(t.uid, 'INVINCIBLE! 0 DMG', 'buff');
          spawnVfx(t.uid, 'SHIELD');
          return;
        }
        const effDef = t.def * (1 + (t.defBuffPct + enemyHitTeamAuras.defPct) / 100);
        const isBossAttacker = Boolean(actor.enemyDef?.isBoss);
        const ryuki4PcCut = heroTarget.hp / Math.max(1, heroTarget.maxHp) < 0.5 && has4PcSet(heroTarget.relic4PcSets, 'ryuki-dragvisor') ? 0.15 : 0;
        const bossCut = isBossAttacker ? (heroTarget.relicBonuses?.bossDmgCutPct || 0) / 100 : 0;
        const dmgCut =
          (targetProfile?.passive === 'IRON_BODY' ? 0.12 : 0) +
          enemyHitTeamAuras.dmgReductionPct / 100 +
          (heroTarget.dmgCutTurns > 0 ? heroTarget.dmgCutPct / 100 : 0) +
          bossCut +
          ryuki4PcCut;
        const enemyDmgRes = computeFinalElementalDamage({
          atk: effEnemyAtk,
          skillMult: mult * (isAoe ? 0.72 : 1),
          defenderDef: effDef,
          attackerElement: actor.enemyDef?.element || actor.charDef?.element,
          defenderElement: heroTarget.charDef?.element,
          extraMult: Math.max(0.35, 1 - dmgCut),
          minDamageFloor: 10,
        });
        const rawDmg = enemyDmgRes.damage;
        const shieldRes = applyShieldDamageAbsorption(heroTarget.shieldHp, rawDmg);
        const gaugeGuardBonusEn = heroTarget.gaugeGuard && shieldRes.absorbed > 0 ? 10 : 0;
        let nextHp = Math.max(0, heroTarget.hp - shieldRes.remainingDmg);

        let extraLifeLeft = heroTarget.extraLife;
        if (nextHp === 0 && extraLifeLeft) {
          nextHp = Math.max(60, Math.round(heroTarget.maxHp * 0.4));
          extraLifeLeft = false;
          spawnPopup(t.uid, `EXTRA LIFE +${nextHp}!`, 'heal');
        }

        let revived = heroTarget.reviveUsed;
        if (nextHp === 0 && !revived && targetProfile?.passive === 'FINAL_FORM_REVIVE') {
          nextHp = Math.max(60, Math.round(heroTarget.maxHp * 0.35));
          revived = true;
          spawnPopup(t.uid, `AUTO-REVIVE +${nextHp}!`, 'heal');
        }

        let nextHeroDebuffed = heroTarget;
        if (chosenSkill?.debuffs && chosenSkill.debuffs.length > 0 && heroTarget.immunityTurns <= 0 && nextHp > 0) {
          const dTags: string[] = [];
          for (const d of chosenSkill.debuffs) {
            if ((d.chancePct ?? 100) < 100 && Math.random() * 100 >= (d.chancePct ?? 100)) continue;
            if (isDebuffResisted({ kind: d.kind, targetEffectResPct: heroTarget.relicBonuses?.effectResPct, targetIsBoss: false })) {
              dTags.push('RESIST');
              continue;
            }
            const val = d.valuePct ?? 20;
            const turns = Math.max(1, d.turns);
            if (d.kind === 'BURN') { nextHeroDebuffed = { ...nextHeroDebuffed, burnTurns: Math.max(nextHeroDebuffed.burnTurns, turns) }; dTags.push('BURN'); }
            else if (d.kind === 'POISON') { nextHeroDebuffed = { ...nextHeroDebuffed, poisonTurns: Math.max(nextHeroDebuffed.poisonTurns, turns) }; dTags.push('PSN'); }
            else if (d.kind === 'BLEED') { nextHeroDebuffed = { ...nextHeroDebuffed, bleedTurns: Math.max(nextHeroDebuffed.bleedTurns, turns) }; dTags.push('BLD'); }
            else if (d.kind === 'ATK_DOWN') { nextHeroDebuffed = { ...nextHeroDebuffed, atkDebuffPct: Math.max(nextHeroDebuffed.atkDebuffPct, val), atkDebuffTurns: Math.max(nextHeroDebuffed.atkDebuffTurns, turns) }; dTags.push(`ATK-`); }
            else if (d.kind === 'DEF_DOWN') { nextHeroDebuffed = { ...nextHeroDebuffed, defDebuffPct: Math.max(nextHeroDebuffed.defDebuffPct, val), defDebuffTurns: Math.max(nextHeroDebuffed.defDebuffTurns, turns) }; dTags.push(`DEF-`); }
            else if (d.kind === 'SPD_DOWN') { nextHeroDebuffed = { ...nextHeroDebuffed, spdDebuffPct: Math.max(nextHeroDebuffed.spdDebuffPct, val), spdDebuffTurns: Math.max(nextHeroDebuffed.spdDebuffTurns, turns) }; dTags.push(`SPD-`); }
            else if (d.kind === 'HEAL_BLOCK') { nextHeroDebuffed = { ...nextHeroDebuffed, healBlockPct: Math.max(nextHeroDebuffed.healBlockPct, val), healBlockTurns: Math.max(nextHeroDebuffed.healBlockTurns, turns) }; dTags.push('HEAL-BLK'); }
            else if (d.kind === 'SILENCE_BUFF') { nextHeroDebuffed = { ...nextHeroDebuffed, silenceTurns: Math.max(nextHeroDebuffed.silenceTurns, turns) }; dTags.push('SILENCE'); }
            else if (d.kind === 'FREEZE') { nextHeroDebuffed = { ...nextHeroDebuffed, freezeTurns: Math.max(nextHeroDebuffed.freezeTurns, turns) }; dTags.push('FREEZE'); }
            else if (d.kind === 'MARK_VULN') { nextHeroDebuffed = { ...nextHeroDebuffed, vulnPct: Math.max(nextHeroDebuffed.vulnPct, val), vulnTurns: Math.max(nextHeroDebuffed.vulnTurns, turns) }; dTags.push('MARK'); }
          }
          if (dTags.length > 0) spawnPopup(t.uid, dTags.join(' '), 'damage');
        }

        const dmgTakenEnRes = grantEnergySafely({
          currentEnergy: heroTarget.energy,
          source: 'DAMAGE_TAKEN',
          actionId: `m-ehit-${actor.uid}-${roundRef.current}-${actionSeqRef.current}`,
          unitUid: t.uid,
          ledger: energyLedgerRef.current,
          overrideAmount: DEFAULT_COMBAT_CONFIG.energy.damageTakenGain + gaugeGuardBonusEn,
        });
        nextUnits[tIdx] = {
          ...nextHeroDebuffed,
          hp: nextHp,
          shieldHp: shieldRes.nextShieldHp,
          gaugeGuard: shieldRes.nextShieldHp > 0 ? heroTarget.gaugeGuard : false,
          extraLife: extraLifeLeft,
          reviveUsed: revived,
          energy: dmgTakenEnRes.nextEnergy,
          anim: 'DAMAGE',
        };
        if (shieldRes.absorbed > 0 && shieldRes.remainingDmg === 0) {
          spawnPopup(
            t.uid,
            gaugeGuardBonusEn > 0 ? `GUARD -${shieldRes.absorbed} +10 EN` : `SHIELD -${shieldRes.absorbed}`,
            'buff'
          );
          spawnVfx(t.uid, 'SHIELD');
        } else {
          spawnPopup(
            t.uid,
            shieldRes.absorbed > 0 ? `-${shieldRes.remainingDmg} (SHLD-${shieldRes.absorbed})` : `-${shieldRes.remainingDmg}`,
            'damage'
          );
          spawnAttackPhase(t.uid, enemyAtkType, enemyAtkPalette, 'IMPACT_END', true);
        }

        // Reflect Barrier (Mao Prism Barrier)
        if (heroTarget.reflectTurns > 0 && heroTarget.reflectPct > 0 && rawDmg > 0 && nextUnits[idx].hp > 0) {
          const reflectDmg = Math.max(12, Math.round((rawDmg * heroTarget.reflectPct) / 100));
          nextUnits[idx] = {
            ...nextUnits[idx],
            hp: Math.max(0, nextUnits[idx].hp - reflectDmg),
            anim: 'DAMAGE',
          };
          damageRef.current += reflectDmg;
          heroDmgRef.current[t.uid] = (heroDmgRef.current[t.uid] || 0) + reflectDmg;
          setDamageDealt(damageRef.current);
          spawnPopup(actor.uid, `REFLECT -${reflectDmg}`, 'damage');
        }

        const defRelicRes = applyOnHitRelicDefenses({
          defender: nextUnits[tIdx],
          attacker: nextUnits[idx],
          shieldWasHit: shieldRes.absorbed > 0,
          state: relicTriggerRef.current,
        });
        nextUnits[tIdx] = defRelicRes.nextDefender;
        nextUnits[idx] = defRelicRes.nextAttacker;
        if (defRelicRes.crystalCounterDmg > 0) {
          damageRef.current += defRelicRes.crystalCounterDmg;
          heroDmgRef.current[t.uid] = (heroDmgRef.current[t.uid] || 0) + defRelicRes.crystalCounterDmg;
          setDamageDealt(damageRef.current);
        }
        defRelicRes.popups.forEach((p) => spawnPopup(p.uid, p.text, p.kind));

        // Counter Stance (Kabuto Ult guaranteed) or Passive Rider Counter (35%)
        const guaranteedCounter = heroTarget.counterTurns > 0;
        const passiveCounter = !guaranteedCounter && targetProfile?.passive === 'RIDER_COUNTER' && Math.random() < 0.35;
        if (nextHp > 0 && (guaranteedCounter || passiveCounter) && nextUnits[idx].hp > 0) {
          const counterBonusMult = 1 + (heroTarget.relicBonuses?.counterDmgPct || 0) / 100;
          const counterDmg = Math.max(25, Math.round(nextUnits[tIdx].atk * (guaranteedCounter ? 1.0 : 0.55) * counterBonusMult));
          nextUnits[idx] = {
            ...nextUnits[idx],
            hp: Math.max(0, nextUnits[idx].hp - counterDmg),
            anim: 'DAMAGE',
          };
          damageRef.current += counterDmg;
          heroDmgRef.current[t.uid] = (heroDmgRef.current[t.uid] || 0) + counterDmg;
          setDamageDealt(damageRef.current);
          spawnPopup(actor.uid, `COUNTER -${counterDmg}`, 'crit');
          const counterPal = resolveRiderAttackPalette(t.charDef, t.formMode || 'BASE');
          spawnAttackPhase(actor.uid, 'CRITICAL_HIT', counterPal, 'IMPACT_END');
          if (t.charDef?.id === 'PR-005') {
            spawnVfx(actor.uid, 'OOO_TORA_CLAW');
          }
        }
      });

        pushLog(`💥 ${actor.name} โจมตี${isAoe ? 'หมู่' : ''}!`);
        unitsRef.current = nextUnits;
        setUnits(nextUnits);

        const enemiesLeft = nextUnits.some((u) => u.side === 'ENEMY' && u.hp > 0);
        const heroesLeft = nextUnits.some((u) => u.side === 'HERO' && u.hp > 0);
        timerRef.current = window.setTimeout(() => {
          unitsRef.current = unitsRef.current.map((u) => ({ ...u, anim: 'IDLE' }));
          setUnits(unitsRef.current);
          if (!enemiesLeft) {
            finishBattle('VICTORY');
            return;
          }
          if (!heroesLeft) {
            finishBattle('DEFEAT');
            return;
          }
          next();
        }, Math.round(460 / speedRef.current));
      };

      if (shouldPlayEvoltoCutscene && actor.enemyDef) {
        evoltoUltShownRef.current = true;
        const primaryHero = targets[0] || aliveHeroes[0];
        setEvoltoCutscene({
          bossName: actor.name,
          skillName: 'SINGULARITY COLLAPSE',
          enemyDef: actor.enemyDef,
          targetHeroes: [
            {
              name: primaryHero.name,
              charDef: primaryHero.charDef,
              formMode: primaryHero.formMode,
              customImageUrl: primaryHero.customImageUrl,
            },
          ],
          onDone: () => {
            setEvoltoCutscene(null);
            executeEnemyHit();
          },
        });
      } else {
        executeEnemyHit();
      }
    },
    [
      finishBattle,
      pushLog,
      spawnPopup,
      spawnVfx,
      triggerArenaImpact,
    ]
  );

  const chooseAutoAction = useCallback((hero: CombatUnit): ActionKind => {
    const settings = combatSettingsRef.current;
    const activeQueueMode = config.isRepeatBattle ? 'REPEAT' : 'NORMAL';
    const preset = resolveActivePresetForMode(settings, modeScope, activeQueueMode);
    const effSkills = hero.charDef ? getEffectiveSkills(hero.charDef, hero.formMode || 'BASE') : null;
    const allUnits = unitsRef.current;
    const toEval = (u: CombatUnit) => ({
      uid: u.uid,
      charId: u.charDef?.id,
      side: u.side,
      hp: u.hp,
      maxHp: u.maxHp,
      atk: u.atk,
      energy: u.energy,
      skillCooldown: u.skillCooldown,
      globalSkillCooldown: u.globalSkillCooldown,
      ultimateCooldown: u.ultimateCooldown,
      row: u.row,
      silenceTurns: u.silenceTurns,
      freezeTurns: u.freezeTurns,
      stunTurns: u.stunTurns,
      isBoss: Boolean(u.enemyDef?.isBoss),
      tauntTurns: u.tauntTurns,
      defDebuffTurns: u.defDebuffTurns,
      atkDebuffTurns: u.atkDebuffTurns,
      burnTurns: u.burnTurns,
      poisonTurns: u.poisonTurns,
      bleedTurns: u.bleedTurns,
      markTurns: u.vulnTurns,
      shockTurns: u.shockTurns,
    });
    const activePartyIds = allUnits
      .filter((u) => u.side === 'HERO' && u.charDef?.id)
      .map((u) => u.charDef!.id);
    const decision = selectSkillFromQueue({
      actor: toEval(hero),
      charDef: hero.charDef,
      activePartyIds,
      basicSkill: effSkills?.basicSkill,
      activeSkill: effSkills?.activeSkill,
      ultimateSkill: effSkills?.ultimateSkill,
      aliveEnemies: allUnits.filter((u) => u.side === 'ENEMY' && u.hp > 0).map(toEval),
      aliveHeroes: allUnits.filter((u) => u.side === 'HERO' && u.hp > 0).map(toEval),
      entries: preset?.entries,
      preferredEnemyUid: selectedEnemyUidRef.current,
      executedEntryIds: new Set<string>(),
      cursor: queueCursorRef.current,
    });
    if (
      decision.targetUid &&
      allUnits.some((u) => u.uid === decision.targetUid && u.side === 'ENEMY' && u.hp > 0)
    ) {
      selectedEnemyUidRef.current = decision.targetUid;
    }
    pushLog(
      `[R${roundRef.current} · ${decision.source === 'QUEUE' ? (decision.didLoop ? 'QUEUE↻' : 'QUEUE') : 'AUTO'}] ${hero.name} → ${decision.entryName || decision.action}`
    );
    return decision.action;
  }, [config.isRepeatBattle, modeScope, pushLog]);

  const stepTurn = useCallback(
    (idx: number, rnd: number) => {
      timerRef.current = null;
      if (outcomeRef.current !== 'FIGHTING') return;
      if (pausedRef.current) {
        cursorRef.current = idx;
        roundRef.current = rnd;
        return;
      }

      const queuedBonusUid = popNextLivingExtraTurn(extraTurnLedgerRef.current, unitsRef.current);
      if (queuedBonusUid) {
        pendingBonusTurnUidRef.current = null;
        const bonusUnit = unitsRef.current.find((u) => u.uid === queuedBonusUid && u.hp > 0);
        if (bonusUnit) {
          isCurrentActionExtraTurnRef.current = true;
          setActiveUid(queuedBonusUid);
          const resumeRegular = () => {
            isCurrentActionExtraTurnRef.current = false;
            stepTurnRef.current(idx, rnd);
          };
          if (bonusUnit.side === 'HERO') {
            if (!autoRef.current) {
              manualAdvanceRef.current = resumeRegular;
              setWaitingHeroUid(queuedBonusUid);
              return;
            }
            timerRef.current = window.setTimeout(() => {
              executeHeroAction(queuedBonusUid, chooseAutoAction(bonusUnit), resumeRegular);
            }, Math.round(210 / speedRef.current));
          } else {
            timerRef.current = window.setTimeout(() => {
              executeEnemyAction(queuedBonusUid, resumeRegular);
            }, Math.round(230 / speedRef.current));
          }
          return;
        }
      }
      isCurrentActionExtraTurnRef.current = false;

      const order = orderRef.current;
      if (idx >= order.length) {
        const nextRound = rnd + 1;
        if (config.maxWaves && nextRound > config.maxWaves) {
          finishBattle(config.isRaid ? 'VICTORY' : 'DEFEAT');
          return;
        }
        roundRef.current = nextRound;
        setRoundNum(nextRound);
        resetExtraTurnLedgerForNewRound(extraTurnLedgerRef.current);
        const refreshed = buildRoundTurnOrder(unitsRef.current, getEffectiveUnitSpd);
        orderRef.current = refreshed;
        stepTurnRef.current(0, nextRound);
        return;
      }

      const uid = order[idx];
      const unit = unitsRef.current.find((u) => u.uid === uid);
      if (!unit || unit.hp <= 0) {
        stepTurnRef.current(idx + 1, rnd);
        return;
      }

      cursorRef.current = idx;
      roundRef.current = rnd;
      setActiveUid(uid);

      const advance = () => stepTurnRef.current(idx + 1, rnd);

      if (unit.side === 'HERO') {
        if (!autoRef.current) {
          manualAdvanceRef.current = advance;
          setWaitingHeroUid(uid);
          return;
        }
        timerRef.current = window.setTimeout(() => {
          executeHeroAction(uid, chooseAutoAction(unit), advance);
        }, Math.round(210 / speedRef.current));
      } else {
        timerRef.current = window.setTimeout(() => {
          executeEnemyAction(uid, advance);
        }, Math.round(230 / speedRef.current));
      }
    },
    [chooseAutoAction, config.isRaid, config.maxWaves, executeEnemyAction, executeHeroAction, finishBattle]
  );

  stepTurnRef.current = stepTurn;
  const buildInitialUnitsRef = useRef(buildInitialUnits);
  const finishBattleRef = useRef(finishBattle);
  buildInitialUnitsRef.current = buildInitialUnits;
  finishBattleRef.current = finishBattle;

  useEffect(() => {
    relicTriggerRef.current = createRelicTriggerState();
    extraTurnLedgerRef.current = createExtraTurnLedger();
    energyLedgerRef.current = createEnergyGrantLedger();
    queueCursorRef.current = createPersistentQueueCursor();
    actionSeqRef.current = 0;
    actionLockRef.current = createActionExecutionLock();
    isCurrentActionExtraTurnRef.current = false;
    const rawInitial = buildInitialUnitsRef.current();
    const startRelicRes = applyBattleStartRelicEffects(rawInitial);
    const initial = startRelicRes.units;
    startRelicRes.logs.forEach((l) => pushLog(l));
    unitsRef.current = initial;
    setUnits(initial);
    setSelectedEnemyUid(initial.find((u) => u.side === 'ENEMY' && u.hp > 0)?.uid ?? null);
    const order = buildRoundTurnOrder(initial, getEffectiveUnitSpd);
    orderRef.current = order;
    pendingBonusTurnUidRef.current = null;
    manualAdvanceRef.current = null;
    outcomeRef.current = 'FIGHTING';
    setOutcome('FIGHTING');
    damageRef.current = 0;
    heroDmgRef.current = {};
    setDamageDealt(0);
    roundRef.current = 1;
    setRoundNum(1);

    const hasHeroes = initial.some((u) => u.side === 'HERO');
    if (!hasHeroes) {
      finishBattleRef.current('DEFEAT');
      return;
    }

    timerRef.current = window.setTimeout(() => {
      stepTurnRef.current(0, 1);
    }, 380);

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (autoBattle && waitingHeroUid && outcome === 'FIGHTING' && !isPaused) {
      const hero = unitsRef.current.find((u) => u.uid === waitingHeroUid);
      if (hero) {
        setWaitingHeroUid(null);
        const advance = manualAdvanceRef.current ?? (() => stepTurnRef.current(cursorRef.current + 1, roundRef.current));
        manualAdvanceRef.current = null;
        executeHeroAction(hero.uid, chooseAutoAction(hero), advance);
      }
    }
  }, [autoBattle, waitingHeroUid, outcome, isPaused, chooseAutoAction, executeHeroAction]);

  const handleManualAction = (act: ActionKind) => {
    if (!waitingHeroUid) return;
    const token = tryAcquireActionLock(actionLockRef.current);
    if (token === null) return;
    const uid = waitingHeroUid;
    setWaitingHeroUid(null);
    const baseAdvance = manualAdvanceRef.current ?? (() => stepTurnRef.current(cursorRef.current + 1, roundRef.current));
    manualAdvanceRef.current = null;
    if (controlMode === 'HYBRID') {
      setManualOverrideArmed(false);
    }
    const heroName = unitsRef.current.find((u) => u.uid === uid)?.name || 'HERO';
    pushLog(`[R${roundRef.current} · MANUAL] ${heroName} → ${act}`);
    executeHeroAction(uid, act, () => {
      releaseActionLock(actionLockRef.current, token);
      baseAdvance();
    });
  };

  const heroesList = units.filter((u) => u.side === 'HERO');
  const enemiesList = units.filter((u) => u.side === 'ENEMY');
  const waitingHero = waitingHeroUid ? units.find((u) => u.uid === waitingHeroUid) : null;

  const computeRemainingHpRatio = () => {
    const totalMax = heroesList.reduce((s, h) => s + h.maxHp, 0);
    const totalCur = heroesList.reduce((s, h) => s + h.hp, 0);
    return totalMax > 0 ? Math.max(0.15, totalCur / totalMax) : 1;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-1.5 sm:p-4 pl-safe pr-safe pt-safe pb-safe">
      <div
        className={`mode-battle-shell relative w-full max-w-6xl 2xl:max-w-[1260px] h-[95dvh] sm:h-[90dvh] max-h-[820px] bg-[#090B10] border-2 border-[#D9B675] shadow-2xl flex flex-col overflow-hidden ${
          arenaShake ? 'animate-arena-shake' : ''
        }`}
      >
        <img
          src={config.backgroundImage}
          alt={config.stageTitle}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-bottom pixelated opacity-70 pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090E]/90 via-[#08090E]/35 to-[#08090E]/85 pointer-events-none" />
        {arenaFlash && (
          <div
            className={`pointer-events-none absolute inset-0 z-30 animate-arena-flash ${
              arenaFlash === 'crimson'
                ? 'bg-rose-500/30'
                : arenaFlash === 'violet'
                  ? 'bg-fuchsia-500/30'
                  : 'bg-amber-300/25'
            }`}
          />
        )}

        {/* Top Combat Header */}
        <div className="mode-battle-header relative z-20 px-2.5 sm:px-5 py-1 sm:py-2 bg-[#0E1324]/95 border-b border-[#D9B675]/40 flex flex-nowrap items-center justify-between gap-1.5 sm:gap-3 shrink-0 overflow-hidden">
          <div className="min-w-0 flex-1">
            <div className="text-[9.5px] sm:text-[10px] font-mono text-[#D9B675] uppercase truncate leading-tight">{config.modeTitle}</div>
            <div className="battle-stage-title text-xs sm:text-base font-bold text-white truncate leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
              {config.stageTitle} · WAVE {roundNum}{config.maxWaves ? `/${config.maxWaves}` : ''}
            </div>
          </div>

          <div className="flex flex-nowrap items-center gap-1 sm:gap-1.5 shrink-0">
            {config.isRaid && (
              <div className="px-1.5 sm:px-2 py-0.5 sm:py-1 bg-rose-950/90 border border-rose-500/70 text-[10px] sm:text-xs font-mono font-bold text-rose-200 tabular-nums whitespace-nowrap">
                DMG {damageDealt.toLocaleString()}
              </div>
            )}
            {outcome === 'FIGHTING' && units.length > 0 && (() => {
              const preview = getTurnOrderPreview(
                orderRef.current,
                cursorRef.current,
                units,
                getEffectiveUnitSpd,
                4
              );
              if (preview.length === 0) return null;
              return (
                <div className="hidden md:flex items-center gap-0.5 px-1.5 py-0.5 bg-[#090C18] border border-cyan-500/40 shrink-0">
                  <span className="text-[8.5px] font-mono text-slate-400 mr-0.5">SPD</span>
                  {preview.map((slot, sIdx) => (
                    <span
                      key={`${slot.uid}-${sIdx}`}
                      className={`px-1 text-[8.5px] font-mono font-bold border truncate max-w-[54px] ${
                        slot.isCurrent
                          ? 'bg-amber-400 text-[#090B14] border-amber-200'
                          : slot.side === 'HERO'
                            ? 'bg-cyan-950/90 text-cyan-200 border-cyan-500/50'
                            : 'bg-rose-950/90 text-rose-200 border-rose-500/50'
                      }`}
                    >
                      {slot.label.split(' ')[0]}
                    </span>
                  ))}
                </div>
              );
            })()}
            <button
              onClick={() => {
                soundFx.tap();
                setIsPaused((p) => {
                  const nextP = !p;
                  pausedRef.current = nextP || showQueueModal;
                  if (!nextP && !showQueueModal && outcomeRef.current === 'FIGHTING' && !waitingHeroUid) {
                    stepTurnRef.current(cursorRef.current, roundRef.current);
                  }
                  return nextP;
                });
              }}
              className="battle-ctrl-btn min-h-[28px] sm:min-h-[34px] px-2 sm:px-2.5 bg-[#4C1D95] text-white text-[10.5px] sm:text-xs font-bold pixel-btn inline-flex items-center gap-1 cursor-pointer"
            >
              {isPaused ? <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> : <Pause className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
              <span>{isPaused ? 'RESUME' : 'PAUSE'}</span>
            </button>
            <button
              onClick={() => {
                soundFx.tap();
                setSpeedMult((s) => (s === 1 ? 2 : 1));
              }}
              className="battle-ctrl-btn min-h-[28px] sm:min-h-[34px] px-2 sm:px-2.5 bg-[#0284C7] text-white text-[10.5px] sm:text-xs font-bold pixel-btn inline-flex items-center gap-1 cursor-pointer"
            >
              <FastForward className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>{speedMult}x</span>
            </button>
            <button
              onClick={() => {
                soundFx.tap();
                cycleControlMode();
              }}
              className={`battle-ctrl-btn min-h-[28px] sm:min-h-[34px] px-2 sm:px-2.5 text-[10.5px] sm:text-xs font-bold pixel-btn cursor-pointer ${
                controlMode === 'AUTO'
                  ? 'bg-emerald-600 text-white'
                  : controlMode === 'HYBRID'
                    ? 'bg-cyan-600 text-white'
                    : 'bg-amber-500 text-[#090B10]'
              }`}
              title="Cycle AUTO / HYBRID (Auto + Manual Override) / MANUAL"
            >
              {controlMode}
            </button>
            {controlMode === 'HYBRID' && (
              <button
                onClick={() => {
                  soundFx.tap();
                  setManualOverrideArmed((v) => !v);
                }}
                className={`battle-ctrl-btn min-h-[28px] sm:min-h-[34px] px-2 text-[10px] sm:text-[11px] font-bold pixel-btn cursor-pointer ${
                  manualOverrideArmed ? 'bg-amber-400 text-[#090B10] animate-pulse' : 'bg-[#1E2336] text-cyan-200'
                }`}
              >
                {manualOverrideArmed ? 'NEXT:MAN' : 'OVERRIDE'}
              </button>
            )}
            <button
              onClick={() => {
                soundFx.tap();
                setShowQueueModal(true);
              }}
              className={`battle-ctrl-btn min-h-[28px] sm:min-h-[34px] px-2 text-[10px] sm:text-xs font-bold pixel-btn inline-flex items-center gap-1 cursor-pointer ${
                config.isRepeatBattle
                  ? 'bg-purple-900/90 hover:bg-purple-800 text-purple-200'
                  : 'bg-[#1E293B] hover:bg-[#334155] text-cyan-200'
              }`}
            >
              <ListOrdered className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">{config.isRepeatBattle ? 'RPT 10' : 'NRM 3'}</span>
            </button>
            <button
              onClick={() => {
                soundFx.tap();
                setShowCombatLog((v) => !v);
              }}
              className={`battle-ctrl-btn min-h-[28px] sm:min-h-[34px] px-2 text-[10px] sm:text-xs font-bold pixel-btn inline-flex items-center gap-1 cursor-pointer ${
                showCombatLog ? 'bg-indigo-600 text-white' : 'bg-[#1E2336] text-slate-200'
              }`}
            >
              <ScrollText className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">LOG</span>
            </button>
            <button
              onClick={() => {
                if (timerRef.current) window.clearTimeout(timerRef.current);
                config.onCancel();
              }}
              className="battle-ctrl-btn min-h-[28px] sm:min-h-[34px] px-2 sm:px-2.5 bg-rose-800 hover:bg-rose-700 text-white text-[10.5px] sm:text-xs font-bold pixel-btn inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>ถอยทัพ</span>
            </button>
          </div>
        </div>

        {config.subtitle && (
          <div className="relative z-20 px-3 py-0.5 sm:py-1 bg-[#14182B]/90 border-b border-white/10 text-[10px] sm:text-[11px] font-mono text-amber-200 text-center truncate shrink-0">
            {config.subtitle}
          </div>
        )}
        {outcome === 'FIGHTING' && units.length > 0 && (() => {
          const preview = getTurnOrderPreview(
            orderRef.current,
            cursorRef.current,
            units,
            getEffectiveUnitSpd,
            6
          );
          if (preview.length === 0) return null;
          return (
            <div className="relative z-20 px-2.5 sm:px-5 py-0.5 bg-[#0A0E1C]/90 border-b border-white/10 flex items-center justify-center gap-1 overflow-x-auto no-scrollbar shrink-0">
              <span className="text-[8px] font-mono text-slate-400 mr-0.5 shrink-0">SPD</span>
              {preview.map((slot, sIdx) => (
                <span
                  key={`${slot.uid}-${sIdx}`}
                  className={`px-1 py-0 text-[8px] sm:text-[9px] font-mono font-bold border truncate max-w-[58px] sm:max-w-[78px] shrink-0 ${
                    slot.isCurrent
                      ? 'bg-amber-400 text-[#090B14] border-amber-200'
                      : slot.side === 'HERO'
                        ? 'bg-cyan-950/90 text-cyan-200 border-cyan-500/60'
                        : 'bg-rose-950/90 text-rose-200 border-rose-500/60'
                  } ${slot.isNextRound ? 'opacity-60' : ''}`}
                >
                  {slot.label.split(' ')[0]}
                </span>
              ))}
            </div>
          );
        })()}

        {/* Combat Floor */}
        <div className="mode-battle-floor relative z-10 flex-1 min-h-0 flex items-end justify-between gap-2 sm:gap-6 px-2.5 sm:px-8 pt-1 sm:pt-2 pb-2 sm:pb-8 lg:pb-12 max-w-5xl mx-auto w-full">
          {beamFx && <ArenaBeamFx key={beamFx.id} direction={beamFx.direction} tone={beamFx.tone} />}
          {arenaAttackFx && (
            <ArenaAttackTravelVfx
              key={arenaAttackFx.id}
              kind={arenaAttackFx.kind}
              palette={arenaAttackFx.palette}
              direction={arenaAttackFx.direction}
            />
          )}
          {/* Left: Player Squad */}
          <div className="w-[47%] flex flex-row items-end justify-evenly gap-1 sm:gap-4">
            {heroesList.map((hero) => {
              const hpPct = Math.max(0, Math.round((hero.hp / hero.maxHp) * 100));
              const isAct = hero.uid === activeUid;
              const uPop = popups.filter((p) => p.uid === hero.uid);
              const uVfx = vfxList.filter((v) => v.uid === hero.uid);
              const visualBuffs = resolveUnitVisualBuffs(hero);
              const buffBursts = extractBuffBurstsFromPopups(uPop, hero.charDef);
              const motion =
                hero.anim === 'RUN' || hero.anim === 'DASH'
                  ? 'animate-hero-dash z-20'
                  : hero.anim === 'ATTACK'
                    ? 'animate-hero-attack z-20'
                    : hero.anim === 'SLASH'
                      ? 'animate-hero-slash z-20'
                      : hero.anim === 'SKILL'
                        ? 'animate-skill-leap z-20'
                        : hero.anim === 'FINISHER'
                          ? 'animate-hero-finisher z-30'
                          : hero.anim === 'DAMAGE'
                            ? 'animate-hit-shake'
                            : '';
              return (
                <div
                  key={hero.uid}
                  className={`relative flex flex-col items-center ${motion} ${hero.hp <= 0 ? 'opacity-25 grayscale' : ''}`}
                >
                  {uPop.map((p) => (
                    <div
                      key={p.id}
                      className={`animate-float-damage pointer-events-none absolute -top-6 left-1/2 z-30 font-mono font-bold text-xs sm:text-sm whitespace-nowrap drop-shadow-[0_2px_0_#000] ${
                        p.tone === 'heal'
                          ? 'text-emerald-300'
                          : p.tone === 'buff'
                            ? 'text-sky-300'
                            : p.tone === 'crit'
                              ? 'text-amber-300'
                              : 'text-rose-200'
                      }`}
                    >
                      {p.text}
                    </div>
                  ))}
                  {uVfx.map((v) => (
                    <div key={v.id} className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none">
                      <PixelImpactVfx kind={v.kind} />
                    </div>
                  ))}
                  {attackPhaseFx
                    .filter((fx) => fx.unitUid === hero.uid)
                    .map((fx) => (
                      <UnitAttackPhaseVfx
                        key={fx.id}
                        kind={fx.kind}
                        palette={fx.palette}
                        mode={fx.mode}
                        flipX={fx.flipX}
                      />
                    ))}

                  <div className="battle-hp-unit w-14 sm:w-24 lg:w-28 bg-[#090A0F]/95 border border-black/90 p-0.5 mb-0.5 space-y-0.5 shadow-md">
                    <div className="battle-hp-bar h-1.5 sm:h-2.5 bg-[#2A1920]">
                      <div className="h-full bg-emerald-400 transition-all" style={{ width: `${hpPct}%` }} />
                    </div>
                    {hero.shieldHp > 0 && (
                      <div className="h-0.5 sm:h-1 bg-[#0C1D33]" title={`Shield: ${hero.shieldHp}`}>
                        <div
                          className="h-full bg-sky-400 transition-all"
                          style={{
                            width: `${Math.min(100, Math.round((hero.shieldHp / Math.max(1, hero.maxShieldHp || hero.maxHp * 0.3)) * 100))}%`,
                          }}
                        />
                      </div>
                    )}
                    <div className="h-0.5 sm:h-1 bg-[#12192A]">
                      <div className="h-full bg-sky-400 transition-all" style={{ width: `${hero.energy}%` }} />
                    </div>
                  </div>
                  <div className="battle-enemy-name text-[9px] sm:text-[10px] font-mono text-white truncate max-w-[78px] sm:max-w-[96px] drop-shadow-[0_1px_0_#000] mb-0.5">
                    {hero.name}
                  </div>
                  <div className={`relative flex flex-col items-center ${isAct ? 'drop-shadow-[0_0_16px_rgba(250,204,21,0.9)]' : ''}`}>
                    {isAct && (
                      <div className="text-center text-[8.5px] sm:text-[9px] font-mono font-bold text-amber-300 animate-bounce leading-none mb-0.5">
                        ▼ ACT
                      </div>
                    )}
                    <UnitBuffVfxOverlay
                      activeIds={visualBuffs.activeIds}
                      auraId={visualBuffs.auraId}
                      passiveId={visualBuffs.passiveId}
                      burstEvents={buffBursts}
                      alive={hero.hp > 0}
                    >
                      <span className="battle-sprite-unit inline-flex">
                        <PixelSprite
                          character={hero.charDef}
                          mode="BATTLE"
                          anim={hero.anim}
                          size={136}
                          formMode={hero.formMode || 'BASE'}
                          customImageUrl={hero.customImageUrl}
                        />
                      </span>
                    </UnitBuffVfxOverlay>
                    <div
                      aria-hidden="true"
                      className="battle-shadow-unit pointer-events-none w-12 sm:w-20 lg:w-24 h-1.5 sm:h-2 -mt-1.5 rounded-full bg-black/60 blur-[2px]"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Enemies / Evolto Boss / Rival Riders */}
          <div className="w-[47%] flex flex-row items-end justify-evenly gap-1 sm:gap-5">
            {enemiesList.map((en) => {
              const hpPct = Math.max(0, Math.round((en.hp / en.maxHp) * 100));
              const isAct = en.uid === activeUid;
              const uPop = popups.filter((p) => p.uid === en.uid);
              const uVfx = vfxList.filter((v) => v.uid === en.uid);
              const enVisualBuffs = resolveUnitVisualBuffs(en);
              const enBuffBursts = extractBuffBurstsFromPopups(uPop, en.charDef);
              const motion =
                en.anim === 'ATTACK' || en.anim === 'SLASH' || en.anim === 'SKILL' || en.anim === 'FINISHER'
                  ? 'animate-enemy-attack z-20'
                  : en.anim === 'DAMAGE'
                    ? 'animate-hit-shake'
                    : '';
              const unitExplosions = battleExplosions.filter((e) => e.uid === en.uid);

              const isSelectedTarget =
                en.hp > 0 &&
                (selectedEnemyUid === en.uid ||
                  (!enemiesList.some((e) => e.uid === selectedEnemyUid && e.hp > 0) &&
                    en.uid === resolveSingleEnemyTarget(enemiesList.filter((e) => e.hp > 0), null)?.uid));

              return (
                <div
                  key={en.uid}
                  onClick={() => {
                    if (en.hp > 0) {
                      soundFx.tap();
                      setSelectedEnemyUid(en.uid);
                    }
                  }}
                  className={`relative flex flex-col items-center ${en.hp > 0 ? 'cursor-pointer' : ''} ${
                    isSelectedTarget && !autoBattle ? 'ring-1 ring-amber-400/90 bg-amber-500/10 px-1' : ''
                  } ${motion}`}
                  title={en.hp > 0 ? 'คลิกเพื่อเลือกเป้าหมาย' : undefined}
                >
                  {uPop.map((p) => (
                    <div
                      key={p.id}
                      className={`animate-float-damage pointer-events-none absolute -top-6 left-1/2 z-30 font-mono font-bold text-xs sm:text-sm whitespace-nowrap drop-shadow-[0_2px_0_#000] ${
                        p.tone === 'crit' ? 'text-amber-300' : 'text-white'
                      }`}
                    >
                      {p.text}
                    </div>
                  ))}
                  {uVfx.map((v) => (
                    <div key={v.id} className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none">
                      <PixelImpactVfx kind={v.kind} />
                    </div>
                  ))}
                  {attackPhaseFx
                    .filter((fx) => fx.unitUid === en.uid)
                    .map((fx) => (
                      <UnitAttackPhaseVfx
                        key={fx.id}
                        kind={fx.kind}
                        palette={fx.palette}
                        mode={fx.mode}
                        flipX={fx.flipX}
                        sizeClassName={en.enemyDef?.isBoss ? 'w-[195%] h-[195%]' : 'w-[185%] h-[185%]'}
                      />
                    ))}
                  {unitExplosions.map((exp) => (
                    <div key={exp.id} className="absolute inset-0 flex items-center justify-center z-40 pointer-events-none">
                      <PixelExplosionEffect
                        compact
                        hideLabel
                        isMuteki={exp.variant === 'MUTEKI'}
                        isZeztz={exp.variant === 'ZEZTZ'}
                        accentPrimary={
                          exp.accentPrimary ||
                          (exp.variant === 'ZEZTZ'
                            ? '#EF4444'
                            : exp.variant === 'MUTEKI'
                              ? '#FACC15'
                              : '#EC4899')
                        }
                        accentSecondary={
                          exp.accentSecondary ||
                          (exp.variant === 'ZEZTZ'
                            ? '#2DD4BF'
                            : exp.variant === 'MUTEKI'
                              ? '#EC4899'
                              : '#22D3EE')
                        }
                      />
                    </div>
                  ))}

                  <div className={`flex flex-col items-center ${en.hp <= 0 ? 'opacity-25 grayscale' : ''}`}>
                    <div className={`${en.enemyDef?.isBoss ? 'battle-hp-boss' : 'battle-hp-unit'} w-16 sm:w-28 lg:w-32 bg-[#090A0F]/95 border border-black/90 p-0.5 mb-0.5 shadow-md`}>
                      <div className="battle-hp-bar h-1.5 sm:h-2.5 bg-[#2B1720]">
                        <div className="h-full bg-rose-500 transition-all" style={{ width: `${hpPct}%` }} />
                      </div>
                    </div>
                    <div className="battle-enemy-name text-[9px] sm:text-[10px] font-mono text-rose-200 truncate max-w-[96px] sm:max-w-[124px] drop-shadow-[0_1px_0_#000]">
                      {en.enemyDef?.isBoss ? 'BOSS ' : ''}
                      {en.name}
                    </div>
                    <div className="text-[8.5px] sm:text-[9px] font-mono text-slate-300 tabular-nums drop-shadow-[0_1px_0_#000]">
                      {en.hp.toLocaleString()}/{en.maxHp.toLocaleString()}
                    </div>
                    <div className={`relative flex flex-col items-center ${isAct ? 'drop-shadow-[0_0_16px_rgba(244,63,94,0.9)]' : ''}`}>
                      {isAct && (
                        <div className="text-center text-[8.5px] sm:text-[9px] font-mono font-bold text-rose-300 animate-bounce leading-none mb-0.5">
                          ▼ ACT
                        </div>
                      )}
                      {en.isRivalRider && en.charDef ? (
                        <UnitBuffVfxOverlay
                          activeIds={enVisualBuffs.activeIds}
                          auraId={enVisualBuffs.auraId}
                          passiveId={null}
                          burstEvents={enBuffBursts}
                          alive={en.hp > 0}
                        >
                          <span className="battle-sprite-unit inline-flex">
                            <PixelSprite
                              character={en.charDef}
                              mode="BATTLE"
                              anim={en.anim}
                              size={136}
                              flipX
                              formMode={en.formMode || 'BASE'}
                            />
                          </span>
                        </UnitBuffVfxOverlay>
                      ) : (
                        <UnitBuffVfxOverlay
                          activeIds={enVisualBuffs.activeIds}
                          auraId={null}
                          passiveId={null}
                          burstEvents={enBuffBursts}
                          alive={en.hp > 0}
                          scaleClassName={en.enemyDef?.isBoss ? 'w-[148%] h-[148%]' : 'w-[154%] h-[154%]'}
                        >
                          <span className={en.enemyDef?.isBoss ? 'battle-sprite-boss inline-flex' : 'battle-sprite-unit inline-flex'}>
                            <PixelSprite
                              enemy={en.enemyDef}
                              anim={en.anim}
                              size={en.enemyDef?.isBoss ? 156 : 128}
                            />
                          </span>
                        </UnitBuffVfxOverlay>
                      )}
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none h-1.5 sm:h-2 -mt-1.5 rounded-full bg-black/60 blur-[2px] ${
                          en.enemyDef?.isBoss
                            ? 'battle-shadow-boss w-16 sm:w-28 lg:w-32'
                            : 'battle-shadow-unit w-12 sm:w-20 lg:w-24'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Manual Tactical Hand (Floating at top of floor to prevent squeezing bottom HUD) */}
          {outcome === 'FIGHTING' && waitingHero && !autoBattle && waitingHero.charDef && (() => {
            const waitingFormDef = getRiderFormDef(waitingHero.charDef.id);
            const isFinal = waitingHero.formMode === 'FINAL' && Boolean(waitingFormDef);
            const waitingSkills = getEffectiveSkills(waitingHero.charDef, isFinal ? 'FINAL' : 'BASE');
            const activeName =
              isFinal && waitingFormDef ? waitingFormDef.enhancedSkillName : waitingSkills.activeSkill.name;
            const ultName =
              isFinal && waitingFormDef ? waitingFormDef.enhancedUltimateName : waitingSkills.ultimateSkill.name;
            const activeCdTurns = getCanonicalActiveCooldown(waitingHero.charDef, waitingSkills.activeSkill);
            const globalCdTurns = getCanonicalGlobalCooldown(waitingHero.charDef, waitingSkills.activeSkill);
            const ultCdTurns = getCanonicalUltimateCooldown(waitingHero.charDef, waitingSkills.ultimateSkill);
            const isSilenced = waitingHero.silenceTurns > 0;
            const activeBlockedByCd = waitingHero.skillCooldown > 0;
            const activeBlockedByGcd = waitingHero.globalSkillCooldown > 0;
            const ultBlockedByCd = waitingHero.ultimateCooldown > 0;
            return (
            <div className="battle-tactical-hand absolute top-1 inset-x-2 sm:inset-x-4 z-30 mx-auto max-w-2xl bg-[#0D1120]/95 border border-[#D9B675]/80 p-1.5 sm:p-2 shadow-[0_8px_28px_rgba(0,0,0,0.9)]">
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] sm:text-xs mb-1 pb-0.5 sm:pb-1 border-b border-white/10">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-amber-300">เทิร์นของ {waitingHero.name}</span>
                  {waitingHero.row && (
                    <span className={`px-1 text-[9px] font-mono font-bold border ${waitingHero.row === 'FRONT' ? 'bg-cyan-950 text-cyan-300 border-cyan-500/50' : 'bg-amber-950 text-amber-300 border-amber-500/50'}`}>
                      {waitingHero.row === 'FRONT' ? 'FRONT +DEF' : 'BACK +ATK'}
                    </span>
                  )}
                </div>
                <span className="font-mono text-sky-300">
                  {activeBlockedByGcd ? `GCD ${waitingHero.globalSkillCooldown}T · ` : ''}
                  {ultBlockedByCd ? `ULT CD ${waitingHero.ultimateCooldown}T · ` : ''}
                  EN {waitingHero.energy}/100
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                <button
                  onClick={() => handleManualAction('BASIC')}
                  className="battle-tactical-card p-2 bg-[#161C33] hover:bg-[#1E2642] border border-cyan-500/40 text-left cursor-pointer"
                >
                  <div className="text-[10.5px] sm:text-xs font-bold text-cyan-200 inline-flex items-center gap-1">
                    <Swords className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> Basic (+{getCanonicalActionEnergyGain('BASIC')} EN)
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-slate-300 truncate">NO CD · {waitingSkills.basicSkill.name}</div>
                </button>
                <button
                  disabled={activeBlockedByCd || activeBlockedByGcd || isSilenced}
                  onClick={() => handleManualAction('ACTIVE')}
                  className="battle-tactical-card p-2 bg-[#161C33] hover:bg-[#1E2642] border border-amber-500/40 text-left cursor-pointer disabled:opacity-40"
                >
                  <div
                    className={`text-[10.5px] sm:text-xs font-bold inline-flex items-center gap-1 ${
                      activeCdTurns >= 4 ? 'text-amber-300' : 'text-amber-200'
                    }`}
                  >
                    <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> Active (CD {activeCdTurns}T)
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-slate-300 truncate">
                    {isSilenced
                      ? 'Silenced'
                      : activeBlockedByCd
                        ? `CD ${waitingHero.skillCooldown}T`
                        : activeBlockedByGcd
                          ? `GCD ${waitingHero.globalSkillCooldown}T`
                          : `${activeName} · GCD ${globalCdTurns}T`}
                  </div>
                </button>
                <button
                  disabled={waitingHero.energy < 100 || ultBlockedByCd || isSilenced}
                  onClick={() => handleManualAction('ULTIMATE')}
                  className="battle-tactical-card p-2 bg-[#2B1221] hover:bg-[#3B172C] border border-rose-500/60 text-left cursor-pointer disabled:opacity-40"
                >
                  <div className="text-[10.5px] sm:text-xs font-bold text-rose-200 inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> Ult (CD {ultCdTurns}T)
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-slate-300 truncate">
                    {ultBlockedByCd ? `CD ${waitingHero.ultimateCooldown}T` : ultName}
                  </div>
                </button>
                <button
                  onClick={() => handleManualAction('GUARD')}
                  className="battle-tactical-card p-2 bg-[#161C33] hover:bg-[#1E2642] border border-emerald-500/40 text-left cursor-pointer"
                >
                  <div className="text-[10.5px] sm:text-xs font-bold text-emerald-200 inline-flex items-center gap-1">
                    <Shield className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> Guard (+{GUARD_ENERGY_GAIN} EN)
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-slate-300 truncate">Shield +14% · DEF +25%</div>
                </button>
              </div>
            </div>
            );
          })()}
        </div>

        {/* HSR-Style Bottom Party Cards & Buff Strip */}
        {outcome === 'FIGHTING' && heroesList.length > 0 && (
          <div className="battle-party-grid relative z-20 px-2 sm:px-4 pb-1 pt-1 grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 no-scrollbar shrink-0">
            {heroesList.map((hero) => {
              const hpPct = Math.max(0, Math.round((hero.hp / Math.max(1, hero.maxHp)) * 100));
              const isAct = hero.uid === activeUid;
              const teamAuraIds = computeTeamAuraSummary(heroesList.filter((h) => h.hp > 0)).auraIds;
              const heroBuffs = buildUnitActiveBuffBadges({
                charDef: hero.charDef,
                formMode: hero.formMode,
                atkBuffPct: hero.atkBuffPct,
                atkBuffTurns: hero.atkBuffTurns,
                defBuffPct: hero.defBuffPct,
                defBuffTurns: hero.defBuffTurns,
                spdBuffPct: hero.spdBuffPct,
                spdBuffTurns: hero.spdBuffTurns,
                critBuffPct: hero.critBuffPct,
                critBuffTurns: hero.critBuffTurns,
                shieldHp: hero.shieldHp,
                regenPct: hero.regenPct,
                regenTurns: hero.regenTurns,
                energyRegenAmt: hero.energyRegenAmt,
                energyRegenTurns: hero.energyRegenTurns,
                immunityTurns: hero.immunityTurns,
                invincibleTurns: hero.invincibleTurns,
                reviveUsed: hero.reviveUsed,
                teamAuraIds,
                dmgCutPct: hero.dmgCutPct,
                dmgCutTurns: hero.dmgCutTurns,
                reflectPct: hero.reflectPct,
                reflectTurns: hero.reflectTurns,
                tauntTurns: hero.tauntTurns,
                counterTurns: hero.counterTurns,
                gaugeGuard: hero.gaugeGuard,
                extraLife: hero.extraLife,
                stackCount: hero.stackCount,
              });

              return (
                <div
                  key={hero.uid}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    soundFx.tap();
                    setInspectBuffTarget({ uid: hero.uid });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      soundFx.tap();
                      setInspectBuffTarget({ uid: hero.uid });
                    }
                  }}
                  title="กดเพื่อดูรายละเอียดบัฟและสถานะของตัวละคร"
                  className={`battle-party-card bg-[#0E1324]/95 border p-1.5 cursor-pointer transition-colors hover:border-cyan-400/75 ${
                    isAct
                      ? 'border-[#FDE68A] shadow-[0_0_8px_rgba(253,230,138,0.35)]'
                      : 'border-[#2E3859]'
                  } ${hero.hp <= 0 ? 'opacity-45 grayscale' : ''}`}
                >
                  <div className="battle-party-card-header flex items-center justify-between gap-1 text-[9.5px] sm:text-[10px] mb-0.5 sm:mb-1">
                    <span className="font-bold text-white truncate uppercase inline-flex items-center gap-1 min-w-0">
                      {hero.charDef && <RoleIcon role={hero.charDef.role} size={13} glow={false} />}
                      <span className="truncate">{hero.name}</span>
                    </span>
                    <div className="flex items-center gap-1 font-mono text-[8px] sm:text-[9px] tabular-nums shrink-0">
                      {hero.row && (
                        <span className={`px-0.5 border ${hero.row === 'FRONT' ? 'text-cyan-300 border-cyan-500/40' : 'text-amber-300 border-amber-500/40'}`}>
                          {hero.row === 'FRONT' ? 'F' : 'B'}
                        </span>
                      )}
                      <span className={hero.skillCooldown > 0 ? 'text-sky-300' : 'text-emerald-300'}>
                        C{hero.skillCooldown}
                      </span>
                      {hero.globalSkillCooldown > 0 && (
                        <span className="text-rose-300">G{hero.globalSkillCooldown}</span>
                      )}
                      <span className={hero.ultimateCooldown > 0 ? 'text-amber-400' : 'text-amber-300'}>
                        {hero.ultimateCooldown > 0 ? `U${hero.ultimateCooldown}` : `EN${hero.energy}`}
                      </span>
                    </div>
                  </div>
                  <div className="battle-party-card-hp relative h-2.5 sm:h-3.5 bg-[#080A12] border border-white/15 overflow-hidden mb-0.5 sm:mb-1">
                    <div
                      className="h-full bg-emerald-500 transition-all"
                      style={{ width: `${hpPct}%` }}
                    />
                    {hero.shieldHp > 0 && (
                      <div
                        className="absolute inset-y-0 left-0 bg-sky-400/55 border-r border-sky-200 pointer-events-none transition-all"
                        style={{
                          width: `${Math.min(100, Math.round((hero.shieldHp / Math.max(1, hero.maxHp)) * 100))}%`,
                        }}
                      />
                    )}
                    <span className="absolute inset-0 flex items-center justify-center text-[8px] sm:text-[9px] font-mono tabular-nums font-bold text-white drop-shadow-[0_1px_1px_#000]">
                      {hero.hp}/{hero.maxHp}
                      {hero.shieldHp > 0 ? ` (+${hero.shieldHp})` : ''}
                    </span>
                  </div>
                  <BattleBuffStrip
                    buffs={heroBuffs}
                    maxVisible={5}
                    onInspect={(buffId) => {
                      soundFx.tap();
                      setInspectBuffTarget({ uid: hero.uid, focusBuffId: buffId });
                    }}
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Bottom Combat Feed */}
        <div className="relative z-20 px-3 py-1 sm:py-1.5 bg-[#0C101E]/95 border-t border-white/10 flex items-center justify-between gap-2 text-[10.5px] sm:text-[11px] font-mono shrink-0">
          <span className="text-amber-200 truncate">{logs[0]}</span>
          <span className="text-slate-400 shrink-0 tabular-nums">TOTAL DMG: {damageDealt.toLocaleString()}</span>
        </div>

        {/* Level Complete / Battle Results Overlay */}
        {outcome !== 'FIGHTING' && (() => {
          const hpLeftPct = Math.round(computeRemainingHpRatio() * 100);
          const allAlive = heroesList.length > 0 && heroesList.every((h) => h.hp > 0);
          const stars =
            outcome === 'VICTORY'
              ? allAlive && (roundNum <= 6 || hpLeftPct >= 55)
                ? 3
                : allAlive || hpLeftPct >= 50
                  ? 2
                  : 1
              : 0;
          const topDmg = Math.max(0, ...heroesList.map((h) => heroDmgRef.current[h.uid] || 0));
          let mvpTaken = false;

          return (
            <div className="absolute inset-0 z-30 bg-[#05070E]/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5">
              <div className="w-full max-w-lg max-h-[94dvh] bg-[#101424] border-2 border-[#D9B675] shadow-[0_24px_60px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden">
                <div
                  className={`compact-modal-header px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 ${
                    outcome === 'VICTORY'
                      ? 'bg-gradient-to-r from-[#2A1D0B] via-[#1B172E] to-[#121933]'
                      : 'bg-gradient-to-r from-[#2D0E16] via-[#1C1224] to-[#111526]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 sm:w-10 sm:h-10 shrink-0 border-2 flex items-center justify-center ${
                        outcome === 'VICTORY'
                          ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                          : 'bg-rose-500/15 border-rose-400 text-rose-300'
                      }`}
                    >
                      {outcome === 'VICTORY' ? <Trophy className="w-4 h-4 sm:w-5 sm:h-5" /> : <Skull className="w-4 h-4 sm:w-5 sm:h-5" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono text-[#D9B675] uppercase truncate">
                        {config.modeTitle}
                      </div>
                      <h3
                        className={`text-base sm:text-xl font-bold leading-tight ${
                          outcome === 'VICTORY' ? 'text-amber-300' : 'text-rose-400'
                        }`}
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {outcome === 'VICTORY' ? 'LEVEL COMPLETE' : config.isRaid ? 'RAID FINISHED' : 'DEFEAT'}
                      </h3>
                      <p className="text-[11px] sm:text-xs text-slate-300 truncate">{config.stageTitle}</p>
                    </div>
                  </div>

                  {outcome === 'VICTORY' && (
                    <div className="flex items-center gap-1 shrink-0 bg-[#090C16]/85 border border-white/10 px-2.5 py-1.5">
                      {[1, 2, 3].map((i) => (
                        <Star
                          key={i}
                          className={`w-4 h-4 ${
                            i <= stars ? 'text-amber-400 fill-amber-400' : 'text-slate-700 fill-slate-800'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="compact-modal-body flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5 sm:space-y-3">
                  <div className="grid grid-cols-3 gap-2 bg-[#0B0E1A] border border-white/10 p-2 text-center text-xs font-mono">
                    <div>
                      <div className="text-[10px] text-slate-400">DAMAGE</div>
                      <div className="text-amber-300 font-bold tabular-nums mt-0.5">
                        {damageDealt.toLocaleString()}
                      </div>
                    </div>
                    <div className="border-x border-white/10">
                      <div className="text-[10px] text-slate-400">WAVES</div>
                      <div className="text-sky-300 font-bold tabular-nums mt-0.5">{roundNum}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">SQUAD HP</div>
                      <div className="text-emerald-300 font-bold tabular-nums mt-0.5">{hpLeftPct}%</div>
                    </div>
                  </div>

                  <div className="results-squad-grid grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {heroesList.map((hero) => {
                      const dmg = heroDmgRef.current[hero.uid] || 0;
                      const isMvp = outcome === 'VICTORY' && topDmg > 0 && dmg === topDmg && !mvpTaken;
                      if (isMvp) mvpTaken = true;
                      const hpPct = hero.maxHp > 0 ? Math.max(0, Math.round((hero.hp / hero.maxHp) * 100)) : 0;

                      return (
                        <div
                          key={hero.uid}
                          className={`results-squad-card p-2 border flex sm:flex-col items-center gap-2 ${
                            isMvp ? 'bg-[#181B33] border-amber-400/80' : 'bg-[#12172A] border-white/10'
                          } ${hero.hp <= 0 ? 'opacity-60' : ''}`}
                        >
                          <div className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 bg-[#090C16] border border-white/10 flex items-center justify-center">
                            <PixelSprite
                              character={hero.charDef}
                              mode="BATTLE"
                              anim={outcome === 'VICTORY' && hero.hp > 0 ? 'VICTORY' : 'IDLE'}
                              size={36}
                              formMode={hero.formMode || 'BASE'}
                              customImageUrl={hero.customImageUrl}
                            />
                          </div>
                          <div className="min-w-0 flex-1 sm:w-full">
                            <div className="flex items-center justify-between gap-1 text-[11px]">
                              <span className="font-bold text-white truncate">{hero.name}</span>
                              {isMvp && (
                                <span className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold text-amber-300 shrink-0">
                                  <Crown className="w-2.5 h-2.5" /> MVP
                                </span>
                              )}
                            </div>
                            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums mt-0.5">
                              <span>HP {hpPct}%</span>
                              <span className="text-amber-200">{dmg.toLocaleString()}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="compact-modal-footer px-4 py-3 bg-[#0C101E] border-t border-white/10 shrink-0">
                  <button
                    onClick={() => {
                      soundFx.tap();
                      config.onFinish({
                        outcome,
                        damageDealt,
                        remainingHpRatio: computeRemainingHpRatio(),
                        turnsUsed: roundNum,
                      });
                    }}
                    className="compact-modal-btn w-full min-h-[44px] bg-gradient-to-r from-[#D9B675] to-[#F3CF86] hover:brightness-105 text-[#090B14] font-bold text-xs sm:text-sm pixel-btn cursor-pointer whitespace-nowrap"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {outcome === 'VICTORY' || config.isRaid ? 'รับรางวัล & ดำเนินการต่อ →' : 'กลับหน้าโหมด'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {ultimateCutscene && (
        <UltimateCutscene
          character={ultimateCutscene.charDef}
          formMode={ultimateCutscene.formMode}
          customImageUrl={ultimateCutscene.customImageUrl}
          skillName={ultimateCutscene.skillName}
          speedMultiplier={speedMult}
          targetEnemies={ultimateCutscene.targetEnemies}
          allowAudio={ultimateCutscene.allowAudio}
          onComplete={ultimateCutscene.onDone}
        />
      )}
      {evoltoCutscene && (
        <EvoltoUltimateCutscene
          bossName={evoltoCutscene.bossName}
          skillName={evoltoCutscene.skillName}
          enemyDef={evoltoCutscene.enemyDef}
          targetHeroes={evoltoCutscene.targetHeroes}
          speedMultiplier={speedMult}
          allowAudio
          onComplete={evoltoCutscene.onDone}
        />
      )}
      {inspectBuffTarget && (() => {
        const inspectedUnit = heroesList.find((h) => h.uid === inspectBuffTarget.uid);
        if (!inspectedUnit) return null;
        const prog = inspectedUnit.charDef ? save.heroes[inspectedUnit.charDef.id] : null;
        const teamAuraIds = computeTeamAuraSummary(heroesList.filter((h) => h.hp > 0)).auraIds;
        const modalTarget: HeroBuffInspectorTarget = {
          name: inspectedUnit.name,
          role: inspectedUnit.charDef?.role,
          element: inspectedUnit.charDef?.element,
          level: prog?.level,
          hp: inspectedUnit.hp,
          maxHp: inspectedUnit.maxHp,
          shieldHp: inspectedUnit.shieldHp,
          energy: inspectedUnit.energy,
          atk: inspectedUnit.atk,
          def: inspectedUnit.def,
          spd: inspectedUnit.spd,
          defDebuffPercent: inspectedUnit.defDebuffPct,
          defDebuffTurns: inspectedUnit.defDebuffTurns,
          focusBuffId: inspectBuffTarget.focusBuffId,
          buffs: buildUnitActiveBuffBadges({
            charDef: inspectedUnit.charDef,
            formMode: inspectedUnit.formMode,
            atkBuffPct: inspectedUnit.atkBuffPct,
            atkBuffTurns: inspectedUnit.atkBuffTurns,
            defBuffPct: inspectedUnit.defBuffPct,
            defBuffTurns: inspectedUnit.defBuffTurns,
            spdBuffPct: inspectedUnit.spdBuffPct,
            spdBuffTurns: inspectedUnit.spdBuffTurns,
            critBuffPct: inspectedUnit.critBuffPct,
            critBuffTurns: inspectedUnit.critBuffTurns,
            shieldHp: inspectedUnit.shieldHp,
            regenPct: inspectedUnit.regenPct,
            regenTurns: inspectedUnit.regenTurns,
            energyRegenAmt: inspectedUnit.energyRegenAmt,
            energyRegenTurns: inspectedUnit.energyRegenTurns,
            immunityTurns: inspectedUnit.immunityTurns,
            invincibleTurns: inspectedUnit.invincibleTurns,
            reviveUsed: inspectedUnit.reviveUsed,
            teamAuraIds,
            dmgCutPct: inspectedUnit.dmgCutPct,
            dmgCutTurns: inspectedUnit.dmgCutTurns,
            reflectPct: inspectedUnit.reflectPct,
            reflectTurns: inspectedUnit.reflectTurns,
            tauntTurns: inspectedUnit.tauntTurns,
            counterTurns: inspectedUnit.counterTurns,
            gaugeGuard: inspectedUnit.gaugeGuard,
            extraLife: inspectedUnit.extraLife,
            stackCount: inspectedUnit.stackCount,
          }),
        };
        return (
          <HeroBuffDetailModal
            key={`${inspectedUnit.uid}-${inspectBuffTarget.focusBuffId || 'all'}`}
            target={modalTarget}
            onClose={() => setInspectBuffTarget(null)}
          />
        );
      })()}
      {showCombatLog && (
        <div className="fixed right-2 bottom-20 z-[80] w-64 sm:w-80 max-h-48 bg-[#0B0F1A]/95 border border-cyan-400/50 p-2 shadow-xl flex flex-col">
          <div className="flex items-center justify-between text-[10px] font-mono font-bold text-cyan-300 border-b border-white/10 pb-1 mb-1">
            <span>COMBAT LOG · {modeScope} R{roundNum}</span>
            <button onClick={() => setShowCombatLog(false)} className="text-slate-400 hover:text-white cursor-pointer">✕</button>
          </div>
          <div className="overflow-y-auto space-y-0.5 text-[9.5px] font-mono text-slate-200">
            {logs.map((entry, idx) => (
              <div key={idx} className="leading-snug border-b border-white/5 pb-0.5">
                {entry}
              </div>
            ))}
          </div>
        </div>
      )}
      {showQueueModal && (
        <SkillQueueModal
          isOpen={showQueueModal}
          modeScope={modeScope}
          defaultQueueMode={config.isRepeatBattle ? 'REPEAT' : 'NORMAL'}
          teamIds={save.teamIds}
          combatSettings={combatSettings}
          onSave={updateCombatSettings}
          onClose={() => {
            setShowQueueModal(false);
            pausedRef.current = isPaused;
            if (!isPaused && outcomeRef.current === 'FIGHTING' && !waitingHeroUid) {
              if (timerRef.current) window.clearTimeout(timerRef.current);
              stepTurnRef.current(cursorRef.current, roundRef.current);
            }
          }}
        />
      )}
    </div>
  );
};
