import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Shield, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  HIBIKI_FINISHER_SPRITES,
  HibikiFinisherPose,
} from '../data/hibikiFinisherSprites';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  RiderCinemaPanelCanvas,
  UltimateTargetEnemy,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

type CutscenePhase = 'CHARGE' | 'CUTIN' | 'ACTION';

const HIBIKI_CREST_EMBLEM = '/assets/emblems/06_hibiki.png';

// Total duration: 7000ms (strictly inside 6–8s spec)
// CHARGE (0–700) + CUTIN (700–1680) + ACTION (1680–7000 = 5320ms)
const PHASE_CUTIN_MS = 700;
const PHASE_ACTION_MS = 1680;
export const HIBIKI_ULTIMATE_DURATION_MS = 7000;

// 8-stage series-accurate Ongekida: Kaenrenda no Kata (音撃打・火炎連打の型)
const STAGE_TIMELINE: Array<{
  stage: HibikiFinisherPose;
  label: string;
  offsetMs: number;
}> = [
  { stage: 'ACTIVATION', label: '01 · ONGEKI ACTIVATION', offsetMs: 0 },
  { stage: 'DEPLOY', label: '02 · KAENDUTSUMI DEPLOY', offsetMs: 660 },
  { stage: 'ATTACH', label: '03 · TARGET ATTACHMENT', offsetMs: 1340 },
  { stage: 'FIRST_STRIKE', label: '04 · FIRST STRIKE', offsetMs: 2000 },
  { stage: 'KAENRENDA', label: '05 · KAENRENDA 連打', offsetMs: 2460 },
  { stage: 'SOUND_CHARGE', label: '06 · SOUND ACCUMULATION', offsetMs: 3420 },
  { stage: 'FINAL_BURST', label: '07 · FINAL ONGEKI BURST', offsetMs: 4000 },
  { stage: 'FINISH_POSE', label: '08 · ONI FINISH POSE', offsetMs: 4740 },
];

export function getHibikiUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(HIBIKI_ULTIMATE_DURATION_MS * scale);
}

// Deterministic pixel ember/sound sparks (Deep Red, Crimson, Purple, Orange, Warm Gold)
const ONI_SPARKS = Array.from({ length: 20 }, (_, idx) => ({
  id: idx,
  leftPct: ((idx * 21 + 8) % 88) + 6,
  delayMs: (idx * 85) % 900,
  sizePx: idx % 3 === 0 ? 6 : 4,
  color:
    idx % 5 === 0
      ? '#FDE047'
      : idx % 4 === 0
        ? '#C084FC'
        : idx % 2 === 0
          ? '#F97316'
          : '#DC2626',
}));

const HIT_POPUPS_HIBIKI = [
  {
    id: 'h-hit-1',
    text: 'DO-DON!!',
    top: '18%',
    left: '46%',
    delay: 0,
    bg: 'from-red-800 via-rose-600 to-orange-500',
    border: '#FDE047',
  },
  {
    id: 'h-hit-2',
    text: '火炎連打!',
    top: '39%',
    left: '40%',
    delay: 110,
    bg: 'from-purple-900 via-red-700 to-amber-500',
    border: '#FFFFFF',
  },
  {
    id: 'h-hit-3',
    text: 'ONGEKIDA!',
    top: '61%',
    left: '48%',
    delay: 200,
    bg: 'from-zinc-950 via-red-700 to-orange-500',
    border: '#FDE047',
  },
];

// Position & scale per stage (fixed side-scrolling plane, crisp proportions)
function getHeroTransform(stage: HibikiFinisherPose): {
  leftPct: number;
  bottomPct: number;
  scale: number;
} {
  switch (stage) {
    case 'ACTIVATION':
      return { leftPct: 22, bottomPct: 16, scale: 1.06 };
    case 'DEPLOY':
      return { leftPct: 24, bottomPct: 16, scale: 1.05 };
    case 'ATTACH':
      return { leftPct: 28, bottomPct: 16, scale: 1.06 };
    case 'FIRST_STRIKE':
      return { leftPct: 50, bottomPct: 16, scale: 1.08 };
    case 'KAENRENDA':
      return { leftPct: 53, bottomPct: 16, scale: 1.1 };
    case 'SOUND_CHARGE':
      return { leftPct: 54, bottomPct: 16, scale: 1.12 };
    case 'FINAL_BURST':
      return { leftPct: 48, bottomPct: 16, scale: 1.1 };
    case 'FINISH_POSE':
      return { leftPct: 26, bottomPct: 16, scale: 1.07 };
  }
}

