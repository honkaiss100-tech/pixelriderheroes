import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import { KABUTO_CAST_OFF_PLATES } from '../data/kabutoAnimSprites';
import {
  KABUTO_FINISHER_SPRITES,
  KabutoFinisherPose,
} from '../data/kabutoFinisherSprites';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  RiderCinemaPanelCanvas,
  UltimateTargetEnemy,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

type CutscenePhase = 'CHARGE' | 'CUTIN' | 'ACTION';
type ActionStageId =
  | 'ONE_TWO_THREE'
  | 'ACTIVATION'
  | 'CLOCK_UP'
  | 'KICK_PREP'
  | 'RIDER_KICK'
  | 'IMPACT_FLASH'
  | 'CLOCK_OVER'
  | 'FINAL_POSE';

const KABUTO_EMBLEM = '/assets/emblems/07_kabuto.png';

// Total duration: 7000ms (strictly inside 6–8s spec)
// CHARGE (0–760ms: Masked Form -> Cast Off -> Rider Form)
// CUTIN  (760–1600ms)
// ACTION (1600–7000ms = 5400ms across 8 exact stages)
const PHASE_CUTIN_MS = 760;
const PHASE_ACTION_MS = 1600;
export const KABUTO_ULTIMATE_DURATION_MS = 7000;

const STAGE_TIMELINE: Array<{
  stage: ActionStageId;
  label: string;
  offsetMs: number;
}> = [
  { stage: 'ONE_TWO_THREE', label: '01 · ONE! TWO! THREE!', offsetMs: 0 },
  { stage: 'ACTIVATION', label: '02 · RIDER KICK ACTIVATION', offsetMs: 950 },
  { stage: 'CLOCK_UP', label: '03 · CLOCK UP', offsetMs: 1500 },
  { stage: 'KICK_PREP', label: '04 · COUNTER SPIN PREP', offsetMs: 2400 },
  { stage: 'RIDER_KICK', label: '05 · RIDER KICK', offsetMs: 3100 },
  { stage: 'IMPACT_FLASH', label: '06 · IMPACT FLASH', offsetMs: 3750 },
  { stage: 'CLOCK_OVER', label: '07 · CLOCK OVER', offsetMs: 4300 },
  { stage: 'FINAL_POSE', label: '08 · WALKING THE PATH OF HEAVEN', offsetMs: 4800 },
];

export function getKabutoUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(KABUTO_ULTIMATE_DURATION_MS * scale);
}

const SPEED_TRAILS = Array.from({ length: 14 }, (_, idx) => ({
  id: idx,
  topPct: 12 + ((idx * 6.2) % 74),
  widthPct: 18 + ((idx * 13) % 28),
  heightPx: idx % 3 === 0 ? 4 : 2,
  color: idx % 3 === 0 ? '#E0F2FE' : idx % 2 === 0 ? '#38BDF8' : '#0EA5E9',
  speed: 22 + (idx % 4) * 14,
  offset: (idx * 17) % 100,
}));

const IMPACT_SHARDS = Array.from({ length: 12 }, (_, idx) => {
  const angle = (idx * Math.PI * 2) / 12;
  return {
    id: idx,
    dx: Math.cos(angle),
    dy: Math.sin(angle),
    size: idx % 2 === 0 ? 6 : 4,
    color: idx % 3 === 0 ? '#FFFFFF' : idx % 2 === 0 ? '#38BDF8' : '#0EA5E9',
  };
});

// Offscreen nearest-neighbor canvas cache for crisp pixel Kabuto poses + cyan afterimage tint
interface KabutoCanvasSet {
  normal: HTMLCanvasElement;
  tint: HTMLCanvasElement;
  width: number;
  height: number;
}
const kabutoFinisherCache = new Map<KabutoFinisherPose, KabutoCanvasSet>();
const castOffPlateCache = new Map<keyof typeof KABUTO_CAST_OFF_PLATES, HTMLCanvasElement>();

