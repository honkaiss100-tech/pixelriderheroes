import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Shield, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  KUUGA_FINISHER_SPRITES,
  KuugaFinisherPose,
} from '../data/kuugaFinisherSprites';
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
type KuugaActionStage = KuugaFinisherPose;

const KUUGA_CREST_EMBLEM = '/assets/emblems/01_kuuga.png';

// Total cutscene duration (ms): CHARGE (0–820) + CUTIN (820–1900) + ACTION (1900–5400)
const PHASE_CUTIN_MS = 820;
const PHASE_ACTION_MS = 1900;
export const KUUGA_ULTIMATE_DURATION_MS = 5400;

// 9-stage Mighty Kick timeline offsets relative to ACTION start (3500ms total)
const STAGE_TIMELINE: Array<{ stage: KuugaActionStage; offsetMs: number }> = [
  { stage: 'CHARGE', offsetMs: 0 },
  { stage: 'WINDUP', offsetMs: 350 },
  { stage: 'DASH', offsetMs: 650 },
  { stage: 'TAKEOFF', offsetMs: 1120 },
  { stage: 'PREP', offsetMs: 1420 },
  { stage: 'KICK', offsetMs: 1720 },
  { stage: 'IMPACT', offsetMs: 2100 },
  { stage: 'RECOVERY', offsetMs: 2550 },
  { stage: 'FINISH', offsetMs: 2900 },
];

export function getKuugaUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(KUUGA_ULTIMATE_DURATION_MS * scale);
}

// Deterministic pixel embers & speed lines (no re-randomizing per render)
const EMBER_PARTICLES = Array.from({ length: 24 }, (_, idx) => ({
  id: idx,
  leftPct: ((idx * 19 + 5) % 92) + 4,
  delayMs: (idx * 95) % 1000,
  sizePx: idx % 3 === 0 ? 7 : 4,
  color: idx % 3 === 0 ? '#FDE047' : idx % 2 === 0 ? '#EF4444' : '#FB923C',
}));

const SPEED_LINES = Array.from({ length: 14 }, (_, idx) => ({
  id: idx,
  topPct: 12 + idx * 6,
  widthPct: 24 + ((idx * 17) % 38),
  delayMs: (idx * 55) % 320,
  color: idx % 3 === 0 ? 'rgba(253,224,71,0.72)' : 'rgba(248,113,113,0.72)',
}));

const DUST_PUFFS = [
  { id: 0, dx: -28, dy: 4, size: 14 },
  { id: 1, dx: -48, dy: -4, size: 18 },
  { id: 2, dx: -68, dy: 2, size: 12 },
  { id: 3, dx: 24, dy: 2, size: 14 },
  { id: 4, dx: 44, dy: -6, size: 16 },
];

const HIT_POPUPS_MIGHTY = [
  {
    id: 'k-hit-1',
    text: 'HIT!',
    top: '22%',
    left: '58%',
    delay: 0,
    bg: 'from-rose-600 to-orange-500',
    border: '#FDE047',
  },
  {
    id: 'k-hit-2',
    text: 'CRITICAL!',
    top: '38%',
    left: '48%',
    delay: 90,
    bg: 'from-amber-400 via-orange-500 to-rose-600',
    border: '#FFFFFF',
  },
  {
    id: 'k-hit-3',
    text: 'K.O.!',
    top: '56%',
    left: '64%',
    delay: 170,
    bg: 'from-red-600 to-amber-500',
    border: '#FEF08A',
  },
];

// Position & scale per stage on the fixed side-scrolling battle plane
// Strictly NO rotation, NO flip, NO somersault
function getHeroTransform(stage: KuugaActionStage): {
  leftPct: number;
  bottomPct: number;
  scale: number;
} {
  switch (stage) {
    case 'CHARGE':
      return { leftPct: 22, bottomPct: 16, scale: 1.05 };
    case 'WINDUP':
      return { leftPct: 21, bottomPct: 16, scale: 1.07 };
    case 'DASH':
      return { leftPct: 37, bottomPct: 16, scale: 1.05 };
    case 'TAKEOFF':
      return { leftPct: 47, bottomPct: 34, scale: 1.04 };
    case 'PREP':
      return { leftPct: 54, bottomPct: 43, scale: 1.07 };
    case 'KICK':
      return { leftPct: 62, bottomPct: 30, scale: 1.13 };
    case 'IMPACT':
      return { leftPct: 64, bottomPct: 19, scale: 1.16 };
    case 'RECOVERY':
      return { leftPct: 31, bottomPct: 16, scale: 1.02 };
    case 'FINISH':
      return { leftPct: 29, bottomPct: 16, scale: 1.1 };
  }
}

