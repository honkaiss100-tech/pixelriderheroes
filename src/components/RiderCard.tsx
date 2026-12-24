import React from 'react';
import { Lock, Star } from 'lucide-react';
import { CharacterDefinition, HeroProgress, RiderFormMode } from '../types/game';
import { getDisplayRiderName, getRiderFormDef } from '../data/riderForms';
import { isCharLocked } from '../data/contentLocks';
import { getRiderAccentColors } from '../data/riderVisualRegistry';
import { RiderDisplayArt } from './RiderDisplayArt';
import { ElementIcon } from './ElementBadge';
import { RoleIcon } from './RoleBadge';

export interface RiderCardProps {
  char: CharacterDefinition;
  prog: HeroProgress;
  isSelected?: boolean;
  isFavorite: boolean;
  onSelect: () => void;
  onOpenDetail?: () => void;
  onToggleFavorite: (e: React.MouseEvent) => void;
  spriteSize?: number;
}

const RARITY_ACCENT_HEX: Record<CharacterDefinition['rarity'], string> = {
  SECRET: '#DB2777',
  UR: '#D97706',
  SSR: '#EA580C',
  SR: '#7C3AED',
  R: '#18A6C4',
};

const RARITY_BADGE_TEXT: Record<CharacterDefinition['rarity'], string> = {
  SECRET: 'SEC',
  UR: 'UR',
  SSR: 'SSR',
  SR: 'SR',
  R: 'R',
};

/**
 * Neo Pixel 2:3 Vertical Rider Collection Card (CZN-inspired):
 * - Light neutral off-white card surface (#FAFBFC) with subtle Rider accent tint
 * - Tall unstretched full-body art (via RiderDisplayArt fallback chain)
 * - Clean left micro-rail: Element icon, Role icon, Crest rank
 * - Restrained bottom-edge rarity accent + contrast scrim showing LV and Name
 * - Owned = full color; Locked/unowned = subtle dark overlay + lock icon
 */
export const RiderCard: React.FC<RiderCardProps> = ({
  char,
  prog,
  isSelected = false,
  isFavorite,
  onSelect,
  onOpenDetail,
  onToggleFavorite,
  spriteSize = 112,
}) => {
  const locked = isCharLocked(char.id);
  const owned = Boolean(prog?.unlocked) && !locked;
  const formMode: RiderFormMode = prog?.formUnlocked && prog?.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
  const formDef = formMode === 'FINAL' ? getRiderFormDef(char.id) : null;
  const accent = getRiderAccentColors(char, formMode);
  const rarityHex = RARITY_ACCENT_HEX[char.rarity];
  const awakenText = String(prog?.awakening ?? 0).padStart(2, '0');

  const handleClick = () => {
    if (onOpenDetail) onOpenDetail();
    else onSelect();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick();
        }
      }}
      className={`group relative aspect-[2/3] w-full min-w-0 overflow-hidden bg-[#FAFBFC] border transition-all duration-150 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18A6C4] ${
        isSelected
          ? 'border-[#252C36] ring-2 ring-[#18A6C4]/70 -translate-y-0.5 z-10'
          : 'border-[#CBD5E1] hover:border-[#252C36] hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(37,44,54,0.14)]'
      }`}
    >
      {/* Subtle diagonal geometric Rider-tech backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `linear-gradient(155deg, #FAFBFC 0%, #F1F5F9 48%, ${accent.primary}20 100%)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 top-8 w-20 h-32 rotate-[18deg] opacity-[0.12]"
        style={{ backgroundColor: accent.primary }}
      />

      {/* Full-Body Display Art (graceful fallback to unstretched sprite / silhouette) */}
      <div className="relative z-10 w-full h-full pt-2 pb-10 px-1.5 flex items-end justify-center">
        <RiderDisplayArt
          character={char}
          formMode={formMode}
          progress={prog}
          variant="card"
          fallbackSpriteSize={spriteSize}
          loading="lazy"
          grayscale={!owned}
          imgClassName="group-hover:scale-[1.03]"
        />
      </div>

      {/* Left Vertical Micro-Icon Rail (Element / Role / Crest) */}
      <div className="absolute top-1.5 left-1.5 z-20 flex flex-col items-center gap-1">
        <span
          className="w-5 h-5 bg-[#252C36]/85 border border-white/25 flex items-center justify-center"
          title={char.element}
        >
          <ElementIcon element={char.element} size={13} glow={false} />
        </span>
        <span
          className="w-5 h-5 bg-[#FAFBFC]/92 border border-[#CBD5E1] flex items-center justify-center"
          title={char.role}
        >
          <RoleIcon role={char.role} size={13} glow={false} />
        </span>
        {(prog?.awakening ?? 0) > 0 && (
          <span
            className="w-5 h-4 bg-[#252C36]/88 text-white text-[8px] font-mono font-bold tabular-nums flex items-center justify-center leading-none"
            title={`Crest C${prog.awakening}`}
          >
            {awakenText}
          </span>
        )}
      </div>

      {/* Top-Right: Favorite star + optional Form label */}
      <div className="absolute top-1.5 right-1.5 z-20 flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(e);
          }}
          aria-label={isFavorite ? 'Remove favorite' : 'Add favorite'}
          className={`w-6 h-6 border flex items-center justify-center cursor-pointer transition-colors ${
            isFavorite
              ? 'bg-[#252C36] border-[#F28A35] text-[#F28A35]'
              : 'bg-[#FAFBFC]/85 border-[#CBD5E1] text-[#748697] hover:text-[#F28A35] hover:border-[#F28A35]'
          }`}
        >
          <Star className={`w-3 h-3 ${isFavorite ? 'fill-[#F28A35]' : ''}`} />
        </button>

        {formDef && (
          <span className="px-1 py-0.5 bg-[#F28A35] text-white text-[7.5px] font-mono font-bold leading-none">
            {formDef.badgeLabel}
          </span>
        )}
      </div>

      {/* Subtle dark overlay + Lock icon for unowned/locked Riders */}
      {!owned && (
        <div className="pointer-events-none absolute inset-0 z-20 bg-[#1B222C]/45 flex items-center justify-center">
          <span className="w-8 h-8 bg-[#252C36]/90 border border-white/30 text-white flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </span>
        </div>
      )}

      {/* Bottom Scrim: LV (left) + Rider Name & Rarity (right) */}
      <div
        className="absolute inset-x-0 bottom-0 z-30 pt-7 pb-1.5 px-2 flex items-end justify-between gap-1"
        style={{
          background:
            'linear-gradient(180deg, rgba(25,32,42,0) 0%, rgba(25,32,42,0.72) 55%, rgba(25,32,42,0.92) 100%)',
        }}
      >
        <div className="leading-none shrink-0">
          <span className="block text-[7.5px] font-mono text-white/75 leading-none tracking-wider">
            LV
          </span>
          <span className="font-display text-[13px] sm:text-[14px] font-bold tabular-nums text-white leading-tight">
            {owned ? String(prog.level).padStart(2, '0') : '--'}
          </span>
        </div>
        <div className="min-w-0 text-right">
          <div className="text-[10.5px] sm:text-[11px] font-bold text-white truncate leading-tight">
            {getDisplayRiderName(char, formMode)}
          </div>
          <div className="text-[8px] font-mono font-bold text-white/75 leading-none mt-0.5 tracking-wider">
            {RARITY_BADGE_TEXT[char.rarity]}
          </div>
        </div>
      </div>

      {/* Restrained bottom-edge rarity accent stripe */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[3px] z-40"
        style={{ backgroundColor: rarityHex }}
      />
    </div>
  );
};
