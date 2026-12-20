import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Shield, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  AGITO_FINISHER_SPRITES,
  AgitoFinisherPose,
} from '../data/agitoFinisherSprites';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  PixelExplosionEffect,
  RiderCinemaPanelCanvas,
  UltimateTargetEnemy,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

type CutscenePhase = 'CHARGE' | 'CUTIN' | 'ACTION';
type AgitoActionStage = AgitoFinisherPose;

const AGITO_CREST_EMBLEM = '/assets/emblems/02_agito.png';

// Total cutscene duration (ms): CHARGE (0–780) + CUTIN (780–1820) + ACTION (1820–6200)
const PHASE_CUTIN_MS = 780;
const PHASE_ACTION_MS = 1820;
export const AGITO_ULTIMATE_DURATION_MS = 6200;

// 10-stage Agito Rider Kick timeline offsets relative to ACTION start (4380ms total)
const STAGE_TIMELINE: Array<{ stage: AgitoActionStage; label: string; offsetMs: number }> = [
  { stage: 'CHARGE', label: '01 · CHARGE', offsetMs: 0 },
  { stage: 'WINDUP', label: '02 · WIND-UP', offsetMs: 380 },
  { stage: 'DASH', label: '03 · DASH', offsetMs: 740 },
  { stage: 'TAKEOFF', label: '04 · TAKEOFF', offsetMs: 1180 },
  { stage: 'PREP', label: '05 · KICK PREP', offsetMs: 1500 },
  { stage: 'KICK', label: '06 · FLYING KICK', offsetMs: 1860 },
  { stage: 'IMPACT', label: '07 · IMPACT', offsetMs: 2260 },
  { stage: 'RECOVERY', label: '08 · RECOVERY', offsetMs: 2820 },
  { stage: 'FINISH', label: '09 · FINISH POSE', offsetMs: 3260 },
  { stage: 'VICTORY', label: '10 · VICTORY', offsetMs: 3780 },
];

export function getAgitoUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(AGITO_ULTIMATE_DURATION_MS * scale);
}

// Deterministic pixel sparks, speed lines, dust puffs & radial impact rays
const GOLDEN_SPARKS = Array.from({ length: 22 }, (_, idx) => ({
  id: idx,
  leftPct: ((idx * 23 + 7) % 90) + 5,
  delayMs: (idx * 85) % 950,
  sizePx: idx % 3 === 0 ? 6 : 4,
  color: idx % 3 === 0 ? '#FEF08A' : idx % 2 === 0 ? '#FBBF24' : '#F59E0B',
}));

const LIGHT_TRAILS = Array.from({ length: 12 }, (_, idx) => ({
  id: idx,
  topPct: 16 + idx * 6.5,
  widthPct: 26 + ((idx * 19) % 40),
  delayMs: (idx * 45) % 280,
  color: idx % 2 === 0 ? '#FEF08A' : '#F59E0B',
}));

const DUST_CLOUDS = [
  { id: 0, dx: -34, dy: 4, size: 12 },
  { id: 1, dx: -52, dy: -4, size: 16 },
  { id: 2, dx: -72, dy: 2, size: 10 },
  { id: 3, dx: 22, dy: 4, size: 12 },
  { id: 4, dx: 42, dy: -4, size: 14 },
];

const IMPACT_RAYS = Array.from({ length: 12 }, (_, idx) => ({
  id: idx,
  deg: idx * 30,
  lenPx: idx % 2 === 0 ? 110 : 74,
  color: idx % 2 === 0 ? '#FFFFFF' : '#FACC15',
}));

const VICTORY_STARS = [
  { id: 0, dx: -52, dy: -110, size: 8, delay: 0 },
  { id: 1, dx: 54, dy: -98, size: 8, delay: 120 },
  { id: 2, dx: -38, dy: -42, size: 6, delay: 210 },
  { id: 3, dx: 46, dy: -36, size: 6, delay: 90 },
  { id: 4, dx: 0, dy: -136, size: 8, delay: 180 },
];

const HIT_POPUPS_AGITO = [
  {
    id: 'a-hit-1',
    text: 'RIDER KICK!',
    top: '20%',
    left: '52%',
    delay: 0,
    bg: 'from-amber-400 via-yellow-500 to-orange-500',
    border: '#FFFFFF',
  },
  {
    id: 'a-hit-2',
    text: 'CRITICAL!',
    top: '39%',
    left: '44%',
    delay: 100,
    bg: 'from-yellow-300 via-amber-500 to-rose-600',
    border: '#FEF08A',
  },
  {
    id: 'a-hit-3',
    text: 'AWAKENED!',
    top: '57%',
    left: '56%',
    delay: 180,
    bg: 'from-amber-600 to-yellow-500',
    border: '#FFFFFF',
  },
];

