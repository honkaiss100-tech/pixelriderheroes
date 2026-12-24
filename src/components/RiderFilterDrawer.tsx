import React, { useEffect, useRef } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { Rarity, RiderRole } from '../types/game';
import { NeoEraFilter } from '../data/riderVisualRegistry';
import { OwnershipFilter } from '../styles/rpgTokens';
import { RIDER_ROLES } from './RoleBadge';
import { soundFx } from '../utils/soundFx';

export interface RiderFilterDrawerProps {
  open: boolean;
  onClose: () => void;
  eraFilter: NeoEraFilter;
  onEraChange: (value: NeoEraFilter) => void;
  roleFilter: 'ALL' | RiderRole;
  onRoleChange: (value: 'ALL' | RiderRole) => void;
  rarityFilter: 'ALL' | Rarity;
  onRarityChange: (value: 'ALL' | Rarity) => void;
  ownershipFilter: OwnershipFilter;
  onOwnershipChange: (value: OwnershipFilter) => void;
  onReset: () => void;
  hasActiveFilter: boolean;
  totalMatched: number;
}

const ERA_OPTIONS: Array<{ id: NeoEraFilter; label: string }> = [
  { id: 'ALL', label: 'ALL' },
  { id: 'HEISEI', label: 'HEISEI' },
  { id: 'REIWA', label: 'REIWA' },
  { id: 'EVENT', label: 'EVENT' },
  { id: 'SECRET', label: 'SECRET' },
];

const RARITY_OPTIONS: Array<'ALL' | Rarity> = ['ALL', 'SECRET', 'UR', 'SSR', 'SR', 'R'];

const OWNERSHIP_OPTIONS: Array<{ id: OwnershipFilter; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'OWNED', label: 'Owned' },
  { id: 'UNOWNED', label: 'Locked' },
  { id: 'FAVORITES', label: 'Favorites' },
];

/**
 * Compact Neo Pixel Filter Popover / Drawer for the Rider Collection.
 * Provides Era, Role, Rarity, and Ownership filtering without cluttering the gallery grid.
 */
export const RiderFilterDrawer: React.FC<RiderFilterDrawerProps> = ({
  open,
  onClose,
  eraFilter,
  onEraChange,
  roleFilter,
  onRoleChange,
  rarityFilter,
  onRarityChange,
  ownershipFilter,
  onOwnershipChange,
  onReset,
  hasActiveFilter,
  totalMatched,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const btnCls = (active: boolean) =>
    `min-h-[34px] px-2.5 text-[11px] font-mono font-bold border transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[#252C36] text-white border-[#252C36]'
        : 'bg-white text-[#252C36] border-[#CBD5E1] hover:border-[#18A6C4]'
    }`;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Filter Riders"
      className="absolute right-0 top-[calc(100%+6px)] z-50 w-[min(92vw,360px)] bg-[#FAFBFC] border border-[#CBD5E1] shadow-[0_14px_36px_rgba(37,44,54,0.2)] p-3 space-y-3"
    >
      <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
        <div>
          <h3 className="text-xs font-display font-bold text-[#252C36] tracking-wide">
            FILTER RIDERS
          </h3>
          <p className="text-[10.5px] text-[#748697] font-mono tabular-nums">
            {totalMatched} matching
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {hasActiveFilter && (
            <button
              type="button"
              onClick={onReset}
              className="min-h-[30px] px-2 text-[10.5px] font-mono font-bold text-[#252C36] border border-[#CBD5E1] hover:border-[#252C36] bg-white inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              onClose();
            }}
            aria-label="Close filter panel"
            className="w-8 h-8 flex items-center justify-center border border-[#CBD5E1] hover:border-[#252C36] text-[#252C36] bg-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Era */}
      <div className="space-y-1">
        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#748697]">
          Era
        </div>
        <div className="flex flex-wrap gap-1">
          {ERA_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                soundFx.tap();
                onEraChange(opt.id);
              }}
              className={btnCls(eraFilter === opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Role */}
      <div className="space-y-1">
        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#748697]">
          Role
        </div>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              onRoleChange('ALL');
            }}
            className={btnCls(roleFilter === 'ALL')}
          >
            ALL
          </button>
          {RIDER_ROLES.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => {
                soundFx.tap();
                onRoleChange(roleFilter === role ? 'ALL' : role);
              }}
              className={btnCls(roleFilter === role)}
            >
              {role.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Rarity */}
      <div className="space-y-1">
        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#748697]">
          Rarity
        </div>
        <div className="flex flex-wrap gap-1">
          {RARITY_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                soundFx.tap();
                onRarityChange(r);
              }}
              className={btnCls(rarityFilter === r)}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Ownership */}
      <div className="space-y-1">
        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#748697]">
          Status
        </div>
        <div className="flex flex-wrap gap-1">
          {OWNERSHIP_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                soundFx.tap();
                onOwnershipChange(opt.id);
              }}
              className={btnCls(ownershipFilter === opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
