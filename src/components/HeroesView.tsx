import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpCircle,
  ArrowUpDown,
  CheckCircle2,
  ChevronRight,
  Circle,
  Flame,
  Home,
  ImagePlus,
  LayoutGrid,
  Lock,
  Play,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Star,
  Swords,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { CHARACTER_MAP, CHARACTERS } from '../data/characters';
import { getCharLockReasonTh, isCharLocked, isRelicSetLocked } from '../data/contentLocks';
import { ElementIcon } from './ElementBadge';
import { ELEMENT_META } from '../utils/elementSystem';
import {
  loadFavoriteRiderIds,
  matchesRiderSearch,
  OwnershipFilter,
  toggleFavoriteRiderId,
} from '../styles/rpgTokens';
import {
  getNeoEraBadgeLabel,
  getRiderAccentColors,
  matchesNeoEraFilter,
  NeoEraFilter,
  resolveRiderVisuals,
} from '../data/riderVisualRegistry';
import { RiderCard } from './RiderCard';
import { RiderDisplayArt } from './RiderDisplayArt';
import { CharacterFilterSidebar } from './CharacterFilterSidebar';
import { RiderFilterDrawer } from './RiderFilterDrawer';
import { NeoCharacterMenu, GamePanel } from './NeoCharacterMenu';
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
import {
  AnimState,
  ElementType,
  EquipSlot,
  EquipmentItem,
  PlayerSaveState,
  Rarity,
  RiderFormMode,
  RiderRole,
  SkillDefinition,
  SpriteMode,
} from '../types/game';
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
import { ROLE_META, RoleIcon } from './RoleBadge';
import { ItemAmount, ItemIcon } from './ItemIcon';
import { BUFF_CATEGORY_MAP, BUFF_MAP, resolveRiderBuffProfile } from '../data/buffSystem';
import {
  DEFAULT_COMBAT_CONFIG,
  getCanonicalActiveCooldown,
  getCanonicalGlobalCooldown,
  getCanonicalUltimateCooldown,
} from '../combat';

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
  onBackHome?: () => void;
  onNavigatePanel?: (panel: GamePanel) => void;
  navigationLocked?: boolean;
}

type DetailTabId = 'STATS' | 'SKILLS' | 'GEAR' | 'CREST' | 'FORMS' | 'ANIM_LAB';

const DETAIL_TABS: Array<{ id: DetailTabId; label: string }> = [
  { id: 'STATS', label: 'Stats' },
  { id: 'SKILLS', label: 'Skills' },
  { id: 'GEAR', label: 'Gear' },
  { id: 'CREST', label: 'Crest' },
  { id: 'FORMS', label: 'Forms' },
  { id: 'ANIM_LAB', label: 'Anim Lab' },
];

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

const RARITY_COLOR_HEX: Record<Rarity, string> = {
  SECRET: '#DB2777',
  UR: '#D97706',
  SSR: '#EA580C',
  SR: '#7C3AED',
  R: '#18A6C4',
};

