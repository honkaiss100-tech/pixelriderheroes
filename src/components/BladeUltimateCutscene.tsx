import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Shield, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  BLADE_FINISHER_SPRITES,
  BladeFinisherPose,
} from '../data/bladeFinisherSprites';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  RiderCinemaPanelCanvas,
  UltimateTargetEnemy,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

type CutscenePhase = 'CHARGE' | 'CUTIN' | 'ACTION';

const BLADE_CREST_EMBLEM = '/assets/emblems/05_blade.png';

// Total duration: 7000ms (strictly inside 6–8s spec)
// CHARGE (0–700) + CUTIN (700–1700) + ACTION (1700–7000 = 5300ms)
const PHASE_CUTIN_MS = 700;
const PHASE_ACTION_MS = 1700;
export const BLADE_ULTIMATE_DURATION_MS = 7000;

// 9-stage series-accurate Lightning Sonic sequence (offsets relative to ACTION start)
const STAGE_TIMELINE: Array<{
  stage: BladeFinisherPose;
  label: string;
  offsetMs: number;
}> = [
  { stage: 'COMBO_ROUSE', label: '01 · ROUZE COMBO', offsetMs: 0 },
  { stage: 'CHARGE', label: '02 · THUNDER CHARGE', offsetMs: 1150 },
  { stage: 'MACH_DASH', label: '03 · MACH ACCELERATION', offsetMs: 1760 },
  { stage: 'JUMP', label: '04 · JUMP LAUNCH', offsetMs: 2300 },
  { stage: 'KICK_PREP', label: '05 · LIGHTNING SONIC PREP', offsetMs: 2800 },
  { stage: 'LIGHTNING_KICK', label: '06 · LIGHTNING SONIC', offsetMs: 3300 },
  { stage: 'IMPACT', label: '07 · LIGHTNING IMPACT', offsetMs: 3820 },
  { stage: 'LANDING', label: '08 · LANDING', offsetMs: 4460 },
  { stage: 'FINISH_POSE', label: '09 · FINISH POSE', offsetMs: 4880 },
];

// Correct series-accurate Rouze Card combination for Lightning Sonic
const LIGHTNING_SONIC_CARDS = [
  { num: '5', name: 'KICK LOCUST', short: 'KICK', color: '#38BDF8', accent: '#E0F2FE' },
  { num: '6', name: 'THUNDER DEER', short: 'THUNDER', color: '#FACC15', accent: '#FEF08A' },
  { num: '9', name: 'MACH JAGUAR', short: 'MACH', color: '#22D3EE', accent: '#FFFFFF' },
] as const;

export function getBladeUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(BLADE_ULTIMATE_DURATION_MS * scale);
}

// Deterministic pixel sparks, horizontal Mach trails & dust puffs
const THUNDER_SPARKS = Array.from({ length: 22 }, (_, idx) => ({
  id: idx,
  leftPct: ((idx * 19 + 9) % 88) + 6,
  delayMs: (idx * 75) % 850,
  sizePx: idx % 4 === 0 ? 6 : 4,
  color:
    idx % 5 === 0
      ? '#FDE047' // small gold highlight
      : idx % 3 === 0
        ? '#FFFFFF'
        : idx % 2 === 0
          ? '#38BDF8'
          : '#22D3EE',
}));

const MACH_SPEED_LINES = Array.from({ length: 14 }, (_, idx) => ({
  id: idx,
  topPct: 14 + idx * 5.8,
  widthPct: 24 + ((idx * 19) % 42),
  color: idx % 4 === 0 ? '#FFFFFF' : idx % 2 === 0 ? '#38BDF8' : '#22D3EE',
}));

const DUST_PUFFS = [
  { id: 0, dx: -38, dy: 2, size: 12 },
  { id: 1, dx: -58, dy: -6, size: 14 },
  { id: 2, dx: 26, dy: 4, size: 11 },
  { id: 3, dx: 46, dy: -4, size: 13 },
];

const HIT_POPUPS_BLADE = [
  {
    id: 'b-hit-1',
    text: 'KICK · THUNDER · MACH!',
    top: '16%',
    left: '36%',
    delay: 0,
    bg: 'from-blue-700 via-sky-500 to-cyan-400',
    border: '#FFFFFF',
  },
  {
    id: 'b-hit-2',
    text: 'LIGHTNING SONIC!',
    top: '39%',
    left: '40%',
    delay: 110,
    bg: 'from-sky-600 via-cyan-400 to-white/95',
    border: '#FDE047',
  },
  {
    id: 'b-hit-3',
    text: 'CRITICAL BREAK!',
    top: '61%',
    left: '50%',
    delay: 200,
    bg: 'from-slate-900 via-blue-700 to-cyan-500',
    border: '#38BDF8',
  },
];

