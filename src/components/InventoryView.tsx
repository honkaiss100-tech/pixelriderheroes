import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpCircle,
  Backpack,
  Check,
  Coins,
  Crosshair,
  Footprints,
  Gem,
  Hammer,
  Hand,
  HardHat,
  Heart,
  Layers,
  LayoutGrid,
  Lock,
  Package,
  Recycle,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trash2,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import { CHARACTER_MAP, CHARACTERS } from '../data/characters';
import { isCharLocked, isRelicSetLocked } from '../data/contentLocks';
import {
  formatRelicStatValue,
  getRelicMainStatPool,
  getRelicMultiUpgradeCost,
  getRelicNextMilestoneLevel,
  getRelicSalvageRewards,
  getRelicUpgradeCost,
  getSignatureRiderLabel,
  normalizeRelicItem,
  OBTAINABLE_RELIC_SETS,
  RELIC_SETS,
  RELIC_SET_MAP,
  RELIC_SLOT_META,
  RELIC_STAT_LABELS,
  scoreRelicItem,
} from '../data/relics';
import { RIDER_RELIC_VISUALS } from '../data/relicPixelArt';
import {
  EquipSlot,
  EquipmentItem,
  PlayerSaveState,
  Rarity,
  RelicSetId,
  RelicStatKey,
} from '../types/game';
import { RARITY_COLORS } from '../utils/gameLogic';
import { soundFx } from '../utils/soundFx';
import { ItemIcon, ItemIconId } from './ItemIcon';
import { PixelSprite } from './PixelSprite';
import { RelicIcon } from './RelicIcon';

interface InventoryViewProps {
  save: PlayerSaveState;
  onEquipItem: (itemUid: string, charId: string | null) => void;
  onUpgradeRelic?: (itemUid: string) => void;
  onUpgradeRelicTo?: (itemUid: string, targetLevel: number) => void;
  onDismantleItem: (itemUid: string) => void;
  onToggleRelicLock?: (itemUid: string) => void;
  onToggleRelicTrash?: (itemUid: string) => void;
  onBatchSalvageRelics?: (mode: 'TRASH' | 'R' | 'R_SR') => void;
  onSynthesizeRelic?: (opts: {
    setId: RelicSetId;
    slot: EquipSlot;
    rarity: 'SSR' | 'UR';
    useResin: boolean;
    mainStatKey?: RelicStatKey;
  }) => EquipmentItem | null;
  onCraftResin?: () => void;
}

type RailSection = 'GEAR' | 'FORGE' | 'MATERIALS' | 'SHARDS' | 'CODEX';
type GearSlotFilter = 'ALL' | EquipSlot;
type StatusFilter = 'ALL' | 'LOCKED' | 'TRASH' | 'UNLOCKED';
type SortMode = 'RARITY' | 'LEVEL' | 'SCORE';

const INVENTORY_CAP = 3000;

const RARITY_ORDER: Record<Rarity, number> = {
  SECRET: 5,
  UR: 4,
  SSR: 3,
  SR: 2,
  R: 1,
};

const RARITY_STARS: Record<Rarity, number> = {
  SECRET: 5,
  UR: 5,
  SSR: 4,
  SR: 3,
  R: 2,
};

const HSR_TILE_GRADIENT: Record<Rarity, string> = {
  SECRET: 'bg-gradient-to-b from-[#6F316E] via-[#4D2958] to-[#261830]',
  UR: 'bg-gradient-to-b from-[#8A4738] via-[#6B392E] to-[#3B211E]',
  SSR: 'bg-gradient-to-b from-[#94703A] via-[#715329] to-[#3C2C18]',
  SR: 'bg-gradient-to-b from-[#594082] via-[#423062] to-[#251B38]',
  R: 'bg-gradient-to-b from-[#334F78] via-[#273D5E] to-[#172438]',
};

const HSR_BANNER_STYLE: Record<Rarity, string> = {
  SECRET: 'bg-gradient-to-r from-[#5C2B63] via-[#7C3A5A] to-[#4E2F54]',
  UR: 'bg-gradient-to-r from-[#7F4639] via-[#A36544] to-[#6E3D31]',
  SSR: 'bg-gradient-to-r from-[#876533] via-[#B48A49] to-[#6B4E26]',
  SR: 'bg-gradient-to-r from-[#4E3970] via-[#6E509E] to-[#3B2B57]',
  R: 'bg-gradient-to-r from-[#2D4566] via-[#416494] to-[#223550]',
};

const HSR_SLOT_ICON_MAP: Record<EquipSlot, React.ComponentType<{ className?: string }>> = {
  helm: HardHat,
  weapon: Hand,
  armor: Shield,
  relic: Footprints,
};

