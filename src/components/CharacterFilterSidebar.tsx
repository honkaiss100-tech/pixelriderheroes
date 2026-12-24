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
 * CZN-inspired Neo Pixel Vertical Element Filter Rail:
 * Clean light cool-gray rail with stacked ALL button + 8 element color tiles.
 */
export const CharacterFilterSidebar: React.FC<CharacterFilterSidebarProps> = ({
  selectedElement,
  onSelectElement,
  countsByElement,
}) => {
  return (
    <aside
      aria-label="Filter by Element"
      className="w-[48px] sm:w-[56px] shrink-0 bg-[#E9EDF1] border-r border-[#CBD5E1] py-2 px-1 sm:px-1.5 flex flex-col items-center gap-1.5 overflow-y-auto no-scrollbar"
    >
      <button
        type="button"
        onClick={() => {
          soundFx.tap();
          onSelectElement('ALL');
        }}
        title="All Elements"
        aria-pressed={selectedElement === 'ALL'}
        className={`w-full min-h-[38px] sm:min-h-[42px] text-[10px] font-display font-bold border transition-colors cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18A6C4] ${
          selectedElement === 'ALL'
            ? 'bg-[#252C36] text-white border-[#252C36]'
            : 'bg-[#FAFBFC] text-[#252C36] border-[#CBD5E1] hover:border-[#252C36]'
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
            style={
              active
                ? { backgroundColor: meta.colorHex, borderColor: '#252C36' }
                : undefined
            }
            className={`relative w-full min-h-[38px] sm:min-h-[42px] border transition-transform duration-150 cursor-pointer flex flex-col items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18A6C4] ${
              active
                ? 'scale-[1.03] shadow-[0_2px_6px_rgba(37,44,54,0.2)]'
                : 'bg-[#FAFBFC] border-[#CBD5E1] hover:border-[#748697] hover:bg-white'
            }`}
          >
            <span
              className="w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center rounded-[2px]"
              style={{
                backgroundColor: active ? 'rgba(15,23,42,0.22)' : `${meta.colorHex}26`,
              }}
            >
              <ElementIcon element={el} size={18} glow={false} />
            </span>
          </button>
        );
      })}
    </aside>
  );
};
