import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import { WFinisherPose, WFxSpriteKey } from '../data/wFinisherSprites';
import { drawWFxFrame, drawWPoseFrame } from '../utils/pixelSpriteRenderer';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  RiderCinemaPanelCanvas,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

type CutscenePhase = 'CHARGE' | 'CUTIN' | 'ACTION';

type WStoryStageId =
  | 'MEMORY_ACTIVATION'
  | 'ENERGY_CHARGE'
  | 'JUMP'
  | 'BODY_SPLIT'
  | 'CYCLONE_ATTACK'
  | 'JOKER_ATTACK'
  | 'IMPACT'
  | 'REUNION'
  | 'LANDING'
  | 'FINISH_POSE';

const W_EMBLEM_URL = '/assets/emblems/11_double.png';

// Total duration ~6200ms (strictly inside 5–7s spec)
const PHASE_CUTIN_MS = 700;
const PHASE_ACTION_MS = 1600;
export const W_ULTIMATE_DURATION_MS = 6200;

export function getWUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(W_ULTIMATE_DURATION_MS * scale);
}

const STORYBOARD_TIMELINE: Array<{
  stage: WStoryStageId;
  label: string;
  sub: string;
  offsetMs: number;
}> = [
  { stage: 'MEMORY_ACTIVATION', label: '01 · MEMORY ACTIVATION', sub: 'CYCLONE! JOKER!', offsetMs: 0 },
  { stage: 'ENERGY_CHARGE', label: '02 · ENERGY CHARGE', sub: 'MAXIMUM DRIVE!', offsetMs: 480 },
  { stage: 'JUMP', label: '03 · CYCLONE LIFT JUMP', sub: 'RISING WIND', offsetMs: 940 },
  { stage: 'BODY_SPLIT', label: '04 · BODY SPLIT', sub: 'HALF & HALF', offsetMs: 1420 },
  { stage: 'CYCLONE_ATTACK', label: '05 · CYCLONE SIDE ATTACK', sub: 'CYCLONE KICK!', offsetMs: 1940 },
  { stage: 'JOKER_ATTACK', label: '06 · JOKER SIDE ATTACK', sub: 'JOKER KICK!', offsetMs: 2480 },
  { stage: 'IMPACT', label: '07 · JOKER EXTREME IMPACT', sub: 'DUAL EXPLOSION!', offsetMs: 3020 },
  { stage: 'REUNION', label: '08 · REUNION', sub: 'DOUBLE RECOMBINE', offsetMs: 3580 },
  { stage: 'LANDING', label: '09 · LANDING', sub: 'TOUCHDOWN', offsetMs: 3920 },
  { stage: 'FINISH_POSE', label: '10 · FINISH POSE', sub: 'NOW, COUNT UP YOUR SINS!', offsetMs: 4260 },
];

const W_PARTICLES = Array.from({ length: 26 }, (_, idx) => ({
  id: idx,
  leftPct: ((idx * 17 + 7) % 92) + 4,
  delayMs: (idx * 95) % 1000,
  sizePx: idx % 3 === 0 ? 7 : 5,
  color: idx % 2 === 0 ? '#4ADE80' : '#C084FC',
}));

const HIT_POPUPS_W = [
  {
    id: 'w-hit-1',
    text: 'CYCLONE!',
    top: '22%',
    left: '52%',
    delay: 0,
    bg: 'from-emerald-500 via-green-600 to-teal-700',
    border: '#BBF7D0',
  },
  {
    id: 'w-hit-2',
    text: 'JOKER!',
    top: '44%',
    left: '64%',
    delay: 110,
    bg: 'from-purple-700 via-fuchsia-700 to-zinc-900',
    border: '#E879F9',
  },
  {
    id: 'w-hit-3',
    text: 'EXTREME!!',
    top: '60%',
    left: '48%',
    delay: 220,
    bg: 'from-emerald-500 via-white/20 to-purple-700',
    border: '#FDE047',
  },
];

