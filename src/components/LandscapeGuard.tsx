import React, { useEffect, useState } from 'react';
import { Maximize2, RotateCw, Smartphone } from 'lucide-react';

interface LandscapeGuardProps {
  children: React.ReactNode;
}

interface ViewportInfo {
  width: number;
  height: number;
  isTouch: boolean;
}

function readViewport(): ViewportInfo {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720, isTouch: false };
  }
  const width = window.visualViewport?.width ?? window.innerWidth;
  const height = window.visualViewport?.height ?? window.innerHeight;
  const isTouch =
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0;
  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
    isTouch,
  };
}

async function tryLockLandscapeOrientation(requestFullscreenIfAllowed = false): Promise<void> {
  if (typeof document === 'undefined') return;
  try {
    const el = document.documentElement;
    if (requestFullscreenIfAllowed && !document.fullscreenElement && el.requestFullscreen) {
      await el.requestFullscreen();
    }
  } catch {
    // Fullscreen can be blocked when not triggered by user gesture
  }
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (o: 'landscape' | 'landscape-primary' | 'landscape-secondary') => Promise<void>;
    };
    if (orientation?.lock) {
      await orientation.lock('landscape');
    }
  } catch {
    // Safari / desktop browsers disallow orientation.lock outside fullscreen/PWA; UI guard handles portrait fallback
  }
}

/**
 * Mandatory Landscape-Only Guard:
 * - Blocks all portrait viewports (height > width) across phones, tablets, and desktops
 *   without rendering battle or gameplay UI beneath the rotate screen.
 * - Renders gameplay natively at 1:1 viewport scale using genuine responsive layouts
 *   (no whole-page CSS transform scaling).
 */
export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({ children }) => {
  const [vp, setVp] = useState<ViewportInfo>(readViewport);

  useEffect(() => {
    const sync = () => setVp(readViewport());
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    window.visualViewport?.addEventListener('resize', sync);
    screen.orientation?.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      window.visualViewport?.removeEventListener('resize', sync);
      screen.orientation?.removeEventListener?.('change', sync);
    };
  }, []);

  // Attempt Screen Orientation API landscape lock on mount (standalone PWAs / supported Android Chrome)
  // and on first user interaction when entering fullscreen isn't required.
  useEffect(() => {
    void tryLockLandscapeOrientation(false);
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        void tryLockLandscapeOrientation(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Strict Landscape-Only: block every viewport where height exceeds width
  const isPortraitBlocked = vp.height > vp.width;

  const handleRequestLandscapeFullscreen = async () => {
    await tryLockLandscapeOrientation(true);
    setVp(readViewport());
  };

  if (isPortraitBlocked) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="landscape-required-heading"
        className="fixed inset-0 z-[120] bg-[#070910] text-[#F1EDE4] flex flex-col items-center justify-center p-5 pt-safe pb-safe pl-safe pr-safe text-center select-none overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(216,255,0,0.22), rgba(56,189,248,0.12) 45%, transparent 72%)',
          }}
        />
        <div className="relative z-10 w-full max-w-sm bg-[#0F1322]/95 pixel-frame-gold p-5 sm:p-6 space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
          <div className="relative w-20 h-20 mx-auto flex items-center justify-center bg-[#181E36] border-2 border-[#D8FF00]/70">
            <Smartphone className="w-10 h-10 text-[#D8FF00] -rotate-90 transition-transform duration-700" />
            <RotateCw className="w-5 h-5 text-cyan-300 absolute -top-2 -right-2 bg-[#090B14] border border-cyan-400 p-0.5 animate-spin" />
          </div>
          <div className="space-y-2">
            <div className="inline-block px-2.5 py-0.5 bg-[#D8FF00]/15 border border-[#D8FF00]/60 text-[10px] font-mono font-bold tracking-widest text-[#D8FF00] uppercase">
              LANDSCAPE ORIENTATION ONLY
            </div>
            <h1
              id="landscape-required-heading"
              className="text-lg font-bold text-white leading-snug"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              กรุณาหมุนหน้าจอเป็นแนวนอน
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Pixel Rider Heroes ออกแบบมาสำหรับเล่นในแนวนอนเท่านั้น เพื่อแสดงสนามรบ ตัวละคร การ์ดทีม และปุ่มควบคุมได้ครบถ้วนโดยไม่ซ้อนทับกัน
            </p>
          </div>
          <button
            type="button"
            onClick={handleRequestLandscapeFullscreen}
            className="w-full min-h-[44px] px-4 py-2 bg-gradient-to-r from-[#D8FF00] to-amber-300 hover:brightness-105 text-[#090B14] text-xs font-bold pixel-btn inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4 shrink-0" />
            <span>เปิดเต็มจอแนวนอน (Fullscreen)</span>
          </button>
          <p className="text-[10px] font-mono text-slate-400">
            {vp.isTouch
              ? '* หากใช้ iPhone / iPad กรุณาปิด Portrait Orientation Lock แล้วหมุนเครื่องเป็นแนวนอน เกมจะทำงานต่อให้อัตโนมัติ'
              : '* กรุณาขยายความกว้างหน้าต่างให้มากกว่าความสูงเพื่อเข้าสู่โหมดแนวนอน'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      id="landscape-stage"
      className="relative w-full h-[100dvh] overflow-hidden bg-[#090B10]"
    >
      {children}
    </div>
  );
};
