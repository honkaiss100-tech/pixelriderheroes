import React, { useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import {
  FOURZE_FINISHER_TIMELINE,
  FourzeFinisherStage,
  FourzeFxSpriteKey,
} from '../data/fourzeFinisherSprites';
import {
  FinisherTimelineStep,
  getTotalTimelineDurationMs,
  useFinisherTimeline,
} from '../utils/finisherTimeline';
import { drawFourzeFxFrame, drawFourzeTimelineFrame } from '../utils/pixelSpriteRenderer';
import { soundFx } from '../utils/soundFx';
import { FALLBACK_CUTSCENE_ENEMY, RiderCinemaPanelCanvas } from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

const FOURZE_EMBLEM_URL = '/assets/emblems/13_fourze.png';

// 24-frame RIDER_ROCKET_DRILL_KICK timeline (7 stages, brief hit-stop on Frame 18)
const FOURZE_STEPS: FinisherTimelineStep[] = FOURZE_FINISHER_TIMELINE.map((f, idx) => {
  if (idx === 0) return { id: f.id, durationMs: 220, cue: 'ultimate' };
  if (idx === 3) return { id: f.id, durationMs: 260, cue: 'sparkle' }; // Switch On
  if (idx === 4) return { id: f.id, durationMs: 240, cue: 'sparkle' }; // Limit Break Lock
  if (idx === 8) return { id: f.id, durationMs: 220, cue: 'sparkle' }; // Rocket Ignition
  if (idx === 13) return { id: f.id, durationMs: 190, cue: 'hit' };    // Rider Rocket Drill Kick launch
  if (idx === 17) return { id: f.id, durationMs: 190, hitStopMs: 120, shake: true, cue: 'ultimate' }; // Hit-Stop!
  if (idx === 18 || idx === 19) return { id: f.id, durationMs: 170, shake: true };
  if (idx === 22) return { id: f.id, durationMs: 360 }; // Stable landing hold
  return { id: f.id, durationMs: 145 };
});

const CUTIN_INTRO_MS = 1220;

export function getFourzeUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(CUTIN_INTRO_MS * scale) + getTotalTimelineDurationMs(FOURZE_STEPS, speedMultiplier);
}

const STAGE_META: Record<FourzeFinisherStage, { title: string; sub: string }> = {
  START: { title: '01 · START', sub: 'UCHU KITA!!' },
  LIMIT_BREAK: { title: '02 · LIMIT BREAK', sub: 'ROCKET · DRILL ON!' },
  PREPARATION: { title: '03 · PREPARATION', sub: 'R-ARM ROCKET · L-SHIN DRILL' },
  ACCELERATION: { title: '04 · ACCELERATION', sub: 'THRUST BOOST' },
  MAIN_FINISHER: { title: '05 · RIDER ROCKET DRILL KICK', sub: 'LOCKED PLACEMENT' },
  IMPACT: { title: '06 · IMPACT', sub: 'DRILL BURST!' },
  RECOVERY: { title: '07 · RECOVERY', sub: 'STABLE LANDING' },
};

// Restrained cosmic particles (sky-blue, white, orange)
const COSMIC_SPARKS = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  leftPct: ((i * 21 + 6) % 90) + 5,
  delayMs: (i * 120) % 1000,
  sizePx: i % 3 === 0 ? 5 : 4,
  color: i % 3 === 0 ? '#F97316' : i % 2 === 0 ? '#38BDF8' : '#F8FAFC',
}));

const FxCanvas: React.FC<{ fxKey: FourzeFxSpriteKey; w: number; h: number; className?: string }> = ({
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
    drawFourzeFxFrame(ctx, w, h, fxKey);
  }, [fxKey, w, h]);
  return <canvas ref={ref} width={w} height={h} className={className} style={{ imageRendering: 'pixelated', width: w, height: h }} />;
};

const FourzeBodyCanvas: React.FC<{ frameIdx: number; size: number; flash?: boolean }> = ({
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
    drawFourzeTimelineFrame(ctx, size, size, frameIdx, { showShadow: true, flash });
  }, [frameIdx, size, flash]);
  return <canvas ref={ref} width={size} height={size} style={{ imageRendering: 'pixelated', width: size, height: size }} />;
};