// Position & scale per stage on the fixed side-scrolling battle plane
// Strictly NO rotation, NO flip, NO sudden jumps
function getHeroTransform(stage: AgitoActionStage): {
  leftPct: number;
  bottomPct: number;
  scale: number;
} {
  switch (stage) {
    case 'CHARGE':
      return { leftPct: 22, bottomPct: 16, scale: 1.05 };
    case 'WINDUP':
      return { leftPct: 20, bottomPct: 16, scale: 1.07 };
    case 'DASH':
      return { leftPct: 38, bottomPct: 16, scale: 1.05 };
    case 'TAKEOFF':
      return { leftPct: 47, bottomPct: 35, scale: 1.04 };
    case 'PREP':
      return { leftPct: 54, bottomPct: 44, scale: 1.08 };
    case 'KICK':
      return { leftPct: 62, bottomPct: 30, scale: 1.13 };
    case 'IMPACT':
      return { leftPct: 65, bottomPct: 20, scale: 1.16 };
    case 'RECOVERY':
      return { leftPct: 32, bottomPct: 16, scale: 1.02 };
    case 'FINISH':
      return { leftPct: 29, bottomPct: 16, scale: 1.1 };
    case 'VICTORY':
      return { leftPct: 29, bottomPct: 16, scale: 1.1 };
  }
}

// Cache offscreen canvases for each crisp 64px-grid Agito finisher pose
const agitoPoseCanvasCache = new Map<AgitoFinisherPose, HTMLCanvasElement>();

function getAgitoPoseCanvas(pose: AgitoFinisherPose): HTMLCanvasElement {
  const cached = agitoPoseCanvasCache.get(pose);
  if (cached) return cached;
  const sprite = AGITO_FINISHER_SPRITES[pose];
  const canvas = document.createElement('canvas');
  canvas.width = sprite.width;
  canvas.height = sprite.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let y = 0; y < sprite.height; y++) {
      const row = sprite.matrix[y];
      for (let x = 0; x < sprite.width; x++) {
        const col = row[x];
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
  agitoPoseCanvasCache.set(pose, canvas);
  return canvas;
}

interface AgitoPixelPoseProps {
  pose: AgitoFinisherPose;
  className?: string;
}

/**
 * Layer 1 (Agito Character): Renders Agito's crisp 64px-grid Rider Kick pose at
 * nearest-neighbor scale matching Ex-Aid's exact pixel resolution.
 */
const AgitoPixelPoseCanvas: React.FC<AgitoPixelPoseProps> = ({
  pose,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sprite = AGITO_FINISHER_SPRITES[pose];
  const drawSize = 180;
  const unitScale = (drawSize * 0.86) / 64;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const src = getAgitoPoseCanvas(pose);
    ctx.clearRect(0, 0, drawSize, drawSize);
    ctx.imageSmoothingEnabled = false;

    let drawW = Math.round(sprite.width * unitScale);
    let drawH = Math.round(sprite.height * unitScale);
    if (drawW > drawSize * 0.96) {
      const shrink = (drawSize * 0.96) / drawW;
      drawW = Math.round(drawW * shrink);
      drawH = Math.round(drawH * shrink);
    }
    const groundY = Math.round(drawSize * 0.95);
    const gapOffset = Math.round(sprite.bottomGapPx * unitScale);
    const drawX = Math.round((drawSize - drawW) / 2);
    const drawY = Math.max(2, groundY - drawH - gapOffset);

    ctx.drawImage(src, 0, 0, sprite.width, sprite.height, drawX, drawY, drawW, drawH);
  }, [pose, sprite.width, sprite.height, sprite.bottomGapPx, unitScale]);

  return (
    <canvas
      ref={canvasRef}
      width={drawSize}
      height={drawSize}
      className={`pixelated select-none ${className}`}
    />
  );
};

