import React from 'react';
import { Lock, Star } from 'lucide-react';
import { CharacterDefinition, HeroProgress, RiderFormMode } from '../types/game';
import { getDisplayRiderName, getRiderFormDef } from '../data/riderForms';
import { isCharLocked } from '../data/contentLocks';
import { RARITY_COLORS } from '../utils/gameLogic';
import { PixelSprite } from './PixelSprite';
import { ElementIcon } from './ElementBadge';
import { RoleIcon } from './RoleBadge';

export interface RiderCardProps {
  char: CharacterDefinition;
  prog: HeroProgress;
  isSelected: boolean;
  isFavorite: boolean;
  onSelect: () => void;
  onOpenDetail?: () => void;
  onToggleFavorite: (e: React.MouseEvent) => void;
  spriteSize?: number;
}

const RARITY_BG: Record<CharacterDefinition['rarity'], string> = {
  SECRET: 'from-[#2A1A3A] via-[#1C1429] to-[#0B0F1E]',
  UR: 'from-[#2A1F10] via-[#18162B] to-[#0B0F1E]',
  SSR: 'from-[#241B14] via-[#14182D] to-[#0B0F1E]',
  SR: 'from-[#171A33] via-[#10162B] to-[#0A0E1B]',
  R: 'from-[#12192A] via-[#0E1322] to-[#090D18]',
};

const RARITY_TOP_BAR: Record<CharacterDefinition['rarity'], string> = {
  SECRET: 'bg-gradient-to-r from-amber-400 via-fuchsia-400 to-cyan-300',
  UR: 'bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500',
  SSR: 'bg-gradient-to-r from-amber-400 to-orange-400',
  SR: 'bg-gradient-to-r from-purple-400 to-indigo-400',
  R: 'bg-gradient-to-r from-cyan-400 to-sky-500',
};

/**
 * CZN-inspired Combatant / Rider Collection Card:
 * - Full-body actual Rider pixel sprite as visual centerpiece (never stretched)
 * - Left vertical rail: Role icon, Element icon, Awakening count (00..05)
 * - Top-right: Favorite star + optional Final Form / Lock badge
 * - Bottom bar: Crisp LV readout (left) + Rider Name (right)
 */