interface WPoseCanvasProps {
  pose: WFinisherPose;
  size: number;
  frame?: number;
  showShadow?: boolean;
  flash?: boolean;
  className?: string;
}

const WPoseCanvas: React.FC<WPoseCanvasProps> = ({
  pose,
  size,
  frame = 0,
  showShadow = false,
  flash = false,
  className = '',
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawWPoseFrame(ctx, size, size, pose, {
      isFinisherPose: true,
      frame,
      showShadow,
      flash,
    });
  }, [pose, size, frame, showShadow, flash]);

  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      className={className}
      style={{ imageRendering: 'pixelated', width: size, height: size }}
    />
  );
};

interface WFxCanvasProps {
  fxKey: WFxSpriteKey;
  width: number;
  height: number;
  className?: string;
}

const WFxCanvas: React.FC<WFxCanvasProps> = ({ fxKey, width, height, className = '' }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawWFxFrame(ctx, width, height, fxKey);
  }, [fxKey, width, height]);

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      className={className}
      style={{ imageRendering: 'pixelated', width, height }}
    />
  );
};

export const WUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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
  const [stageIdx, setStageIdx] = useState(0);
  const [tickFrame, setTickFrame] = useState(0);
  const [audioMuted, setAudioMuted] = useState(
    () => !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001
  );
  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;
  const completedRef = useRef(false);

  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  const currentStage = STORYBOARD_TIMELINE[Math.min(stageIdx, STORYBOARD_TIMELINE.length - 1)];

  const resolvedTargets = useMemo(
    () => (targetEnemies && targetEnemies.length > 0 ? targetEnemies.slice(0, 3) : [FALLBACK_CUTSCENE_ENEMY]),
    [targetEnemies]
  );

  const bannerMain = useMemo(() => {
    const upper = skillName.toUpperCase();
    return upper.endsWith('!') ? upper : `${upper}!`;
  }, [skillName]);

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  };

  useEffect(() => {
    const frameInterval = window.setInterval(() => {
      setTickFrame((f) => (f + 1) % 4);
    }, 115);
    return () => window.clearInterval(frameInterval);
  }, []);

  useEffect(() => {
    completedRef.current = false;
    setPhase('CHARGE');
    setStageIdx(0);

    const playCue = (fn: () => void) => {
      if (allowAudio && !audioMutedRef.current && soundFx.getEffectiveVolume('ultimate') > 0.001) {
        fn();
      }
    };

    playCue(() => soundFx.ultimate());
    const timers: number[] = [];

    timers.push(
      window.setTimeout(() => {
        setPhase('CUTIN');
        playCue(() => soundFx.cutsceneCue('sparkle'));
      }, Math.round(PHASE_CUTIN_MS * scale)),
      window.setTimeout(() => {
        setPhase('ACTION');
        setStageIdx(0);
        playCue(() => soundFx.cutsceneCue('sparkle'));
      }, Math.round(PHASE_ACTION_MS * scale))
    );

    STORYBOARD_TIMELINE.forEach((step, idx) => {
      if (idx === 0) return;
      timers.push(
        window.setTimeout(() => {
          setStageIdx(idx);
          if (step.stage === 'CYCLONE_ATTACK' || step.stage === 'JOKER_ATTACK') {
            playCue(() => soundFx.cutsceneCue('hit'));
          } else if (step.stage === 'IMPACT') {
            playCue(() => soundFx.ultimate());
          } else if (step.stage === 'BODY_SPLIT' || step.stage === 'ENERGY_CHARGE') {
            playCue(() => soundFx.cutsceneCue('sparkle'));
          }
        }, Math.round((PHASE_ACTION_MS + step.offsetMs) * scale))
      );
    });

    timers.push(
      window.setTimeout(() => finishOnce(), Math.round(W_ULTIMATE_DURATION_MS * scale))
    );

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, formMode, scale, allowAudio]);

  const isImpactStage = currentStage.stage === 'IMPACT';
  const isTargetStruck =
    currentStage.stage === 'CYCLONE_ATTACK' ||
    currentStage.stage === 'JOKER_ATTACK' ||
    currentStage.stage === 'IMPACT' ||
    currentStage.stage === 'REUNION';

  const isSplitActive =
    currentStage.stage === 'BODY_SPLIT' ||
    currentStage.stage === 'CYCLONE_ATTACK' ||
    currentStage.stage === 'JOKER_ATTACK';

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider W Joker Extreme Ultimate Finisher"
      className={`fixed inset-0 z-[80] overflow-hidden select-none flex flex-col justify-between bg-[#06090F] ${
        phase === 'ACTION' && (isImpactStage || currentStage.stage === 'JOKER_ATTACK')
          ? 'animate-arena-shake'
          : ''
      }`}
    >
      {/* Background: Dual-Color Cyclone/Joker Cyber Grid */}
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(34,197,94,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(168,85,247,0.14) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none opacity-55"
        style={{
          background:
            'radial-gradient(circle at 22% 50%, rgba(34,197,94,0.22) 0%, transparent 50%), radial-gradient(circle at 78% 50%, rgba(168,85,247,0.24) 0%, transparent 52%)',
        }}
      />

      {/* 3D Perspective Neon Horizon Floor */}
      <div
        className="absolute inset-x-0 bottom-0 h-[28%] pointer-events-none opacity-65"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(34,197,94,0.34) 1px, transparent 1px), linear-gradient(to bottom, rgba(168,85,247,0.34) 1px, transparent 1px)',
          backgroundSize: '40px 24px',
          transform: 'perspective(380px) rotateX(62deg)',
          transformOrigin: 'bottom center',
        }}
      />

      {/* Rising Green/Purple Pixel Sparks */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {W_PARTICLES.map((p) => (
          <span
            key={p.id}
            className="absolute bottom-6 animate-ult-particle"
            style={{
              left: `${p.leftPct}%`,
              width: `${p.sizePx}px`,
              height: `${p.sizePx}px`,
              backgroundColor: p.color,
              animationDelay: `${p.delayMs}ms`,
              boxShadow: `0 0 10px ${p.color}`,
            }}
          />
        ))}
      </div>

      {/* Top Controls */}
      <div className="absolute top-2.5 right-3 z-50 flex items-center gap-2">
        {allowAudio && (
          <button
            onClick={() => {
              soundFx.unlockAudio();
              setAudioMuted((prev) => !prev);
            }}
            aria-label={audioMuted ? 'เปิดเสียงท่าไม้ตาย' : 'ปิดเสียงท่าไม้ตาย'}
            className="inline-flex items-center justify-center p-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-emerald-400/70 text-emerald-200 cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-amber-300/80 text-amber-100 text-xs font-mono font-bold cursor-pointer transition-colors"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* PHASE 1: CHARGE (Matches Ex-Aid Cyber Ring Framing) */}
      {phase === 'CHARGE' && (
        <>
          <div className="relative z-20 mx-3 sm:mx-8 mt-2.5 sm:mt-4 border border-emerald-400/80 bg-[#07100D]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-emerald-300">CYCLONE · GREEN</span>
            <span className="text-white hidden sm:inline">DOUBLE DRIVER · MAXIMUM DRIVE</span>
            <span className="text-purple-300 pr-24 sm:pr-24">JOKER · BLACK</span>
          </div>

          <div className="relative z-20 flex-1 min-h-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center w-56 h-56 sm:w-72 sm:h-72 landscape-cutscene-ring-wrap">
              <div
                className="absolute w-56 h-56 sm:w-72 sm:h-72 rounded-full border-2 animate-ult-ring pointer-events-none"
                style={{
                  borderColor: '#22C55E',
                  boxShadow: '0 0 28px rgba(34,197,94,0.65), inset 0 0 18px rgba(34,197,94,0.35)',
                }}
              />
              <div
                className="absolute w-44 h-44 sm:w-56 sm:h-56 rounded-full border-2 animate-ult-ring pointer-events-none"
                style={{
                  borderColor: '#A855F7',
                  animationDirection: 'reverse',
                  animationDuration: '0.9s',
                  boxShadow: '0 0 22px rgba(168,85,247,0.65)',
                }}
              />
              <img
                src={W_EMBLEM_URL}
                alt="W Emblem"
                className="absolute w-40 h-40 object-contain opacity-20 pointer-events-none"
              />
              <div className="relative z-10 drop-shadow-[0_0_24px_rgba(34,197,94,0.85)]">
                <WPoseCanvas pose="SIG_POSE" size={168} frame={tickFrame} showShadow />
              </div>
            </div>

            <div className="absolute bottom-2 sm:bottom-4 left-4 sm:left-10 z-30">
              <div
                className="text-base sm:text-2xl font-bold tracking-wide drop-shadow-[0_2px_0_#000] text-emerald-300"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                PLAYER 01 // W
              </div>
              <div className="text-[11px] sm:text-sm font-mono font-bold text-purple-300 tracking-wider">
                CYCLONE! JOKER! - DOUBLE DRIVER READY
              </div>
            </div>
          </div>

          <div className="relative z-20 mx-3 sm:mx-8 mb-2.5 sm:mb-4 border border-purple-500/80 bg-[#0D0814]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-emerald-300">KAMEN RIDER W</span>
            <span className="text-white hidden sm:inline">FINISHER SYSTEM : ONLINE</span>
            <span className="text-purple-300">GAIA MEMORY</span>
          </div>
        </>
      )}

      {/* PHASE 2: CUTIN (Diagonal Split Tokusatsu Banner) */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#05060A]">
          <div className="h-11 sm:h-16 bg-black border-b border-emerald-500/50 flex items-center justify-center gap-3">
            <img src={W_EMBLEM_URL} alt="W" className="w-7 h-7 sm:w-9 sm:h-9 object-contain" />
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-emerald-300 drop-shadow-[0_0_12px_rgba(34,197,94,0.85)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              MAXIMUM DRIVE!!
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#06040C]">
            {/* UPPER-LEFT: Cyclone Green Face Zoom */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#052E16] via-[#064E3B] to-[#0F172A]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div className="absolute left-[4%] sm:left-[8%] top-[2%] w-[56vw] sm:w-[420px] max-w-[440px] h-[64%] sm:h-[70%] animate-ult-portrait">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="FACE"
                  accentPrimary="#22C55E"
                  accentSecondary="#A855F7"
                />
              </div>
            </div>

            {/* LOWER-RIGHT: Joker Purple Belt & Kick Foot */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#2E1065] via-[#1E1B4B] to-[#052E16]/80"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div className="absolute right-[2%] sm:right-[6%] bottom-[2%] w-[72vw] sm:w-[540px] max-w-[560px] h-[62%] sm:h-[68%]">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="BELT_FOOT"
                  accentPrimary="#22C55E"
                  accentSecondary="#A855F7"
                />
              </div>
            </div>

            {/* DIAGONAL CYCLONE-TO-JOKER SLASH RIBBON */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="relative py-2 sm:py-3.5 border-y-4 border-white shadow-[0_0_40px_rgba(34,197,94,0.75)] overflow-hidden"
                  style={{
                    background:
                      'linear-gradient(90deg, #15803D 0%, #4ADE80 38%, #F8FAFC 50%, #A855F7 62%, #3B0764 100%)',
                  }}
                >
                  <div className="relative flex flex-col items-center justify-center leading-none">
                    <span
                      className="text-xl sm:text-3xl font-black italic tracking-wider text-white -mb-1"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '1.5px #090A0F',
                        textShadow: '3px 3px 0 #090A0F',
                      }}
                    >
                      CYCLONE! JOKER!
                    </span>
                    <span
                      className="text-2xl sm:text-5xl font-black italic tracking-wide text-[#FEF08A]"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '2px #090A0F',
                        textShadow: '4px 4px 0 #090A0F',
                      }}
                    >
                      {bannerMain}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="h-11 sm:h-16 bg-black border-t border-purple-500/50 flex items-center justify-center">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAMEN RIDER W · CYCLONEJOKER
            </span>
          </div>
        </div>
      )}

      {/* PHASE 3: 10-STAGE JOKER EXTREME STORYBOARD */}
      {phase === 'ACTION' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          {/* Diagonal dual slash backdrop */}
          <div
            className="absolute inset-x-[-20%] top-1/2 -translate-y-1/2 h-20 sm:h-28 -rotate-[22deg] pointer-events-none opacity-80"
            style={{
              background:
                'linear-gradient(90deg, transparent, rgba(34,197,94,0.85), rgba(255,255,255,0.9), rgba(168,85,247,0.88), transparent)',
              boxShadow: '0 0 42px rgba(34,197,94,0.55), 0 0 42px rgba(168,85,247,0.55)',
            }}
          />

          {/* Top Storyboard Label */}
          <div className="relative z-40 mx-3 sm:mx-8 mt-2.5 sm:mt-4 flex items-center gap-2">
            <div className="px-2.5 py-1 bg-black/80 border border-emerald-400/70 font-mono text-[10px] sm:text-xs font-bold text-emerald-300 tracking-wider">
              {currentStage.label}
            </div>
            <div className="px-2 py-1 bg-black/75 border border-purple-400/60 font-mono text-[10px] sm:text-xs font-bold text-purple-200 hidden sm:block">
              {currentStage.sub}
            </div>
          </div>

          {/* Center Battle Stage */}
          <div className="relative flex-1 min-h-0 w-full flex items-center justify-center">
            {/* Target Enemy on Right */}
            <div className="relative z-20 translate-x-[18vw] sm:translate-x-[16vw] translate-y-2 flex items-end justify-center gap-2 sm:gap-4">
              {resolvedTargets.map((target, idx) => {
                const isPrimary = idx === 0;
                const monsterSize = isPrimary ? (target.enemyDef?.isBoss ? 168 : 148) : 108;
                return (
                  <div
                    key={`${target.name}-${idx}`}
                    className={`relative flex flex-col items-center ${!isPrimary ? 'hidden sm:flex opacity-90' : ''}`}
                  >
                    <div className={isTargetStruck ? 'animate-ult-monster-hit' : ''}>
                      {target.isRivalRider && target.charDef ? (
                        <PixelSprite
                          character={target.charDef}
                          mode="BATTLE"
                          anim={isTargetStruck ? 'DAMAGE' : 'IDLE'}
                          size={monsterSize}
                          formMode={target.formMode || 'BASE'}
                          flipX
                        />
                      ) : (
                        <PixelSprite
                          enemy={target.enemyDef}
                          anim={isTargetStruck ? 'DAMAGE' : 'IDLE'}
                          size={monsterSize}
                        />
                      )}
                    </div>

                    {/* Separate Pixel FX on Impact */}
                    {isPrimary && currentStage.stage === 'CYCLONE_ATTACK' && (
                      <div className="absolute -left-10 -top-6 z-40 pointer-events-none">
                        <WFxCanvas fxKey="CYCLONE_TORNADO" width={92} height={116} />
                      </div>
                    )}
                    {isPrimary && currentStage.stage === 'JOKER_ATTACK' && (
                      <div className="absolute -left-8 top-0 z-40 pointer-events-none">
                        <WFxCanvas fxKey="JOKER_ARC" width={118} height={98} />
                      </div>
                    )}
                    {isPrimary && isImpactStage && (
                      <div className="absolute inset-0 flex items-center justify-center z-40 pointer-events-none scale-125">
                        <WFxCanvas fxKey="DUAL_SHOCKWAVE" width={160} height={160} />
                      </div>
                    )}

                    <div className="mt-1 px-2 py-0.5 bg-black/80 border border-rose-500/60 text-[9px] sm:text-[10px] font-mono font-bold text-rose-200 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Kamen Rider W Actor Layer (10 Seamless Storyboard Poses) */}
            <div className="absolute inset-0 z-30 pointer-events-none flex items-center justify-center">
              {currentStage.stage === 'MEMORY_ACTIVATION' && (
                <div className="relative -translate-x-[16vw] translate-y-4 drop-shadow-[0_0_24px_rgba(34,197,94,0.8)]">
                  <WPoseCanvas pose="MAX_DRIVE" size={184} frame={tickFrame} showShadow />
                  <div className="absolute left-1/2 -translate-x-1/2 bottom-10 w-6 h-6 bg-white rotate-45 animate-ping opacity-80" />
                </div>
              )}

              {currentStage.stage === 'ENERGY_CHARGE' && (
                <div className="relative -translate-x-[15vw] translate-y-4 flex items-center justify-center">
                  <div className="absolute -left-14 bottom-2 opacity-90">
                    <WFxCanvas fxKey="CYCLONE_TORNADO" width={74} height={96} />
                  </div>
                  <div className="relative z-10 drop-shadow-[0_0_28px_rgba(168,85,247,0.85)]">
                    <WPoseCanvas pose="SIG_POSE" size={180} frame={tickFrame} showShadow />
                  </div>
                  <div className="absolute -right-14 bottom-4 opacity-90">
                    <WFxCanvas fxKey="JOKER_ARC" width={88} height={74} />
                  </div>
                </div>
              )}

              {currentStage.stage === 'JUMP' && (
                <div className="relative -translate-x-[12vw] -translate-y-12 transition-transform duration-300 drop-shadow-[0_0_26px_rgba(74,222,128,0.85)]">
                  <WPoseCanvas pose="CYCLONE_LIFT" size={196} frame={tickFrame} />
                  <div className="absolute left-1/2 -translate-x-1/2 -bottom-10 opacity-90">
                    <WFxCanvas fxKey="CYCLONE_TORNADO" width={92} height={110} />
                  </div>
                </div>
              )}

              {isSplitActive && (
                <div className="relative w-full h-full flex items-center justify-center">
                  {/* Vertical split flash beam on Frame 04 */}
                  {currentStage.stage === 'BODY_SPLIT' && (
                    <div className="absolute w-1.5 h-[55%] bg-white shadow-[0_0_28px_#4ADE80,0_0_28px_#C084FC] -translate-x-[8vw] -translate-y-10 z-20" />
                  )}

                  {/* CYCLONE HALF (Green Left Side) */}
                  <div
                    className="absolute transition-all duration-300 drop-shadow-[0_0_22px_rgba(34,197,94,0.95)]"
                    style={{
                      transform:
                        currentStage.stage === 'BODY_SPLIT'
                          ? 'translate(-15vw, -36px) scale(1.06)'
                          : currentStage.stage === 'CYCLONE_ATTACK'
                            ? 'translate(4vw, -8px) rotate(12deg) scale(1.12)'
                            : 'translate(-2vw, -22px) scale(1.02)',
                    }}
                  >
                    <WPoseCanvas pose="CYCLONE_HALF" size={178} frame={tickFrame} />
                    {currentStage.stage === 'CYCLONE_ATTACK' && (
                      <div className="absolute right-[-44px] top-6">
                        <WFxCanvas fxKey="CYCLONE_TORNADO" width={72} height={92} />
                      </div>
                    )}
                  </div>

                  {/* JOKER HALF (Black/Purple Right Side) */}
                  <div
                    className="absolute transition-all duration-300 drop-shadow-[0_0_22px_rgba(168,85,247,0.95)]"
                    style={{
                      transform:
                        currentStage.stage === 'BODY_SPLIT'
                          ? 'translate(-1vw, -36px) scale(1.06)'
                          : currentStage.stage === 'CYCLONE_ATTACK'
                            ? 'translate(-14vw, -38px) scale(1.0)'
                            : 'translate(6vw, 4px) rotate(-10deg) scale(1.14)',
                    }}
                  >
                    <WPoseCanvas pose="JOKER_HALF" size={178} frame={tickFrame} />
                    {currentStage.stage === 'JOKER_ATTACK' && (
                      <div className="absolute right-[-56px] top-6">
                        <WFxCanvas fxKey="JOKER_ARC" width={92} height={76} />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {currentStage.stage === 'IMPACT' && (
                <div className="relative translate-x-[4vw] translate-y-2 drop-shadow-[0_0_32px_rgba(255,255,255,0.85)]">
                  <WPoseCanvas
                    pose={tickFrame % 2 === 0 ? 'DUAL_EXPLO' : 'DUAL_KICK'}
                    size={212}
                    frame={tickFrame}
                  />
                </div>
              )}

              {currentStage.stage === 'REUNION' && (
                <div className="relative -translate-x-[6vw] -translate-y-4 drop-shadow-[0_0_32px_rgba(74,222,128,0.95)]">
                  <WPoseCanvas pose="AIR_PREP" size={184} frame={tickFrame} flash={tickFrame === 0} />
                </div>
              )}

              {currentStage.stage === 'LANDING' && (
                <div className="relative -translate-x-[12vw] translate-y-6 flex items-end justify-center">
                  <div className="absolute -left-12 bottom-0 opacity-90">
                    <WFxCanvas fxKey="DUST_PUFF" width={84} height={48} />
                  </div>
                  <div className="relative z-10 drop-shadow-[0_0_20px_rgba(34,197,94,0.65)]">
                    <WPoseCanvas pose="LANDING_FINISH" size={186} frame={tickFrame} showShadow />
                  </div>
                  <div className="absolute -right-12 bottom-0 opacity-90">
                    <WFxCanvas fxKey="DUST_PUFF" width={84} height={48} />
                  </div>
                </div>
              )}

              {currentStage.stage === 'FINISH_POSE' && (
                <div className="relative -translate-x-[12vw] translate-y-4 flex flex-col items-center">
                  <img
                    src={W_EMBLEM_URL}
                    alt="W Emblem"
                    className="absolute w-36 h-36 object-contain opacity-25 -top-6 pointer-events-none"
                  />
                  <div className="relative z-10 drop-shadow-[0_0_26px_rgba(34,197,94,0.85)]">
                    <WPoseCanvas pose="SIG_POSE" size={188} frame={tickFrame} showShadow />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Hit Popups on Impact */}
          {isImpactStage &&
            HIT_POPUPS_W.map((pop) => (
              <div
                key={pop.id}
                className="absolute z-40 pointer-events-none animate-ult-hit-pop"
                style={{ top: pop.top, left: pop.left, animationDelay: `${pop.delay}ms` }}
              >
                <div
                  className={`px-2.5 sm:px-5 py-1 sm:py-2 bg-gradient-to-r ${pop.bg} border-2 font-black italic text-base sm:text-3xl text-white tracking-wider shadow-[4px_4px_0_#090A0F]`}
                  style={{
                    fontFamily: 'var(--font-display)',
                    borderColor: pop.border,
                    textShadow: '2px 2px 0 #090A0F',
                  }}
                >
                  {pop.text}
                </div>
              </div>
            ))}

          {/* Bottom Storyboard Progress Bar */}
          <div className="relative z-40 mx-3 sm:mx-8 mb-2.5 sm:mb-4 grid grid-cols-10 gap-1">
            {STORYBOARD_TIMELINE.map((step, idx) => (
              <div
                key={step.stage}
                className={`h-1.5 border border-white/15 transition-colors ${
                  idx < stageIdx
                    ? 'bg-emerald-400'
                    : idx === stageIdx
                      ? 'bg-gradient-to-r from-emerald-400 to-purple-400 shadow-[0_0_10px_#4ADE80]'
                      : 'bg-white/10'
                }`}
              />
            ))}
          </div>

          {/* Dual Flash Overlay on Body Split / Impact / Reunion */}
          {(isImpactStage || currentStage.stage === 'REUNION') && (
            <div
              className="absolute inset-0 z-40 pointer-events-none animate-arena-flash"
              style={{
                background:
                  'radial-gradient(circle at 60% 52%, rgba(255,255,255,0.58) 0%, rgba(34,197,94,0.34) 36%, rgba(168,85,247,0.30) 70%, transparent 100%)',
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};
