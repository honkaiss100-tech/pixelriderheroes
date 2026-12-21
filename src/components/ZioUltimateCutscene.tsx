import React, { useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import {
  ZIO_FINISHER_TIMELINE,
  ZioFinisherStage,
  ZioFxSpriteKey,
} from '../data/zioFinisherSprites';
import {
  FinisherTimelineStep,
  getTotalTimelineDurationMs,
  useFinisherTimeline,
} from '../utils/finisherTimeline';
import { drawZioFxFrame, drawZioTimelineFrame } from '../utils/pixelSpriteRenderer';
import { soundFx } from '../utils/soundFx';
import { FALLBACK_CUTSCENE_ENEMY, RiderCinemaPanelCanvas } from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

const ZIO_EMBLEM_URL = '/assets/emblems/20_zi-o.png';

// 24-frame TIME BREAK timeline (7 stages, brief anticipation pause on F09, hit-stop on F18)
// Strictly NO Zikan Girade weapons mixed into the Time Break Rider Kick!
const ZIO_STEPS: FinisherTimelineStep[] = ZIO_FINISHER_TIMELINE.map((f, idx) => {
  if (idx === 0) return { id: f.id, durationMs: 220, cue: 'ultimate' };
  if (idx === 3) return { id: f.id, durationMs: 270, cue: 'sparkle' }; // Ziku Driver Spin
  if (idx === 5) return { id: f.id, durationMs: 220, cue: 'sparkle' }; // 360° Rotate Pulse
  if (idx === 8) return { id: f.id, durationMs: 320 };                 // Short Anticipation Pause!
  if (idx === 11) return { id: f.id, durationMs: 190, cue: 'sparkle' }; // Clock Dial Emerge
  if (idx === 14) return { id: f.id, durationMs: 190, cue: 'hit' };    // Time Break Kick!
  if (idx === 17) return { id: f.id, durationMs: 190, hitStopMs: 120, shake: true, cue: 'ultimate' }; // Hit-Stop!
  if (idx === 18 || idx === 19) return { id: f.id, durationMs: 170, shake: true };
  if (idx === 23) return { id: f.id, durationMs: 340 };                // Idle recovery hold
  return { id: f.id, durationMs: 145 };
});

const CUTIN_INTRO_MS = 1220;

export function getZioUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(CUTIN_INTRO_MS * scale) + getTotalTimelineDurationMs(ZIO_STEPS, speedMultiplier);
}

const STAGE_META: Record<ZioFinisherStage, { title: string; sub: string }> = {
  READY: { title: '01 · READY', sub: 'COMBAT STANCE' },
  DRIVER_ACTIVATION: { title: '02 · ZIKU DRIVER', sub: 'FINISH TIME!' },
  ANTICIPATION: { title: '03 · ANTICIPATION', sub: 'HOLD & COIL' },
  TIME_ENERGY: { title: '04 · TIME ENERGY', sub: 'CLOCK RESONANCE' },
  MAIN_FINISHER: { title: '05 · TIME BREAK', sub: 'RIDER KICK!' },
  IMPACT: { title: '06 · IMPACT', sub: 'TEMPORAL BURST!' },
  RECOVERY: { title: '07 · RECOVERY', sub: 'RETURN TO IDLE' },
};

// Restrained pink & silver temporal particles
const TIME_SPARKS = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  leftPct: ((i * 19 + 8) % 88) + 6,
  delayMs: (i * 125) % 1000,
  sizePx: i % 3 === 0 ? 5 : 4,
  color: i % 3 === 0 ? '#EC4899' : i % 2 === 0 ? '#F472B6' : '#E2E8F0',
}));

const FxCanvas: React.FC<{ fxKey: ZioFxSpriteKey; w: number; h: number; className?: string }> = ({
  fxKey,
  w,
  h,
  className = '',
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  React.useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawZioFxFrame(ctx, w, h, fxKey);
  }, [fxKey, w, h]);
  return <canvas ref={ref} width={w} height={h} className={className} style={{ imageRendering: 'pixelated', width: w, height: h }} />;
};

const ZioBodyCanvas: React.FC<{ frameIdx: number; size: number; flash?: boolean }> = ({
  frameIdx,
  size,
  flash = false,
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  React.useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawZioTimelineFrame(ctx, size, size, frameIdx, { showShadow: true, flash });
  }, [frameIdx, size, flash]);
  return <canvas ref={ref} width={size} height={size} style={{ imageRendering: 'pixelated', width: size, height: size }} />;
};

