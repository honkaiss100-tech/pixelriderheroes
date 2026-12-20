import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import {
  KIVA_BAT_EMBLEM,
  KIVA_CATENA_CHAIN,
  KIVA_KIVAT_BAT,
} from '../data/kivaAnimSprites';
import {
  KIVA_FINISHER_SPRITES,
  KivaFinisherPose,
} from '../data/kivaFinisherSprites';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  RiderCinemaPanelCanvas,
  UltimateTargetEnemy,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

type CutscenePhase = 'CHARGE' | 'CUTIN' | 'ACTION';
type ActionFrameId =
  | 'WAKE_UP'
  | 'HELLS_GATE_RELEASE'
  | 'POWER_AWAKENING'
  | 'JUMP_PREP'
  | 'TAKEOFF'
  | 'RIDER_KICK'
  | 'BAT_IMPACT'
  | 'LANDING'
  | 'FINISH_POSE';

const KIVA_EMBLEM = '/assets/emblems/09_kiva.png';

// Total duration: 6600ms (strictly inside 5–7s spec)
// CHARGE (0–580ms) + CUTIN (580–1300ms) + ACTION (1300–6600ms = 5300ms)
const PHASE_CUTIN_MS = 580;
const PHASE_ACTION_MS = 1300;
export const KIVA_ULTIMATE_DURATION_MS = 6600;

const FRAME_TIMELINE: Array<{
  frame: ActionFrameId;
  label: string;
  offsetMs: number;
}> = [
  { frame: 'WAKE_UP', label: '01 · WAKE UP', offsetMs: 0 },
  { frame: 'HELLS_GATE_RELEASE', label: "02 · HELL'S GATE RELEASE", offsetMs: 560 },
  { frame: 'POWER_AWAKENING', label: '03 · POWER AWAKENING', offsetMs: 1180 },
  { frame: 'JUMP_PREP', label: '04 · JUMP PREPARATION', offsetMs: 1740 },
  { frame: 'TAKEOFF', label: '05 · TAKEOFF', offsetMs: 2220 },
  { frame: 'RIDER_KICK', label: '06 · DARKNESS MOON BREAK', offsetMs: 2800 },
  { frame: 'BAT_IMPACT', label: '07 · BAT-SHAPED IMPACT', offsetMs: 3440 },
  { frame: 'LANDING', label: '08 · LANDING', offsetMs: 4160 },
  { frame: 'FINISH_POSE', label: '09 · FINISH POSE', offsetMs: 4720 },
];

export function getKivaUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(KIVA_ULTIMATE_DURATION_MS * scale);
}

const IMPACT_SHARDS = Array.from({ length: 12 }, (_, idx) => {
  const angle = (idx * Math.PI * 2) / 12;
  return {
    id: idx,
    dx: Math.cos(angle),
    dy: Math.sin(angle),
    size: idx % 2 === 0 ? 6 : 4,
    color: idx % 4 === 0 ? '#FACC15' : idx % 2 === 0 ? '#EF4444' : '#991B1B',
  };
});

// Offscreen nearest-neighbor pixel canvas cache (Ex-Aid pipeline standard)
const kivaFinisherCache = new Map<KivaFinisherPose, HTMLCanvasElement>();
const kivaLayerCache = new Map<'CHAIN' | 'KIVAT' | 'EMBLEM', HTMLCanvasElement>();

function getKivaFinisherCanvas(pose: KivaFinisherPose): HTMLCanvasElement | null {
  const cached = kivaFinisherCache.get(pose);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const frame = KIVA_FINISHER_SPRITES[pose];
  if (!frame) return null;
  const cvs = document.createElement('canvas');
  cvs.width = frame.width;
  cvs.height = frame.height;
  const ctx = cvs.getContext('2d');
  if (!ctx) return null;
  for (let r = 0; r < frame.height; r++) {
    for (let c = 0; c < frame.width; c++) {
      const hex = frame.matrix[r]?.[c];
      if (!hex) continue;
      ctx.fillStyle = hex;
      ctx.fillRect(c, r, 1, 1);
    }
  }
  kivaFinisherCache.set(pose, cvs);
  return cvs;
}

