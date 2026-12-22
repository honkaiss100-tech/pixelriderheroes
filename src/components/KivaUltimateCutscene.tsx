import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import {
  KIVA_ANIM_SPRITES,
  KIVA_BAT_EMBLEM,
  KivaAnimPose,
} from '../data/kivaAnimSprites';
import {
  KIVA_FINISHER_SPRITES,
  KivaFinisherPose,
} from '../data/kivaFinisherSprites';
import {
  BAT_H,
  BAT_W,
  CHAIN_H,
  CHAIN_W,
  FUESTLE_H,
  FUESTLE_W,
  getCatenaChainCanvas,
  getHellsGateLegBaseCanvas,
  getHellsGateWingPlateCanvas,
  getKivaBeltCanvas,
  getKivatCanvas,
  getLoadedKivaEmblems,
  getPixelBatCanvas,
  getWakeUpFuestleCanvas,
  KIVA_BELT_H,
  KIVA_BELT_W,
  KIVAT_H,
  KIVAT_W,
  LEG_BASE_H,
  LEG_BASE_W,
  loadKivaEmblemCanvases,
  WING_PLATE_H,
  WING_PLATE_W,
} from '../data/kivaRemasterAssets';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  PixelExplosionEffect,
  RiderCinemaPanelCanvas,
  UltimateTargetEnemy,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

// =====================================================================
// KAMEN RIDER KIVA — KIVA FORM
// DARKNESS MOON BREAK — GOTHIC PIXEL CINEMATIC REMASTER (12.0s / 10 Phases)
// =====================================================================

const KIVA_EMBLEM_FALLBACK = '/assets/emblems/09_kiva.png';

export const KIVA_ULTIMATE_DURATION_MS = 12000;

export function getKivaUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(KIVA_ULTIMATE_DURATION_MS * scale);
}

type KivaPhaseId =
  | 'AWAKENING'
  | 'KIVAT_WAKE_UP'
  | 'HELLS_GATE_RELEASE'
  | 'NIGHTFALL'
  | 'SIGNATURE_STANCE'
  | 'MOONLIGHT_ASCENSION'
  | 'DARKNESS_MOON_BREAK'
  | 'CURSED_IMPACT'
  | 'ROYAL_LANDING'
  | 'END_OF_NIGHT';

interface PhaseMeta {
  id: KivaPhaseId;
  index: number;
  startSec: number;
  endSec: number;
  label: string;
  subtitle: string;
}

const PHASE_TIMELINE: PhaseMeta[] = [
  { id: 'AWAKENING', index: 1, startSec: 0.0, endSec: 1.0, label: '01 · AWAKENING', subtitle: 'THE NIGHT AWAKENS' },
  { id: 'KIVAT_WAKE_UP', index: 2, startSec: 1.0, endSec: 2.2, label: '02 · KIVAT WAKE UP', subtitle: 'WAKE UP! · KIVAT BAT III' },
  { id: 'HELLS_GATE_RELEASE', index: 3, startSec: 2.2, endSec: 3.5, label: "03 · HELL'S GATE", subtitle: "CATENA UNSEALED · RIGHT LEG" },
  { id: 'NIGHTFALL', index: 4, startSec: 3.5, endSec: 4.5, label: '04 · NIGHTFALL', subtitle: 'CRIMSON FULL MOON RISES' },
  { id: 'SIGNATURE_STANCE', index: 5, startSec: 4.5, endSec: 5.5, label: '05 · SIGNATURE STANCE', subtitle: "HELL'S GATE OPEN" },
  { id: 'MOONLIGHT_ASCENSION', index: 6, startSec: 5.5, endSec: 7.0, label: '06 · ASCENSION', subtitle: 'INTO THE BLOOD MOON' },
  { id: 'DARKNESS_MOON_BREAK', index: 7, startSec: 7.0, endSec: 8.5, label: '07 · DARKNESS MOON BREAK', subtitle: 'DARKNESS MOON BREAK!' },
  { id: 'CURSED_IMPACT', index: 8, startSec: 8.5, endSec: 9.3, label: '08 · CURSED IMPACT', subtitle: 'EMBLEM STRIKE!' },
  { id: 'ROYAL_LANDING', index: 9, startSec: 9.3, endSec: 10.5, label: '09 · ROYAL LANDING', subtitle: 'MARK OF THE VAMPIRE' },
  { id: 'END_OF_NIGHT', index: 10, startSec: 10.5, endSec: 12.0, label: '10 · END OF NIGHT', subtitle: 'SEAL RESTORED' },
];

function getActivePhase(sec: number): PhaseMeta {
  for (let i = PHASE_TIMELINE.length - 1; i >= 0; i--) {
    if (sec >= PHASE_TIMELINE[i].startSec) return PHASE_TIMELINE[i];
  }
  return PHASE_TIMELINE[0];
}

// =====================================================================
// Deterministic Math & Easing Helpers
// =====================================================================
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const seg = (sec: number, start: number, end: number) =>
  end <= start ? 1 : clamp((sec - start) / (end - start));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInCubic = (t: number) => t * t * t;
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

// =====================================================================
// Deterministic PixelFX Layout Constants (zero Math.random per frame)
// =====================================================================
const IMPACT_SHARDS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * Math.PI * 2) / 16 + ((i % 3) - 1) * 0.14;
  const speed = 0.72 + ((i * 7) % 5) * 0.14;
  return {
    id: i,
    dx: Math.cos(angle),
    dy: Math.sin(angle),
    speed,
    w: i % 3 === 0 ? 10 : i % 2 === 0 ? 8 : 6,
    h: i % 4 === 0 ? 6 : 4,
    color: i % 4 === 0 ? '#FDE047' : i % 3 === 0 ? '#E2E8F0' : i % 2 === 0 ? '#EF4444' : '#7F1D1D',
  };
});

const CHAIN_SPARKS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i * Math.PI * 2) / 12 + (i % 2) * 0.18;
  return {
    id: i,
    dx: Math.cos(angle),
    dy: Math.sin(angle),
    dist: 0.7 + ((i * 5) % 4) * 0.18,
    size: i % 3 === 0 ? 6 : 4,
    color: i % 3 === 0 ? '#FEF08A' : i % 2 === 0 ? '#F8FAFC' : '#EF4444',
  };
});

const SKY_BATS = [
  { id: 0, startX: 8, baseY: 22, speed: 18, scale: 1.5, phase: 0 },
  { id: 1, startX: 16, baseY: 31, speed: 22, scale: 1.1, phase: 2 },
  { id: 2, startX: 74, baseY: 18, speed: -16, scale: 1.6, phase: 1 },
  { id: 3, startX: 82, baseY: 28, speed: -21, scale: 1.2, phase: 3 },
  { id: 4, startX: 30, baseY: 14, speed: 14, scale: 1.0, phase: 1 },
  { id: 5, startX: 60, baseY: 38, speed: -19, scale: 1.3, phase: 0 },
  { id: 6, startX: 44, baseY: 26, speed: 24, scale: 1.4, phase: 2 },
  { id: 7, startX: 90, baseY: 36, speed: -15, scale: 1.15, phase: 3 },
];

const PIXEL_CLOUDS = [
  { id: 0, x: 4, y: 12, w: 180, h: 24, speed: 5.5, color: '#28111B', lip: '#4C1D2E' },
  { id: 1, x: 38, y: 8, w: 220, h: 28, speed: 4.0, color: '#1F0C16', lip: '#3D1525' },
  { id: 2, x: 70, y: 20, w: 190, h: 22, speed: 7.0, color: '#2D1220', lip: '#5C1E33' },
  { id: 3, x: 18, y: 34, w: 240, h: 26, speed: 6.2, color: '#1A0A12', lip: '#381220' },
  { id: 4, x: 58, y: 42, w: 210, h: 20, speed: 8.5, color: '#260E1A', lip: '#4A192A' },
];

const GOTHIC_SPIRES = [
  { x: 4, w: 46, h: 128, peakH: 52 },
  { x: 12, w: 32, h: 88, peakH: 34 },
  { x: 24, w: 58, h: 102, peakH: 26 },
  { x: 68, w: 52, h: 98, peakH: 30 },
  { x: 80, w: 36, h: 136, peakH: 56 },
  { x: 90, w: 48, h: 92, peakH: 28 },
];

const MOON_CRATERS = [
  { cx: 34, cy: 36, rx: 14, ry: 12 },
  { cx: 64, cy: 28, rx: 10, ry: 9 },
  { cx: 70, cy: 62, rx: 15, ry: 13 },
  { cx: 28, cy: 66, rx: 11, ry: 10 },
  { cx: 52, cy: 76, rx: 12, ry: 8 },
];