function formatSkillTargetLabel(target: SkillDefinition['target']): string {
  switch (target) {
    case 'SINGLE_ENEMY':
      return 'Single Enemy';
    case 'ALL_ENEMIES':
      return 'All Enemies';
    case 'SELF_SHIELD':
      return 'Self Shield';
    case 'TEAM_DEF_BUFF':
      return 'Team DEF Buff';
    case 'TEAM_ATK_BUFF':
      return 'Team ATK Buff';
    case 'TEAM_HEAL':
      return 'Team Heal';
    default:
      return String(target).replace(/_/g, ' ');
  }
}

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
  onBackHome,
  onNavigatePanel,
  navigationLocked = false,
}) => {
  const [viewMode, setViewMode] = useState<'COLLECTION' | 'DETAIL'>('COLLECTION');
  const [sortBy, setSortBy] = useState<HeroSortKey>('POWER');
  const [selectedId, setSelectedId] = useState<string>('PR-001');
  const [activeTab, setActiveTab] = useState<DetailTabId>('STATS');
  const [rarityFilter, setRarityFilter] = useState<'ALL' | Rarity>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | RiderRole>('ALL');
  const [eraFilter, setEraFilter] = useState<NeoEraFilter>('ALL');
  const [elementFilter, setElementFilter] = useState<'ALL' | ElementType>('ALL');
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [switcherDrawerOpen, setSwitcherDrawerOpen] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavoriteRiderIds());
  const [spriteMode, setSpriteMode] = useState<SpriteMode>('BATTLE');
  const [animState, setAnimState] = useState<AnimState>('IDLE');
  const [showSpriteSheet, setShowSpriteSheet] = useState(false);
  const [equipPickerSlot, setEquipPickerSlot] = useState<EquipSlot | null>(null);
  const [previewUltimate, setPreviewUltimate] = useState(false);
  const [previewOooVfx, setPreviewOooVfx] = useState<{ id: number; kind: OooVfxKind; label: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const collectionScrollRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number>(0);
  const activeSwitcherBtnRef = useRef<HTMLButtonElement | null>(null);

  // Restore scroll position when returning to Collection
  useEffect(() => {
    if (viewMode === 'COLLECTION' && collectionScrollRef.current) {
      collectionScrollRef.current.scrollTop = savedScrollTopRef.current;
    }
  }, [viewMode]);

  // Auto-scroll selected Rider into view in the left Quick Switcher
  useEffect(() => {
    if (viewMode === 'DETAIL') {
      activeSwitcherBtnRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selectedId, viewMode]);

  // Handle external focusHeroId jumps (e.g. from Team or Summon)
  useEffect(() => {
    if (focusHeroId && CHARACTER_MAP[focusHeroId]) {
      setSelectedId(focusHeroId);
      setActiveTab('STATS');
      setViewMode('DETAIL');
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

  const activeFilterCount =
    (rarityFilter !== 'ALL' ? 1 : 0) +
    (roleFilter !== 'ALL' ? 1 : 0) +
    (eraFilter !== 'ALL' ? 1 : 0) +
    (ownershipFilter !== 'ALL' ? 1 : 0);

  const hasActiveFilter =
    activeFilterCount > 0 ||
    elementFilter !== 'ALL' ||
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
      if (!matchesNeoEraFilter(c, eraFilter)) return false;
      if (elementFilter !== 'ALL' && c.element !== elementFilter) return false;
      const owned = Boolean(save.heroes[c.id]?.unlocked) && !isCharLocked(c.id);
      if (ownershipFilter === 'OWNED' && !owned) return false;
      if (ownershipFilter === 'UNOWNED' && owned) return false;
      if (ownershipFilter === 'FAVORITES' && !favoriteIds.includes(c.id)) return false;
      return matchesRiderSearch(c, searchQuery, [ELEMENT_META[c.element].labelTh, getNeoEraBadgeLabel(c)]);
    });

    return [...list].sort((a, b) => {
      const sa = heroStatsMap[a.id] ?? { power: 0, spd: 0, level: 1 };
      const sb = heroStatsMap[b.id] ?? { power: 0, spd: 0, level: 1 };
      if (sortBy === 'POWER') {
        return sb.power - sa.power || RARITY_SORT_RANK[b.rarity] - RARITY_SORT_RANK[a.rarity] || a.id.localeCompare(b.id);
      }
      if (sortBy === 'LEVEL') {
        return sb.level - sa.level || sb.power - sa.power || a.id.localeCompare(b.id);
      }
      if (sortBy === 'SPD') {
        return sb.spd - sa.spd || sb.power - sa.power || a.id.localeCompare(b.id);
      }
      if (sortBy === 'RARITY') {
        return RARITY_SORT_RANK[b.rarity] - RARITY_SORT_RANK[a.rarity] || sb.power - sa.power || a.id.localeCompare(b.id);
      }
      return (a.codexIndex ?? 999) - (b.codexIndex ?? 999) || a.id.localeCompare(b.id);
    });
  }, [rarityFilter, roleFilter, eraFilter, elementFilter, ownershipFilter, favoriteIds, searchQuery, save.heroes, heroStatsMap, sortBy]);

  const switcherChars = useMemo(
    () => (filteredChars.some((c) => c.id === selectedId) ? filteredChars : CHARACTERS),
    [filteredChars, selectedId]
  );

  const handleToggleFavorite = (charId: string) => {
    soundFx.tap();
    setFavoriteIds((prev) => toggleFavoriteRiderId(prev, charId));
  };

  const openDetailFor = (charId: string) => {
    if (collectionScrollRef.current) {
      savedScrollTopRef.current = collectionScrollRef.current.scrollTop;
    }
    soundFx.tap();
    setSelectedId(charId);
    setFilterDrawerOpen(false);
    setEquipPickerSlot(null);
    setShowSpriteSheet(false);
    setPreviewOooVfx(null);
    setViewMode('DETAIL');
  };

  const returnToCollection = () => {
    soundFx.tap();
    setEquipPickerSlot(null);
    setShowSpriteSheet(false);
    setPreviewOooVfx(null);
    setSwitcherDrawerOpen(false);
    setViewMode('COLLECTION');
  };

  const selectedChar = CHARACTER_MAP[selectedId] || CHARACTERS[0];
  const isSelectedLocked = isCharLocked(selectedChar.id);
  const selectedLockReason = getCharLockReasonTh(selectedChar.id);
  const progress = save.heroes[selectedChar.id];
  const owned = Boolean(progress?.unlocked) && !isSelectedLocked;
  const formMode: RiderFormMode = progress.formUnlocked && progress.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
  const formDef = getRiderFormDef(selectedChar.id);
  const effectiveSkills = getEffectiveSkills(selectedChar, formMode);
  const visuals = useMemo(
    () => resolveRiderVisuals(selectedChar, formMode, progress),
    [selectedChar, formMode, progress]
  );
  const accentColors = useMemo(
    () => getRiderAccentColors(selectedChar, formMode),
    [selectedChar, formMode]
  );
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
  const expPct = progress.level >= 100 ? 100 : Math.min(100, Math.round((save.expPool / Math.max(1, nextLevelExp)) * 100));
  const evoCostGold = (progress.evolution + 1) * 600;
  const evoCrystalCost = (progress.evolution + 1) * 4;
  const skillCostGold = progress.skillLevel * 350;
  const skillModuleCost = progress.skillLevel * 3;
  const awakenShardCost = (progress.awakening + 1) * 20;
  const unlockedCount = Object.values(save.heroes).filter((h) => h.unlocked && !isCharLocked(h.charId)).length;

  const spriteSheetUrl = useMemo(() => {
    if (!showSpriteSheet || activeTab !== 'ANIM_LAB') return '';
    return generateSpriteSheetPreview(selectedChar, formMode);
  }, [selectedChar, showSpriteSheet, formMode, activeTab]);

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

  const rarityHex = RARITY_COLOR_HEX[selectedChar.rarity];

  return (
    <div className="neo-pixel-shell w-full h-full min-h-0 flex flex-col overflow-hidden">
      {/* =================================================================== */}
      {/* COLLECTION SCREEN (CZN Combatant List Inspired)                     */}
      {/* =================================================================== */}
      {viewMode === 'COLLECTION' ? (
        <>
          {/* Compact Top Navigation Bar */}
          <header className="shrink-0 bg-[#E9EDF1] border-b border-[#CBD5E1] px-2.5 sm:px-4 pl-safe pr-safe pt-safe">
            <div className="max-w-[1920px] mx-auto min-h-[50px] sm:min-h-[56px] flex items-center justify-between gap-2">
              {/* Left: Dark Back Button + Title */}
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                {onBackHome && (
                  <button
                    type="button"
                    disabled={navigationLocked}
                    onClick={() => {
                      soundFx.tap();
                      onBackHome();
                    }}
                    aria-label="Back to Home"
                    className="w-10 h-9 sm:w-11 sm:h-10 bg-[#252C36] hover:bg-[#1A2028] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18A6C4]"
                  >
                    <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
                  </button>
                )}
                <div className="min-w-0 flex items-baseline gap-2.5">
                  <h1 className="font-display text-sm sm:text-lg font-bold tracking-wide text-[#252C36] truncate leading-none">
                    RIDER COLLECTION
                  </h1>
                  <span className="hidden sm:inline font-mono text-xs font-semibold tabular-nums text-[#748697] whitespace-nowrap">
                    {unlockedCount}/{CHARACTERS.length} · {filteredChars.length} shown
                  </span>
                </div>
              </div>

              {/* Right: Search + Filter + Sort + Home + Menu */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Search input */}
                <div className="relative hidden md:block">
                  <Search className="w-3.5 h-3.5 text-[#748697] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Rider..."
                    aria-label="Search Riders"
                    className="h-9 sm:h-10 w-36 lg:w-48 pl-8 pr-7 bg-[#FAFBFC] border border-[#CBD5E1] text-xs text-[#252C36] placeholder:text-[#748697] focus:outline-none focus:border-[#18A6C4]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#748697] hover:text-[#252C36] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Filter Popover Button */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.tap();
                      setFilterDrawerOpen((v) => !v);
                    }}
                    aria-expanded={filterDrawerOpen}
                    aria-label="Filter Riders"
                    className={`h-9 sm:h-10 px-2.5 sm:px-3 border flex items-center gap-1.5 text-xs font-bold cursor-pointer transition-colors ${
                      filterDrawerOpen || activeFilterCount > 0
                        ? 'bg-[#252C36] text-white border-[#252C36]'
                        : 'bg-[#FAFBFC] text-[#252C36] border-[#CBD5E1] hover:border-[#252C36]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Filter</span>
                    {activeFilterCount > 0 && (
                      <span className="font-mono text-[10px] bg-[#18A6C4] text-white px-1 leading-tight tabular-nums">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>

                  <RiderFilterDrawer
                    open={filterDrawerOpen}
                    onClose={() => setFilterDrawerOpen(false)}
                    eraFilter={eraFilter}
                    onEraChange={setEraFilter}
                    roleFilter={roleFilter}
                    onRoleChange={setRoleFilter}
                    rarityFilter={rarityFilter}
                    onRarityChange={setRarityFilter}
                    ownershipFilter={ownershipFilter}
                    onOwnershipChange={setOwnershipFilter}
                    onReset={resetAllFilters}
                    hasActiveFilter={hasActiveFilter}
                    totalMatched={filteredChars.length}
                  />
                </div>

                {/* Sort Select */}
                <label className="relative inline-flex items-center">
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#748697] absolute left-2.5 pointer-events-none" />
                  <select
                    aria-label="Sort Riders"
                    value={sortBy}
                    onChange={(e) => {
                      soundFx.tap();
                      setSortBy(e.target.value as HeroSortKey);
                    }}
                    className="h-9 sm:h-10 pl-8 pr-6 bg-[#FAFBFC] border border-[#CBD5E1] hover:border-[#252C36] text-xs font-mono font-bold text-[#252C36] cursor-pointer focus:outline-none focus:border-[#18A6C4]"
                  >
                    <option value="POWER">Power</option>
                    <option value="LEVEL">Level</option>
                    <option value="SPD">Speed</option>
                    <option value="RARITY">Rarity</option>
                    <option value="ID">Codex ID</option>
                  </select>
                </label>

                {/* Home Button */}
                {onBackHome && (
                  <button
                    type="button"
                    disabled={navigationLocked}
                    onClick={() => {
                      soundFx.tap();
                      onBackHome();
                    }}
                    aria-label="Home"
                    title="Home"
                    className="hidden sm:flex w-9 h-9 sm:w-10 sm:h-10 items-center justify-center bg-[#FAFBFC] hover:bg-white text-[#252C36] border border-[#CBD5E1] hover:border-[#252C36] transition-colors cursor-pointer disabled:opacity-40"
                  >
                    <Home className="w-4 h-4" />
                  </button>
                )}

                {/* Menu Dropdown */}
                <NeoCharacterMenu onNavigatePanel={onNavigatePanel} disabled={navigationLocked} />
              </div>
            </div>
          </header>

          {/* Main Body: Left Vertical Element Filter Rail + Scrollable 2:3 Grid */}
          <div className="flex-1 min-h-0 flex max-w-[1920px] w-full mx-auto overflow-hidden">
            <CharacterFilterSidebar
              selectedElement={elementFilter}
              onSelectElement={setElementFilter}
              countsByElement={countsByElement}
            />

            <div
              ref={collectionScrollRef}
              className="flex-1 min-w-0 min-h-0 overflow-y-auto px-2.5 sm:px-4 py-2.5 sm:py-3.5 pb-safe"
            >
              {/* Compact Active Filter / Search Bar (mobile search + filter summary) */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2 text-xs font-mono text-[#748697] min-w-0">
                  <span className="sm:hidden tabular-nums font-bold text-[#252C36]">
                    {unlockedCount}/{CHARACTERS.length}
                  </span>
                  {hasActiveFilter ? (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#252C36]">
                      <span className="text-[#748697]">Active:</span>
                      {[
                        eraFilter !== 'ALL' ? eraFilter : null,
                        elementFilter !== 'ALL' ? elementFilter : null,
                        roleFilter !== 'ALL' ? roleFilter : null,
                        rarityFilter !== 'ALL' ? rarityFilter : null,
                        ownershipFilter !== 'ALL' ? ownershipFilter : null,
                        searchQuery.trim() ? `"${searchQuery.trim()}"` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        className="ml-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#18A6C4] hover:text-[#252C36] underline underline-offset-2 cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  ) : (
                    <span className="hidden sm:inline text-[11px]">
                      Select any Rider to inspect full stats, skills, gear, forms &amp; animations
                    </span>
                  )}
                </div>

                {/* Quick Era Switcher (subtle text buttons, unboxed feel) */}
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {(['ALL', 'HEISEI', 'REIWA', 'EVENT', 'SECRET'] as NeoEraFilter[]).map((era) => {
                    const active = eraFilter === era;
                    return (
                      <button
                        key={era}
                        type="button"
                        onClick={() => {
                          soundFx.tap();
                          setEraFilter(era);
                        }}
                        className={`px-2 py-1 text-[10px] font-mono font-bold transition-colors cursor-pointer whitespace-nowrap border-b-2 ${
                          active
                            ? 'text-[#252C36] border-[#252C36]'
                            : 'text-[#748697] border-transparent hover:text-[#252C36]'
                        }`}
                      >
                        {era}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredChars.length === 0 ? (
                <div className="bg-[#FAFBFC] border border-[#CBD5E1] py-16 px-4 text-center space-y-3">
                  <p className="font-display text-sm text-[#252C36]">NO MATCHING RIDERS</p>
                  <p className="text-xs text-[#748697]">
                    ลองล้างตัวกรองเพื่อแสดงไรเดอร์ทั้งหมด ({CHARACTERS.length} ตัว)
                  </p>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="h-9 px-4 bg-[#252C36] text-white text-xs font-bold cursor-pointer hover:bg-[#1A2028]"
                  >
                    Reset All Filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-6 xl:grid-cols-6 2xl:grid-cols-7 min-[2100px]:grid-cols-8 gap-2 sm:gap-3">
                  {filteredChars.map((c) => (
                    <RiderCard
                      key={c.id}
                      char={c}
                      prog={save.heroes[c.id]}
                      isSelected={selectedId === c.id}
                      isFavorite={favoriteIds.includes(c.id)}
                      onSelect={() => openDetailFor(c.id)}
                      onOpenDetail={() => openDetailFor(c.id)}
                      onToggleFavorite={() => handleToggleFavorite(c.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        /* ================================================================= */
        /* DETAILS SCREEN — 4-REGION CZN-INSPIRED NEO PIXEL LAYOUT           */
        /* Region A: Quick Rider Switcher | Region B: Vertical Tab Nav       */
        /* Region C: Tall Full-Body Display | Region D: Info & Actions Panel */
        /* ================================================================= */
        <div className="relative flex-1 min-h-0 flex overflow-hidden neo-pixel-bg-grid">
          {/* Subtle Top-Right Action Bar (floating clean over #E9EDF1 like ref IMG_3419) */}
          <div className="absolute top-0 inset-x-0 z-30 flex items-center justify-between px-2 sm:px-3 pl-safe pr-safe pt-safe pointer-events-none h-[50px] sm:h-[54px]">
            <div className="flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={returnToCollection}
                aria-label="Back to Collection"
                className="w-10 h-9 sm:w-11 sm:h-10 bg-[#252C36] hover:bg-[#1A2028] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18A6C4]"
              >
                <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
              </button>
              <button
                type="button"
                onClick={() => setSwitcherDrawerOpen((v) => !v)}
                aria-label="Toggle Rider switcher"
                className="md:hidden h-9 px-2.5 bg-[#FAFBFC] border border-[#CBD5E1] text-[#252C36] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Riders</span>
              </button>
              <span className="hidden sm:inline font-display text-sm font-bold text-[#252C36] tracking-wide bg-[#E9EDF1]/85 px-2 py-1">
                {DETAIL_TABS.find((t) => t.id === activeTab)?.label.toUpperCase() ?? 'DETAILS'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pointer-events-auto">
              {onBackHome && (
                <button
                  type="button"
                  disabled={navigationLocked}
                  onClick={() => {
                    soundFx.tap();
                    onBackHome();
                  }}
                  aria-label="Home"
                  title="Home"
                  className="w-9 h-9 sm:w-10 sm:h-10 bg-[#FAFBFC]/95 hover:bg-white text-[#252C36] border border-[#CBD5E1] hover:border-[#252C36] flex items-center justify-center cursor-pointer transition-colors disabled:opacity-40"
                >
                  <Home className="w-4 h-4" />
                </button>
              )}
              <NeoCharacterMenu onNavigatePanel={onNavigatePanel} disabled={navigationLocked} />
            </div>
          </div>

          {/* Mobile Collapsible Quick Rider Switcher Drawer */}
          {switcherDrawerOpen && (
            <div className="md:hidden fixed inset-0 z-40 bg-[#1B222C]/45 flex">
              <div className="w-[82px] h-full bg-[#FAFBFC] border-r border-[#CBD5E1] flex flex-col pt-safe pb-safe">
                <div className="p-1.5 border-b border-[#E2E8F0] flex justify-center">
                  <button
                    type="button"
                    onClick={() => setSwitcherDrawerOpen(false)}
                    aria-label="Close Rider switcher"
                    className="w-9 h-9 flex items-center justify-center text-[#252C36] hover:bg-[#E9EDF1] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto py-2 px-1.5 space-y-1.5 no-scrollbar">
                  {switcherChars.map((c) => {
                    const p = save.heroes[c.id];
                    const isSel = c.id === selectedId;
                    const cOwned = Boolean(p?.unlocked) && !isCharLocked(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          soundFx.tap();
                          setSelectedId(c.id);
                          setEquipPickerSlot(null);
                          setPreviewOooVfx(null);
                          setSwitcherDrawerOpen(false);
                        }}
                        className={`relative w-full aspect-square p-0.5 border transition-colors cursor-pointer bg-[#E9EDF1] overflow-hidden ${
                          isSel
                            ? 'border-[#252C36] ring-2 ring-[#18A6C4]'
                            : 'border-[#CBD5E1] hover:border-[#748697]'
                        }`}
                      >
                        <RiderDisplayArt
                          character={c}
                          formMode={p?.formUnlocked && p?.activeForm === 'FINAL' ? 'FINAL' : 'BASE'}
                          progress={p}
                          variant="portrait"
                          fallbackSpriteSize={44}
                          grayscale={!cOwned}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="p-1.5 border-t border-[#E2E8F0]">
                  <button
                    type="button"
                    onClick={returnToCollection}
                    aria-label="Collection Grid"
                    className="w-full h-10 bg-[#252C36] text-white flex items-center justify-center cursor-pointer"
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1" onClick={() => setSwitcherDrawerOpen(false)} />
            </div>
          )}

          {/* REGION A: Narrow Left Vertical Quick Rider Switcher (Tablet / Desktop) */}
          <aside
            aria-label="Quick Rider Switcher"
            className="hidden md:flex w-[64px] lg:w-[70px] shrink-0 bg-[#FAFBFC] border-r border-[#CBD5E1] flex-col pt-[58px] pb-safe pl-safe z-20"
          >
            <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-2 no-scrollbar">
              {switcherChars.map((c) => {
                const p = save.heroes[c.id];
                const isSel = c.id === selectedId;
                const cOwned = Boolean(p?.unlocked) && !isCharLocked(c.id);
                const cForm: RiderFormMode = p?.formUnlocked && p?.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
                const cAccent = getRiderAccentColors(c, cForm).primary;
                return (
                  <button
                    key={c.id}
                    ref={isSel ? activeSwitcherBtnRef : undefined}
                    type="button"
                    onClick={() => {
                      soundFx.tap();
                      setSelectedId(c.id);
                      setEquipPickerSlot(null);
                      setShowSpriteSheet(false);
                      setPreviewOooVfx(null);
                    }}
                    title={`${getDisplayRiderName(c, cForm)} (${c.element})`}
                    className={`relative w-full aspect-square overflow-hidden border transition-all cursor-pointer flex items-center justify-center ${
                      isSel
                        ? 'border-[#252C36] ring-2 ring-[#18A6C4] bg-white scale-[1.04]'
                        : 'border-[#CBD5E1] bg-[#E9EDF1] hover:border-[#748697]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[3px]"
                      style={{ backgroundColor: cAccent }}
                    />
                    <div className="w-full h-full p-0.5">
                      <RiderDisplayArt
                        character={c}
                        formMode={cForm}
                        progress={p}
                        variant="portrait"
                        fallbackSpriteSize={44}
                        grayscale={!cOwned}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="p-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={returnToCollection}
                title="Back to Collection Grid"
                aria-label="Back to Collection Grid"
                className="w-full h-10 bg-[#E9EDF1] hover:bg-[#252C36] text-[#252C36] hover:text-white border border-[#CBD5E1] hover:border-[#252C36] flex items-center justify-center transition-colors cursor-pointer"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </aside>

          {/* Inner Responsive Content Area (Regions B + C + D) */}
          <div className="flex-1 min-w-0 min-h-0 flex max-w-[1860px] mx-auto w-full pt-[50px] sm:pt-[54px] pb-safe">
            {/* REGION B: Clean Vertical Character Navigation Menu */}
            <nav
              aria-label="Character Sections"
              className="w-[106px] sm:w-[136px] lg:w-[162px] shrink-0 flex flex-col px-2 sm:px-3 py-2 sm:py-4 z-20"
            >
              {/* Emblem / Crest Mark */}
              <div className="mb-3 sm:mb-6 pl-1.5 flex items-center gap-2 shrink-0">
                {visuals.emblemUrl ? (
                  <img
                    src={visuals.emblemUrl}
                    alt={selectedChar.name}
                    draggable={false}
                    className="w-9 h-9 sm:w-11 sm:h-11 object-contain opacity-90 drop-shadow-[0_1px_1px_rgba(37,44,54,0.18)]"
                  />
                ) : (
                  <div
                    className="w-8 h-8 sm:w-10 sm:h-10 border border-[#CBD5E1] bg-[#FAFBFC] flex items-center justify-center"
                    style={{ borderColor: `${accentColors.primary}88` }}
                  >
                    <Shield className="w-4 h-4 sm:w-5 sm:h-5" style={{ color: accentColors.primary }} />
                  </div>
                )}
              </div>

              {/* Navigation Tabs (Dark Pill Active State like reference IMG_3419) */}
              <div className="flex flex-col gap-1 sm:gap-1.5 overflow-y-auto no-scrollbar">
                {DETAIL_TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        soundFx.tap();
                        setActiveTab(tab.id);
                        setEquipPickerSlot(null);
                        if (tab.id !== 'ANIM_LAB') {
                          setShowSpriteSheet(false);
                          setPreviewOooVfx(null);
                        }
                      }}
                      className={`group min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3.5 text-left text-xs sm:text-[13px] font-bold flex items-center gap-2 transition-all duration-150 cursor-pointer whitespace-nowrap rounded-full ${
                        isActive
                          ? 'bg-[#252C36] text-white shadow-[0_4px_12px_rgba(37,44,54,0.2)]'
                          : 'text-[#748697] hover:text-[#252C36] hover:bg-white/60'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
                          isActive ? '' : 'bg-[#CBD5E1] group-hover:bg-[#748697]'
                        }`}
                        style={isActive ? { backgroundColor: '#F28A35' } : undefined}
                      />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Subtle Bottom Form Status Hint */}
              <div className="mt-auto pt-3 pl-1.5 hidden sm:block">
                <div className="text-[9.5px] font-mono uppercase tracking-wider text-[#748697]">
                  {getNeoEraBadgeLabel(selectedChar)}
                </div>
                <div className="text-[10px] font-mono font-bold text-[#252C36] tabular-nums">
                  {selectedChar.id}
                </div>
              </div>
            </nav>

            {/* REGION C: Large Centered Full-Body Display Art (Anim Lab swaps to Chibi combat sprite) */}
            <section className="relative flex-1 min-w-0 min-h-0 flex flex-col items-center justify-center px-2 sm:px-4 overflow-hidden">
              {/* Geometric Diagonal Rider-Tech Backdrop */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-[6%] inset-y-[6%] overflow-hidden"
              >
                <div
                  className="absolute inset-0 opacity-[0.16]"
                  style={{
                    background: `linear-gradient(135deg, ${accentColors.primary} 0%, ${accentColors.primary}44 38%, transparent 38.5%, transparent 56%, ${accentColors.secondary}44 56.5%, ${accentColors.secondary} 100%)`,
                  }}
                />
                {/* Crisp subtle angled stripe */}
                <svg
                  viewBox="0 0 400 500"
                  preserveAspectRatio="none"
                  className="w-full h-full opacity-[0.22]"
                >
                  <polygon points="40,0 380,0 240,210 0,210" fill={accentColors.primary} />
                  <polygon points="150,245 400,245 360,500 20,500" fill={accentColors.secondary} opacity="0.55" />
                </svg>
                {/* Thin hairline corner ticks */}
                <span className="absolute top-0 left-0 w-4 h-[2px]" style={{ backgroundColor: accentColors.primary }} />
                <span className="absolute top-0 left-0 w-[2px] h-4" style={{ backgroundColor: accentColors.primary }} />
                <span className="absolute bottom-0 right-0 w-4 h-[2px]" style={{ backgroundColor: accentColors.primary }} />
                <span className="absolute bottom-0 right-0 w-[2px] h-4" style={{ backgroundColor: accentColors.primary }} />
                {/* Subtle ambient floating pixel dots */}
                <span
                  className="neo-stage-particle absolute top-[18%] left-[14%] w-1.5 h-1.5"
                  style={{ backgroundColor: accentColors.primary, animationDelay: '0s' }}
                />
                <span
                  className="neo-stage-particle absolute top-[32%] right-[16%] w-2 h-2"
                  style={{ backgroundColor: accentColors.secondary, animationDelay: '1.1s' }}
                />
                <span
                  className="neo-stage-particle absolute bottom-[26%] left-[22%] w-1.5 h-1.5"
                  style={{ backgroundColor: accentColors.primary, animationDelay: '2.2s' }}
                />
              </div>

              {/* Artwork Stage (75-90% visual height) */}
              <div className="relative z-10 w-full flex-1 min-h-0 flex items-center justify-center">
                {activeTab === 'ANIM_LAB' ? (
                  /* ANIM LAB EXCEPTION: Shows actual Chibi combat sprite / Sprite Sheet untouched */
                  showSpriteSheet ? (
                    <div className="w-full h-full max-w-[520px] max-h-[82%] p-3 bg-[#FAFBFC] border border-[#CBD5E1] flex flex-col items-center justify-center overflow-auto">
                      <img
                        src={spriteSheetUrl}
                        alt={`${selectedChar.name} sprite sheet`}
                        className="max-w-full max-h-full object-contain pixelated"
                      />
                    </div>
                  ) : (
                    <div className="relative flex flex-col items-center justify-center gap-2">
                      <div className="relative flex items-center justify-center">
                        <PixelSprite
                          character={selectedChar}
                          mode={spriteMode}
                          anim={animState}
                          size={spriteMode === 'BATTLE' ? 190 : 210}
                          formMode={formMode}
                          customImageUrl={
                            spriteMode === 'BATTLE'
                              ? progress.customBattleImage
                              : progress.customFullBodyImage
                          }
                          className={`drop-shadow-[0_12px_20px_rgba(37,44,54,0.22)] ${!owned ? 'grayscale opacity-75' : ''}`}
                        />
                        {previewOooVfx && selectedChar.id === 'PR-005' && (
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <PixelImpactVfx key={previewOooVfx.id} kind={previewOooVfx.kind} />
                          </div>
                        )}
                      </div>
                      <span className="font-mono text-[10.5px] font-bold text-[#748697] tracking-wider uppercase bg-[#FAFBFC]/90 border border-[#CBD5E1] px-2.5 py-0.5">
                        Combat Sprite · {spriteMode} · {animState}
                      </span>
                    </div>
                  )
                ) : (
                  /* NORMAL TABS: Full-Body Display Art with graceful fallback */
                  <div className="w-full h-[88%] max-h-[760px] flex items-center justify-center">
                    <RiderDisplayArt
                      character={selectedChar}
                      formMode={formMode}
                      progress={progress}
                      variant="detail"
                      fallbackSpriteSize={248}
                      loading="eager"
                      grayscale={!owned}
                      imgClassName="drop-shadow-[0_16px_28px_rgba(37,44,54,0.18)]"
                    />
                  </div>
                )}

                {/* Ground contact ellipse under the character */}
                {!(activeTab === 'ANIM_LAB' && showSpriteSheet) && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-[6%] left-1/2 -translate-x-1/2 w-[48%] max-w-[260px] h-4 rounded-full bg-[#252C36]/12 blur-[4px]"
                  />
                )}
              </div>

              {/* Bottom Center Form Switcher (does not unlock unavailable forms) */}
              {formDef && (
                <div className="relative z-20 mb-2 sm:mb-3 inline-flex items-center bg-[#FAFBFC] border border-[#CBD5E1] p-0.5 shadow-sm">
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.tap();
                      onToggleForm?.(selectedChar.id, 'BASE');
                    }}
                    className={`min-h-[30px] px-3 text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                      formMode === 'BASE'
                        ? 'bg-[#252C36] text-white'
                        : 'text-[#748697] hover:text-[#252C36]'
                    }`}
                  >
                    BASE
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (progress.formUnlocked && onToggleForm) {
                        soundFx.ultimate();
                        onToggleForm(selectedChar.id, 'FINAL');
                      } else {
                        soundFx.tap();
                        setActiveTab('FORMS');
                      }
                    }}
                    className={`min-h-[30px] px-3 text-[11px] font-mono font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      formMode === 'FINAL'
                        ? 'bg-[#F28A35] text-white'
                        : progress.formUnlocked
                          ? 'text-[#252C36] hover:bg-[#E9EDF1]'
                          : 'text-[#748697] hover:text-[#252C36]'
                    }`}
                  >
                    {!progress.formUnlocked && <Lock className="w-3 h-3" />}
                    <span>{formDef.badgeLabel}</span>
                  </button>
                </div>
              )}

              {/* Subtle temporary sprite fallback indicator */}
              {activeTab !== 'ANIM_LAB' && visuals.displayArtSource === 'SPRITE_FALLBACK' && !formDef && (
                <div className="relative z-20 mb-2 text-[10px] font-mono text-[#748697]">
                  Pixel preview · Full-body slot ready
                </div>
              )}
            </section>

            {/* REGION D: Right Character Information & Action Panel */}
            <aside className="w-[270px] sm:w-[318px] lg:w-[368px] xl:w-[404px] shrink-0 bg-[#FAFBFC] border-l border-[#CBD5E1] flex flex-col min-h-0 overflow-hidden z-20 pr-safe">
              {/* Shared Character Identity Header */}
              <div className="shrink-0 px-3.5 sm:px-4 pt-3 pb-2.5 border-b border-[#E2E8F0]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {/* Element + Role icons · Era */}
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className="w-5 h-5 bg-[#252C36] flex items-center justify-center shrink-0"
                        title={ELEMENT_META[selectedChar.element].labelEn}
                      >
                        <ElementIcon element={selectedChar.element} size={14} glow={false} />
                      </span>
                      <span
                        className="w-5 h-5 bg-[#E9EDF1] border border-[#CBD5E1] flex items-center justify-center shrink-0"
                        title={ROLE_META[selectedChar.role].descTh}
                      >
                        <RoleIcon role={selectedChar.role} size={14} glow={false} />
                      </span>
                      <span className="text-[10.5px] font-mono font-bold text-[#748697] uppercase tracking-wider truncate">
                        {selectedChar.rarity} · {selectedChar.role}
                      </span>
                    </div>

                    <h2 className="text-lg sm:text-xl font-bold text-[#252C36] leading-tight truncate">
                      {getDisplayRiderName(selectedChar, formMode)}
                    </h2>
                    <div className="text-[11px] text-[#748697] truncate">
                      {formMode === 'FINAL' && formDef ? formDef.formTitle : selectedChar.title}
                    </div>
                  </div>

                  {/* Favorite Star */}
                  <button
                    type="button"
                    onClick={() => handleToggleFavorite(selectedChar.id)}
                    aria-label="Toggle Favorite"
                    className={`w-9 h-9 border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      favoriteIds.includes(selectedChar.id)
                        ? 'bg-[#252C36] border-[#F28A35] text-[#F28A35]'
                        : 'bg-white border-[#CBD5E1] text-[#748697] hover:text-[#F28A35] hover:border-[#F28A35]'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${favoriteIds.includes(selectedChar.id) ? 'fill-[#F28A35]' : ''}`} />
                  </button>
                </div>

                {/* Awakening Stars + Level Readout + EXP Bar */}
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-0.5" title={`Ascension ★${progress.evolution}/5`}>
                    {[1, 2, 3, 4, 5].map((i) => (
                      <span
                        key={i}
                        className={`text-[11px] leading-none ${
                          i <= progress.evolution ? 'text-[#F28A35]' : 'text-[#CBD5E1]'
                        }`}
                      >
                        ▲
                      </span>
                    ))}
                    <span className="ml-1.5 text-[10px] font-mono font-bold text-[#748697] tabular-nums">
                      C{progress.awakening}/5
                    </span>
                  </div>
                  <div className="font-display text-sm sm:text-base font-bold text-[#252C36] tabular-nums leading-none">
                    LV.{owned ? progress.level : '--'}
                    <span className="font-mono text-[11px] font-normal text-[#748697]">/100</span>
                  </div>
                </div>
                <div className="mt-1.5 h-[5px] w-full bg-[#E2E8F0] overflow-hidden">
                  <div
                    className="h-full transition-all duration-200"
                    style={{
                      width: `${owned ? expPct : 0}%`,
                      backgroundColor: owned ? '#18A6C4' : '#94A3B8',
                    }}
                  />
                </div>
              </div>

              {/* Scrollable Tab Body */}
              <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-4 py-3 space-y-3">
                {/* --------------------------------------------------------- */}
                {/* TAB 1: STATS & LEVEL UP                                   */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'STATS' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-mono font-bold uppercase tracking-wider text-[#748697]">
                      <span>Attributes</span>
                      <span className="text-[#252C36] tabular-nums">PWR {stats.power.toLocaleString()}</span>
                    </div>

                    {/* Clean Hairline-Separated Stat Rows (matching IMG_3419) */}
                    <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0] text-xs sm:text-[13px]">
                      {[
                        { label: 'ATK', value: stats.atk.toLocaleString() },
                        { label: 'DEF', value: stats.def.toLocaleString() },
                        { label: 'HP', value: stats.hp.toLocaleString() },
                        { label: 'SPD', value: stats.spd.toLocaleString() },
                        { label: 'CRIT Rate', value: `${stats.critRatePct}%` },
                        { label: 'CRIT DMG', value: `${stats.critDmgPct}%` },
                        ...(stats.startEnergyBonus > 0
                          ? [{ label: 'Start Energy', value: `+${stats.startEnergyBonus}` }]
                          : []),
                      ].map((row) => (
                        <div key={row.label} className="flex items-center justify-between py-2">
                          <span className="text-[#748697] font-medium">{row.label}</span>
                          <span className="font-mono font-bold tabular-nums text-[#252C36]">
                            {row.value}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Lore & Visual Note */}
                    <div className="text-[11.5px] leading-relaxed text-[#748697] bg-[#E9EDF1]/65 border border-[#E2E8F0] p-2.5 space-y-1">
                      <div className="font-bold text-[#252C36]">{selectedChar.visualNotes}</div>
                      <p>{formMode === 'FINAL' && formDef ? formDef.lore : selectedChar.lore}</p>
                    </div>

                    {owned ? (
                      <div className="space-y-2 pt-1">
                        {/* Cost Display Card */}
                        <div className="bg-[#E9EDF1] border border-[#CBD5E1] px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono">
                          <div className="flex items-center gap-2 text-[#748697] min-w-0">
                            <ItemIcon id="exp" size={16} />
                            <span className="truncate">
                              EXP {save.expPool.toLocaleString()}
                              <span className="text-[#94A3B8]"> / {nextLevelExp.toLocaleString()}</span>
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-bold text-[#252C36]">
                            <ItemIcon id="gold" size={14} />
                            <span className="tabular-nums">{save.gold.toLocaleString()}</span>
                          </div>
                        </div>

                        {/* Primary Orange Action Button: LEVEL UP */}
                        <button
                          type="button"
                          disabled={progress.level >= 100 || save.expPool < nextLevelExp}
                          onClick={() => {
                            soundFx.tap();
                            onLevelUp(selectedChar.id, 1);
                          }}
                          className="w-full min-h-[46px] px-4 py-2 bg-[#F28A35] hover:bg-[#e07925] disabled:bg-[#CBD5E1] disabled:text-[#748697] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-[0_3px_0_rgba(37,44,54,0.2)] disabled:shadow-none"
                        >
                          <ArrowUpCircle className="w-4 h-4" />
                          <span>
                            {progress.level >= 100 ? 'MAX LEVEL' : `LEVEL UP (+1)`}
                          </span>
                        </button>

                        {/* Secondary Level +5 & Ascend */}
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={progress.level >= 100 || save.expPool < nextLevelExp}
                            onClick={() => {
                              soundFx.tap();
                              onLevelUp(selectedChar.id, 5);
                            }}
                            className="min-h-[38px] px-2.5 bg-white hover:bg-[#E9EDF1] disabled:opacity-45 text-[#252C36] border border-[#CBD5E1] font-mono font-bold text-xs cursor-pointer transition-colors"
                          >
                            Level +5
                          </button>

                          <button
                            type="button"
                            disabled={progress.evolution >= 5 || save.gold < evoCostGold}
                            onClick={() => {
                              soundFx.buff();
                              onEvolve(selectedChar.id);
                            }}
                            className="min-h-[38px] px-2.5 bg-[#252C36] hover:bg-[#1A2028] disabled:opacity-45 text-white font-mono font-bold text-xs inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            <span>Ascend ★{progress.evolution}/5</span>
                          </button>
                        </div>

                        {onEvolveWithCrystal && progress.evolution < 5 && (
                          <button
                            type="button"
                            disabled={save.materials.coreCrystal < evoCrystalCost}
                            onClick={() => {
                              soundFx.buff();
                              onEvolveWithCrystal(selectedChar.id);
                            }}
                            className="w-full min-h-[34px] px-3 bg-white hover:bg-[#E9EDF1] disabled:opacity-45 text-[#252C36] border border-[#CBD5E1] font-mono text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <ItemIcon id="coreCrystal" size={14} />
                            <span className="tabular-nums">
                              Core Crystal ({save.materials.coreCrystal}/{evoCrystalCost}) · Gold {evoCostGold.toLocaleString()}
                            </span>
                          </button>
                        )}
                      </div>
                    ) : selectedChar.id === 'PR-020M' ? (
                      <div className="bg-[#FDF8EE] border border-[#D97706]/50 p-3 text-xs space-y-2">
                        <div className="font-bold text-[#92400E]">
                          SECRET RIDER · ปลดล็อกผ่านเควสต์ Ex-Aid
                        </div>
                        <p className="text-[11px] text-[#748697] leading-relaxed">
                          อัป Ex-Aid (PR-020) ถึง Lv.100 และเก็บ Gashat 2 ชิ้นจากโหมด Rider Chess แล้วแปลงร่าง
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            soundFx.tap();
                            setSelectedId('PR-020');
                            setActiveTab('FORMS');
                          }}
                          className="w-full min-h-[38px] bg-[#252C36] text-white font-bold text-xs cursor-pointer"
                        >
                          ไปดูเงื่อนไข Hyper Muteki →
                        </button>
                      </div>
                    ) : isSelectedLocked ? (
                      <div className="bg-[#FEF2F2] border border-[#FCA5A5] p-3 text-xs text-[#991B1B] space-y-1">
                        <div className="font-bold inline-flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" />
                          <span>ตัวละครนี้ถูกล็อกไว้ชั่วคราว</span>
                        </div>
                        <p className="text-[11px]">{selectedLockReason || 'ยังไม่เปิดให้ใช้งานในขณะนี้'}</p>
                      </div>
                    ) : (
                      <div className="bg-[#E9EDF1] border border-[#CBD5E1] p-3 text-xs text-[#748697] text-center">
                        ยังไม่ได้ปลดล็อก Rider นี้ — สุ่มได้จากหน้า Summon
                      </div>
                    )}
                  </div>
                )}

                {/* --------------------------------------------------------- */}
                {/* TAB 2: SKILLS (Combat Architecture 5.1 — Zero AP text!)   */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'SKILLS' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
                      <span className="font-display text-xs font-bold text-[#252C36] tracking-wide">
                        COMBAT SKILLS
                      </span>
                      {owned && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={progress.skillLevel >= 10 || save.gold < skillCostGold}
                            onClick={() => {
                              soundFx.buff();
                              onUpgradeSkill(selectedChar.id);
                            }}
                            className="min-h-[32px] px-2.5 bg-[#F28A35] hover:bg-[#e07925] disabled:bg-[#CBD5E1] disabled:text-[#748697] text-white font-mono font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer tabular-nums"
                          >
                            <span>Lv.{progress.skillLevel}/10</span>
                            <ItemIcon id="gold" size={13} />
                            <span>{skillCostGold}</span>
                          </button>
                          {onUpgradeSkillWithModule && (
                            <button
                              type="button"
                              disabled={progress.skillLevel >= 10 || save.materials.skillModule < skillModuleCost}
                              onClick={() => {
                                soundFx.buff();
                                onUpgradeSkillWithModule(selectedChar.id);
                              }}
                              className="min-h-[32px] px-2 bg-white hover:bg-[#E9EDF1] disabled:opacity-45 text-[#252C36] border border-[#CBD5E1] font-mono font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer tabular-nums"
                            >
                              <ItemIcon id="skillModule" size={13} />
                              <span>{save.materials.skillModule}/{skillModuleCost}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Basic Attack */}
                    <div className="bg-white border border-[#CBD5E1] p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#252C36] inline-flex items-center gap-1.5 min-w-0">
                          <Swords className="w-3.5 h-3.5 text-[#748697] shrink-0" />
                          <span className="truncate">{effectiveSkills.basicSkill.name}</span>
                        </span>
                        <span className="font-mono text-[10px] font-bold text-[#18A6C4] shrink-0 tabular-nums">
                          +{DEFAULT_COMBAT_CONFIG.energy.basicAttackGain} EN
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-[#748697]">
                        Basic · {formatSkillTargetLabel(effectiveSkills.basicSkill.target)} · No Cooldown
                      </div>
                      <p className="text-[11.5px] text-[#475569] leading-relaxed">
                        {effectiveSkills.basicSkill.description}
                      </p>
                    </div>

                    {/* Active Skill */}
                    {(() => {
                      const cd = getCanonicalActiveCooldown(selectedChar, effectiveSkills.activeSkill);
                      const gcd = getCanonicalGlobalCooldown(selectedChar, effectiveSkills.activeSkill);
                      return (
                        <div className="bg-white border border-[#18A6C4]/60 p-2.5 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#252C36] inline-flex items-center gap-1.5 min-w-0">
                              <Shield className="w-3.5 h-3.5 text-[#18A6C4] shrink-0" />
                              <span className="truncate">
                                {formMode === 'FINAL' && formDef
                                  ? formDef.enhancedSkillName
                                  : effectiveSkills.activeSkill.name}
                              </span>
                            </span>
                            <span className="font-mono text-[10px] font-bold text-[#18A6C4] shrink-0 tabular-nums">
                              +{DEFAULT_COMBAT_CONFIG.energy.activeSkillGain} EN
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-[#748697] tabular-nums">
                            Active Lv.{progress.skillLevel} · CD {cd}T · GCD {gcd}T ·{' '}
                            {formatSkillTargetLabel(effectiveSkills.activeSkill.target)}
                            {effectiveSkills.activeSkill.buffTurns
                              ? ` · ${effectiveSkills.activeSkill.buffTurns}T`
                              : ''}
                          </div>
                          <p className="text-[11.5px] text-[#475569] leading-relaxed">
                            {effectiveSkills.activeSkill.description}
                          </p>
                        </div>
                      );
                    })()}

                    {/* Ultimate Skill */}
                    {(() => {
                      const ultCost = effectiveSkills.ultimateSkill.energyCost ?? DEFAULT_COMBAT_CONFIG.energy.ultimateCost;
                      const ultCd = getCanonicalUltimateCooldown(selectedChar, effectiveSkills.ultimateSkill);
                      const ultName =
                        formMode === 'FINAL' && formDef && formDef.enhancedUltimateMultBonus > 0
                          ? `${formDef.enhancedUltimateName} (+${Math.round(formDef.enhancedUltimateMultBonus * 100)}%)`
                          : formMode === 'FINAL' && formDef
                            ? formDef.enhancedUltimateName
                            : effectiveSkills.ultimateSkill.name;
                      return (
                        <div className="bg-[#252C36] text-white p-3 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold inline-flex items-center gap-1.5 min-w-0">
                              <Flame className="w-3.5 h-3.5 text-[#F28A35] shrink-0" />
                              <span className="truncate">{ultName}</span>
                            </span>
                            <span className="font-mono text-[10px] font-bold text-[#F28A35] shrink-0 tabular-nums">
                              {ultCost} EN · CD {ultCd}T
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-300">
                            Ultimate · {formatSkillTargetLabel(effectiveSkills.ultimateSkill.target)}
                          </div>
                          <p className="text-[11.5px] text-slate-200 leading-relaxed">
                            {effectiveSkills.ultimateSkill.description}
                          </p>
                          {hasCinematicUltimate(selectedChar.id) && (
                            <button
                              type="button"
                              onClick={() => {
                                soundFx.tap();
                                setPreviewUltimate(true);
                              }}
                              className="mt-1 w-full min-h-[34px] bg-[#F28A35] hover:bg-[#e07925] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Preview Ultimate Animation</span>
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {/* Secondary Passive & Aura Loadout */}
                    <div className="pt-1 space-y-2">
                      <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#748697]">
                        Passive &amp; Aura
                      </div>
                      {effectiveSkills.passiveSkill && (
                        <div className="bg-[#E9EDF1]/80 border border-[#CBD5E1] p-2.5 text-[11.5px] text-[#252C36] flex items-start gap-2">
                          <Zap className="w-3.5 h-3.5 text-[#18A6C4] shrink-0 mt-0.5" />
                          <span>
                            <strong>{effectiveSkills.passiveSkill.name}:</strong>{' '}
                            <span className="text-[#475569]">{effectiveSkills.passiveSkill.description}</span>
                          </span>
                        </div>
                      )}
                      {(() => {
                        const buffProfile = resolveRiderBuffProfile(selectedChar, formMode);
                        const auraDef = BUFF_MAP[buffProfile.aura];
                        const passiveDef = BUFF_MAP[buffProfile.passive];
                        return (
                          <div className="space-y-1.5">
                            <div className="bg-white border border-[#E2E8F0] p-2 flex items-center gap-2">
                              <BuffIcon id={auraDef.id} size={28} />
                              <div className="min-w-0">
                                <div className="text-[9.5px] font-mono font-bold text-[#748697]">
                                  AURA · {BUFF_CATEGORY_MAP[auraDef.category].titleTh}
                                </div>
                                <div className="text-[11px] font-bold text-[#252C36] truncate">
                                  {auraDef.riderName}
                                </div>
                                <div className="text-[10px] text-[#748697] truncate">
                                  {auraDef.combatEffect}
                                </div>
                              </div>
                            </div>
                            <div className="bg-white border border-[#E2E8F0] p-2 flex items-center gap-2">
                              <BuffIcon id={passiveDef.id} size={28} />
                              <div className="min-w-0">
                                <div className="text-[9.5px] font-mono font-bold text-[#748697]">
                                  PASSIVE · {BUFF_CATEGORY_MAP[passiveDef.category].titleTh}
                                </div>
                                <div className="text-[11px] font-bold text-[#252C36] truncate">
                                  {passiveDef.riderName}
                                </div>
                                <div className="text-[10px] text-[#748697] truncate">
                                  {passiveDef.combatEffect}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {/* --------------------------------------------------------- */}
                {/* TAB 3: GEAR / RELICS (4 Slots + Auto-Equip + Set Bonuses) */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'GEAR' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
                      <span className="font-display text-xs font-bold text-[#252C36] tracking-wide">
                        RIDER GEAR (4)
                      </span>
                      {owned && (onAutoEquipRelics || onUnequipAllRelics) && (
                        <div className="flex items-center gap-1.5">
                          {onAutoEquipRelics && (
                            <button
                              type="button"
                              onClick={() => {
                                soundFx.buff();
                                onAutoEquipRelics(selectedChar.id);
                              }}
                              className="min-h-[30px] px-2.5 bg-[#F28A35] hover:bg-[#e07925] text-white text-[10.5px] font-bold cursor-pointer"
                            >
                              Auto-Equip
                            </button>
                          )}
                          {onUnequipAllRelics && stats.equipped.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                soundFx.tap();
                                onUnequipAllRelics(selectedChar.id);
                              }}
                              className="min-h-[30px] px-2 bg-white hover:bg-[#FEF2F2] text-[#991B1B] border border-[#CBD5E1] text-[10.5px] font-bold cursor-pointer"
                            >
                              Remove All
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Signature Rider Set Showcase */}
                    {(() => {
                      const sigSetId = getSignatureSetIdForChar(selectedChar.id);
                      const sigSet = sigSetId ? RELIC_SET_MAP[sigSetId] : null;
                      const sigVisual = sigSetId ? RIDER_RELIC_VISUALS[sigSetId] : null;
                      if (!sigSet || !sigVisual) return null;
                      const matchedEquipped = stats.equipped.filter((eq) => eq.setId === sigSet.id).length;
                      return (
                        <div className="bg-[#252C36] text-white p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                            <span className="font-bold text-[#F28A35] truncate">
                              Signature · {sigSet.riderSeries}
                            </span>
                            <span className="tabular-nums text-slate-300 shrink-0">
                              {matchedEquipped}/4
                            </span>
                          </div>
                          <div className="text-xs font-bold truncate">{sigSet.name}</div>
                          <div className="grid grid-cols-4 gap-1.5">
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
                                    size={32}
                                    showSlotBadge={false}
                                    showRarityFrame={Boolean(worn)}
                                  />
                                  <span className="text-[8px] font-mono text-slate-300 leading-none">
                                    {RELIC_SLOT_META[slot].thLabel}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {/* 4 Relic Slots */}
                    <div className="grid grid-cols-2 gap-2">
                      {EQUIP_SLOTS.map(({ key, label }) => {
                        const rawEquipped = stats.equipped.find((eq) => eq.slot === key);
                        const equipped = rawEquipped ? normalizeRelicItem(rawEquipped) : null;
                        const eqSet = equipped?.setId ? RELIC_SET_MAP[equipped.setId] : null;
                        const isMatch = Boolean(equipped && isRelicMatchingRider(equipped.setId, selectedChar.id));
                        const slotSigSetId = getSignatureSetIdForChar(selectedChar.id);
                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={!owned}
                            onClick={() => {
                              soundFx.tap();
                              setEquipPickerSlot(equipPickerSlot === key ? null : key);
                            }}
                            className={`p-2 text-left border transition-colors cursor-pointer disabled:opacity-50 ${
                              equipPickerSlot === key
                                ? 'border-[#252C36] bg-[#E9EDF1] ring-1 ring-[#18A6C4]'
                                : isMatch
                                  ? 'border-emerald-600/70 bg-emerald-50'
                                  : 'border-[#CBD5E1] bg-white hover:border-[#252C36]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono text-[#748697]">
                              <span className="truncate font-bold">{RELIC_SLOT_META[key].thLabel}</span>
                              {equipped && (
                                <span className="font-bold text-[#252C36] tabular-nums">
                                  +{equipped.level ?? 0}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              {equipped ? (
                                <RelicIcon item={equipped} size={34} showSlotBadge={false} />
                              ) : slotSigSetId ? (
                                <div className="opacity-30 shrink-0">
                                  <RelicIcon
                                    setId={slotSigSetId}
                                    slot={key}
                                    size={30}
                                    showSlotBadge={false}
                                    showRarityFrame={false}
                                  />
                                </div>
                              ) : null}
                              <div className="min-w-0 flex-1">
                                <div className="text-[10.5px] font-bold text-[#252C36] truncate">
                                  {equipped ? equipped.name : label.split(' · ')[0]}
                                </div>
                                <div className="text-[9.5px] font-mono text-[#748697] truncate tabular-nums">
                                  {equipped && equipped.mainStat
                                    ? `${RELIC_STAT_LABELS[equipped.mainStat.key].label} ${formatRelicStatValue(equipped.mainStat)}`
                                    : eqSet
                                      ? getSignatureRiderLabel(eqSet.id)
                                      : 'Empty'}
                                </div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Active Set Bonuses */}
                    <div className="bg-white border border-[#E2E8F0] p-2.5 space-y-1.5">
                      <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#748697]">
                        Active Set Bonuses
                      </div>
                      {stats.activeSets.length === 0 ? (
                        <div className="text-[11px] text-[#748697]">
                          สวมใส่ Relic เซ็ตเดียวกัน 2 หรือ 4 ชิ้นเพื่อเปิดโบนัสเซ็ต
                        </div>
                      ) : (
                        stats.activeSets.map((act) => (
                          <div key={act.set.id} className="border-t border-[#E2E8F0] pt-1.5 first:border-0 first:pt-0 text-[11px]">
                            <div className="flex items-center justify-between font-bold text-[#252C36]">
                              <span className="truncate">{act.set.name}</span>
                              <span className="font-mono text-[#18A6C4] tabular-nums">{act.count}/4</span>
                            </div>
                            <div className={act.has2Piece ? 'text-emerald-700' : 'text-[#94A3B8]'}>
                              [2] {act.set.twoPieceDesc}
                            </div>
                            <div className={act.has4Piece ? 'text-amber-700' : 'text-[#94A3B8]'}>
                              [4] {act.set.fourPieceDesc}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Slot Picker & Upgrade Panel */}
                    {equipPickerSlot && (
                      <div className="bg-[#E9EDF1] border border-[#252C36] p-2.5 space-y-2">
                        {(() => {
                          const rawCur = stats.equipped.find((e) => e.slot === equipPickerSlot);
                          const cur = rawCur ? normalizeRelicItem(rawCur) : null;
                          const curLevel = cur?.level ?? 0;
                          const nextMilestone = getRelicNextMilestoneLevel(curLevel);
                          const curCost = cur ? getRelicUpgradeCost(cur) : null;
                          const milestoneCost = cur ? getRelicMultiUpgradeCost(cur, nextMilestone) : null;
                          const canEnhanceCur = Boolean(
                            cur && curCost && !curCost.maxed && save.gold >= curCost.gold && save.materials.gearAlloy >= curCost.alloy
                          );
                          const canEnhanceMilestone = Boolean(
                            cur && milestoneCost && !milestoneCost.maxed && milestoneCost.steps > 1 && save.gold >= milestoneCost.gold && save.materials.gearAlloy >= milestoneCost.alloy
                          );
                          return (
                            <>
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-[#252C36] uppercase">
                                  {RELIC_SLOT_META[equipPickerSlot].hsrName}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setEquipPickerSlot(null)}
                                  className="text-[#748697] hover:text-[#252C36] cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              {cur && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {(onUpgradeRelicTo || onUpgradeRelic) && curCost && (
                                    <button
                                      type="button"
                                      disabled={!canEnhanceCur}
                                      onClick={() => {
                                        soundFx.buff();
                                        if (onUpgradeRelicTo) onUpgradeRelicTo(cur.uid, curLevel + 1);
                                        else onUpgradeRelic?.(cur.uid);
                                      }}
                                      className="px-2 py-1 bg-[#F28A35] disabled:bg-[#CBD5E1] disabled:text-[#748697] text-white text-[10px] font-mono font-bold cursor-pointer tabular-nums"
                                    >
                                      {curCost.maxed ? 'MAX +15' : `+1 (${curCost.gold}G)`}
                                    </button>
                                  )}
                                  {onUpgradeRelicTo && milestoneCost && !curCost?.maxed && milestoneCost.steps > 1 && (
                                    <button
                                      type="button"
                                      disabled={!canEnhanceMilestone}
                                      onClick={() => {
                                        soundFx.buff();
                                        onUpgradeRelicTo(cur.uid, nextMilestone);
                                      }}
                                      className="px-2 py-1 bg-[#252C36] disabled:opacity-40 text-white text-[10px] font-mono font-bold cursor-pointer tabular-nums"
                                    >
                                      → +{nextMilestone}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onEquipItem(cur.uid, null)}
                                    className="px-2 py-1 text-[10px] font-bold text-[#991B1B] underline cursor-pointer"
                                  >
                                    Unequip
                                  </button>
                                </div>
                              )}
                            </>
                          );
                        })()}

                        <div className="space-y-1.5 max-h-48 overflow-y-auto">
                          {slotCandidates.length === 0 ? (
                            <div className="text-[11px] text-[#748697] py-2">
                              ยังไม่มีอุปกรณ์ในช่องนี้
                            </div>
                          ) : (
                            [...slotCandidates]
                              .sort((a, b) => {
                                const aMatch = isRelicMatchingRider(a.setId, selectedChar.id) ? 1 : 0;
                                const bMatch = isRelicMatchingRider(b.setId, selectedChar.id) ? 1 : 0;
                                if (bMatch !== aMatch) return bMatch - aMatch;
                                return scoreRelicItem(b, selectedChar.role) - scoreRelicItem(a, selectedChar.role);
                              })
                              .map((rawItem) => {
                                const item = normalizeRelicItem(rawItem);
                                const isHere = item.equippedToCharId === selectedChar.id;
                                const isMatch = isRelicMatchingRider(item.setId, selectedChar.id);
                                return (
                                  <button
                                    key={item.uid}
                                    type="button"
                                    onClick={() => onEquipItem(item.uid, isHere ? null : selectedChar.id)}
                                    className={`w-full p-2 text-left border flex items-center gap-2 cursor-pointer ${
                                      isMatch
                                        ? 'bg-emerald-50 border-emerald-500'
                                        : 'bg-white border-[#CBD5E1] hover:border-[#252C36]'
                                    }`}
                                  >
                                    <RelicIcon item={item} size={34} showSlotBadge={false} />
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[11px] font-bold text-[#252C36] truncate">
                                        [{item.rarity} +{item.level ?? 0}] {item.name}
                                      </div>
                                      <div className="text-[10px] font-mono text-[#748697] truncate tabular-nums">
                                        {item.mainStat
                                          ? `${RELIC_STAT_LABELS[item.mainStat.key].label} ${formatRelicStatValue(item.mainStat)}`
                                          : ''}
                                        {` · Score ${scoreRelicItem(item, selectedChar.role)}`}
                                      </div>
                                    </div>
                                    <span className="text-[10px] font-bold text-[#18A6C4] shrink-0">
                                      {isHere ? 'Worn' : 'Equip'}
                                    </span>
                                  </button>
                                );
                              })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* --------------------------------------------------------- */}
                {/* TAB 4: CREST / AWAKENING                                  */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'CREST' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                      <span className="font-display text-xs font-bold text-[#252C36] tracking-wide">
                        RIDER CREST
                      </span>
                      <span className="font-mono text-xs font-bold text-[#18A6C4] tabular-nums">
                        Shards {progress.shards}/{awakenShardCost}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {[1, 2, 3, 4, 5].map((tier) => {
                        const active = progress.awakening >= tier;
                        return (
                          <div
                            key={tier}
                            className={`py-2.5 border text-center ${
                              active
                                ? 'bg-[#252C36] border-[#252C36] text-white'
                                : 'bg-white border-[#CBD5E1] text-[#748697]'
                            }`}
                          >
                            <Star
                              className={`w-4 h-4 mx-auto ${active ? 'fill-[#F28A35] text-[#F28A35]' : ''}`}
                            />
                            <div className="text-[11px] font-mono font-bold mt-1">C{tier}</div>
                            <div className="text-[8.5px] font-mono opacity-80">+8%</div>
                          </div>
                        );
                      })}
                    </div>

                    {selectedChar.eidolonNotes && selectedChar.eidolonNotes.length > 0 && (
                      <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0] text-[11.5px]">
                        {selectedChar.eidolonNotes.map((note, idx) => (
                          <div
                            key={idx}
                            className={`py-2 ${
                              progress.awakening >= idx + 1 ? 'text-[#252C36] font-semibold' : 'text-[#748697]'
                            }`}
                          >
                            {note}
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!owned || progress.awakening >= 5 || progress.shards < awakenShardCost}
                      onClick={() => {
                        soundFx.ultimate();
                        onAwaken(selectedChar.id);
                      }}
                      className="w-full min-h-[44px] px-4 py-2 bg-[#F28A35] hover:bg-[#e07925] disabled:bg-[#CBD5E1] disabled:text-[#748697] text-white font-bold text-xs cursor-pointer transition-colors"
                    >
                      {progress.awakening >= 5
                        ? 'MAX RIDER CREST REACHED'
                        : `Activate Crest C${progress.awakening + 1} (${progress.shards}/${awakenShardCost})`}
                    </button>
                  </div>
                )}

                {/* --------------------------------------------------------- */}
                {/* TAB 5: FORMS (Base/Final Catalyst + Muteki Secret Quest)  */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'FORMS' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                      <span className="font-display text-xs font-bold text-[#252C36] tracking-wide">
                        RIDER FORMS
                      </span>
                      <ItemAmount id="formCatalyst" amount={formCatalystCount} size={15} />
                    </div>

                    {/* Hyper Muteki Quest Panel for Ex-Aid (PR-020) */}
                    {selectedChar.id === 'PR-020' && mutekiStatus && (
                      <div className="border border-[#D97706] bg-[#FDF8EE] p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[10px] font-mono font-bold text-[#92400E] uppercase">
                              SECRET EVOLUTION · PR-020M
                            </div>
                            <div className="text-xs font-bold text-[#252C36]">
                              Hyper Muteki Gamer
                            </div>
                          </div>
                          <span className="px-2 py-0.5 bg-[#252C36] text-[#F28A35] text-[10px] font-mono font-bold">
                            {mutekiStatus.alreadyUnlocked
                              ? 'UNLOCKED'
                              : `${mutekiStatus.conditions.filter((c) => c.met).length}/${mutekiStatus.conditions.length}`}
                          </span>
                        </div>

                        <div className="bg-[#090B14] border border-[#CBD5E1] p-1.5">
                          <img
                            src={MUTEKI_ASSETS.spriteSheetImage}
                            alt="Hyper Muteki Preview"
                            referrerPolicy="no-referrer"
                            className="w-full h-20 object-contain"
                          />
                        </div>

                        <div className="space-y-1">
                          {mutekiStatus.conditions.map((cond) => (
                            <div
                              key={cond.id}
                              className={`flex items-center justify-between gap-2 px-2 py-1 border text-[11px] ${
                                cond.met
                                  ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                                  : 'bg-white border-[#E2E8F0] text-[#475569]'
                              }`}
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                {cond.met ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                                )}
                                <span className="truncate">{cond.label}</span>
                              </span>
                              <span className="font-mono text-[10px] font-bold shrink-0">{cond.currentText}</span>
                            </div>
                          ))}
                        </div>

                        {mutekiStatus.alreadyUnlocked ? (
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                soundFx.tap();
                                setSelectedId('PR-020M');
                              }}
                              className="w-full min-h-[38px] bg-[#252C36] text-white font-bold text-xs inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <span>Open Hyper Muteki (PR-020M)</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                soundFx.ultimate();
                                onTriggerMutekiHenshin?.();
                              }}
                              className="w-full min-h-[34px] bg-white border border-[#D97706] text-[#92400E] font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Replay Henshin Animation</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!mutekiStatus.allMet}
                            onClick={() => {
                              soundFx.ultimate();
                              onTriggerMutekiHenshin?.();
                            }}
                            className="w-full min-h-[42px] bg-[#F28A35] disabled:bg-[#CBD5E1] disabled:text-[#748697] text-white font-bold text-xs cursor-pointer"
                          >
                            {mutekiStatus.allMet
                              ? 'Transform → Unlock Hyper Muteki!'
                              : 'Complete all quest conditions'}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Standard Catalyst Form Change */}
                    {formDef && !formDef.unlockViaMutekiQuest ? (
                      <div className="bg-white border border-[#CBD5E1] p-3 space-y-2.5">
                        <div>
                          <div className="text-[10px] font-mono font-bold text-[#18A6C4] uppercase">
                            Final Form Change
                          </div>
                          <div className="text-sm font-bold text-[#252C36]">{formDef.formName}</div>
                        </div>
                        <p className="text-[11.5px] text-[#475569] leading-relaxed">{formDef.lore}</p>
                        <div className="bg-[#E9EDF1] border border-[#E2E8F0] p-2 text-[10.5px] font-mono text-[#252C36] tabular-nums space-y-0.5">
                          <div>HP +{formDef.statBonus.hpPct}% · ATK +{formDef.statBonus.atkPct}% · DEF +{formDef.statBonus.defPct}%</div>
                          <div>SPD +{formDef.statBonus.spdAdd} · CRIT +{formDef.statBonus.critRateAdd}% / +{formDef.statBonus.critDmgAdd}%</div>
                          <div>Ultimate DMG +{Math.round(formDef.enhancedUltimateMultBonus * 100)}%</div>
                        </div>

                        {owned && (
                          !progress.formUnlocked ? (
                            <div className="space-y-2">
                              <p className="text-[10.5px] text-[#748697]">
                                * รับ Hyper Form Catalyst ได้จากร้านค้า <strong>Tower Shop</strong> (Rider Tower)
                              </p>
                              <button
                                type="button"
                                disabled={formCatalystCount < 1}
                                onClick={() => {
                                  soundFx.ultimate();
                                  onUnlockForm?.(selectedChar.id);
                                }}
                                className="w-full min-h-[42px] bg-[#F28A35] hover:bg-[#e07925] disabled:bg-[#CBD5E1] disabled:text-[#748697] text-white font-bold text-xs cursor-pointer"
                              >
                                Unlock {formDef.badgeLabel} Form (1 Catalyst)
                              </button>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  soundFx.tap();
                                  onToggleForm?.(selectedChar.id, 'BASE');
                                }}
                                className={`min-h-[38px] font-mono font-bold text-xs border cursor-pointer ${
                                  formMode === 'BASE'
                                    ? 'bg-[#252C36] text-white border-[#252C36]'
                                    : 'bg-white text-[#748697] border-[#CBD5E1]'
                                }`}
                              >
                                BASE
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  soundFx.ultimate();
                                  onToggleForm?.(selectedChar.id, 'FINAL');
                                }}
                                className={`min-h-[38px] font-mono font-bold text-xs border cursor-pointer ${
                                  formMode === 'FINAL'
                                    ? 'bg-[#F28A35] text-white border-[#F28A35]'
                                    : 'bg-white text-[#252C36] border-[#CBD5E1]'
                                }`}
                              >
                                {formDef.badgeLabel}
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    ) : !mutekiStatus ? (
                      <div className="bg-white border border-[#E2E8F0] p-4 text-xs text-[#748697] space-y-1.5">
                        <div className="font-bold text-[#252C36]">Base Form Active</div>
                        <p>
                          ไรเดอร์นี้ยังไม่มีร่าง Final Form ที่ปลดล็อกได้ — พื้นที่แสดงผลพร้อมรองรับภาพเต็มตัวเพิ่มเติมในอนาคต
                        </p>
                      </div>
                    ) : null}
                  </div>
                )}

                {/* --------------------------------------------------------- */}
                {/* TAB 6: ANIM LAB (Chibi Combat Sprite Preview Exception)   */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'ANIM_LAB' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
                      <span className="font-display text-xs font-bold text-[#252C36] tracking-wide">
                        ANIM LAB
                      </span>
                      <div className="flex items-center gap-1">
                        {(['BATTLE', 'FULL_BODY'] as SpriteMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              soundFx.tap();
                              setSpriteMode(m);
                              setShowSpriteSheet(false);
                            }}
                            className={`min-h-[30px] px-2 text-[10.5px] font-bold border cursor-pointer ${
                              spriteMode === m && !showSpriteSheet
                                ? 'bg-[#252C36] text-white border-[#252C36]'
                                : 'bg-white text-[#748697] border-[#CBD5E1]'
                            }`}
                          >
                            {m === 'BATTLE' ? 'Battle' : 'Full'}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            soundFx.tap();
                            setShowSpriteSheet((v) => !v);
                          }}
                          className={`min-h-[30px] px-2 text-[10.5px] font-bold border cursor-pointer ${
                            showSpriteSheet
                              ? 'bg-[#18A6C4] text-white border-[#18A6C4]'
                              : 'bg-white text-[#748697] border-[#CBD5E1]'
                          }`}
                        >
                          Sheet
                        </button>
                      </div>
                    </div>

                    <p className="text-[10.5px] text-[#748697] leading-snug">
                      โหมดทดสอบ Chibi combat sprite จริง — ไม่มีผลกับค่าสถานะหรือการต่อสู้
                    </p>

                    <div className="grid grid-cols-3 gap-1.5">
                      {visuals.combatAnimationsSupported.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            soundFx.tap();
                            setSpriteMode('BATTLE');
                            setShowSpriteSheet(false);
                            setAnimState(st);
                          }}
                          className={`min-h-[36px] px-1 text-[10.5px] font-mono font-bold border transition-colors cursor-pointer truncate ${
                            animState === st && spriteMode === 'BATTLE' && !showSpriteSheet
                              ? 'bg-[#F28A35] text-white border-[#F28A35]'
                              : 'bg-white text-[#252C36] border-[#CBD5E1] hover:border-[#252C36]'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>

                    {selectedChar.id === 'PR-005' && (
                      <div className="pt-2 border-t border-[#E2E8F0] space-y-1.5">
                        <div className="text-[10px] font-mono font-bold text-[#252C36]">
                          OOO IMPACT FX (6 STYLES)
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {OOO_VFX_CATALOG.map((item) => (
                            <button
                              key={item.kind}
                              type="button"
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
                              className="px-2 py-1.5 text-left bg-white hover:bg-[#E9EDF1] border border-[#CBD5E1] cursor-pointer"
                            >
                              <div className="text-[10px] font-mono font-bold text-[#252C36]">
                                {item.code}. {item.label}
                              </div>
                              <div className="text-[9px] font-mono text-[#748697] truncate">
                                {item.subtitle}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Preserve all 7 rider-specific Lab panels inside high-contrast dark frame */}
                    {['PR-016', 'PR-017', 'PR-010', 'PR-012', 'PR-003', 'PR-018', 'PR-008'].includes(
                      selectedChar.id
                    ) && (
                      <div className="bg-[#0B0F1E] text-[#F1EDE4] border border-[#CBD5E1] p-2 overflow-x-auto">
                        {selectedChar.id === 'PR-016' && <WSpriteLabPanel />}
                        {selectedChar.id === 'PR-017' && <WizardSpriteLabPanel />}
                        {selectedChar.id === 'PR-010' && <FourzeSpriteLabPanel />}
                        {selectedChar.id === 'PR-012' && <GaimSpriteLabPanel />}
                        {selectedChar.id === 'PR-003' && <ZioSpriteLabPanel />}
                        {selectedChar.id === 'PR-018' && <GhostSpriteLabPanel />}
                        {selectedChar.id === 'PR-008' && <DriveSpriteLabPanel />}
                      </div>
                    )}

                    {/* Custom Reference Artwork Upload */}
                    <div className="pt-2 border-t border-[#E2E8F0] space-y-1.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full min-h-[38px] px-3 bg-white hover:bg-[#E9EDF1] text-[#252C36] border border-[#CBD5E1] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#18A6C4]" />
                        <span>Upload Art ({spriteMode === 'FULL_BODY' ? 'Full Body' : 'Battle'})</span>
                      </button>

                      {(progress.customFullBodyImage || progress.customBattleImage) && (
                        <button
                          type="button"
                          onClick={() => onUploadCustomSprite(selectedChar.id, spriteMode, undefined)}
                          className="w-full min-h-[34px] text-xs font-bold text-[#991B1B] hover:underline inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset to Default Sprite</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Subtle Rarity Bottom Edge Bar */}
              <div
                aria-hidden="true"
                className="shrink-0 h-[3px]"
                style={{ backgroundColor: rarityHex }}
              />
            </aside>
          </div>
        </div>
      )}

      {previewUltimate && (
        <UltimateCutscene
          character={selectedChar}
          formMode={formMode}
          customImageUrl={progress.customBattleImage}
          skillName={
            formMode === 'FINAL' && formDef
              ? formDef.enhancedUltimateName
              : selectedChar.ultimateSkill.name
          }
          showExplosionInCutscene
          onComplete={() => setPreviewUltimate(false)}
        />
      )}
    </div>
  );
};
