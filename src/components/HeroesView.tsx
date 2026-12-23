import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpCircle,
  ArrowUpDown,
  CheckCircle2,
  Circle,
  Film,
  Flame,
  ImagePlus,
  LayoutGrid,
  Lock,
  Play,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import { CHARACTER_MAP, CHARACTERS } from '../data/characters';
import { getCharLockReasonTh, isCharLocked, isRelicSetLocked } from '../data/contentLocks';
import { ElementBadge } from './ElementBadge';
import { ELEMENT_META } from '../utils/elementSystem';
import {
  getRiderEra,
  getRiderEraLabel,
  loadFavoriteRiderIds,
  matchesRiderSearch,
  OwnershipFilter,
  RiderEraFilter,
  RPG_UI,
  toggleFavoriteRiderId,
} from '../styles/rpgTokens';
import { RiderCard } from './RiderCard';
import { CharacterFilterSidebar } from './CharacterFilterSidebar';
import {
  formatRelicStatValue,
  getRelicMultiUpgradeCost,
  getRelicNextMilestoneLevel,
  getRelicUpgradeCost,
  getSignatureRiderLabel,
  getSignatureSetIdForChar,
  isRelicMatchingRider,
  normalizeRelicItem,
  RELIC_SET_MAP,
  RELIC_SLOT_META,
  RELIC_STAT_LABELS,
  scoreRelicItem,
} from '../data/relics';
import { RIDER_RELIC_VISUALS } from '../data/relicPixelArt';
import { getDisplayRiderName, getEffectiveSkills, getRiderFormDef } from '../data/riderForms';
import { AnimState, ElementType, EquipSlot, EquipmentItem, PlayerSaveState, Rarity, RiderFormMode, RiderRole, SpriteMode } from '../types/game';
import { computeHeroStats, expNeededForLevel, RARITY_COLORS } from '../utils/gameLogic';
import { evaluateMutekiUnlock, MUTEKI_ASSETS } from '../utils/mutekiUnlock';
import { generateSpriteSheetPreview } from '../utils/pixelSpriteRenderer';
import { soundFx } from '../utils/soundFx';
import { PixelImpactVfx, PixelSprite } from './PixelSprite';
import { OOO_VFX_CATALOG, OooVfxKind } from './OooImpactVfx';
import { RelicIcon } from './RelicIcon';
import { hasCinematicUltimate, UltimateCutscene } from './UltimateCutscene';
import { WSpriteLabPanel } from './WSpriteLabPanel';
import { WizardSpriteLabPanel } from './WizardSpriteLabPanel';
import { FourzeSpriteLabPanel } from './FourzeSpriteLabPanel';
import { GaimSpriteLabPanel } from './GaimSpriteLabPanel';
import { ZioSpriteLabPanel } from './ZioSpriteLabPanel';
import { GhostSpriteLabPanel } from './GhostSpriteLabPanel';
import { DriveSpriteLabPanel } from './DriveSpriteLabPanel';
import { BuffIcon } from './BuffIcon';
import { RIDER_ROLES, ROLE_META, RoleBadge, RoleIcon } from './RoleBadge';
import { ItemAmount, ItemIcon } from './ItemIcon';
import { BUFF_CATEGORY_MAP, BUFF_MAP, resolveRiderBuffProfile } from '../data/buffSystem';
import { getActiveSkillApCost, getBasicSkillApGain } from '../utils/combatBuffEngine';

interface HeroesViewProps {
  save: PlayerSaveState;
  onLevelUp: (charId: string, levels: number) => void;
  onEvolve: (charId: string) => void;
  onEvolveWithCrystal?: (charId: string) => void;
  onUpgradeSkill: (charId: string) => void;
  onUpgradeSkillWithModule?: (charId: string) => void;
  onAwaken: (charId: string) => void;
  onEquipItem: (itemUid: string, charId: string | null) => void;
  onUpgradeRelic?: (itemUid: string) => void;
  onUpgradeRelicTo?: (itemUid: string, targetLevel: number) => void;
  onAutoEquipRelics?: (charId: string) => void;
  onUnequipAllRelics?: (charId: string) => void;
  onUnlockForm?: (charId: string) => void;
  onToggleForm?: (charId: string, forceMode?: RiderFormMode) => void;
  onTriggerMutekiHenshin?: () => void;
  focusHeroId?: string | null;
  onConsumeFocusHero?: () => void;
  onUploadCustomSprite: (charId: string, mode: SpriteMode, dataUrl: string | undefined) => void;
}

type HsrHeroTab = 'DETAILS' | 'TRACES' | 'RELICS' | 'EIDOLONS' | 'SPRITE_LAB';

const HSR_TABS: Array<{ id: HsrHeroTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'DETAILS', label: 'Details', icon: Sparkles },
  { id: 'TRACES', label: 'Driver Tech', icon: Zap },
  { id: 'RELICS', label: 'Gear', icon: Shield },
  { id: 'EIDOLONS', label: 'Crest', icon: Star },
  { id: 'SPRITE_LAB', label: 'Anim Lab', icon: Film },
];

const ANIM_STATES: AnimState[] = ['IDLE', 'RUN', 'ATTACK', 'SLASH', 'DASH', 'SKILL', 'FINISHER', 'DAMAGE', 'VICTORY'];
const EQUIP_SLOTS: { key: EquipSlot; label: string }[] = [
  { key: 'helm', label: `${RELIC_SLOT_META.helm.thLabel} · ${RELIC_SLOT_META.helm.hsrName}` },
  { key: 'armor', label: `${RELIC_SLOT_META.armor.thLabel} · ${RELIC_SLOT_META.armor.hsrName}` },
  { key: 'weapon', label: `${RELIC_SLOT_META.weapon.thLabel} · ${RELIC_SLOT_META.weapon.hsrName}` },
  { key: 'relic', label: `${RELIC_SLOT_META.relic.thLabel} · ${RELIC_SLOT_META.relic.hsrName}` },
];

type HeroSortKey = 'POWER' | 'LEVEL' | 'SPD' | 'RARITY' | 'ID';

const RARITY_SORT_RANK: Record<Rarity, number> = {
  SECRET: 5,
  UR: 4,
  SSR: 3,
  SR: 2,
  R: 1,
};

