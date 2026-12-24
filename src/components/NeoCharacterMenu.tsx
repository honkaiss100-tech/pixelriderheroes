import React, { useEffect, useRef, useState } from 'react';
import {
  Backpack,
  BookOpen,
  Compass,
  Home,
  Menu,
  Shield,
  Sparkles,
  Store,
  Users,
  X,
} from 'lucide-react';
export type GamePanel = 'HOME' | 'BATTLE' | 'MODES' | 'HEROES' | 'TEAM' | 'INVENTORY' | 'SUMMON' | 'SHOP' | 'CODEX';
import { soundFx } from '../utils/soundFx';

export interface NeoCharacterMenuProps {
  onNavigatePanel?: (panel: GamePanel) => void;
  disabled?: boolean;
}

const MENU_LINKS: Array<{
  id: GamePanel;
  label: string;
  subTh: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'HOME', label: 'Command Center', subTh: 'หน้าหลัก', icon: Home },
  { id: 'TEAM', label: 'Team Formation', subTh: 'จัดทีม 4 ไรเดอร์', icon: Users },
  { id: 'MODES', label: 'Game Modes', subTh: 'ด่าน & โหมดพิเศษ', icon: Compass },
  { id: 'INVENTORY', label: 'Rider Armory', subTh: 'คลังอุปกรณ์ & หลอม', icon: Backpack },
  { id: 'SUMMON', label: 'Summon', subTh: 'อัญเชิญไรเดอร์', icon: Sparkles },
  { id: 'SHOP', label: 'Shop', subTh: 'ร้านค้า', icon: Store },
  { id: 'CODEX', label: 'Rider Codex', subTh: 'สารานุกรม', icon: BookOpen },
  { id: 'HEROES', label: 'Riders', subTh: 'คอลเลกชัน', icon: Shield },
];

/**
 * Compact Neo Pixel top-bar navigation menu dropdown (light theme).
 */
export const NeoCharacterMenu: React.FC<NeoCharacterMenuProps> = ({
  onNavigatePanel,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!onNavigatePanel) return null;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          soundFx.tap();
          setOpen((v) => !v);
        }}
        aria-label="Open navigation menu"
        aria-expanded={open}
        title="Menu"
        className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-[#FAFBFC] hover:bg-white text-[#252C36] border border-[#CBD5E1] hover:border-[#252C36] transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18A6C4]"
      >
        {open ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+6px)] z-50 w-56 bg-[#FAFBFC] border border-[#CBD5E1] shadow-[0_12px_32px_rgba(37,44,54,0.18)] py-1"
        >
          <div className="px-3 py-1.5 border-b border-[#E2E8F0] text-[10px] font-display tracking-wider text-[#748697] uppercase">
            Navigation
          </div>
          {MENU_LINKS.map((item) => {
            const Icon = item.icon;
            const isCurrent = item.id === 'HEROES';
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  soundFx.tap();
                  setOpen(false);
                  if (!isCurrent) onNavigatePanel(item.id);
                }}
                className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-[#252C36] text-white'
                    : 'text-[#252C36] hover:bg-[#E9EDF1]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isCurrent ? 'text-[#18A6C4]' : 'text-[#748697]'}`} />
                <div className="min-w-0">
                  <div className="text-xs font-bold leading-tight">{item.label}</div>
                  <div className={`text-[10px] leading-tight ${isCurrent ? 'text-slate-300' : 'text-[#748697]'}`}>
                    {item.subTh}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
