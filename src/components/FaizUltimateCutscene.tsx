import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Shield, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  FAIZ_FINISHER_SPRITES,
  FaizFinisherPose,
} from '../data/faizFinisherSprites';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  RiderCinemaPanelCanvas,
  UltimateTargetEnemy,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

type CutscenePhase = 'CHARGE' | 'CUTIN' | 'ACTION';
type FaizActionStage = Exclude<FaizFinisherPose, 'PHI'>;

const FAIZ_CREST_EMBLEM = '/assets/emblems/04_faiz.png';

// Total cutscene duration: 6800ms (within 6–8s spec)
// CHARGE (0–740) + CUTIN (740–1800) + ACTION (1800–6800 = 5000ms)
const PHASE_CUTIN_MS = 740;
const PHASE_ACTION_MS = 1800;
export const FAIZ_ULTIMATE_DURATION_MS = 6800;

// 8-stage series-accurate Crimson Smash sequence (offsets relative to ACTION start)
const STAGE_TIMELINE: Array<{ stage: FaizActionStage; label: string; offsetMs: number }> = [
  { stage: 'EXCEED', label: '01 · EXCEED CHARGE', offsetMs: 0 },
  { stage: 'TRANSFER', label: '02 · PHOTON TRANSFER', offsetMs: 680 },
  { stage: 'LOCKON', label: '03 · POINTER LOCK-ON', offsetMs: 1340 },
  { stage: 'TAKEOFF', label: '04 · TAKEOFF', offsetMs: 2180 },
  { stage: 'KICK', label: '05 · CRIMSON SMASH', offsetMs: 2680 },
  { stage: 'DRILL', label: '06 · IMPACT', offsetMs: 3220 },
  { stage: 'LANDING', label: '07 · LANDING', offsetMs: 3980 },
  { stage: 'RECOVERY', label: '08 · RECOVERY', offsetMs: 4540 },
];

export function getFaizUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(FAIZ_ULTIMATE_DURATION_MS * scale);
}

// Deterministic pixel sparks, speed lines & dust puffs
const PHOTON_SPARKS = Array.from({ length: 20 }, (_, idx) => ({
  id: idx,
  leftPct: ((idx * 23 + 7) % 90) + 5,
  delayMs: (idx * 80) % 900,
  sizePx: idx % 3 === 0 ? 6 : 4,
  color: idx % 3 === 0 ? '#FFFFFF' : idx % 2 === 0 ? '#EF4444' : '#FCA5A5',
}));

const RED_SPEED_LINES = Array.from({ length: 12 }, (_, idx) => ({
  id: idx,
  topPct: 16 + idx * 6.5,
  widthPct: 26 + ((idx * 17) % 38),
  color: idx % 2 === 0 ? '#EF4444' : '#FCA5A5',
}));

const DUST_CLOUDS = [
  { id: 0, dx: -36, dy: 4, size: 12 },
  { id: 1, dx: -56, dy: -4, size: 16 },
  { id: 2, dx: 24, dy: 4, size: 12 },
  { id: 3, dx: 44, dy: -6, size: 14 },
];

const HIT_POPUPS_FAIZ = [
  {
    id: 'f-hit-1',
    text: 'EXCEED!',
    top: '18%',
    left: '52%',
    delay: 0,
    bg: 'from-rose-600 via-red-600 to-amber-500',
    border: '#FFFFFF',
  },
  {
    id: 'f-hit-2',
    text: 'CRIMSON SMASH!',
    top: '39%',
    left: '40%',
    delay: 110,
    bg: 'from-red-700 via-rose-500 to-white/90',
    border: '#FEF08A',
  },
  {
    id: 'f-hit-3',
    text: 'Φ COMPLETE',
    top: '60%',
    left: '54%',
    delay: 200,
    bg: 'from-zinc-900 via-red-700 to-rose-500',
    border: '#FCA5A5',
  },
];