// Offscreen nearest-neighbor canvas cache for Hibiki poses
const hibikiPoseCanvasCache = new Map<HibikiFinisherPose, HTMLCanvasElement>();

function getHibikiPoseCanvas(pose: HibikiFinisherPose): HTMLCanvasElement {
  const cached = hibikiPoseCanvasCache.get(pose);
  if (cached) return cached;
  const sprite = HIBIKI_FINISHER_SPRITES[pose];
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
  hibikiPoseCanvasCache.set(pose, canvas);
  return canvas;
}

/**
 * Layer 1: Kamen Rider Hibiki Character Layer (64px-height uniform pixel grid)
 */
const HibikiPixelPoseCanvas: React.FC<{
  pose: HibikiFinisherPose;
  className?: string;
}> = ({ pose, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sprite = HIBIKI_FINISHER_SPRITES[pose];
  const drawSize = 186;
  const unitScale = (drawSize * 0.84) / 64;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const src = getHibikiPoseCanvas(pose);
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

/**
 * Layer 4: Authentic Ongekiko / Kaendutsumi Drum (Mitsudomoe Red/Gold/Dark-Blue Taiko Disc)
 * NEVER placed on the ground — detaches from belt, expands, and mounts directly onto the OPPONENT!
 */
const OngekikoDrumSprite: React.FC<{
  size: number;
  pulse: boolean;
}> = ({ size, pulse }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    shapeRendering="crispEdges"
    className={`pixelated transition-transform duration-75 ${pulse ? 'scale-110' : 'scale-100'}`}
  >
    {/* Outer crimson metallic rim */}
    <rect x="6" y="1" width="12" height="22" fill="#7F1D1D" />
    <rect x="4" y="3" width="16" height="18" fill="#7F1D1D" />
    <rect x="2" y="6" width="20" height="12" fill="#7F1D1D" />
    <rect x="1" y="8" width="22" height="8" fill="#991B1B" />

    {/* Inner bright crimson-orange rim */}
    <rect x="6" y="2" width="12" height="20" fill="#DC2626" />
    <rect x="4" y="4" width="16" height="16" fill="#DC2626" />
    <rect x="2" y="7" width="20" height="10" fill="#EF4444" />

    {/* Drum face (obsidian dark navy/black) */}
    <rect x="7" y="4" width="10" height="16" fill="#0F0B1A" />
    <rect x="5" y="6" width="14" height="12" fill="#0F0B1A" />
    <rect x="4" y="8" width="16" height="8" fill="#0F0B1A" />

    {/* Golden Mitsudomoe triple-comma swirl emblem */}
    <rect x="10" y="5" width="4" height="3" fill={pulse ? '#FFFFFF' : '#FACC15'} />
    <rect x="11" y="8" width="2" height="2" fill="#F97316" />
    <rect x="6" y="12" width="3" height="4" fill={pulse ? '#FFFFFF' : '#FACC15'} />
    <rect x="9" y="13" width="2" height="2" fill="#F97316" />
    <rect x="15" y="12" width="3" height="4" fill={pulse ? '#FFFFFF' : '#FACC15'} />
    <rect x="13" y="13" width="2" height="2" fill="#F97316" />
    <rect x="10" y="10" width="4" height="4" fill="#FDE047" />
    <rect x="11" y="11" width="2" height="2" fill="#7F1D1D" />

    {/* Silver rivets around perimeter */}
    <rect x="11" y="1" width="2" height="1" fill="#E2E8F0" />
    <rect x="11" y="22" width="2" height="1" fill="#E2E8F0" />
    <rect x="1" y="11" width="1" height="2" fill="#E2E8F0" />
    <rect x="22" y="11" width="1" height="2" fill="#E2E8F0" />
  </svg>
);

/**
 * Layer 2 (Left Ongekibou Rekka) & Layer 3 (Right Ongekibou Rekka)
 * Independent alternating rapid drumming arms striking the drum mounted on the opponent!
 */
const RekkaDrumstickArc: React.FC<{
  side: 'LEFT' | 'RIGHT';
  active: boolean;
  tick: number;
}> = ({ side, active, tick }) => {
  const isLeft = side === 'LEFT';
  const angleDeg = active
    ? isLeft
      ? -12 + (tick % 2) * 8
      : 16 - (tick % 2) * 8
    : isLeft
      ? -58
      : -46;
  const offsetY = isLeft ? '-18%' : '12%';

  return (
    <div
      className="pointer-events-none absolute z-[36] origin-left transition-transform duration-75"
      style={{
        left: '58%',
        bottom: isLeft ? '37%' : '32%',
        transform: `translateY(${offsetY}) rotate(${angleDeg}deg)`,
        opacity: active ? 1 : 0.72,
      }}
    >
      {/* Stick handle (crimson/dark) + flaming Oni striker tip (Layer 5 integrated strictly at tip!) */}
      <div className="relative flex items-center">
        <div className="w-[clamp(56px,11vw,116px)] h-2 sm:h-2.5 bg-[#7F1D1D] border border-black" />
        <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 -ml-1 bg-[#F97316] border border-[#FDE047] flex items-center justify-center">
          <div className="w-1.5 h-1.5 bg-white" />
        </div>
        {active && (
          <div
            className="w-4 h-4 sm:w-6 sm:h-6 -ml-1.5 bg-amber-300/90 rotate-45"
            style={{ boxShadow: '0 0 10px #F97316' }}
          />
        )}
      </div>
    </div>
  );
};

/**
 * Layer 6 (Sound Wave Effects) + Layer 7 (Oni Energy Effects — Iconic Pixel Horned Oni Symbol!)
 * + Layer 8 (Impact Effects)
 */
const OniBurstCanvas: React.FC<{
  mode: 'SOUND_RING' | 'FINAL_BURST';
  tick: number;
}> = ({ mode, tick }) => {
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

    // Layer 6: Expanding concentric circular sound wave ripples (Crimson, Purple, Gold)
    const radii =
      mode === 'FINAL_BURST'
        ? [38 + pulse * 86, 22 + pulse * 62, 64 + ((pulse + 0.5) % 1) * 72]
        : [28 + pulse * 58, 14 + ((pulse + 0.45) % 1) * 48];
    const colors = ['#FDE047', '#F97316', '#C084FC'];
    radii.forEach((r, idx) => {
      ctx.strokeStyle = colors[idx % colors.length];
      ctx.lineWidth = mode === 'FINAL_BURST' ? 5 : 3;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.round(r), 0, Math.PI * 2);
      ctx.stroke();
    });

    if (mode !== 'FINAL_BURST') return;

    // Layer 7: Iconic Crisp Pixel Horned Oni Symbol (16×16 grid scaled cleanly at center!)
    const px = 9;
    const ox = Math.round(cx - 8 * px);
    const oy = Math.round(cy - 8 * px);
    const oniPattern: string[] = [
      '..WW........WW..',
      '..WW........WW..',
      '...WR..GG..RW...',
      '...RRRRRRRRRR...',
      '..RRPPGGGGPPRR..',
      '.RRPPPPPPPPPPPR.',
      '.RPPYYPPPPYYPPR.',
      '.RPPWWPPPPWWPPR.',
      '.RRPPPPPPPPPPPR.',
      '..RRPPRRRRPPPR..',
      '..RRWPRRRRPPWR..',
      '...RWWOOOOOWR...',
      '...RRRRRRRRRR...',
      '....RRR..RRR....',
      '.....RR..RR.....',
      '................',
    ];
    const colorMap: Record<string, string> = {
      W: '#FFFFFF',
      G: '#FDE047',
      Y: '#FACC15',
      O: '#F97316',
      R: '#DC2626',
      P: '#6D28D9',
    };
    const bounce = tick % 2 === 0 ? 0 : -4;
    for (let r = 0; r < oniPattern.length; r++) {
      for (let c = 0; c < oniPattern[r].length; c++) {
        const ch = oniPattern[r][c];
        if (ch !== '.') {
          ctx.fillStyle = colorMap[ch] || '#FFFFFF';
          ctx.fillRect(ox + c * px, oy + r * px + bounce, px, px);
        }
      }
    }
  }, [mode, tick]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className={`pointer-events-none pixelated ${
        mode === 'FINAL_BURST'
          ? 'w-[clamp(200px,38vw,360px)] h-auto'
          : 'w-[clamp(140px,24vw,240px)] h-auto'
      }`}
    />
  );
};