function getLayerCanvas(kind: 'CHAIN' | 'KIVAT' | 'EMBLEM'): HTMLCanvasElement | null {
  const cached = kivaLayerCache.get(kind);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const mat =
    kind === 'CHAIN' ? KIVA_CATENA_CHAIN : kind === 'KIVAT' ? KIVA_KIVAT_BAT : KIVA_BAT_EMBLEM;
  const cvs = document.createElement('canvas');
  cvs.width = mat[0].length;
  cvs.height = mat.length;
  const ctx = cvs.getContext('2d');
  if (!ctx) return null;
  for (let r = 0; r < mat.length; r++) {
    for (let c = 0; c < mat[0].length; c++) {
      const hex = mat[r]?.[c];
      if (!hex) continue;
      ctx.fillStyle = hex;
      ctx.fillRect(c, r, 1, 1);
    }
  }
  kivaLayerCache.set(kind, cvs);
  return cvs;
}

const PixelPoseCanvas: React.FC<{
  pose: KivaFinisherPose;
  heightPx: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({ pose, heightPx, className = '', style }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frame = KIVA_FINISHER_SPRITES[pose];
  const scale = heightPx / 64;
  const w = Math.max(16, Math.round((frame?.width ?? 48) * scale));
  const h = Math.max(16, Math.round((frame?.height ?? 64) * scale));

  useEffect(() => {
    const cvs = canvasRef.current;
    const src = getKivaFinisherCanvas(pose);
    if (!cvs || !src) return;
    cvs.width = src.width;
    cvs.height = src.height;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, src.width, src.height);
    ctx.drawImage(src, 0, 0);
  }, [pose]);

  return (
    <canvas
      ref={canvasRef}
      width={frame?.width ?? 48}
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

const LayerSpriteCanvas: React.FC<{
  kind: 'CHAIN' | 'KIVAT' | 'EMBLEM';
  scale: number;
  style?: React.CSSProperties;
}> = ({ kind, scale, style }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mat =
    kind === 'CHAIN' ? KIVA_CATENA_CHAIN : kind === 'KIVAT' ? KIVA_KIVAT_BAT : KIVA_BAT_EMBLEM;
  const w = mat[0].length;
  const h = mat.length;

  useEffect(() => {
    const cvs = canvasRef.current;
    const src = getLayerCanvas(kind);
    if (!cvs || !src) return;
    cvs.width = w;
    cvs.height = h;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0);
  }, [kind, w, h]);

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

function getFramePose(frame: ActionFrameId): KivaFinisherPose {
  switch (frame) {
    case 'WAKE_UP':
      return 'WAKE_UP_SCAN';
    case 'HELLS_GATE_RELEASE':
    case 'POWER_AWAKENING':
      return 'HELLS_GATE';
    case 'JUMP_PREP':
      return 'JUMP_PREP';
    case 'TAKEOFF':
      return 'TAKEOFF';
    case 'RIDER_KICK':
      return 'FLYING_KICK';
    case 'BAT_IMPACT':
      return 'IMPACT_KICK';
    case 'LANDING':
      return 'LANDING';
    case 'FINISH_POSE':
      return 'FINISH_POSE';
  }
}

function getHeroPosition(frame: ActionFrameId): { leftPct: number; bottomPct: number; scale: number } {
  switch (frame) {
    case 'WAKE_UP':
      return { leftPct: 24, bottomPct: 16, scale: 1.08 };
    case 'HELLS_GATE_RELEASE':
      return { leftPct: 26, bottomPct: 16, scale: 1.1 };
    case 'POWER_AWAKENING':
      return { leftPct: 26, bottomPct: 16, scale: 1.12 };
    case 'JUMP_PREP':
      return { leftPct: 28, bottomPct: 14, scale: 1.08 };
    case 'TAKEOFF':
      return { leftPct: 36, bottomPct: 44, scale: 1.08 };
    case 'RIDER_KICK':
      return { leftPct: 50, bottomPct: 26, scale: 1.14 };
    case 'BAT_IMPACT':
      return { leftPct: 52, bottomPct: 17, scale: 1.12 };
    case 'LANDING':
      return { leftPct: 32, bottomPct: 15, scale: 1.08 };
    case 'FINISH_POSE':
      return { leftPct: 26, bottomPct: 16, scale: 1.08 };
  }
}

export const KivaUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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
  const [frame, setFrame] = useState<ActionFrameId>('WAKE_UP');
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
    setFrame('WAKE_UP');

    const playCue = (fn: () => void) => {
      if (allowAudio && !audioMutedRef.current && soundFx.getEffectiveVolume('ultimate') > 0.001) {
        fn();
      }
    };

    const timers: number[] = [];
    timers.push(
      window.setTimeout(() => {
        setPhase('CUTIN');
        playCue(() => soundFx.ultimate());
      }, Math.round(PHASE_CUTIN_MS * scale)),
      window.setTimeout(() => {
        setPhase('ACTION');
        setFrame('WAKE_UP');
        playCue(() => soundFx.cutsceneCue('sparkle'));
      }, Math.round(PHASE_ACTION_MS * scale))
    );

    FRAME_TIMELINE.slice(1).forEach(({ frame: nextFrame, offsetMs }) => {
      timers.push(
        window.setTimeout(() => {
          setFrame(nextFrame);
          if (nextFrame === 'HELLS_GATE_RELEASE' || nextFrame === 'POWER_AWAKENING') {
            playCue(() => soundFx.cutsceneCue('sparkle'));
          } else if (nextFrame === 'RIDER_KICK' || nextFrame === 'BAT_IMPACT') {
            playCue(() => soundFx.cutsceneCue('hit'));
          }
        }, Math.round((PHASE_ACTION_MS + offsetMs) * scale))
      );
    });

    timers.push(window.setTimeout(finishOnce, Math.round(KIVA_ULTIMATE_DURATION_MS * scale)));

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, scale, allowAudio]);

  // 15 FPS deterministic pixel FX clock (~66ms, matching Ex-Aid standard)
  useEffect(() => {
    const id = window.setInterval(() => setFxTick((t) => (t + 1) % 60), 66);
    return () => window.clearInterval(id);
  }, []);

  const currentMeta = FRAME_TIMELINE.find((s) => s.frame === frame) ?? FRAME_TIMELINE[0];
  const isNightfall = frame === 'TAKEOFF' || frame === 'RIDER_KICK' || frame === 'BAT_IMPACT';
  const isEnemyHit = frame === 'RIDER_KICK' || frame === 'BAT_IMPACT';
  const heroPos = getHeroPosition(frame);
  const currentPose = getFramePose(frame);

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider Kiva Darkness Moon Break"
      className={`fixed inset-0 z-[80] overflow-hidden select-none flex flex-col justify-between bg-[#090509] ${
        frame === 'BAT_IMPACT' ? 'animate-arena-shake' : ''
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
            className="inline-flex items-center justify-center p-1.5 bg-[#16080E]/90 hover:bg-[#2B0F1A] border border-red-500/70 text-red-200 cursor-pointer"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#16080E]/90 hover:bg-[#2B0F1A] border border-amber-300/80 text-amber-100 text-xs font-mono font-bold cursor-pointer"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* PHASE 1: WAKE UP CHARGE (Kivat Bat III) */}
      {phase === 'CHARGE' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col items-center justify-center bg-[#0B060A]">
          <div
            className="absolute inset-0 pointer-events-none opacity-25"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(220,38,38,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(250,204,21,0.12) 1px, transparent 1px)',
              backgroundSize: '32px 32px',
            }}
          />

          <div className="relative w-56 h-56 sm:w-72 sm:h-72 flex items-center justify-center">
            {/* Layer 3: Kivat Bat III hovering beside Wake Up Fuestle */}
            <LayerSpriteCanvas
              kind="KIVAT"
              scale={4.2}
              style={{
                position: 'absolute',
                top: `${26 + (fxTick % 4 < 2 ? -4 : 4)}px`,
                right: '24px',
              }}
            />
            <div className="relative z-10">
              <PixelPoseCanvas pose="WAKE_UP_SCAN" heightPx={172} />
            </div>
          </div>

          <div className="mt-2 px-4 py-1 bg-[#1A080C]/95 border border-red-500/80 text-center">
            <div
              className="text-sm sm:text-xl font-black tracking-[0.18em] text-amber-200"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              WAKE UP!
            </div>
            <div className="text-[10px] sm:text-xs font-mono text-red-300 tracking-widest">
              KIVAT BAT III · FUESTLE ACTIVE
            </div>
          </div>
        </div>
      )}

      {/* PHASE 2: TOKUSATSU CUT-IN */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#080408]">
          <div className="h-11 sm:h-14 bg-black border-b border-red-600/50 flex items-center justify-center gap-3">
            <img
              src={KIVA_EMBLEM}
              alt="Kiva Emblem"
              className="w-6 h-6 sm:w-8 sm:h-8 object-contain"
              style={{ imageRendering: 'pixelated' }}
            />
            <span
              className="text-sm sm:text-2xl font-black tracking-[0.2em] text-amber-200"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {skillName.toUpperCase()}
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#080408]">
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#450A0A] via-[#7F1D1D]/85 to-[#09090B]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 26%, 0 74%)' }}
            >
              <div className="absolute left-[4%] sm:left-[7%] top-[4%] w-[56vw] sm:w-[420px] max-w-[440px] h-[66%]">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="FACE"
                  accentPrimary="#DC2626"
                  accentSecondary="#FACC15"
                />
              </div>
            </div>

            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#18181B] via-[#3B0712] to-[#090509]"
              style={{ clipPath: 'polygon(0 74%, 100% 26%, 100% 100%, 0 100%)' }}
            >
              <div className="absolute right-[4%] sm:right-[6%] bottom-[4%] w-[68vw] sm:w-[500px] max-w-[520px] h-[64%]">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="BELT_FOOT"
                  accentPrimary="#EF4444"
                  accentSecondary="#CBD5E1"
                />
              </div>
            </div>

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[142%] z-30 pointer-events-none -rotate-[13deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="py-2 sm:py-3 border-y-4 border-amber-200 flex flex-col items-center justify-center"
                  style={{
                    background: 'linear-gradient(90deg, #18181B 0%, #7F1D1D 32%, #DC2626 65%, #18181B 100%)',
                  }}
                >
                  <span
                    className="text-xl sm:text-4xl md:text-5xl font-black italic tracking-[0.12em] text-amber-200"
                    style={{
                      fontFamily: 'var(--font-display)',
                      WebkitTextStroke: '1.5px #090A0F',
                      textShadow: '3px 3px 0 #090A0F',
                    }}
                  >
                    DARKNESS MOON BREAK!
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="h-10 sm:h-12 bg-black border-t border-red-600/50 flex items-center justify-center">
            <span
              className="text-xs sm:text-xl font-bold tracking-[0.22em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAMEN RIDER KIVA
            </span>
          </div>
        </div>
      )}

      {/* PHASE 3: 9-FRAME DARKNESS MOON BREAK (6 Independent Layers, Zero Blur) */}
      {phase === 'ACTION' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          <div className="relative z-[42] mx-3 sm:mx-8 mt-2.5 flex items-center justify-between px-3 py-1 bg-[#14070B]/90 border border-red-600/70">
            <div className="flex items-center gap-2">
              <img
                src={KIVA_EMBLEM}
                alt="Kiva"
                className="w-4 h-4 sm:w-5 sm:h-5 object-contain"
                style={{ imageRendering: 'pixelated' }}
              />
              <span className="text-[10px] sm:text-xs font-mono font-bold tracking-wider text-amber-200">
                {currentMeta.label}
              </span>
            </div>
            <span className="text-[10px] sm:text-xs font-mono font-bold text-red-300 pr-20 sm:pr-24">
              {isNightfall ? 'MOONLIGHT NIGHTFALL' : "HELL'S GATE"}
            </span>
          </div>

          {/* Stage Backdrop — subtle crimson moon sky during takeoff/kick */}
          <div
            className="relative flex-1 min-h-0 overflow-hidden"
            style={{
              background: isNightfall
                ? 'linear-gradient(180deg, #1E0712 0%, #3F0A17 48%, #0F080C 100%)'
                : 'linear-gradient(180deg, #161016 0%, #24131A 58%, #0D080B 100%)',
            }}
          >
            {/* Subtle Pixel Crescent Moon (no blurry halos) */}
            {isNightfall && (
              <div className="absolute right-[22%] top-[10%] z-[20] pointer-events-none">
                <div className="relative w-24 h-24 sm:w-32 sm:h-32 rounded-full bg-red-600 border-2 border-red-300">
                  <div className="absolute -left-3 -top-2 w-24 h-24 sm:w-32 sm:h-32 rounded-full bg-[#240713]" />
                </div>
              </div>
            )}

            {/* Arena Floor */}
            <div
              className="absolute inset-x-0 bottom-0 h-[24%] pointer-events-none border-t border-red-700/40"
              style={{
                background: 'linear-gradient(180deg, #211014 0%, #090507 100%)',
              }}
            />

            {/* Target Opponent(s) */}
            <div className="absolute right-[10%] sm:right-[15%] bottom-[16%] z-[25] flex items-end gap-2">
              {resolvedTargets.map((target, idx) => {
                const isPrimary = idx === 0;
                const sz = isPrimary ? (target.enemyDef?.isBoss ? 156 : 138) : 104;
                return (
                  <div
                    key={`${target.name}-${idx}`}
                    className={`relative flex flex-col items-center ${!isPrimary ? 'hidden sm:flex opacity-85' : ''}`}
                    style={{
                      transform:
                        frame === 'BAT_IMPACT'
                          ? 'translateX(12px)'
                          : frame === 'RIDER_KICK'
                            ? 'translateX(6px)'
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
                    <div className="mt-1 px-2 py-0.5 bg-black/85 border border-red-600/50 text-[9px] sm:text-[10px] font-mono font-bold text-red-100 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Layer 5: Red Energy Aura / Bat Speed Trails during takeoff & kick */}
            {(frame === 'TAKEOFF' || frame === 'RIDER_KICK') && (
              <div className="absolute inset-0 z-[28] pointer-events-none">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="absolute bg-red-600/50 h-[3px]"
                    style={{
                      left: `${heroPos.leftPct - 12 - i * 6}%`,
                      bottom: `${heroPos.bottomPct + 14 + i * 8}%`,
                      width: `${14 - i * 2}%`,
                      transform: frame === 'TAKEOFF' ? 'rotate(-36deg)' : 'rotate(18deg)',
                    }}
                  />
                ))}
              </div>
            )}

            {/* Layer 1: Kiva Character (Ex-Aid exact 64px pixel grid) */}
            <div
              className="absolute z-[32]"
              style={{
                left: `${heroPos.leftPct}%`,
                bottom: `${heroPos.bottomPct}%`,
                transform: `translateX(-50%) scale(${heroPos.scale})`,
                transition: 'left 260ms steps(6), bottom 220ms steps(5)',
              }}
            >
              <PixelPoseCanvas pose={currentPose} heightPx={164} />

              {/* Layer 3: Kivat Bat III accent during WAKE_UP */}
              {frame === 'WAKE_UP' && (
                <LayerSpriteCanvas
                  kind="KIVAT"
                  scale={3.0}
                  style={{
                    position: 'absolute',
                    top: '48%',
                    left: '58%',
                  }}
                />
              )}

              {/* Layer 2: Catena Restraint Chains separating outward (NO portal/giant gate!) */}
              {frame === 'HELLS_GATE_RELEASE' && (
                <>
                  <LayerSpriteCanvas
                    kind="CHAIN"
                    scale={3.4}
                    style={{
                      position: 'absolute',
                      top: '68%',
                      left: `${-36 - (fxTick % 4) * 8}px`,
                      transform: 'rotate(-16deg)',
                    }}
                  />
                  <LayerSpriteCanvas
                    kind="CHAIN"
                    scale={3.4}
                    style={{
                      position: 'absolute',
                      top: '64%',
                      right: `${-36 - (fxTick % 4) * 8}px`,
                      transform: 'rotate(16deg)',
                    }}
                  />
                </>
              )}

              {/* Layer 4: Hell's Gate crimson right-leg awakening focus ring */}
              {frame === 'POWER_AWAKENING' && (
                <div
                  className="absolute pointer-events-none border-2 border-red-400"
                  style={{
                    top: '66%',
                    left: '8%',
                    width: '38px',
                    height: '44px',
                    backgroundColor: 'rgba(220,38,38,0.25)',
                  }}
                />
              )}
            </div>

            {/* Layer 6: Bat-Shaped Energy Impact (NO generic spherical explosion!) */}
            {frame === 'BAT_IMPACT' && (
              <div
                className="absolute z-[36] pointer-events-none flex items-center justify-center"
                style={{
                  left: '70%',
                  bottom: '34%',
                  transform: 'translate(-50%, 50%)',
                }}
              >
                {/* Expanding Bat Emblem energy waves */}
                <LayerSpriteCanvas
                  kind="EMBLEM"
                  scale={5.4 + (fxTick % 4) * 1.1}
                  style={{
                    position: 'absolute',
                    opacity: 0.95,
                  }}
                />
                <LayerSpriteCanvas
                  kind="EMBLEM"
                  scale={7.2 + (fxTick % 4) * 1.4}
                  style={{
                    position: 'absolute',
                    opacity: 0.45,
                  }}
                />
                {/* Controlled crimson shockwave ring */}
                <div
                  className="absolute border-2 border-red-400 rounded-full"
                  style={{
                    width: `${112 + (fxTick % 4) * 26}px`,
                    height: `${112 + (fxTick % 4) * 26}px`,
                  }}
                />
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

            {/* Crisp Callout Banner */}
            {(frame === 'HELLS_GATE_RELEASE' || frame === 'RIDER_KICK' || frame === 'FINISH_POSE') && (
              <div className="absolute z-[40] left-1/2 -translate-x-1/2 top-[12%] pointer-events-none">
                <div
                  className="px-4 sm:px-6 py-1 border-2 border-amber-200 bg-[#1B070C]/92 font-black italic text-base sm:text-3xl tracking-[0.12em] text-amber-100 whitespace-nowrap"
                  style={{
                    fontFamily: 'var(--font-display)',
                    textShadow: '2px 2px 0 #090A0F',
                  }}
                >
                  {frame === 'HELLS_GATE_RELEASE'
                    ? "HELL'S GATE OPEN!"
                    : frame === 'RIDER_KICK'
                      ? 'DARKNESS MOON BREAK!'
                      : 'KIVA · COMPLETE'}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Frame Progress Strip */}
          <div className="relative z-[42] mx-3 sm:mx-8 mb-2.5 flex items-center gap-1">
            {FRAME_TIMELINE.map((s) => {
              const active = s.frame === frame;
              const passed = FRAME_TIMELINE.indexOf(s) < FRAME_TIMELINE.findIndex((x) => x.frame === frame);
              return (
                <div
                  key={s.frame}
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
      )}
    </div>
  );
};