// Position & scale per stage on the fixed side-scrolling battle plane
// Strictly NO rotation, NO hand-cone, NO punch substitution
function getHeroTransform(stage: FaizActionStage): {
  leftPct: number;
  bottomPct: number;
  scale: number;
} {
  switch (stage) {
    case 'EXCEED':
      return { leftPct: 22, bottomPct: 16, scale: 1.06 };
    case 'TRANSFER':
      return { leftPct: 22, bottomPct: 16, scale: 1.06 };
    case 'LOCKON':
      return { leftPct: 22, bottomPct: 16, scale: 1.06 };
    case 'TAKEOFF':
      return { leftPct: 44, bottomPct: 40, scale: 1.04 };
    case 'KICK':
      return { leftPct: 58, bottomPct: 28, scale: 1.13 };
    case 'DRILL':
      return { leftPct: 63, bottomPct: 21, scale: 1.16 };
    case 'LANDING':
      return { leftPct: 30, bottomPct: 16, scale: 1.04 };
    case 'RECOVERY':
      return { leftPct: 27, bottomPct: 16, scale: 1.08 };
  }
}

// Cache offscreen canvases for every crisp 64px-grid Faiz pose + isolated PHI symbol
const faizPoseCanvasCache = new Map<FaizFinisherPose, HTMLCanvasElement>();

function getFaizPoseCanvas(pose: FaizFinisherPose): HTMLCanvasElement {
  const cached = faizPoseCanvasCache.get(pose);
  if (cached) return cached;
  const sprite = FAIZ_FINISHER_SPRITES[pose];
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
  faizPoseCanvasCache.set(pose, canvas);
  return canvas;
}

interface FaizPixelPoseProps {
  pose: FaizFinisherPose;
  className?: string;
}

/**
 * Layer 1 (Faiz Character Layer) & Layer 6 (Phi Symbol Layer):
 * Nearest-neighbor crisp 64px-grid sprite renderer matching Ex-Aid/Kuuga/Agito parity.
 */