function getKabutoFinisherCanvas(pose: KabutoFinisherPose): KabutoCanvasSet | null {
  const cached = kabutoFinisherCache.get(pose);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const frame = KABUTO_FINISHER_SPRITES[pose];
  if (!frame) return null;

  const normal = document.createElement('canvas');
  normal.width = frame.width;
  normal.height = frame.height;
  const nCtx = normal.getContext('2d');

  const tint = document.createElement('canvas');
  tint.width = frame.width;
  tint.height = frame.height;
  const tCtx = tint.getContext('2d');
  if (!nCtx || !tCtx) return null;

  for (let r = 0; r < frame.height; r++) {
    for (let c = 0; c < frame.width; c++) {
      const hex = frame.matrix[r]?.[c];
      if (!hex) continue;
      nCtx.fillStyle = hex;
      nCtx.fillRect(c, r, 1, 1);
      tCtx.fillStyle = hex === '#0B0C10' ? '#0C4A6E' : '#38BDF8';
      tCtx.fillRect(c, r, 1, 1);
    }
  }
  const set = { normal, tint, width: frame.width, height: frame.height };
  kabutoFinisherCache.set(pose, set);
  return set;
}

function getPlateCanvas(key: keyof typeof KABUTO_CAST_OFF_PLATES): HTMLCanvasElement | null {
  const cached = castOffPlateCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const mat = KABUTO_CAST_OFF_PLATES[key];
  if (!mat || !mat.length) return null;
  const canvas = document.createElement('canvas');
  canvas.width = mat[0].length;
  canvas.height = mat.length;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  for (let r = 0; r < mat.length; r++) {
    for (let c = 0; c < mat[0].length; c++) {
      const hex = mat[r]?.[c];
      if (!hex) continue;
      ctx.fillStyle = hex;
      ctx.fillRect(c, r, 1, 1);
    }
  }
  castOffPlateCache.set(key, canvas);
  return canvas;
}

const PixelPoseCanvas: React.FC<{
  pose: KabutoFinisherPose;
  heightPx: number;
  tintOnly?: boolean;
  className?: string;
  style?: React.CSSProperties;
}> = ({ pose, heightPx, tintOnly = false, className = '', style }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frame = KABUTO_FINISHER_SPRITES[pose];
  const scale = heightPx / 64;
  const w = Math.max(16, Math.round((frame?.width ?? 34) * scale));
  const h = Math.max(16, Math.round((frame?.height ?? 64) * scale));

  useEffect(() => {
    const cvs = canvasRef.current;
    const set = getKabutoFinisherCanvas(pose);
    if (!cvs || !set) return;
    cvs.width = set.width;
    cvs.height = set.height;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, set.width, set.height);
    ctx.drawImage(tintOnly ? set.tint : set.normal, 0, 0);
  }, [pose, tintOnly]);

  return (
    <canvas
      ref={canvasRef}
      width={frame?.width ?? 34}
      height={frame?.height ?? 64}
      className={className}
      style={{
        width: `${w}px`,
        height: `${h}px`,
        imageRendering: 'pixelated',
        ...style,
      }}
    />
  );
};

const ArmorPlateCanvas: React.FC<{
  plate: keyof typeof KABUTO_CAST_OFF_PLATES;
  scale: number;
  style?: React.CSSProperties;
}> = ({ plate, scale, style }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mat = KABUTO_CAST_OFF_PLATES[plate];
  const w = mat[0].length;
  const h = mat.length;

  useEffect(() => {
    const cvs = canvasRef.current;
    const src = getPlateCanvas(plate);
    if (!cvs || !src) return;
    cvs.width = w;
    cvs.height = h;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0);
  }, [plate, w, h]);

  return (
    <canvas
      ref={canvasRef}
      width={w}
      height={h}
      style={{
        width: `${Math.round(w * scale)}px`,
        height: `${Math.round(h * scale)}px`,
        imageRendering: 'pixelated',
        ...style,
      }}
    />
  );
};

function getStagePose(stage: ActionStageId): KabutoFinisherPose {
  switch (stage) {
    case 'ONE_TWO_THREE':
      return 'COUNTDOWN';
    case 'ACTIVATION':
      return 'ZECTER_FLIP';
    case 'CLOCK_UP':
      return 'ENERGY_CHARGE';
    case 'KICK_PREP':
      return 'COUNTER_SPIN';
    case 'RIDER_KICK':
      return 'SPINNING_KICK';
    case 'IMPACT_FLASH':
      return 'IMPACT_KICK';
    case 'CLOCK_OVER':
      return 'HEAVEN_POINT';
    case 'FINAL_POSE':
      return 'HEAVEN_POINT';
  }
}