export const ZioUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
  character,
  formMode = 'BASE',
  customImageUrl,
  speedMultiplier = 1,
  targetEnemies,
  allowAudio = true,
  onComplete,
}) => {
  const [phase, setPhase] = useState<'CUTIN' | 'ACTION'>('CUTIN');
  const [audioMuted, setAudioMuted] = useState(
    () => !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001
  );
  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;
  const completedRef = useRef(false);

  const scale = speedMultiplier >= 2 ? 0.62 : 1;

  const resolvedTargets = useMemo(
    () => (targetEnemies && targetEnemies.length > 0 ? targetEnemies.slice(0, 3) : [FALLBACK_CUTSCENE_ENEMY]),
    [targetEnemies]
  );

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  };

  React.useEffect(() => {
    completedRef.current = false;
    setPhase('CUTIN');
    if (allowAudio && !audioMutedRef.current && soundFx.getEffectiveVolume('ultimate') > 0.001) {
      soundFx.cutsceneCue('sparkle');
    }
    const timer = window.setTimeout(() => setPhase('ACTION'), Math.round(CUTIN_INTRO_MS * scale));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, formMode, scale, allowAudio]);

  const timeline = useFinisherTimeline(ZIO_STEPS, {
    active: phase === 'ACTION',
    speedMultiplier,
    onCue: (cue) => {
      if (!allowAudio || audioMutedRef.current || soundFx.getEffectiveVolume('ultimate') <= 0.001) return;
      if (cue === 'ultimate') soundFx.ultimate();
      else soundFx.cutsceneCue(cue);
    },
    onComplete: finishOnce,
  });

  const currentFrame = ZIO_FINISHER_TIMELINE[timeline.frameIndex] ?? ZIO_FINISHER_TIMELINE[0];
  const stageMeta = STAGE_META[currentFrame.stage];
  const fIdx = timeline.frameIndex;

  // Separate temporal effect cues (never obscure Zi-O!)
  const showDriverRing = fIdx >= 3 && fIdx <= 6;
  const showGears = fIdx >= 4 && fIdx <= 13;
  const showClockDial = fIdx >= 10 && fIdx <= 14;
  const showClockPortal = fIdx >= 15 && fIdx <= 18;
  const showImpactBurst = fIdx >= 17 && fIdx <= 19;
  const showDustPuff = fIdx >= 20 && fIdx <= 21;
  const isTargetHit = fIdx >= 16 && fIdx <= 19;

  const heroOffsetX = -19 + currentFrame.dx * 0.72;
  const heroOffsetY = currentFrame.dy * 1.3;

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider Zi-O Time Break Finisher"
      className={`fixed inset-0 z-[80] overflow-hidden select-none flex flex-col justify-between bg-[#090611] ${
        phase === 'ACTION' && timeline.isShaking ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Pink & Silver Temporal Clock Grid */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(236,72,153,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(226,232,240,0.11) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none opacity-55"
        style={{
          background:
            'radial-gradient(circle at 26% 44%, rgba(236,72,153,0.20) 0%, transparent 50%), radial-gradient(circle at 74% 56%, rgba(203,213,225,0.16) 0%, transparent 50%)',
        }}
      />

      {/* Perspective Floor */}
      <div
        className="absolute inset-x-0 bottom-0 h-[28%] pointer-events-none opacity-60"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(236,72,153,0.34) 1px, transparent 1px), linear-gradient(to bottom, rgba(226,232,240,0.22) 1px, transparent 1px)',
          backgroundSize: '40px 24px',
          transform: 'perspective(380px) rotateX(62deg)',
          transformOrigin: 'bottom center',
        }}
      />

      {/* Restrained Temporal Sparks */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {TIME_SPARKS.map((p) => (
          <span
            key={p.id}
            className="absolute bottom-6 animate-ult-particle"
            style={{
              left: `${p.leftPct}%`,
              width: `${p.sizePx}px`,
              height: `${p.sizePx}px`,
              backgroundColor: p.color,
              animationDelay: `${p.delayMs}ms`,
              boxShadow: `0 0 6px ${p.color}`,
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
            className="inline-flex items-center justify-center p-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-pink-400/70 text-pink-200 cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          onClick={() => {
            timeline.cancel();
            finishOnce();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-slate-300/80 text-slate-100 text-xs font-mono font-bold cursor-pointer transition-colors"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* INTRO: Tokusatsu Diagonal Cut-In */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#07040C]">
          <div className="h-11 sm:h-16 bg-black border-b border-pink-500/50 flex items-center justify-center gap-3">
            <img src={ZIO_EMBLEM_URL} alt="Zi-O" className="w-7 h-7 sm:w-9 sm:h-9 object-contain" />
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-pink-300"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              FINISH TIME!
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden">
            <div
              className="absolute inset-0 bg-gradient-to-br from-[#3B0764] via-[#111827] to-[#090A0F]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div className="absolute left-[4%] sm:left-[8%] top-[2%] w-[56vw] sm:w-[420px] h-[64%] sm:h-[70%] animate-ult-portrait">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="FACE"
                  accentPrimary="#EC4899"
                  accentSecondary="#E2E8F0"
                />
              </div>
            </div>
            <div
              className="absolute inset-0 bg-gradient-to-tl from-[#831843] via-[#1E293B] to-[#090A0F]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div className="absolute right-[2%] sm:right-[6%] bottom-[2%] w-[72vw] sm:w-[540px] h-[62%] sm:h-[68%]">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="BELT_FOOT"
                  accentPrimary="#EC4899"
                  accentSecondary="#CBD5E1"
                />
              </div>
            </div>

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="py-2 sm:py-3.5 border-y-4 border-white shadow-[0_0_34px_rgba(236,72,153,0.75)] flex flex-col items-center justify-center leading-none"
                  style={{
                    background: 'linear-gradient(90deg, #1E1B2E 0%, #9D174D 36%, #EC4899 68%, #E2E8F0 100%)',
                  }}
                >
                  <span
                    className="text-xl sm:text-3xl font-black italic tracking-wider text-slate-100 -mb-1"
                    style={{ fontFamily: 'var(--font-display)', WebkitTextStroke: '1px #090A0F' }}
                  >
                    ZIKU DRIVER · FINISH TIME!
                  </span>
                  <span
                    className="text-2xl sm:text-4xl font-black italic tracking-wide text-white"
                    style={{ fontFamily: 'var(--font-display)', WebkitTextStroke: '2px #090A0F', textShadow: '4px 4px 0 #090A0F' }}
                  >
                    TIME BREAK!
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="h-11 sm:h-16 bg-black border-t border-slate-400/50 flex items-center justify-center">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAMEN RIDER ZI-O · BASE FORM
            </span>
          </div>
        </div>
      )}

      {/* MAIN 24-FRAME LAYERED STAGE */}
      {phase === 'ACTION' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          <div className="relative z-40 mx-3 sm:mx-8 mt-2.5 sm:mt-4 flex items-center gap-2">
            <div className="px-2.5 py-1 bg-black/80 border border-pink-400/70 font-mono text-[10px] sm:text-xs font-bold text-pink-300 tracking-wider">
              {stageMeta.title}
            </div>
            <div className="px-2 py-1 bg-black/75 border border-slate-400/60 font-mono text-[10px] sm:text-xs font-bold text-slate-200 hidden sm:block">
              {stageMeta.sub} · F{String(fIdx + 1).padStart(2, '0')}/24
            </div>
            {timeline.isHitStop && (
              <div className="px-2 py-0.5 bg-pink-400 text-[#0B0C14] font-mono text-[10px] font-black">
                HIT-STOP
              </div>
            )}
          </div>

          <div className="relative flex-1 min-h-0 w-full flex items-center justify-center">
            {/* Subtle Background Clock Dial Motif (never obscures Rider) */}
            {showClockDial && (
              <div className="absolute z-10 pointer-events-none opacity-45 -translate-x-[6vw] -translate-y-4">
                <FxCanvas fxKey="TIME_CLOCK_DIAL" w={164} h={164} />
              </div>
            )}

            {/* Target Enemy on Right */}
            <div className="relative z-20 translate-x-[19vw] sm:translate-x-[17vw] translate-y-4 flex items-end gap-2">
              {resolvedTargets.map((target, idx) => {
                const isPrimary = idx === 0;
                const monsterSize = isPrimary ? (target.enemyDef?.isBoss ? 164 : 146) : 104;
                return (
                  <div key={`${target.name}-${idx}`} className={`relative flex flex-col items-center ${!isPrimary ? 'hidden sm:flex opacity-90' : ''}`}>
                    <div className={isTargetHit ? 'animate-ult-monster-hit' : ''}>
                      {target.isRivalRider && target.charDef ? (
                        <PixelSprite
                          character={target.charDef}
                          mode="BATTLE"
                          anim={isTargetHit ? 'DAMAGE' : 'IDLE'}
                          size={monsterSize}
                          formMode={target.formMode || 'BASE'}
                          flipX
                        />
                      ) : (
                        <PixelSprite
                          enemy={target.enemyDef}
                          anim={isTargetHit ? 'DAMAGE' : 'IDLE'}
                          size={monsterSize}
                        />
                      )}
                    </div>

                    {/* Circular Temporal Energy Burst (Compact — Zi-O stays clearly readable!) */}
                    {isPrimary && showImpactBurst && (
                      <div className="absolute -left-7 top-7 z-40 pointer-events-none">
                        <FxCanvas fxKey="TIME_BREAK_BURST" w={108} h={108} />
                      </div>
                    )}

                    <div className="mt-1 px-2 py-0.5 bg-black/80 border border-rose-500/60 text-[9px] sm:text-[10px] font-mono font-bold text-rose-200 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Zi-O Actor + Strictly Separated Temporal FX Layers */}
            <div
              className="absolute z-30 pointer-events-none transition-transform duration-75"
              style={{ transform: `translate(${heroOffsetX}vw, ${heroOffsetY}px)` }}
            >
              <div className="relative w-[184px] h-[184px] flex items-center justify-center">
                {/* Separate Interlocking Clockwork Gears (Stage 2–4) */}
                {showGears && (
                  <div className="absolute -left-8 top-4 z-0 opacity-85 pointer-events-none">
                    <FxCanvas fxKey="CLOCK_GEAR_PAIR" w={76} h={58} />
                  </div>
                )}

                {/* Separate Ziku Driver Rotating Ring (Stage 2) */}
                {showDriverRing && (
                  <div className="absolute bottom-7 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
                    <FxCanvas fxKey="ZIKU_DRIVER_RING" w={132} h={72} />
                  </div>
                )}

                {/* Subtle Emblem on Recovery */}
                {fIdx >= 22 && (
                  <img
                    src={ZIO_EMBLEM_URL}
                    alt="Zi-O Emblem"
                    className="absolute w-32 h-32 object-contain opacity-20 -top-4 pointer-events-none"
                  />
                )}

                {/* BODY LAYER (Clean Zi-O Base Form suit, NO weapons mixed in!) */}
                <div className="relative z-10 drop-shadow-[0_0_14px_rgba(236,72,153,0.36)]">
                  <ZioBodyCanvas frameIdx={fIdx} size={184} flash={timeline.isHitStop} />
                </div>

                {/* Separate Clock Portal Disc at Extended Kicking Foot */}
                {showClockPortal && (
                  <div className="absolute -right-8 top-[56px] z-20 pointer-events-none opacity-95">
                    <FxCanvas fxKey="TIME_CLOCK_PORTAL" w={82} h={82} />
                  </div>
                )}

                {/* Dust FX on Landing Recovery */}
                {showDustPuff && (
                  <>
                    <div className="absolute -left-10 bottom-1 z-20 pointer-events-none">
                      <FxCanvas fxKey="DUST_PUFF" w={72} h={36} />
                    </div>
                    <div className="absolute -right-10 bottom-1 z-20 pointer-events-none">
                      <FxCanvas fxKey="DUST_PUFF" w={72} h={36} />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {showImpactBurst && (
            <div className="absolute z-40 left-[44%] top-[22%] pointer-events-none animate-ult-hit-pop">
              <div
                className="px-3 sm:px-5 py-1 sm:py-2 bg-gradient-to-r from-[#1E1B2E] via-pink-500 to-slate-200 border-2 border-white font-black italic text-base sm:text-3xl text-white shadow-[4px_4px_0_#090A0F]"
                style={{ fontFamily: 'var(--font-display)', textShadow: '2px 2px 0 #090A0F' }}
              >
                TIME BREAK!
              </div>
            </div>
          )}

          {/* 24-Frame Progress Strip */}
          <div className="relative z-40 mx-3 sm:mx-8 mb-2.5 sm:mb-4 grid grid-cols-12 gap-0.5 sm:gap-1">
            {ZIO_FINISHER_TIMELINE.map((frame, idx) => (
              <div
                key={frame.id}
                className={`h-1.5 border border-white/10 transition-colors ${
                  idx < fIdx
                    ? 'bg-pink-400'
                    : idx === fIdx
                      ? 'bg-white shadow-[0_0_8px_#EC4899]'
                      : frame.isKeyPose
                        ? 'bg-white/25'
                        : 'bg-white/10'
                }`}
              />
            ))}
          </div>

          {timeline.isHitStop && (
            <div
              className="absolute inset-0 z-40 pointer-events-none"
              style={{
                background: 'radial-gradient(circle at 64% 56%, rgba(255,255,255,0.42) 0%, rgba(236,72,153,0.22) 40%, transparent 72%)',
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};