export const AgitoUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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
  const [stage, setStage] = useState<AgitoActionStage>('CHARGE');
  const [hitFlash, setHitFlash] = useState(false);
  const [hitStop, setHitStop] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [audioMuted, setAudioMuted] = useState(
    () => !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001
  );

  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const isFinal = formMode === 'FINAL';
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  const accentPrimary = isFinal ? '#FFFFFF' : '#FBBF24';
  const accentSecondary = isFinal ? '#EF4444' : '#F59E0B';

  const resolvedTargets: UltimateTargetEnemy[] = useMemo(
    () =>
      targetEnemies && targetEnemies.length > 0
        ? targetEnemies.slice(0, 3)
        : [FALLBACK_CUTSCENE_ENEMY],
    [targetEnemies]
  );

  const slashTitle = useMemo(() => {
    const raw = isFinal
      ? 'SHINING TWIN KICK!'
      : (skillName || 'AGITO RIDER KICK').trim().toUpperCase();
    const withBang = raw.endsWith('!') ? raw : `${raw}!`;
    const words = withBang.split(/\s+/);
    if (words.length >= 2) {
      return {
        top: words.slice(0, -1).join(' '),
        main: words[words.length - 1],
      };
    }
    return { top: 'RIDER', main: withBang };
  }, [isFinal, skillName]);

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  // Pre-warm all 10 pixel poses immediately on mount for zero-flicker transitions
  useEffect(() => {
    if (!isFinal) {
      STAGE_TIMELINE.forEach(({ stage: pose }) => {
        getAgitoPoseCanvas(pose);
      });
    }
  }, [isFinal]);

  // Main 10-stage timeline: CHARGE -> CUTIN -> ACTION (CHARGE .. VICTORY)
  useEffect(() => {
    completedRef.current = false;
    setPhase('CHARGE');
    setStage('CHARGE');
    setHitFlash(false);
    setHitStop(false);
    setShaking(false);

    const timers: number[] = [];
    const playCue = (fn: () => void) => {
      if (
        allowAudio &&
        !audioMutedRef.current &&
        soundFx.getEffectiveVolume('ultimate') > 0.001
      ) {
        fn();
      }
    };
    const schedule = (ms: number, fn: () => void) => {
      timers.push(window.setTimeout(fn, Math.round(ms * scale)));
    };

    // Phase 1: CHARGE
    playCue(() => soundFx.buff('ultimate'));

    // Phase 2: CUTIN (Diagonal Tokusatsu Split)
    schedule(PHASE_CUTIN_MS, () => {
      setPhase('CUTIN');
      playCue(() => soundFx.cutsceneCue('sparkle'));
    });

    // Phase 3: ACTION (10-stage Agito Rider Kick sequence)
    schedule(PHASE_ACTION_MS, () => {
      setPhase('ACTION');
      setStage('CHARGE');
      playCue(() => soundFx.buff('ultimate'));
    });

    schedule(PHASE_ACTION_MS + 380, () => {
      setStage('WINDUP');
      playCue(() => soundFx.skill());
    });

    schedule(PHASE_ACTION_MS + 740, () => {
      setStage('DASH');
      playCue(() => soundFx.tap());
    });

    schedule(PHASE_ACTION_MS + 1180, () => {
      setStage('TAKEOFF');
      setShaking(true);
      playCue(() => soundFx.hit());
      schedule(160, () => setShaking(false));
    });

    schedule(PHASE_ACTION_MS + 1500, () => {
      setStage('PREP');
    });

    schedule(PHASE_ACTION_MS + 1860, () => {
      setStage('KICK');
      playCue(() => soundFx.ultimate());
    });

    // Stage 07: IMPACT with subtle hit-stop, golden-white flash & controlled shake
    schedule(PHASE_ACTION_MS + 2260, () => {
      setStage('IMPACT');
      setHitStop(true);
      setHitFlash(true);
      setShaking(true);
      playCue(() => soundFx.explosion());
      timers.push(window.setTimeout(() => setHitFlash(false), 115));
      timers.push(window.setTimeout(() => setHitStop(false), 160));
      timers.push(window.setTimeout(() => setShaking(false), 320));
    });

    // Stage 08: RECOVERY landing with subtle impact shake
    schedule(PHASE_ACTION_MS + 2820, () => {
      setStage('RECOVERY');
      setShaking(true);
      playCue(() => soundFx.tap());
      timers.push(window.setTimeout(() => setShaking(false), 140));
    });

    // Stage 09: FINISH POSE (golden aura fades gradually)
    schedule(PHASE_ACTION_MS + 3260, () => {
      setStage('FINISH');
      playCue(() => soundFx.buff('ultimate'));
    });

    // Stage 10: VICTORY (heroic pose with golden pixel sparkles)
    schedule(PHASE_ACTION_MS + 3780, () => {
      setStage('VICTORY');
      playCue(() => soundFx.cutsceneCue('sparkle'));
    });

    schedule(AGITO_ULTIMATE_DURATION_MS, () => {
      finishOnce();
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [allowAudio, scale]);

  const heroPos = getHeroTransform(stage);
  const stageIdx = STAGE_TIMELINE.findIndex((s) => s.stage === stage);
  const enemyStruck = stage === 'IMPACT';
  const enemyDefeated =
    stage === 'RECOVERY' || stage === 'FINISH' || stage === 'VICTORY';

  const transitionDurationMs = hitStop
    ? 40
    : stage === 'DASH'
      ? Math.round(410 * scale)
      : stage === 'TAKEOFF'
        ? Math.round(290 * scale)
        : stage === 'PREP'
          ? Math.round(270 * scale)
          : stage === 'KICK'
            ? Math.round(360 * scale)
            : stage === 'IMPACT'
              ? Math.round(70 * scale)
              : stage === 'RECOVERY'
                ? Math.round(240 * scale)
                : 180;

  // Map Final Form fallback to standard PixelSprite anims
  const finalFormAnim =
    stage === 'CHARGE' || stage === 'WINDUP'
      ? 'SKILL'
      : stage === 'DASH'
        ? 'DASH'
        : stage === 'TAKEOFF' ||
            stage === 'PREP' ||
            stage === 'KICK' ||
            stage === 'IMPACT'
          ? 'FINISHER'
          : stage === 'RECOVERY'
            ? 'IDLE'
            : 'VICTORY';

  return (
    <div
      role="dialog"
      aria-label={`${character.title} Ultimate Finisher`}
      className={`fixed inset-0 z-[80] flex flex-col justify-between overflow-hidden bg-[#070910] select-none ${
        shaking ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Background: Dark Obsidian & Sun-Gold Radiance (Agito Ground Form Identity) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: isFinal
            ? 'radial-gradient(ellipse at 52% 60%, rgba(255,255,255,0.28) 0%, rgba(220,38,38,0.28) 38%, rgba(7,9,16,0.98) 80%)'
            : 'radial-gradient(ellipse at 52% 60%, rgba(245,158,11,0.34) 0%, rgba(120,53,15,0.42) 38%, rgba(7,9,16,0.98) 80%)',
        }}
      />

      {/* Crisp Pixel Scanlines (No Blur) */}
      <div
        className="absolute inset-0 pointer-events-none opacity-25"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(251,191,36,0.08) 0px, rgba(251,191,36,0.08) 2px, transparent 2px, transparent 6px)',
        }}
      />

      {/* LAYER 5: Environmental Effects — Crest Watermark & Ground Plane */}
      {phase !== 'CUTIN' && (
        <img
          src={AGITO_CREST_EMBLEM}
          alt=""
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[clamp(140px,28vw,310px)] h-auto pixelated transition-all duration-300 ${
            phase === 'CHARGE' || stage === 'CHARGE'
              ? 'opacity-25 scale-105'
              : stage === 'FINISH' || stage === 'VICTORY'
                ? 'opacity-35 scale-115'
                : 'opacity-12 scale-95'
          }`}
        />
      )}

      {phase !== 'CUTIN' && (
        <div
          className="absolute left-0 right-0 bottom-0 h-[21%] pointer-events-none border-t-2 border-amber-400/70"
          style={{
            background:
              'linear-gradient(180deg, rgba(36,24,10,0.96) 0%, rgba(11,13,22,0.99) 100%)',
          }}
        >
          <div
            className="absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(90deg, rgba(251,191,36,0.28) 1px, transparent 1px), linear-gradient(0deg, rgba(251,191,36,0.18) 1px, transparent 1px)',
              backgroundSize: '32px 20px',
            }}
          />
          {/* Ground Impact Cracks during Recovery */}
          {stage === 'RECOVERY' && (
            <div
              className="pointer-events-none absolute left-[24%] top-0 w-36 h-5 flex items-start gap-2"
              aria-hidden="true"
            >
              <span className="block w-8 h-[3px] bg-amber-300/80 rotate-[14deg]" />
              <span className="block w-12 h-[3px] bg-amber-200/70 -rotate-[8deg]" />
              <span className="block w-7 h-[3px] bg-amber-400/75 rotate-[22deg]" />
            </div>
          )}
        </div>
      )}

      {/* Environmental Floating Golden Pixel Sparks */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {GOLDEN_SPARKS.map((p) => (
          <span
            key={p.id}
            className="absolute bottom-[18%] animate-ult-particle"
            style={{
              left: `${p.leftPct}%`,
              width: `${p.sizePx}px`,
              height: `${p.sizePx}px`,
              backgroundColor: p.color,
              animationDelay: `${p.delayMs}ms`,
            }}
          />
        ))}
      </div>

      {/* Top Audio & SKIP Controls */}
      <div className="absolute top-2.5 right-3 z-50 flex items-center gap-2">
        {allowAudio && (
          <button
            type="button"
            onClick={() => {
              soundFx.unlockAudio();
              setAudioMuted((prev) => !prev);
            }}
            aria-label={audioMuted ? 'เปิดเสียงท่าไม้ตาย' : 'ปิดเสียงท่าไม้ตาย'}
            className="inline-flex items-center justify-center p-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-amber-400/80 text-amber-200 cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          type="button"
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-amber-300/80 text-amber-100 text-xs font-mono font-bold cursor-pointer transition-colors"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* =================================================================
          PHASE 1: CHARGE (Arcade Ring Charge — Matches Kuuga / Ex-Aid)
         ================================================================= */}
      {phase === 'CHARGE' && (
        <>
          <div className="relative z-20 mx-3 sm:mx-8 mt-2.5 sm:mt-4 border border-amber-400/80 bg-[#181207]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-amber-300">
              {isFinal ? 'SHINING EVOLUTION' : 'ALTERING AWAKENING'}
            </span>
            <span className="text-white hidden sm:inline">
              {isFinal ? 'SHINING FORM · FINAL' : 'GROUND FORM · HEISEI #02'}
            </span>
            <span className="text-yellow-200 pr-24">AGITO SEAL READY</span>
          </div>

          <div className="relative z-20 flex-1 min-h-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center w-56 h-56 sm:w-72 sm:h-72 landscape-cutscene-ring-wrap">
              <div
                className="absolute w-56 h-56 sm:w-72 sm:h-72 rounded-full border-2 animate-ult-ring pointer-events-none landscape-cutscene-ring"
                style={{
                  borderColor: accentPrimary,
                  boxShadow: `0 0 24px ${accentPrimary}88`,
                }}
              />
              <div
                className="absolute w-44 h-44 sm:w-56 sm:h-56 rounded-full border-2 border-dashed animate-ult-ring pointer-events-none landscape-cutscene-ring-inner"
                style={{
                  borderColor: accentSecondary,
                  animationDirection: 'reverse',
                  animationDuration: '0.95s',
                }}
              />
              <div className="relative z-10 landscape-cutscene-sprite">
                <PixelSprite
                  character={character}
                  mode="BATTLE"
                  anim="SKILL"
                  size={168}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                />
              </div>
            </div>

            <div className="absolute bottom-2 sm:bottom-4 left-4 sm:left-10 z-30">
              <div
                className="text-base sm:text-2xl font-bold tracking-wide drop-shadow-[0_2px_0_#000]"
                style={{ fontFamily: 'var(--font-display)', color: '#FEF08A' }}
              >
                {`PLAYER 02 // ${character.name.toUpperCase()}`}
              </div>
              <div className="text-[11px] sm:text-sm font-mono font-bold text-amber-300 tracking-wider flex items-center gap-1.5">
                {isFinal && <Shield className="w-3.5 h-3.5 text-white" />}
                <span>
                  {isFinal
                    ? 'SHINING CALIBER - READY!'
                    : 'ALTERING UNLEASHED - RIDER KICK!'}
                </span>
              </div>
            </div>
          </div>

          <div className="relative z-20 mx-3 sm:mx-8 mb-2.5 sm:mb-4 border border-amber-400/80 bg-[#181207]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-amber-300">{character.name.toUpperCase()}</span>
            <span className="text-white hidden sm:inline">FINISHER SYSTEM : ONLINE</span>
            <span className="text-yellow-200">GOLDEN POWER</span>
          </div>
        </>
      )}

      {/* =================================================================
          PHASE 2: CUTIN (Diagonal Tokusatsu Split)
         ================================================================= */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#070910]">
          <div className="h-11 sm:h-16 bg-black border-b border-amber-400/70 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-amber-200 inline-flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
              <span>{isFinal ? 'SHINING FORM!!' : 'AGITO · GROUND FORM!!'}</span>
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-200" />
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#070910]">
            {/* Upper-Left Panel: Helmet & Red Compound Eyes */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#3B2606] via-[#1C1408] to-[#0A0D16]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-65"
                style={{
                  background: `radial-gradient(circle at 26% 32%, ${accentSecondary}77 0%, transparent 70%)`,
                }}
              />
              <div className="absolute left-[3%] sm:left-[7%] top-[2%] w-[56vw] sm:w-[430px] max-w-[460px] h-[64%] sm:h-[70%] animate-ult-portrait landscape-cutscene-face-panel">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="FACE"
                  accentPrimary={accentPrimary}
                  accentSecondary={accentSecondary}
                />
              </div>
            </div>

            {/* Lower-Right Panel: Altering Belt & Kicking Foot */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#713F12] via-[#271808] to-[#0B0E17]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-75"
                style={{
                  background:
                    'radial-gradient(circle at 75% 70%, rgba(254,240,138,0.5) 0%, rgba(245,158,11,0.35) 45%, transparent 74%)',
                }}
              />
              <div className="absolute right-[2%] sm:right-[5%] bottom-[2%] w-[72vw] sm:w-[540px] max-w-[560px] h-[62%] sm:h-[68%] landscape-cutscene-beltfoot-panel">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="BELT_FOOT"
                  accentPrimary={accentPrimary}
                  accentSecondary={accentSecondary}
                />
              </div>
            </div>

            {/* Diagonal Gold Slash Ribbon */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="relative py-2 sm:py-3.5 border-y-4 border-white shadow-[0_0_32px_rgba(251,191,36,0.9)] overflow-hidden landscape-cutscene-banner-box"
                  style={{
                    background: isFinal
                      ? 'linear-gradient(90deg, #991B1B 0%, #F59E0B 38%, #FFFFFF 64%, #F59E0B 100%)'
                      : 'linear-gradient(90deg, #1E1B18 0%, #B45309 30%, #F59E0B 62%, #FEF08A 100%)',
                  }}
                >
                  <div className="relative flex flex-col items-center justify-center leading-none">
                    <span
                      className="text-xl sm:text-3xl md:text-4xl font-black italic tracking-wider text-white landscape-cutscene-slash-top -mb-1 sm:-mb-1.5"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '1.5px #451A03',
                        textShadow: '3px 3px 0 #090A0F',
                      }}
                    >
                      {slashTitle.top}
                    </span>
                    <span
                      className="text-2xl sm:text-4xl md:text-6xl font-black italic tracking-wide text-[#FEF08A] landscape-cutscene-slash-main"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '2px #451A03',
                        textShadow: '4px 4px 0 #090A0F',
                      }}
                    >
                      {slashTitle.main}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="h-11 sm:h-16 bg-black border-t border-amber-400/70 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isFinal ? 'KAMEN RIDER AGITO · SHINING' : `KAMEN RIDER ${character.name.toUpperCase()}`}
            </span>
          </div>
        </div>
      )}

      {/* =================================================================
          PHASE 3: ACTION (10-Stage Agito Rider Kick — Separated Pixel Layers)
         ================================================================= */}
      {phase === 'ACTION' && (
        <>
          {/* Slim Top Frame with 10-Stage Progress Bar */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 pr-24 sm:pr-28 bg-black/90 border-b border-amber-400/60 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={AGITO_CREST_EMBLEM}
                alt="Agito Crest"
                className="w-5 h-5 sm:w-6 sm:h-6 object-contain pixelated shrink-0"
              />
              <span
                className="text-[11px] sm:text-sm font-bold tracking-[0.14em] text-amber-300 truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {isFinal ? 'AGITO · SHINING FORM' : 'AGITO · GROUND FORM'}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-1">
              {STAGE_TIMELINE.map((item, idx) => (
                <span
                  key={item.stage}
                  className={`h-1.5 w-3 transition-colors ${
                    idx <= stageIdx
                      ? 'bg-gradient-to-r from-amber-500 to-yellow-200'
                      : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* MAIN FIXED SIDE-SCROLLING BATTLE STAGE */}
          <div className="relative z-20 flex-1 min-h-0 overflow-hidden">
            {/* LAYER 3: Light Trails (Speed Lines during Dash / Takeoff / Prep / Kick) */}
            {(stage === 'DASH' ||
              stage === 'TAKEOFF' ||
              stage === 'PREP' ||
              stage === 'KICK') && (
              <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
                {LIGHT_TRAILS.map((line) => (
                  <div
                    key={line.id}
                    className="absolute h-[2px] sm:h-[3px]"
                    style={{
                      top: `${line.topPct}%`,
                      left: stage === 'DASH' ? '-6%' : '8%',
                      width: `${line.widthPct}%`,
                      background: `linear-gradient(90deg, transparent 0%, ${line.color} 60%, transparent 100%)`,
                      opacity: line.id % 2 === 0 ? 0.85 : 0.6,
                    }}
                  />
                ))}
              </div>
            )}

            {/* Target Enemy(ies) */}
            <div
              className="absolute z-20 flex items-end justify-center gap-2 sm:gap-4 transition-all duration-150"
              style={{
                right: enemyStruck ? '7%' : '11%',
                bottom: '18%',
                opacity: enemyDefeated ? 0 : 1,
                transform: enemyStruck ? 'translateX(14px)' : 'translateX(0)',
              }}
            >
              {resolvedTargets.map((target, idx) => {
                const isPrimary = idx === 0;
                const monsterSize = isPrimary
                  ? target.enemyDef?.isBoss
                    ? 162
                    : 138
                  : 104;
                return (
                  <div
                    key={`${target.name}-${idx}`}
                    className={`relative flex flex-col items-center ${
                      !isPrimary ? 'hidden sm:flex opacity-90' : ''
                    }`}
                  >
                    {!enemyStruck &&
                      isPrimary &&
                      stage !== 'CHARGE' &&
                      stage !== 'WINDUP' && (
                        <div
                          className="absolute -inset-2 rounded-full border-2 border-dashed animate-spin pointer-events-none opacity-80"
                          style={{
                            borderColor: '#FBBF24',
                            animationDuration: '2s',
                          }}
                        />
                      )}
                    <div
                      className={`relative landscape-cutscene-monster ${
                        enemyStruck ? 'animate-ult-monster-hit' : ''
                      }`}
                    >
                      {target.isRivalRider && target.charDef ? (
                        <PixelSprite
                          character={target.charDef}
                          mode="BATTLE"
                          anim={enemyStruck ? 'DAMAGE' : 'IDLE'}
                          size={monsterSize}
                          formMode={target.formMode || 'BASE'}
                          flipX
                        />
                      ) : (
                        <PixelSprite
                          enemy={target.enemyDef}
                          anim={enemyStruck ? 'DAMAGE' : 'IDLE'}
                          size={monsterSize}
                        />
                      )}
                    </div>
                    <div className="mt-1 px-2 py-0.5 bg-black/85 border border-amber-400/60 text-[9px] sm:text-[10px] font-mono font-bold text-amber-100 whitespace-nowrap max-w-[140px] truncate">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* LAYER 2: Golden Energy Aura — Charge Circle beneath Agito */}
            {stage === 'CHARGE' && (
              <div
                className="pointer-events-none absolute z-20 -translate-x-1/2 translate-y-1/2 flex items-center justify-center"
                style={{
                  left: `${heroPos.leftPct}%`,
                  bottom: `${heroPos.bottomPct + 2}%`,
                }}
              >
                <div
                  className="w-[clamp(120px,22vw,230px)] h-[clamp(30px,5.5vw,56px)] rounded-full border-4 border-amber-300 animate-spin"
                  style={{
                    animationDuration: '1.5s',
                    boxShadow: 'inset 0 0 0 2px #FEF08A',
                  }}
                />
                <div
                  className="absolute w-[clamp(84px,16vw,164px)] h-[clamp(20px,3.6vw,38px)] rounded-full border-2 border-dashed border-yellow-200 animate-spin"
                  style={{
                    animationDirection: 'reverse',
                    animationDuration: '1s',
                  }}
                />
              </div>
            )}

            {/* LAYER 5: Environmental Dust Puffs on Dash, Takeoff & Recovery */}
            {(stage === 'DASH' || stage === 'TAKEOFF' || stage === 'RECOVERY') && (
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2"
                style={{
                  left: stage === 'TAKEOFF' ? '39%' : `${heroPos.leftPct}%`,
                  bottom: '17%',
                }}
              >
                {DUST_CLOUDS.map((puff) => (
                  <span
                    key={puff.id}
                    className="absolute bg-amber-100/85 animate-ping"
                    style={{
                      left: puff.dx,
                      top: puff.dy,
                      width: puff.size,
                      height: puff.size,
                      animationDuration: '0.45s',
                    }}
                  />
                ))}
              </div>
            )}

            {/* LAYER 5: Takeoff Ground Shockwave Ring */}
            {stage === 'TAKEOFF' && (
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2"
                style={{ left: '39%', bottom: '17%' }}
              >
                <div className="w-[clamp(86px,15vw,160px)] h-[clamp(20px,3.8vw,36px)] rounded-full border-2 border-amber-300 animate-ping" />
              </div>
            )}

            {/* LAYER 3: Golden Flame Trail behind Kick Prep / Flying Kick (Sharp Pixel Band, No Blur) */}
            {(stage === 'PREP' || stage === 'KICK') && (
              <div
                className="pointer-events-none absolute z-20 -translate-x-full -translate-y-1/2 -rotate-[16deg] origin-right flex flex-col justify-center gap-0.5"
                style={{
                  left: `${heroPos.leftPct + 1}%`,
                  bottom: `${heroPos.bottomPct + 16}%`,
                  width: 'clamp(115px, 25vw, 280px)',
                }}
              >
                <div
                  className="h-1.5 sm:h-2 w-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, #F59E0B 45%, #FEF08A 100%)',
                  }}
                />
                <div
                  className="h-2.5 sm:h-4 w-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, #D97706 38%, #FBBF24 72%, #FFFFFF 100%)',
                  }}
                />
                <div
                  className="h-1.5 sm:h-2 w-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, #F59E0B 45%, #FEF08A 100%)',
                  }}
                />
              </div>
            )}

            {/* LAYER 4: Impact Explosion — Radial Golden-White Energy Waves */}
            {stage === 'IMPACT' && (
              <div
                className="pointer-events-none absolute z-30 -translate-x-1/2 translate-y-1/2 flex items-center justify-center"
                style={{ left: '78%', bottom: '31%' }}
              >
                {/* Radial Pixel Rays */}
                {IMPACT_RAYS.map((ray) => (
                  <span
                    key={ray.id}
                    className="absolute origin-left h-[4px] sm:h-[6px]"
                    style={{
                      width: ray.lenPx,
                      backgroundColor: ray.color,
                      transform: `rotate(${ray.deg}deg) translateX(22px)`,
                    }}
                  />
                ))}
                {/* Expanding Stepped Pixel Shockwaves */}
                <div className="absolute w-[clamp(130px,26vw,290px)] h-[clamp(130px,26vw,290px)] border-4 rotate-45 border-amber-300 animate-shockwave" />
                <div
                  className="absolute w-[clamp(96px,19vw,210px)] h-[clamp(96px,19vw,210px)] border-4 rotate-12 border-white animate-shockwave"
                  style={{ animationDelay: '80ms' }}
                />
                <PixelExplosionEffect
                  accentPrimary="#FFFFFF"
                  accentSecondary="#FBBF24"
                  hideLabel
                />
              </div>
            )}

            {/* Finish Pose Crest Burst (Aura fading gradually) */}
            {stage === 'FINISH' && (
              <div
                className="pointer-events-none absolute z-20 -translate-x-1/2 translate-y-1/2 flex items-center justify-center"
                style={{ left: `${heroPos.leftPct}%`, bottom: `${heroPos.bottomPct + 18}%` }}
              >
                <div className="absolute w-[clamp(112px,20vw,210px)] h-[clamp(112px,20vw,210px)] rounded-full border-2 border-amber-300/75 animate-ping" />
                <img
                  src={AGITO_CREST_EMBLEM}
                  alt=""
                  aria-hidden="true"
                  className="absolute w-[clamp(62px,11vw,116px)] h-auto pixelated opacity-45"
                />
              </div>
            )}

            {/* Impact Comic Popups */}
            {stage === 'IMPACT' &&
              HIT_POPUPS_AGITO.map((pop) => (
                <div
                  key={pop.id}
                  className="pointer-events-none absolute z-40 animate-ult-hit-pop"
                  style={{
                    top: pop.top,
                    left: pop.left,
                    animationDelay: `${pop.delay}ms`,
                  }}
                >
                  <div
                    className={`px-2.5 sm:px-5 py-1 sm:py-1.5 bg-gradient-to-r ${pop.bg} border-2 font-black italic text-base sm:text-3xl text-white tracking-wider shadow-[4px_4px_0_#090A0F] landscape-cutscene-pop`}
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

            {/* LAYER 1: KAMEN RIDER AGITO CHARACTER (64px Grid, Strictly Crisp Pixels) */}
            <div
              className="absolute z-30 flex flex-col items-center pointer-events-none"
              style={{
                left: `${heroPos.leftPct}%`,
                bottom: `${heroPos.bottomPct}%`,
                transitionProperty: 'left, bottom, transform',
                transitionDuration: `${transitionDurationMs}ms`,
                transitionTimingFunction:
                  stage === 'KICK' || stage === 'DASH'
                    ? 'cubic-bezier(0.22, 1, 0.36, 1)'
                    : stage === 'TAKEOFF'
                      ? 'cubic-bezier(0.16, 1, 0.3, 1)'
                      : 'ease-out',
                transform: `translateX(-50%) scale(${heroPos.scale})`,
              }}
            >
              {/* Red Compound Eye Pixel Gleam on Wind-up */}
              {stage === 'WINDUP' && (
                <div
                  className="absolute top-[22%] left-[52%] w-3 h-2 sm:w-4 sm:h-2.5 bg-red-500 animate-pulse z-10"
                  style={{ boxShadow: '0 0 12px #EF4444' }}
                />
              )}

              {/* Heroic Pixel Sparkles on Victory */}
              {stage === 'VICTORY' &&
                VICTORY_STARS.map((star) => (
                  <span
                    key={star.id}
                    className="absolute bg-yellow-200 animate-ping"
                    style={{
                      left: `calc(50% + ${star.dx}px)`,
                      bottom: `${-star.dy}px`,
                      width: star.size,
                      height: star.size,
                      animationDelay: `${star.delay}ms`,
                      animationDuration: '0.85s',
                    }}
                  />
                ))}

              {isFinal ? (
                <div className="landscape-cutscene-sprite">
                  <PixelSprite
                    character={character}
                    mode="BATTLE"
                    anim={finalFormAnim}
                    size={168}
                    formMode="FINAL"
                    customImageUrl={customImageUrl}
                  />
                </div>
              ) : (
                <AgitoPixelPoseCanvas
                  pose={stage}
                  className="w-[clamp(118px,32dvh,228px)] h-[clamp(118px,32dvh,228px)]"
                />
              )}

              {/* Ground Contact Shadow */}
              {(stage === 'CHARGE' ||
                stage === 'WINDUP' ||
                stage === 'DASH' ||
                stage === 'RECOVERY' ||
                stage === 'FINISH' ||
                stage === 'VICTORY') && (
                <div className="w-[52%] h-2 -mt-2 bg-black/65" />
              )}
            </div>
          </div>

          {/* Slim Bottom Banner Showing Active Stage & Motto */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 bg-black/92 border-t border-amber-400/60 flex items-center justify-center shrink-0">
            <span
              className="text-xs sm:text-lg md:text-xl font-black tracking-[0.2em] text-amber-200"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {stage === 'VICTORY'
                ? 'AWAKENED SOUL · AGITO!'
                : stage === 'IMPACT'
                  ? 'RIDER KICK IMPACT!'
                  : `KAMEN RIDER ${character.name.toUpperCase()}`}
            </span>
          </div>
        </>
      )}

      {/* Brief Crisp Hit-Stop Impact Flash */}
      {hitFlash && (
        <div className="pointer-events-none fixed inset-0 z-[85] bg-amber-100/85" />
      )}
    </div>
  );
};
