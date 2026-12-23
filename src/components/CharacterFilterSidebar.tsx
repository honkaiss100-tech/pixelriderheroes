import React from 'react';
import { ElementType } from '../types/game';
import { ELEMENTS, ELEMENT_META } from '../utils/elementSystem';
import { ElementIcon } from './ElementBadge';
import { soundFx } from '../utils/soundFx';

export interface CharacterFilterSidebarProps {
  selectedElement: 'ALL' | ElementType;
  onSelectElement: (element: 'ALL' | ElementType) => void;
  countsByElement?: Partial<Record<ElementType, number>>;
}

/**
 * CZN-inspired Vertical Elemental Filter Sidebar:
 * Stacked ALL button + 8 iconic elemental icon buttons on the left rail.
 */
export const CharacterFilterSidebar: React.FC<CharacterFilterSidebarProps> = ({
  selectedElement,
  onSelectElement,
  countsByElement,
}) => {
  return (
    <aside
      aria-label="Filter by Element"
      className="w-[46px] sm:w-[54px] shrink-0 bg-[#080C18]/95 border-2 border-[#1E2942] p-1 flex flex-col items-center gap-1 overflow-y-auto no-scrollbar"
    >
      <button
        type="button"
        onClick={() => {
          soundFx.tap();
          onSelectElement('ALL');
        }}
        title="All Elements"
        className={`w-full min-h-[34px] sm:min-h-[38px] text-[9.5px] font-mono font-black border transition-colors cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
          selectedElement === 'ALL'
            ? 'bg-[#FDE68A] text-[#090B14] border-white shadow-[0_0_10px_rgba(253,230,138,0.35)]'
            : 'bg-[#12192E] text-slate-300 border-[#263352] hover:border-cyan-400/60 hover:text-white'
        }`}
      >
        ALL
      </button>

      {ELEMENTS.map((el) => {
        const meta = ELEMENT_META[el];
        const active = selectedElement === el;
        const count = countsByElement?.[el];
        return (
          <button
            key={el}
            type="button"
            onClick={() => {
              soundFx.tap();
              onSelectElement(active ? 'ALL' : el);
            }}
            title={`${meta.labelEn}${typeof count === 'number' ? ` (${count})` : ''}`}
            aria-label={`Filter ${meta.labelEn}`}
            aria-pressed={active}
            className={`relative w-full min-h-[34px] sm:min-h-[38px] border transition-all cursor-pointer flex flex-col items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              active
                ? `${meta.bgClass} ${meta.borderClass} ${meta.textClass} shadow-[0_0_10px_rgba(34,211,238,0.28)] scale-[1.03]`
                : 'bg-[#0F1528] text-slate-400 border-[#22304D] hover:border-cyan-400/50 hover:bg-[#17203A]'
            }`}
          >
            <ElementIcon element={el} size={18} glow={active} />
            {typeof count === 'number' && (
              <span className="text-[7px] font-mono leading-none mt-0.5 text-slate-400">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </aside>
  );
};
