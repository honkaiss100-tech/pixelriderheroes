import React, { useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import {
  ZIO_FINISHER_POSE_ASSETS,
  ZIO_TIME_BREAK_SEQUENCE,
  ZIO_VFX_ASSETS,
  ZioPoseAsset,
  ZioVfxLayerRef,
} from '../data/zioSpriteAssets';
import {
  FinisherTimelineStep,
  getTotalTimelineDurationMs,
  useFinisherTimeline,
} from '../utils/finisherTimeline';
import { soundFx } from '../utils/soundFx';
import { FALLBACK_CUTSCENE_ENEMY, RiderCinemaPanelCanvas } from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

const ZIO_EMBLEM_URL = '/assets/emblems/20_zi-o.png';

const ZIO_STEPS: FinisherTimelineStep[] = ZIO_TIME_BREAK_SEQUENCE.map((stage) => ({
  id: stage.id,
  durationMs: stage.durationMs,
  hitStopMs: stage.hitStopMs,
  shake: stage.shake,
  cue: stage.cue,
}));

const CUTIN_INTRO_MS = 1220;
const ACTOR_SCALE = 3; // integer nearest-neighbor scale matching Ex-Aid native 64px height -> 192px stage height

export function getZioUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(CUTIN_INTRO_MS * scale) + getTotalTimelineDurationMs(ZIO_STEPS, speedMultiplier);
}

// Restrained pink & silver temporal particles
const TIME_SPARKS = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  leftPct: ((i * 19 + 8) % 88) + 6,
  delayMs: (i * 125) % 1000,
  sizePx: i % 3 === 0 ? 5 : 4,
  color: i % 3 === 0 ? '#EC4899' : i % 2 === 0 ? '#F472B6' : '#E2E8F0',
}));