// Canon module anchor points relative to the 184×184 Fourze canvas per stage
// STRICTLY: ROCKET_MODULE = RIGHT FOREARM | DRILL_MODULE = LEFT SHIN
function getModuleAnchors(stage: FourzeFinisherStage): {
  rocket: { left: number; top: number; rot: number; w: number; h: number };
  drill: { left: number; top: number; rot: number; w: number; h: number };
} {
  if (stage === 'LIMIT_BREAK' || stage === 'PREPARATION') {
    return {
      rocket: { left: -6, top: 68, rot: -16, w: 66, h: 35 },  // RIGHT FOREARM (viewer's left)
      drill: { left: 108, top: 120, rot: 26, w: 68, h: 42 },  // LEFT SHIN (viewer's right)
    };
  }
  if (stage === 'ACCELERATION') {
    return {
      rocket: { left: 10, top: 54, rot: -8, w: 68, h: 36 },   // RIGHT FOREARM driving forward
      drill: { left: 106, top: 112, rot: 18, w: 70, h: 43 },  // LEFT SHIN surging forward
    };
  }
  // MAIN_FINISHER & IMPACT (Rider Rocket Drill Kick facing RIGHT)
  return {
    rocket: { left: -12, top: 52, rot: 8, w: 72, h: 38 },     // RIGHT FOREARM (upper-left arm)
    drill: { left: 112, top: 112, rot: 34, w: 78, h: 48 },    // LEFT SHIN (extended right kicking leg)
  };
}