function StatMiniIcon({ statKey, className = 'w-3.5 h-3.5' }: { statKey: RelicStatKey; className?: string }) {
  if (statKey === 'HP' || statKey === 'HP_PCT') return <Heart className={className} />;
  if (statKey === 'ATK' || statKey === 'ATK_PCT') return <Swords className={className} />;
  if (statKey === 'DEF' || statKey === 'DEF_PCT') return <Shield className={className} />;
  if (statKey === 'SPD') return <Zap className={className} />;
  if (statKey === 'CRIT_RATE' || statKey === 'CRIT_DMG') return <Crosshair className={className} />;
  return <Sparkles className={className} />;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  save,
  onEquipItem,
  onUpgradeRelic,
  onUpgradeRelicTo,
  onDismantleItem,
  onToggleRelicLock,
  onToggleRelicTrash,
  onBatchSalvageRelics,
  onSynthesizeRelic,
  onCraftResin,
}) => {
  const [activeRail, setActiveRail] = useState<RailSection>('GEAR');
  const [slotFilter, setSlotFilter] = useState<GearSlotFilter>('ALL');
  const [setFilter, setSetFilter] = useState<'ALL' | RelicSetId>('ALL');
  const [mainStatFilter, setMainStatFilter] = useState<'ALL' | RelicStatKey>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('RARITY');
  const [sortDesc, setSortDesc] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [showSalvageModal, setShowSalvageModal] = useState(false);
  const [inspectorMode, setInspectorMode] = useState<'OVERVIEW' | 'ENHANCE' | 'EQUIP'>('OVERVIEW');

  const [selectedUid, setSelectedUid] = useState<string | null>(save.inventory[0]?.uid || null);
  const [selectedCodexSetId, setSelectedCodexSetId] = useState<RelicSetId>('kuuga-arcle');

  // Belt Forge state (Rider Gear Crafting)
  const [forgeSetId, setForgeSetId] = useState<RelicSetId>('kuuga-arcle');
  const [forgeSlot, setForgeSlot] = useState<EquipSlot>('weapon');
  const [forgeRarity, setForgeRarity] = useState<'SSR' | 'UR'>('SSR');
  const [useDriverCore, setUseDriverCore] = useState(false);
  const [forgeMainStat, setForgeMainStat] = useState<RelicStatKey>('ATK');
  const [lastCrafted, setLastCrafted] = useState<EquipmentItem | null>(null);
  const [bagNotice, setBagNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setBagNotice(msg);
    window.setTimeout(() => setBagNotice(null), 3200);
  };

  const unlockedHeroes = useMemo(
    () => CHARACTERS.filter((c) => save.heroes[c.id]?.unlocked && !isCharLocked(c.id)),
    [save.heroes]
  );

  const heiseiRelicSets = useMemo(
    () => RELIC_SETS.filter((s) => typeof s.codexNumber === 'number'),
    []
  );

  const riderScrap = save.materials.relicRemains || 0;
  const driverCore = save.materials.selfModelingResin || 0;
  const formCatalyst = save.materials.formCatalyst || 0;

  const activeFilterCount =
    (setFilter !== 'ALL' ? 1 : 0) +
    (mainStatFilter !== 'ALL' ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0);

  const filteredItems = useMemo(() => {
    const matched = save.inventory.filter((raw) => {
      const norm = normalizeRelicItem(raw);
      if (slotFilter !== 'ALL' && norm.slot !== slotFilter) return false;
      if (setFilter !== 'ALL' && norm.setId !== setFilter) return false;
      if (mainStatFilter !== 'ALL' && norm.mainStat?.key !== mainStatFilter) return false;
      if (statusFilter === 'LOCKED' && !norm.isLocked) return false;
      if (statusFilter === 'TRASH' && !norm.isTrash) return false;
      if (statusFilter === 'UNLOCKED' && (norm.isLocked || norm.isTrash)) return false;
      return true;
    });

    const dir = sortDesc ? 1 : -1;
    return [...matched].sort((a, b) => {
      const na = normalizeRelicItem(a);
      const nb = normalizeRelicItem(b);
      if (sortMode === 'LEVEL') {
        const diff = (nb.level ?? 0) - (na.level ?? 0);
        if (diff !== 0) return diff * dir;
        return (RARITY_ORDER[nb.rarity] - RARITY_ORDER[na.rarity]) * dir;
      }
      if (sortMode === 'SCORE') {
        const sDiff = scoreRelicItem(nb, 'DPS') - scoreRelicItem(na, 'DPS');
        if (sDiff !== 0) return sDiff * dir;
      }
      const rDiff = RARITY_ORDER[nb.rarity] - RARITY_ORDER[na.rarity];
      if (rDiff !== 0) return rDiff * dir;
      return ((nb.level ?? 0) - (na.level ?? 0)) * dir;
    });
  }, [save.inventory, slotFilter, setFilter, mainStatFilter, statusFilter, sortMode, sortDesc]);

  const batchSummary = useMemo(() => {
    const calc = (pred: (norm: EquipmentItem) => boolean) => {
      let count = 0;
      let gold = 0;
      let alloy = 0;
      let scrap = 0;
      save.inventory.forEach((raw) => {
        const norm = normalizeRelicItem(raw);
        if (!norm.equippedToCharId && !norm.isLocked && pred(norm)) {
          count += 1;
          const rw = getRelicSalvageRewards(norm);
          gold += rw.gold;
          alloy += rw.alloy;
          scrap += rw.relicRemains;
        }
      });
      return { count, gold, alloy, scrap };
    };
    return {
      scrapMarked: calc((n) => Boolean(n.isTrash)),
      rOnly: calc((n) => n.rarity === 'R'),
      rAndSr: calc((n) => n.rarity === 'R' || n.rarity === 'SR'),
    };
  }, [save.inventory]);

  const selectedItem =
    filteredItems.find((i) => i.uid === selectedUid) || filteredItems[0] || null;

  const shardEntries = useMemo(
    () => Object.values(save.heroes).filter((h) => h.shards > 0),
    [save.heroes]
  );

  const validMainStatsForForge = getRelicMainStatPool(forgeSlot);
  const effectiveForgeMainStat = validMainStatsForForge.includes(forgeMainStat)
    ? forgeMainStat
    : validMainStatsForForge[0];
  const needsDriverCoreChoice = validMainStatsForForge.length > 1;

  const materialEntries = useMemo(
    () => [
      {
        key: 'gold',
        icon: 'gold' as ItemIconId,
        name: 'Gold Coin',
        thDesc: 'เหรียญทองสำหรับอัปเลเวลไรเดอร์ อุปกรณ์ และฐานบัญชาการ',
        amount: save.gold,
        accent: 'from-[#876533] via-[#594222] to-[#2B2012]',
        stars: 3,
      },
      {
        key: 'gem',
        icon: 'gem' as ItemIconId,
        name: 'Rider Gem',
        thDesc: 'เพชรไรเดอร์สำหรับอัญเชิญและเติมพลังงานภารกิจ',
        amount: save.gems,
        accent: 'from-[#285B7A] via-[#1C4058] to-[#112433]',
        stars: 5,
      },
      {
        key: 'exp',
        icon: 'exp' as ItemIconId,
        name: 'Rider EXP',
        thDesc: 'แคปซูลประสบการณ์สำหรับอัปเลเวลตัวละครไรเดอร์',
        amount: save.expPool,
        accent: 'from-[#304D78] via-[#233757] to-[#142033]',
        stars: 3,
      },
      {
        key: 'riderScrap',
        icon: 'relic' as ItemIconId,
        name: 'Rider Scrap',
        thDesc: 'เศษเกราะไรเดอร์ที่ได้จากการแยกชิ้นส่วน ใช้หลอมชุดอุปกรณ์ใน Belt Forge',
        amount: riderScrap,
        accent: 'from-[#7B5233] via-[#593A23] to-[#2D1D13]',
        stars: 4,
      },
      {
        key: 'driverCore',
        icon: 'coreCrystal' as ItemIconId,
        name: 'Driver Core',
        thDesc: 'แกนไดรเวอร์หายาก ใช้ล็อก Main Stat เมื่อหลอมอุปกรณ์ใน Belt Forge',
        amount: driverCore,
        accent: 'from-[#7B336E] via-[#56244F] to-[#2C142B]',
        stars: 5,
      },
      {
        key: 'gearAlloy',
        icon: 'gearAlloy' as ItemIconId,
        name: 'Gear Alloy',
        thDesc: 'โลหะผสมสำหรับอัปเกรดอุปกรณ์ไรเดอร์และอาคารฐานทัพ',
        amount: save.materials.gearAlloy,
        accent: 'from-[#285E63] via-[#1C4347] to-[#112628]',
        stars: 3,
      },
      {
        key: 'coreCrystal',
        icon: 'coreCrystal' as ItemIconId,
        name: 'Core Crystal',
        thDesc: 'คริสตัลแกนพลังงานสำหรับปลุกพลังและอัปเกรดไรเดอร์',
        amount: save.materials.coreCrystal,
        accent: 'from-[#2E4F7D] via-[#203759] to-[#132036]',
        stars: 4,
      },
      {
        key: 'skillModule',
        icon: 'skillModule' as ItemIconId,
        name: 'Skill Module',
        thDesc: 'โมดูลข้อมูลสำหรับอัปเกรดสกิลและ Driver Tech',
        amount: save.materials.skillModule,
        accent: 'from-[#7A5B2C] via-[#57401E] to-[#2E2211]',
        stars: 4,
      },
      {
        key: 'formCatalyst',
        icon: 'formCatalyst' as ItemIconId,
        name: 'Form Catalyst',
        thDesc: 'ตัวเร่งการแปลงร่างสำหรับปลดล็อก Final Form ของไรเดอร์',
        amount: formCatalyst,
        accent: 'from-[#6B337A] via-[#4B2457] to-[#291430]',
        stars: 5,
      },
      {
        key: 'dimensionCoin',
        icon: 'dimensionCoin' as ItemIconId,
        name: 'Dimension Coin',
        thDesc: 'เหรียญมิติจาก Rider Dimension ใช้แลกของรางวัลระดับสูง',
        amount: save.dimensionCoins,
        accent: 'from-[#4F397A] via-[#372857] to-[#1E1630]',
        stars: 4,
      },
      {
        key: 'raidCoin',
        icon: 'raidCoin' as ItemIconId,
        name: 'Raid Coin',
        thDesc: 'เหรียญศึกบอสจาก Rider Raid ใช้แลกอุปกรณ์และวัสดุ',
        amount: save.raidCoins,
        accent: 'from-[#7A3544] via-[#572631] to-[#30151C]',
        stars: 4,
      },
      {
        key: 'towerMedal',
        icon: 'towerMedal' as ItemIconId,
        name: 'Tower Medal',
        thDesc: 'เหรียญตราจาก Rider Tower ใช้แลก Form Catalyst และวัสดุ',
        amount: save.towerMedals,
        accent: 'from-[#7A6128] via-[#57451D] to-[#2E2410]',
        stars: 4,
      },
      {
        key: 'arenaPoint',
        icon: 'arenaPoint' as ItemIconId,
        name: 'Arena Point',
        thDesc: 'แต้มประลองจาก Rider Arena ใช้แลกของรางวัลซีซัน',
        amount: save.arenaPoints,
        accent: 'from-[#7A4B2B] via-[#57351E] to-[#2E1C11]',
        stars: 4,
      },
    ],
    [save, riderScrap, driverCore, formCatalyst]
  );

  const railItems: Array<{
    id: RailSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'GEAR', label: 'Rider Gear', icon: Shield, badge: save.inventory.length },
    { id: 'FORGE', label: 'Belt Forge', icon: Hammer },
    { id: 'MATERIALS', label: 'Materials', icon: Package },
    { id: 'SHARDS', label: 'Crest Shards', icon: Sparkles, badge: shardEntries.length },
    { id: 'CODEX', label: 'Heisei 20', icon: Layers },
  ];

  const activeTitleMap: Record<RailSection, string> = {
    GEAR: 'Rider Gear',
    FORGE: 'Belt Forge',
    MATERIALS: 'Materials',
    SHARDS: 'Crest Shards',
    CODEX: 'Heisei 20 Sets',
  };

  const renderEquippedAvatar = (charId: string, size = 22) => {
    const ch = CHARACTER_MAP[charId];
    if (!ch) return null;
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-full overflow-hidden bg-[#14192A] border border-white/80 flex items-center justify-center shrink-0 shadow"
        title={`สวมใส่โดย ${ch.name}`}
      >
        <PixelSprite character={ch} mode="BATTLE" anim="IDLE" size={size + 6} fps={1} />
      </div>
    );
  };

  return (
    <div
      className="inv-root relative flex flex-col md:flex-row h-full min-h-0 md:overflow-hidden text-[#F1EDE4]"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 12% 18%, rgba(217, 182, 117, 0.12), transparent 46%), radial-gradient(ellipse at 85% 75%, rgba(99, 102, 241, 0.14), transparent 50%), linear-gradient(160deg, rgba(20, 24, 38, 0.96) 0%, rgba(12, 15, 26, 0.98) 100%)',
      }}
    >
      {/* ==================== HSR LEFT VERTICAL ICON RAIL ==================== */}
      <aside className="inv-rail shrink-0 relative flex md:flex-col items-center justify-start md:w-[58px] lg:w-[74px] px-3 py-2 md:px-0 md:py-3 lg:py-4 gap-2 md:gap-3 lg:gap-4 border-b md:border-b-0 md:border-r border-white/10 overflow-x-auto md:overflow-visible no-scrollbar">
        {/* Celestial vertical connector line on desktop & landscape */}
        <div
          aria-hidden="true"
          className="inv-rail-line hidden md:block pointer-events-none absolute top-14 bottom-6 left-1/2 -translate-x-1/2 w-px bg-gradient-to-b from-transparent via-white/25 to-transparent"
        />

        {/* Top Bag Emblem */}
        <div className="inv-rail-emblem hidden md:flex flex-col items-center gap-0.5 mb-1 shrink-0 relative z-10">
          <div className="w-8 h-8 flex items-center justify-center text-[#F3D89A]">
            <Backpack className="w-5 h-5" />
          </div>
        </div>

        {railItems.map((item) => {
          const Icon = item.icon;
          const active = activeRail === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                soundFx.tap();
                setActiveRail(item.id);
              }}
              title={item.label}
              aria-label={item.label}
              className={`inv-rail-btn relative z-10 shrink-0 flex items-center justify-center transition-all cursor-pointer rounded-full ${
                active
                  ? 'w-10 h-10 md:w-11 md:h-11 lg:w-12 lg:h-12 bg-[#EAE6DC] text-[#141724] ring-4 ring-white/20 shadow-[0_0_20px_rgba(248,243,230,0.3)]'
                  : 'w-9 h-9 md:w-10 md:h-10 bg-[#1A2034]/85 text-slate-300 hover:text-white hover:bg-[#252D47] border border-white/15'
              }`}
            >
              <Icon className={active ? 'w-5 h-5' : 'w-4 h-4'} />
              {typeof item.badge === 'number' && item.badge > 0 && !active && (
                <span className="sr-only"> ({item.badge})</span>
              )}
            </button>
          );
        })}
      </aside>

      {/* ==================== MAIN CONTENT AREA ==================== */}
      <div className="inv-main flex-1 min-w-0 flex flex-col h-full min-h-0 px-3 sm:px-4 md:px-5 py-2.5 sm:py-3 gap-2">
        {/* Top HSR-style Inventory Header Row */}
        <header className="inv-header shrink-0 flex flex-wrap items-center justify-between gap-2 pb-0.5">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <span className="text-[11px] text-[#E2C275]/90 font-semibold tracking-wide">
              Inventory
            </span>
            <span aria-hidden="true" className="text-white/25 text-xs">
              ·
            </span>
            <h1
              className="text-base sm:text-lg font-bold text-[#F5F1E6] whitespace-nowrap"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {activeTitleMap[activeRail]}
            </h1>
          </div>

          <div className="flex items-center gap-4 text-xs tabular-nums">
            <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-300">
              <span>
                Scrap <strong className="text-amber-200 font-semibold">{riderScrap.toLocaleString()}</strong>
              </span>
              <span aria-hidden="true" className="text-white/20">
                /
              </span>
              <span>
                Driver Core <strong className="text-fuchsia-300 font-semibold">{driverCore}</strong>
              </span>
            </div>
            <div className="text-[#F5F1E6]/90 font-semibold">
              Quantity: <span className="text-[#FDE68A]">{save.inventory.length}</span>/{INVENTORY_CAP}
            </div>
          </div>
        </header>

        {bagNotice && (
          <div className="shrink-0 bg-emerald-950/90 border border-emerald-400/50 px-3 py-1.5 text-xs text-emerald-100 rounded-md">
            {bagNotice}
          </div>
        )}

        {/* ==================== 1. RIDER GEAR (HSR MAIN INVENTORY VIEW) ==================== */}
        {activeRail === 'GEAR' && (
          <div className="inv-split-grid flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 md:overflow-hidden items-stretch">
            {/* LEFT 7-8 COLS: Sub-slot icon bar + Square Gear Grid + Bottom Toolbar */}
            <div className="inv-left-col md:col-span-7 xl:col-span-8 flex flex-col h-full min-h-0 min-w-0 gap-2">
              {/* Sub-slot horizontal icon tab bar with HSR brackets [ ] */}
              <div className="inv-slot-bar shrink-0 flex items-center gap-1 border-b border-white/15 pb-0 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => {
                    soundFx.tap();
                    setSlotFilter('ALL');
                  }}
                  title="All Rider Gear"
                  aria-label="All Rider Gear"
                  className={`relative px-4 py-2 flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                    slotFilter === 'ALL'
                      ? 'text-[#F8F3E6]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-5 h-5" />
                  <span className="text-[11px] font-semibold hidden sm:inline">All</span>
                  {slotFilter === 'ALL' && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-1 right-1 h-[2.5px] bg-[#F8F3E6]"
                    />
                  )}
                </button>

                <span aria-hidden="true" className="text-white/25 text-sm px-1 select-none font-light">
                  [
                </span>

                {(['helm', 'weapon', 'armor', 'relic'] as EquipSlot[]).map((slot) => {
                  const Icon = HSR_SLOT_ICON_MAP[slot];
                  const active = slotFilter === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => {
                        soundFx.tap();
                        setSlotFilter(slot);
                      }}
                      title={RELIC_SLOT_META[slot].riderPart}
                      aria-label={RELIC_SLOT_META[slot].hsrName}
                      className={`relative px-4 py-2 flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                        active
                          ? 'text-[#F8F3E6]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span className="text-[11px] font-semibold hidden sm:inline">
                        {RELIC_SLOT_META[slot].hsrName}
                      </span>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 left-1 right-1 h-[2.5px] bg-[#F8F3E6]"
                        />
                      )}
                    </button>
                  );
                })}

                <span aria-hidden="true" className="text-white/25 text-sm px-1 select-none font-light">
                  ]
                </span>
              </div>

              {/* Collapsible Filter Drawer (triggered by HSR Filter button below grid) */}
              {showFilters && (
                <div className="shrink-0 bg-[#14192B]/95 border border-white/15 rounded-lg p-2.5 flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={setFilter}
                    onChange={(e) => {
                      soundFx.tap();
                      setSetFilter(e.target.value as 'ALL' | RelicSetId);
                    }}
                    aria-label="Filter by Set"
                    className="min-h-[34px] px-2.5 bg-[#0C1020] border border-white/15 rounded text-amber-100 cursor-pointer"
                  >
                    <option value="ALL">Set: ทั้งหมด</option>
                    {RELIC_SETS.filter(
                      (s) =>
                        !isRelicSetLocked(s.id) ||
                        save.inventory.some((it) => normalizeRelicItem(it).setId === s.id)
                    ).map((s) => (
                      <option key={s.id} value={s.id}>
                        {isRelicSetLocked(s.id) ? '[ปิดชั่วคราว] ' : ''}
                        {s.isSecret ? `[SECRET] ${s.name}` : `${s.riderSeries} · ${s.name}`}
                      </option>
                    ))}
                  </select>

                  <select
                    value={mainStatFilter}
                    onChange={(e) => {
                      soundFx.tap();
                      setMainStatFilter(e.target.value as 'ALL' | RelicStatKey);
                    }}
                    aria-label="Filter by Main Stat"
                    className="min-h-[34px] px-2.5 bg-[#0C1020] border border-white/15 rounded text-sky-100 cursor-pointer"
                  >
                    <option value="ALL">Main Stat: ทั้งหมด</option>
                    {(Object.keys(RELIC_STAT_LABELS) as RelicStatKey[]).map((k) => (
                      <option key={k} value={k}>
                        {RELIC_STAT_LABELS[k].label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      soundFx.tap();
                      setStatusFilter(e.target.value as StatusFilter);
                    }}
                    aria-label="Filter by Status"
                    className="min-h-[34px] px-2.5 bg-[#0C1020] border border-white/15 rounded text-slate-100 cursor-pointer"
                  >
                    <option value="ALL">สถานะ: ทั้งหมด</option>
                    <option value="LOCKED">ล็อกอยู่</option>
                    <option value="TRASH">รอแยกชิ้นส่วน</option>
                    <option value="UNLOCKED">ยังไม่ล็อก</option>
                  </select>

                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.tap();
                        setSetFilter('ALL');
                        setMainStatFilter('ALL');
                        setStatusFilter('ALL');
                      }}
                      className="min-h-[34px] px-2.5 text-rose-300 hover:text-rose-200 underline underline-offset-2 cursor-pointer"
                    >
                      ล้างตัวกรอง
                    </button>
                  )}
                </div>
              )}

              {/* Dense HSR-Style Square Gear Grid */}
              <div className="inv-gear-scroll flex-1 min-h-0 overflow-y-auto pr-1">
                {filteredItems.length === 0 ? (
                  <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center gap-3 text-slate-400 px-4">
                    <div className="w-12 h-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
                      <Package className="w-6 h-6 text-slate-500" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-200">
                        ไม่พบอุปกรณ์ไรเดอร์ตามตัวกรองนี้
                      </p>
                      <p className="text-xs text-slate-400">
                        ลองเปลี่ยนเงื่อนไขตัวกรอง หรือหลอมอุปกรณ์ใหม่ใน Belt Forge
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.tap();
                        setActiveRail('FORGE');
                      }}
                      className="px-4 py-2 rounded-full bg-[#EAE6DC] hover:bg-white text-[#141724] text-xs font-bold cursor-pointer transition-colors"
                    >
                      เปิด Belt Forge
                    </button>
                  </div>
                ) : (
                  <div className="inv-gear-grid grid grid-cols-4 sm:grid-cols-5 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-1.5 sm:gap-2 pb-2">
                    {filteredItems.map((rawItem) => {
                      const item = normalizeRelicItem(rawItem);
                      const isSel = selectedItem?.uid === item.uid;
                      const level = item.level ?? 0;
                      const stars = RARITY_STARS[item.rarity];
                      const tileSetLocked = isRelicSetLocked(item.setId);

                      return (
                        <button
                          key={item.uid}
                          type="button"
                          onClick={() => {
                            soundFx.tap();
                            setSelectedUid(item.uid);
                            setInspectorMode('OVERVIEW');
                          }}
                          className={`group relative aspect-square rounded-[4px] overflow-hidden cursor-pointer flex flex-col transition-transform duration-150 ${
                            HSR_TILE_GRADIENT[item.rarity]
                          } ${tileSetLocked ? 'grayscale opacity-70' : ''} ${
                            isSel
                              ? 'ring-2 ring-[#F8F3E6] shadow-[0_0_16px_rgba(248,243,230,0.35)] z-10 scale-[1.02]'
                              : 'border border-white/10 hover:border-white/40'
                          }`}
                        >
                          {/* Locked exclusive relic badge */}
                          {tileSetLocked && (
                            <div className="absolute top-1 left-1 z-20 px-1 py-0.5 bg-rose-950/90 border border-rose-400/70 rounded text-[7px] font-mono font-bold text-rose-200 leading-none">
                              ปิด
                            </div>
                          )}

                          {/* Top-right circular equipped hero avatar */}
                          {item.equippedToCharId && (
                            <div className="absolute top-1 right-1 z-20">
                              {renderEquippedAvatar(item.equippedToCharId, 20)}
                            </div>
                          )}

                          {/* Main artwork */}
                          <div className="flex-1 flex items-center justify-center p-2 pb-0">
                            <RelicIcon
                              item={item}
                              size={52}
                              showSlotBadge={false}
                              showRarityFrame={false}
                              className="drop-shadow-[0_4px_6px_rgba(0,0,0,0.55)] group-hover:scale-105 transition-transform"
                            />
                          </div>

                          {/* Lock / Scrap mark icon bottom-right above level strip */}
                          {(item.isLocked || item.isTrash) && (
                            <div
                              className={`absolute right-1 bottom-[24px] z-20 w-4 h-4 rounded-full flex items-center justify-center ${
                                item.isLocked
                                  ? 'bg-[#0B0E1A]/85 text-amber-300'
                                  : 'bg-rose-950/90 text-rose-300'
                              }`}
                            >
                              {item.isLocked ? (
                                <Lock className="w-2.5 h-2.5" />
                              ) : (
                                <Trash2 className="w-2.5 h-2.5" />
                              )}
                            </div>
                          )}

                          {/* Rarity stars centered cleanly above dark bar */}
                          <div
                            aria-hidden="true"
                            className="relative z-10 flex items-center justify-center gap-[1px] pb-[2px] text-[8px] leading-none"
                          >
                            {Array.from({ length: stars }).map((_, idx) => (
                              <span
                                key={idx}
                                className={
                                  item.rarity === 'SECRET'
                                    ? 'text-fuchsia-200'
                                    : item.rarity === 'UR' || item.rarity === 'SSR'
                                      ? 'text-[#F6C86E]'
                                      : item.rarity === 'SR'
                                        ? 'text-violet-200'
                                        : 'text-sky-200'
                                }
                              >
                                ★
                              </span>
                            ))}
                          </div>

                          {/* Dark bottom level footer (+15) */}
                          <div className="shrink-0 w-full py-[3px] bg-[#10131F]/90 text-center text-[11px] font-mono font-bold text-[#F5F1E6] tabular-nums leading-none">
                            +{level}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* HSR Bottom Toolbar beneath grid: Filter · Sort · Asc/Desc · Salvage */}
              <div className="inv-bottom-bar shrink-0 pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {/* Circular Filter Toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.tap();
                      setShowFilters((v) => !v);
                    }}
                    title="ตัวกรองอุปกรณ์"
                    aria-label="Toggle filters"
                    className={`relative w-9 h-9 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                      showFilters || activeFilterCount > 0
                        ? 'bg-[#EAE6DC] text-[#141724] border-white'
                        : 'bg-black/35 text-[#EAE6DC] border-white/25 hover:bg-white/10'
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    {activeFilterCount > 0 && (
                      <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-400 text-[#141724] text-[9px] font-bold flex items-center justify-center">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>

                  {/* Rounded Sort Pill */}
                  <div className="inline-flex items-center rounded-full bg-black/35 border border-white/25 overflow-hidden">
                    <select
                      value={sortMode}
                      onChange={(e) => {
                        soundFx.tap();
                        setSortMode(e.target.value as SortMode);
                      }}
                      aria-label="Sort gear"
                      className="h-9 pl-3.5 pr-2 bg-transparent text-xs font-semibold text-[#F5F1E6] cursor-pointer focus:outline-none"
                    >
                      <option value="RARITY" className="bg-[#12172B] text-white">
                        Rarity
                      </option>
                      <option value="LEVEL" className="bg-[#12172B] text-white">
                        Enhance Level
                      </option>
                      <option value="SCORE" className="bg-[#12172B] text-white">
                        Gear Score
                      </option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.tap();
                        setSortDesc((v) => !v);
                      }}
                      title={sortDesc ? 'เรียงมากไปน้อย' : 'เรียงน้อยไปมาก'}
                      aria-label="Toggle sort direction"
                      className="h-9 w-8 flex items-center justify-center border-l border-white/20 text-[#EAE6DC] hover:bg-white/10 cursor-pointer"
                    >
                      {sortDesc ? (
                        <ArrowDown className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowUp className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* HSR Salvage Pill Button */}
                {onBatchSalvageRelics && (
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.tap();
                      setShowSalvageModal(true);
                    }}
                    className="h-9 px-4 rounded-full bg-[#EAE6DC] hover:bg-white text-[#141724] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Recycle className="w-3.5 h-3.5" />
                    <span>แยกชิ้นส่วน</span>
                  </button>
                )}
              </div>
            </div>

            {/* RIGHT 4-5 COLS: HSR-Style Item Inspector */}
            <div className="inv-right-col md:col-span-5 xl:col-span-4 flex flex-col h-full min-h-0 min-w-0 gap-2 sm:gap-3">
              {selectedItem ? (
                (() => {
                  const norm = normalizeRelicItem(selectedItem);
                  const isSetLocked = isRelicSetLocked(norm.setId);
                  const setDef = norm.setId ? RELIC_SET_MAP[norm.setId] : null;
                  const slotMeta = RELIC_SLOT_META[norm.slot];
                  const pieceInfo = setDef?.pieces[norm.slot];
                  const equippedChar = norm.equippedToCharId
                    ? CHARACTER_MAP[norm.equippedToCharId]
                    : null;
                  const level = norm.level ?? 0;
                  const stars = RARITY_STARS[norm.rarity];
                  const nextMilestone = getRelicNextMilestoneLevel(level);
                  const step1Cost = getRelicUpgradeCost(norm);
                  const milestoneCost = getRelicMultiUpgradeCost(norm, nextMilestone);
                  const maxCost = getRelicMultiUpgradeCost(norm, 15);
                  const gearScore = scoreRelicItem(norm, 'DPS');
                  const salvage = getRelicSalvageRewards(norm);

                  const canAfford1 =
                    !step1Cost.maxed &&
                    save.gold >= step1Cost.gold &&
                    save.materials.gearAlloy >= step1Cost.alloy;
                  const canAffordMilestone =
                    !milestoneCost.maxed &&
                    milestoneCost.steps > 0 &&
                    save.gold >= milestoneCost.gold &&
                    save.materials.gearAlloy >= milestoneCost.alloy;
                  const canAffordMax =
                    !maxCost.maxed &&
                    maxCost.steps > 0 &&
                    save.gold >= maxCost.gold &&
                    save.materials.gearAlloy >= maxCost.alloy;

                  return (
                    <>
                      {/* Scrollable inspector details */}
                      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3">
                        {/* Gold Title + Hairline */}
                        <div className="border-b border-[#E2C275]/55 pb-1.5 flex items-baseline justify-between gap-2">
                          <h2
                            className="text-base sm:text-lg font-bold text-[#E2C275] leading-snug truncate"
                            style={{ fontFamily: 'var(--font-display)' }}
                          >
                            {norm.name}
                          </h2>
                          <span className="text-[11px] font-mono text-slate-300 shrink-0 tabular-nums">
                            Score {gearScore}
                          </span>
                        </div>

                        {/* HSR Rarity Banner with Slot + +Level + Artwork + Lock/Scrap circle buttons */}
                        <div
                          className={`inv-banner relative rounded-[4px] overflow-hidden px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2 min-h-[104px] sm:min-h-[118px] ${
                            HSR_BANNER_STYLE[norm.rarity]
                          }`}
                        >
                          {/* Subtle concentric geometric circles background */}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute right-6 top-1/2 -translate-y-1/2 w-36 h-36 rounded-full border border-white/15"
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute right-12 top-1/2 -translate-y-1/2 w-24 h-24 rounded-full border border-white/10"
                          />

                          <div className="relative z-10 flex flex-col justify-between self-stretch min-w-0">
                            <div>
                              <div className="text-xs font-semibold text-white/90">
                                {slotMeta.hsrName} · {slotMeta.thLabel}
                              </div>
                              <div className="text-[11px] text-[#FDE68A] tracking-tight leading-none mt-1">
                                {'★'.repeat(stars)}
                                <span className="ml-1.5 font-mono text-white/80 text-[10px]">
                                  {norm.rarity}
                                </span>
                              </div>
                            </div>
                            <div className="text-2xl font-bold font-mono text-white tabular-nums tracking-tight leading-none">
                              + {level}
                            </div>
                          </div>

                          <div className="inv-banner-art relative z-10 shrink-0 mx-auto">
                            <RelicIcon
                              item={norm}
                              size={88}
                              showSlotBadge={false}
                              showRarityFrame={false}
                              className="drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]"
                            />
                          </div>

                          {/* Stacked Circular Lock & Mark Scrap Buttons (exact HSR right edge!) */}
                          <div className="relative z-10 flex flex-col gap-2 shrink-0">
                            {onToggleRelicLock && (
                              <button
                                type="button"
                                onClick={() => {
                                  soundFx.tap();
                                  onToggleRelicLock(norm.uid);
                                }}
                                title={norm.isLocked ? 'ปลดล็อกอุปกรณ์' : 'ล็อกอุปกรณ์กันแยกชิ้นส่วน'}
                                aria-label="Toggle lock"
                                className={`w-8 h-8 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                                  norm.isLocked
                                    ? 'bg-amber-400 text-[#141724] border-amber-200'
                                    : 'bg-black/35 text-white/85 border-white/30 hover:bg-black/55'
                                }`}
                              >
                                {norm.isLocked ? (
                                  <Lock className="w-3.5 h-3.5" />
                                ) : (
                                  <Unlock className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            {onToggleRelicTrash && (
                              <button
                                type="button"
                                disabled={Boolean(equippedChar)}
                                onClick={() => {
                                  soundFx.tap();
                                  onToggleRelicTrash(norm.uid);
                                }}
                                title={norm.isTrash ? 'ยกเลิกทำเครื่องหมายรอแยก' : 'ทำเครื่องหมายรอแยกชิ้นส่วน'}
                                aria-label="Mark as scrap"
                                className={`w-8 h-8 rounded-full flex items-center justify-center border transition-colors cursor-pointer disabled:opacity-35 ${
                                  norm.isTrash
                                    ? 'bg-rose-500 text-white border-rose-200'
                                    : 'bg-black/35 text-white/85 border-white/30 hover:bg-black/55'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Main Stat Highlighted Band */}
                        {norm.mainStat && (
                          <div className="bg-black/30 px-3.5 py-2 flex items-center justify-between border-y border-white/10">
                            <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F5D28C]">
                              <StatMiniIcon statKey={norm.mainStat.key} className="w-4 h-4" />
                              <span>{RELIC_STAT_LABELS[norm.mainStat.key].label}</span>
                            </span>
                            <strong className="text-lg font-mono font-bold text-[#F5D28C] tabular-nums">
                              {formatRelicStatValue(norm.mainStat)}
                            </strong>
                          </div>
                        )}

                        {/* Sub Stats Clean Borderless List */}
                        <div className="px-2 space-y-1.5 text-sm tabular-nums">
                          {(norm.subStats || []).map((sub, idx) => (
                            <div
                              key={`${sub.key}-${idx}`}
                              className="flex items-center justify-between text-[#EAE6DC]/95"
                            >
                              <span className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-200">
                                <StatMiniIcon statKey={sub.key} className="w-3.5 h-3.5 text-slate-400" />
                                <span>{RELIC_STAT_LABELS[sub.key].label}</span>
                                {(sub.rollCount ?? 1) > 1 && (
                                  <span className="text-[10px] font-mono text-amber-300 font-semibold">
                                    +{sub.rollCount}
                                  </span>
                                )}
                              </span>
                              <span className="font-mono font-semibold text-white text-xs sm:text-sm">
                                {formatRelicStatValue(sub)}
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Set Bonus Section */}
                        {setDef && (
                          <div className="pt-2 border-t border-white/10 space-y-1 px-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-[#E2C275]">
                                {setDef.name}
                              </span>
                              <span className="text-[11px] text-emerald-300 font-semibold shrink-0">
                                {getSignatureRiderLabel(setDef.id)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-300 leading-relaxed">
                              2-Pc: {setDef.twoPieceDesc}
                            </p>
                            <p className="text-xs text-slate-400 leading-relaxed">
                              4-Pc: {setDef.fourPieceDesc}
                            </p>
                            {pieceInfo?.lore && (
                              <p className="text-[11px] text-slate-500 leading-snug pt-1">
                                {pieceInfo.lore}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Locked Exclusive Relic Notice */}
                        {isSetLocked && (
                          <div className="bg-rose-950/45 border border-rose-400/60 rounded-md px-3 py-2 text-xs text-rose-100 flex items-center gap-2">
                            <Lock className="w-4 h-4 text-rose-300 shrink-0" />
                            <span>อุปกรณ์เฉพาะของตัวละครที่ล็อกไว้ — ปิดใช้งานชั่วคราว</span>
                          </div>
                        )}

                        {/* Inline Enhance Panel (toggled from bottom Enhance pill) */}
                        {!isSetLocked && inspectorMode === 'ENHANCE' && (onUpgradeRelicTo || onUpgradeRelic) && (
                          <div className="bg-black/35 border border-amber-300/35 rounded-md p-3 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-[#FDE68A]">อัปเกรดอุปกรณ์ (+{level}/15)</span>
                              <span className="text-[10px] text-slate-400 tabular-nums">
                                {save.gold.toLocaleString()} G · {save.materials.gearAlloy} Alloy
                              </span>
                            </div>
                            {step1Cost.maxed ? (
                              <div className="py-2 text-center text-xs font-mono font-bold text-amber-300">
                                อัปเกรดสูงสุดแล้ว (+15)
                              </div>
                            ) : (
                              <div className="grid grid-cols-3 gap-1.5">
                                <button
                                  type="button"
                                  disabled={!canAfford1}
                                  onClick={() => {
                                    soundFx.buff();
                                    if (onUpgradeRelicTo) onUpgradeRelicTo(norm.uid, level + 1);
                                    else onUpgradeRelic?.(norm.uid);
                                  }}
                                  className="min-h-[42px] px-1.5 rounded bg-[#E2C275] hover:bg-[#FDE68A] disabled:opacity-35 text-[#141724] text-[11px] font-bold flex flex-col items-center justify-center cursor-pointer tabular-nums"
                                >
                                  <span>+1 (Lv.{level + 1})</span>
                                  <span className="text-[9px] font-mono">
                                    {step1Cost.gold}G · {step1Cost.alloy}A
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={!canAffordMilestone || !onUpgradeRelicTo}
                                  onClick={() => {
                                    soundFx.buff();
                                    onUpgradeRelicTo?.(norm.uid, nextMilestone);
                                  }}
                                  className="min-h-[42px] px-1.5 rounded bg-[#1E2B4A] hover:bg-[#28385E] disabled:opacity-35 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex flex-col items-center justify-center cursor-pointer tabular-nums"
                                >
                                  <span>+{nextMilestone - level} (Lv.{nextMilestone})</span>
                                  <span className="text-[9px] font-mono">
                                    {milestoneCost.gold}G · {milestoneCost.alloy}A
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={!canAffordMax || !onUpgradeRelicTo}
                                  onClick={() => {
                                    soundFx.ultimate();
                                    onUpgradeRelicTo?.(norm.uid, 15);
                                  }}
                                  className="min-h-[42px] px-1.5 rounded bg-[#321F45] hover:bg-[#422A5B] disabled:opacity-35 border border-amber-300/40 text-amber-200 text-[11px] font-bold flex flex-col items-center justify-center cursor-pointer tabular-nums"
                                >
                                  <span>MAX (+15)</span>
                                  <span className="text-[9px] font-mono">
                                    {maxCost.gold}G · {maxCost.alloy}A
                                  </span>
                                </button>
                              </div>
                            )}
                            {!equippedChar && !norm.isLocked && (
                              <button
                                type="button"
                                onClick={() => {
                                  soundFx.tap();
                                  onDismantleItem(norm.uid);
                                  showNotice(
                                    `แยกชิ้นส่วนสำเร็จ (+${salvage.gold}G · +${salvage.alloy} Alloy · +${salvage.relicRemains} Scrap)`
                                  );
                                }}
                                className="w-full py-1.5 rounded bg-rose-950/75 hover:bg-rose-900 border border-rose-500/40 text-rose-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
                              >
                                <Coins className="w-3.5 h-3.5" />
                                <span>
                                  แยกชิ้นนี้ (+{salvage.gold}G · +{salvage.alloy} Alloy · +{salvage.relicRemains} Scrap)
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        {/* Inline Hero Equip Selector */}
                        {!isSetLocked && inspectorMode === 'EQUIP' && (
                          <div className="bg-black/35 border border-white/15 rounded-md p-3 space-y-2">
                            <div className="text-xs font-semibold text-[#FDE68A]">
                              เลือกไรเดอร์ที่ต้องการสวมใส่
                            </div>
                            {unlockedHeroes.length === 0 ? (
                              <div className="text-xs text-slate-400">ยังไม่มีไรเดอร์ที่ปลดล็อก</div>
                            ) : (
                              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                                {unlockedHeroes.map((h) => {
                                  const isHere = norm.equippedToCharId === h.id;
                                  return (
                                    <button
                                      key={h.id}
                                      type="button"
                                      onClick={() => {
                                        soundFx.buff();
                                        onEquipItem(norm.uid, isHere ? null : h.id);
                                      }}
                                      className={`min-h-[32px] px-2.5 py-1 rounded text-xs border whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                                        isHere
                                          ? 'bg-emerald-600 text-white border-emerald-400 font-bold'
                                          : 'bg-[#151B30] hover:bg-[#EAE6DC] hover:text-[#141724] text-slate-200 border-white/15'
                                      }`}
                                    >
                                      <span>{h.name}</span>
                                      {isHere && <Check className="w-3 h-3" />}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Equipped Strip (matches HSR's dark bar above bottom pills) */}
                      <div className="inv-equipped-bar shrink-0 bg-black/40 px-3 py-1.5 sm:py-2 flex items-center justify-between gap-2 rounded-[2px]">
                        {equippedChar ? (
                          <div className="flex items-center gap-2 min-w-0">
                            {renderEquippedAvatar(equippedChar.id, 24)}
                            <span className="text-xs font-semibold text-[#F5F1E6] truncate">
                              {equippedChar.name}
                            </span>
                            <span aria-hidden="true" className="text-white/25 text-xs">
                              ·
                            </span>
                            <span className="text-xs text-emerald-300 shrink-0">Equipped</span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">ยังไม่ได้สวมใส่</span>
                        )}
                        {equippedChar && (
                          <button
                            type="button"
                            onClick={() => {
                              soundFx.tap();
                              onEquipItem(norm.uid, null);
                            }}
                            className="text-[11px] text-slate-300 hover:text-white underline underline-offset-2 cursor-pointer shrink-0"
                          >
                            ถอดออก
                          </button>
                        )}
                      </div>

                      {/* Bottom Dual Ivory Pill Buttons (matching HSR Details / Reroll!) */}
                      <div className="inv-action-pills shrink-0 grid grid-cols-2 gap-2 sm:gap-2.5">
                        <button
                          type="button"
                          disabled={isSetLocked}
                          onClick={() => {
                            if (isSetLocked) return;
                            soundFx.tap();
                            setInspectorMode((m) => (m === 'ENHANCE' ? 'OVERVIEW' : 'ENHANCE'));
                          }}
                          className={`min-h-[42px] px-4 rounded-full text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 ${
                            inspectorMode === 'ENHANCE' && !isSetLocked
                              ? 'bg-[#E2C275] text-[#141724]'
                              : 'bg-[#EAE6DC] hover:bg-white text-[#141724]'
                          }`}
                        >
                          <ArrowUpCircle className="w-4 h-4" />
                          <span>{isSetLocked ? 'ปิดใช้งาน' : level >= 15 ? 'จัดการชิ้นนี้' : 'อัปเกรด'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSetLocked}
                          onClick={() => {
                            if (isSetLocked) return;
                            soundFx.tap();
                            setInspectorMode((m) => (m === 'EQUIP' ? 'OVERVIEW' : 'EQUIP'));
                          }}
                          className={`min-h-[42px] px-4 rounded-full text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 ${
                            inspectorMode === 'EQUIP' && !isSetLocked
                              ? 'bg-emerald-300 text-[#141724]'
                              : 'bg-[#EAE6DC] hover:bg-white text-[#141724]'
                          }`}
                        >
                          <Shield className="w-4 h-4" />
                          <span>{isSetLocked ? 'ล็อกไว้' : equippedChar ? 'เปลี่ยนผู้สวม' : 'สวมใส่'}</span>
                        </button>
                      </div>
                    </>
                  );
                })()
              ) : (
                <div className="flex-1 flex items-center justify-center text-center text-xs text-slate-400 px-4">
                  เลือกอุปกรณ์ไรเดอร์ทางซ้ายเพื่อดู Main Stat, Substats และอัปเกรด
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== 2. BELT FORGE (RIDER GEAR CRAFTING) ==================== */}
        {activeRail === 'FORGE' && (
          <div className="inv-split-grid flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 md:overflow-hidden items-stretch">
            <div className="inv-left-col md:col-span-7 flex flex-col h-full min-h-0 min-w-0 gap-2.5">
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-2">
                <h2 className="text-sm font-bold text-[#E2C275] inline-flex items-center gap-2">
                  <Hammer className="w-4 h-4" />
                  <span>ขั้นที่ 1 · เลือกเซ็ตอุปกรณ์ไรเดอร์</span>
                </h2>
                <span className="text-xs text-amber-200 tabular-nums">
                  Rider Scrap: <strong>{riderScrap.toLocaleString()}</strong>
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pr-1">
                {OBTAINABLE_RELIC_SETS.map((s) => {
                  const isSel = forgeSetId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        soundFx.tap();
                        setForgeSetId(s.id);
                      }}
                      className={`p-2 rounded-[4px] border text-left transition-all cursor-pointer flex items-center gap-2 ${
                        isSel
                          ? 'bg-[#2A223A] border-[#F8F3E6] ring-1 ring-[#F8F3E6]'
                          : 'bg-black/30 border-white/10 hover:bg-white/5'
                      }`}
                    >
                      <RelicIcon setId={s.id} slot={forgeSlot} rarity="SSR" size={38} showSlotBadge={false} showRarityFrame={false} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-bold text-[#F5F1E6] truncate">{s.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">{s.riderSeries}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="inv-right-col md:col-span-5 h-full min-h-0 min-w-0 overflow-y-auto pr-1 space-y-3">
              {(() => {
                const selSet = RELIC_SET_MAP[forgeSetId] || OBTAINABLE_RELIC_SETS[0];
                const scrapCost = forgeRarity === 'UR' ? 200 : 100;
                const coreNeeded = useDriverCore && needsDriverCoreChoice ? 1 : 0;
                const canCraft =
                  Boolean(onSynthesizeRelic) &&
                  riderScrap >= scrapCost &&
                  driverCore >= coreNeeded;

                return (
                  <>
                    <div className={`rounded-[4px] px-4 py-3 flex items-center justify-between gap-3 ${HSR_BANNER_STYLE[forgeRarity]}`}>
                      <div className="min-w-0">
                        <div className="text-[11px] text-[#FDE68A] font-semibold">
                          Belt Forge · หลอมอุปกรณ์ไรเดอร์
                        </div>
                        <h3 className="text-base font-bold text-white mt-0.5 truncate">
                          {selSet.pieces[forgeSlot].name}
                        </h3>
                        <p className="text-[11px] text-white/80 mt-0.5">
                          {selSet.name} · {selSet.riderSeries}
                        </p>
                      </div>
                      <RelicIcon setId={selSet.id} slot={forgeSlot} rarity={forgeRarity} size={64} showSlotBadge={false} showRarityFrame={false} />
                    </div>

                    <div className="text-xs text-slate-300 space-y-0.5 px-1">
                      <div>2-Pc: {selSet.twoPieceDesc}</div>
                      <div className="text-slate-400">4-Pc: {selSet.fourPieceDesc}</div>
                    </div>

                    {/* Step 2: Slot & Rarity */}
                    <div className="space-y-2 pt-1 border-t border-white/10">
                      <div className="text-xs font-semibold text-slate-200">ขั้นที่ 2 · เลือกชิ้นส่วนและระดับ</div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['helm', 'weapon', 'armor', 'relic'] as EquipSlot[]).map((slot) => (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => {
                              soundFx.tap();
                              setForgeSlot(slot);
                              const nextPool = getRelicMainStatPool(slot);
                              if (!nextPool.includes(forgeMainStat)) {
                                setForgeMainStat(nextPool[0]);
                              }
                            }}
                            className={`py-2 px-1 rounded border text-[11px] font-bold cursor-pointer ${
                              forgeSlot === slot
                                ? 'bg-[#EAE6DC] text-[#141724] border-white'
                                : 'bg-black/30 text-slate-300 border-white/15 hover:bg-white/5'
                            }`}
                          >
                            {RELIC_SLOT_META[slot].hsrName}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {(['SSR', 'UR'] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => {
                              soundFx.tap();
                              setForgeRarity(r);
                            }}
                            className={`py-2 px-3 rounded border text-xs font-bold cursor-pointer tabular-nums ${
                              forgeRarity === r
                                ? r === 'UR'
                                  ? 'bg-[#A35241] text-white border-[#F8D0A8]'
                                  : 'bg-[#C99B4E] text-[#141724] border-[#FDE68A]'
                                : 'bg-black/30 text-slate-300 border-white/15'
                            }`}
                          >
                            {r} ({r === 'UR' ? 200 : 100} Scrap)
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Step 3: Driver Core */}
                    <div className="bg-black/30 border border-white/15 rounded-md p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-[#F5D28C]">
                            Driver Core (ล็อก Main Stat)
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            คงเหลือ: {driverCore} ชิ้น · ใช้เฉพาะ Armor / Boots
                          </div>
                        </div>
                        {onCraftResin && (
                          <button
                            type="button"
                            disabled={riderScrap < 400}
                            onClick={() => {
                              soundFx.buff();
                              onCraftResin();
                              showNotice('หลอม Driver Core ×1 สำเร็จ (-400 Rider Scrap)');
                            }}
                            className="px-3 py-1.5 rounded-full bg-fuchsia-950/80 hover:bg-fuchsia-900 disabled:opacity-40 border border-fuchsia-400/50 text-fuchsia-200 text-[11px] font-bold cursor-pointer shrink-0 tabular-nums"
                          >
                            หลอม (400 Scrap)
                          </button>
                        )}
                      </div>

                      {needsDriverCoreChoice ? (
                        <>
                          <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={useDriverCore}
                              onChange={(e) => setUseDriverCore(e.target.checked)}
                              className="accent-fuchsia-400"
                            />
                            <span>ใช้ 1 Driver Core เพื่อกำหนด Main Stat เอง</span>
                          </label>
                          {useDriverCore && (
                            <div className="flex flex-wrap gap-1.5">
                              {validMainStatsForForge.map((k) => (
                                <button
                                  key={k}
                                  type="button"
                                  onClick={() => setForgeMainStat(k)}
                                  className={`px-2.5 py-1 rounded border text-[11px] cursor-pointer ${
                                    effectiveForgeMainStat === k
                                      ? 'bg-fuchsia-500 text-white border-fuchsia-200 font-bold'
                                      : 'bg-[#141A2E] text-slate-300 border-white/15'
                                  }`}
                                >
                                  {RELIC_STAT_LABELS[k].label}
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-[11px] text-slate-400">
                          ช่อง {RELIC_SLOT_META[forgeSlot].hsrName} มี Main Stat คงที่เป็น{' '}
                          <strong className="text-amber-200">
                            {RELIC_STAT_LABELS[validMainStatsForForge[0]].label}
                          </strong>{' '}
                          (ไม่เสีย Driver Core)
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!canCraft}
                      onClick={() => {
                        if (!onSynthesizeRelic) return;
                        soundFx.ultimate();
                        const crafted = onSynthesizeRelic({
                          setId: forgeSetId,
                          slot: forgeSlot,
                          rarity: forgeRarity,
                          useResin: useDriverCore && needsDriverCoreChoice,
                          mainStatKey:
                            useDriverCore && needsDriverCoreChoice ? effectiveForgeMainStat : undefined,
                        });
                        if (crafted) {
                          setLastCrafted(crafted);
                          setSelectedUid(crafted.uid);
                          showNotice(`หลอม ${crafted.name} (${crafted.rarity}) สำเร็จ!`);
                        }
                      }}
                      className="min-h-[44px] w-full px-4 rounded-full bg-[#EAE6DC] hover:bg-white disabled:opacity-40 text-[#141724] font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer tabular-nums transition-colors"
                    >
                      <Hammer className="w-4 h-4" />
                      <span>
                        หลอม {forgeRarity} ({scrapCost} Scrap{coreNeeded > 0 ? ' + 1 Core' : ''})
                      </span>
                    </button>

                    {lastCrafted && (
                      <div className="bg-black/40 border border-emerald-400/50 rounded-md p-3 space-y-1 text-xs">
                        <div className="flex items-center justify-between text-emerald-300 font-bold">
                          <span className="inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            <span>ผลลัพธ์ล่าสุด: {lastCrafted.name} ({lastCrafted.rarity})</span>
                          </span>
                          {lastCrafted.mainStat && (
                            <span className="text-[#FDE68A] tabular-nums">
                              {RELIC_STAT_LABELS[lastCrafted.mainStat.key].label}{' '}
                              {formatRelicStatValue(lastCrafted.mainStat)}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-sky-200 tabular-nums">
                          {(lastCrafted.subStats || []).map((s, idx) => (
                            <span key={idx}>
                              {RELIC_STAT_LABELS[s.key].label} {formatRelicStatValue(s)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        )}

        {/* ==================== 3. MATERIALS GRID (HSR INVENTORY MATERIALS) ==================== */}
        {activeRail === 'MATERIALS' && (
          <div className="flex-1 min-h-0 overflow-y-auto pr-1">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 pb-2">
              {materialEntries.map((m) => (
                <div
                  key={m.key}
                  className="bg-black/30 border border-white/10 rounded-[4px] overflow-hidden flex flex-col"
                >
                  <div className={`relative h-24 bg-gradient-to-b ${m.accent} flex items-center justify-center`}>
                    <ItemIcon id={m.icon} size={46} className="drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]" />
                    <div className="absolute bottom-1 left-0 right-0 text-center text-[9px] text-[#F6C86E]/90 leading-none">
                      {'★'.repeat(m.stars)}
                    </div>
                  </div>
                  <div className="p-2.5 space-y-1 flex-1 flex flex-col justify-between bg-[#10131F]/80">
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-[#F5F1E6] truncate">{m.name}</span>
                        <span className="text-xs font-mono font-bold text-[#FDE68A] tabular-nums shrink-0">
                          {m.amount.toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug mt-1">
                        {m.thDesc}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== 4. CREST SHARDS (WAS EIDOLON SHARDS) ==================== */}
        {activeRail === 'SHARDS' && (
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-2 text-xs">
              <span className="font-bold text-[#E2C275]">Rider Crest Shards</span>
              <span className="text-slate-400">ได้รับเมื่ออัญเชิญได้ไรเดอร์ซ้ำ ใช้ปลดล็อก Crest C1–C5</span>
            </div>

            {shardEntries.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-400">
                ยังไม่มี Crest Shards สะสม — อัญเชิญไรเดอร์เพิ่มเติมเพื่อปลดล็อก Rider Crest
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                {shardEntries.map((h) => {
                  const c = CHARACTER_MAP[h.charId];
                  const rc = c ? RARITY_COLORS[c.rarity] : RARITY_COLORS.R;
                  const locked = isCharLocked(h.charId);
                  return (
                    <div
                      key={h.charId}
                      className={`rounded-[4px] overflow-hidden border ${rc.border} bg-black/35 flex flex-col items-center text-center p-3 gap-1.5 ${locked ? 'opacity-55 grayscale' : ''}`}
                    >
                      <Gem className={`w-6 h-6 ${rc.text}`} />
                      <div className="text-xs font-bold text-[#F5F1E6] truncate w-full">{c?.name}</div>
                      <div className="text-xs font-mono font-bold text-[#FDE68A] tabular-nums">
                        ×{h.shards}
                      </div>
                      {locked && (
                        <span className="text-[9px] font-mono text-rose-300 inline-flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5" /> ปิดชั่วคราว
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== 5. HEISEI 20 GEAR SETS ARCHIVE ==================== */}
        {activeRail === 'CODEX' && (
          <div className="inv-split-grid flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 md:overflow-hidden items-stretch">
            <div className="inv-left-col md:col-span-7 flex flex-col h-full min-h-0 min-w-0 gap-2.5">
              <div className="shrink-0 flex items-center justify-between border-b border-white/10 pb-2 text-xs">
                <span className="font-bold text-[#E2C275]">Heisei Riders Gear Archive (1–20)</span>
                <span className="text-slate-400">เลือกเซ็ตเพื่อดูโบนัสและชิ้นส่วน</span>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2 pr-1">
                {heiseiRelicSets.map((setDef) => {
                  const isSel = selectedCodexSetId === setDef.id;
                  const ownedCount = save.inventory.filter(
                    (i) => normalizeRelicItem(i).setId === setDef.id
                  ).length;
                  return (
                    <button
                      key={setDef.id}
                      type="button"
                      onClick={() => {
                        soundFx.tap();
                        setSelectedCodexSetId(setDef.id);
                      }}
                      className={`p-2 rounded-[4px] border text-center transition-all cursor-pointer flex flex-col items-center justify-between min-h-[112px] ${
                        isSel
                          ? 'border-[#F8F3E6] bg-[#1F2642] ring-1 ring-[#F8F3E6]'
                          : 'border-white/10 bg-black/30 hover:bg-white/5'
                      }`}
                    >
                      <div className="w-full flex items-center justify-between text-[9px] font-mono tabular-nums">
                        <span className="text-[#E2C275] font-bold">#{setDef.codexNumber}</span>
                        {ownedCount > 0 && <span className="text-emerald-300 font-bold">×{ownedCount}</span>}
                      </div>
                      <div
                        style={{
                          borderColor: RIDER_RELIC_VISUALS[setDef.id]?.frameBorder || '#D9B675',
                          background: `linear-gradient(180deg, ${RIDER_RELIC_VISUALS[setDef.id]?.frameBgTop || '#1D2440'}, ${RIDER_RELIC_VISUALS[setDef.id]?.frameBgBottom || '#0B0E1A'})`,
                        }}
                        className="w-full border px-1 py-1.5 my-1 grid grid-cols-4 gap-0.5 place-items-center"
                      >
                        {(['helm', 'armor', 'weapon', 'relic'] as EquipSlot[]).map((sl) => (
                          <RelicIcon key={sl} setId={setDef.id} slot={sl} size={20} showSlotBadge={false} showRarityFrame={false} />
                        ))}
                      </div>
                      <div className="text-[10px] font-bold text-[#F5F1E6] truncate w-full">
                        {getSignatureRiderLabel(setDef.id)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="inv-right-col md:col-span-5 h-full min-h-0 min-w-0 overflow-y-auto pr-1 space-y-3">
              {(() => {
                const codexSet = RELIC_SET_MAP[selectedCodexSetId] || heiseiRelicSets[0];
                if (!codexSet) return null;
                const vis = RIDER_RELIC_VISUALS[codexSet.id];
                return (
                  <>
                    <div
                      style={{
                        borderColor: vis?.frameBorder || '#D9B675',
                        background: `linear-gradient(180deg, ${vis?.frameBgTop || '#1D2440'}, ${vis?.frameBgBottom || '#0B0E1A'})`,
                      }}
                      className="rounded-[4px] border p-3.5 space-y-2"
                    >
                      <div className="text-[10px] font-mono font-bold" style={{ color: vis?.frameBorder || '#FDE68A' }}>
                        Heisei #{codexSet.codexNumber} · {getSignatureRiderLabel(codexSet.id)}
                      </div>
                      <h3 className="text-base font-bold text-white">{codexSet.name}</h3>
                      <div className="grid grid-cols-4 gap-2 pt-1">
                        {(['helm', 'armor', 'weapon', 'relic'] as EquipSlot[]).map((slot) => (
                          <div key={slot} className="flex flex-col items-center gap-1 bg-black/35 py-1.5 px-1 rounded-[2px]">
                            <RelicIcon setId={codexSet.id} slot={slot} rarity="SSR" size={40} showSlotBadge={false} showRarityFrame={false} />
                            <span className="text-[9px] text-amber-200 font-semibold">
                              {RELIC_SLOT_META[slot].thLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="text-xs space-y-1 px-1">
                      <div className="text-emerald-300">2-Pc: {codexSet.twoPieceDesc}</div>
                      <div className="text-amber-200">4-Pc: {codexSet.fourPieceDesc}</div>
                    </div>
                    <div className="space-y-1.5">
                      {(['helm', 'armor', 'weapon', 'relic'] as EquipSlot[]).map((slot) => (
                        <div key={slot} className="bg-black/30 border border-white/10 rounded-[4px] px-2.5 py-2 text-xs flex items-start gap-2.5">
                          <RelicIcon setId={codexSet.id} slot={slot} rarity="SR" size={34} showSlotBadge={false} showRarityFrame={false} />
                          <div className="min-w-0">
                            <div className="font-bold text-[#F5F1E6]">
                              {RELIC_SLOT_META[slot].thLabel} · {codexSet.pieces[slot].name}
                            </div>
                            <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                              {codexSet.pieces[slot].lore}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        )}
      </div>

      {/* ==================== HSR-STYLE SALVAGE MODAL ==================== */}
      {showSalvageModal && onBatchSalvageRelics && (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#121626] border border-white/20 rounded-lg overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#E2C275]">
                <Recycle className="w-4 h-4" />
                <span>แยกชิ้นส่วนอุปกรณ์ไรเดอร์ (Salvage)</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundFx.tap();
                  setShowSalvageModal(false);
                }}
                aria-label="Close salvage modal"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2.5 text-xs">
              <p className="text-slate-300 leading-relaxed">
                อุปกรณ์ที่ <strong>ล็อกอยู่</strong> หรือ <strong>กำลังสวมใส่</strong> จะไม่ถูกแยกชิ้นส่วน ได้รับ Gold, Gear Alloy และ Rider Scrap คืนทันที
              </p>

              {[
                {
                  mode: 'TRASH' as const,
                  title: 'แยกชิ้นที่ทำเครื่องหมายรอแยก',
                  summary: batchSummary.scrapMarked,
                  style: 'bg-rose-950/60 hover:bg-rose-900/70 border-rose-400/40 text-rose-100',
                },
                {
                  mode: 'R' as const,
                  title: 'แยกอุปกรณ์ระดับ R ทั้งหมด',
                  summary: batchSummary.rOnly,
                  style: 'bg-sky-950/60 hover:bg-sky-900/70 border-sky-400/40 text-sky-100',
                },
                {
                  mode: 'R_SR' as const,
                  title: 'แยกอุปกรณ์ระดับ R + SR ทั้งหมด',
                  summary: batchSummary.rAndSr,
                  style: 'bg-violet-950/60 hover:bg-violet-900/70 border-violet-400/40 text-violet-100',
                },
              ].map((row) => (
                <button
                  key={row.mode}
                  type="button"
                  disabled={row.summary.count === 0}
                  onClick={() => {
                    soundFx.tap();
                    onBatchSalvageRelics(row.mode);
                    showNotice(
                      `แยกชิ้นส่วน ${row.summary.count} ชิ้น (+${row.summary.gold}G · +${row.summary.alloy} Alloy · +${row.summary.scrap} Rider Scrap)`
                    );
                    setShowSalvageModal(false);
                  }}
                  className={`w-full p-3 rounded-md border flex items-center justify-between gap-3 text-left disabled:opacity-40 cursor-pointer transition-colors ${row.style}`}
                >
                  <div>
                    <div className="font-bold">
                      {row.title} ({row.summary.count} ชิ้น)
                    </div>
                    <div className="text-[11px] font-mono opacity-85 mt-0.5 tabular-nums">
                      +{row.summary.gold}G · +{row.summary.alloy} Alloy · +{row.summary.scrap} Scrap
                    </div>
                  </div>
                  <Recycle className="w-4 h-4 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