export const HeroesView: React.FC<HeroesViewProps> = ({
  save,
  onLevelUp,
  onEvolve,
  onEvolveWithCrystal,
  onUpgradeSkill,
  onUpgradeSkillWithModule,
  onAwaken,
  onEquipItem,
  onUpgradeRelic,
  onUpgradeRelicTo,
  onAutoEquipRelics,
  onUnequipAllRelics,
  onUnlockForm,
  onToggleForm,
  onTriggerMutekiHenshin,
  focusHeroId,
  onConsumeFocusHero,
  onUploadCustomSprite,
}) => {
  const [viewMode, setViewMode] = useState<'COLLECTION' | 'DETAIL'>('COLLECTION');
  const [sortBy, setSortBy] = useState<HeroSortKey>('POWER');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>('PR-001');
  const [activeTab, setActiveTab] = useState<HsrHeroTab>('DETAILS');
  const [rarityFilter, setRarityFilter] = useState<'ALL' | Rarity>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | RiderRole>('ALL');
  const [eraFilter, setEraFilter] = useState<RiderEraFilter>('ALL');
  const [elementFilter, setElementFilter] = useState<'ALL' | ElementType>('ALL');
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavoriteRiderIds());
  const [spriteMode, setSpriteMode] = useState<SpriteMode>('BATTLE');
  const [animState, setAnimState] = useState<AnimState>('IDLE');
  const [showSpriteSheet, setShowSpriteSheet] = useState(false);
  const [equipPickerSlot, setEquipPickerSlot] = useState<EquipSlot | null>(null);
  const [previewUltimate, setPreviewUltimate] = useState(false);
  const [previewOooVfx, setPreviewOooVfx] = useState<{ id: number; kind: OooVfxKind; label: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (focusHeroId && CHARACTER_MAP[focusHeroId]) {
      setSelectedId(focusHeroId);
      setActiveTab('DETAILS');
      setViewMode('DETAIL');
      setMobileDetailOpen(false);
      onConsumeFocusHero?.();
    }
  }, [focusHeroId, onConsumeFocusHero]);

  const countsByElement = useMemo(() => {
    const map: Partial<Record<ElementType, number>> = {};
    for (const c of CHARACTERS) {
      map[c.element] = (map[c.element] ?? 0) + 1;
    }
    return map;
  }, []);

  const heroStatsMap = useMemo(() => {
    const map: Record<string, { power: number; spd: number; level: number }> = {};
    for (const c of CHARACTERS) {
      const p = save.heroes[c.id];
      const s = computeHeroStats(c, p, save.inventory, save.base?.research);
      map[c.id] = { power: s.power, spd: s.spd, level: p?.level ?? 1 };
    }
    return map;
  }, [save.heroes, save.inventory, save.base?.research]);

  const hasActiveFilter =
    rarityFilter !== 'ALL' ||
    roleFilter !== 'ALL' ||
    eraFilter !== 'ALL' ||
    elementFilter !== 'ALL' ||
    ownershipFilter !== 'ALL' ||
    searchQuery.trim().length > 0;

  const resetAllFilters = () => {
    soundFx.tap();
    setRarityFilter('ALL');
    setRoleFilter('ALL');
    setEraFilter('ALL');
    setElementFilter('ALL');
    setOwnershipFilter('ALL');
    setSearchQuery('');
  };

  const filteredChars = useMemo(() => {
    const list = CHARACTERS.filter((c) => {
      if (rarityFilter !== 'ALL' && c.rarity !== rarityFilter) return false;
      if (roleFilter !== 'ALL' && c.role !== roleFilter) return false;
      if (eraFilter !== 'ALL' && getRiderEra(c) !== eraFilter) return false;
      if (elementFilter !== 'ALL' && c.element !== elementFilter) return false;
      const owned = Boolean(save.heroes[c.id]?.unlocked) && !isCharLocked(c.id);
      if (ownershipFilter === 'OWNED' && !owned) return false;
      if (ownershipFilter === 'UNOWNED' && owned) return false;
      if (ownershipFilter === 'FAVORITES' && !favoriteIds.includes(c.id)) return false;
      return matchesRiderSearch(c, searchQuery, [ELEMENT_META[c.element].labelTh]);
    });

    return [...list].sort((a, b) => {
      const sa = heroStatsMap[a.id] ?? { power: 0, spd: 0, level: 1 };
      const sb = heroStatsMap[b.id] ?? { power: 0, spd: 0, level: 1 };
      if (sortBy === 'POWER') {
        return sb.power - sa.power || (RARITY_SORT_RANK[b.rarity] - RARITY_SORT_RANK[a.rarity]) || a.id.localeCompare(b.id);
      }
      if (sortBy === 'LEVEL') {
        return sb.level - sa.level || sb.power - sa.power || a.id.localeCompare(b.id);
      }
      if (sortBy === 'SPD') {
        return sb.spd - sa.spd || sb.power - sa.power || a.id.localeCompare(b.id);
      }
      if (sortBy === 'RARITY') {
        return (RARITY_SORT_RANK[b.rarity] - RARITY_SORT_RANK[a.rarity]) || sb.power - sa.power || a.id.localeCompare(b.id);
      }
      return (a.codexIndex ?? 999) - (b.codexIndex ?? 999) || a.id.localeCompare(b.id);
    });
  }, [rarityFilter, roleFilter, eraFilter, elementFilter, ownershipFilter, favoriteIds, searchQuery, save.heroes, heroStatsMap, sortBy]);

  const handleToggleFavorite = (charId: string) => {
    soundFx.tap();
    setFavoriteIds((prev) => toggleFavoriteRiderId(prev, charId));
  };

  const selectedChar = CHARACTER_MAP[selectedId] || CHARACTERS[0];
  const isSelectedLocked = isCharLocked(selectedChar.id);
  const selectedLockReason = getCharLockReasonTh(selectedChar.id);
  const progress = save.heroes[selectedChar.id];
  const formMode: RiderFormMode = progress.formUnlocked && progress.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
  const formDef = getRiderFormDef(selectedChar.id);
  const effectiveSkills = getEffectiveSkills(selectedChar, formMode);
  const mutekiStatus = useMemo(
    () =>
      selectedChar.id === 'PR-020' || selectedChar.id === 'PR-020M'
        ? evaluateMutekiUnlock(save)
        : null,
    [save, selectedChar.id]
  );
  const formCatalystCount = save.materials.formCatalyst || 0;
  const stats = computeHeroStats(selectedChar, progress, save.inventory, save.base?.research);
  const nextLevelExp = expNeededForLevel(progress.level);
  const evoCostGold = (progress.evolution + 1) * 600;
  const evoCrystalCost = (progress.evolution + 1) * 4;
  const skillCostGold = progress.skillLevel * 350;
  const skillModuleCost = progress.skillLevel * 3;
  const awakenShardCost = (progress.awakening + 1) * 20;
  const unlockedCount = Object.values(save.heroes).filter((h) => h.unlocked && !isCharLocked(h.charId)).length;

  const spriteSheetUrl = useMemo(() => {
    if (!showSpriteSheet) return '';
    return generateSpriteSheetPreview(selectedChar, formMode);
  }, [selectedChar, showSpriteSheet, formMode]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUploadCustomSprite(selectedChar.id, spriteMode, reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const slotCandidates: EquipmentItem[] = useMemo(() => {
    if (!equipPickerSlot) return [];
    return save.inventory.filter(
      (item) => item.slot === equipPickerSlot && !isRelicSetLocked(item.setId)
    );
  }, [equipPickerSlot, save.inventory]);

  const rc = RARITY_COLORS[selectedChar.rarity];

  const renderDetailPreviewPanel = (isDrawer: boolean) => {
    const owned = Boolean(progress.unlocked) && !isSelectedLocked;
    return (
      <div className="flex flex-col h-full min-h-0 overflow-y-auto p-2.5 gap-2">
        {/* Top badges & actions */}
        <div className="flex items-start justify-between gap-1.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1 text-[9px] font-mono">
              <span className={`px-1.5 py-0.5 bg-[#0B0E1A] border ${rc.border} ${rc.text} font-bold`}>
                {selectedChar.rarity}
              </span>
              <span className="px-1.5 py-0.5 bg-[#0B0E1A] border border-cyan-500/35 text-cyan-200 font-bold">
                {getRiderEraLabel(selectedChar)}
              </span>
              <RoleBadge role={selectedChar.role} size="sm" />
            </div>
            <h2
              className="text-base sm:text-lg font-bold text-[#F1EDE4] leading-tight mt-1 truncate"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {getDisplayRiderName(selectedChar, formMode)}
            </h2>
            <div className="text-[10.5px] text-sky-300/90 flex items-center gap-1.5 mt-0.5 flex-wrap">
              <ElementBadge element={selectedChar.element} size="xs" />
              <span className="truncate">
                {formMode === 'FINAL' && formDef ? formDef.formTitle : selectedChar.title}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleToggleFavorite(selectedChar.id)}
              aria-label="Toggle Favorite"
              className={`w-7 h-7 border flex items-center justify-center cursor-pointer transition-colors ${
                favoriteIds.includes(selectedChar.id)
                  ? 'bg-amber-400/20 border-amber-300 text-amber-300'
                  : 'bg-[#0B0E1A] border-[#263352] text-slate-400 hover:text-amber-200'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${favoriteIds.includes(selectedChar.id) ? 'fill-amber-300' : ''}`} />
            </button>
            {isDrawer && (
              <button
                type="button"
                onClick={() => setMobileDetailOpen(false)}
                aria-label="Close detail panel"
                className="w-7 h-7 bg-[#0B0E1A] border border-[#263352] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Full-Body Pixel Showcase */}
        <div
          className={`relative flex flex-col items-center justify-center border-2 ${rc.border} bg-[radial-gradient(circle_at_center,rgba(34,211,238,0.14),rgba(9,13,25,0.96))] py-2 min-h-[148px] shrink-0`}
          style={{
            backgroundImage:
              'linear-gradient(rgba(34,211,238,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.05) 1px, transparent 1px)',
            backgroundSize: '12px 12px',
          }}
        >
          <div className="absolute top-1.5 left-1.5 text-[9px] font-mono font-bold px-1.5 py-0.5 bg-[#070B14]/90 border border-white/15 text-slate-200">
            {owned ? `LV ${progress.level}` : isSelectedLocked ? 'LOCKED' : 'UNOWNED'}
          </div>
          <div className="absolute top-1.5 right-1.5 text-[9px] font-mono font-bold px-1.5 py-0.5 bg-[#070B14]/90 border border-cyan-500/35 text-cyan-200 tabular-nums">
            CREST {String(progress.awakening ?? 0).padStart(2, '0')}
          </div>

          <PixelSprite
            character={selectedChar}
            mode="FULL_BODY"
            anim="IDLE"
            size={124}
            formMode={formMode}
            customImageUrl={progress.customFullBodyImage}
            className={!owned ? 'grayscale contrast-75 opacity-70' : ''}
          />

          {/* Base / Final Form Toggle */}
          {formDef && progress.formUnlocked && onToggleForm && (
            <div className="mt-1 inline-flex border border-amber-400/50 bg-[#070B14]/90">
              <button
                type="button"
                onClick={() => {
                  soundFx.tap();
                  onToggleForm(selectedChar.id, 'BASE');
                }}
                className={`px-2.5 py-0.5 text-[9px] font-mono font-bold cursor-pointer transition-colors ${
                  formMode === 'BASE' ? 'bg-cyan-400 text-[#090B14]' : 'text-slate-300 hover:text-white'
                }`}
              >
                BASE
              </button>
              <button
                type="button"
                onClick={() => {
                  soundFx.tap();
                  onToggleForm(selectedChar.id, 'FINAL');
                }}
                className={`px-2.5 py-0.5 text-[9px] font-mono font-bold cursor-pointer transition-colors ${
                  formMode === 'FINAL' ? 'bg-amber-400 text-[#090B14]' : 'text-slate-300 hover:text-white'
                }`}
              >
                {formDef.badgeLabel}
              </button>
            </div>
          )}
        </div>

        {/* Stat Readout Grid */}
        <div className="grid grid-cols-4 gap-1 shrink-0">
          {[
            { label: 'HP', value: stats.hp, color: 'text-emerald-300' },
            { label: 'ATK', value: stats.atk, color: 'text-rose-300' },
            { label: 'DEF', value: stats.def, color: 'text-sky-300' },
            { label: 'SPD', value: stats.spd, color: 'text-amber-300' },
          ].map((st) => (
            <div key={st.label} className="bg-[#0B1020] border border-[#22304D] px-1.5 py-1 text-center">
              <div className="text-[8px] font-mono text-slate-400 leading-none">{st.label}</div>
              <div className={`text-[11px] font-mono font-black tabular-nums mt-0.5 ${st.color}`}>
                {st.value.toLocaleString()}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-[#12182D] border border-[#D9B675]/55 px-2.5 py-1.5 flex items-center justify-between shrink-0">
          <span className="text-[9.5px] font-mono font-bold text-[#FDE68A]/90">COMBAT POWER</span>
          <span className="text-sm font-mono font-black tabular-nums text-[#FDE68A]">
            {stats.power.toLocaleString()}
          </span>
        </div>

        {/* Direct Navigation to All 5 Existing Workspace Tabs */}
        <div className="space-y-1 shrink-0">
          <div className="text-[9px] font-mono uppercase tracking-wider text-slate-400">
            Rider Systems
          </div>
          <div className="grid grid-cols-2 gap-1">
            {HSR_TABS.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    soundFx.tap();
                    setActiveTab(t.id);
                    setEquipPickerSlot(null);
                    setMobileDetailOpen(false);
                    setViewMode('DETAIL');
                  }}
                  className={`min-h-[32px] px-2 py-1 text-[10.5px] font-bold border bg-[#10172B] border-[#263455] text-slate-200 hover:border-cyan-300 hover:bg-[#192544] hover:text-white flex items-center gap-1.5 cursor-pointer transition-colors ${
                    t.id === 'DETAILS' ? 'col-span-2 border-[#D9B675]/60 text-[#FDE68A] bg-[#1D223A]' : ''
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={`${RPG_UI.shell} heroes-root flex flex-col gap-2 lg:h-full lg:min-h-0 lg:overflow-hidden`}>
      {viewMode === 'COLLECTION' ? (
        <>
          {/* CZN-INSPIRED TOP COLLECTION HEADER */}
          <section className={`shrink-0 ${RPG_UI.panelCyan} px-2.5 py-2 space-y-1.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex items-center gap-1.5">
                  <LayoutGrid className="w-4 h-4 text-[#FDE68A] shrink-0" />
                  <h1
                    className="text-base sm:text-lg font-black tracking-wide text-[#F1EDE4] leading-none"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    HEROES
                  </h1>
                </div>
                <span className="text-[10.5px] font-mono tabular-nums text-slate-300 bg-[#080C18] border border-[#22304D] px-2 py-0.5 whitespace-nowrap">
                  <strong className="text-[#FDE68A]">{unlockedCount}/{CHARACTERS.length}</strong>
                  <span className="text-slate-600 mx-1">·</span>
                  <span className="text-cyan-300">{filteredChars.length} shown</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Search */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-cyan-300/70 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Rider..."
                    aria-label="Search Riders"
                    className="min-h-[28px] w-32 sm:w-44 pl-7 pr-2 bg-[#080C18] border border-cyan-500/35 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-300"
                  />
                </div>

                {/* Sort Select */}
                <label className="relative inline-flex items-center">
                  <ArrowUpDown className="w-3 h-3 text-[#FDE68A] absolute left-2 pointer-events-none" />
                  <select
                    aria-label="Sort Riders"
                    value={sortBy}
                    onChange={(e) => {
                      soundFx.tap();
                      setSortBy(e.target.value as HeroSortKey);
                    }}
                    className="min-h-[28px] pl-6 pr-2 bg-[#080C18] border border-[#D9B675]/45 text-[10.5px] font-mono font-bold text-[#FDE68A] focus:outline-none focus:border-[#FDE68A] cursor-pointer"
                  >
                    <option value="POWER">SORT: POWER</option>
                    <option value="LEVEL">SORT: LEVEL</option>
                    <option value="SPD">SORT: SPD</option>
                    <option value="RARITY">SORT: RARITY</option>
                    <option value="ID">SORT: ID</option>
                  </select>
                </label>

                {/* Mobile/Tablet Inspector Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    soundFx.tap();
                    setMobileDetailOpen(true);
                  }}
                  className="lg:hidden min-h-[28px] px-2.5 bg-[#12192E] border border-cyan-400/50 text-cyan-200 text-[10.5px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>INFO</span>
                </button>

                {/* Direct button to 5-tab Upgrade Workspace */}
                <button
                  type="button"
                  onClick={() => {
                    soundFx.tap();
                    setViewMode('DETAIL');
                  }}
                  className="min-h-[28px] px-2.5 bg-[#FDE68A] hover:bg-amber-200 text-[#090B14] border border-white text-[10.5px] font-mono font-black inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>UPGRADE</span>
                </button>
              </div>
            </div>

            {/* Compact Single-Band Filter Row: Rarity / Era / Ownership / Role */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
              {(['ALL', 'SECRET', 'UR', 'SSR', 'SR', 'R'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    soundFx.tap();
                    setRarityFilter(r);
                  }}
                  className={`${RPG_UI.filterBtnBase} min-h-[25px] px-2 text-[9.5px] shrink-0 ${
                    rarityFilter === r
                      ? r === 'SECRET'
                        ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-fuchsia-400 text-[#090B14] border-white'
                        : RPG_UI.filterBtnActive
                      : RPG_UI.filterBtnIdle
                  }`}
                >
                  {r === 'ALL' ? 'ALL' : r}
                </button>
              ))}

              <span className="w-px h-4 bg-white/15 mx-0.5 shrink-0" />

              {(['HEISEI', 'REIWA', 'SPECIAL'] as const).map((era) => (
                <button
                  key={era}
                  type="button"
                  onClick={() => {
                    soundFx.tap();
                    setEraFilter((prev) => (prev === era ? 'ALL' : era));
                  }}
                  className={`${RPG_UI.filterBtnBase} min-h-[25px] px-2 text-[9.5px] shrink-0 ${
                    eraFilter === era ? RPG_UI.filterBtnActiveCyan : RPG_UI.filterBtnIdle
                  }`}
                >
                  {era}
                </button>
              ))}

              <span className="w-px h-4 bg-white/15 mx-0.5 shrink-0" />

              {(['OWNED', 'UNOWNED', 'FAVORITES'] as const).map((own) => (
                <button
                  key={own}
                  type="button"
                  onClick={() => {
                    soundFx.tap();
                    setOwnershipFilter((prev) => (prev === own ? 'ALL' : own));
                  }}
                  className={`${RPG_UI.filterBtnBase} min-h-[25px] px-2 text-[9.5px] shrink-0 inline-flex items-center gap-1 ${
                    ownershipFilter === own ? RPG_UI.filterBtnActivePurple : RPG_UI.filterBtnIdle
                  }`}
                >
                  {own === 'FAVORITES' && <Star className="w-2.5 h-2.5" />}
                  <span>{own === 'FAVORITES' ? `FAV (${favoriteIds.length})` : own}</span>
                </button>
              ))}

              <span className="w-px h-4 bg-white/15 mx-0.5 shrink-0" />

              {RIDER_ROLES.map((role) => {
                const meta = ROLE_META[role];
                const active = roleFilter === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      soundFx.tap();
                      setRoleFilter((prev) => (prev === role ? 'ALL' : role));
                    }}
                    title={meta.descTh}
                    className={`${RPG_UI.filterBtnBase} min-h-[25px] px-1.5 text-[9.5px] shrink-0 inline-flex items-center gap-1 ${
                      active ? meta.activeBtnClass : RPG_UI.filterBtnIdle
                    }`}
                  >
                    <RoleIcon role={role} size={11} glow={active} />
                    <span>{meta.label}</span>
                  </button>
                );
              })}

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="min-h-[25px] px-2 text-[9.5px] font-mono font-bold text-rose-200 bg-rose-950/70 border border-rose-400/50 hover:bg-rose-900/70 shrink-0 cursor-pointer ml-auto"
                >
                  RESET
                </button>
              )}
            </div>
          </section>

          {/* MAIN CZN 3-AREA LAYOUT: LEFT ELEMENT SIDEBAR | CENTER GRID | RIGHT DETAIL PANEL */}
          <section className="flex-1 min-h-0 flex gap-2 overflow-hidden relative">
            <CharacterFilterSidebar
              selectedElement={elementFilter}
              onSelectElement={setElementFilter}
              countsByElement={countsByElement}
            />

            {/* Scrollable Adaptive Rider Card Grid */}
            <div className="flex-1 min-w-0 min-h-0 overflow-y-auto pr-0.5 bg-[#060913]/85 border-2 border-[#1E2942] p-2">
              {filteredChars.length > 0 ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1900px]:grid-cols-8 gap-2">
                  {filteredChars.map((char) => (
                    <RiderCard
                      key={char.id}
                      char={char}
                      prog={save.heroes[char.id]}
                      isSelected={char.id === selectedChar.id}
                      isFavorite={favoriteIds.includes(char.id)}
                      onSelect={() => {
                        soundFx.tap();
                        setSelectedId(char.id);
                        setEquipPickerSlot(null);
                      }}
                      onOpenDetail={() => {
                        soundFx.tap();
                        setSelectedId(char.id);
                        setEquipPickerSlot(null);
                        setViewMode('DETAIL');
                      }}
                      onToggleFavorite={() => handleToggleFavorite(char.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="h-full min-h-[180px] flex flex-col items-center justify-center gap-2 text-center p-4">
                  <div className="text-sm font-mono font-bold text-slate-300">
                    No Riders match the active filters.
                  </div>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-3 py-1.5 bg-cyan-500/20 border border-cyan-400 text-cyan-200 text-xs font-mono font-bold cursor-pointer hover:bg-cyan-500/30"
                  >
                    Reset Filters
                  </button>
                </div>
              )}
            </div>

            {/* Desktop Right Detail Panel */}
            <aside
              aria-label="Selected Rider Details"
              className="hidden lg:flex w-[285px] xl:w-[320px] shrink-0 flex-col bg-[#080C18]/95 border-2 border-[#1E2942] overflow-hidden"
            >
              {renderDetailPreviewPanel(false)}
            </aside>

            {/* Mobile / Compact Landscape Slide-over Detail Drawer */}
            {mobileDetailOpen && (
              <div className="lg:hidden fixed inset-0 z-50 flex justify-end">
                <div
                  className="absolute inset-0 bg-black/70"
                  onClick={() => setMobileDetailOpen(false)}
                />
                <aside className="relative z-10 w-[290px] max-w-[90vw] h-full bg-[#080C18] border-l-2 border-cyan-400/60 shadow-2xl overflow-hidden">
                  {renderDetailPreviewPanel(true)}
                </aside>
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          {/* COMPACT DETAIL-MODE TOP BAR WITH BACK TO COLLECTION + QUICK RIDER STRIP */}
          <section className={`heroes-roster-strip shrink-0 ${RPG_UI.panelCyan} px-2.5 py-2 space-y-1.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundFx.tap();
                    setViewMode('COLLECTION');
                    setEquipPickerSlot(null);
                  }}
                  className="min-h-[28px] px-2.5 bg-[#12192E] hover:bg-[#1C2847] border border-cyan-400/55 text-cyan-200 text-[10.5px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Collection</span>
                </button>
                <span className="text-[11px] font-mono font-bold text-[#F1EDE4]">
                  {getDisplayRiderName(selectedChar, formMode)}
                </span>
              </div>

              <span className="text-[11px] font-mono tabular-nums text-slate-300">
                Owned <strong className="text-[#FDE68A]">{unlockedCount}/{CHARACTERS.length}</strong>
                <span className="text-slate-600 mx-1">·</span>
                Shown <strong className="text-cyan-300">{filteredChars.length}</strong>
              </span>
            </div>

            {/* Horizontal Scrollable Portrait Switcher */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {filteredChars.map((char) => {
                const p = save.heroes[char.id];
                const isSelected = char.id === selectedChar.id;
                const charRc = RARITY_COLORS[char.rarity];
                const charLocked = isCharLocked(char.id);
                return (
                  <button
                    key={char.id}
                    onClick={() => {
                      soundFx.tap();
                      setSelectedId(char.id);
                      setEquipPickerSlot(null);
                    }}
                    className={`heroes-roster-card relative shrink-0 w-[68px] p-1 border transition-all cursor-pointer flex flex-col items-center ${
                      isSelected
                        ? 'border-[#FDE68A] bg-gradient-to-b from-[#2A2542] to-[#121629] ring-1 ring-[#D9B675]'
                        : `${charRc.border} bg-[#101424] hover:bg-[#181E35]`
                    } ${charLocked ? 'opacity-45' : !p.unlocked ? 'opacity-60' : ''}`}
                  >
                    <div className="w-full flex items-center justify-between text-[8px] font-mono leading-none">
                      <span className={`font-bold ${char.isLimited && char.rarity !== 'SECRET' ? 'text-teal-300' : charRc.text}`}>
                        {char.rarity === 'SECRET' ? 'SEC' : char.isLimited ? 'LTD' : char.rarity}
                      </span>
                      <span className={charLocked ? 'text-rose-300' : 'text-slate-400'}>
                        {p.unlocked && !charLocked ? `L${p.level}` : <Lock className="w-2.5 h-2.5 inline" />}
                      </span>
                    </div>
                    <div className="relative my-0.5">
                      <PixelSprite
                        character={char}
                        mode="FULL_BODY"
                        anim="IDLE"
                        size={38}
                        formMode={p.formUnlocked && p.activeForm === 'FINAL' ? 'FINAL' : 'BASE'}
                        customImageUrl={p.customFullBodyImage}
                        className={!p.unlocked || charLocked ? 'grayscale contrast-75' : ''}
                      />
                      <span className="absolute -bottom-0.5 -right-1 bg-[#090B14]/90 border border-white/15 p-[1px] leading-none">
                        <RoleIcon role={char.role} size={11} glow={false} />
                      </span>
                    </div>
                    <div className="text-[9.5px] font-semibold text-[#F1EDE4] truncate w-full text-center leading-tight">
                      {char.name}
                    </div>
                    {favoriteIds.includes(char.id) && (
                      <Star className="w-2.5 h-2.5 text-amber-300 fill-amber-300 absolute top-0.5 right-0.5" />
                    )}
                    {charLocked && (
                      <span className="absolute top-3.5 left-1/2 -translate-x-1/2 px-1 bg-rose-950/95 border border-rose-400/70 text-rose-200 text-[6.5px] font-mono font-bold whitespace-nowrap">
                        ปิด
                      </span>
                    )}
                    {!charLocked && p.formUnlocked && p.activeForm === 'FINAL' && (
                      <span className="absolute top-0.5 left-1/2 -translate-x-1/2 px-1 bg-amber-400 text-[#090B14] text-[7px] font-mono font-bold">
                        FORM
                      </span>
                    )}
                    {isSelected && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D9B675]" />}
                  </button>
                );
              })}
            </div>
          </section>

      {/* FULL-HEIGHT 3-PANE CHARACTER WORKSPACE */}
      <section className="heroes-workspace-grid flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 lg:overflow-hidden items-stretch">
        {/* Left Navigation Spine + Pedestal Showcase (lg:col-span-5) */}
        <div className="heroes-showcase-pane lg:col-span-5 lg:h-full lg:min-h-0 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.11),rgba(10,13,24,0.98))] border border-white/12 p-3 flex flex-col sm:flex-row gap-3 relative overflow-hidden">
          {/* Vertical Sub-Tabs */}
          <div className="heroes-subtabs flex sm:flex-col gap-1 overflow-x-auto sm:overflow-visible shrink-0 sm:w-24 z-10">
            {HSR_TABS.map((t) => {
              const Icon = t.icon;
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    soundFx.tap();
                    setActiveTab(t.id);
                    setEquipPickerSlot(null);
                  }}
                  className={`heroes-subtab-btn min-h-[42px] px-3 py-2 text-left text-xs font-bold flex items-center gap-2 border-l-4 transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#1D243F] border-[#D9B675] text-[#FDE68A]'
                      : 'bg-[#111526]/80 border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#171D33]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Center Character Pedestal */}
          <div className="flex-1 flex flex-col justify-between items-center text-center py-2 relative">
            <div className="w-full flex items-start justify-between gap-2 text-left">
              <div>
                <div className="text-[10px] font-mono tracking-widest text-[#D9B675] uppercase flex flex-wrap items-center gap-1.5">
                  <span>
                    {selectedChar.codexIndex > 20 ? `RIDER #${selectedChar.codexIndex}` : `HEISEI #${String(selectedChar.codexIndex).padStart(2, '0')}`} ·{' '}
                    {selectedChar.id}
                  </span>
                  <RoleBadge role={selectedChar.role} size="sm" />
                  {selectedChar.rarity === 'SECRET' ? (
                    <span className="px-1.5 py-0.5 bg-gradient-to-r from-amber-500/30 to-fuchsia-500/30 border border-amber-300/80 text-amber-200 font-bold text-[9px]">
                      SECRET EXCLUSIVE
                    </span>
                  ) : selectedChar.isLimited ? (
                    <span className="px-1.5 py-0.5 bg-teal-500/20 border border-teal-400/60 text-teal-200 font-bold text-[9px]">
                      LIMITED SSR
                    </span>
                  ) : null}
                  {isSelectedLocked && (
                    <span className="px-1.5 py-0.5 bg-rose-950/90 border border-rose-400/80 text-rose-200 font-bold text-[9px] inline-flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> ปิดชั่วคราว
                    </span>
                  )}
                </div>
                <h2
                  className="text-xl sm:text-2xl font-bold text-[#F1EDE4] mt-0.5 flex flex-wrap items-center gap-2"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  <span>{getDisplayRiderName(selectedChar, formMode)}</span>
                  {formMode === 'FINAL' && formDef && (
                    <span className="px-2 py-0.5 bg-amber-400/20 border border-amber-400 text-amber-300 text-[10px] font-mono">
                      {formDef.badgeLabel} FORM
                    </span>
                  )}
                </h2>
                <div className="text-xs text-sky-300 font-medium flex flex-wrap items-center gap-1.5 mt-0.5">
                  <ElementBadge element={selectedChar.element} size="xs" showThai />
                  <span>
                    {formMode === 'FINAL' && formDef ? formDef.formTitle : selectedChar.title}
                    {selectedChar.preferredPositions?.length
                      ? ` · Pos: ${selectedChar.preferredPositions.join(' / ')}`
                      : ''}
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(selectedChar.id)}
                  aria-label="Toggle Favorite"
                  title={favoriteIds.includes(selectedChar.id) ? 'Remove from Favorites' : 'Add to Favorites'}
                  className={`p-1.5 border cursor-pointer transition-colors ${
                    favoriteIds.includes(selectedChar.id)
                      ? 'bg-amber-400/20 border-amber-300 text-amber-300'
                      : 'bg-[#0B0E1A] border-[#263352] text-slate-400 hover:text-amber-200 hover:border-amber-300/60'
                  }`}
                >
                  <Star className={`w-4 h-4 ${favoriteIds.includes(selectedChar.id) ? 'fill-amber-300' : ''}`} />
                </button>
                <div className="bg-[#0B0E1A] border border-[#D9B675]/50 px-2.5 py-1 text-right">
                  <div className="text-[9px] font-mono text-slate-400">POWER</div>
                  <div className="text-sm font-mono tabular-nums font-bold text-[#FDE68A]">
                    {stats.power.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            {/* Orbital Ring & Pixel Hero */}
            <div className="heroes-pedestal-box my-2 relative flex items-center justify-center flex-1 w-full min-h-[150px]">
              <div className="heroes-pedestal-ring-outer absolute w-40 h-40 border border-[#D9B675]/25 rounded-full pointer-events-none" />
              <div className="heroes-pedestal-ring-inner absolute w-28 h-28 border border-sky-400/20 rounded-full pointer-events-none" />

              {showSpriteSheet && activeTab === 'SPRITE_LAB' ? (
                <div className="space-y-2 z-10">
                  <img
                    src={spriteSheetUrl}
                    alt={`${selectedChar.name} Sprite Sheet`}
                    referrerPolicy="no-referrer"
                    className="pixelated mx-auto border border-[#323E60]"
                  />
                  <div className="text-[10px] font-mono text-slate-400">
                    5 States × 4 Frames (IDLE / ATTACK / SKILL / DAMAGE / VICTORY)
                  </div>
                </div>
              ) : (
                <div className="heroes-pedestal-sprite relative z-10 flex items-center justify-center">
                  <PixelSprite
                    character={selectedChar}
                    mode={activeTab === 'SPRITE_LAB' ? spriteMode : 'FULL_BODY'}
                    anim={activeTab === 'SPRITE_LAB' ? animState : 'IDLE'}
                    size={148}
                    formMode={formMode}
                    customImageUrl={
                      activeTab === 'SPRITE_LAB' && spriteMode === 'BATTLE'
                        ? progress.customBattleImage
                        : progress.customFullBodyImage
                    }
                    className={!progress.unlocked ? 'grayscale contrast-75 opacity-75' : ''}
                  />
                  {previewOooVfx && activeTab === 'SPRITE_LAB' && selectedChar.id === 'PR-005' && (
                    <div
                      key={previewOooVfx.id}
                      className="pointer-events-none absolute -right-12 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center"
                    >
                      <span className="animate-float-damage text-[11px] font-mono font-bold text-amber-300 drop-shadow-[0_2px_0_#090A0F] mb-1">
                        {previewOooVfx.label}
                      </span>
                      <PixelImpactVfx kind={previewOooVfx.kind} />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Quick Form Switch / Muteki Evolution Bar + Bottom Pedestal Bar */}
            <div className="w-full space-y-2">
              {selectedChar.id === 'PR-020' && progress.unlocked && mutekiStatus && (
                <div className="flex items-center justify-between gap-2 bg-[#0E1324] border border-amber-500/45 px-3 py-1.5 text-xs">
                  <span className="font-mono text-[11px] text-amber-200 truncate">
                    Secret Evolution:{' '}
                    <strong className="text-[#FFD700]">
                      Hyper Muteki (PR-020M)
                    </strong>
                  </span>
                  {mutekiStatus.alreadyUnlocked ? (
                    <button
                      onClick={() => {
                        soundFx.tap();
                        setSelectedId('PR-020M');
                      }}
                      className="px-2.5 py-1 bg-amber-400 text-[#090B14] border border-amber-200 text-[11px] font-mono font-bold cursor-pointer shrink-0"
                    >
                      ดู Hyper Muteki (SECRET) →
                    </button>
                  ) : (
                    <button
                      disabled={!mutekiStatus.allMet}
                      onClick={() => {
                        soundFx.ultimate();
                        onTriggerMutekiHenshin?.();
                      }}
                      className="px-2.5 py-1 bg-gradient-to-r from-amber-400 to-pink-500 hover:brightness-110 disabled:opacity-40 text-[#090B14] text-[10px] font-mono font-bold cursor-pointer shrink-0"
                    >
                      {mutekiStatus.allMet
                        ? 'แปลงร่างรับ HYPER MUTEKI!'
                        : `เงื่อนไข ${mutekiStatus.conditions.filter((c) => c.met).length}/4`}
                    </button>
                  )}
                </div>
              )}

              {progress.unlocked && formDef && (
                <div className="flex items-center justify-between gap-2 bg-[#0E1324] border border-amber-500/40 px-3 py-1.5 text-xs">
                  <span className="font-mono text-[11px] text-amber-200 truncate">
                    Form: <strong className="text-amber-300">{formMode === 'FINAL' ? formDef.formName : 'Base Form'}</strong>
                  </span>
                  {progress.formUnlocked ? (
                    <button
                      onClick={() => {
                        soundFx.ultimate();
                        onToggleForm?.(selectedChar.id);
                      }}
                      className={`px-2.5 py-1 text-[11px] font-mono font-bold border cursor-pointer shrink-0 ${
                        formMode === 'FINAL'
                          ? 'bg-amber-400 text-[#090B14] border-amber-200'
                          : 'bg-[#192038] text-amber-300 border-amber-400/60 hover:bg-amber-500/20'
                      }`}
                    >
                      {formMode === 'FINAL' ? 'สลับกลับ Base Form' : `Henshin → ${formDef.badgeLabel}`}
                    </button>
                  ) : (
                    <button
                      disabled={formCatalystCount < 1}
                      onClick={() => {
                        soundFx.ultimate();
                        onUnlockForm?.(selectedChar.id);
                      }}
                      className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#090B14] text-[10px] font-mono font-bold cursor-pointer shrink-0"
                    >
                      ปลดล็อกร่าง (Catalyst {formCatalystCount}/1)
                    </button>
                  )}
                </div>
              )}

              <div className="w-full flex flex-wrap items-center justify-between gap-2 bg-[#0B0E1A]/90 border border-[#28314D] px-3 py-2 text-xs font-mono">
                <span className={`font-bold ${rc.text}`}>
                  {selectedChar.rarity} · ★{progress.evolution}/5
                </span>
                <span className={isSelectedLocked ? 'text-rose-300 font-bold' : 'text-slate-300'}>
                  {isSelectedLocked ? 'ปิดชั่วคราว' : progress.unlocked ? `Lv.${progress.level}/100` : 'LOCKED'}
                </span>
                <span className="text-violet-300">Crest C{progress.awakening}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Internally Scrolling Inspector Pane (lg:col-span-7) */}
        <div className="heroes-inspector-pane lg:col-span-7 lg:h-full lg:min-h-0 lg:overflow-y-auto bg-[#0F1322] border border-white/12 p-3.5 sm:p-4 space-y-3">
          {/* TAB 1: DETAILS (Attributes & Leveling) */}
          {activeTab === 'DETAILS' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                <h3 className="text-sm font-bold text-[#FDE68A] tracking-wide" style={{ fontFamily: 'var(--font-display)' }}>
                  Character Attributes
                </h3>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono">
                  <ItemAmount id="exp" amount={save.expPool} showLabel size={16} />
                  <ItemAmount id="gold" amount={save.gold} size={16} />
                  <ItemAmount id="coreCrystal" amount={save.materials.coreCrystal} size={16} />
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center">
                <div className="bg-[#0A0D18] border border-white/10 py-1.5 px-1">
                  <div className="text-[9.5px] font-mono text-slate-400">HP</div>
                  <div className="text-sm font-mono tabular-nums font-bold text-emerald-300">{stats.hp}</div>
                </div>
                <div className="bg-[#0A0D18] border border-white/10 py-1.5 px-1">
                  <div className="text-[9.5px] font-mono text-slate-400">ATK</div>
                  <div className="text-sm font-mono tabular-nums font-bold text-rose-300">{stats.atk}</div>
                </div>
                <div className="bg-[#0A0D18] border border-white/10 py-1.5 px-1">
                  <div className="text-[9.5px] font-mono text-slate-400">DEF</div>
                  <div className="text-sm font-mono tabular-nums font-bold text-sky-300">{stats.def}</div>
                </div>
                <div className="bg-[#0A0D18] border border-white/10 py-1.5 px-1">
                  <div className="text-[9.5px] font-mono text-slate-400">SPD</div>
                  <div className="text-sm font-mono tabular-nums font-bold text-amber-300">{stats.spd}</div>
                </div>
                <div className="bg-[#0A0D18] border border-white/10 py-1.5 px-1">
                  <div className="text-[9.5px] font-mono text-slate-400">CRIT</div>
                  <div className="text-sm font-mono tabular-nums font-bold text-violet-300">{stats.critRatePct}%</div>
                </div>
                <div className="bg-[#0A0D18] border border-white/10 py-1.5 px-1">
                  <div className="text-[9.5px] font-mono text-slate-400">C.DMG</div>
                  <div className="text-sm font-mono tabular-nums font-bold text-orange-300">{stats.critDmgPct}%</div>
                </div>
              </div>
              {stats.startEnergyBonus > 0 && (
                <div className="text-[11px] font-mono text-cyan-300 bg-[#0A0D18] border border-cyan-500/35 px-3 py-1.5 tabular-nums">
                  Relic Set Bonus: Start Energy +{stats.startEnergyBonus}
                </div>
              )}

              <div className="bg-[#0B0E1A] border border-[#232B42] p-3 text-xs space-y-1">
                <div className="text-[#D9B675] font-semibold">
                  {selectedChar.visualNotes}
                </div>
                <p className="text-slate-400 leading-relaxed">
                  {formMode === 'FINAL' && formDef ? formDef.lore : selectedChar.lore}
                </p>
              </div>

              {selectedChar.id === 'PR-020' && mutekiStatus && (() => {
                const metCount = mutekiStatus.conditions.filter((c) => c.met).length;
                return (
                  <div className="border-2 border-amber-400/80 bg-gradient-to-br from-[#231707] via-[#170F24] to-[#0B0E1A] p-3.5 space-y-2.5 shadow-[0_0_24px_rgba(250,204,21,0.18)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-mono font-bold text-amber-300 uppercase tracking-wider">
                          SECRET EVOLUTION · ปลดล็อกตัวละคร HYPER MUTEKI (PR-020M)
                        </div>
                        <div className="text-sm font-bold text-white">
                          Kamen Rider Ex-Aid · Hyper Muteki Gamer [SECRET]
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-mono font-bold border ${
                          mutekiStatus.alreadyUnlocked
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : mutekiStatus.allMet
                              ? 'bg-amber-400 text-[#090B14] border-white animate-pulse'
                              : 'bg-[#191E34] border-amber-400/40 text-amber-200'
                        }`}
                      >
                        {mutekiStatus.alreadyUnlocked
                          ? 'SECRET UNLOCKED'
                          : `${metCount}/${mutekiStatus.conditions.length} READY`}
                      </span>
                    </div>

                    <div className="text-[10px] font-mono text-amber-200 bg-[#090C16] border border-white/10 px-2.5 py-1.5 leading-snug">
                      ปลดล็อกเป็นตัวละครระดับ <strong className="text-[#FFD700]">SECRET</strong> แยกอิสระ (ไม่มีในตู้กาชา · จัดลงทีมร่วมกับ Ex-Aid ได้ทีละตัว)
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-8 space-y-1">
                        {mutekiStatus.conditions.map((cond) => (
                          <div
                            key={cond.id}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1 border text-[11px] ${
                              cond.met
                                ? 'bg-emerald-950/35 border-emerald-500/45 text-emerald-200'
                                : 'bg-[#090C16] border-white/10 text-slate-300'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              {cond.met ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              ) : (
                                <Circle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              )}
                              <span className="truncate">{cond.label}</span>
                            </span>
                            <span className="font-mono text-[10px] shrink-0 font-bold">{cond.currentText}</span>
                          </div>
                        ))}
                      </div>

                      <div className="sm:col-span-4 space-y-1.5">
                        <div className="bg-[#090B14] border border-amber-300/40 p-1.5">
                          <img
                            src={MUTEKI_ASSETS.spriteSheetImage}
                            alt="Hyper Muteki Preview"
                            referrerPolicy="no-referrer"
                            className="w-full h-20 object-contain"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          <div className="bg-[#090B14] border border-white/15 p-1 flex flex-col items-center">
                            <img
                              src={MUTEKI_ASSETS.henshinStages.gashatMaximum}
                              alt="Maximum Mighty X Gashat"
                              className={`w-7 h-7 object-contain ${(save.materials.maximumMightyXGashat || 0) >= 1 ? '' : 'opacity-35 grayscale'}`}
                            />
                            <span className="text-[8px] font-mono text-slate-300 truncate max-w-full">Max X</span>
                          </div>
                          <div className="bg-[#090B14] border border-white/15 p-1 flex flex-col items-center">
                            <img
                              src={MUTEKI_ASSETS.henshinStages.gashatMuteki}
                              alt="Hyper Muteki Gashat"
                              className={`w-7 h-7 object-contain ${(save.materials.hyperMutekiGashat || 0) >= 1 ? '' : 'opacity-35 grayscale'}`}
                            />
                            <span className="text-[8px] font-mono text-slate-300 truncate max-w-full">Muteki</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {mutekiStatus.alreadyUnlocked ? (
                      <div className="space-y-2">
                        <button
                          onClick={() => {
                            soundFx.tap();
                            setSelectedId('PR-020M');
                          }}
                          className="w-full min-h-[38px] px-3 py-1.5 bg-gradient-to-r from-amber-400 via-yellow-300 to-fuchsia-400 hover:brightness-110 text-[#090B14] font-black text-xs border border-white/80 cursor-pointer"
                        >
                          ไปยังตัวละคร Hyper Muteki (SECRET · PR-020M) →
                        </button>
                        <button
                          onClick={() => {
                            soundFx.ultimate();
                            onTriggerMutekiHenshin?.();
                          }}
                          className="w-full min-h-[36px] px-3 py-1.5 bg-[#1B1733] hover:bg-[#28224A] border border-amber-400/60 text-amber-200 font-bold text-xs cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>เล่นอนิเมชันแปลงร่าง Hyper Muteki พร้อมเสียงอีกครั้ง</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        disabled={!mutekiStatus.allMet}
                        onClick={() => {
                          soundFx.ultimate();
                          onTriggerMutekiHenshin?.();
                        }}
                        className="w-full min-h-[42px] px-4 py-2 bg-gradient-to-r from-amber-400 via-yellow-300 to-pink-500 hover:brightness-110 disabled:opacity-45 disabled:grayscale text-[#090B14] font-black text-xs border border-white/80 cursor-pointer inline-flex items-center justify-center gap-2"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>
                          {mutekiStatus.allMet
                            ? 'แปลงร่าง Ex-Aid → ปลดล็อก Hyper Muteki (SECRET)!'
                            : 'อัป Ex-Aid Lv.100 & เก็บ Gashat 2 ชิ้นจาก Rider Chess'}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })()}

              {/* KAMEN RIDER FORM CHANGE CARD (For riders unlocked via Catalyst) */}
              {formDef && !formDef.unlockViaMutekiQuest && (
                <div
                  className={`border p-3 space-y-2 ${
                    formMode === 'FINAL'
                      ? 'bg-gradient-to-r from-amber-950/50 to-[#141126] border-amber-400/70'
                      : 'bg-[#0B0E1A] border-amber-500/35'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono text-amber-300 uppercase font-bold">
                        FORM CHANGE · เปลี่ยนร่างไรเดอร์
                      </div>
                      <div className="text-sm font-bold text-white">{formDef.formName}</div>
                    </div>
                    <ItemAmount
                      id="formCatalyst"
                      amount={formCatalystCount}
                      showLabel
                      label="Catalyst"
                      size={17}
                    />
                  </div>

                  <p className="text-[11px] text-slate-300 leading-relaxed">{formDef.lore}</p>

                  <div className="text-[10px] font-mono text-emerald-300 bg-[#090C16] border border-white/10 px-2.5 py-1.5 tabular-nums">
                    โบนัสเมื่อแปลงร่าง: HP +{formDef.statBonus.hpPct}% · ATK +{formDef.statBonus.atkPct}% · DEF +{formDef.statBonus.defPct}% · SPD +{formDef.statBonus.spdAdd} · CRIT +{formDef.statBonus.critRateAdd}% / +{formDef.statBonus.critDmgAdd}% · Ult DMG +{Math.round(formDef.enhancedUltimateMultBonus * 100)}%
                  </div>

                  {progress.unlocked && !isSelectedLocked && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      {!progress.formUnlocked ? (
                        <>
                          <span className="text-[10px] text-amber-200/80">
                            * ซื้อ Hyper Form Catalyst ได้เฉพาะในร้านค้า <strong>Tower Shop</strong> (โหมด Rider Tower)
                          </span>
                          <button
                            disabled={formCatalystCount < 1}
                            onClick={() => {
                              soundFx.ultimate();
                              onUnlockForm?.(selectedChar.id);
                            }}
                            className="min-h-[38px] px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#090B14] font-bold text-xs cursor-pointer"
                          >
                            ปลดล็อกร่าง {formDef.badgeLabel} (1 Catalyst)
                          </button>
                        </>
                      ) : (
                        <div className="w-full grid grid-cols-2 gap-2">
                          <button
                            onClick={() => {
                              soundFx.tap();
                              onToggleForm?.(selectedChar.id, 'BASE');
                            }}
                            className={`min-h-[36px] px-3 border text-xs font-mono font-bold cursor-pointer ${
                              formMode === 'BASE'
                                ? 'bg-sky-600 text-white border-sky-300'
                                : 'bg-[#12172B] text-slate-300 border-[#2C3654]'
                            }`}
                          >
                            BASE FORM
                          </button>
                          <button
                            onClick={() => {
                              soundFx.ultimate();
                              onToggleForm?.(selectedChar.id, 'FINAL');
                            }}
                            className={`min-h-[36px] px-3 border text-xs font-mono font-bold cursor-pointer ${
                              formMode === 'FINAL'
                                ? 'bg-amber-500 text-[#090B14] border-amber-200'
                                : 'bg-[#12172B] text-amber-300 border-amber-500/45'
                            }`}
                          >
                            {formDef.badgeLabel} FORM
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {progress.unlocked ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <button
                    disabled={progress.level >= 100 || save.expPool < nextLevelExp}
                    onClick={() => {
                      soundFx.tap();
                      onLevelUp(selectedChar.id, 1);
                    }}
                    className="min-h-[40px] px-3 py-1.5 bg-[#D9B675] hover:bg-[#FDE68A] disabled:bg-[#1B2033] disabled:text-slate-500 text-[#090B14] font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowUpCircle className="w-3.5 h-3.5" />
                    <span>Lv +1</span>
                    <ItemIcon id="exp" size={14} />
                    <span className="tabular-nums">{nextLevelExp}</span>
                  </button>

                  <button
                    disabled={progress.level >= 100 || save.expPool < nextLevelExp}
                    onClick={() => {
                      soundFx.tap();
                      onLevelUp(selectedChar.id, 5);
                    }}
                    className="min-h-[40px] px-3 py-1.5 bg-[#1A2138] hover:bg-[#232D4B] disabled:opacity-45 text-[#FDE68A] border border-[#D9B675]/40 font-bold text-xs cursor-pointer"
                  >
                    Level +5
                  </button>

                  <button
                    disabled={progress.evolution >= 5 || save.gold < evoCostGold}
                    onClick={() => {
                      soundFx.buff();
                      onEvolve(selectedChar.id);
                    }}
                    className="min-h-[40px] px-3 py-1.5 bg-[#1A2138] hover:bg-[#232D4B] disabled:opacity-45 text-sky-300 border border-sky-500/40 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Ascend ★{progress.evolution}/5</span>
                    <ItemIcon id="gold" size={14} />
                    <span className="tabular-nums">{evoCostGold}</span>
                  </button>

                  {onEvolveWithCrystal && (
                    <button
                      disabled={progress.evolution >= 5 || save.materials.coreCrystal < evoCrystalCost}
                      onClick={() => {
                        soundFx.buff();
                        onEvolveWithCrystal(selectedChar.id);
                      }}
                      className="sm:col-span-3 min-h-[36px] px-3 py-1 bg-[#0F1B2E] hover:bg-[#172844] disabled:opacity-45 text-cyan-200 border border-cyan-500/35 font-mono font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ItemIcon id="coreCrystal" size={15} />
                      <span className="tabular-nums">
                        หรือใช้ Core Crystal ({save.materials.coreCrystal}/{evoCrystalCost}) เพื่อ Ascend ทันที
                      </span>
                    </button>
                  )}
                </div>
              ) : selectedChar.id === 'PR-020M' ? (
                <div className="bg-gradient-to-br from-[#231707] via-[#170F24] to-[#0B0E1A] border border-amber-400/60 p-4 text-xs text-amber-100 space-y-2.5">
                  <div className="font-bold text-[#FFD700] text-center">
                    ตัวละครระดับ SECRET · ไม่เปิดให้สุ่มจากตู้กาชา
                  </div>
                  <p className="text-[11px] text-slate-300 text-center leading-relaxed">
                    ปลดล็อกได้จากการอัป <strong className="text-white">Ex-Aid (PR-020)</strong> ถึง Lv.100 และเก็บ{' '}
                    <strong className="text-amber-300">Maximum Mighty X Gashat</strong> +{' '}
                    <strong className="text-[#FFD700]">Hyper Muteki Gashat</strong> จากโหมด Rider Chess (ชนะ #1 จำนวน 2 รอบ) แล้วกดแปลงร่าง
                  </p>
                  {mutekiStatus && (
                    <div className="space-y-1">
                      {mutekiStatus.conditions.map((cond) => (
                        <div
                          key={cond.id}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1 border text-[11px] ${
                            cond.met
                              ? 'bg-emerald-950/35 border-emerald-500/45 text-emerald-200'
                              : 'bg-[#090C16] border-white/10 text-slate-300'
                          }`}
                        >
                          <span className="truncate">{cond.label}</span>
                          <span className="font-mono text-[10px] font-bold shrink-0">{cond.currentText}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    onClick={() => {
                      soundFx.tap();
                      setSelectedId('PR-020');
                    }}
                    className="w-full min-h-[38px] px-3 py-1.5 bg-[#1B1733] hover:bg-[#28224A] border border-amber-400/60 text-amber-200 font-bold text-xs cursor-pointer"
                  >
                    ไปยัง Kamen Rider Ex-Aid (PR-020) เพื่อดู/กดแปลงร่าง →
                  </button>
                </div>
              ) : isSelectedLocked ? (
                <div className="bg-rose-950/35 border border-rose-400/60 p-4 text-xs text-rose-100 text-center space-y-1.5">
                  <div className="font-bold text-rose-200 inline-flex items-center justify-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    <span>ตัวละครนี้ถูกล็อกไว้ชั่วคราว</span>
                  </div>
                  <p className="text-[11px] text-rose-100/85">
                    {selectedLockReason || 'ตัวละครนี้ยังไม่เปิดให้สุ่มหรือใช้งานในขณะนี้'}
                  </p>
                </div>
              ) : (
                <div className="bg-[#0B0E1A] border border-[#262F48] p-4 text-xs text-slate-400 text-center">
                  ยังไม่ได้ปลดล็อก Rider นี้ — สุ่มได้จากหน้า SUMMON
                </div>
              )}
            </div>
          )}

          {/* TAB 2: TRACES & SKILLS */}
          {activeTab === 'TRACES' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-[#252D46] pb-2">
                <h3 className="text-sm font-bold text-[#FDE68A] tracking-wider uppercase" style={{ fontFamily: 'var(--font-display)' }}>
                  Driver Tech &amp; Skills
                </h3>
                {progress.unlocked && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      disabled={progress.skillLevel >= 10 || save.gold < skillCostGold}
                      onClick={() => {
                        soundFx.buff();
                        onUpgradeSkill(selectedChar.id);
                      }}
                      className="min-h-[34px] px-3 py-1 bg-[#D9B675] hover:bg-[#FDE68A] disabled:opacity-45 text-[#090B14] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Tech Lv.{progress.skillLevel}/10</span>
                      <ItemIcon id="gold" size={14} />
                      <span className="tabular-nums">{skillCostGold}</span>
                    </button>
                    {onUpgradeSkillWithModule && (
                      <button
                        disabled={progress.skillLevel >= 10 || save.materials.skillModule < skillModuleCost}
                        onClick={() => {
                          soundFx.buff();
                          onUpgradeSkillWithModule(selectedChar.id);
                        }}
                        className="min-h-[34px] px-3 py-1 bg-[#142038] hover:bg-[#1C2D4D] disabled:opacity-45 text-cyan-200 border border-cyan-500/45 font-mono font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ItemIcon id="skillModule" size={14} />
                        <span className="tabular-nums">({save.materials.skillModule}/{skillModuleCost})</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Combat Skills & Passive */}
              <div className="space-y-2 text-xs">
                <div className="bg-[#0B0E1A] border-l-4 border-slate-400 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-100 inline-flex items-center gap-1.5">
                      <Swords className="w-3.5 h-3.5 text-slate-300" />
                      <span>Basic · {effectiveSkills.basicSkill.name}</span>
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 bg-[#1B2238] text-sky-300 shrink-0">
                      +{getBasicSkillApGain(effectiveSkills.basicSkill)} AP · +{effectiveSkills.basicSkill.energyGain ?? 25} Energy
                    </span>
                  </div>
                  <p className="mt-1 text-slate-400">{effectiveSkills.basicSkill.description}</p>
                </div>

                <div className="bg-[#0B0E1A] border-l-4 border-sky-400 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sky-300 inline-flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5" />
                      <span>
                        Skill Lv.{progress.skillLevel} ·{' '}
                        {formMode === 'FINAL' && formDef ? formDef.enhancedSkillName : effectiveSkills.activeSkill.name}
                      </span>
                    </span>
                    {(() => {
                      const apCost = getActiveSkillApCost(effectiveSkills.activeSkill);
                      return (
                        <span
                          className={`font-mono text-[10px] px-1.5 py-0.5 shrink-0 ${
                            apCost >= 2 ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40' : 'bg-[#1B2238] text-emerald-300'
                          }`}
                        >
                          {apCost} AP · +{effectiveSkills.activeSkill.energyGain ?? 35} Energy
                        </span>
                      );
                    })()}
                  </div>
                  <p className="mt-1 text-slate-400">{effectiveSkills.activeSkill.description}</p>
                </div>

                <div className="bg-gradient-to-r from-[#23192D] to-[#0B0E1A] border-l-4 border-amber-400 p-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-amber-300 inline-flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5" />
                      <span>
                        Ego Burst ·{' '}
                        {formMode === 'FINAL' && formDef && formDef.enhancedUltimateMultBonus > 0
                          ? `${formDef.enhancedUltimateName} (+${Math.round(formDef.enhancedUltimateMultBonus * 100)}%)`
                          : formMode === 'FINAL' && formDef
                            ? formDef.enhancedUltimateName
                            : effectiveSkills.ultimateSkill.name}
                      </span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {hasCinematicUltimate(selectedChar.id) && (
                        <button
                          onClick={() => {
                            soundFx.tap();
                            setPreviewUltimate(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-pink-600 hover:bg-pink-500 border border-pink-300/70 text-[10px] font-mono font-bold text-white cursor-pointer transition-colors"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>ชมท่าไม้ตาย</span>
                        </button>
                      )}
                      <span className="font-mono text-[10px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300 shrink-0">
                        {(effectiveSkills.ultimateSkill.apDelta ?? 0) > 0
                          ? `0 AP (+${effectiveSkills.ultimateSkill.apDelta} AP)`
                          : '0 AP'}{' '}
                        · {effectiveSkills.ultimateSkill.energyCost ?? 100} Energy
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-slate-300">{effectiveSkills.ultimateSkill.description}</p>
                </div>

                {effectiveSkills.passiveSkill && (
                  <div className="bg-[#0E1E24] border border-teal-400/50 p-2.5 text-[11px] text-teal-100 flex items-start gap-2">
                    <Zap className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
                    <span>
                      <strong>Passive · {effectiveSkills.passiveSkill.name}:</strong> {effectiveSkills.passiveSkill.description}
                    </span>
                  </div>
                )}

                {/* 6-Category Buff System Loadout */}
                {(() => {
                  const buffProfile = resolveRiderBuffProfile(selectedChar, formMode);
                  const auraDef = BUFF_MAP[buffProfile.aura];
                  const passiveDef = BUFF_MAP[buffProfile.passive];
                  return (
                    <div className="bg-[#0C1222] border border-cyan-500/45 p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className="text-cyan-300 font-bold">RIDER BUFF LOADOUT (6-CATEGORY SYSTEM)</span>
                        <span className="text-slate-400">ทำงานจริงในสนามรบ</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="bg-[#080B14] border border-amber-400/35 p-2 flex items-center gap-2">
                          <BuffIcon id={auraDef.id} size={30} />
                          <div className="min-w-0">
                            <div className="text-[9px] font-mono text-amber-300">
                              AURA · {BUFF_CATEGORY_MAP[auraDef.category].titleTh}
                            </div>
                            <div className="text-[11px] font-bold text-white truncate">{auraDef.riderName}</div>
                            <div className="text-[10px] text-slate-300 truncate">{auraDef.combatEffect}</div>
                          </div>
                        </div>
                        <div className="bg-[#080B14] border border-yellow-400/35 p-2 flex items-center gap-2">
                          <BuffIcon id={passiveDef.id} size={30} />
                          <div className="min-w-0">
                            <div className="text-[9px] font-mono text-yellow-300">
                              PASSIVE · {BUFF_CATEGORY_MAP[passiveDef.category].titleTh}
                            </div>
                            <div className="text-[11px] font-bold text-white truncate">{passiveDef.riderName}</div>
                            <div className="text-[10px] text-slate-300 truncate">{passiveDef.combatEffect}</div>
                          </div>
                        </div>
                      </div>
                      {buffProfile.activeBuffs.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {buffProfile.activeBuffs.map((bId) => {
                            const bd = BUFF_MAP[bId];
                            return (
                              <span
                                key={bId}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#080B14] border border-white/15 text-[10px] text-slate-200"
                                title={bd.combatEffect}
                              >
                                <BuffIcon id={bId} size={16} />
                                <span className="font-semibold text-white">{bd.riderName}</span>
                                <span className="text-slate-400">· {bd.thLabel}</span>
                            </span>
                          );
                        })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* TAB 3: KAMEN RIDER HSR RELICS (4 Slots + Auto-Equip + Set Effects) */}
          {activeTab === 'RELICS' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252D46] pb-2">
                <h3 className="text-sm font-bold text-[#FDE68A] tracking-wider uppercase" style={{ fontFamily: 'var(--font-display)' }}>
                  Rider Relics (4 Slots)
                </h3>
                {progress.unlocked && (onAutoEquipRelics || onUnequipAllRelics) ? (
                  <div className="flex items-center gap-1.5">
                    {onAutoEquipRelics && (
                      <button
                        onClick={() => {
                          soundFx.buff();
                          onAutoEquipRelics(selectedChar.id);
                        }}
                        title="จัดเซ็ตอุปกรณ์ที่ตรงกับไรเดอร์ตัวนี้ให้อัตโนมัติ"
                        className="px-2.5 py-1 bg-[#D9B675] hover:bg-[#FDE68A] text-[#090B14] text-[11px] font-mono font-bold cursor-pointer"
                      >
                        ใส่ชุดตรงตัวอัตโนมัติ
                      </button>
                    )}
                    {onUnequipAllRelics && stats.equipped.length > 0 && (
                      <button
                        onClick={() => {
                          soundFx.tap();
                          onUnequipAllRelics(selectedChar.id);
                        }}
                        className="px-2.5 py-1 bg-[#1B2238] hover:bg-[#26304E] text-rose-300 border border-rose-500/40 text-[11px] font-mono cursor-pointer"
                      >
                        ถอดทั้งหมด
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="text-xs font-mono text-slate-400">ครบ 2 / 4 ชิ้นปลดโบนัสเซ็ต</span>
                )}
              </div>

              {/* Matching Signature Rider Set Showcase (inspired by IMG_3030) */}
              {(() => {
                const sigSetId = getSignatureSetIdForChar(selectedChar.id);
                const sigSet = sigSetId ? RELIC_SET_MAP[sigSetId] : null;
                const sigVisual = sigSetId ? RIDER_RELIC_VISUALS[sigSetId] : null;
                if (!sigSet || !sigVisual) return null;
                const matchedEquipped = stats.equipped.filter((eq) => eq.setId === sigSet.id).length;
                return (
                  <div
                    style={{
                      borderColor: sigVisual.frameBorder,
                      background: `linear-gradient(180deg, ${sigVisual.frameBgTop}, ${sigVisual.frameBgBottom})`,
                    }}
                    className="border-2 p-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-lg"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          style={{ color: sigVisual.frameBorder }}
                          className="text-[10px] font-mono font-bold uppercase tracking-wider"
                        >
                          เซ็ตตรงตัว · {sigSet.riderSeries}
                        </span>
                        {isRelicSetLocked(sigSet.id) && (
                          <span className="px-1.5 py-px text-[9px] font-mono font-bold border bg-rose-950/85 border-rose-400/75 text-rose-200 inline-flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> ปิดใช้งานชั่วคราว
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-px text-[9px] font-mono font-bold border ${
                            matchedEquipped === 4
                              ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                              : 'bg-black/45 border-white/25 text-amber-200'
                          }`}
                        >
                          {matchedEquipped}/4 ชิ้น
                        </span>
                      </div>
                      <div className="text-xs font-bold text-[#F8F3E6] truncate mt-0.5">
                        {sigSet.name}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(['helm', 'armor', 'weapon', 'relic'] as EquipSlot[]).map((slot) => {
                        const worn = stats.equipped.find((e) => e.slot === slot && e.setId === sigSet.id);
                        return (
                          <div
                            key={slot}
                            title={`${RELIC_SLOT_META[slot].thLabel}: ${sigSet.pieces[slot].name}`}
                            className={`flex flex-col items-center gap-0.5 ${worn ? 'opacity-100' : 'opacity-45'}`}
                          >
                            <RelicIcon
                              setId={sigSet.id}
                              slot={slot}
                              rarity={worn?.rarity}
                              size={34}
                              showSlotBadge={false}
                              showRarityFrame={Boolean(worn)}
                            />
                            <span className="text-[8px] font-mono text-slate-200 leading-none">
                              {RELIC_SLOT_META[slot].thLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 gap-2.5">
                {EQUIP_SLOTS.map(({ key, label }) => {
                  const rawEquipped = stats.equipped.find((eq) => eq.slot === key);
                  const equipped = rawEquipped ? normalizeRelicItem(rawEquipped) : null;
                  const eqSet = equipped?.setId ? RELIC_SET_MAP[equipped.setId] : null;
                  const eqRc = equipped ? RARITY_COLORS[equipped.rarity] : null;
                  const isMatch = Boolean(equipped && isRelicMatchingRider(equipped.setId, selectedChar.id));
                  const slotSigSetId = getSignatureSetIdForChar(selectedChar.id);
                  return (
                    <button
                      key={key}
                      disabled={!progress.unlocked || isSelectedLocked}
                      onClick={() => {
                        soundFx.tap();
                        setEquipPickerSlot(equipPickerSlot === key ? null : key);
                      }}
                      className={`min-h-[82px] p-2.5 text-left border transition-colors cursor-pointer disabled:opacity-50 ${
                        equipPickerSlot === key
                          ? 'border-[#FDE68A] bg-[#1C233D]'
                          : isMatch
                            ? 'border-emerald-400/80 bg-[#0D1A18] hover:border-amber-300'
                            : equipped && eqRc
                              ? `${eqRc.border} bg-[#0B0E1A] hover:border-[#FDE68A]`
                              : 'border-[#2A334F] bg-[#0B0E1A] hover:border-[#D9B675]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                        <span className="text-sky-300 font-bold truncate">{label}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {isMatch && (
                            <span className="px-1 py-px bg-emerald-500/20 border border-emerald-400/70 text-emerald-200 text-[8px] font-bold">
                              ตรงตัว ✓
                            </span>
                          )}
                          {equipped && (
                            <span className={`font-bold ${eqRc?.text}`}>
                              {equipped.rarity} +{equipped.level ?? 0}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 mt-1.5">
                        {equipped ? (
                          <RelicIcon item={equipped} size={42} showSlotBadge={false} />
                        ) : slotSigSetId ? (
                          <div className="opacity-25 shrink-0">
                            <RelicIcon
                              setId={slotSigSetId}
                              slot={key}
                              size={38}
                              showSlotBadge={false}
                              showRarityFrame={false}
                            />
                          </div>
                        ) : null}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[#F1EDE4] truncate">
                            {equipped ? equipped.name : `— ช่องว่าง (${RELIC_SLOT_META[key].thLabel}) —`}
                          </div>
                          {equipped && equipped.mainStat ? (
                            <div className="text-[10px] font-mono text-[#D9B675] truncate mt-0.5 tabular-nums">
                              {RELIC_STAT_LABELS[equipped.mainStat.key].label} {formatRelicStatValue(equipped.mainStat)}
                              {eqSet ? ` · ${getSignatureRiderLabel(eqSet.id)}` : ''}
                            </div>
                          ) : slotSigSetId ? (
                            <div className="text-[9.5px] font-mono text-slate-400 truncate mt-0.5">
                              แนะนำ: เซ็ต {getSignatureRiderLabel(slotSigSetId)}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active Relic Set Bonuses */}
              <div className="bg-[#0B0E1A] border border-[#252D46] p-3 space-y-1.5">
                <div className="text-[10px] font-mono font-bold text-[#D9B675] uppercase">
                  Active Relic Set Bonuses
                </div>
                {stats.activeSets.length === 0 ? (
                  <div className="text-xs text-slate-400">
                    สวมใส่ Relic จากเซ็ตเดียวกัน 2 ชิ้น หรือ 4 ชิ้นเพื่อเปิดใช้งานโบนัสเซ็ตไรเดอร์
                  </div>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {stats.activeSets.map((act) => (
                      <div
                        key={act.set.id}
                        className={`p-2 border ${
                          act.has2Piece
                            ? act.set.isSecret
                              ? 'bg-fuchsia-950/35 border-fuchsia-400/60'
                              : 'bg-[#12182D] border-[#D9B675]/45'
                            : 'bg-[#0E1222] border-white/10 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-bold">
                          <span className={`inline-flex items-center gap-1.5 min-w-0 ${act.set.isSecret ? 'text-fuchsia-200' : 'text-[#FDE68A]'}`}>
                            {act.set.tierRarity && (
                              <span
                                className={`px-1 py-0.25 text-[9px] border shrink-0 ${RARITY_COLORS[act.set.tierRarity].bg} ${RARITY_COLORS[act.set.tierRarity].border} ${RARITY_COLORS[act.set.tierRarity].text}`}
                              >
                                {act.set.tierRarity}
                              </span>
                            )}
                            <span className="truncate">{act.set.name} ({act.set.riderSeries})</span>
                          </span>
                          <span className={act.has4Piece ? 'text-emerald-300 shrink-0' : act.has2Piece ? 'text-sky-300 shrink-0' : 'text-slate-400 shrink-0'}>
                            {act.count}/4
                          </span>
                        </div>
                        <div className={`text-[11px] mt-0.5 ${act.has2Piece ? 'text-emerald-200' : 'text-slate-500'}`}>
                          [2-Pc] {act.set.twoPieceDesc}
                        </div>
                        <div className={`text-[11px] ${act.has4Piece ? 'text-amber-200' : 'text-slate-500'}`}>
                          [4-Pc] {act.set.fourPieceDesc}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {equipPickerSlot && (
                <div className="bg-[#0B0E1A] border border-[#D9B675]/50 p-3 space-y-2.5">
                  {(() => {
                    const rawCur = stats.equipped.find((e) => e.slot === equipPickerSlot);
                    const cur = rawCur ? normalizeRelicItem(rawCur) : null;
                    const curLevel = cur?.level ?? 0;
                    const nextMilestone = getRelicNextMilestoneLevel(curLevel);
                    const curCost = cur ? getRelicUpgradeCost(cur) : null;
                    const milestoneCost = cur ? getRelicMultiUpgradeCost(cur, nextMilestone) : null;
                    const canEnhanceCur =
                      Boolean(cur && curCost && !curCost.maxed && save.gold >= curCost.gold && save.materials.gearAlloy >= curCost.alloy);
                    const canEnhanceMilestone =
                      Boolean(cur && milestoneCost && !milestoneCost.maxed && milestoneCost.steps > 0 && save.gold >= milestoneCost.gold && save.materials.gearAlloy >= milestoneCost.alloy);
                    return (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-[#FDE68A] font-bold uppercase">
                            Select {RELIC_SLOT_META[equipPickerSlot].hsrName} ({RELIC_SLOT_META[equipPickerSlot].riderPart})
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {cur && (onUpgradeRelicTo || onUpgradeRelic) && curCost && (
                              <>
                                <button
                                  disabled={!canEnhanceCur}
                                  onClick={() => {
                                    soundFx.buff();
                                    if (onUpgradeRelicTo) onUpgradeRelicTo(cur.uid, curLevel + 1);
                                    else onUpgradeRelic?.(cur.uid);
                                  }}
                                  className="px-2 py-1 bg-[#D9B675] hover:bg-[#FDE68A] disabled:bg-[#1B2033] disabled:text-slate-500 text-[#090B14] text-[10px] font-bold whitespace-nowrap cursor-pointer tabular-nums"
                                >
                                  {curCost.maxed ? 'MAX +15' : `+1 (${curCost.gold}G·${curCost.alloy}A)`}
                                </button>
                                {!curCost.maxed && onUpgradeRelicTo && milestoneCost && milestoneCost.steps > 1 && (
                                  <button
                                    disabled={!canEnhanceMilestone}
                                    onClick={() => {
                                      soundFx.buff();
                                      onUpgradeRelicTo(cur.uid, nextMilestone);
                                    }}
                                    className="px-2 py-1 bg-[#1B2642] hover:bg-[#253459] disabled:opacity-40 border border-sky-400/50 text-sky-200 text-[10px] font-bold whitespace-nowrap cursor-pointer tabular-nums"
                                  >
                                    → +{nextMilestone} ({milestoneCost.gold}G)
                                  </button>
                                )}
                              </>
                            )}
                            {cur && (
                              <button
                                onClick={() => onEquipItem(cur.uid, null)}
                                className="text-rose-300 underline whitespace-nowrap cursor-pointer text-[11px]"
                              >
                                ถอดอุปกรณ์
                              </button>
                            )}
                          </div>
                        </div>

                        {cur && cur.mainStat && (
                          <div className="bg-[#12172B] border border-white/10 p-2 text-[11px] font-mono tabular-nums space-y-1">
                            <div className="flex justify-between text-[#FDE68A] font-bold">
                              <span>MAIN · {RELIC_STAT_LABELS[cur.mainStat.key].label}</span>
                              <span>{formatRelicStatValue(cur.mainStat)}</span>
                            </div>
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-slate-300">
                              {(cur.subStats || []).map((s, idx) => (
                                <span key={`${s.key}-${idx}`}>
                                  {RELIC_STAT_LABELS[s.key].label} {formatRelicStatValue(s)}
                                  {(s.rollCount ?? 1) > 1 ? ` (×${s.rollCount})` : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {slotCandidates.length === 0 ? (
                    <div className="text-xs text-slate-400">
                      ยังไม่มีอุปกรณ์ในช่องนี้ (รับเพิ่มจาก Story, Dimension, Crisis, Raid, Tower หรือหลอมที่ Bag → Belt Forge)
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                      {[...slotCandidates]
                        .sort((a, b) => {
                          const aMatch = isRelicMatchingRider(a.setId, selectedChar.id) ? 1 : 0;
                          const bMatch = isRelicMatchingRider(b.setId, selectedChar.id) ? 1 : 0;
                          if (bMatch !== aMatch) return bMatch - aMatch;
                          return scoreRelicItem(b, selectedChar.role) - scoreRelicItem(a, selectedChar.role);
                        })
                        .map((rawItem) => {
                          const item = normalizeRelicItem(rawItem);
                          const isHere = item.equippedToCharId === selectedChar.id;
                          const itemSet = item.setId ? RELIC_SET_MAP[item.setId] : null;
                          const itemRc = RARITY_COLORS[item.rarity];
                          const score = scoreRelicItem(item, selectedChar.role);
                          const isMatch = isRelicMatchingRider(item.setId, selectedChar.id);
                          return (
                            <button
                              key={item.uid}
                              onClick={() => onEquipItem(item.uid, isHere ? null : selectedChar.id)}
                              className={`w-full min-h-[56px] px-3 py-2 text-left text-xs border flex items-center justify-between gap-2.5 cursor-pointer ${
                                isMatch
                                  ? 'bg-[#102420] hover:bg-[#16312B] border-emerald-400/65'
                                  : 'bg-[#14192B] hover:bg-[#1E2640] border-[#2D3856]'
                              }`}
                            >
                              <RelicIcon item={item} size={42} showSlotBadge={false} />
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-[#F1EDE4] truncate flex items-center gap-1.5">
                                  <span className={`font-mono ${itemRc.text}`}>
                                    [{item.rarity} +{item.level ?? 0}]
                                  </span>
                                  <span className="truncate">{item.name}</span>
                                  {isMatch && (
                                    <span className="px-1 py-px bg-emerald-500/25 border border-emerald-400/80 text-emerald-200 text-[9px] font-mono font-bold shrink-0">
                                      ตรงตัว ✓
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-300 font-mono truncate tabular-nums">
                                  {item.mainStat ? `${RELIC_STAT_LABELS[item.mainStat.key].label} ${formatRelicStatValue(item.mainStat)}` : ''}
                                  {itemSet ? ` · ของ ${getSignatureRiderLabel(itemSet.id)}` : ''} · Score {score}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono truncate tabular-nums">
                                  {(item.subStats || [])
                                    .map((s) => `${RELIC_STAT_LABELS[s.key].label} ${formatRelicStatValue(s)}${(s.rollCount ?? 1) > 1 ? `×${s.rollCount}` : ''}`)
                                    .join(' · ')}
                                </div>
                              </div>
                              <span className="text-[11px] text-[#D9B675] font-bold shrink-0 whitespace-nowrap">
                                {isHere ? 'สวมใส่อยู่' : item.equippedToCharId ? 'ย้ายมาใส่' : 'สวมใส่'}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: EIDOLONS / AWAKENING */}
          {activeTab === 'EIDOLONS' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#252D46] pb-2">
                <h3 className="text-sm font-bold text-[#FDE68A] tracking-wider uppercase" style={{ fontFamily: 'var(--font-display)' }}>
                  Rider Crest (Awakening)
                </h3>
                <span className="text-xs font-mono text-violet-300">
                  Shards: {progress.shards}/{awakenShardCost}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((tier) => {
                  const active = progress.awakening >= tier;
                  return (
                    <div
                      key={tier}
                      className={`p-3 border text-center ${
                        active
                          ? 'bg-violet-950/60 border-violet-400 text-violet-200'
                          : 'bg-[#0B0E1A] border-[#252D46] text-slate-500'
                      }`}
                    >
                      <Star className={`w-5 h-5 mx-auto ${active ? 'fill-violet-300 text-violet-200' : ''}`} />
                      <div className="text-xs font-mono font-bold mt-1">C{tier}</div>
                      <div className="text-[9px] mt-0.5">+8% ALL</div>
                    </div>
                  );
                })}
              </div>

              {selectedChar.eidolonNotes && selectedChar.eidolonNotes.length > 0 && (
                <div className="bg-[#0B0E1A] border border-[#232B42] p-3 space-y-1 text-[11px]">
                  {selectedChar.eidolonNotes.map((note, idx) => (
                    <div
                      key={idx}
                      className={progress.awakening >= idx + 1 ? 'text-violet-200' : 'text-slate-400'}
                    >
                      {note}
                    </div>
                  ))}
                </div>
              )}

              <button
                disabled={!progress.unlocked || progress.awakening >= 5 || progress.shards < awakenShardCost}
                onClick={() => {
                  soundFx.ultimate();
                  onAwaken(selectedChar.id);
                }}
                className="min-h-[46px] w-full px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-45 text-white font-bold text-xs cursor-pointer"
              >
                {progress.awakening >= 5
                  ? 'MAX RIDER CREST REACHED'
                  : `Activate Crest C${progress.awakening + 1} (${progress.shards}/${awakenShardCost} Shards)`}
              </button>
            </div>
          )}

          {/* TAB 5: 5-STATE ANIMATION LAB & CUSTOM SPRITE UPLOAD */}
          {activeTab === 'SPRITE_LAB' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252D46] pb-2">
                <h3 className="text-sm font-bold text-[#FDE68A] tracking-wider uppercase" style={{ fontFamily: 'var(--font-display)' }}>
                  5-State Animation Lab
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      soundFx.tap();
                      setSpriteMode('BATTLE');
                      setShowSpriteSheet(false);
                    }}
                    className={`min-h-[34px] px-2.5 text-xs font-bold cursor-pointer ${
                      spriteMode === 'BATTLE' && !showSpriteSheet
                        ? 'bg-[#D9B675] text-[#090B14]'
                        : 'bg-[#14192B] text-slate-300'
                    }`}
                  >
                    Battle
                  </button>
                  <button
                    onClick={() => {
                      soundFx.tap();
                      setSpriteMode('FULL_BODY');
                      setShowSpriteSheet(false);
                    }}
                    className={`min-h-[34px] px-2.5 text-xs font-bold cursor-pointer ${
                      spriteMode === 'FULL_BODY' && !showSpriteSheet
                        ? 'bg-[#D9B675] text-[#090B14]'
                        : 'bg-[#14192B] text-slate-300'
                    }`}
                  >
                    Full Body
                  </button>
                  <button
                    onClick={() => {
                      soundFx.tap();
                      setShowSpriteSheet((v) => !v);
                    }}
                    className={`min-h-[34px] px-2.5 text-xs font-bold border cursor-pointer ${
                      showSpriteSheet
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                        : 'bg-[#14192B] border-[#2C3552] text-slate-300'
                    }`}
                  >
                    Sprite Sheet
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {ANIM_STATES.map((st) => (
                  <button
                    key={st}
                    onClick={() => {
                      soundFx.tap();
                      setSpriteMode('BATTLE');
                      setShowSpriteSheet(false);
                      setAnimState(st);
                    }}
                    className={`min-h-[40px] px-1 text-[11px] font-mono font-semibold border transition-colors cursor-pointer truncate ${
                      animState === st && spriteMode === 'BATTLE' && !showSpriteSheet
                        ? 'bg-[#D9B675] text-[#090B14] border-[#FDE68A]'
                        : 'bg-[#0B0E1A] text-slate-300 border-[#28314D] hover:border-[#D9B675]/50'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {selectedChar.id === 'PR-005' && (
                <div className="pt-2 border-t border-[#222B45] space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-amber-300 font-bold">OOO ON-HIT & IMPACT FX (6 STYLES)</span>
                    <span className="text-slate-400">กดเพื่อทดสอบเอฟเฟกต์</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {OOO_VFX_CATALOG.map((item) => (
                      <button
                        key={item.kind}
                        onClick={() => {
                          setSpriteMode('BATTLE');
                          setShowSpriteSheet(false);
                          const mappedAnim: AnimState =
                            item.kind === 'OOO_MEDAJALIBUR'
                              ? 'SLASH'
                              : item.kind === 'OOO_PIERCE_KICK' || item.kind === 'OOO_SCANNING_FINISHER'
                                ? 'FINISHER'
                                : 'ATTACK';
                          setAnimState(mappedAnim);
                          if (item.kind === 'OOO_SCANNING_FINISHER') {
                            soundFx.playOooTatobaKickImpact();
                          } else if (item.kind === 'OOO_MEDAJALIBUR') {
                            soundFx.skill();
                          } else {
                            soundFx.hit();
                          }
                          const id = Date.now();
                          setPreviewOooVfx({ id, kind: item.kind, label: item.badgeText });
                          window.setTimeout(() => {
                            setPreviewOooVfx((prev) => (prev?.id === id ? null : prev));
                          }, 620);
                        }}
                        className="px-2 py-1.5 text-left bg-[#0B0E1A] hover:bg-[#171E34] border border-[#28314D] hover:border-amber-400/70 transition-colors cursor-pointer"
                      >
                        <div className="text-[10px] font-mono font-bold text-amber-300">
                          {item.code}. {item.label}
                        </div>
                        <div className="text-[9px] font-mono text-slate-400 truncate">{item.subtitle}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedChar.id === 'PR-016' && <WSpriteLabPanel />}
              {selectedChar.id === 'PR-017' && <WizardSpriteLabPanel />}
              {selectedChar.id === 'PR-010' && <FourzeSpriteLabPanel />}
              {selectedChar.id === 'PR-012' && <GaimSpriteLabPanel />}
              {selectedChar.id === 'PR-003' && <ZioSpriteLabPanel />}
              {selectedChar.id === 'PR-018' && <GhostSpriteLabPanel />}
              {selectedChar.id === 'PR-008' && <DriveSpriteLabPanel />}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] px-3 py-1.5 text-xs bg-[#171C2E] hover:bg-[#222A44] text-slate-200 border border-[#344061] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#D9B675]" />
                  <span>แนบภาพอ้างอิง ({spriteMode === 'FULL_BODY' ? 'Full Body' : 'Battle'})</span>
                </button>

                {(progress.customFullBodyImage || progress.customBattleImage) && (
                  <button
                    onClick={() => onUploadCustomSprite(selectedChar.id, spriteMode, undefined)}
                    className="min-h-[40px] px-3 py-1.5 text-xs text-rose-300 hover:text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>คืนค่า Pixel Sprite</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
        </>
      )}

      {previewUltimate && (
        <UltimateCutscene
          character={selectedChar}
          formMode={formMode}
          customImageUrl={progress.customBattleImage}
          skillName={formMode === 'FINAL' && formDef ? formDef.enhancedUltimateName : selectedChar.ultimateSkill.name}
          showExplosionInCutscene
          onComplete={() => setPreviewUltimate(false)}
        />
      )}
    </div>
  );
};