export const FourzeUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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

  const timeline = useFinisherTimeline(FOURZE_STEPS, {
    active: phase === 'ACTION',
    speedMultiplier,
    onCue: (cue) => {
      if (!allowAudio || audioMutedRef.current || soundFx.getEffectiveVolume('ultimate') <= 0.001) return;
      if (cue === 'ultimate') soundFx.ultimate();
      else soundFx.cutsceneCue(cue);
    },
    onComplete: finishOnce,
  });

  const currentFrame = FOURZE_FINISHER_TIMELINE[timeline.frameIndex] ?? FOURZE_FINISHER_TIMELINE[0];
  const stageMeta = STAGE_META[currentFrame.stage];
  const fIdx = timeline.frameIndex;
  const anchors = getModuleAnchors(currentFrame.stage);

  const showLimitBreakRing = fIdx >= 3 && fIdx <= 6;
  const showRocketThrust = fIdx >= 8 && fIdx <= 18;
  const showImpactBurst = fIdx >= 17 && fIdx <= 19;
  const showDustPuff = fIdx >= 20 && fIdx <= 22;
  const isTargetHit = fIdx >= 16 && fIdx <= 20;

  const heroOffsetX = -19 + currentFrame.dx * 0.72;
  const heroOffsetY = currentFrame.dy * 1.35;

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider Fourze Rider Rocket Drill Kick"
      className={`fixed inset-0 z-[80] overflow-hidden select-none flex flex-col justify-between bg-[#060B14] ${
        phase === 'ACTION' && timeline.isShaking ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Clean Cosmic Space Grid */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(56,189,248,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(249,115,22,0.10) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none opacity-55"
        style={{
          background:
            'radial-gradient(circle at 28% 45%, rgba(56,189,248,0.18) 0%, transparent 50%), radial-gradient(circle at 75% 58%, rgba(249,115,22,0.18) 0%, transparent 50%)',
        }}
      />

      {/* Horizon Floor */}
      <div
        className="absolute inset-x-0 bottom-0 h-[28%] pointer-events-none opacity-60"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(56,189,248,0.32) 1px, transparent 1px), linear-gradient(to bottom, rgba(249,115,22,0.22) 1px, transparent 1px)',
          backgroundSize: '40px 24px',
          transform: 'perspective(380px) rotateX(62deg)',
          transformOrigin: 'bottom center',
        }}
      />

      {/* Restrained Cosmic Particles */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {COSMIC_SPARKS.map((p) => (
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
            className="inline-flex items-center justify-center p-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-sky-400/70 text-sky-200 cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          onClick={() => {
            timeline.cancel();
            finishOnce();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-amber-300/80 text-amber-100 text-xs font-mono font-bold cursor-pointer transition-colors"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* INTRO: Tokusatsu Diagonal Cut-In */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#050810]">
          <div className="h-11 sm:h-16 bg-black border-b border-sky-500/50 flex items-center justify-center gap-3">
            <img src={FOURZE_EMBLEM_URL} alt="Fourze" className="w-7 h-7 sm:w-9 sm:h-9 object-contain" />
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-sky-300"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              ROCKET! DRILL! ON!
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden">
            <div
              className="absolute inset-0 bg-gradient-to-br from-[#0C4A6E] via-[#0F172A] to-[#1E293B]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div className="absolute left-[4%] sm:left-[8%] top-[2%] w-[56vw] sm:w-[420px] h-[64%] sm:h-[70%] animate-ult-portrait">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="FACE"
                  accentPrimary="#38BDF8"
                  accentSecondary="#F97316"
                />
              </div>
            </div>
            <div
              className="absolute inset-0 bg-gradient-to-tl from-[#9A3412] via-[#1E293B] to-[#0C4A6E]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div className="absolute right-[2%] sm:right-[6%] bottom-[2%] w-[72vw] sm:w-[540px] h-[62%] sm:h-[68%]">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="BELT_FOOT"
                  accentPrimary="#38BDF8"
                  accentSecondary="#F97316"
                />
              </div>
            </div>

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="py-2 sm:py-3.5 border-y-4 border-white shadow-[0_0_34px_rgba(56,189,248,0.75)] flex flex-col items-center justify-center leading-none"
                  style={{
                    background: 'linear-gradient(90deg, #0284C7 0%, #F8FAFC 42%, #F97316 74%, #EA580C 100%)',
                  }}
                >
                  <span
                    className="text-xl sm:text-3xl font-black italic tracking-wider text-sky-900 -mb-1"
                    style={{ fontFamily: 'var(--font-display)', WebkitTextStroke: '1px #FFFFFF' }}
                  >
                    LIMIT BREAK!!
                  </span>
                  <span
                    className="text-xl sm:text-4xl font-black italic tracking-wide text-white"
                    style={{ fontFamily: 'var(--font-display)', WebkitTextStroke: '2px #090A0F', textShadow: '4px 4px 0 #090A0F' }}
                  >
                    ROCKET DRILL KICK!
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="h-11 sm:h-16 bg-black border-t border-orange-500/50 flex items-center justify-center">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAMEN RIDER FOURZE · BASE STATES
            </span>
          </div>
        </div>
      )}

      {/* MAIN 24-FRAME LAYERED STAGE */}
      {phase === 'ACTION' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          <div className="relative z-40 mx-3 sm:mx-8 mt-2.5 sm:mt-4 flex items-center gap-2">
            <div className="px-2.5 py-1 bg-black/80 border border-sky-400/70 font-mono text-[10px] sm:text-xs font-bold text-sky-300 tracking-wider">
              {stageMeta.title}
            </div>
            <div className="px-2 py-1 bg-black/75 border border-orange-400/60 font-mono text-[10px] sm:text-xs font-bold text-orange-200 hidden sm:block">
              {stageMeta.sub} · F{String(fIdx + 1).padStart(2, '0')}/24
            </div>
            {timeline.isHitStop && (
              <div className="px-2 py-0.5 bg-orange-400 text-[#0B0C14] font-mono text-[10px] font-black">
                HIT-STOP
              </div>
            )}
          </div>

          <div className="relative flex-1 min-h-0 w-full flex items-center justify-center">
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

                    {/* Concentrated Orange Drill Impact Burst (Compact — Fourze stays clearly visible!) */}
                    {isPrimary && showImpactBurst && (
                      <div className="absolute -left-6 top-6 z-40 pointer-events-none">
                        <FxCanvas fxKey="DRILL_IMPACT_BURST" w={118} h={118} />
                      </div>
                    )}

                    <div className="mt-1 px-2 py-0.5 bg-black/80 border border-rose-500/60 text-[9px] sm:text-[10px] font-mono font-bold text-rose-200 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Fourze Actor + Strictly Separated Equipment Layers */}
            <div
              className="absolute z-30 pointer-events-none transition-transform duration-75"
              style={{ transform: `translate(${heroOffsetX}vw, ${heroOffsetY}px)` }}
            >
              <div className="relative w-[184px] h-[184px] flex items-center justify-center">
                {/* Separate Restrained Cosmic Limit Break Ring */}
                {showLimitBreakRing && (
                  <div className="absolute inset-0 flex items-center justify-center z-0 pointer-events-none">
                    <FxCanvas fxKey="LIMIT_BREAK_RING" w={172} h={172} />
                  </div>
                )}

                {/* Subtle Emblem on Recovery */}
                {fIdx >= 22 && (
                  <img
                    src={FOURZE_EMBLEM_URL}
                    alt="Fourze Emblem"
                    className="absolute w-32 h-32 object-contain opacity-20 -top-4 pointer-events-none"
                  />
                )}

                {/* BODY LAYER (Clean Base States suit!) */}
                <div className="relative z-10 drop-shadow-[0_0_14px_rgba(56,189,248,0.35)]">
                  <FourzeBodyCanvas frameIdx={fIdx} size={184} flash={timeline.isHitStop} />
                </div>

                {/* EQUIPMENT LAYER A: ROCKET MODULE (STRICTLY RIGHT FOREARM) */}
                {currentFrame.rocketOnRightForearm && (
                  <div
                    className="absolute z-20 pointer-events-none"
                    style={{
                      left: `${anchors.rocket.left}px`,
                      top: `${anchors.rocket.top}px`,
                      transform: `rotate(${anchors.rocket.rot}deg)`,
                    }}
                  >
                    {showRocketThrust && (
                      <div className="absolute -left-10 top-0 pointer-events-none opacity-95">
                        <FxCanvas fxKey="ROCKET_THRUST" w={48} h={28} />
                      </div>
                    )}
                    <FxCanvas fxKey="ROCKET_MODULE" w={anchors.rocket.w} h={anchors.rocket.h} />
                  </div>
                )}

                {/* EQUIPMENT LAYER B: DRILL MODULE (STRICTLY LEFT SHIN) */}
                {currentFrame.drillOnLeftShin && (
                  <div
                    className="absolute z-20 pointer-events-none"
                    style={{
                      left: `${anchors.drill.left}px`,
                      top: `${anchors.drill.top}px`,
                      transform: `rotate(${anchors.drill.rot}deg)`,
                    }}
                  >
                    <FxCanvas fxKey="DRILL_MODULE" w={anchors.drill.w} h={anchors.drill.h} />
                  </div>
                )}

                {/* DUST FX on Landing Recovery */}
                {showDustPuff && (
                  <>
                    <div className="absolute -left-10 bottom-1 z-20 pointer-events-none">
                      <FxCanvas fxKey="DUST_PUFF" w={76} h={38} />
                    </div>
                    <div className="absolute -right-10 bottom-1 z-20 pointer-events-none">
                      <FxCanvas fxKey="DUST_PUFF" w={76} h={38} />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {showImpactBurst && (
            <div className="absolute z-40 left-[44%] top-[22%] pointer-events-none animate-ult-hit-pop">
              <div
                className="px-3 sm:px-5 py-1 sm:py-2 bg-gradient-to-r from-sky-600 via-orange-500 to-amber-400 border-2 border-white font-black italic text-base sm:text-3xl text-white shadow-[4px_4px_0_#090A0F]"
                style={{ fontFamily: 'var(--font-display)', textShadow: '2px 2px 0 #090A0F' }}
              >
                LIMIT BREAK!
              </div>
            </div>
          )}

          {/* 24-Frame Progress Strip */}
          <div className="relative z-40 mx-3 sm:mx-8 mb-2.5 sm:mb-4 grid grid-cols-12 gap-0.5 sm:gap-1">
            {FOURZE_FINISHER_TIMELINE.map((frame, idx) => (
              <div
                key={frame.id}
                className={`h-1.5 border border-white/10 transition-colors ${
                  idx < fIdx
                    ? 'bg-sky-400'
                    : idx === fIdx
                      ? 'bg-orange-400 shadow-[0_0_8px_#F97316]'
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
                background: 'radial-gradient(circle at 64% 56%, rgba(255,255,255,0.44) 0%, rgba(249,115,22,0.22) 40%, transparent 72%)',
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};
