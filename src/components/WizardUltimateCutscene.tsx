import React, { useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import {
  WIZARD_STRIKE_TIMELINE,
  WizardFxSpriteKey,
  WizardStrikeStage,
} from '../data/wizardFinisherSprites';
import {
  FinisherTimelineStep,
  getTotalTimelineDurationMs,
  useFinisherTimeline,
} from '../utils/finisherTimeline';
import { drawWizardFxFrame, drawWizardTimelineFrame } from '../utils/pixelSpriteRenderer';
import { soundFx } from '../utils/soundFx';
import { FALLBACK_CUTSCENE_ENEMY, RiderCinemaPanelCanvas } from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

const WIZARD_EMBLEM_URL = '/assets/emblems/14_wizard.png';

// 24-frame STRIKE_WIZARD timeline (7 stages, brief hit-stop on Frame 16)
const STRIKE_WIZARD_STEPS: FinisherTimelineStep[] = WIZARD_STRIKE_TIMELINE.map((f, idx) => {
  if (idx === 0) return { id: f.id, durationMs: 220, cue: 'ultimate' };
  if (idx === 2) return { id: f.id, durationMs: 260, cue: 'sparkle' }; // Kick Strike Ring
  if (idx === 5) return { id: f.id, durationMs: 260, cue: 'sparkle' }; // Magic Circle Summon
  if (idx === 7) return { id: f.id, durationMs: 240 }; // Mana Peak
  if (idx === 9) return { id: f.id, durationMs: 210, cue: 'sparkle' }; // Leap into Portal
  if (idx === 12) return { id: f.id, durationMs: 180, cue: 'hit' }; // Strike Wizard Drive
  if (idx === 15) return { id: f.id, durationMs: 190, hitStopMs: 120, shake: true, cue: 'ultimate' }; // Impact Hit-Stop!
  if (idx === 16 || idx === 17) return { id: f.id, durationMs: 170, shake: true };
  if (idx === 20) return { id: f.id, durationMs: 260 }; // Coat-flick landing
  if (idx === 22) return { id: f.id, durationMs: 360 }; // Showtime pose hold
  return { id: f.id, durationMs: 145 };
});

const CUTIN_INTRO_MS = 1280;

export function getWizardUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(CUTIN_INTRO_MS * scale) + getTotalTimelineDurationMs(STRIKE_WIZARD_STEPS, speedMultiplier);
}

const STAGE_BADGE: Record<WizardStrikeStage, { title: string; sub: string }> = {
  ANTICIPATION: { title: '01 · ANTICIPATION', sub: 'KICK STRIKE! PLEASE!' },
  MAGIC_ACTIVATION: { title: '02 · MAGIC ACTIVATION', sub: 'SUMMON MAGIC CIRCLE' },
  MOVEMENT: { title: '03 · LEAP THROUGH GATE', sub: 'RUNIC PORTAL' },
  FINISHER_CONTACT: { title: '04 · STRIKE WIZARD', sub: 'FLYING FLAME KICK' },
  IMPACT: { title: '05 · IMPACT', sub: 'FLAME BURST!' },
  RECOVERY: { title: '06 · RECOVERY', sub: 'COAT-FLICK LANDING' },
  RETURN_TO_IDLE: { title: '07 · SHOWTIME!', sub: 'RETURN TO IDLE' },
};

const MAGIC_PARTICLES = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  leftPct: ((i * 19 + 5) % 92) + 4,
  delayMs: (i * 110) % 1100,
  sizePx: i % 3 === 0 ? 6 : 4,
  color: i % 3 === 0 ? '#FEF08A' : i % 2 === 0 ? '#F97316' : '#EF4444',
}));

const WizardFxCanvas: React.FC<{ fxKey: WizardFxSpriteKey; width: number; height: number; className?: string }> = ({
  fxKey,
  width,
  height,
  className = '',
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  React.useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawWizardFxFrame(ctx, width, height, fxKey);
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

const WizardBodyCanvas: React.FC<{ frameIdx: number; size: number; flash?: boolean }> = ({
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
    drawWizardTimelineFrame(ctx, size, size, frameIdx, { showShadow: true, flash });
  }, [frameIdx, size, flash]);

  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      style={{ imageRendering: 'pixelated', width: size, height: size }}
    />
  );
};