// Position & scale per stage on the fixed side-scrolling battle plane (nearest-neighbor crisp, no rotation)
function getHeroTransform(stage: BladeFinisherPose): {
  leftPct: number;
  bottomPct: number;
  scale: number;
} {
  switch (stage) {
    case 'COMBO_ROUSE':
      return { leftPct: 22, bottomPct: 16, scale: 1.04 };
    case 'CHARGE':
      return { leftPct: 22, bottomPct: 16, scale: 1.08 };
    case 'MACH_DASH':
      return { leftPct: 34, bottomPct: 16, scale: 1.05 };
    case 'JUMP':
      return { leftPct: 45, bottomPct: 38, scale: 1.03 };
    case 'KICK_PREP':
      return { leftPct: 50, bottomPct: 35, scale: 1.06 };
    case 'LIGHTNING_KICK':
      return { leftPct: 60, bottomPct: 26, scale: 1.14 };
    case 'IMPACT':
      return { leftPct: 64, bottomPct: 22, scale: 1.16 };
    case 'LANDING':
      return { leftPct: 30, bottomPct: 16, scale: 1.05 };
    case 'FINISH_POSE':
      return { leftPct: 26, bottomPct: 16, scale: 1.07 };
  }
}

// Offscreen nearest-neighbor canvas cache for Blade poses
const bladePoseCanvasCache = new Map<BladeFinisherPose, HTMLCanvasElement>();

function getBladePoseCanvas(pose: BladeFinisherPose): HTMLCanvasElement {
  const cached = bladePoseCanvasCache.get(pose);
  if (cached) return cached;
  const sprite = BLADE_FINISHER_SPRITES[pose];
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
  bladePoseCanvasCache.set(pose, canvas);
  return canvas;
}

/**
 * Layer 1: Kamen Rider Blade Character Layer (+ Layer 2 Blay Rouzer visual glow on Rouse Combo)
 */
const BladePixelPoseCanvas: React.FC<{
  pose: BladeFinisherPose;
  className?: string;
}> = ({ pose, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sprite = BLADE_FINISHER_SPRITES[pose];
  const drawSize = 186;
  const unitScale = (drawSize * 0.84) / 64;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const src = getBladePoseCanvas(pose);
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

// Crisp stepped pixel line helper (zero Gaussian blur / anti-aliasing)
function drawPixelBolt(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  size: number,
  seed: number,
  segments = 5
) {
  ctx.fillStyle = color;
  let px = x0;
  let py = y0;
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const jitterX = i === segments ? 0 : (((seed * (i + 3) * 17) % 21) - 10) * 1.4;
    const jitterY = i === segments ? 0 : (((seed * (i + 7) * 23) % 19) - 9) * 1.5;
    const nx = x0 + (x1 - x0) * t + jitterX;
    const ny = y0 + (y1 - y0) * t + jitterY;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(nx - px), Math.abs(ny - py)) / size));
    for (let s = 0; s <= steps; s++) {
      const k = s / steps;
      const sx = Math.round((px + (nx - px) * k) / size) * size;
      const sy = Math.round((py + (ny - py) * k) / size) * size;
      ctx.fillRect(sx, sy, size, size);
    }
    px = nx;
    py = ny;
  }
}

/**
 * Layer 2 (Blay Rouzer Scanner Pulse) & Layer 3 (Rouze Card Visuals Layer):
 * Displays ONLY in Stage 01 (ROUZE COMBO) before the attack begins!
 * Renders authentic Spade 5 (Kick Locust), Spade 6 (Thunder Deer), Spade 9 (Mach Jaguar)
 * cards being read through the Blay Rouzer with crisp nearest-neighbor pixel styling.
 */