const FaizPixelPoseCanvas: React.FC<FaizPixelPoseProps> = ({
  pose,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sprite = FAIZ_FINISHER_SPRITES[pose];
  const drawSize = 186;
  const unitScale = pose === 'PHI' ? (drawSize * 0.88) / 58 : (drawSize * 0.84) / 64;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const src = getFaizPoseCanvas(pose);
    ctx.clearRect(0, 0, drawSize, drawSize);
    ctx.imageSmoothingEnabled = false;

    let drawW = Math.round(sprite.width * unitScale);
    let drawH = Math.round(sprite.height * unitScale);
    if (drawW > drawSize * 0.96) {
      const shrink = (drawSize * 0.96) / drawW;
      drawW = Math.round(drawW * shrink);
      drawH = Math.round(drawH * shrink);
    }
    const drawX = Math.round((drawSize - drawW) / 2);
    if (pose === 'PHI') {
      const drawY = Math.round((drawSize - drawH) / 2);
      ctx.drawImage(src, 0, 0, sprite.width, sprite.height, drawX, drawY, drawW, drawH);
      return;
    }
    const groundY = Math.round(drawSize * 0.95);
    const gapOffset = Math.round(sprite.bottomGapPx * unitScale);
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

/**
 * Layer 2 (Photon Stream Layer) & Layer 3 (Faiz Gear Visual Layer):
 * Animates red Photon Blood energy traveling from the Faiz Driver belt down the
 * right thigh straight into the Faiz Pointer mounted on Faiz's RIGHT LOWER LEG,
 * and projects the iconic red wireframe targeting cone directly from the RIGHT LEG
 * toward the enemy — NEVER from Faiz's hands!
 */
const FaizRightLegPointerConeCanvas: React.FC<{
  mode: 'TRANSFER' | 'LOCKON';
  tick: number;
}> = ({ mode, tick }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const w = 640;
  const h = 240;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;

    // Anchor on Faiz's RIGHT LOWER LEG (Faiz Pointer position relative to stage overlay)
    const beltX = 112;
    const beltY = 92;
    const kneeX = 126;
    const kneeY = 128;
    const pointerX = 136;
    const pointerY = 166; // Right lower leg / shin emitter!

    // Helper: crisp stepped pixel line (no anti-alias blur)
    const drawPixelLine = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      color: string,
      size = 3
    ) => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / size;
      ctx.fillStyle = color;
      for (let i = 0; i <= steps; i++) {
        const t = steps > 0 ? i / steps : 0;
        const px = Math.round((x0 + (x1 - x0) * t) / size) * size;
        const py = Math.round((y0 + (y1 - y0) * t) / size) * size;
        ctx.fillRect(px, py, size, size);
      }
    };

    // Always draw the Faiz Pointer housing attached to the RIGHT LOWER LEG
    ctx.fillStyle = '#18181B';
    ctx.fillRect(pointerX - 10, pointerY - 7, 22, 14);
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(pointerX - 7, pointerY - 4, 15, 8);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(pointerX + 4, pointerY - 4, 8, 8);
    ctx.fillStyle = '#FFFFFF';
    if (tick % 2 === 0) {
      ctx.fillRect(pointerX + 9, pointerY - 2, 4, 4);
    }

    if (mode === 'TRANSFER') {
      // Layer 2: Photon Blood flowing Belt -> Right Thigh -> Right Lower Leg Pointer
      const p = (tick % 12) / 11;
      drawPixelLine(beltX, beltY, kneeX, kneeY, '#7F1D1D', 4);
      drawPixelLine(kneeX, kneeY, pointerX, pointerY, '#7F1D1D', 4);

      // Animated bright traveling energy pulse
      const travelY = beltY + (pointerY - beltY) * p;
      const travelX = beltX + (pointerX - beltX) * p;
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(Math.round(travelX) - 6, Math.round(travelY) - 6, 12, 12);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(Math.round(travelX) - 3, Math.round(travelY) - 3, 6, 6);

      // Glowing belt core (Faiz Driver activation)
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(beltX - 10, beltY - 6, 20, 12);
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(beltX - 5, beltY - 3, 10, 6);

      // Rising Photon ring at right-leg Faiz Pointer on arrival
      if (p > 0.65) {
        const r = Math.round((p - 0.65) * 60);
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 3;
        ctx.strokeRect(pointerX - r, pointerY - r, r * 2, r * 2);
      }
      return;
    }

    // mode === 'LOCKON': Project red wireframe targeting cone STRICTLY from RIGHT LEG pointer -> enemy!
    const endX = 528;
    const endTopY = 44;
    const endBotY = 204;
    const midY = Math.round((endTopY + endBotY) / 2);

    // Subtle translucent crimson fill inside cone (stepped alpha via rects)
    const slices = 16;
    for (let i = 0; i < slices; i++) {
      const t0 = i / slices;
      const t1 = (i + 1) / slices;
      const x = Math.round(pointerX + (endX - pointerX) * t0);
      const cw = Math.ceil((endX - pointerX) * (t1 - t0)) + 1;
      const yTop = Math.round(pointerY + (endTopY - pointerY) * t0);
      const yBot = Math.round(pointerY + (endBotY - pointerY) * t0);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(239, 68, 68, 0.14)' : 'rgba(220, 38, 38, 0.08)';
      ctx.fillRect(x, yTop, cw, yBot - yTop);
    }

    // Outer cone wireframe beams (originating right from Faiz Pointer on RIGHT LEG)
    drawPixelLine(pointerX + 8, pointerY - 2, endX, endTopY, '#EF4444', 3);
    drawPixelLine(pointerX + 8, pointerY, endX, midY, '#FCA5A5', 2);
    drawPixelLine(pointerX + 8, pointerY + 2, endX, endBotY, '#EF4444', 3);
    drawPixelLine(pointerX + 8, pointerY - 1, endX, Math.round((endTopY + midY) / 2), '#DC2626', 2);
    drawPixelLine(pointerX + 8, pointerY + 1, endX, Math.round((midY + endBotY) / 2), '#DC2626', 2);

    // Scrolling depth-grid rings along the cone (iconic Crimson Smash wireframe lock!)
    const ringCount = 6;
    const scroll = (tick % 8) / 8;
    for (let i = 0; i < ringCount; i++) {
      const t = (i + scroll) / ringCount;
      const rx = Math.round(pointerX + 12 + (endX - pointerX - 12) * t);
      const ryTop = Math.round(pointerY + (endTopY - pointerY) * t);
      const ryBot = Math.round(pointerY + (endBotY - pointerY) * t);
      const rh = Math.max(8, ryBot - ryTop);
      const rw = Math.max(6, Math.round(rh * 0.28));
      ctx.strokeStyle = i === ringCount - 1 ? '#FFFFFF' : '#EF4444';
      ctx.lineWidth = i === ringCount - 1 ? 3 : 2;
      ctx.beginPath();
      ctx.ellipse(rx, Math.round((ryTop + ryBot) / 2), rw / 2, rh / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Final Phi (Φ) lock reticle centered on enemy
    const lockRadius = 44 + (tick % 2 === 0 ? 0 : 4);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(endX, midY, lockRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(endX, midY, Math.round(lockRadius * 0.9), Math.round(lockRadius * 0.56), 0, 0, Math.PI * 2);
    ctx.stroke();
    // Vertical slash of the Phi lock-on reticle
    drawPixelLine(endX + 12, midY - lockRadius - 8, endX - 12, midY + lockRadius + 8, '#EF4444', 4);
  }, [mode, tick]);

  return (
    <canvas
      ref={canvasRef}
      width={w}
      height={h}
      className="pointer-events-none absolute left-[12%] bottom-[14%] w-[78%] max-w-[780px] h-auto pixelated z-[25]"
    />
  );
};

export const FaizUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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
  const [stage, setStage] = useState<FaizActionStage>('EXCEED');
  const [fxTick, setFxTick] = useState(0); // Independent 15 FPS FX layer clock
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
  const accentPrimary = '#EF4444';
  const accentSecondary = isFinal ? '#FFFFFF' : '#FACC15';

  const resolvedTargets: UltimateTargetEnemy[] = useMemo(
    () =>
      targetEnemies && targetEnemies.length > 0
        ? targetEnemies.slice(0, 3)
        : [FALLBACK_CUTSCENE_ENEMY],
    [targetEnemies]
  );

  const slashTitle = useMemo(() => {
    const raw = isFinal
      ? 'PHOTON BUSTER!'
      : (skillName || 'CRIMSON SMASH').trim().toUpperCase();
    const withBang = raw.endsWith('!') ? raw : `${raw}!`;
    const words = withBang.split(/\s+/);
    if (words.length >= 2) {
      return {
        top: words.slice(0, -1).join(' '),
        main: words[words.length - 1],
      };
    }
    return { top: 'CRIMSON', main: withBang };
  }, [isFinal, skillName]);

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  // Pre-warm all 8 character poses + isolated PHI symbol canvas
  useEffect(() => {
    if (!isFinal) {
      STAGE_TIMELINE.forEach(({ stage: pose }) => {
        getFaizPoseCanvas(pose);
      });
      getFaizPoseCanvas('PHI');
    }
  }, [isFinal]);

  // Independent 15 FPS Effects Layer clock (66ms tick — matches 12–18 FPS effects spec)
  useEffect(() => {
    if (phase !== 'ACTION') return;
    const id = window.setInterval(() => {
      setFxTick((t) => (t + 1) % 1000);
    }, 66);
    return () => window.clearInterval(id);
  }, [phase]);

  // Main 8-stage Crimson Smash timeline (6.8s total)
  useEffect(() => {
    completedRef.current = false;
    setPhase('CHARGE');
    setStage('EXCEED');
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

    // Phase 2: CUTIN
    schedule(PHASE_CUTIN_MS, () => {
      setPhase('CUTIN');
      playCue(() => soundFx.cutsceneCue('sparkle'));
    });

    // Phase 3: ACTION (8-stage Crimson Smash)
    schedule(PHASE_ACTION_MS, () => {
      setPhase('ACTION');
      setStage('EXCEED');
      playCue(() => soundFx.buff('ultimate'));
    });

    schedule(PHASE_ACTION_MS + 680, () => {
      setStage('TRANSFER');
      playCue(() => soundFx.skill());
    });

    schedule(PHASE_ACTION_MS + 1340, () => {
      setStage('LOCKON');
      playCue(() => soundFx.tap());
    });

    schedule(PHASE_ACTION_MS + 2180, () => {
      setStage('TAKEOFF');
      setShaking(true);
      playCue(() => soundFx.hit());
      schedule(140, () => setShaking(false));
    });

    schedule(PHASE_ACTION_MS + 2680, () => {
      setStage('KICK');
      playCue(() => soundFx.ultimate());
    });

    // Stage 06: IMPACT DRILL + Layer 6 Phi Symbol integrated directly at impact core
    schedule(PHASE_ACTION_MS + 3220, () => {
      setStage('DRILL');
      setHitStop(true);
      setHitFlash(true);
      setShaking(true);
      playCue(() => soundFx.explosion());
      timers.push(window.setTimeout(() => setHitFlash(false), 120));
      timers.push(window.setTimeout(() => setHitStop(false), 170));
      timers.push(window.setTimeout(() => setShaking(false), 320));
    });

    // Stage 07: LANDING FLICK
    schedule(PHASE_ACTION_MS + 3980, () => {
      setStage('LANDING');
      setShaking(true);
      playCue(() => soundFx.tap());
      timers.push(window.setTimeout(() => setShaking(false), 130));
    });

    // Stage 08: RECOVERY
    schedule(PHASE_ACTION_MS + 4540, () => {
      setStage('RECOVERY');
    });

    schedule(FAIZ_ULTIMATE_DURATION_MS, () => {
      finishOnce();
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [allowAudio, scale]);

  const heroPos = getHeroTransform(stage);
  const stageIdx = STAGE_TIMELINE.findIndex((s) => s.stage === stage);
  const enemyStruck = stage === 'DRILL';
  const enemyDefeated = stage === 'LANDING' || stage === 'RECOVERY';

  const transitionDurationMs = hitStop
    ? 40
    : stage === 'TAKEOFF'
      ? Math.round(310 * scale)
      : stage === 'KICK'
        ? Math.round(340 * scale)
        : stage === 'DRILL'
          ? Math.round(80 * scale)
          : stage === 'LANDING'
            ? Math.round(250 * scale)
            : 180;

  // Map Final Form fallback to standard PixelSprite anims
  const finalFormAnim =
    stage === 'EXCEED' || stage === 'TRANSFER' || stage === 'LOCKON'
      ? 'SKILL'
      : stage === 'TAKEOFF' || stage === 'KICK' || stage === 'DRILL'
        ? 'FINISHER'
        : stage === 'LANDING'
          ? 'IDLE'
          : 'VICTORY';

  return (
    <div
      role="dialog"
      aria-label={`${character.title} Crimson Smash Ultimate`}
      className={`fixed inset-0 z-[80] flex flex-col justify-between overflow-hidden bg-[#06070B] select-none ${
        shaking ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Obsidian Smart Brain Arena Backdrop with Subtle Crimson Photon Glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 52% 60%, rgba(185,28,28,0.34) 0%, rgba(39,14,18,0.48) 40%, rgba(6,7,11,0.99) 82%)',
        }}
      />

      {/* Crisp Pixel Scanline Overlay */}
      <div
        className="absolute inset-0 pointer-events-none opacity-25"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(239,68,68,0.09) 0px, rgba(239,68,68,0.09) 2px, transparent 2px, transparent 6px)',
        }}
      />

      {/* Crest Watermark */}
      {phase !== 'CUTIN' && (
        <img
          src={FAIZ_CREST_EMBLEM}
          alt=""
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[clamp(140px,28vw,300px)] h-auto pixelated transition-opacity duration-300 ${
            phase === 'CHARGE' || stage === 'EXCEED'
              ? 'opacity-20'
              : stage === 'DRILL'
                ? 'opacity-30'
                : 'opacity-10'
          }`}
        />
      )}

      {/* Ground Plane */}
      {phase !== 'CUTIN' && (
        <div
          className="absolute left-0 right-0 bottom-0 h-[21%] pointer-events-none border-t-2 border-red-500/70"
          style={{
            background:
              'linear-gradient(180deg, rgba(32,12,15,0.96) 0%, rgba(9,10,16,0.99) 100%)',
          }}
        >
          <div
            className="absolute inset-0 opacity-28"
            style={{
              backgroundImage:
                'linear-gradient(90deg, rgba(239,68,68,0.28) 1px, transparent 1px), linear-gradient(0deg, rgba(255,255,255,0.12) 1px, transparent 1px)',
              backgroundSize: '34px 20px',
            }}
          />
        </div>
      )}

      {/* Rising Red Photon Sparks */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {PHOTON_SPARKS.map((p) => (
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
            className="inline-flex items-center justify-center p-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-red-500/80 text-red-200 cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          type="button"
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-red-400/80 text-red-100 text-xs font-mono font-bold cursor-pointer transition-colors"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* =================================================================
          PHASE 1: CHARGE (Smart Brain Faiz Phone Ring Activation)
         ================================================================= */}
      {phase === 'CHARGE' && (
        <>
          <div className="relative z-20 mx-3 sm:mx-8 mt-2.5 sm:mt-4 border border-red-500/80 bg-[#17090C]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-red-400">
              {isFinal ? 'BLASTER MODE' : 'SMART BRAIN // SB-555P'}
            </span>
            <span className="text-white hidden sm:inline">
              {isFinal ? 'FAIZ BLASTER FORM' : 'EXCEED CHARGE · NORMAL FORM'}
            </span>
            <span className="text-amber-300 pr-24">READY · Φ</span>
          </div>

          <div className="relative z-20 flex-1 min-h-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center w-56 h-56 sm:w-72 sm:h-72 landscape-cutscene-ring-wrap">
              <div
                className="absolute w-56 h-56 sm:w-72 sm:h-72 rounded-full border-2 animate-ult-ring pointer-events-none landscape-cutscene-ring"
                style={{
                  borderColor: accentPrimary,
                  boxShadow: '0 0 22px rgba(239,68,68,0.65)',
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
                style={{ fontFamily: 'var(--font-display)', color: '#FACC15' }}
              >
                {`PLAYER 04 // ${character.name.toUpperCase()}`}
              </div>
              <div className="text-[11px] sm:text-sm font-mono font-bold text-red-400 tracking-wider flex items-center gap-1.5">
                {isFinal && <Shield className="w-3.5 h-3.5 text-white" />}
                <span>EXCEED CHARGE - FAIZ POINTER READY!</span>
              </div>
            </div>
          </div>

          <div className="relative z-20 mx-3 sm:mx-8 mb-2.5 sm:mb-4 border border-red-500/80 bg-[#17090C]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-red-400">{character.name.toUpperCase()}</span>
            <span className="text-white hidden sm:inline">PHOTON BLOOD : ACTIVE</span>
            <span className="text-amber-300">SB-555L</span>
          </div>
        </>
      )}

      {/* =================================================================
          PHASE 2: CUTIN (Diagonal Tokusatsu Split)
         ================================================================= */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#06070B]">
          <div className="h-11 sm:h-16 bg-black border-b border-red-500/70 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-amber-300 inline-flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-red-500" />
              <span>{isFinal ? 'BLASTER FORM!!' : 'EXCEED CHARGE · Φ!!'}</span>
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#06070B]">
            {/* Upper-Left: Faiz Helmet & Yellow Compound Eyes */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#27272A] via-[#18181B] to-[#090A0F]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-55"
                style={{
                  background:
                    'radial-gradient(circle at 26% 32%, rgba(250,204,21,0.35) 0%, rgba(239,68,68,0.28) 45%, transparent 72%)',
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

            {/* Lower-Right: Faiz Driver & Right-Leg Faiz Pointer */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#7F1D1D] via-[#270B0E] to-[#090A0F]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-70"
                style={{
                  background:
                    'radial-gradient(circle at 75% 70%, rgba(239,68,68,0.6) 0%, rgba(127,29,29,0.4) 45%, transparent 74%)',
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

            {/* Diagonal Crimson-Silver Slash Ribbon */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="relative py-2 sm:py-3.5 border-y-4 border-white shadow-[0_0_28px_rgba(239,68,68,0.9)] overflow-hidden landscape-cutscene-banner-box"
                  style={{
                    background:
                      'linear-gradient(90deg, #090A0F 0%, #991B1B 28%, #EF4444 62%, #FACC15 100%)',
                  }}
                >
                  <div className="relative flex flex-col items-center justify-center leading-none">
                    <span
                      className="text-xl sm:text-3xl md:text-4xl font-black italic tracking-wider text-white landscape-cutscene-slash-top -mb-1 sm:-mb-1.5"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '1.5px #450A0A',
                        textShadow: '3px 3px 0 #090A0F',
                      }}
                    >
                      {slashTitle.top}
                    </span>
                    <span
                      className="text-2xl sm:text-4xl md:text-6xl font-black italic tracking-wide text-[#FEF08A] landscape-cutscene-slash-main"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '2px #450A0A',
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

          <div className="h-11 sm:h-16 bg-black border-t border-red-500/70 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isFinal ? 'KAMEN RIDER FAIZ · BLASTER' : 'KAMEN RIDER 555 · FAIZ'}
            </span>
          </div>
        </div>
      )}

      {/* =================================================================
          PHASE 3: ACTION (8-Stage Crimson Smash — 6 Independent Layers)
         ================================================================= */}
      {phase === 'ACTION' && (
        <>
          {/* Slim Arcade Header with 8-Stage Progress Bar */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 pr-24 sm:pr-28 bg-black/92 border-b border-red-500/65 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={FAIZ_CREST_EMBLEM}
                alt="Faiz Crest"
                className="w-5 h-5 sm:w-6 sm:h-6 object-contain pixelated shrink-0"
              />
              <span
                className="text-[11px] sm:text-sm font-bold tracking-[0.14em] text-red-400 truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {STAGE_TIMELINE[stageIdx]?.label || 'FAIZ · CRIMSON SMASH'}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-1">
              {STAGE_TIMELINE.map((item, idx) => (
                <span
                  key={item.stage}
                  className={`h-1.5 w-3.5 transition-colors ${
                    idx <= stageIdx
                      ? 'bg-gradient-to-r from-red-600 to-yellow-300'
                      : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* MAIN SIDE-SCROLLING STAGE */}
          <div className="relative z-20 flex-1 min-h-0 overflow-hidden">
            {/* LAYER 4: Red Energy Trail (Speed lines during Takeoff / Kick) */}
            {(stage === 'TAKEOFF' || stage === 'KICK') && (
              <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
                {RED_SPEED_LINES.map((line) => (
                  <div
                    key={line.id}
                    className="absolute h-[2px] sm:h-[3px]"
                    style={{
                      top: `${line.topPct}%`,
                      left: `${((line.id * 9 + fxTick * 3) % 30) - 10}%`,
                      width: `${line.widthPct}%`,
                      background: `linear-gradient(90deg, transparent 0%, ${line.color} 60%, transparent 100%)`,
                      opacity: line.id % 2 === 0 ? 0.85 : 0.55,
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
                    <div className="mt-1 px-2 py-0.5 bg-black/85 border border-red-500/65 text-[9px] sm:text-[10px] font-mono font-bold text-red-100 whitespace-nowrap max-w-[140px] truncate">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* LAYER 2 (Photon Stream Transfer) & LAYER 3 (Right-Leg Faiz Pointer Targeting Cone)
                STRICTLY originates from Faiz's RIGHT LOWER LEG — NEVER from his hands! */}
            {!isFinal && (stage === 'TRANSFER' || stage === 'LOCKON') && (
              <FaizRightLegPointerConeCanvas mode={stage} tick={fxTick} />
            )}

            {/* LAYER 4: Concentrated Red Energy Beam Behind Crimson Smash Right-Leg Kick */}
            {stage === 'KICK' && (
              <div
                className="pointer-events-none absolute z-20 -translate-x-full -translate-y-1/2 -rotate-[18deg] origin-right flex flex-col gap-0.5"
                style={{
                  left: `${heroPos.leftPct + 2}%`,
                  bottom: `${heroPos.bottomPct + 16}%`,
                  width: 'clamp(120px, 26vw, 290px)',
                }}
              >
                <div
                  className="h-1.5 sm:h-2 w-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, #EF4444 50%, #FCA5A5 100%)',
                  }}
                />
                <div
                  className="h-3 sm:h-4 w-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, #991B1B 35%, #EF4444 72%, #FFFFFF 100%)',
                  }}
                />
                <div
                  className="h-1.5 sm:h-2 w-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, #EF4444 50%, #FCA5A5 100%)',
                  }}
                />
              </div>
            )}

            {/* Landing Dust Puffs */}
            {stage === 'LANDING' && (
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2"
                style={{ left: `${heroPos.leftPct}%`, bottom: '17%' }}
              >
                {DUST_CLOUDS.map((puff) => (
                  <span
                    key={puff.id}
                    className="absolute bg-stone-200/80 animate-ping"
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

            {/* LAYER 1: KAMEN RIDER FAIZ CHARACTER LAYER (10–12 FPS Crisp 64px Grid) */}
            <div
              className="absolute z-30 flex flex-col items-center pointer-events-none"
              style={{
                left: `${heroPos.leftPct}%`,
                bottom: `${heroPos.bottomPct}%`,
                transitionProperty: 'left, bottom, transform',
                transitionDuration: `${transitionDurationMs}ms`,
                transitionTimingFunction:
                  stage === 'KICK'
                    ? 'cubic-bezier(0.22, 1, 0.36, 1)'
                    : stage === 'TAKEOFF'
                      ? 'cubic-bezier(0.16, 1, 0.3, 1)'
                      : 'ease-out',
                transform: `translateX(-50%) scale(${heroPos.scale})`,
              }}
            >
              {/* Yellow Compound-Eye Highlight Gleam during Exceed / Lock-On */}
              {(stage === 'EXCEED' || stage === 'LOCKON') && fxTick % 4 < 2 && (
                <div
                  className="absolute top-[24%] left-[53%] w-2.5 h-2 sm:w-3 sm:h-2.5 bg-yellow-100 z-10"
                  style={{ boxShadow: '0 0 10px #FACC15' }}
                />
              )}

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
                <FaizPixelPoseCanvas
                  pose={stage}
                  className="w-[clamp(124px,33dvh,234px)] h-[clamp(124px,33dvh,234px)]"
                />
              )}

              {/* Ground Contact Shadow */}
              {(stage === 'EXCEED' ||
                stage === 'TRANSFER' ||
                stage === 'LOCKON' ||
                stage === 'LANDING' ||
                stage === 'RECOVERY') && (
                <div className="w-[52%] h-2 -mt-2 bg-black/65" />
              )}
            </div>

            {/* LAYER 5 (Crimson Smash Impact Layer) + LAYER 6 (Dedicated Phi Symbol Layer)
                Integrated directly into the finishing impact core — NOT a random separate explosion! */}
            {stage === 'DRILL' && (
              <div
                className="pointer-events-none absolute z-40 -translate-x-1/2 translate-y-1/2 flex items-center justify-center"
                style={{ left: '78%', bottom: '30%' }}
              >
                {/* Layer 5: Stepped Red-White Shockwaves */}
                <div className="absolute w-[clamp(138px,26vw,290px)] h-[clamp(138px,26vw,290px)] border-4 rotate-45 border-red-500 animate-shockwave" />
                <div
                  className="absolute w-[clamp(96px,19vw,210px)] h-[clamp(96px,19vw,210px)] border-4 rotate-12 border-white animate-shockwave"
                  style={{ animationDelay: '75ms' }}
                />
                {/* Layer 6: Iconic Extracted Pixel Φ (Phi) Symbol centered right inside impact! */}
                {!isFinal && (
                  <FaizPixelPoseCanvas
                    pose="PHI"
                    className={`w-[clamp(128px,26vw,250px)] h-[clamp(128px,26vw,250px)] transition-transform ${
                      fxTick % 2 === 0 ? 'scale-105' : 'scale-100'
                    }`}
                  />
                )}
              </div>
            )}

            {/* Impact Callouts */}
            {stage === 'DRILL' &&
              HIT_POPUPS_FAIZ.map((pop) => (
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
          </div>

          {/* Slim Arcade Footer */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 bg-black/92 border-t border-red-500/65 flex items-center justify-center shrink-0">
            <span
              className="text-xs sm:text-lg md:text-xl font-black tracking-[0.2em] text-red-300"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {stage === 'RECOVERY'
                ? 'OPEN YOUR EYES FOR THE NEXT Φ!'
                : stage === 'DRILL'
                  ? 'CRIMSON SMASH · Φ!'
                  : `KAMEN RIDER ${character.name.toUpperCase()}`}
            </span>
          </div>
        </>
      )}

      {/* Crisp Hit-Stop Red-White Flash */}
      {hitFlash && (
        <div className="pointer-events-none fixed inset-0 z-[85] bg-red-100/80" />
      )}
    </div>
  );
};