// Cache offscreen canvases for each crisp 64px-grid finisher pose
const kuugaPoseCanvasCache = new Map<KuugaFinisherPose, HTMLCanvasElement>();

function getKuugaPoseCanvas(pose: KuugaFinisherPose): HTMLCanvasElement {
  const cached = kuugaPoseCanvasCache.get(pose);
  if (cached) return cached;
  const sprite = KUUGA_FINISHER_SPRITES[pose];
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
  kuugaPoseCanvasCache.set(pose, canvas);
  return canvas;
}

interface KuugaPixelPoseProps {
  pose: KuugaFinisherPose;
  className?: string;
}

/**
 * Renders Kuuga's crisp 64px-grid Mighty Kick finisher pose at nearest-neighbor scale
 * matching Ex-Aid's exact pixel resolution.
 */
const KuugaPixelPoseCanvas: React.FC<KuugaPixelPoseProps> = ({
  pose,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sprite = KUUGA_FINISHER_SPRITES[pose];
  // Use a fixed internal square-ish canvas proportional to IDLE height (64)
  // so every pose keeps identical pixel block size relative to the stage
  const drawSize = 180;
  const unitScale = (drawSize * 0.86) / 64;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const src = getKuugaPoseCanvas(pose);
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

export const KuugaUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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
  const [stage, setStage] = useState<KuugaActionStage>('CHARGE');
  const [hitFlash, setHitFlash] = useState(false);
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
  const accentPrimary = isFinal ? '#FACC15' : '#EF4444';
  const accentSecondary = isFinal ? '#FFFFFF' : '#F59E0B';

  const resolvedTargets: UltimateTargetEnemy[] = useMemo(
    () =>
      targetEnemies && targetEnemies.length > 0
        ? targetEnemies.slice(0, 3)
        : [FALLBACK_CUTSCENE_ENEMY],
    [targetEnemies]
  );

  const slashTitle = useMemo(() => {
    const raw = isFinal
      ? 'ULTIMATE KICK!'
      : (skillName || 'MIGHTY KICK').trim().toUpperCase();
    const withBang = raw.endsWith('!') ? raw : `${raw}!`;
    const words = withBang.split(/\s+/);
    if (words.length >= 2) {
      return {
        top: words.slice(0, -1).join(' '),
        main: words[words.length - 1],
      };
    }
    return { top: 'MIGHTY', main: withBang };
  }, [isFinal, skillName]);

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  // Warm the pixel pose cache immediately on mount for zero-flicker playback
  useEffect(() => {
    if (!isFinal) {
      STAGE_TIMELINE.forEach(({ stage: pose }) => {
        getKuugaPoseCanvas(pose);
      });
    }
  }, [isFinal]);

  // Main timeline: CHARGE -> CUTIN (Tokusatsu split) -> ACTION (9-stage Mighty Kick)
  useEffect(() => {
    completedRef.current = false;
    setPhase('CHARGE');
    setStage('CHARGE');
    setHitFlash(false);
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

    // Phase 2: CUTIN (Ex-Aid signature diagonal split)
    schedule(PHASE_CUTIN_MS, () => {
      setPhase('CUTIN');
      playCue(() => soundFx.cutsceneCue('sparkle'));
    });

    // Phase 3: ACTION (9-stage side-scrolling Mighty Kick sequence)
    schedule(PHASE_ACTION_MS, () => {
      setPhase('ACTION');
      setStage('CHARGE');
      playCue(() => soundFx.buff('ultimate'));
    });

    schedule(PHASE_ACTION_MS + 350, () => {
      setStage('WINDUP');
      playCue(() => soundFx.skill());
    });

    schedule(PHASE_ACTION_MS + 650, () => {
      setStage('DASH');
      playCue(() => soundFx.tap());
    });

    schedule(PHASE_ACTION_MS + 1120, () => {
      setStage('TAKEOFF');
      setShaking(true);
      playCue(() => soundFx.hit());
      schedule(190, () => setShaking(false));
    });

    schedule(PHASE_ACTION_MS + 1420, () => {
      setStage('PREP');
    });

    schedule(PHASE_ACTION_MS + 1720, () => {
      setStage('KICK');
      playCue(() => soundFx.ultimate());
    });

    schedule(PHASE_ACTION_MS + 2100, () => {
      setStage('IMPACT');
      setHitFlash(true);
      setShaking(true);
      playCue(() => soundFx.explosion());
      timers.push(window.setTimeout(() => setHitFlash(false), 110));
      timers.push(window.setTimeout(() => setShaking(false), 320));
    });

    schedule(PHASE_ACTION_MS + 2550, () => {
      setStage('RECOVERY');
      playCue(() => soundFx.tap());
    });

    schedule(PHASE_ACTION_MS + 2900, () => {
      setStage('FINISH');
      playCue(() => soundFx.buff('ultimate'));
    });

    schedule(KUUGA_ULTIMATE_DURATION_MS, () => {
      finishOnce();
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [allowAudio, scale]);

  const heroPos = getHeroTransform(stage);
  const stageIdx = STAGE_TIMELINE.findIndex((s) => s.stage === stage);
  const enemyStruck = stage === 'IMPACT';
  const enemyDefeated = stage === 'RECOVERY' || stage === 'FINISH';

  const transitionDurationMs =
    stage === 'DASH'
      ? Math.round(440 * scale)
      : stage === 'TAKEOFF'
        ? Math.round(280 * scale)
        : stage === 'PREP'
          ? Math.round(260 * scale)
          : stage === 'KICK'
            ? Math.round(360 * scale)
            : stage === 'IMPACT'
              ? Math.round(80 * scale)
              : stage === 'RECOVERY'
                ? Math.round(210 * scale)
                : 170;

  // Map Final Form fallback to standard PixelSprite anims
  const finalFormAnim =
    stage === 'CHARGE' || stage === 'WINDUP'
      ? 'SKILL'
      : stage === 'DASH'
        ? 'DASH'
        : stage === 'TAKEOFF' || stage === 'PREP' || stage === 'KICK' || stage === 'IMPACT'
          ? 'FINISHER'
          : stage === 'RECOVERY'
            ? 'IDLE'
            : 'VICTORY';

  return (
    <div
      role="dialog"
      aria-label={`${character.title} Ultimate Finisher`}
      className={`fixed inset-0 z-[80] flex flex-col justify-between overflow-hidden bg-[#080306] select-none ${
        shaking ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Existing Kuuga Retro Crimson/Gold Background (Preserved Identity) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: isFinal
            ? 'radial-gradient(ellipse at 52% 62%, rgba(250,204,21,0.34) 0%, rgba(120,53,15,0.45) 38%, rgba(7,6,14,0.98) 80%)'
            : 'radial-gradient(ellipse at 52% 62%, rgba(220,38,38,0.42) 0%, rgba(127,29,29,0.48) 38%, rgba(8,3,6,0.98) 80%)',
        }}
      />

      {/* Subtle Pixel Scanline Overlay */}
      <div
        className="absolute inset-0 pointer-events-none opacity-25"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(255,215,0,0.08) 0px, rgba(255,215,0,0.08) 2px, transparent 2px, transparent 6px)',
        }}
      />

      {/* Giant Kuuga Crest Watermark */}
      {phase !== 'CUTIN' && (
        <img
          src={KUUGA_CREST_EMBLEM}
          alt=""
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[clamp(140px,28vw,320px)] h-auto pixelated transition-all duration-300 ${
            phase === 'CHARGE' || stage === 'CHARGE'
              ? 'opacity-25 scale-105'
              : stage === 'FINISH'
                ? 'opacity-40 scale-125 drop-shadow-[0_0_32px_rgba(253,224,71,0.8)]'
                : 'opacity-15 scale-95'
          }`}
        />
      )}

      {/* Horizon Grid Floor (Preserved Kuuga Arena) */}
      {phase !== 'CUTIN' && (
        <div
          className="absolute left-0 right-0 bottom-0 h-[21%] pointer-events-none border-t-2 border-amber-400/55"
          style={{
            background:
              'linear-gradient(180deg, rgba(58,18,18,0.95) 0%, rgba(20,7,10,0.98) 100%)',
            boxShadow: 'inset 0 6px 24px rgba(245,158,11,0.2)',
          }}
        >
          <div
            className="absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(90deg, rgba(253,224,71,0.25) 1px, transparent 1px), linear-gradient(0deg, rgba(253,224,71,0.18) 1px, transparent 1px)',
              backgroundSize: '36px 22px',
            }}
          />
        </div>
      )}

      {/* Rising Ember / Aura Particles */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {EMBER_PARTICLES.map((p) => (
          <span
            key={p.id}
            className="absolute bottom-[18%] animate-ult-particle"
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
            className="inline-flex items-center justify-center p-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-amber-400/70 text-amber-200 cursor-pointer transition-colors"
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
          PHASE 1: CHARGE (Ex-Aid Signature Arcade Ring Charge)
         ================================================================= */}
      {phase === 'CHARGE' && (
        <>
          <div className="relative z-20 mx-3 sm:mx-8 mt-2.5 sm:mt-4 border border-amber-400/80 bg-[#1B090C]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-amber-300">
              {isFinal ? 'ULTIMATE DARKNESS' : 'ARCLE AWAKENING'}
            </span>
            <span className="text-white hidden sm:inline">
              {isFinal ? 'RISING MIGHTY · FINAL' : 'MIGHTY FORM · HEISEI #01'}
            </span>
            <span className="text-rose-300 pr-24">LINTO SEAL READY</span>
          </div>

          <div className="relative z-20 flex-1 min-h-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center w-56 h-56 sm:w-72 sm:h-72 landscape-cutscene-ring-wrap">
              <div
                className="absolute w-56 h-56 sm:w-72 sm:h-72 rounded-full border-2 animate-ult-ring pointer-events-none landscape-cutscene-ring"
                style={{
                  borderColor: accentPrimary,
                  boxShadow: `0 0 28px ${accentPrimary}99, inset 0 0 18px ${accentPrimary}44`,
                }}
              />
              <div
                className="absolute w-44 h-44 sm:w-56 sm:h-56 rounded-full border-2 animate-ult-ring pointer-events-none landscape-cutscene-ring-inner"
                style={{
                  borderColor: accentSecondary,
                  animationDirection: 'reverse',
                  animationDuration: '0.9s',
                  boxShadow: `0 0 22px ${accentSecondary}88`,
                }}
              />
              <div
                className="absolute w-40 h-40 rounded-full blur-2xl opacity-55 pointer-events-none"
                style={{ backgroundColor: accentPrimary }}
              />
              <div className="relative z-10 drop-shadow-[0_0_24px_rgba(250,204,21,0.9)] landscape-cutscene-sprite">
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
                style={{ fontFamily: 'var(--font-display)', color: '#FDE047' }}
              >
                {`PLAYER 01 // ${character.name.toUpperCase()}`}
              </div>
              <div className="text-[11px] sm:text-sm font-mono font-bold text-rose-300 tracking-wider flex items-center gap-1.5">
                {isFinal && <Shield className="w-3.5 h-3.5 text-amber-300" />}
                <span>
                  {isFinal
                    ? 'ULTIMATE POWER - READY!'
                    : 'ARCLE SEAL ENGAGED - MIGHTY KICK!'}
                </span>
              </div>
            </div>
          </div>

          <div className="relative z-20 mx-3 sm:mx-8 mb-2.5 sm:mb-4 border border-amber-400/80 bg-[#1B090C]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-amber-300">{character.name.toUpperCase()}</span>
            <span className="text-white hidden sm:inline">FINISHER SYSTEM : ONLINE</span>
            <span className="text-rose-300">LINTO POWER</span>
          </div>
        </>
      )}

      {/* =================================================================
          PHASE 2: CUTIN (Classic Ex-Aid / Decade Diagonal Split Identity)
         ================================================================= */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#080306]">
          <div className="h-11 sm:h-16 bg-black border-b border-amber-400/60 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-amber-200 drop-shadow-[0_0_12px_rgba(250,204,21,0.85)] inline-flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
              <span>{isFinal ? 'ULTIMATE FORM!!' : 'ARCLE · MIGHTY FORM!!'}</span>
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-rose-400" />
            </span>
          </div>

          {/* Tokusatsu Diagonal Split Using New Pixel Kuuga Model */}
          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#080306]">
            {/* UPPER-LEFT PANEL: Zoomed Pixel Kuuga Helmet & Red Compound Eyes */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#5C0E18] via-[#2B080F] to-[#0D0609]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-65"
                style={{
                  background: `radial-gradient(circle at 26% 32%, ${accentPrimary}88 0%, transparent 70%)`,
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

            {/* LOWER-RIGHT PANEL: Zoomed Pixel Kuuga Arcle Belt */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#6B2D05] via-[#2A0E08] to-[#1A050A]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-75"
                style={{
                  background: `radial-gradient(circle at 75% 70%, rgba(250,204,21,0.55) 0%, rgba(239,68,68,0.35) 45%, transparent 74%)`,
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

            {/* DIAGONAL CRIMSON-GOLD SLASH RIBBON (Matches Ex-Aid Kimewaza Slash) */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="relative py-2 sm:py-3.5 border-y-4 border-white shadow-[0_0_40px_rgba(245,158,11,0.9)] overflow-hidden landscape-cutscene-banner-box"
                  style={{
                    background: isFinal
                      ? 'linear-gradient(90deg, #111827 0%, #B45309 34%, #FACC15 55%, #FFFFFF 72%, #B45309 100%)'
                      : 'linear-gradient(90deg, #991B1B 0%, #DC2626 32%, #F59E0B 62%, #FDE047 100%)',
                  }}
                >
                  <div className="relative flex flex-col items-center justify-center leading-none">
                    <span
                      className="text-xl sm:text-3xl md:text-4xl font-black italic tracking-wider text-white landscape-cutscene-slash-top -mb-1 sm:-mb-1.5"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '1.5px #7F1D1D',
                        textShadow: '3px 3px 0 #090A0F, 0 0 16px rgba(255,255,255,0.85)',
                      }}
                    >
                      {slashTitle.top}
                    </span>
                    <span
                      className="text-2xl sm:text-4xl md:text-6xl font-black italic tracking-wide text-[#FEF08A] landscape-cutscene-slash-main"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '2px #7F1D1D',
                        textShadow: '4px 4px 0 #090A0F, 0 0 22px rgba(250,204,21,0.95)',
                      }}
                    >
                      {slashTitle.main}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="h-11 sm:h-16 bg-black border-t border-amber-400/60 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-white drop-shadow-[0_0_12px_rgba(250,204,21,0.75)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isFinal ? 'KAMEN RIDER KUUGA · ULTIMATE' : `KAMEN RIDER ${character.name.toUpperCase()}`}
            </span>
          </div>
        </div>
      )}

      {/* =================================================================
          PHASE 3: ACTION (9-Stage Pixel Mighty Kick on Existing Kuuga Stage)
         ================================================================= */}
      {phase === 'ACTION' && (
        <>
          {/* Slim Retro Arcade Letterbox Top Frame */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 pr-24 sm:pr-28 bg-black/88 border-b border-amber-400/55 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={KUUGA_CREST_EMBLEM}
                alt="Kuuga Crest"
                className="w-5 h-5 sm:w-6 sm:h-6 object-contain pixelated shrink-0"
              />
              <span
                className="text-[11px] sm:text-sm font-bold tracking-[0.16em] text-amber-300 truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {isFinal ? 'KUUGA · ULTIMATE FORM' : 'KUUGA · MIGHTY FORM'}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-1">
              {STAGE_TIMELINE.map((item, idx) => (
                <span
                  key={item.stage}
                  className={`h-1.5 w-3.5 transition-all ${
                    idx <= stageIdx
                      ? 'bg-gradient-to-r from-amber-300 to-rose-500 shadow-[0_0_6px_rgba(251,191,36,0.75)]'
                      : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* MAIN FIXED SIDE-SCROLLING BATTLE STAGE */}
          <div className="relative z-20 flex-1 min-h-0 overflow-hidden">
            {/* Horizontal Arcade Speed Lines during Dash / Takeoff / Flying Kick */}
            {(stage === 'DASH' ||
              stage === 'TAKEOFF' ||
              stage === 'PREP' ||
              stage === 'KICK') && (
              <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
                {SPEED_LINES.map((line) => (
                  <div
                    key={line.id}
                    className="absolute h-[2px] sm:h-[3px] animate-pulse"
                    style={{
                      top: `${line.topPct}%`,
                      left: stage === 'DASH' ? '-10%' : '8%',
                      width: `${line.widthPct}%`,
                      background: `linear-gradient(90deg, transparent 0%, ${line.color} 55%, transparent 100%)`,
                      animationDelay: `${line.delayMs}ms`,
                      animationDuration: '0.24s',
                    }}
                  />
                ))}
              </div>
            )}

            {/* REAL PIXELATED TARGET ENEMY(IES) — Matches Ex-Aid / Decade / Build */}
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
                    {/* Target Lock Ring Before Impact */}
                    {!enemyStruck && isPrimary && stage !== 'CHARGE' && stage !== 'WINDUP' && (
                      <div
                        className="absolute -inset-2 rounded-full border-2 border-dashed animate-spin pointer-events-none opacity-75"
                        style={{
                          borderColor: '#FACC15',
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
                    <div className="mt-1 px-2 py-0.5 bg-black/80 border border-rose-500/60 text-[9px] sm:text-[10px] font-mono font-bold text-rose-200 whitespace-nowrap max-w-[140px] truncate">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Spinning Golden Linto Ring around Arcle during Stage CHARGE */}
            {stage === 'CHARGE' && (
              <div
                className="pointer-events-none absolute z-20 -translate-x-1/2 translate-y-1/2 flex items-center justify-center"
                style={{
                  left: `${heroPos.leftPct}%`,
                  bottom: `${heroPos.bottomPct + 14}%`,
                }}
              >
                <div
                  className="w-[clamp(115px,21vw,220px)] h-[clamp(40px,7.5vw,74px)] rounded-full border-2 border-amber-300 animate-spin"
                  style={{
                    animationDuration: '1.6s',
                    boxShadow:
                      '0 0 26px rgba(251,191,36,0.85), inset 0 0 18px rgba(239,68,68,0.65)',
                  }}
                />
                <div
                  className="absolute w-[clamp(85px,16vw,165px)] h-[clamp(85px,16vw,165px)] rounded-full blur-2xl opacity-60"
                  style={{
                    background:
                      'radial-gradient(circle, #FACC15 0%, #DC2626 55%, transparent 78%)',
                  }}
                />
              </div>
            )}

            {/* Takeoff Ground Shockwave Ring */}
            {stage === 'TAKEOFF' && (
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2"
                style={{ left: '38%', bottom: '17%' }}
              >
                <div className="w-[clamp(90px,16vw,165px)] h-[clamp(22px,4vw,38px)] rounded-full border-2 border-amber-300/90 animate-ping" />
              </div>
            )}

            {/* Pixel Dust Puffs on Dash & Recovery Landing */}
            {(stage === 'DASH' || stage === 'RECOVERY') && (
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2"
                style={{ left: `${heroPos.leftPct}%`, bottom: '17%' }}
              >
                {DUST_PUFFS.map((puff) => (
                  <span
                    key={puff.id}
                    className="absolute bg-amber-100/80 animate-ping"
                    style={{
                      left: puff.dx,
                      top: puff.dy,
                      width: puff.size,
                      height: puff.size,
                      animationDuration: '0.42s',
                    }}
                  />
                ))}
              </div>
            )}

            {/* Flame Trail Behind Flying Kick */}
            {(stage === 'PREP' || stage === 'KICK') && (
              <div
                className="pointer-events-none absolute z-20 -translate-x-full -translate-y-1/2 -rotate-[18deg] origin-right"
                style={{
                  left: `${heroPos.leftPct + 1}%`,
                  bottom: `${heroPos.bottomPct + 16}%`,
                  width: 'clamp(110px, 24vw, 270px)',
                  height: 'clamp(16px, 4vw, 32px)',
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(239,68,68,0.55) 45%, rgba(251,146,60,0.92) 78%, rgba(254,240,138,0.98) 100%)',
                  boxShadow: '0 0 28px rgba(249,115,22,0.8)',
                }}
              />
            )}

            {/* Impact Shockwave + Pixel Explosion + Golden Crest Flash */}
            {(stage === 'IMPACT' || stage === 'FINISH') && (
              <div
                className="pointer-events-none absolute z-30 -translate-x-1/2 translate-y-1/2 flex items-center justify-center"
                style={{
                  left: stage === 'IMPACT' ? '79%' : '37%',
                  bottom: stage === 'IMPACT' ? '30%' : '34%',
                }}
              >
                {stage === 'IMPACT' && (
                  <>
                    <div className="absolute w-[clamp(140px,28vw,300px)] h-[clamp(140px,28vw,300px)] border-4 rotate-45 border-amber-300 animate-shockwave" />
                    <div
                      className="absolute w-[clamp(100px,20vw,220px)] h-[clamp(100px,20vw,220px)] border-4 rotate-12 border-rose-500 animate-shockwave"
                      style={{ animationDelay: '90ms' }}
                    />
                  </>
                )}
                <PixelExplosionEffect
                  accentPrimary="#FACC15"
                  accentSecondary="#EF4444"
                  compact={stage === 'FINISH'}
                  hideLabel
                />
                {stage === 'FINISH' && (
                  <img
                    src={KUUGA_CREST_EMBLEM}
                    alt=""
                    aria-hidden="true"
                    className="absolute w-[clamp(56px,10vw,108px)] h-auto pixelated opacity-90 drop-shadow-[0_0_24px_#FDE047]"
                  />
                )}
              </div>
            )}

            {/* Retro Comic Hit Popups on Impact (Matches Ex-Aid Identity) */}
            {stage === 'IMPACT' &&
              HIT_POPUPS_MIGHTY.map((pop) => (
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

            {/* KAMEN RIDER KUUGA NEW 64px PIXEL MODEL (Strictly NO Flip / NO Somersault) */}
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
                    : 'ease-out',
                transform: `translateX(-50%) scale(${heroPos.scale})`,
              }}
            >
              {/* Red Compound Eye Pixel Gleam on Wind-up */}
              {stage === 'WINDUP' && (
                <div
                  className="absolute top-[22%] left-[52%] w-3 h-2 sm:w-4 sm:h-2.5 bg-rose-500 animate-pulse z-10"
                  style={{ boxShadow: '0 0 18px #FF1744' }}
                />
              )}

              {isFinal ? (
                <div className="landscape-cutscene-sprite drop-shadow-[0_0_20px_rgba(250,204,21,0.85)]">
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
                <KuugaPixelPoseCanvas
                  pose={stage}
                  className={`w-[clamp(118px,32dvh,228px)] h-[clamp(118px,32dvh,228px)] ${
                    stage === 'KICK'
                      ? 'drop-shadow-[0_0_22px_rgba(251,146,60,0.95)]'
                      : stage === 'CHARGE'
                        ? 'drop-shadow-[0_0_18px_rgba(253,224,71,0.85)]'
                        : 'drop-shadow-[0_6px_12px_rgba(0,0,0,0.7)]'
                  }`}
                />
              )}

              {/* Ground Contact Shadow */}
              {(stage === 'CHARGE' ||
                stage === 'WINDUP' ||
                stage === 'DASH' ||
                stage === 'RECOVERY' ||
                stage === 'FINISH') && (
                <div className="w-[54%] h-2 -mt-2 bg-black/60" />
              )}
            </div>
          </div>

          {/* Slim Retro Arcade Bottom Footer (Matches Ex-Aid Identity) */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 bg-black/90 border-t border-amber-400/55 flex items-center justify-center shrink-0">
            <span
              className="text-xs sm:text-lg md:text-xl font-black tracking-[0.22em] text-white drop-shadow-[0_2px_0_#7F1D1D]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {stage === 'FINISH'
                ? 'NO FEAR · NO PAIN!'
                : stage === 'IMPACT'
                  ? 'CRITICAL IMPACT!'
                  : `KAMEN RIDER ${character.name.toUpperCase()}`}
            </span>
          </div>
        </>
      )}

      {/* Brief Hit-Stop Impact Flash */}
      {hitFlash && (
        <div className="pointer-events-none fixed inset-0 z-[85] bg-amber-100/80" />
      )}
    </div>
  );
};