const RouzeCardComboOverlay: React.FC<{ activeIndex: number; tick: number }> = ({
  activeIndex,
  tick,
}) => {
  return (
    <div className="pointer-events-none absolute left-[24%] sm:left-[26%] bottom-[38%] z-[32] flex flex-col gap-1.5">
      {/* Compact Blay Rouzer Card Reader Header */}
      <div className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#091224]/95 border border-sky-400 text-[9px] sm:text-[10px] font-mono font-bold tracking-wider text-sky-200 w-fit">
        <span className="inline-block w-2 h-2 bg-cyan-300" />
        <span>BLAY ROUZER · SCAN</span>
      </div>

      {/* Exact 3 Spade Cards Activated Sequentially Through the Rouzer */}
      <div className="flex items-end gap-1.5 sm:gap-2.5">
        {LIGHTNING_SONIC_CARDS.map((card, idx) => {
          const isRead = idx <= activeIndex;
          const isCurrent = idx === activeIndex;
          return (
            <div
              key={card.num}
              className={`relative flex flex-col justify-between w-[62px] sm:w-[78px] h-[84px] sm:h-[104px] p-1 sm:p-1.5 border-2 transition-all duration-150 ${
                isCurrent
                  ? 'scale-110 -translate-y-2'
                  : isRead
                    ? 'scale-100 opacity-95'
                    : 'scale-95 opacity-35'
              }`}
              style={{
                background: isRead
                  ? 'linear-gradient(180deg, #0E2346 0%, #091326 100%)'
                  : '#090D18',
                borderColor: isCurrent ? '#FFFFFF' : isRead ? card.color : '#334155',
                boxShadow: isCurrent ? `0 0 12px ${card.color}` : 'none',
              }}
            >
              {/* Top Spade Rank */}
              <div className="flex items-center justify-between leading-none font-mono font-black text-[10px] sm:text-xs">
                <span style={{ color: card.accent }}>♠{card.num}</span>
                {isCurrent && (
                  <span
                    className="w-1.5 h-1.5"
                    style={{ backgroundColor: tick % 2 === 0 ? '#FFFFFF' : card.color }}
                  />
                )}
              </div>

              {/* Crisp Pixel Spade Icon */}
              <div className="flex-1 flex items-center justify-center">
                <svg
                  viewBox="0 0 12 12"
                  className="w-7 h-7 sm:w-9 sm:h-9 pixelated"
                  shapeRendering="crispEdges"
                >
                  <rect x="5" y="1" width="2" height="1" fill={card.color} />
                  <rect x="4" y="2" width="4" height="1" fill={card.color} />
                  <rect x="3" y="3" width="6" height="1" fill={card.color} />
                  <rect x="2" y="4" width="8" height="2" fill={card.color} />
                  <rect x="1" y="6" width="10" height="2" fill={card.accent} />
                  <rect x="2" y="8" width="3" height="1" fill={card.color} />
                  <rect x="7" y="8" width="3" height="1" fill={card.color} />
                  <rect x="5" y="8" width="2" height="2" fill={card.color} />
                  <rect x="4" y="10" width="4" height="1" fill={card.accent} />
                </svg>
              </div>

              {/* Card Name */}
              <div className="text-center leading-tight">
                <div
                  className="text-[8px] sm:text-[9px] font-mono font-black tracking-tight"
                  style={{ color: isRead ? '#FFFFFF' : '#64748B' }}
                >
                  {card.short}
                </div>
                <div className="text-[6px] sm:text-[7px] font-mono text-sky-300/90 truncate">
                  {card.name}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Layer 4: Independent Lightning Effects Layer (15 FPS stepped pixel electric arcs)
 * Color palette: Electric Blue, Cyan, White, with small Gold highlights.
 */
const BladeLightningLayerCanvas: React.FC<{
  mode: 'CHARGE' | 'KICK_PREP' | 'LIGHTNING_KICK' | 'FINISH_FADE';
  tick: number;
}> = ({ mode, tick }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const w = 260;
  const h = 240;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;

    const palette = ['#38BDF8', '#22D3EE', '#FFFFFF', '#FDE047'];

    if (mode === 'FINISH_FADE') {
      if (tick % 3 === 0) return;
      drawPixelBolt(ctx, 88, 178, 118, 112, '#38BDF8', 3, tick + 2, 4);
      drawPixelBolt(ctx, 168, 182, 146, 128, '#E0F2FE', 2, tick + 5, 3);
      return;
    }

    if (mode === 'CHARGE') {
      // Surrounding vertical electric arcs gathering around Blade
      drawPixelBolt(ctx, 52, 206, 76, 48, '#38BDF8', 4, tick + 1, 6);
      drawPixelBolt(ctx, 204, 208, 182, 46, '#22D3EE', 4, tick + 4, 6);
      drawPixelBolt(ctx, 82, 214, 108, 122, '#FFFFFF', 3, tick + 7, 4);
      drawPixelBolt(ctx, 174, 214, 152, 118, '#FDE047', 2, tick + 11, 4);
      // Ground electric ring
      ctx.fillStyle = tick % 2 === 0 ? '#38BDF8' : '#22D3EE';
      ctx.fillRect(46, 208, 168, 4);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(72, 212, 116, 3);
      return;
    }

    if (mode === 'KICK_PREP') {
      // Concentrate electricity tightly around the attacking leg!
      const cx = 148;
      const cy = 148;
      for (let i = 0; i < 4; i++) {
        const ang = ((tick * 1.1 + i * 1.57) % (Math.PI * 2));
        const ox = cx + Math.cos(ang) * 58;
        const oy = cy + Math.sin(ang) * 52;
        drawPixelBolt(ctx, ox, oy, cx, cy, palette[i], i === 3 ? 2 : 3, tick + i * 3, 4);
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx - 10, cy - 10, 20, 20);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(cx - 14, cy - 14, 28, 28);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx - 7, cy - 7, 14, 14);
      return;
    }

    // mode === 'LIGHTNING_KICK': Intense electric blue-white arcs crackling off right leg
    drawPixelBolt(ctx, 36, 98, 214, 134, '#38BDF8', 4, tick + 2, 6);
    drawPixelBolt(ctx, 56, 158, 224, 136, '#FFFFFF', 3, tick + 6, 5);
    drawPixelBolt(ctx, 22, 126, 208, 148, '#22D3EE', 3, tick + 9, 5);
    drawPixelBolt(ctx, 90, 112, 198, 122, '#FDE047', 2, tick + 13, 4);
  }, [mode, tick]);

  return (
    <canvas
      ref={canvasRef}
      width={w}
      height={h}
      className="pointer-events-none w-[clamp(180px,36dvh,290px)] h-auto pixelated"
    />
  );
};

/**
 * Layer 6: Independent Impact Effects Layer (NO giant unrelated Spade logo explosion!)
 * Renders stepped electric blue/cyan/white radial waves, lightning bolts, and impact sparks.
 */
const BladeImpactLayerCanvas: React.FC<{ tick: number }> = ({ tick }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const size = 280;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;

    const cx = size / 2;
    const cy = size / 2;
    const pulse = (tick % 6) / 5;

    // Stepped pixel core burst (white -> cyan -> electric blue)
    const outerR = Math.round(52 + pulse * 64);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.stroke();

    const innerR = Math.round(28 + pulse * 44);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.stroke();

    // 8 radial stepped lightning bolts (pure Blade electricity — zero Spade logo / zero fire)
    const boltColors = ['#FFFFFF', '#38BDF8', '#22D3EE', '#FDE047'];
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 + (tick % 2 === 0 ? 0.12 : -0.12);
      const len = 84 + ((i * 19 + tick * 7) % 44);
      const ex = cx + Math.cos(ang) * len;
      const ey = cy + Math.sin(ang) * len;
      drawPixelBolt(
        ctx,
        cx,
        cy,
        ex,
        ey,
        boltColors[i % boltColors.length],
        i % 4 === 3 ? 3 : 4,
        tick + i * 5,
        5
      );
    }

    // Bright stepped diamond impact center
    const core = tick % 2 === 0 ? 28 : 22;
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(cx - core, cy - core / 2, core * 2, core);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(cx - core / 2, cy - core, core, core * 2);
    ctx.fillStyle = '#FDE047';
    ctx.fillRect(cx - 6, cy - 6, 12, 12);
  }, [tick]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className="pointer-events-none w-[clamp(180px,36vw,340px)] h-auto pixelated"
    />
  );
};