const DUST_MIST = [
  { id: 0, x: 0, w: 240, h: 22, speed: 12, y: 12 },
  { id: 1, x: 35, w: 280, h: 26, speed: -9, y: 20 },
  { id: 2, x: 70, w: 220, h: 20, speed: 15, y: 8 },
  { id: 3, x: 18, w: 300, h: 18, speed: 10, y: 26 },
];

// =====================================================================
// Nearest-neighbor Offscreen Pixel Sprite Caches
// =====================================================================
const finisherPoseCache = new Map<KivaFinisherPose, HTMLCanvasElement>();
const animPoseCache = new Map<KivaAnimPose, HTMLCanvasElement>();
let batEmblemPixelCache: HTMLCanvasElement | null = null;

function rasterizeMatrix(matrix: string[][], w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cvs = document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const ctx = cvs.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const hex = matrix[r]?.[c];
      if (!hex) continue;
      ctx.fillStyle = hex;
      ctx.fillRect(c, r, 1, 1);
    }
  }
  return cvs;
}

function getFinisherSpriteCanvas(pose: KivaFinisherPose): HTMLCanvasElement | null {
  const cached = finisherPoseCache.get(pose);
  if (cached) return cached;
  const frame = KIVA_FINISHER_SPRITES[pose];
  if (!frame) return null;
  const cvs = rasterizeMatrix(frame.matrix, frame.width, frame.height);
  if (cvs) finisherPoseCache.set(pose, cvs);
  return cvs;
}

function getAnimSpriteCanvas(pose: KivaAnimPose): HTMLCanvasElement | null {
  const cached = animPoseCache.get(pose);
  if (cached) return cached;
  const frame = KIVA_ANIM_SPRITES[pose];
  if (!frame) return null;
  const cvs = rasterizeMatrix(frame.matrix, frame.width, frame.height);
  if (cvs) animPoseCache.set(pose, cvs);
  return cvs;
}

function getBatEmblemMatrixCanvas(): HTMLCanvasElement | null {
  if (batEmblemPixelCache) return batEmblemPixelCache;
  batEmblemPixelCache = rasterizeMatrix(KIVA_BAT_EMBLEM, KIVA_BAT_EMBLEM[0].length, KIVA_BAT_EMBLEM.length);
  return batEmblemPixelCache;
}

const CanvasBlit: React.FC<{
  source: HTMLCanvasElement | null;
  nativeW: number;
  nativeH: number;
  displayW: number;
  displayH: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({ source, nativeW, nativeH, displayW, displayH, className = '', style }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cvs = ref.current;
    if (!cvs || !source) return;
    cvs.width = nativeW;
    cvs.height = nativeH;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, nativeW, nativeH);
    ctx.drawImage(source, 0, 0, nativeW, nativeH);
  }, [source, nativeW, nativeH]);

  return (
    <canvas
      ref={ref}
      width={nativeW}
      height={nativeH}
      className={className}
      style={{
        width: `${Math.round(displayW)}px`,
        height: `${Math.round(displayH)}px`,
        imageRendering: 'pixelated',
        ...style,
      }}
    />
  );
};

// Crisp Kiva Sprite (either Finisher pose or Anim pose) scaled cleanly off 64px base grid
const KivaPoseSprite: React.FC<{
  kind: 'FINISHER' | 'ANIM';
  pose: string;
  heightPx: number;
  silhouette?: boolean;
  style?: React.CSSProperties;
}> = ({ kind, pose, heightPx, silhouette = false, style }) => {
  const src =
    kind === 'FINISHER'
      ? getFinisherSpriteCanvas(pose as KivaFinisherPose)
      : getAnimSpriteCanvas(pose as KivaAnimPose);
  const frame =
    kind === 'FINISHER'
      ? KIVA_FINISHER_SPRITES[pose as KivaFinisherPose]
      : KIVA_ANIM_SPRITES[pose as KivaAnimPose];
  const natW = frame?.width ?? 48;
  const natH = frame?.height ?? 64;
  const scale = heightPx / 64;

  return (
    <CanvasBlit
      source={src}
      nativeW={natW}
      nativeH={natH}
      displayW={Math.max(20, natW * scale)}
      displayH={Math.max(20, natH * scale)}
      style={{
        filter: silhouette ? 'brightness(0.06) drop-shadow(0 0 0 #090509)' : undefined,
        ...style,
      }}
    />
  );
};

// Subtle Gothic Pixel Corner Bat-Wing Ornament (pure pixel blocks, crisp geometry)
const GothicCornerBracket: React.FC<{ flipX?: boolean; flipY?: boolean }> = ({
  flipX = false,
  flipY = false,
}) => (
  <div
    className="pointer-events-none flex flex-col"
    style={{
      transform: `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})`,
    }}
  >
    <div className="flex items-start">
      <div className="w-3 h-3 bg-amber-300 border border-black" />
      <div className="w-6 h-1.5 bg-red-600 border-y border-r border-black" />
      <div className="w-3 h-1 bg-amber-400" />
    </div>
    <div className="w-1.5 h-5 bg-red-600 border-x border-b border-black" />
    <div className="w-1 h-3 bg-amber-400" />
  </div>
);