export const RiderCard: React.FC<RiderCardProps> = ({
  char,
  prog,
  isSelected,
  isFavorite,
  onSelect,
  onOpenDetail,
  onToggleFavorite,
  spriteSize = 96,
}) => {
  const locked = isCharLocked(char.id);
  const owned = Boolean(prog?.unlocked) && !locked;
  const formMode: RiderFormMode = prog?.formUnlocked && prog?.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
  const formDef = formMode === 'FINAL' ? getRiderFormDef(char.id) : null;
  const rc = RARITY_COLORS[char.rarity];
  const awakenText = String(prog?.awakening ?? 0).padStart(2, '0');

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onDoubleClick={onOpenDetail}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group relative aspect-[3/4] w-full min-w-0 overflow-hidden bg-gradient-to-b ${
        RARITY_BG[char.rarity]
      } border-2 transition-all cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
        isSelected
          ? 'border-[#FDE68A] ring-2 ring-[#D9B675]/70 shadow-[0_0_18px_rgba(253,230,138,0.28)] -translate-y-0.5 z-10'
          : `${rc.border} hover:border-cyan-300/80 hover:-translate-y-0.5`
      } ${!owned ? 'opacity-70' : ''}`}
      style={{
        backgroundImage:
          'linear-gradient(rgba(34,211,238,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.04) 1px, transparent 1px)',
        backgroundSize: '12px 12px',
      }}
    >
      {/* Top Rarity Accent Stripe */}
      <div className={`absolute top-0 left-0 right-0 h-[3px] ${RARITY_TOP_BAR[char.rarity]} z-20`} />

      {/* Left Vertical Metadata Rail (Role / Element / Awakening) */}
      <div className="absolute top-2 left-1.5 z-20 flex flex-col items-center gap-1">
        <span className="w-5 h-5 bg-[#070B14]/90 border border-white/15 flex items-center justify-center">
          <RoleIcon role={char.role} size={13} glow={false} />
        </span>
        <span className="w-5 h-5 bg-[#070B14]/90 border border-white/15 flex items-center justify-center">
          <ElementIcon element={char.element} size={13} glow={owned} />
        </span>
        <span
          className="px-1 py-0.5 bg-[#070B14]/90 border border-white/20 text-[9px] font-mono font-black leading-none text-cyan-200 tabular-nums"
          title="Awakening / Crest Rank"
        >
          {awakenText}
        </span>
      </div>

      {/* Top-Right: Favorite & Form / Lock badge */}
      <div className="absolute top-2 right-1.5 z-20 flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(e);
          }}
          aria-label={isFavorite ? 'Remove favorite' : 'Add favorite'}
          className={`w-5 h-5 bg-[#070B14]/85 border flex items-center justify-center cursor-pointer transition-colors ${
            isFavorite
              ? 'border-amber-300 text-amber-300'
              : 'border-white/15 text-slate-400 hover:text-amber-200 hover:border-amber-300/60'
          }`}
        >
          <Star className={`w-3 h-3 ${isFavorite ? 'fill-amber-300' : ''}`} />
        </button>

        <span
          className={`px-1 py-0.5 bg-[#070B14]/90 border border-white/15 text-[8px] font-mono font-black leading-none ${
            char.isLimited && char.rarity !== 'SECRET' ? 'text-teal-300' : rc.text
          }`}
        >
          {char.rarity === 'SECRET' ? 'SEC' : char.isLimited ? 'LTD' : char.rarity}
        </span>

        {formDef && (
          <span className="px-1 py-0.5 bg-amber-400 text-[#090B14] text-[7.5px] font-mono font-black leading-none">
            {formDef.badgeLabel}
          </span>
        )}
      </div>

      {/* Full-Body Pixel Art Sprite Centerpiece */}
      <div className="absolute inset-0 flex items-center justify-center pt-3 pb-7 px-2">
        <PixelSprite
          character={char}
          mode="FULL_BODY"
          anim="IDLE"
          size={spriteSize}
          formMode={formMode}
          customImageUrl={prog?.customFullBodyImage}
          className={`transition-transform duration-150 group-hover:scale-105 ${
            !owned ? 'grayscale contrast-75 opacity-65' : ''
          }`}
        />
      </div>

      {/* Locked overlay pill */}
      {!owned && (
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-center z-20 pointer-events-none">
          <span className="px-1.5 py-0.5 bg-[#070B14]/90 border border-white/25 text-[8.5px] font-mono font-bold text-slate-200 inline-flex items-center gap-1">
            <Lock className="w-2.5 h-2.5" />
            {locked ? 'LOCKED' : 'UNOWNED'}
          </span>
        </div>
      )}

      {/* Bottom Scrim: LV (left) + Name (right) */}
      <div className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-[#050811] via-[#070C18]/92 to-transparent pt-5 pb-1.5 px-1.5 flex items-end justify-between gap-1">
        <div className="leading-none shrink-0">
          <span className="block text-[7px] font-mono text-cyan-300/90 leading-none">LV</span>
          <span className="text-[13px] sm:text-[15px] font-mono font-black tabular-nums text-white leading-none drop-shadow-[0_1px_0_#000]">
            {owned ? prog.level : '--'}
          </span>
        </div>
        <div className="min-w-0 text-right">
          <div className="text-[9.5px] sm:text-[10.5px] font-bold text-[#F1EDE4] truncate leading-tight drop-shadow-[0_1px_0_#000]">
            {getDisplayRiderName(char, formMode)}
          </div>
          <div className="text-[7.5px] font-mono text-slate-400 truncate leading-none">
            {char.role}
          </div>
        </div>
      </div>

      {/* Active gold corner marker */}
      {isSelected && (
        <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#FDE68A] z-30" />
      )}
    </div>
  );
};