function getHeroPosition(stage: ActionStageId): { leftPct: number; bottomPct: number; scale: number } {
  switch (stage) {
    case 'ONE_TWO_THREE':
      return { leftPct: 24, bottomPct: 16, scale: 1.08 };
    case 'ACTIVATION':
      return { leftPct: 25, bottomPct: 16, scale: 1.1 };
    case 'CLOCK_UP':
      return { leftPct: 30, bottomPct: 16, scale: 1.08 };
    case 'KICK_PREP':
      return { leftPct: 44, bottomPct: 16, scale: 1.1 };
    case 'RIDER_KICK':
      return { leftPct: 51, bottomPct: 18, scale: 1.12 };
    case 'IMPACT_FLASH':
      return { leftPct: 52, bottomPct: 18, scale: 1.12 };
    case 'CLOCK_OVER':
      return { leftPct: 27, bottomPct: 16, scale: 1.08 };
    case 'FINAL_POSE':
      return { leftPct: 27, bottomPct: 16, scale: 1.1 };
  }
}

export const KabutoUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
  character,
  formMode = 'BASE',
  customImageUrl,
  skillName,
  speedMultiplier = 1,
  targetEnemies,
  allowAudio = true,
  onComplete,
}) => {
  const [phase, setPhase] = useState<CutscenePhase>('CHARGE');
  const [chargeCastOffStep, setChargeCastOffStep] = useState<0 | 1 | 2>(0); // 0 Masked Form, 1 Separating, 2 Rider Form
  const [stage, setStage] = useState<ActionStageId>('ONE_TWO_THREE');
  const [countdownNum, setCountdownNum] = useState<1 | 2 | 3>(1);
  const [fxTick, setFxTick] = useState(0);
  const [audioMuted, setAudioMuted] = useState(
    () => !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001
  );
  const completedRef = useRef(false);
  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;

  const scale = speedMultiplier >= 2 ? 0.62 : 1;

  const resolvedTargets: UltimateTargetEnemy[] = useMemo(
    () => (targetEnemies && targetEnemies.length > 0 ? targetEnemies.slice(0, 3) : [FALLBACK_CUTSCENE_ENEMY]),
    [targetEnemies]
  );

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  };

  useEffect(() => {
    completedRef.current = false;
    setPhase('CHARGE');
    setChargeCastOffStep(0);
    setStage('ONE_TWO_THREE');
    setCountdownNum(1);

    const playCue = (fn: () => void) => {
      if (allowAudio && !audioMutedRef.current && soundFx.getEffectiveVolume('ultimate') > 0.001) {
        fn();
      }
    };

    const timers: number[] = [];
    // Phase 1: Masked Form -> Cast Off armor plate separation -> Rider Form
    timers.push(
      window.setTimeout(() => {
        setChargeCastOffStep(1);
        playCue(() => soundFx.cutsceneCue('sparkle'));
      }, Math.round(240 * scale)),
      window.setTimeout(() => {
        setChargeCastOffStep(2);
      }, Math.round(480 * scale)),
      window.setTimeout(() => {
        setPhase('CUTIN');
        playCue(() => soundFx.ultimate());
      }, Math.round(PHASE_CUTIN_MS * scale)),
      window.setTimeout(() => {
        setPhase('ACTION');
        setStage('ONE_TWO_THREE');
        setCountdownNum(1);
        playCue(() => soundFx.cutsceneCue('sparkle'));
      }, Math.round(PHASE_ACTION_MS * scale)),
      // 1-2-3 Countdown steps inside Stage 1
      window.setTimeout(() => {
        setCountdownNum(2);
        playCue(() => soundFx.cutsceneCue('sparkle'));
      }, Math.round((PHASE_ACTION_MS + 310) * scale)),
      window.setTimeout(() => {
        setCountdownNum(3);
        playCue(() => soundFx.cutsceneCue('sparkle'));
      }, Math.round((PHASE_ACTION_MS + 620) * scale))
    );

    // Stages 2..8
    STAGE_TIMELINE.slice(1).forEach(({ stage: nextStage, offsetMs }) => {
      timers.push(
        window.setTimeout(() => {
          setStage(nextStage);
          if (nextStage === 'ACTIVATION' || nextStage === 'CLOCK_UP') {
            playCue(() => soundFx.cutsceneCue('sparkle'));
          } else if (nextStage === 'RIDER_KICK' || nextStage === 'IMPACT_FLASH') {
            playCue(() => soundFx.cutsceneCue('hit'));
          }
        }, Math.round((PHASE_ACTION_MS + offsetMs) * scale))
      );
    });

    // Complete cleanly at 7000ms
    timers.push(window.setTimeout(finishOnce, Math.round(KABUTO_ULTIMATE_DURATION_MS * scale)));

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, scale, allowAudio]);

  // 15 FPS deterministic pixel FX clock (~66ms)
  useEffect(() => {
    const id = window.setInterval(() => setFxTick((t) => (t + 1) % 60), 66);
    return () => window.clearInterval(id);
  }, []);

  const currentStageMeta = STAGE_TIMELINE.find((s) => s.stage === stage) ?? STAGE_TIMELINE[0];
  const isClockUpSlowMo = stage === 'CLOCK_UP' || stage === 'KICK_PREP' || stage === 'RIDER_KICK' || stage === 'IMPACT_FLASH';
  const isEnemyHit = stage === 'RIDER_KICK' || stage === 'IMPACT_FLASH';
  const heroPos = getHeroPosition(stage);
  const currentPose = getStagePose(stage);

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider Kabuto Rider Kick Ultimate"
      className={`fixed inset-0 z-[80] overflow-hidden select-none flex flex-col justify-between bg-[#050914] ${
        stage === 'IMPACT_FLASH' ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Audio & Skip controls */}
      <div className="absolute top-2.5 right-3 z-50 flex items-center gap-2">
        {allowAudio && (
          <button
            onClick={() => {
              soundFx.unlockAudio();
              setAudioMuted((prev) => !prev);
            }}
            aria-label={audioMuted ? 'เปิดเสียงท่าไม้ตาย' : 'ปิดเสียงท่าไม้ตาย'}
            className="inline-flex items-center justify-center p-1.5 bg-[#090F1E]/90 hover:bg-[#13203A] border border-sky-400/70 text-sky-200 cursor-pointer"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#090F1E]/90 hover:bg-[#13203A] border border-sky-300/80 text-sky-100 text-xs font-mono font-bold cursor-pointer"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* PHASE 1: CAST OFF — Separate Bulky Dark Metallic Gray Masked Form -> Rider Form */}
      {phase === 'CHARGE' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col items-center justify-center bg-[#060B18]">
          {/* Subtle crisp time-grid backdrop */}
          <div
            className="absolute inset-0 pointer-events-none opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(56,189,248,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.16) 1px, transparent 1px)',
              backgroundSize: '32px 32px',
            }}
          />

          <div className="relative w-56 h-56 sm:w-72 sm:h-72 flex items-center justify-center">
            {/* Crisp steel-cyan separation ring when armor detaches */}
            {chargeCastOffStep >= 1 && (
              <div
                className="absolute border-2 border-sky-300 pointer-events-none"
                style={{
                  width: chargeCastOffStep === 1 ? '170px' : '240px',
                  height: chargeCastOffStep === 1 ? '64px' : '82px',
                  opacity: chargeCastOffStep === 1 ? 0.95 : 0.25,
                }}
              />
            )}

            {/* Layer 1: Masked Form (step 0) -> Rider Form (steps 1 & 2) */}
            <div className="relative z-10 flex items-center justify-center">
              <PixelPoseCanvas
                pose={chargeCastOffStep === 0 ? 'MASKED_FORM' : 'COUNTDOWN'}
                heightPx={180}
              />
            </div>

            {/* Layer 4: Detached dark metallic gray Masked Form armor plates flying outward */}
            {chargeCastOffStep >= 1 && (
              <div className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center">
                <ArmorPlateCanvas
                  plate="SHOULDER_L"
                  scale={3.6}
                  style={{
                    position: 'absolute',
                    transform:
                      chargeCastOffStep === 1
                        ? 'translate(-56px, -22px) rotate(-14deg)'
                        : 'translate(-128px, -46px) rotate(-32deg)',
                    opacity: chargeCastOffStep === 1 ? 1 : 0.22,
                  }}
                />
                <ArmorPlateCanvas
                  plate="SHOULDER_L"
                  scale={3.6}
                  style={{
                    position: 'absolute',
                    transform:
                      chargeCastOffStep === 1
                        ? 'translate(56px, -22px) rotate(14deg) scaleX(-1)'
                        : 'translate(128px, -46px) rotate(32deg) scaleX(-1)',
                    opacity: chargeCastOffStep === 1 ? 1 : 0.22,
                  }}
                />
                <ArmorPlateCanvas
                  plate="HELMET_VISOR"
                  scale={3.4}
                  style={{
                    position: 'absolute',
                    transform:
                      chargeCastOffStep === 1
                        ? 'translate(0px, -68px)'
                        : 'translate(24px, -118px) rotate(18deg)',
                    opacity: chargeCastOffStep === 1 ? 1 : 0.2,
                  }}
                />
                <ArmorPlateCanvas
                  plate="CHEST_L"
                  scale={3.5}
                  style={{
                    position: 'absolute',
                    transform:
                      chargeCastOffStep === 1
                        ? 'translate(-44px, 28px)'
                        : 'translate(-108px, 68px) rotate(-24deg)',
                    opacity: chargeCastOffStep === 1 ? 1 : 0.18,
                  }}
                />
                <ArmorPlateCanvas
                  plate="GAUNTLET"
                  scale={3.4}
                  style={{
                    position: 'absolute',
                    transform:
                      chargeCastOffStep === 1
                        ? 'translate(62px, 26px)'
                        : 'translate(132px, 56px) rotate(28deg)',
                    opacity: chargeCastOffStep === 1 ? 1 : 0.18,
                  }}
                />
              </div>
            )}
          </div>

          <div className="mt-2 px-4 py-1 bg-[#0A1326]/95 border border-sky-400/80 text-center">
            <div
              className="text-sm sm:text-xl font-black tracking-[0.18em] text-sky-200"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {chargeCastOffStep === 0 ? 'MASKED FORM' : 'CAST OFF! CHANGE BEETLE!'}
            </div>
            <div className="text-[10px] sm:text-xs font-mono text-slate-300 tracking-widest">
              {chargeCastOffStep === 0 ? 'HEAVY ARMOR LOCKED' : 'RIDER FORM ENGAGED'}
            </div>
          </div>
        </div>
      )}

      {/* PHASE 2: TOKUSATSU CUT-IN */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#050814]">
          <div className="h-11 sm:h-14 bg-black border-b border-sky-400/50 flex items-center justify-center gap-3">
            <img
              src={KABUTO_EMBLEM}
              alt="Kabuto Emblem"
              className="w-6 h-6 sm:w-8 sm:h-8 object-contain"
              style={{ imageRendering: 'pixelated' }}
            />
            <span
              className="text-sm sm:text-2xl font-black tracking-[0.2em] text-sky-200"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {skillName.toUpperCase()}
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#040712]">
            {/* Upper-left Crimson Kabuto panel */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#450A0A] via-[#991B1B]/80 to-[#0F172A]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 28%, 0 74%)' }}
            >
              <div className="absolute left-[4%] sm:left-[7%] top-[4%] w-[56vw] sm:w-[420px] max-w-[440px] h-[66%]">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="FACE"
                  accentPrimary="#DC2626"
                  accentSecondary="#38BDF8"
                />
              </div>
            </div>

            {/* Lower-right Electric Blue/Slate Clock Up panel */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#082F49] via-[#0F172A] to-[#1E293B]"
              style={{ clipPath: 'polygon(0 74%, 100% 28%, 100% 100%, 0 100%)' }}
            >
              <div className="absolute right-[4%] sm:right-[6%] bottom-[4%] w-[68vw] sm:w-[500px] max-w-[520px] h-[64%]">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="BELT_FOOT"
                  accentPrimary="#38BDF8"
                  accentSecondary="#E0F2FE"
                />
              </div>
            </div>

            {/* Crisp diagonal Kabuto ribbon */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[142%] z-30 pointer-events-none -rotate-[13deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="py-2 sm:py-3 border-y-4 border-sky-200 flex flex-col items-center justify-center"
                  style={{
                    background: 'linear-gradient(90deg, #7F1D1D 0%, #DC2626 32%, #0EA5E9 68%, #0C4A6E 100%)',
                  }}
                >
                  <span
                    className="text-xl sm:text-4xl md:text-5xl font-black italic tracking-[0.14em] text-white"
                    style={{
                      fontFamily: 'var(--font-display)',
                      WebkitTextStroke: '1.5px #090A0F',
                      textShadow: '3px 3px 0 #090A0F',
                    }}
                  >
                    RIDER KICK!
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="h-10 sm:h-12 bg-black border-t border-sky-400/50 flex items-center justify-center">
            <span
              className="text-xs sm:text-xl font-bold tracking-[0.22em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAMEN RIDER KABUTO
            </span>
          </div>
        </div>
      )}

      {/* PHASE 3: 8-STAGE CLOCK UP & RIDER KICK SEQUENCE (8 independent layers, zero blur) */}
      {phase === 'ACTION' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          {/* Top Stage Header */}
          <div className="relative z-[42] mx-3 sm:mx-8 mt-2.5 flex items-center justify-between px-3 py-1 bg-[#081020]/90 border border-sky-400/70">
            <div className="flex items-center gap-2">
              <img
                src={KABUTO_EMBLEM}
                alt="Kabuto"
                className="w-4 h-4 sm:w-5 sm:h-5 object-contain"
                style={{ imageRendering: 'pixelated' }}
              />
              <span className="text-[10px] sm:text-xs font-mono font-bold tracking-wider text-sky-200">
                {currentStageMeta.label}
              </span>
            </div>
            <span className="text-[10px] sm:text-xs font-mono font-bold text-rose-300 pr-20 sm:pr-24">
              {isClockUpSlowMo ? 'CLOCK UP · SLOW MOTION' : stage === 'CLOCK_OVER' ? 'CLOCK OVER' : 'RIDER FORM'}
            </span>
          </div>

          {/* Battle Stage Viewport */}
          <div
            className="relative flex-1 min-h-0 overflow-hidden"
            style={{
              background: isClockUpSlowMo
                ? 'linear-gradient(180deg, #071226 0%, #0C213D 58%, #07101F 100%)'
                : 'linear-gradient(180deg, #1E1B24 0%, #27222B 58%, #11131A 100%)',
            }}
          >
            {/* Subtle Floor Plane */}
            <div
              className="absolute inset-x-0 bottom-0 h-[24%] pointer-events-none border-t"
              style={{
                borderColor: isClockUpSlowMo ? 'rgba(56,189,248,0.45)' : 'rgba(148,163,184,0.3)',
                background: isClockUpSlowMo
                  ? 'linear-gradient(180deg, #0E2A4A 0%, #06101E 100%)'
                  : 'linear-gradient(180deg, #27272A 0%, #09090B 100%)',
              }}
            />

            {/* Layer 6: Speed Trails & Crisp Time Distortion Lines (Clock Up / Kick only) */}
            {isClockUpSlowMo && (
              <div className="absolute inset-0 z-[22] pointer-events-none overflow-hidden">
                {SPEED_TRAILS.map((t) => {
                  const left = ((t.offset - fxTick * (stage === 'RIDER_KICK' ? t.speed * 0.65 : t.speed * 0.25)) % 140 + 140) % 140 - 25;
                  return (
                    <div
                      key={t.id}
                      className="absolute"
                      style={{
                        top: `${t.topPct}%`,
                        left: `${left}%`,
                        width: `${t.widthPct}%`,
                        height: `${t.heightPx}px`,
                        backgroundColor: t.color,
                        opacity: stage === 'RIDER_KICK' ? 0.72 : 0.42,
                      }}
                    />
                  );
                })}
                {/* Crisp subtle horizontal time-distortion tint bars */}
                <div
                  className="absolute inset-x-0 h-[3px] bg-sky-200/35"
                  style={{ top: `${(fxTick * 9) % 100}%` }}
                />
                <div
                  className="absolute inset-x-0 h-[2px] bg-cyan-300/30"
                  style={{ top: `${(fxTick * 13 + 47) % 100}%` }}
                />
              </div>
            )}

            {/* Target Opponent(s) on right side */}
            <div className="absolute right-[10%] sm:right-[15%] bottom-[16%] z-[25] flex items-end gap-2">
              {resolvedTargets.map((target, idx) => {
                const isPrimary = idx === 0;
                const sz = isPrimary ? (target.enemyDef?.isBoss ? 156 : 138) : 104;
                return (
                  <div
                    key={`${target.name}-${idx}`}
                    className={`relative flex flex-col items-center ${!isPrimary ? 'hidden sm:flex opacity-85' : ''}`}
                    style={{
                      filter: isClockUpSlowMo && !isEnemyHit ? 'saturate(0.45) brightness(0.85)' : undefined,
                      transform:
                        stage === 'IMPACT_FLASH'
                          ? 'translateX(12px)'
                          : stage === 'RIDER_KICK'
                            ? 'translateX(5px)'
                            : undefined,
                    }}
                  >
                    {target.isRivalRider && target.charDef ? (
                      <PixelSprite
                        character={target.charDef}
                        mode="BATTLE"
                        anim={isEnemyHit ? 'DAMAGE' : 'IDLE'}
                        size={sz}
                        formMode={target.formMode || 'BASE'}
                        flipX
                      />
                    ) : (
                      <PixelSprite
                        enemy={target.enemyDef}
                        anim={isEnemyHit ? 'DAMAGE' : 'IDLE'}
                        size={sz}
                      />
                    )}
                    <div className="mt-1 px-2 py-0.5 bg-black/85 border border-sky-400/50 text-[9px] sm:text-[10px] font-mono font-bold text-slate-200 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Layer 5: Clock Up Crisp Afterimages (multiple cyan/blue silhouettes) */}
            {(stage === 'CLOCK_UP' || stage === 'KICK_PREP' || stage === 'RIDER_KICK' || stage === 'CLOCK_OVER') && (
              <div className="absolute inset-0 z-[28] pointer-events-none">
                {[1, 2, 3].map((g) => {
                  const spread = stage === 'RIDER_KICK' ? g * 7.2 : stage === 'CLOCK_OVER' ? g * 3.5 : g * 5.2;
                  const op = stage === 'CLOCK_OVER' ? 0.16 / g : stage === 'RIDER_KICK' ? 0.45 / g : 0.34 / g;
                  return (
                    <div
                      key={g}
                      className="absolute"
                      style={{
                        left: `${heroPos.leftPct - spread}%`,
                        bottom: `${heroPos.bottomPct}%`,
                        transform: `translateX(-50%) scale(${heroPos.scale})`,
                        opacity: op,
                      }}
                    >
                      <PixelPoseCanvas pose={currentPose} heightPx={164} tintOnly />
                    </div>
                  );
                })}
              </div>
            )}

            {/* Layer 1: Kabuto Character (fixed uniform pixel scale, crisp nearest-neighbor) */}
            <div
              className="absolute z-[32]"
              style={{
                left: `${heroPos.leftPct}%`,
                bottom: `${heroPos.bottomPct}%`,
                transform: `translateX(-50%) scale(${heroPos.scale})`,
                transition: 'left 260ms steps(6), bottom 180ms steps(4)',
              }}
            >
              <PixelPoseCanvas pose={currentPose} heightPx={164} />

              {/* Layer 2: Subtle Helmet / Blue Compound-Eye Reflection Glint */}
              {(stage === 'ONE_TWO_THREE' || stage === 'FINAL_POSE') && fxTick % 8 < 3 && (
                <div
                  className="absolute bg-white pointer-events-none"
                  style={{
                    top: '23%',
                    left: '56%',
                    width: '5px',
                    height: '5px',
                  }}
                />
              )}

              {/* Layer 3: Kabuto Zecter Belt Flash (ONE! TWO! THREE! & Flip Activation) */}
              {(stage === 'ONE_TWO_THREE' || stage === 'ACTIVATION') && (
                <div
                  className="absolute pointer-events-none border-2"
                  style={{
                    top: '55%',
                    left: '34%',
                    width: stage === 'ACTIVATION' ? '36px' : '22px',
                    height: stage === 'ACTIVATION' ? '14px' : '10px',
                    borderColor: stage === 'ACTIVATION' ? '#E0F2FE' : '#38BDF8',
                    backgroundColor: stage === 'ACTIVATION' ? 'rgba(224,242,254,0.45)' : 'rgba(56,189,248,0.28)',
                  }}
                />
              )}
            </div>

            {/* Layer 7: Controlled Rider Kick Energy (leg glow ring during prep/kick, NO fire/magic) */}
            {(stage === 'KICK_PREP' || stage === 'RIDER_KICK') && (
              <div
                className="absolute z-[34] pointer-events-none"
                style={{
                  left: `${heroPos.leftPct + (stage === 'RIDER_KICK' ? 10 : 4)}%`,
                  bottom: `${heroPos.bottomPct + (stage === 'RIDER_KICK' ? 12 : 4)}%`,
                }}
              >
                <div
                  className="border-2 border-cyan-200"
                  style={{
                    width: stage === 'RIDER_KICK' ? '64px' : '42px',
                    height: stage === 'RIDER_KICK' ? '26px' : '18px',
                    backgroundColor: 'rgba(56,189,248,0.24)',
                    transform: stage === 'RIDER_KICK' ? 'rotate(-18deg)' : 'rotate(0deg)',
                  }}
                />
              </div>
            )}

            {/* Layer 8: Controlled Impact Flash — radial blue-white shockwaves + crisp pixel shards (NO Tachyon explosion!) */}
            {stage === 'IMPACT_FLASH' && (
              <div
                className="absolute z-[36] pointer-events-none flex items-center justify-center"
                style={{
                  left: '68%',
                  bottom: '34%',
                  transform: 'translate(-50%, 50%)',
                }}
              >
                <div
                  className="absolute border-4 border-white"
                  style={{
                    width: `${82 + (fxTick % 4) * 20}px`,
                    height: `${82 + (fxTick % 4) * 20}px`,
                    transform: 'rotate(45deg)',
                  }}
                />
                <div
                  className="absolute border-2 border-sky-300"
                  style={{
                    width: `${118 + (fxTick % 4) * 24}px`,
                    height: `${118 + (fxTick % 4) * 24}px`,
                    borderRadius: '9999px',
                  }}
                />
                <div className="absolute w-10 h-10 bg-white border-2 border-sky-300 rotate-45" />
                {IMPACT_SHARDS.map((s) => {
                  const dist = 28 + (fxTick % 5) * 18;
                  return (
                    <div
                      key={s.id}
                      className="absolute"
                      style={{
                        width: `${s.size}px`,
                        height: `${s.size}px`,
                        backgroundColor: s.color,
                        transform: `translate(${Math.round(s.dx * dist)}px, ${Math.round(s.dy * dist)}px)`,
                      }}
                    />
                  );
                })}
              </div>
            )}

            {/* Crisp Callout Badges */}
            {stage === 'ONE_TWO_THREE' && (
              <div className="absolute z-[40] left-[12%] sm:left-[18%] top-[18%] flex items-center gap-2 pointer-events-none">
                {(['ONE!', 'TWO!', 'THREE!'] as const).map((word, idx) => {
                  const active = countdownNum === idx + 1;
                  const done = countdownNum > idx + 1;
                  return (
                    <div
                      key={word}
                      className={`px-2.5 sm:px-4 py-1 border-2 font-black italic text-sm sm:text-2xl tracking-wider ${
                        active
                          ? 'bg-sky-500 border-white text-white scale-110'
                          : done
                            ? 'bg-slate-800 border-sky-400 text-sky-200'
                            : 'bg-slate-950/80 border-slate-700 text-slate-500'
                      }`}
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {word}
                    </div>
                  );
                })}
              </div>
            )}

            {(stage === 'CLOCK_UP' || stage === 'RIDER_KICK' || stage === 'CLOCK_OVER' || stage === 'FINAL_POSE') && (
              <div className="absolute z-[40] left-1/2 -translate-x-1/2 top-[12%] pointer-events-none">
                <div
                  className="px-4 sm:px-6 py-1 border-2 border-sky-200 bg-[#07152B]/90 font-black italic text-base sm:text-3xl tracking-[0.14em] text-white whitespace-nowrap"
                  style={{
                    fontFamily: 'var(--font-display)',
                    textShadow: '2px 2px 0 #020617',
                  }}
                >
                  {stage === 'CLOCK_UP'
                    ? 'CLOCK UP!'
                    : stage === 'RIDER_KICK'
                      ? 'RIDER KICK!'
                      : stage === 'CLOCK_OVER'
                        ? 'CLOCK OVER'
                        : 'WALKING THE PATH OF HEAVEN'}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Stage Progress Strip */}
          <div className="relative z-[42] mx-3 sm:mx-8 mb-2.5 flex items-center gap-1">
            {STAGE_TIMELINE.map((s) => {
              const active = s.stage === stage;
              const passed = STAGE_TIMELINE.indexOf(s) < STAGE_TIMELINE.findIndex((x) => x.stage === stage);
              return (
                <div
                  key={s.stage}
                  className={`flex-1 h-1.5 border ${
                    active
                      ? 'bg-sky-300 border-white'
                      : passed
                        ? 'bg-red-600 border-red-400'
                        : 'bg-slate-900 border-slate-700'
                  }`}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