export const WizardUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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

  const timeline = useFinisherTimeline(STRIKE_WIZARD_STEPS, {
    active: phase === 'ACTION',
    speedMultiplier,
    onCue: (cue) => {
      if (!allowAudio || audioMutedRef.current || soundFx.getEffectiveVolume('ultimate') <= 0.001) return;
      if (cue === 'ultimate') soundFx.ultimate();
      else soundFx.cutsceneCue(cue);
    },
    onComplete: finishOnce,
  });

  const currentFrame = WIZARD_STRIKE_TIMELINE[timeline.frameIndex] ?? WIZARD_STRIKE_TIMELINE[0];
  const stageMeta = STAGE_BADGE[currentFrame.stage];
  const fIdx = timeline.frameIndex;

  // Independent FX visibility strictly tied to timeline stages
  const showRing = fIdx >= 1 && fIdx <= 4;
  const showGroundCircle = fIdx >= 4 && fIdx <= 10;
  const showPortalGate = fIdx >= 8 && fIdx <= 12;
  const showKickTrail = fIdx >= 12 && fIdx <= 15;
  const showFlameBurst = fIdx >= 15 && fIdx <= 18;
  const showDustPuff = fIdx >= 19 && fIdx <= 21;
  const isTargetHit = fIdx >= 14 && fIdx <= 19;

  // Smooth horizontal & vertical travel from timeline metadata
  const heroOffsetX = -18 + currentFrame.dx * 0.72; // vw
  const heroOffsetY = currentFrame.dy * 1.4; // px

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider Wizard Strike Wizard Finisher"
      className={`fixed inset-0 z-[80] overflow-hidden select-none flex flex-col justify-between bg-[#0B0608] ${
        phase === 'ACTION' && timeline.isShaking ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Flame Style Ruby & Obsidian Grid Backdrop */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(239,68,68,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(251,146,60,0.12) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none opacity-60"
        style={{
          background:
            'radial-gradient(circle at 38% 60%, rgba(220,38,38,0.28) 0%, transparent 52%), radial-gradient(circle at 72% 48%, rgba(249,115,22,0.22) 0%, transparent 48%)',
        }}
      />

      {/* Horizon Floor */}
      <div
        className="absolute inset-x-0 bottom-0 h-[28%] pointer-events-none opacity-65"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(239,68,68,0.34) 1px, transparent 1px), linear-gradient(to bottom, rgba(251,191,36,0.26) 1px, transparent 1px)',
          backgroundSize: '40px 24px',
          transform: 'perspective(380px) rotateX(62deg)',
          transformOrigin: 'bottom center',
        }}
      />

      {/* Controlled Red / Orange / Gold Particles */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {MAGIC_PARTICLES.map((p) => (
          <span
            key={p.id}
            className="absolute bottom-6 animate-ult-particle"
            style={{
              left: `${p.leftPct}%`,
              width: `${p.sizePx}px`,
              height: `${p.sizePx}px`,
              backgroundColor: p.color,
              animationDelay: `${p.delayMs}ms`,
              boxShadow: `0 0 8px ${p.color}`,
            }}
          />
        ))}
      </div>

      {/* Top Audio Mute & Skip Controls */}
      <div className="absolute top-2.5 right-3 z-50 flex items-center gap-2">
        {allowAudio && (
          <button
            onClick={() => {
              soundFx.unlockAudio();
              setAudioMuted((prev) => !prev);
            }}
            aria-label={audioMuted ? 'เปิดเสียงท่าไม้ตาย' : 'ปิดเสียงท่าไม้ตาย'}
            className="inline-flex items-center justify-center p-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-red-400/70 text-red-200 cursor-pointer transition-colors"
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
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#070405]">
          <div className="h-11 sm:h-16 bg-black border-b border-red-500/50 flex items-center justify-center gap-3">
            <img src={WIZARD_EMBLEM_URL} alt="Wizard" className="w-7 h-7 sm:w-9 sm:h-9 object-contain" />
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-red-300"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              LUPATCHI MAGIC TOUCH · GO!
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden">
            <div
              className="absolute inset-0 bg-gradient-to-br from-[#450A0A] via-[#7F1D1D] to-[#18181B]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div className="absolute left-[4%] sm:left-[8%] top-[2%] w-[56vw] sm:w-[420px] h-[64%] sm:h-[70%] animate-ult-portrait">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="FACE"
                  accentPrimary="#EF4444"
                  accentSecondary="#F59E0B"
                />
              </div>
            </div>
            <div
              className="absolute inset-0 bg-gradient-to-tl from-[#7C2D12] via-[#1C1917] to-[#450A0A]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div className="absolute right-[2%] sm:right-[6%] bottom-[2%] w-[72vw] sm:w-[540px] h-[62%] sm:h-[68%]">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="BELT_FOOT"
                  accentPrimary="#EF4444"
                  accentSecondary="#FDE047"
                />
              </div>
            </div>

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="py-2 sm:py-3.5 border-y-4 border-[#FEF08A] shadow-[0_0_40px_rgba(239,68,68,0.85)] flex flex-col items-center justify-center leading-none"
                  style={{
                    background: 'linear-gradient(90deg, #7F1D1D 0%, #DC2626 35%, #F97316 68%, #FEF08A 100%)',
                  }}
                >
                  <span
                    className="text-xl sm:text-3xl font-black italic tracking-wider text-white -mb-1"
                    style={{ fontFamily: 'var(--font-display)', WebkitTextStroke: '1.5px #090A0F' }}
                  >
                    KICK STRIKE!
                  </span>
                  <span
                    className="text-2xl sm:text-5xl font-black italic tracking-wide text-[#FEF08A]"
                    style={{ fontFamily: 'var(--font-display)', WebkitTextStroke: '2px #090A0F', textShadow: '4px 4px 0 #090A0F' }}
                  >
                    STRIKE WIZARD!
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="h-11 sm:h-16 bg-black border-t border-amber-400/50 flex items-center justify-center">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAMEN RIDER WIZARD · FLAME STYLE
            </span>
          </div>
        </div>
      )}

      {/* MAIN 24-FRAME LAYERED STRIKE_WIZARD STAGE */}
      {phase === 'ACTION' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          {/* Top Stage & Frame Indicator */}
          <div className="relative z-40 mx-3 sm:mx-8 mt-2.5 sm:mt-4 flex items-center gap-2">
            <div className="px-2.5 py-1 bg-black/80 border border-red-500/70 font-mono text-[10px] sm:text-xs font-bold text-red-300 tracking-wider">
              {stageMeta.title}
            </div>
            <div className="px-2 py-1 bg-black/75 border border-amber-400/60 font-mono text-[10px] sm:text-xs font-bold text-amber-200 hidden sm:block">
              {stageMeta.sub} · F{String(fIdx + 1).padStart(2, '0')}/24
            </div>
            {timeline.isHitStop && (
              <div className="px-2 py-0.5 bg-amber-400 text-[#120604] font-mono text-[10px] font-black">
                HIT-STOP
              </div>
            )}
          </div>

          {/* Center Layered Stage: FX Behind -> Body -> FX In Front -> Enemy */}
          <div className="relative flex-1 min-h-0 w-full flex items-center justify-center">
            {/* Target Enemy (Right Side) */}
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

                    {/* LAYER: Expanding Controlled Flame Burst (Separate FX Layer) */}
                    {isPrimary && showFlameBurst && (
                      <div className="absolute inset-0 flex items-center justify-center z-40 pointer-events-none scale-125">
                        <WizardFxCanvas fxKey="FLAME_BURST" width={160} height={160} />
                      </div>
                    )}

                    <div className="mt-1 px-2 py-0.5 bg-black/80 border border-rose-500/60 text-[9px] sm:text-[10px] font-mono font-bold text-rose-200 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* LAYER 1 (Back FX): Ground Magic Circle */}
            {showGroundCircle && (
              <div
                className="absolute z-10 pointer-events-none transition-opacity duration-150"
                style={{ transform: 'translate(-18vw, 72px)' }}
              >
                <WizardFxCanvas fxKey="MAGIC_CIRCLE_GROUND" width={220} height={78} />
              </div>
            )}

            {/* LAYER 2 (Back FX): Vertical Magic Portal Gate */}
            {showPortalGate && (
              <div
                className="absolute z-15 pointer-events-none drop-shadow-[0_0_24px_rgba(239,68,68,0.85)]"
                style={{ transform: 'translate(-2vw, -16px)' }}
              >
                <WizardFxCanvas fxKey="MAGIC_PORTAL_GATE" width={118} height={210} />
              </div>
            )}

            {/* LAYER 3: Clean Wizard Body Actor (NO merged portals/flames!) */}
            <div
              className="absolute z-30 pointer-events-none transition-transform duration-75"
              style={{
                transform: `translate(${heroOffsetX}vw, ${heroOffsetY}px)`,
              }}
            >
              <div className="relative flex items-center justify-center drop-shadow-[0_0_18px_rgba(239,68,68,0.45)]">
                {/* Subtle Emblem behind Showtime recovery */}
                {fIdx >= 22 && (
                  <img
                    src={WIZARD_EMBLEM_URL}
                    alt="Wizard Emblem"
                    className="absolute w-36 h-36 object-contain opacity-25 -top-4 pointer-events-none"
                  />
                )}

                <WizardBodyCanvas frameIdx={fIdx} size={184} flash={timeline.isHitStop} />

                {/* LAYER 4 (Equipment FX): Kick Strike Ring */}
                {showRing && (
                  <div className="absolute right-3 top-14 pointer-events-none animate-pulse">
                    <WizardFxCanvas fxKey="KICK_STRIKE_RING" width={54} height={54} />
                  </div>
                )}

                {/* LAYER 5 (Trail FX): Circular Flame Kick Ring & Flowing Wisps (NO drill!) */}
                {showKickTrail && (
                  <div className="absolute -right-14 bottom-4 pointer-events-none opacity-95">
                    <WizardFxCanvas fxKey="KICK_FLAME_TRAIL" width={140} height={90} />
                  </div>
                )}

                {/* LAYER 6 (Dust FX): Recovery Landing Puffs */}
                {showDustPuff && (
                  <>
                    <div className="absolute -left-12 bottom-1 pointer-events-none">
                      <WizardFxCanvas fxKey="DUST_PUFF" width={82} height={42} />
                    </div>
                    <div className="absolute -right-12 bottom-1 pointer-events-none">
                      <WizardFxCanvas fxKey="DUST_PUFF" width={82} height={42} />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Impact Text Callout */}
          {showFlameBurst && (
            <div className="absolute z-40 left-[46%] top-[24%] pointer-events-none animate-ult-hit-pop">
              <div
                className="px-3 sm:px-5 py-1 sm:py-2 bg-gradient-to-r from-red-700 via-orange-500 to-amber-400 border-2 border-[#FEF08A] font-black italic text-base sm:text-3xl text-white shadow-[4px_4px_0_#090A0F]"
                style={{ fontFamily: 'var(--font-display)', textShadow: '2px 2px 0 #090A0F' }}
              >
                STRIKE WIZARD!
              </div>
            </div>
          )}

          {/* 24-Frame Progress Strip */}
          <div className="relative z-40 mx-3 sm:mx-8 mb-2.5 sm:mb-4 grid grid-cols-12 gap-0.5 sm:gap-1">
            {WIZARD_STRIKE_TIMELINE.map((frame, idx) => (
              <div
                key={frame.id}
                className={`h-1.5 border border-white/10 transition-colors ${
                  idx < fIdx
                    ? 'bg-red-500'
                    : idx === fIdx
                      ? 'bg-amber-300 shadow-[0_0_8px_#FDE047]'
                      : frame.isKeyPose
                        ? 'bg-white/25'
                        : 'bg-white/10'
                }`}
              />
            ))}
          </div>

          {/* Subtle Impact Flash */}
          {timeline.isHitStop && (
            <div
              className="absolute inset-0 z-40 pointer-events-none"
              style={{
                background: 'radial-gradient(circle at 65% 54%, rgba(255,255,255,0.52) 0%, rgba(249,115,22,0.28) 42%, transparent 74%)',
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};