const ZioLayeredActor: React.FC<{
  pose: ZioPoseAsset;
  vfx: ZioVfxLayerRef[];
  scale: number;
  flash?: boolean;
}> = ({ pose, vfx, scale, flash = false }) => {
  const behindVfx = vfx.filter((v) => v.z === 'behind');
  const frontVfx = vfx.filter((v) => v.z === 'front');

  const renderVfx = (layer: ZioVfxLayerRef, idx: number) => {
    const asset = ZIO_VFX_ASSETS[layer.key];
    if (!asset) return null;
    const leftPx = (asset.anchorDx + (layer.dx ?? 0)) * scale;
    const topPx = (asset.anchorDy + (layer.dy ?? 0)) * scale;
    return (
      <img
        key={`${layer.key}-${idx}`}
        src={asset.file}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="absolute pointer-events-none max-w-none"
        style={{
          left: leftPx,
          top: topPx,
          width: asset.width * scale,
          height: asset.height * scale,
          opacity: layer.opacity ?? 1,
          imageRendering: 'pixelated',
        }}
      />
    );
  };

  // Root (0, 0) is the pose's pivot point!
  // For grounded poses, pivotY = height - 1 sits directly on the floor baseline.
  // For airborne poses, pivot sits at sprite center.
  return (
    <div className="relative w-0 h-0">
      <div className="absolute left-0 top-0 z-10">{behindVfx.map(renderVfx)}</div>

      <img
        src={pose.file}
        alt={pose.label}
        draggable={false}
        className="absolute max-w-none z-20 pointer-events-none"
        style={{
          left: -pose.pivotX * scale,
          top: -pose.pivotY * scale,
          width: pose.width * scale,
          height: pose.height * scale,
          imageRendering: 'pixelated',
          filter: flash
            ? 'brightness(1.35) drop-shadow(0 0 12px rgba(236,72,153,0.75))'
            : 'drop-shadow(0 0 10px rgba(236,72,153,0.32))',
        }}
      />

      <div className="absolute left-0 top-0 z-30">{frontVfx.map(renderVfx)}</div>
    </div>
  );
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

  const stageIdx = Math.min(timeline.frameIndex, ZIO_TIME_BREAK_SEQUENCE.length - 1);
  const currentStage = ZIO_TIME_BREAK_SEQUENCE[stageIdx] ?? ZIO_TIME_BREAK_SEQUENCE[0];
  const currentPose = ZIO_FINISHER_POSE_ASSETS[currentStage.pose];

  const isTargetHit = currentStage.stageCode === '06' || currentStage.stageCode === '07';
  const showImpactBanner = currentStage.stageCode === '07';

  // Airborne poses align their center pivot above the ground line so they match grounded poses cleanly.
  const airborneLiftPx = currentPose.airborne ? -Math.round((currentPose.height / 2) * ACTOR_SCALE) : 0;
  const heroOffsetY = currentStage.offsetYpx + airborneLiftPx;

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

      {/* MAIN 8-STAGE PRODUCTION PNG FINISHER STAGE */}
      {phase === 'ACTION' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          <div className="relative z-40 mx-3 sm:mx-8 mt-2.5 sm:mt-4 flex items-center gap-2">
            <div className="px-2.5 py-1 bg-black/80 border border-pink-400/70 font-mono text-[10px] sm:text-xs font-bold text-pink-300 tracking-wider">
              {currentStage.title}
            </div>
            <div className="px-2 py-1 bg-black/75 border border-slate-400/60 font-mono text-[10px] sm:text-xs font-bold text-slate-200 hidden sm:block">
              {currentStage.subtitle} · {currentStage.stageCode}/08
            </div>
            {timeline.isHitStop && (
              <div className="px-2 py-0.5 bg-pink-400 text-[#0B0C14] font-mono text-[10px] font-black">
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
                  <div
                    key={`${target.name}-${idx}`}
                    className={`relative flex flex-col items-center ${!isPrimary ? 'hidden sm:flex opacity-90' : ''}`}
                  >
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

                    <div className="mt-1 px-2 py-0.5 bg-black/80 border border-rose-500/60 text-[9px] sm:text-[10px] font-mono font-bold text-rose-200 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Subtle Emblem on Recovery */}
            {currentStage.stageCode === '08' && (
              <img
                src={ZIO_EMBLEM_URL}
                alt="Zi-O Emblem"
                className="absolute z-10 w-36 h-36 object-contain opacity-20 -translate-x-[11vw] translate-y-2 pointer-events-none"
              />
            )}

            {/* Zi-O Actor anchored at floor baseline (left:50%, bottom:22%) + independent VFX layers */}
            <div
              className="absolute left-1/2 bottom-[22%] z-30 pointer-events-none transition-transform duration-100"
              style={{ transform: `translate(${currentStage.offsetXvw}vw, ${heroOffsetY}px)` }}
            >
              <ZioLayeredActor
                pose={currentPose}
                vfx={currentStage.vfx}
                scale={ACTOR_SCALE}
                flash={timeline.isHitStop}
              />
            </div>
          </div>

          {showImpactBanner && (
            <div className="absolute z-40 left-[44%] top-[20%] pointer-events-none animate-ult-hit-pop">
              <div
                className="px-3 sm:px-5 py-1 sm:py-2 bg-gradient-to-r from-[#1E1B2E] via-pink-500 to-slate-200 border-2 border-white font-black italic text-base sm:text-3xl text-white shadow-[4px_4px_0_#090A0F]"
                style={{ fontFamily: 'var(--font-display)', textShadow: '2px 2px 0 #090A0F' }}
              >
                TIME BREAK!
              </div>
            </div>
          )}

          {/* 8-Stage Progress Strip */}
          <div className="relative z-40 mx-3 sm:mx-8 mb-2.5 sm:mb-4 grid grid-cols-8 gap-1">
            {ZIO_TIME_BREAK_SEQUENCE.map((stage, idx) => (
              <div
                key={stage.id}
                className={`h-1.5 border border-white/10 transition-colors ${
                  idx < stageIdx
                    ? 'bg-pink-400'
                    : idx === stageIdx
                      ? 'bg-white shadow-[0_0_8px_#EC4899]'
                      : 'bg-white/15'
                }`}
              />
            ))}
          </div>

          {timeline.isHitStop && (
            <div
              className="absolute inset-0 z-40 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 64% 56%, rgba(255,255,255,0.42) 0%, rgba(236,72,153,0.22) 40%, transparent 72%)',
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};