export const KivaUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
  character,
  formMode = 'BASE',
  customImageUrl,
  skillName,
  speedMultiplier = 1,
  targetEnemies,
  showExplosionInCutscene = false,
  allowAudio = true,
  onComplete,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioMuted, setAudioMuted] = useState(
    () => !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001
  );
  const [emblemsReady, setEmblemsReady] = useState(() => {
    const loaded = getLoadedKivaEmblems();
    return Boolean(loaded.crimson && loaded.moonTint);
  });

  const completedRef = useRef(false);
  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;

  const cueFlagsRef = useRef<Set<string>>(new Set());
  const impactTriggeredRef = useRef(false);

  const timeScale = speedMultiplier >= 2 ? 1 / 0.62 : 1;
  const totalSec = KIVA_ULTIMATE_DURATION_MS / 1000;
  const isFinalForm = formMode === 'FINAL';

  const resolvedTargets: UltimateTargetEnemy[] = useMemo(
    () => (targetEnemies && targetEnemies.length > 0 ? targetEnemies.slice(0, 3) : [FALLBACK_CUTSCENE_ENEMY]),
    [targetEnemies]
  );

  const canPlayAudio = () =>
    allowAudio && !audioMutedRef.current && soundFx.getEffectiveVolume('ultimate') > 0.001;

  const cancelSpeech = () => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore speech cancellation failure
    }
  };

  const speakWakeUp = () => {
    if (!canPlayAudio()) return;
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance('Wake up!');
      u.rate = 0.96;
      u.pitch = 0.72;
      u.volume = Math.min(0.95, soundFx.getEffectiveVolume('ultimate'));
      synth.speak(u);
    } catch {
      // graceful fallback to synthesized Web Audio cues
    }
  };

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    cancelSpeech();
    soundFx.stopKivaAudio(120);
    onComplete();
  };

  // Preload all pixel caches & transparent alpha-keyed user emblem JPEG once
  useEffect(() => {
    getKivatCanvas('OPEN');
    getKivatCanvas('FLAP');
    getWakeUpFuestleCanvas();
    getKivaBeltCanvas();
    getHellsGateLegBaseCanvas();
    getHellsGateWingPlateCanvas('LEFT');
    getHellsGateWingPlateCanvas('RIGHT');
    getCatenaChainCanvas();
    getPixelBatCanvas(true);
    getPixelBatCanvas(false);
    getBatEmblemMatrixCanvas();
    (Object.keys(KIVA_FINISHER_SPRITES) as KivaFinisherPose[]).forEach((p) => getFinisherSpriteCanvas(p));
    (['IDLE', 'RUN', 'DODGE'] as KivaAnimPose[]).forEach((p) => getAnimSpriteCanvas(p));

    let alive = true;
    loadKivaEmblemCanvases().then((res) => {
      if (alive && (res.crimson || res.moonTint)) {
        setEmblemsReady(true);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  // Deterministic 60 FPS RAF cinematic clock + synchronized Gothic audio cues
  useEffect(() => {
    completedRef.current = false;
    cueFlagsRef.current = new Set();
    impactTriggeredRef.current = false;
    setElapsedSec(0);

    const startMs = performance.now();
    let rafId = 0;

    const triggerOnce = (key: string, fn: () => void) => {
      if (cueFlagsRef.current.has(key)) return;
      cueFlagsRef.current.add(key);
      fn();
    };

    const tick = (nowMs: number) => {
      if (completedRef.current) return;
      const virtualSec = ((nowMs - startMs) / 1000) * timeScale;
      const sec = Math.min(totalSec, Math.max(0, virtualSec));
      setElapsedSec(sec);

      // Phase-synchronized Web Audio SFX cues
      if (sec >= 0.02) {
        triggerOnce('nightfall', () => {
          if (canPlayAudio()) soundFx.kivaNightfallAmbient();
        });
      }
      if (sec >= 1.12) {
        triggerOnce('fuestle', () => {
          if (canPlayAudio()) soundFx.kivaFuestleWhistle();
        });
      }
      if (sec >= 1.48) {
        triggerOnce('wakeup', () => {
          if (canPlayAudio()) {
            soundFx.kivaWakeUpPulse();
            speakWakeUp();
          }
        });
      }
      if (sec >= 2.28) {
        triggerOnce('chains', () => {
          if (canPlayAudio()) soundFx.kivaChainsRelease();
        });
      }
      if (sec >= 2.75) {
        triggerOnce('hellsgate', () => {
          if (canPlayAudio()) soundFx.kivaHellsGateOpen();
        });
      }
      if (sec >= 5.58) {
        triggerOnce('ascend', () => {
          if (canPlayAudio()) soundFx.kivaMoonAscend();
        });
      }
      if (sec >= 7.04) {
        triggerOnce('title_sting', () => {
          if (canPlayAudio()) soundFx.kivaWakeUpPulse();
        });
      }
      if (sec >= 8.52 && !impactTriggeredRef.current) {
        impactTriggeredRef.current = true;
        if (canPlayAudio()) soundFx.kivaDarknessImpact();
      }
      if (sec >= 9.65 && showExplosionInCutscene) {
        triggerOnce('explosion', () => {
          if (canPlayAudio()) soundFx.kivaExplosion();
        });
      }
      if (sec >= 10.62) {
        triggerOnce('seal', () => {
          if (canPlayAudio()) soundFx.kivaSealClose();
        });
      }

      if (sec >= totalSec) {
        finishOnce();
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      cancelSpeech();
      soundFx.stopKivaAudio(120);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, timeScale, showExplosionInCutscene, allowAudio]);

  // Freeze frame (~100ms) right at impact (8.52–8.62s)
  const isImpactFreeze = elapsedSec >= 8.52 && elapsedSec < 8.62;
  const visualSec = isImpactFreeze ? 8.52 : elapsedSec;
  const phase = getActivePhase(elapsedSec);
  const fxStep = Math.floor(visualSec * 15); // crisp 15 FPS pixel stepping

  const loadedEmblems = getLoadedKivaEmblems();
  const moonEmblemCanvas = emblemsReady ? loadedEmblems.moonTint : null;
  const crimsonEmblemCanvas = emblemsReady ? loadedEmblems.crimson : null;
  const pixelBatFallback = getBatEmblemMatrixCanvas();

  // Overall Nightfall atmosphere blend (0 = dim arena, 1 = blood moon nightfall)
  const nightBlend = (() => {
    if (visualSec < 3.5) return lerp(0.18, 0.45, seg(visualSec, 0, 3.5));
    if (visualSec < 4.5) return lerp(0.45, 1.0, easeOutCubic(seg(visualSec, 3.5, 4.5)));
    if (visualSec < 10.5) return 1.0;
    return lerp(1.0, 0.14, easeInOutCubic(seg(visualSec, 10.5, 11.8)));
  })();

  // Moon visibility & scale/position across phases
  const moonProps = (() => {
    if (visualSec < 3.45) {
      return { opacity: 0, leftPct: 58, topPct: 48, sizePx: 200 };
    }
    if (visualSec < 4.5) {
      const t = easeOutCubic(seg(visualSec, 3.5, 4.5));
      return {
        opacity: t,
        leftPct: lerp(54, 48, t),
        topPct: lerp(54, 24, t),
        sizePx: lerp(180, 290, t),
      };
    }
    if (visualSec < 5.5) {
      const t = easeOutCubic(seg(visualSec, 4.5, 5.5));
      return {
        opacity: 1,
        leftPct: lerp(48, 38, t),
        topPct: lerp(24, 21, t),
        sizePx: lerp(290, 340, t),
      };
    }
    if (visualSec < 7.0) {
      // Ascension: giant iconic moon fills upper frame behind leaping silhouette!
      const t = easeOutCubic(seg(visualSec, 5.5, 7.0));
      return {
        opacity: 1,
        leftPct: lerp(38, 50, t),
        topPct: lerp(21, 30, t),
        sizePx: lerp(340, 390, t),
      };
    }
    if (visualSec < 8.5) {
      const t = easeOutCubic(seg(visualSec, 7.0, 8.5));
      return {
        opacity: 0.96,
        leftPct: lerp(50, 28, t),
        topPct: lerp(30, 18, t),
        sizePx: lerp(390, 270, t),
      };
    }
    if (visualSec < 10.5) {
      return { opacity: 0.92, leftPct: 28, topPct: 18, sizePx: 270 };
    }
    const t = easeInOutCubic(seg(visualSec, 10.5, 11.75));
    return {
      opacity: 1 - t,
      leftPct: 28,
      topPct: lerp(18, 28, t),
      sizePx: lerp(270, 220, t),
    };
  })();

  // Camera Rig (zoom, vertical track, shake) — NEVER includes HUD controls!
  const camera = (() => {
    let scale = 1.0;
    let panX = 0;
    let panY = 0;

    if (phase.id === 'AWAKENING') {
      const t = easeOutCubic(seg(visualSec, 0, 1.0));
      scale = lerp(1.0, 1.18, t);
      panX = lerp(0, 6, t);
      panY = lerp(0, 2, t);
    } else if (phase.id === 'NIGHTFALL') {
      const t = easeOutCubic(seg(visualSec, 3.5, 4.5));
      scale = lerp(1.06, 0.98, t);
      panY = lerp(2, -1, t);
    } else if (phase.id === 'SIGNATURE_STANCE') {
      const t = easeOutCubic(seg(visualSec, 4.5, 5.5));
      scale = lerp(1.04, 1.24, t);
      panX = lerp(4, 11, t);
      panY = lerp(-1, 5, t);
    } else if (phase.id === 'MOONLIGHT_ASCENSION') {
      const t = easeInOutCubic(seg(visualSec, 5.5, 7.0));
      scale = lerp(1.12, 1.04, t);
      panY = lerp(3, 14, t); // tracks vertically upward with leap!
    } else if (phase.id === 'DARKNESS_MOON_BREAK') {
      const t = easeInCubic(seg(visualSec, 7.58, 8.5));
      scale = lerp(1.02, 1.14, t);
      panX = lerp(0, -4, t);
    } else if (phase.id === 'CURSED_IMPACT') {
      const t = easeOutCubic(seg(visualSec, 8.5, 9.3));
      scale = lerp(1.22, 1.08, t);
      panX = lerp(-8, -3, t);
    } else if (phase.id === 'ROYAL_LANDING') {
      const t = easeOutCubic(seg(visualSec, 9.3, 10.5));
      scale = lerp(1.08, 1.14, t);
      panX = lerp(-2, 4, t);
      panY = lerp(1, 3, t);
    } else if (phase.id === 'END_OF_NIGHT') {
      const t = easeInOutCubic(seg(visualSec, 10.5, 12.0));
      scale = lerp(1.14, 1.0, t);
      panX = lerp(4, 0, t);
      panY = lerp(3, 0, t);
    }

    // Deterministic stepped impact shake (pixel-crisp integer offsets)
    let shakeX = 0;
    let shakeY = 0;
    if (elapsedSec >= 8.52 && elapsedSec < 9.05) {
      const amp = Math.round(lerp(12, 1, seg(elapsedSec, 8.52, 9.05)));
      const s = Math.floor(elapsedSec * 45);
      shakeX = (s % 2 === 0 ? 1 : -1) * amp;
      shakeY = ((s >> 1) % 2 === 0 ? 1 : -1) * Math.round(amp * 0.65);
    }

    return { scale, panX, panY, shakeX, shakeY };
  })();

  // Hero position, pose, rotation & silhouette across all 10 phases
  const hero = (() => {
    let leftPct = 24;
    let bottomPct = 17;
    let heightPx = 172;
    let kind: 'FINISHER' | 'ANIM' = 'FINISHER';
    let pose = 'FINISH_POSE';
    let rotateDeg = 0;
    let silhouette = false;
    let opacity = 1;

    if (visualSec < 1.0) {
      kind = 'FINISHER';
      pose = 'FINISH_POSE';
      leftPct = 26;
      bottomPct = 17;
      heightPx = 178;
    } else if (visualSec < 2.2) {
      // Under Belt close-up overlay
      kind = 'FINISHER';
      pose = 'WAKE_UP_SCAN';
      leftPct = 26;
      bottomPct = 17;
      heightPx = 172;
      opacity = 0.25;
    } else if (visualSec < 3.5) {
      // Under Right-Leg Hell's Gate close-up overlay
      kind = 'FINISHER';
      pose = 'HELLS_GATE';
      leftPct = 26;
      bottomPct = 17;
      heightPx = 172;
      opacity = 0.25;
    } else if (visualSec < 4.5) {
      kind = 'FINISHER';
      pose = 'HELLS_GATE';
      leftPct = 26;
      bottomPct = 17;
      heightPx = 180;
    } else if (visualSec < 5.5) {
      // Dramatic signature stance against giant crimson full moon
      kind = 'FINISHER';
      pose = 'HELLS_GATE';
      leftPct = 28;
      bottomPct = 17;
      heightPx = 200;
    } else if (visualSec < 7.0) {
      // Moonlight Ascension: Run/Crouch -> Leap -> Full Moon Silhouette!
      const t = seg(visualSec, 5.5, 7.0);
      if (t < 0.22) {
        kind = 'FINISHER';
        pose = 'JUMP_PREP';
        leftPct = 28;
        bottomPct = 16;
        heightPx = 192;
      } else if (t < 0.56) {
        const u = easeOutCubic((t - 0.22) / 0.34);
        kind = 'ANIM';
        pose = t < 0.36 ? 'RUN' : 'DODGE';
        leftPct = lerp(28, 44, u);
        bottomPct = lerp(18, 46, u);
        heightPx = 186;
        rotateDeg = lerp(-12, -24, u);
      } else {
        const u = easeOutCubic((t - 0.56) / 0.44);
        kind = 'FINISHER';
        pose = 'TAKEOFF';
        leftPct = lerp(44, 50, u);
        bottomPct = lerp(46, 55, u);
        heightPx = lerp(186, 174, u);
        rotateDeg = lerp(-24, -10, u);
        // Silhouetted crisply across the giant blood moon!
        silhouette = u > 0.2 && u < 0.92;
      }
    } else if (visualSec < 8.5) {
      // Darkness Moon Break: Diving Kick from the Moon diagonally toward enemy!
      const t = seg(visualSec, 7.52, 8.5);
      const diveT = easeInCubic(clamp(t));
      kind = 'FINISHER';
      pose = 'FLYING_KICK';
      leftPct = lerp(26, 59, diveT);
      bottomPct = lerp(56, 22, diveT);
      heightPx = lerp(184, 210, diveT);
      rotateDeg = lerp(26, 20, diveT);
    } else if (visualSec < 9.3) {
      // Cursed Impact!
      const t = easeOutCubic(seg(visualSec, 8.5, 9.3));
      kind = 'FINISHER';
      pose = 'IMPACT_KICK';
      leftPct = lerp(59, 61, t);
      bottomPct = lerp(22, 18, t);
      heightPx = 212;
      rotateDeg = lerp(12, 4, t);
    } else if (visualSec < 10.5) {
      // Royal Landing!
      const t = seg(visualSec, 9.3, 10.5);
      if (t < 0.36) {
        const u = easeOutCubic(t / 0.36);
        kind = 'FINISHER';
        pose = 'LANDING';
        leftPct = lerp(56, 33, u);
        bottomPct = lerp(19, 16, u);
        heightPx = 192;
      } else {
        kind = 'FINISHER';
        pose = 'FINISH_POSE';
        leftPct = 33;
        bottomPct = 17;
        heightPx = 196;
      }
    } else {
      // End of Night return
      const t = easeInOutCubic(seg(visualSec, 10.5, 12.0));
      kind = 'FINISHER';
      pose = 'FINISH_POSE';
      leftPct = lerp(33, 25, t);
      bottomPct = 17;
      heightPx = lerp(196, 174, t);
    }

    return { leftPct, bottomPct, heightPx, kind, pose, rotateDeg, silhouette, opacity };
  })();

  // Phase 02 Close-Up Animation State (Kivat Bat III + Wake Up Fuestle + Belt)
  const p2 = seg(visualSec, 1.0, 2.2);
  const kivatFlapUp = Math.floor(visualSec * 14) % 2 === 0;
  const kivatDockT = easeOutBack(clamp(p2 / 0.42));
  const fuestleInsertT = easeInOutCubic(seg(p2, 0.25, 0.62));
  const beltPulseT = seg(p2, 0.56, 1.0);

  // Phase 03 Close-Up Animation State (Right Leg Hell's Gate Seal Release)
  const p3 = seg(visualSec, 2.2, 3.5);
  const chainSnapT = easeOutCubic(seg(p3, 0.08, 0.58));
  const wingOpenT = easeOutBack(seg(p3, 0.32, 0.78));
  const corePulse = 0.75 + 0.25 * Math.sin(visualSec * 22);

  // Phase 07 Brief Gothic Title Overlay (7.00–7.58s, clears cleanly before dive hits!)
  const showGothicTitle = visualSec >= 7.0 && visualSec < 7.62;
  const titleIn = easeOutCubic(seg(visualSec, 7.0, 7.18));
  const titleOut = seg(visualSec, 7.45, 7.62);
  const titleOpacity = titleIn * (1 - titleOut);

  // Phase 08 Impact FX
  const isEnemyHit = visualSec >= 8.48 && visualSec < 9.5;
  const isEnemyStaggered = visualSec >= 9.5 && visualSec < 10.6;
  const impactT = seg(visualSec, 8.5, 9.3);
  const impactFlash = visualSec >= 8.5 && visualSec < 8.68 ? 1 - seg(visualSec, 8.5, 8.68) : 0;

  // Phase 09 Ground Emblem Crater & Delayed Explosion
  const groundEmblemOpacity =
    visualSec >= 9.3 && visualSec < 11.4
      ? easeOutCubic(seg(visualSec, 9.3, 9.58)) * (1 - seg(visualSec, 10.7, 11.4))
      : 0;
  const showDelayedExplosion = showExplosionInCutscene && visualSec >= 9.65 && visualSec < 10.6;

  // Fade out to battlefield at the very end
  const endFadeOut = seg(visualSec, 11.45, 12.0);
  const groundYShiftPx = phase.id === 'MOONLIGHT_ASCENSION' ? Math.round(seg(visualSec, 5.5, 7.0) * 180) : 0;

  // Reusable Kiva Emblem renderer (prefers exact user-attached transparent JPEG!)
  const renderEmblem = (variant: 'CRIMSON' | 'MOON', sizePx: number, style?: React.CSSProperties) => {
    const src = variant === 'MOON' ? moonEmblemCanvas : crimsonEmblemCanvas;
    if (src) {
      return (
        <CanvasBlit
          source={src}
          nativeW={src.width}
          nativeH={src.height}
          displayW={sizePx}
          displayH={sizePx}
          style={style}
        />
      );
    }
    if (variant === 'CRIMSON' && pixelBatFallback) {
      return (
        <CanvasBlit
          source={pixelBatFallback}
          nativeW={KIVA_BAT_EMBLEM[0].length}
          nativeH={KIVA_BAT_EMBLEM.length}
          displayW={sizePx}
          displayH={Math.round(sizePx * (KIVA_BAT_EMBLEM.length / KIVA_BAT_EMBLEM[0].length))}
          style={style}
        />
      );
    }
    return (
      <img
        src={KIVA_EMBLEM_FALLBACK}
        alt="Kiva Emblem"
        style={{
          width: `${sizePx}px`,
          height: `${sizePx}px`,
          objectFit: 'contain',
          imageRendering: 'pixelated',
          ...style,
        }}
      />
    );
  };

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider Kiva Darkness Moon Break"
      className="fixed inset-0 z-[80] overflow-hidden select-none bg-[#070308]"
    >
      {/* CAMERA STAGE — transformed independently of controls/HUD */}
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          transform: `translate(${camera.shakeX}px, ${camera.shakeY}px) scale(${camera.scale}) translate(${camera.panX}%, ${camera.panY}%)`,
          transformOrigin: 'center center',
          willChange: 'transform',
        }}
      >
        {/* 1. GOTHIC SKY BACKDROP (midnight indigo -> blood crimson horizon) */}
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(180deg,
              #09040D 0%,
              #1B0613 ${Math.round(lerp(42, 34, nightBlend))}%,
              #3A0918 ${Math.round(lerp(72, 62, nightBlend))}%,
              #10050A 100%)`,
          }}
        />

        {/* Crisp stepped star/ember horizon specks */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            opacity: nightBlend * 0.55,
            backgroundImage:
              'radial-gradient(#FCA5A5 1px, transparent 1px), radial-gradient(#FDE047 1px, transparent 1px)',
            backgroundSize: '84px 84px, 128px 128px',
            backgroundPosition: '12px 18px, 44px 52px',
          }}
        />

        {/* 2. GIANT FULL CRIMSON MOON WITH EXACT USER KIVA EMBLEM ETCHED INSIDE */}
        {moonProps.opacity > 0.01 && (
          <div
            className="absolute pointer-events-none"
            style={{
              left: `${moonProps.leftPct}%`,
              top: `${moonProps.topPct}%`,
              width: `${moonProps.sizePx}px`,
              height: `${moonProps.sizePx}px`,
              transform: `translate(-50%, -50%)`,
              opacity: moonProps.opacity,
              zIndex: 10,
            }}
          >
            {/* Outer stepped pixel moonlight halo rings (crisp edges, zero CSS blur!) */}
            <div
              className="absolute -inset-5 rounded-full border-4 border-rose-500/20"
              style={{ imageRendering: 'pixelated' }}
            />
            <div
              className="absolute -inset-2.5 rounded-full border-2 border-rose-300/35"
              style={{ imageRendering: 'pixelated' }}
            />

            {/* Main Crimson Full Moon disc */}
            <div
              className="relative w-full h-full rounded-full overflow-hidden border-4 border-[#FFE4E6]"
              style={{
                background:
                  'radial-gradient(circle at 46% 40%, #FDA4AF 0%, #FB7185 26%, #DC2626 62%, #7F1D1D 100%)',
              }}
            >
              {/* Stepped lunar crater shadows */}
              {MOON_CRATERS.map((c, idx) => (
                <div
                  key={idx}
                  className="absolute rounded-full bg-[#450A0A]/30"
                  style={{
                    left: `${c.cx}%`,
                    top: `${c.cy}%`,
                    width: `${c.rx}%`,
                    height: `${c.ry}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                />
              ))}

              {/* Exact User Kiva Bat Emblem Watermark Etched Directly Inside the Moon! */}
              <div className="absolute inset-0 flex items-center justify-center p-[8%]">
                {renderEmblem('MOON', moonProps.sizePx * 0.8, {
                  opacity: 0.82,
                  mixBlendMode: 'screen',
                })}
              </div>
            </div>
          </div>
        )}

        {/* 3. DRIFTING PIXEL STORM CLOUDS (multi-layer parallax) */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            opacity: clamp(nightBlend * 1.1),
            transform: `translateY(${Math.round(groundYShiftPx * 0.35)}px)`,
            zIndex: 14,
          }}
        >
          {PIXEL_CLOUDS.map((cl) => {
            const driftX = ((cl.x + visualSec * cl.speed) % 130) - 18;
            return (
              <div
                key={cl.id}
                className="absolute"
                style={{
                  left: `${driftX}%`,
                  top: `${cl.y}%`,
                  width: `${cl.w}px`,
                  height: `${cl.h}px`,
                  backgroundColor: cl.color,
                  borderTop: `3px solid ${cl.lip}`,
                }}
              >
                <div
                  className="absolute -top-2 left-6 w-[55%] h-2"
                  style={{ backgroundColor: cl.lip }}
                />
                <div
                  className="absolute -bottom-1.5 right-5 w-[45%] h-1.5 bg-[#0C040A]"
                />
              </div>
            );
          })}
        </div>

        {/* 4. FLAPPING PIXEL BATS FLOCK (Gothic atmosphere) */}
        {nightBlend > 0.35 && (
          <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 16 }}>
            {SKY_BATS.map((b) => {
              const bx = ((b.startX + visualSec * b.speed) % 120 + 120) % 120 - 10;
              const by = b.baseY + Math.sin(visualSec * 4.5 + b.phase) * 4;
              const flapUp = (fxStep + b.phase) % 2 === 0;
              return (
                <div
                  key={b.id}
                  className="absolute"
                  style={{
                    left: `${bx}%`,
                    top: `${by}%`,
                    transform: `translate(-50%, -50%)`,
                  }}
                >
                  <CanvasBlit
                    source={getPixelBatCanvas(flapUp)}
                    nativeW={BAT_W}
                    nativeH={BAT_H}
                    displayW={BAT_W * b.scale}
                    displayH={BAT_H * b.scale}
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* 5. GOTHIC CATHEDRAL SPIRES SILHOUETTE (parallax depth) */}
        <div
          className="absolute inset-x-0 bottom-[22%] pointer-events-none"
          style={{
            transform: `translateY(${Math.round(groundYShiftPx * 0.65)}px)`,
            opacity: lerp(0.5, 0.95, nightBlend),
            zIndex: 17,
          }}
        >
          {GOTHIC_SPIRES.map((sp, i) => (
            <div
              key={i}
              className="absolute bottom-0 flex flex-col items-center"
              style={{ left: `${sp.x}%`, width: `${sp.w}px` }}
            >
              {/* Stepped spire peak */}
              <div
                className="w-1 bg-[#09040A]"
                style={{ height: `${Math.round(sp.peakH * 0.45)}px` }}
              />
              <div
                className="w-3 bg-[#09040A]"
                style={{ height: `${Math.round(sp.peakH * 0.35)}px` }}
              />
              <div
                className="w-6 bg-[#0B050C]"
                style={{ height: `${Math.round(sp.peakH * 0.2)}px` }}
              />
              {/* Main tower block with tiny rose/crimson Gothic windows */}
              <div
                className="w-full bg-[#09040A] border-t-2 border-[#3B0A18] flex flex-col items-center pt-3 gap-3"
                style={{ height: `${sp.h}px` }}
              >
                <div className="w-2.5 h-5 bg-rose-950 border border-rose-500/40" />
                <div className="w-2.5 h-5 bg-rose-950 border border-rose-500/25" />
              </div>
            </div>
          ))}
        </div>

        {/* 6. BATTLEFIELD GROUND + PERSPECTIVE KIVA EMBLEM MARK (Phase 09!) */}
        <div
          className="absolute inset-x-0 bottom-0 h-[24%] pointer-events-none border-t-2 border-red-700/60"
          style={{
            transform: `translateY(${groundYShiftPx}px)`,
            background: 'linear-gradient(180deg, #1E0B12 0%, #090307 100%)',
            zIndex: 18,
          }}
        >
          {/* Stepped stone grid lines */}
          <div
            className="absolute inset-0 opacity-25"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(220,38,38,0.32) 1px, transparent 1px), linear-gradient(to bottom, rgba(220,38,38,0.18) 1px, transparent 1px)',
              backgroundSize: '48px 18px',
            }}
          />

          {/* Rolling ground mist strips */}
          {DUST_MIST.map((m) => {
            const mx = ((m.x + visualSec * m.speed) % 120 + 120) % 120 - 15;
            return (
              <div
                key={m.id}
                className="absolute bg-[#521A2A]/25"
                style={{
                  left: `${mx}%`,
                  bottom: `${m.y}px`,
                  width: `${m.w}px`,
                  height: `${m.h}px`,
                }}
              />
            );
          })}

          {/* Iconic Perspective-Tilted Crimson Kiva Bat Emblem on Ground during Phase 09! */}
          {groundEmblemOpacity > 0.01 && (
            <div
              className="absolute left-[56%] bottom-[22%] flex items-center justify-center"
              style={{
                transform: 'translate(-50%, 0) perspective(420px) rotateX(68deg)',
                opacity: groundEmblemOpacity,
              }}
            >
              <div className="relative flex items-center justify-center">
                <div className="absolute w-[250px] h-[250px] rounded-full border-4 border-red-400/75" />
                <div className="absolute w-[290px] h-[290px] rounded-full border-2 border-amber-300/45" />
                {renderEmblem('CRIMSON', 220, {
                  filter: 'drop-shadow(0 0 0 #FEF08A)',
                })}
              </div>
            </div>
          )}
        </div>

        {/* 7. TARGET ENEMY(S) */}
        <div
          className="absolute right-[10%] sm:right-[15%] bottom-[17%] flex items-end gap-2"
          style={{
            transform: `translateY(${groundYShiftPx}px)`,
            opacity: phase.id === 'KIVAT_WAKE_UP' || phase.id === 'HELLS_GATE_RELEASE' ? 0.25 : 1,
            zIndex: 25,
          }}
        >
          {resolvedTargets.map((target, idx) => {
            const isPrimary = idx === 0;
            const sz = isPrimary ? (target.enemyDef?.isBoss ? 162 : 146) : 108;
            const recoilX =
              isEnemyHit
                ? Math.round(lerp(24, 14, seg(visualSec, 8.5, 9.3)))
                : isEnemyStaggered
                  ? 12
                  : 0;
            const showEnemy = !(showDelayedExplosion && visualSec >= 10.05 && isPrimary);
            return (
              <div
                key={`${target.name}-${idx}`}
                className={`relative flex flex-col items-center ${!isPrimary ? 'hidden sm:flex opacity-85' : ''}`}
                style={{
                  transform: `translateX(${recoilX}px) rotate(${isEnemyHit ? 6 : 0}deg)`,
                  opacity: showEnemy ? 1 : 0.2,
                }}
              >
                {target.isRivalRider && target.charDef ? (
                  <PixelSprite
                    character={target.charDef}
                    mode="BATTLE"
                    anim={isEnemyHit || isEnemyStaggered ? 'DAMAGE' : 'IDLE'}
                    size={sz}
                    formMode={target.formMode || 'BASE'}
                    flipX
                  />
                ) : (
                  <PixelSprite
                    enemy={target.enemyDef}
                    anim={isEnemyHit || isEnemyStaggered ? 'DAMAGE' : 'IDLE'}
                    size={sz}
                  />
                )}
                <div className="mt-1 px-2 py-0.5 bg-black/85 border border-red-600/60 text-[9px] sm:text-[10px] font-mono font-bold text-red-100 whitespace-nowrap">
                  {target.name}
                </div>
              </div>
            );
          })}
        </div>

        {/* 8. PHASE 07 DIVING KICK TRAIL — Crimson, Violet & Moonlight Bat Energy */}
        {visualSec >= 7.5 && visualSec < 8.55 && (
          <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 28 }}>
            {[0, 1, 2, 3, 4].map((i) => {
              const t = seg(visualSec, 7.5, 8.5);
              const lagX = hero.leftPct - 8 - i * 5.5;
              const lagY = hero.bottomPct + 12 + i * 7;
              return (
                <div
                  key={i}
                  className="absolute"
                  style={{
                    left: `${lagX}%`,
                    bottom: `${lagY}%`,
                    width: `${Math.round(92 - i * 11)}px`,
                    height: `${i === 0 ? 12 : i % 2 === 0 ? 8 : 6}px`,
                    backgroundColor:
                      i === 0
                        ? '#FFE4E6'
                        : i === 1
                          ? '#EF4444'
                          : i === 2
                            ? '#9333EA'
                            : '#7F1D1D',
                    opacity: clamp(0.95 - i * 0.16) * clamp(t * 2),
                    transform: 'rotate(38deg)',
                  }}
                />
              );
            })}
            {/* Trailing crimson energy bat ghosts */}
            {[0, 1, 2].map((i) => (
              <div
                key={`b-${i}`}
                className="absolute"
                style={{
                  left: `${hero.leftPct - 6 - i * 7}%`,
                  bottom: `${hero.bottomPct + 16 + i * 8}%`,
                  opacity: 0.72 - i * 0.2,
                  transform: 'translate(-50%, 50%) rotate(22deg)',
                }}
              >
                <CanvasBlit
                  source={getPixelBatCanvas((fxStep + i) % 2 === 0)}
                  nativeW={BAT_W}
                  nativeH={BAT_H}
                  displayW={46 - i * 6}
                  displayH={23 - i * 3}
                />
              </div>
            ))}
          </div>
        )}

        {/* Phase 06 Vertical Moonlight Ascension Energy Ribbons */}
        {phase.id === 'MOONLIGHT_ASCENSION' && visualSec >= 5.8 && (
          <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 27 }}>
            {[0, 1, 2, 3].map((i) => {
              const rise = ((visualSec * 140 + i * 42) % 100);
              return (
                <div
                  key={i}
                  className="absolute w-1.5"
                  style={{
                    left: `${28 + i * 11}%`,
                    bottom: `${rise}%`,
                    height: `${32 + (i % 2) * 18}px`,
                    backgroundColor: i % 2 === 0 ? '#EF4444' : '#C084FC',
                    opacity: 0.65,
                  }}
                />
              );
            })}
          </div>
        )}

        {/* 9. KAMEN RIDER KIVA CHARACTER */}
        <div
          className="absolute"
          style={{
            left: `${hero.leftPct}%`,
            bottom: `${hero.bottomPct}%`,
            transform: `translateX(-50%) rotate(${hero.rotateDeg}deg)`,
            opacity: hero.opacity,
            zIndex: 32,
          }}
        >
          {/* Phase 01 Crisp Yellow Eye Glint Sweep */}
          {phase.id === 'AWAKENING' && (
            <div
              className="absolute left-[46%] top-[18%] pointer-events-none"
              style={{
                width: '32px',
                height: '8px',
                backgroundColor: '#FEF08A',
                opacity: Math.sin(seg(visualSec, 0.25, 0.85) * Math.PI) * 0.9,
                transform: `translate(-50%, -50%) scaleX(${lerp(0.2, 2.2, seg(visualSec, 0.25, 0.65))})`,
                zIndex: 35,
              }}
            />
          )}

          {/* Phase 05 / 10 Right-Leg Seal Accent Ring (crisp pixel square border, never blurry!) */}
          {(phase.id === 'SIGNATURE_STANCE' || (phase.id === 'END_OF_NIGHT' && visualSec < 11.1)) && (
            <div
              className="absolute pointer-events-none border-2"
              style={{
                left: '16%',
                top: '64%',
                width: '34px',
                height: '38px',
                borderColor: phase.id === 'END_OF_NIGHT' ? '#CBD5E1' : '#EF4444',
                backgroundColor:
                  phase.id === 'END_OF_NIGHT'
                    ? 'rgba(203,213,225,0.18)'
                    : `rgba(220,38,38,${0.18 + 0.1 * Math.sin(visualSec * 16)})`,
                opacity:
                  phase.id === 'END_OF_NIGHT'
                    ? 1 - seg(visualSec, 10.6, 11.1)
                    : 1,
                zIndex: 34,
              }}
            />
          )}

          {isFinalForm ? (
            <PixelSprite
              character={character}
              mode="BATTLE"
              anim={
                phase.id === 'CURSED_IMPACT' || phase.id === 'DARKNESS_MOON_BREAK'
                  ? 'FINISHER'
                  : phase.id === 'MOONLIGHT_ASCENSION'
                    ? 'RUN'
                    : 'IDLE'
              }
              size={hero.heightPx}
              formMode="FINAL"
            />
          ) : (
            <KivaPoseSprite
              kind={hero.kind}
              pose={hero.pose}
              heightPx={hero.heightPx}
              silhouette={hero.silhouette}
            />
          )}
        </div>

        {/* 10. PHASE 08 — CURSED IMPACT (Alpha-Keyed Crimson Kiva Bat Emblem Shockwave + Shards) */}
        {phase.id === 'CURSED_IMPACT' && (
          <div
            className="absolute pointer-events-none flex items-center justify-center"
            style={{
              left: '70%',
              bottom: '35%',
              transform: 'translate(-50%, 50%)',
              zIndex: 38,
            }}
          >
            {/* Inner expanding crimson emblem crest */}
            <div
              style={{
                transform: `scale(${lerp(0.65, 1.85, easeOutCubic(impactT))})`,
                opacity: clamp(1.15 - impactT * 0.45),
              }}
            >
              {renderEmblem('CRIMSON', 176)}
            </div>
            {/* Outer shockwave emblem echo */}
            <div
              className="absolute"
              style={{
                transform: `scale(${lerp(0.9, 2.5, easeOutCubic(impactT))})`,
                opacity: clamp(0.65 - impactT * 0.65),
              }}
            >
              {renderEmblem('MOON', 210)}
            </div>
            {/* Crisp dual impact rings */}
            <div
              className="absolute rounded-full border-4 border-rose-200"
              style={{
                width: `${Math.round(lerp(90, 290, easeOutCubic(impactT)))}px`,
                height: `${Math.round(lerp(90, 290, easeOutCubic(impactT)))}px`,
                opacity: 1 - impactT * 0.85,
              }}
            />
            <div
              className="absolute rounded-full border-2 border-red-500"
              style={{
                width: `${Math.round(lerp(130, 360, easeOutCubic(impactT)))}px`,
                height: `${Math.round(lerp(130, 360, easeOutCubic(impactT)))}px`,
                opacity: 0.9 - impactT * 0.9,
              }}
            />
            {/* Pixel fracture shards */}
            {IMPACT_SHARDS.map((s) => {
              const d = lerp(24, 178 * s.speed, easeOutCubic(impactT));
              return (
                <div
                  key={s.id}
                  className="absolute"
                  style={{
                    width: `${s.w}px`,
                    height: `${s.h}px`,
                    backgroundColor: s.color,
                    opacity: 1 - impactT * 0.75,
                    transform: `translate(${Math.round(s.dx * d)}px, ${Math.round(s.dy * d)}px) rotate(${s.id * 22}deg)`,
                  }}
                />
              );
            })}
          </div>
        )}

        {/* 11. PHASE 09 — OPTIONAL DELAYED FINISHING EXPLOSION */}
        {showDelayedExplosion && (
          <div
            className="absolute pointer-events-none"
            style={{ left: '72%', bottom: '18%', transform: 'translate(-50%, 0)', zIndex: 36 }}
          >
            <PixelExplosionEffect accentPrimary="#DC2626" accentSecondary="#FACC15" hideLabel />
          </div>
        )}
      </div>

      {/* ============================================================
          DEDICATED CLOSE-UP STAGE: PHASE 02 — KIVAT BAT III WAKE UP!
          Crisp pixel belt + iconic stained-glass Kivat + Wake Up Fuestle
          (NO rotating square!)
          ============================================================ */}
      {phase.id === 'KIVAT_WAKE_UP' && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
          style={{
            background: 'radial-gradient(circle at 50% 48%, #2B0713 0%, #0D030A 72%, #050206 100%)',
            zIndex: 42,
          }}
        >
          {/* Gothic double pixel frame */}
          <div className="relative px-6 py-10 sm:px-14 sm:py-12 border-2 border-amber-300/75 bg-[#12040B]/92 flex flex-col items-center">
            <div className="absolute -top-1 -left-1"><GothicCornerBracket /></div>
            <div className="absolute -top-1 -right-1"><GothicCornerBracket flipX /></div>
            <div className="absolute -bottom-1 -left-1"><GothicCornerBracket flipY /></div>
            <div className="absolute -bottom-1 -right-1"><GothicCornerBracket flipX flipY /></div>

            {/* Belt + Docking Kivat + Fuestle Rig */}
            <div className="relative w-[320px] sm:w-[440px] h-[160px] sm:h-[200px] flex items-center justify-center">
              {/* Restrained pixel pulse ring upon Wake Up! activation */}
              {beltPulseT > 0.02 && (
                <div
                  className="absolute rounded-full border-4 border-red-500/80"
                  style={{
                    width: `${Math.round(lerp(90, 290, easeOutCubic(beltPulseT)))}px`,
                    height: `${Math.round(lerp(60, 190, easeOutCubic(beltPulseT)))}px`,
                    opacity: 1 - beltPulseT,
                  }}
                />
              )}

              {/* Kiva Leather Belt & 6 Fuestle Holsters */}
              <div className="relative z-10">
                <CanvasBlit
                  source={getKivaBeltCanvas()}
                  nativeW={KIVA_BELT_W}
                  nativeH={KIVA_BELT_H}
                  displayW={380}
                  displayH={Math.round(380 * (KIVA_BELT_H / KIVA_BELT_W))}
                />
              </div>

              {/* Iconic Kivat Bat III flying in & docking onto center cradle */}
              <div
                className="absolute z-20"
                style={{
                  transform: `translateY(${Math.round(lerp(-58, -6, kivatDockT))}px) scale(${lerp(0.86, 1.0, kivatDockT)})`,
                }}
              >
                <CanvasBlit
                  source={getKivatCanvas(p2 < 0.45 && kivatFlapUp ? 'FLAP' : 'OPEN')}
                  nativeW={KIVAT_W}
                  nativeH={KIVAT_H}
                  displayW={244}
                  displayH={Math.round(244 * (KIVAT_H / KIVAT_W))}
                />
              </div>

              {/* Crimson/Silver Wake Up Fuestle sliding directly into Kivat's mouth! */}
              <div
                className="absolute z-30"
                style={{
                  transform: `translate(${Math.round(lerp(136, 4, fuestleInsertT))}px, ${Math.round(lerp(-24, 18, fuestleInsertT))}px) rotate(${Math.round(lerp(14, 0, fuestleInsertT))}deg)`,
                  opacity: fuestleInsertT > 0.01 ? 1 : 0,
                }}
              >
                <CanvasBlit
                  source={getWakeUpFuestleCanvas()}
                  nativeW={FUESTLE_W}
                  nativeH={FUESTLE_H}
                  displayW={72}
                  displayH={Math.round(72 * (FUESTLE_H / FUESTLE_W))}
                />
              </div>
            </div>

            <div
              className="mt-4 text-lg sm:text-3xl font-black tracking-[0.22em] text-amber-200"
              style={{ fontFamily: 'var(--font-display)', textShadow: '3px 3px 0 #090306' }}
            >
              WAKE UP!
            </div>
            <div className="mt-1 text-[10px] sm:text-xs font-mono tracking-[0.2em] text-rose-300">
              KIVAT BAT III · FUESTLE ENGAGED
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          DEDICATED CLOSE-UP STAGE: PHASE 03 — HELL'S GATE RIGHT-LEG RELEASE!
          Separate hinged crimson bat-wing armor plates + snapping silver Catena chains
          ============================================================ */}
      {phase.id === 'HELLS_GATE_RELEASE' && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
          style={{
            background: 'radial-gradient(circle at 50% 50%, #340814 0%, #10040B 72%, #060207 100%)',
            zIndex: 42,
          }}
        >
          <div className="relative px-10 py-8 sm:px-20 sm:py-10 border-2 border-red-500/80 bg-[#12040A]/92 flex flex-col items-center">
            <div className="absolute -top-1 -left-1"><GothicCornerBracket /></div>
            <div className="absolute -top-1 -right-1"><GothicCornerBracket flipX /></div>
            <div className="absolute -bottom-1 -left-1"><GothicCornerBracket flipY /></div>
            <div className="absolute -bottom-1 -right-1"><GothicCornerBracket flipX flipY /></div>

            <div className="relative w-[300px] sm:w-[380px] h-[250px] sm:h-[280px] flex items-center justify-center">
              {/* Crimson core glow behind opening wings (crisp stepped octagon border) */}
              <div
                className="absolute rounded-full border-4 border-amber-300/75"
                style={{
                  width: `${Math.round(lerp(66, 172, wingOpenT))}px`,
                  height: `${Math.round(lerp(88, 188, wingOpenT))}px`,
                  backgroundColor: `rgba(220,38,38,${0.18 + 0.14 * corePulse})`,
                  opacity: wingOpenT,
                }}
              />

              {/* LEFT HINGED BAT-WING ARMOR PLATE */}
              <div
                className="absolute z-10"
                style={{
                  left: '50%',
                  top: '50%',
                  transformOrigin: 'right center',
                  transform: `translate(-100%, -44%) translateX(${Math.round(lerp(22, -24, wingOpenT))}px) rotate(${Math.round(lerp(4, -22, wingOpenT))}deg)`,
                }}
              >
                <CanvasBlit
                  source={getHellsGateWingPlateCanvas('LEFT')}
                  nativeW={WING_PLATE_W}
                  nativeH={WING_PLATE_H}
                  displayW={108}
                  displayH={Math.round(108 * (WING_PLATE_H / WING_PLATE_W))}
                />
              </div>

              {/* RIGHT HINGED BAT-WING ARMOR PLATE */}
              <div
                className="absolute z-10"
                style={{
                  left: '50%',
                  top: '50%',
                  transformOrigin: 'left center',
                  transform: `translate(0%, -44%) translateX(${Math.round(lerp(-22, 24, wingOpenT))}px) rotate(${Math.round(lerp(-4, 22, wingOpenT))}deg)`,
                }}
              >
                <CanvasBlit
                  source={getHellsGateWingPlateCanvas('RIGHT')}
                  nativeW={WING_PLATE_W}
                  nativeH={WING_PLATE_H}
                  displayW={108}
                  displayH={Math.round(108 * (WING_PLATE_H / WING_PLATE_W))}
                />
              </div>

              {/* KIVA RIGHT LEG BASE (knee guard + glowing crimson/gold shin core) */}
              <div className="relative z-20">
                <CanvasBlit
                  source={getHellsGateLegBaseCanvas()}
                  nativeW={LEG_BASE_W}
                  nativeH={LEG_BASE_H}
                  displayW={142}
                  displayH={Math.round(142 * (LEG_BASE_H / LEG_BASE_W))}
                />
              </div>

              {/* TWO SILVER CATENA CHAINS VISIBLY UNCOILING & SNAPPING OUTWARD */}
              <div
                className="absolute z-30"
                style={{
                  left: '50%',
                  top: '54%',
                  transform: `translate(${Math.round(-110 - chainSnapT * 84)}px, ${Math.round(-chainSnapT * 26)}px) rotate(${Math.round(-12 - chainSnapT * 24)}deg)`,
                  opacity: 1 - seg(p3, 0.72, 1.0),
                }}
              >
                <CanvasBlit
                  source={getCatenaChainCanvas()}
                  nativeW={CHAIN_W}
                  nativeH={CHAIN_H}
                  displayW={156}
                  displayH={Math.round(156 * (CHAIN_H / CHAIN_W))}
                />
              </div>
              <div
                className="absolute z-30"
                style={{
                  left: '50%',
                  top: '48%',
                  transform: `translate(${Math.round(-46 + chainSnapT * 86)}px, ${Math.round(chainSnapT * 18)}px) rotate(${Math.round(10 + chainSnapT * 22)}deg)`,
                  opacity: 1 - seg(p3, 0.72, 1.0),
                }}
              >
                <CanvasBlit
                  source={getCatenaChainCanvas()}
                  nativeW={CHAIN_W}
                  nativeH={CHAIN_H}
                  displayW={156}
                  displayH={Math.round(156 * (CHAIN_H / CHAIN_W))}
                />
              </div>

              {/* Sharp pixel sparks erupting cleanly off snapping chains */}
              {p3 > 0.12 &&
                CHAIN_SPARKS.map((sp) => {
                  const st = seg(p3, 0.12, 0.8);
                  const d = lerp(18, 128 * sp.dist, easeOutCubic(st));
                  return (
                    <div
                      key={sp.id}
                      className="absolute z-30"
                      style={{
                        width: `${sp.size}px`,
                        height: `${sp.size}px`,
                        backgroundColor: sp.color,
                        opacity: 1 - st,
                        transform: `translate(${Math.round(sp.dx * d)}px, ${Math.round(sp.dy * d)}px)`,
                      }}
                    />
                  );
                })}
            </div>

            <div
              className="mt-2 text-base sm:text-2xl font-black tracking-[0.22em] text-amber-200"
              style={{ fontFamily: 'var(--font-display)', textShadow: '3px 3px 0 #090306' }}
            >
              HELL&apos;S GATE UNSEALED
            </div>
            <div className="mt-1 text-[10px] sm:text-xs font-mono tracking-[0.18em] text-rose-300">
              RIGHT LEG · CATENA RESTRAINT RELEASED
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          REFINED GOTHIC PIXEL TITLE OVERLAY (Phase 07: 7.00–7.58s)
          Antique gold lettering, deep burgundy frame, bat-wing accents,
          crisp Kiva face portrait (replaces oversized slanted generic red bar!)
          ============================================================ */}
      {showGothicTitle && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none px-4"
          style={{
            opacity: titleOpacity,
            backgroundColor: 'rgba(10, 3, 9, 0.62)',
            zIndex: 45,
          }}
        >
          <div className="relative w-full max-w-[680px] border-2 border-amber-300 bg-[#1B050D]/96 px-5 py-4 sm:px-8 sm:py-5 flex items-center gap-4 sm:gap-6">
            <div className="absolute -top-1 -left-1"><GothicCornerBracket /></div>
            <div className="absolute -top-1 -right-1"><GothicCornerBracket flipX /></div>
            <div className="absolute -bottom-1 -left-1"><GothicCornerBracket flipY /></div>
            <div className="absolute -bottom-1 -right-1"><GothicCornerBracket flipX flipY /></div>

            {/* Crisp Kiva Portrait Panel */}
            <div className="hidden sm:block shrink-0 w-[136px] h-[96px] border-2 border-red-600/80 bg-[#0A0308] overflow-hidden">
              <RiderCinemaPanelCanvas
                character={character}
                formMode={formMode}
                customImageUrl={customImageUrl}
                variant="FACE"
                accentPrimary="#DC2626"
                accentSecondary="#FACC15"
              />
            </div>

            <div className="flex-1 min-w-0 flex flex-col items-center sm:items-start text-center sm:text-left">
              <div className="flex items-center gap-2 mb-1">
                {renderEmblem('CRIMSON', 22)}
                <span className="text-[10px] sm:text-xs font-mono font-bold tracking-[0.22em] text-rose-300">
                  KAMEN RIDER KIVA · {isFinalForm ? 'FINAL FORM' : 'KIVA FORM'}
                </span>
              </div>
              <div
                className="text-xl sm:text-3xl md:text-4xl font-black italic tracking-[0.12em] text-amber-200 leading-tight"
                style={{
                  fontFamily: 'var(--font-display)',
                  WebkitTextStroke: '1px #090306',
                  textShadow: '3px 3px 0 #090306',
                }}
              >
                {skillName ? skillName.toUpperCase() : 'DARKNESS MOON BREAK'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CRISP IMPACT FLASH (no lingering blur) */}
      {impactFlash > 0.01 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundColor: `rgba(255, 228, 230, ${impactFlash * 0.72})`,
            zIndex: 48,
          }}
        />
      )}

      {/* SMOOTH FADE-OUT TO BATTLEFIELD */}
      {endFadeOut > 0.01 && (
        <div
          className="absolute inset-0 pointer-events-none bg-[#070308]"
          style={{ opacity: endFadeOut, zIndex: 49 }}
        />
      )}

      {/* ============================================================
          OUTSIDE CAMERA TRANSFORM: SLIM HUD, MUTE & SKIP CONTROLS
          ============================================================ */}
      <div className="absolute top-2.5 inset-x-3 sm:inset-x-8 z-50 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-2 px-3 py-1 bg-[#14050B]/92 border border-red-600/75">
          {renderEmblem('CRIMSON', 18)}
          <span className="text-[10px] sm:text-xs font-mono font-bold tracking-wider text-amber-200">
            {phase.label}
          </span>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          {allowAudio && (
            <button
              onClick={() => {
                soundFx.unlockAudio();
                setAudioMuted((prev) => {
                  const next = !prev;
                  if (next) {
                    cancelSpeech();
                    soundFx.stopKivaAudio(80);
                  }
                  return next;
                });
              }}
              aria-label={audioMuted ? 'เปิดเสียงท่าไม้ตาย' : 'ปิดเสียงท่าไม้ตาย'}
              className="inline-flex items-center justify-center p-1.5 bg-[#16060D]/92 hover:bg-[#2B0F1A] border border-red-500/75 text-rose-200 cursor-pointer"
            >
              {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          )}
          <button
            onClick={finishOnce}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#16060D]/92 hover:bg-[#2B0F1A] border border-amber-300/80 text-amber-100 text-xs font-mono font-bold cursor-pointer"
          >
            <span>SKIP</span>
            <FastForward className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom slim subtitle & 10-phase progress strip */}
      <div className="absolute bottom-2.5 inset-x-3 sm:inset-x-8 z-50 flex flex-col gap-1.5 pointer-events-none">
        <div className="flex items-center justify-between px-3 py-1 bg-[#14050B]/90 border border-red-700/60">
          <span
            className="text-[11px] sm:text-sm font-black tracking-[0.18em] text-amber-200"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {phase.subtitle}
          </span>
          <span className="text-[10px] font-mono text-rose-300 tabular-nums">
            {elapsedSec.toFixed(1)}s / {totalSec.toFixed(1)}s
          </span>
        </div>

        <div className="flex items-center gap-1">
          {PHASE_TIMELINE.map((p) => {
            const active = p.id === phase.id;
            const passed = p.index < phase.index;
            return (
              <div
                key={p.id}
                className={`flex-1 h-1.5 border ${
                  active
                    ? 'bg-amber-300 border-white'
                    : passed
                      ? 'bg-red-700 border-red-400'
                      : 'bg-zinc-950 border-zinc-800'
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};