export const HibikiUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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
  const [stage, setStage] = useState<HibikiFinisherPose>('ACTIVATION');
  const [activeStick, setActiveStick] = useState<'LEFT' | 'RIGHT' | 'BOTH'>('RIGHT');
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
  const accentPrimary = isFinal ? '#FACC15' : '#DC2626';
  const accentSecondary = isFinal ? '#EF4444' : '#A855F7';

  const resolvedTargets: UltimateTargetEnemy[] = useMemo(
    () =>
      targetEnemies && targetEnemies.length > 0
        ? targetEnemies.slice(0, 3)
        : [FALLBACK_CUTSCENE_ENEMY],
    [targetEnemies]
  );

  const slashTitle = useMemo(() => {
    const raw = isFinal
      ? (skillName || 'KISHIN KAKUSEI').trim().toUpperCase()
      : 'ONGEKIDA: KAENRENDA!';
    const withBang = raw.endsWith('!') ? raw : `${raw}!`;
    const words = withBang.split(/\s+/);
    if (words.length >= 2) {
      return {
        top: words.slice(0, -1).join(' '),
        main: words[words.length - 1],
      };
    }
    return { top: 'ONGEKIDA', main: withBang };
  }, [isFinal, skillName]);

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  // Pre-warm all 8 Hibiki pose canvases
  useEffect(() => {
    if (!isFinal) {
      STAGE_TIMELINE.forEach(({ stage: pose }) => {
        getHibikiPoseCanvas(pose);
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

  // Main 8-stage Ongekida: Kaenrenda no Kata timeline (7.0s total)
  useEffect(() => {
    completedRef.current = false;
    setPhase('CHARGE');
    setStage('ACTIVATION');
    setActiveStick('RIGHT');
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

    // Phase 3: ACTION (8-stage Ongekida: Kaenrenda no Kata)
    schedule(PHASE_ACTION_MS, () => {
      setPhase('ACTION');
      setStage('ACTIVATION');
      playCue(() => soundFx.buff('ultimate'));
    });

    // Stage 02: KAENDUTSUMI DEPLOY (detach from belt & expand)
    schedule(PHASE_ACTION_MS + 660, () => {
      setStage('DEPLOY');
      playCue(() => soundFx.skill());
    });

    // Stage 03: TARGET ATTACHMENT (Ongekiko attaches onto opponent!)
    schedule(PHASE_ACTION_MS + 1340, () => {
      setStage('ATTACH');
      playCue(() => soundFx.tap());
    });

    // Stage 04: FIRST STRIKE
    schedule(PHASE_ACTION_MS + 2000, () => {
      setStage('FIRST_STRIKE');
      setActiveStick('RIGHT');
      setShaking(true);
      playCue(() => soundFx.hit());
      schedule(90, () => setShaking(false));
    });

    // Stage 05: KAENRENDA (rapid alternating left/right drumming sequence!)
    schedule(PHASE_ACTION_MS + 2460, () => {
      setStage('KAENRENDA');
      setActiveStick('LEFT');
      playCue(() => soundFx.hit());
    });
    const beatOffsets = [2620, 2780, 2940, 3100, 3260];
    beatOffsets.forEach((ms, idx) => {
      schedule(PHASE_ACTION_MS + ms, () => {
        setActiveStick(idx % 2 === 0 ? 'RIGHT' : 'LEFT');
        playCue(() => soundFx.tap());
      });
    });

    // Stage 06: SOUND ENERGY ACCUMULATION (double-stick slam)
    schedule(PHASE_ACTION_MS + 3420, () => {
      setStage('SOUND_CHARGE');
      setActiveStick('BOTH');
      setShaking(true);
      playCue(() => soundFx.hit());
      schedule(130, () => setShaking(false));
    });

    // Stage 07: FINAL ONGEKI BURST (Oni-shaped energy symbol + sound shockwave!)
    schedule(PHASE_ACTION_MS + 4000, () => {
      setStage('FINAL_BURST');
      setActiveStick('BOTH');
      setHitStop(true);
      setHitFlash(true);
      setShaking(true);
      playCue(() => soundFx.explosion());
      timers.push(window.setTimeout(() => setHitFlash(false), 120));
      timers.push(window.setTimeout(() => setHitStop(false), 170));
      timers.push(window.setTimeout(() => setShaking(false), 320));
    });

    // Stage 08: ONI FINISH POSE
    schedule(PHASE_ACTION_MS + 4740, () => {
      setStage('FINISH_POSE');
    });

    schedule(HIBIKI_ULTIMATE_DURATION_MS, () => {
      finishOnce();
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [allowAudio, scale]);

  const heroPos = getHeroTransform(stage);
  const stageIdx = STAGE_TIMELINE.findIndex((s) => s.stage === stage);
  const isDrumming =
    stage === 'FIRST_STRIKE' ||
    stage === 'KAENRENDA' ||
    stage === 'SOUND_CHARGE';
  const enemyStruck = isDrumming || stage === 'FINAL_BURST';
  const enemyDefeated = stage === 'FINISH_POSE';

  // Ongekiko / Kaendutsumi drum travel: belt (24%, 29%) -> opponent chest (76%, 35%)
  const showDrum =
    !isFinal &&
    (stage === 'DEPLOY' ||
      stage === 'ATTACH' ||
      stage === 'FIRST_STRIKE' ||
      stage === 'KAENRENDA' ||
      stage === 'SOUND_CHARGE');
  const drumOnOpponent =
    stage === 'ATTACH' ||
    stage === 'FIRST_STRIKE' ||
    stage === 'KAENRENDA' ||
    stage === 'SOUND_CHARGE';
  const drumLeftPct = drumOnOpponent ? 79 : 26;
  const drumBottomPct = drumOnOpponent ? 33 : 27;
  const drumSizePx = stage === 'DEPLOY' ? 42 : stage === 'SOUND_CHARGE' ? 84 : 74;

  const transitionDurationMs = hitStop
    ? 40
    : stage === 'FIRST_STRIKE'
      ? Math.round(280 * scale)
      : stage === 'FINAL_BURST'
        ? Math.round(80 * scale)
        : 220;

  // Armed Hibiki fallback
  const finalFormAnim =
    stage === 'ACTIVATION' || stage === 'DEPLOY' || stage === 'ATTACH'
      ? 'SKILL'
      : stage === 'FIRST_STRIKE' || stage === 'KAENRENDA'
        ? 'SLASH'
        : stage === 'SOUND_CHARGE' || stage === 'FINAL_BURST'
          ? 'FINISHER'
          : 'VICTORY';

  return (
    <div
      role="dialog"
      aria-label={`${character.title} Ongekida Kaenrenda Ultimate`}
      className={`fixed inset-0 z-[80] flex flex-col justify-between overflow-hidden bg-[#0D0718] select-none ${
        shaking ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Deep Indigo-Purple-Crimson Oni Forest Night Backdrop */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 52% 58%, rgba(124,58,237,0.28) 0%, rgba(127,29,29,0.28) 38%, rgba(13,7,24,0.99) 82%)',
        }}
      />

      {/* Crisp Pixel Scanline Overlay */}
      <div
        className="absolute inset-0 pointer-events-none opacity-22"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(249,115,22,0.08) 0px, rgba(249,115,22,0.08) 2px, transparent 2px, transparent 6px)',
        }}
      />

      {/* Subtle Oni Crest Watermark */}
      {phase !== 'CUTIN' && (
        <img
          src={HIBIKI_CREST_EMBLEM}
          alt=""
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[clamp(140px,28vw,290px)] h-auto pixelated transition-opacity duration-300 ${
            phase === 'CHARGE' || stage === 'ACTIVATION' ? 'opacity-20' : 'opacity-8'
          }`}
        />
      )}

      {/* Ground Plane */}
      {phase !== 'CUTIN' && (
        <div
          className="absolute left-0 right-0 bottom-0 h-[21%] pointer-events-none border-t-2 border-red-600/75"
          style={{
            background:
              'linear-gradient(180deg, rgba(38,16,32,0.96) 0%, rgba(11,6,20,0.99) 100%)',
          }}
        >
          <div
            className="absolute inset-0 opacity-24"
            style={{
              backgroundImage:
                'linear-gradient(90deg, rgba(168,85,247,0.26) 1px, transparent 1px), linear-gradient(0deg, rgba(249,115,22,0.16) 1px, transparent 1px)',
              backgroundSize: '34px 20px',
            }}
          />
        </div>
      )}

      {/* Rising Ember & Sound Sparks */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {ONI_SPARKS.map((p) => (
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
            className="inline-flex items-center justify-center p-1.5 bg-[#120A22]/90 hover:bg-[#23143F] border border-red-500/80 text-amber-200 cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          type="button"
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#120A22]/90 hover:bg-[#23143F] border border-amber-400/80 text-amber-100 text-xs font-mono font-bold cursor-pointer transition-colors"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* =================================================================
          PHASE 1: CHARGE (TAKESHI // Oni Transformation)
         ================================================================= */}
      {phase === 'CHARGE' && (
        <>
          <div className="relative z-20 mx-3 sm:mx-8 mt-2.5 sm:mt-4 border border-red-500/80 bg-[#1B0C20]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-orange-400">
              {isFinal ? 'ARMED HIBIKI' : 'TAKESHI // ONI FORM'}
            </span>
            <span className="text-white hidden sm:inline">
              {isFinal ? 'ARMED SABER' : '音撃打・火炎連打の型'}
            </span>
            <span className="text-purple-300 pr-24">ONGEKIKO READY</span>
          </div>

          <div className="relative z-20 flex-1 min-h-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center w-56 h-56 sm:w-72 sm:h-72 landscape-cutscene-ring-wrap">
              <div
                className="absolute w-56 h-56 sm:w-72 sm:h-72 rounded-full border-2 animate-ult-ring pointer-events-none landscape-cutscene-ring"
                style={{
                  borderColor: accentPrimary,
                  boxShadow: '0 0 22px rgba(220,38,38,0.6)',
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
                style={{ fontFamily: 'var(--font-display)', color: '#FDE047' }}
              >
                {`PLAYER 06 // ${character.name.toUpperCase()}`}
              </div>
              <div className="text-[11px] sm:text-sm font-mono font-bold text-orange-300 tracking-wider flex items-center gap-1.5">
                {isFinal && <Shield className="w-3.5 h-3.5 text-yellow-300" />}
                <span>ONGEKIBOU REKKA &amp; KAENDUTSUMI READY!</span>
              </div>
            </div>
          </div>

          <div className="relative z-20 mx-3 sm:mx-8 mb-2.5 sm:mb-4 border border-red-500/80 bg-[#1B0C20]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-orange-400">{character.name.toUpperCase()}</span>
            <span className="text-white hidden sm:inline">ONSA ONKAKU : RESONATING</span>
            <span className="text-purple-300">響鬼 · ONI</span>
          </div>
        </>
      )}

      {/* =================================================================
          PHASE 2: CUTIN (Diagonal Deep Purple / Crimson Split)
         ================================================================= */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#0D0718]">
          <div className="h-11 sm:h-16 bg-black border-b border-red-500/70 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-amber-300 inline-flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-red-500" />
              <span>{isFinal ? 'ARMED HIBIKI!!' : 'ONGEKIDA · 音撃打!!'}</span>
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400" />
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#0D0718]">
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#3B0764] via-[#1E1B4B] to-[#0D0718]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-60"
                style={{
                  background:
                    'radial-gradient(circle at 26% 32%, rgba(220,38,38,0.42) 0%, rgba(168,85,247,0.3) 45%, transparent 72%)',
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

            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#7F1D1D] via-[#4C1D95] to-[#0D0718]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-70"
                style={{
                  background:
                    'radial-gradient(circle at 75% 70%, rgba(249,115,22,0.58) 0%, rgba(185,28,28,0.38) 45%, transparent 74%)',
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

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="relative py-2 sm:py-3.5 border-y-4 border-amber-200 shadow-[0_0_28px_rgba(249,115,22,0.9)] overflow-hidden landscape-cutscene-banner-box"
                  style={{
                    background:
                      'linear-gradient(90deg, #0D0718 0%, #581C87 28%, #DC2626 62%, #F97316 100%)',
                  }}
                >
                  <div className="relative flex flex-col items-center justify-center leading-none">
                    <span
                      className="text-xl sm:text-3xl md:text-4xl font-black italic tracking-wider text-white landscape-cutscene-slash-top -mb-1 sm:-mb-1.5"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '1.5px #2E1065',
                        textShadow: '3px 3px 0 #0D0718',
                      }}
                    >
                      {slashTitle.top}
                    </span>
                    <span
                      className="text-2xl sm:text-4xl md:text-6xl font-black italic tracking-wide text-[#FDE047] landscape-cutscene-slash-main"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '2px #2E1065',
                        textShadow: '4px 4px 0 #0D0718',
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
              {isFinal ? 'KAMEN RIDER HIBIKI · ARMED' : 'KAMEN RIDER HIBIKI · ONI FORM'}
            </span>
          </div>
        </div>
      )}

      {/* =================================================================
          PHASE 3: ACTION (8-Stage Ongekida: Kaenrenda — 8 Independent Layers)
         ================================================================= */}
      {phase === 'ACTION' && (
        <>
          {/* Slim Arcade Header with 8-Stage Progress Bar */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 pr-24 sm:pr-28 bg-black/92 border-b border-red-500/65 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={HIBIKI_CREST_EMBLEM}
                alt="Hibiki Crest"
                className="w-5 h-5 sm:w-6 sm:h-6 object-contain pixelated shrink-0"
              />
              <span
                className="text-[11px] sm:text-sm font-bold tracking-[0.14em] text-amber-300 truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {STAGE_TIMELINE[stageIdx]?.label || 'ONGEKIDA · KAENRENDA'}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-1">
              {STAGE_TIMELINE.map((item, idx) => (
                <span
                  key={item.stage}
                  className={`h-1.5 w-3.5 transition-colors ${
                    idx <= stageIdx
                      ? 'bg-gradient-to-r from-purple-500 via-red-600 to-amber-300'
                      : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* MAIN SIDE-SCROLLING STAGE */}
          <div className="relative z-20 flex-1 min-h-0 overflow-hidden">
            {/* Target Enemy(ies) */}
            <div
              className="absolute z-20 flex items-end justify-center gap-2 sm:gap-4 transition-all duration-150"
              style={{
                right: enemyStruck ? '10%' : '12%',
                bottom: '18%',
                opacity: enemyDefeated ? 0 : 1,
                transform: enemyStruck
                  ? `translateX(${fxTick % 2 === 0 ? 10 : 4}px)`
                  : 'translateX(0)',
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
                    <div className="mt-1 px-2 py-0.5 bg-black/85 border border-red-500/65 text-[9px] sm:text-[10px] font-mono font-bold text-amber-100 whitespace-nowrap max-w-[140px] truncate">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* LAYER 4: ONGEKIKO / KAENDUTSUMI DRUM
                Detaches from Hibiki's belt (Stage 02), flies onto & mounts directly ON THE OPPONENT (Stages 03–06)! */}
            {showDrum && (
              <div
                className="pointer-events-none absolute z-[34] -translate-x-1/2 translate-y-1/2 transition-all duration-300 ease-out"
                style={{
                  left: `${drumLeftPct}%`,
                  bottom: `${drumBottomPct}%`,
                }}
              >
                <OngekikoDrumSprite
                  size={drumSizePx}
                  pulse={isDrumming && fxTick % 2 === 0}
                />
              </div>
            )}

            {/* LAYER 6: Expanding Circular Sound Wave Ripples on Opponent Drum during Drumming */}
            {isDrumming && (
              <div
                className="pointer-events-none absolute z-[35] -translate-x-1/2 translate-y-1/2"
                style={{ left: '79%', bottom: '33%' }}
              >
                <OniBurstCanvas mode="SOUND_RING" tick={fxTick} />
              </div>
            )}

            {/* LAYER 2 (Left Stick) & LAYER 3 (Right Stick): Independent alternating Ongekibou Rekka drumming strikes! */}
            {!isFinal && isDrumming && (
              <>
                <RekkaDrumstickArc
                  side="LEFT"
                  active={activeStick === 'LEFT' || activeStick === 'BOTH'}
                  tick={fxTick}
                />
                <RekkaDrumstickArc
                  side="RIGHT"
                  active={activeStick === 'RIGHT' || activeStick === 'BOTH'}
                  tick={fxTick}
                />
              </>
            )}

            {/* LAYER 1: KAMEN RIDER HIBIKI CHARACTER LAYER */}
            <div
              className="absolute z-30 flex flex-col items-center pointer-events-none"
              style={{
                left: `${heroPos.leftPct}%`,
                bottom: `${heroPos.bottomPct}%`,
                transitionProperty: 'left, bottom, transform',
                transitionDuration: `${transitionDurationMs}ms`,
                transitionTimingFunction: 'ease-out',
                transform: `translateX(-50%) scale(${heroPos.scale})`,
              }}
            >
              {/* Subtle Purple/Silver Oni Helmet Glint on Activation / Finish Pose */}
              {(stage === 'ACTIVATION' || stage === 'FINISH_POSE') && fxTick % 4 < 2 && (
                <div
                  className="absolute top-[22%] left-[52%] w-2 h-1.5 sm:w-2.5 sm:h-2 bg-purple-200 z-10"
                  style={{ boxShadow: '0 0 8px #C084FC' }}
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
                <HibikiPixelPoseCanvas
                  pose={stage}
                  className="w-[clamp(124px,33dvh,234px)] h-[clamp(124px,33dvh,234px)]"
                />
              )}

              {/* Ground Contact Shadow */}
              <div className="w-[54%] h-2 -mt-2 bg-black/65" />
            </div>

            {/* LAYER 7 (Giant Oni-Shaped Energy Symbol) + LAYER 6 (Sound Waves) + LAYER 8 (Impact Burst) */}
            {stage === 'FINAL_BURST' && (
              <div
                className="pointer-events-none absolute z-40 -translate-x-1/2 translate-y-1/2 flex items-center justify-center"
                style={{ left: '78%', bottom: '33%' }}
              >
                <div className="absolute w-[clamp(146px,28vw,310px)] h-[clamp(146px,28vw,310px)] border-4 rotate-45 border-orange-500 animate-shockwave" />
                <div
                  className="absolute w-[clamp(100px,20vw,220px)] h-[clamp(100px,20vw,220px)] border-4 rotate-12 border-amber-300 animate-shockwave"
                  style={{ animationDelay: '75ms' }}
                />
                <OniBurstCanvas mode="FINAL_BURST" tick={fxTick} />
              </div>
            )}

            {/* Impact Callouts */}
            {stage === 'FINAL_BURST' &&
              HIT_POPUPS_HIBIKI.map((pop) => (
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
                    className={`px-2.5 sm:px-5 py-1 sm:py-1.5 bg-gradient-to-r ${pop.bg} border-2 font-black italic text-base sm:text-3xl text-white tracking-wider shadow-[4px_4px_0_#0D0718] landscape-cutscene-pop`}
                    style={{
                      fontFamily: 'var(--font-display)',
                      borderColor: pop.border,
                      textShadow: '2px 2px 0 #0D0718',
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
              className="text-xs sm:text-lg md:text-xl font-black tracking-[0.2em] text-amber-300"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {stage === 'DEPLOY' || stage === 'ATTACH'
                ? 'ONGEKIKO · KAENDUTSUMI SET!'
                : stage === 'KAENRENDA'
                  ? 'DO-DON · 火炎連打!!'
                  : stage === 'FINAL_BURST'
                    ? '音撃打・火炎連打の型!'
                    : stage === 'FINISH_POSE'
                      ? 'SHU! · ONI VICTORY'
                      : `KAMEN RIDER ${character.name.toUpperCase()}`}
            </span>
          </div>
        </>
      )}

      {/* Crisp Hit-Stop Crimson-Gold Impact Flash */}
      {hitFlash && (
        <div className="pointer-events-none fixed inset-0 z-[85] bg-amber-100/80" />
      )}
    </div>
  );
};