export const BladeUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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
  const [stage, setStage] = useState<BladeFinisherPose>('COMBO_ROUSE');
  const [cardIndex, setCardIndex] = useState(0); // Independent Layer 3 card-scan index (0->1->2)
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
  const accentPrimary = isFinal ? '#FACC15' : '#38BDF8';
  const accentSecondary = isFinal ? '#38BDF8' : '#E0F2FE';

  const resolvedTargets: UltimateTargetEnemy[] = useMemo(
    () =>
      targetEnemies && targetEnemies.length > 0
        ? targetEnemies.slice(0, 3)
        : [FALLBACK_CUTSCENE_ENEMY],
    [targetEnemies]
  );

  const slashTitle = useMemo(() => {
    const raw = isFinal
      ? (skillName || 'ROYAL STRAIGHT FLUSH').trim().toUpperCase()
      : 'LIGHTNING SONIC!';
    const withBang = raw.endsWith('!') ? raw : `${raw}!`;
    const words = withBang.split(/\s+/);
    if (words.length >= 2) {
      return {
        top: words.slice(0, -1).join(' '),
        main: words[words.length - 1],
      };
    }
    return { top: 'LIGHTNING', main: withBang };
  }, [isFinal, skillName]);

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  // Pre-warm all 9 Blade pose canvases
  useEffect(() => {
    if (!isFinal) {
      STAGE_TIMELINE.forEach(({ stage: pose }) => {
        getBladePoseCanvas(pose);
      });
    }
  }, [isFinal]);

  // Independent 15 FPS Effects Layer clock (66ms interval)
  useEffect(() => {
    if (phase !== 'ACTION') return;
    const id = window.setInterval(() => {
      setFxTick((t) => (t + 1) % 1000);
    }, 66);
    return () => window.clearInterval(id);
  }, [phase]);

  // Main 9-stage Lightning Sonic timeline (7.0s total)
  useEffect(() => {
    completedRef.current = false;
    setPhase('CHARGE');
    setStage('COMBO_ROUSE');
    setCardIndex(0);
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

    // Phase 3: ACTION (9-stage Lightning Sonic)
    schedule(PHASE_ACTION_MS, () => {
      setPhase('ACTION');
      setStage('COMBO_ROUSE');
      setCardIndex(0);
      playCue(() => soundFx.tap());
    });

    // Sequential Rouze Card scans strictly inside Stage 01 before the attack begins
    schedule(PHASE_ACTION_MS + 360, () => {
      setCardIndex(1); // Thunder Deer (Spade 6)
      playCue(() => soundFx.tap());
    });
    schedule(PHASE_ACTION_MS + 720, () => {
      setCardIndex(2); // Mach Jaguar (Spade 9)
      playCue(() => soundFx.skill());
    });

    // Stage 02: THUNDER CHARGE
    schedule(PHASE_ACTION_MS + 1150, () => {
      setStage('CHARGE');
      playCue(() => soundFx.buff('ultimate'));
    });

    // Stage 03: MACH ACCELERATION
    schedule(PHASE_ACTION_MS + 1760, () => {
      setStage('MACH_DASH');
      playCue(() => soundFx.skill());
    });

    // Stage 04: JUMP LAUNCH
    schedule(PHASE_ACTION_MS + 2300, () => {
      setStage('JUMP');
      setShaking(true);
      playCue(() => soundFx.hit());
      schedule(120, () => setShaking(false));
    });

    // Stage 05: LIGHTNING SONIC PREPARATION
    schedule(PHASE_ACTION_MS + 2800, () => {
      setStage('KICK_PREP');
      playCue(() => soundFx.tap());
    });

    // Stage 06: LIGHTNING SONIC (flying kick)
    schedule(PHASE_ACTION_MS + 3300, () => {
      setStage('LIGHTNING_KICK');
      playCue(() => soundFx.ultimate());
    });

    // Stage 07: LIGHTNING IMPACT (radial electric waves + hit-stop — NO giant Spade logo!)
    schedule(PHASE_ACTION_MS + 3820, () => {
      setStage('IMPACT');
      setHitStop(true);
      setHitFlash(true);
      setShaking(true);
      playCue(() => soundFx.explosion());
      timers.push(window.setTimeout(() => setHitFlash(false), 115));
      timers.push(window.setTimeout(() => setHitStop(false), 165));
      timers.push(window.setTimeout(() => setShaking(false), 300));
    });

    // Stage 08: LANDING
    schedule(PHASE_ACTION_MS + 4460, () => {
      setStage('LANDING');
      setShaking(true);
      playCue(() => soundFx.tap());
      timers.push(window.setTimeout(() => setShaking(false), 120));
    });

    // Stage 09: FINISH POSE
    schedule(PHASE_ACTION_MS + 4880, () => {
      setStage('FINISH_POSE');
    });

    schedule(BLADE_ULTIMATE_DURATION_MS, () => {
      finishOnce();
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [allowAudio, scale]);

  const heroPos = getHeroTransform(stage);
  const stageIdx = STAGE_TIMELINE.findIndex((s) => s.stage === stage);
  const enemyStruck = stage === 'IMPACT';
  const enemyDefeated = stage === 'LANDING' || stage === 'FINISH_POSE';

  const transitionDurationMs = hitStop
    ? 40
    : stage === 'MACH_DASH'
      ? Math.round(280 * scale)
      : stage === 'JUMP'
        ? Math.round(270 * scale)
        : stage === 'LIGHTNING_KICK'
          ? Math.round(320 * scale)
          : stage === 'IMPACT'
            ? Math.round(80 * scale)
            : stage === 'LANDING'
              ? Math.round(240 * scale)
              : 180;

  // Map King Form fallback cleanly to existing PixelSprite anims
  const finalFormAnim =
    stage === 'COMBO_ROUSE' || stage === 'CHARGE' || stage === 'KICK_PREP'
      ? 'SKILL'
      : stage === 'MACH_DASH'
        ? 'DASH'
        : stage === 'JUMP' || stage === 'LIGHTNING_KICK' || stage === 'IMPACT'
          ? 'FINISHER'
          : stage === 'LANDING'
            ? 'IDLE'
            : 'VICTORY';

  return (
    <div
      role="dialog"
      aria-label={`${character.title} Lightning Sonic Ultimate`}
      className={`fixed inset-0 z-[80] flex flex-col justify-between overflow-hidden bg-[#050A18] select-none ${
        shaking ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Deep Navy BOARD Arena Backdrop with Electric Blue-Cyan Glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 52% 58%, rgba(14,116,144,0.34) 0%, rgba(15,23,42,0.72) 44%, rgba(5,10,24,0.99) 84%)',
        }}
      />

      {/* Crisp Pixel Grid Lines */}
      <div
        className="absolute inset-0 pointer-events-none opacity-25"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(56,189,248,0.09) 0px, rgba(56,189,248,0.09) 2px, transparent 2px, transparent 6px)',
        }}
      />

      {/* Subtle Spade Emblem Watermark (never an explosion!) */}
      {phase !== 'CUTIN' && (
        <img
          src={BLADE_CREST_EMBLEM}
          alt=""
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[clamp(140px,28vw,290px)] h-auto pixelated transition-opacity duration-300 ${
            phase === 'CHARGE' || stage === 'COMBO_ROUSE'
              ? 'opacity-18'
              : 'opacity-8'
          }`}
        />
      )}

      {/* Ground Plane */}
      {phase !== 'CUTIN' && (
        <div
          className="absolute left-0 right-0 bottom-0 h-[21%] pointer-events-none border-t-2 border-sky-400/75"
          style={{
            background:
              'linear-gradient(180deg, rgba(12,26,52,0.96) 0%, rgba(5,10,24,0.99) 100%)',
          }}
        >
          <div
            className="absolute inset-0 opacity-28"
            style={{
              backgroundImage:
                'linear-gradient(90deg, rgba(56,189,248,0.28) 1px, transparent 1px), linear-gradient(0deg, rgba(255,255,255,0.12) 1px, transparent 1px)',
              backgroundSize: '34px 20px',
            }}
          />
        </div>
      )}

      {/* Rising Electric Sparks */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {THUNDER_SPARKS.map((p) => (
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
            className="inline-flex items-center justify-center p-1.5 bg-[#071124]/90 hover:bg-[#112447] border border-sky-400/80 text-sky-200 cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          type="button"
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#071124]/90 hover:bg-[#112447] border border-cyan-300/80 text-sky-100 text-xs font-mono font-bold cursor-pointer transition-colors"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* =================================================================
          PHASE 1: CHARGE (BOARD // Blay Buckle Activation)
         ================================================================= */}
      {phase === 'CHARGE' && (
        <>
          <div className="relative z-20 mx-3 sm:mx-8 mt-2.5 sm:mt-4 border border-sky-400/80 bg-[#0A1630]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-sky-300">
              {isFinal ? 'ROYAL KING FORM' : 'BOARD // ACE FORM'}
            </span>
            <span className="text-white hidden sm:inline">
              {isFinal ? 'BLADE KING FORM' : 'BLAY ROUZER · ROUZE COMBO'}
            </span>
            <span className="text-yellow-300 pr-24">♠5 · ♠6 · ♠9</span>
          </div>

          <div className="relative z-20 flex-1 min-h-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center w-56 h-56 sm:w-72 sm:h-72 landscape-cutscene-ring-wrap">
              <div
                className="absolute w-56 h-56 sm:w-72 sm:h-72 rounded-full border-2 animate-ult-ring pointer-events-none landscape-cutscene-ring"
                style={{
                  borderColor: accentPrimary,
                  boxShadow: '0 0 22px rgba(56,189,248,0.6)',
                }}
              />
              <div
                className="absolute w-44 h-44 sm:w-56 sm:h-56 rounded-full border-2 border-dashed animate-ult-ring pointer-events-none landscape-cutscene-ring-inner"
                style={{
                  borderColor: accentSecondary,
                  animationDirection: 'reverse',
                  animationDuration: '0.9s',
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
                style={{ fontFamily: 'var(--font-display)', color: '#FDE047' }}
              >
                {`PLAYER 05 // ${character.name.toUpperCase()}`}
              </div>
              <div className="text-[11px] sm:text-sm font-mono font-bold text-sky-300 tracking-wider flex items-center gap-1.5">
                {isFinal && <Shield className="w-3.5 h-3.5 text-yellow-300" />}
                <span>
                  {isFinal
                    ? 'ROYAL STRAIGHT FLUSH - READY!'
                    : 'KICK · THUNDER · MACH - ROUZE!'}
                </span>
              </div>
            </div>
          </div>

          <div className="relative z-20 mx-3 sm:mx-8 mb-2.5 sm:mb-4 border border-sky-400/80 bg-[#0A1630]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-sky-300">{character.name.toUpperCase()}</span>
            <span className="text-white hidden sm:inline">BLAY BUCKLE : TURN UP</span>
            <span className="text-yellow-300">SPADE ACE</span>
          </div>
        </>
      )}

      {/* =================================================================
          PHASE 2: CUTIN (Diagonal Tokusatsu Split)
         ================================================================= */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#050A18]">
          <div className="h-11 sm:h-16 bg-black border-b border-sky-400/70 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-yellow-300 inline-flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400" />
              <span>{isFinal ? 'KING FORM!!' : 'LIGHTNING SONIC · ♠!!'}</span>
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-300" />
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#050A18]">
            {/* Upper-Left: Blade Helmet Crest & Red Compound Eyes */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#0F274A] via-[#0B1730] to-[#050A18]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-60"
                style={{
                  background:
                    'radial-gradient(circle at 26% 32%, rgba(56,189,248,0.42) 0%, rgba(250,204,21,0.18) 45%, transparent 72%)',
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

            {/* Lower-Right: Blay Buckle & Charged Kicking Leg */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#0369A1] via-[#0C2548] to-[#050A18]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-70"
                style={{
                  background:
                    'radial-gradient(circle at 75% 70%, rgba(34,211,238,0.58) 0%, rgba(14,116,144,0.35) 45%, transparent 74%)',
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

            {/* Diagonal Electric Blue-Cyan-Gold Slash Ribbon */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="relative py-2 sm:py-3.5 border-y-4 border-white shadow-[0_0_28px_rgba(56,189,248,0.9)] overflow-hidden landscape-cutscene-banner-box"
                  style={{
                    background:
                      'linear-gradient(90deg, #050A18 0%, #0369A1 28%, #38BDF8 62%, #FACC15 100%)',
                  }}
                >
                  <div className="relative flex flex-col items-center justify-center leading-none">
                    <span
                      className="text-xl sm:text-3xl md:text-4xl font-black italic tracking-wider text-white landscape-cutscene-slash-top -mb-1 sm:-mb-1.5"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '1.5px #0B1933',
                        textShadow: '3px 3px 0 #050A18',
                      }}
                    >
                      {slashTitle.top}
                    </span>
                    <span
                      className="text-2xl sm:text-4xl md:text-6xl font-black italic tracking-wide text-[#FEF08A] landscape-cutscene-slash-main"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '2px #0B1933',
                        textShadow: '4px 4px 0 #050A18',
                      }}
                    >
                      {slashTitle.main}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="h-11 sm:h-16 bg-black border-t border-sky-400/70 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isFinal ? 'KAMEN RIDER BLADE · KING FORM' : 'KAMEN RIDER BLADE · ACE FORM'}
            </span>
          </div>
        </div>
      )}

      {/* =================================================================
          PHASE 3: ACTION (9-Stage Lightning Sonic — 6 Independent Layers)
         ================================================================= */}
      {phase === 'ACTION' && (
        <>
          {/* Slim Arcade Header with 9-Stage Progress Bar */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 pr-24 sm:pr-28 bg-black/92 border-b border-sky-400/70 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={BLADE_CREST_EMBLEM}
                alt="Blade Crest"
                className="w-5 h-5 sm:w-6 sm:h-6 object-contain pixelated shrink-0"
              />
              <span
                className="text-[11px] sm:text-sm font-bold tracking-[0.14em] text-sky-300 truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {STAGE_TIMELINE[stageIdx]?.label || 'BLADE · LIGHTNING SONIC'}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-1">
              {STAGE_TIMELINE.map((item, idx) => (
                <span
                  key={item.stage}
                  className={`h-1.5 w-3 transition-colors ${
                    idx <= stageIdx
                      ? 'bg-gradient-to-r from-sky-500 via-cyan-300 to-yellow-300'
                      : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* MAIN SIDE-SCROLLING STAGE */}
          <div className="relative z-20 flex-1 min-h-0 overflow-hidden">
            {/* LAYER 5: Speed Trails (Horizontal electric blue-white lines during Mach Acceleration / Kick) */}
            {(stage === 'MACH_DASH' || stage === 'JUMP' || stage === 'LIGHTNING_KICK') && (
              <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
                {MACH_SPEED_LINES.map((line) => (
                  <div
                    key={line.id}
                    className="absolute h-[2px] sm:h-[3px]"
                    style={{
                      top: `${line.topPct}%`,
                      left: `${((line.id * 11 + fxTick * 5) % 36) - 14}%`,
                      width: `${line.widthPct}%`,
                      background: `linear-gradient(90deg, transparent 0%, ${line.color} 65%, transparent 100%)`,
                      opacity: line.id % 2 === 0 ? 0.88 : 0.55,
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
                    <div className="mt-1 px-2 py-0.5 bg-black/85 border border-sky-400/65 text-[9px] sm:text-[10px] font-mono font-bold text-sky-100 whitespace-nowrap max-w-[140px] truncate">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* LAYER 2 & LAYER 3: Rouze Card Combo — ONLY in Stage 01 before the attack begins! */}
            {!isFinal && stage === 'COMBO_ROUSE' && (
              <RouzeCardComboOverlay activeIndex={cardIndex} tick={fxTick} />
            )}

            {/* LAYER 5: Mach Afterimages behind Blade during Stage 03 Mach Acceleration */}
            {!isFinal && stage === 'MACH_DASH' && (
              <>
                <div
                  className="pointer-events-none absolute z-20 opacity-35"
                  style={{
                    left: `${heroPos.leftPct - 11}%`,
                    bottom: `${heroPos.bottomPct}%`,
                    transform: 'translateX(-50%) scale(1.02)',
                    filter: 'brightness(1.3) hue-rotate(15deg)',
                  }}
                >
                  <BladePixelPoseCanvas
                    pose="MACH_DASH"
                    className="w-[clamp(124px,33dvh,234px)] h-[clamp(124px,33dvh,234px)]"
                  />
                </div>
                <div
                  className="pointer-events-none absolute z-20 opacity-20"
                  style={{
                    left: `${heroPos.leftPct - 20}%`,
                    bottom: `${heroPos.bottomPct}%`,
                    transform: 'translateX(-50%) scale(0.98)',
                    filter: 'brightness(1.5)',
                  }}
                >
                  <BladePixelPoseCanvas
                    pose="MACH_DASH"
                    className="w-[clamp(124px,33dvh,234px)] h-[clamp(124px,33dvh,234px)]"
                  />
                </div>
              </>
            )}

            {/* LAYER 5: Concentrated Electric Blue-White Beam Trail behind Flying Rider Kick */}
            {stage === 'LIGHTNING_KICK' && (
              <div
                className="pointer-events-none absolute z-20 -translate-x-full -translate-y-1/2 -rotate-[12deg] origin-right flex flex-col gap-0.5"
                style={{
                  left: `${heroPos.leftPct + 2}%`,
                  bottom: `${heroPos.bottomPct + 14}%`,
                  width: 'clamp(130px, 28vw, 310px)',
                }}
              >
                <div
                  className="h-1.5 sm:h-2 w-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, #38BDF8 50%, #E0F2FE 100%)',
                  }}
                />
                <div
                  className="h-3 sm:h-4 w-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, #0369A1 35%, #22D3EE 72%, #FFFFFF 100%)',
                  }}
                />
                <div
                  className="h-1 sm:h-1.5 w-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, #FDE047 60%, #FFFFFF 100%)',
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
                {DUST_PUFFS.map((puff) => (
                  <span
                    key={puff.id}
                    className="absolute bg-slate-200/80 animate-ping"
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

            {/* LAYER 1: KAMEN RIDER BLADE CHARACTER LAYER (+ Independent Layer 4 Electric Overlay) */}
            <div
              className="absolute z-30 flex flex-col items-center pointer-events-none"
              style={{
                left: `${heroPos.leftPct}%`,
                bottom: `${heroPos.bottomPct}%`,
                transitionProperty: 'left, bottom, transform',
                transitionDuration: `${transitionDurationMs}ms`,
                transitionTimingFunction:
                  stage === 'LIGHTNING_KICK' || stage === 'MACH_DASH'
                    ? 'cubic-bezier(0.22, 1, 0.36, 1)'
                    : stage === 'JUMP'
                      ? 'cubic-bezier(0.16, 1, 0.3, 1)'
                      : 'ease-out',
                transform: `translateX(-50%) scale(${heroPos.scale})`,
              }}
            >
              {/* Layer 4: Independent 15 FPS Lightning Arcs around Character */}
              {!isFinal &&
                (stage === 'CHARGE' ||
                  stage === 'KICK_PREP' ||
                  stage === 'LIGHTNING_KICK' ||
                  stage === 'FINISH_POSE') && (
                  <div className="pointer-events-none absolute -inset-6 flex items-center justify-center z-10">
                    <BladeLightningLayerCanvas
                      mode={
                        stage === 'CHARGE'
                          ? 'CHARGE'
                          : stage === 'KICK_PREP'
                            ? 'KICK_PREP'
                            : stage === 'LIGHTNING_KICK'
                              ? 'LIGHTNING_KICK'
                              : 'FINISH_FADE'
                      }
                      tick={fxTick}
                    />
                  </div>
                )}

              {/* Subtle Red Compound-Eye Highlight Gleam on Finish Pose / Charge */}
              {(stage === 'CHARGE' || stage === 'FINISH_POSE') && fxTick % 4 < 2 && (
                <div
                  className="absolute top-[24%] left-[54%] w-2 h-1.5 sm:w-2.5 sm:h-2 bg-rose-100 z-20"
                  style={{ boxShadow: '0 0 8px #EF4444' }}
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
                <BladePixelPoseCanvas
                  pose={stage}
                  className="w-[clamp(124px,33dvh,234px)] h-[clamp(124px,33dvh,234px)]"
                />
              )}

              {/* Ground Contact Shadow */}
              {(stage === 'COMBO_ROUSE' ||
                stage === 'CHARGE' ||
                stage === 'MACH_DASH' ||
                stage === 'LANDING' ||
                stage === 'FINISH_POSE') && (
                <div className="w-[52%] h-2 -mt-2 bg-black/65" />
              )}
            </div>

            {/* LAYER 6: LIGHTNING IMPACT (Radial Energy Waves + Electric Bolts — NO Spade Logo!) */}
            {stage === 'IMPACT' && (
              <div
                className="pointer-events-none absolute z-40 -translate-x-1/2 translate-y-1/2 flex items-center justify-center"
                style={{ left: '78%', bottom: '31%' }}
              >
                <div className="absolute w-[clamp(140px,28vw,300px)] h-[clamp(140px,28vw,300px)] border-4 rotate-45 border-sky-400 animate-shockwave" />
                <div
                  className="absolute w-[clamp(96px,20vw,220px)] h-[clamp(96px,20vw,220px)] border-4 rotate-12 border-white animate-shockwave"
                  style={{ animationDelay: '70ms' }}
                />
                <BladeImpactLayerCanvas tick={fxTick} />
              </div>
            )}

            {/* Impact Callouts */}
            {stage === 'IMPACT' &&
              HIT_POPUPS_BLADE.map((pop) => (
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
                    className={`px-2.5 sm:px-5 py-1 sm:py-1.5 bg-gradient-to-r ${pop.bg} border-2 font-black italic text-sm sm:text-3xl text-white tracking-wider shadow-[4px_4px_0_#050A18] landscape-cutscene-pop`}
                    style={{
                      fontFamily: 'var(--font-display)',
                      borderColor: pop.border,
                      textShadow: '2px 2px 0 #050A18',
                    }}
                  >
                    {pop.text}
                  </div>
                </div>
              ))}
          </div>

          {/* Slim Arcade Footer */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 bg-black/92 border-t border-sky-400/70 flex items-center justify-center shrink-0">
            <span
              className="text-xs sm:text-lg md:text-xl font-black tracking-[0.2em] text-sky-300"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {stage === 'COMBO_ROUSE'
                ? 'KICK (♠5) + THUNDER (♠6) + MACH (♠9)'
                : stage === 'IMPACT'
                  ? 'LIGHTNING SONIC!'
                  : stage === 'FINISH_POSE'
                    ? 'UNDEAD SEALED · ♠A'
                    : `KAMEN RIDER ${character.name.toUpperCase()}`}
            </span>
          </div>
        </>
      )}

      {/* Crisp Hit-Stop Electric Blue-White Impact Flash */}
      {hitFlash && (
        <div className="pointer-events-none fixed inset-0 z-[85] bg-sky-100/80" />
      )}
    </div>
  );
};
