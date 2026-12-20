import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Shield, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  RYUKI_FINISHER_SPRITES,
  RyukiFinisherPose,
} from '../data/ryukiFinisherSprites';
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
type RyukiStage = RyukiFinisherPose;

const RYUKI_CREST_EMBLEM = '/assets/emblems/03_ryuki.png';

// Total cutscene duration (ms) at 1x speed: ~7.0s (within 6-8s spec)
// CHARGE (0-820ms) + CUTIN (820-1900ms) + ACTION (1900-7000ms)
const PHASE_CUTIN_MS = 820;
const PHASE_ACTION_MS = 1900;
const ACTION_DURATION_MS = 5100;
export const RYUKI_ULTIMATE_DURATION_MS = PHASE_ACTION_MS + ACTION_DURATION_MS; // 7000ms

interface StageKeyframe {
  stage: RyukiStage;
  startMs: number;
  endMs: number;
  label: string;
}

const STAGE_TIMELINE: StageKeyframe[] = [
  { stage: 'CARD_VENT', startMs: 0, endMs: 480, label: 'CARD VENT' },
  { stage: 'DRAGON_CALL', startMs: 480, endMs: 1020, label: 'DRAGON CALL' },
  { stage: 'JUMP_PREP', startMs: 1020, endMs: 1450, label: 'JUMP PREP' },
  { stage: 'TAKEOFF', startMs: 1450, endMs: 1920, label: 'TAKEOFF' },
  { stage: 'MIDAIR_SPIN', startMs: 1920, endMs: 2480, label: 'MID-AIR SPIN' },
  { stage: 'FLYING_KICK', startMs: 2480, endMs: 2980, label: 'FLYING KICK' },
  { stage: 'DRAGON_BOOST', startMs: 2980, endMs: 3460, label: 'DRAGON BOOST' },
  { stage: 'IMPACT', startMs: 3460, endMs: 4060, label: 'IMPACT' },
  { stage: 'LANDING', startMs: 4060, endMs: 4540, label: 'LANDING' },
  { stage: 'FINISH', startMs: 4540, endMs: ACTION_DURATION_MS, label: 'FINISH POSE' },
];

export function getRyukiUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(RYUKI_ULTIMATE_DURATION_MS * scale);
}

const HIT_POPUPS_RYUKI = [
  {
    id: 'r-hit-1',
    text: 'HIT!',
    top: '22%',
    left: '56%',
    delay: 0,
    bg: 'from-red-600 to-orange-500',
    border: '#FDE047',
  },
  {
    id: 'r-hit-2',
    text: 'CRITICAL!',
    top: '38%',
    left: '44%',
    delay: 85,
    bg: 'from-amber-400 via-orange-500 to-red-600',
    border: '#FFFFFF',
  },
  {
    id: 'r-hit-3',
    text: 'FINAL VENT!',
    top: '56%',
    left: '58%',
    delay: 165,
    bg: 'from-zinc-900 via-red-700 to-amber-500',
    border: '#FEF08A',
  },
];

// Deterministic pixel coordinate helper & easing functions
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}
function easeInCubic(t: number): number {
  const u = clamp01(t);
  return u * u * u;
}
function easeInOutQuad(t: number): number {
  const u = clamp01(t);
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
}
function easeOutBack(t: number): number {
  const u = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

// Offscreen nearest-neighbor sprite cache for zero-flicker 60 FPS playback
const ryukiPoseCanvasCache = new Map<RyukiStage, HTMLCanvasElement>();

function getRyukiPoseCanvas(pose: RyukiStage): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = ryukiPoseCanvasCache.get(pose);
  if (cached) return cached;
  const frame = RYUKI_FINISHER_SPRITES[pose];
  if (!frame) return null;
  const canvas = document.createElement('canvas');
  canvas.width = frame.width;
  canvas.height = frame.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < frame.height; y++) {
    const row = frame.matrix[y];
    if (!row) continue;
    for (let x = 0; x < frame.width; x++) {
      const hex = row[x];
      if (!hex) continue;
      ctx.fillStyle = hex;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ryukiPoseCanvasCache.set(pose, canvas);
  return canvas;
}

function getStageAtTime(actionMs: number): StageKeyframe {
  for (let i = STAGE_TIMELINE.length - 1; i >= 0; i--) {
    if (actionMs >= STAGE_TIMELINE[i].startMs) return STAGE_TIMELINE[i];
  }
  return STAGE_TIMELINE[0];
}

// Smooth, continuous 10-stage motion path (in normalized stage % coordinates)
// Guarantees NO teleporting between stages, genuine anticipation & follow-through
function sampleRyukiKinematics(actionMs: number): {
  xPct: number;
  yPct: number; // bottom offset % (16 = standing on arena floor)
  scaleX: number;
  scaleY: number;
  tiltDeg: number;
  pose: RyukiStage;
  isHitStop: boolean;
} {
  const t = clamp01(actionMs / ACTION_DURATION_MS);
  void t;

  // 01. CARD_VENT (0-480ms): Grounded, subtle ready pulse
  if (actionMs < 480) {
    const p = actionMs / 480;
    const pulse = Math.sin(p * Math.PI);
    return {
      xPct: 21,
      yPct: 16,
      scaleX: 1 + pulse * 0.03,
      scaleY: 1 - pulse * 0.02,
      tiltDeg: 0,
      pose: 'CARD_VENT',
      isHitStop: false,
    };
  }
  // 02. DRAGON_CALL (480-1020ms): Shifts slightly forward as portal opens
  if (actionMs < 1020) {
    const p = easeOutCubic((actionMs - 480) / 540);
    return {
      xPct: lerp(21, 25, p),
      yPct: 16,
      scaleX: 1.02,
      scaleY: 1.02,
      tiltDeg: 0,
      pose: 'DRAGON_CALL',
      isHitStop: false,
    };
  }
  // 03. JUMP_PREP (1020-1450ms): Anticipation squash crouching down before takeoff
  if (actionMs < 1450) {
    const p = easeInOutQuad((actionMs - 1020) / 430);
    const squash = Math.sin(p * Math.PI * 0.85);
    return {
      xPct: lerp(25, 29, p),
      yPct: 16 - squash * 1.6,
      scaleX: 1.02 + squash * 0.08,
      scaleY: 1.02 - squash * 0.09,
      tiltDeg: lerp(0, 3, p),
      pose: 'JUMP_PREP',
      isHitStop: false,
    };
  }
  // 04. TAKEOFF (1450-1920ms): Explosive parabolic upward leap!
  if (actionMs < 1920) {
    const p = (actionMs - 1450) / 470;
    const ex = easeOutCubic(p);
    const ey = easeOutCubic(p);
    const stretch = Math.sin(p * Math.PI);
    return {
      xPct: lerp(29, 43, ex),
      yPct: lerp(15.5, 48, ey),
      scaleX: 1.02 - stretch * 0.05,
      scaleY: 1.04 + stretch * 0.08,
      tiltDeg: lerp(3, -6, ex),
      pose: 'TAKEOFF',
      isHitStop: false,
    };
  }
  // 05. MIDAIR_SPIN (1920-2480ms): Coiling apex hover with subtle stepped spin tilt
  if (actionMs < 2480) {
    const p = (actionMs - 1920) / 560;
    // Crisp stepped spin-kick feel without blurring sprite
    const arcY = Math.sin(p * Math.PI) * 5.5;
    const tilt = Math.sin(p * Math.PI * 2) * 11;
    return {
      xPct: lerp(43, 52, easeInOutQuad(p)),
      yPct: 48 + arcY,
      scaleX: 1.06,
      scaleY: 1.06,
      tiltDeg: tilt,
      pose: 'MIDAIR_SPIN',
      isHitStop: false,
    };
  }
  // 06. FLYING_KICK (2480-2980ms): Aimed dive toward target
  if (actionMs < 2980) {
    const p = easeInCubic((actionMs - 2480) / 500);
    return {
      xPct: lerp(52, 62, p),
      yPct: lerp(48, 37, p),
      scaleX: 1.08 + p * 0.05,
      scaleY: 1.08 + p * 0.04,
      tiltDeg: lerp(2, 6, p),
      pose: 'FLYING_KICK',
      isHitStop: false,
    };
  }
  // 07. DRAGON_BOOST (2980-3460ms): Supercharged rocket acceleration straight into enemy!
  if (actionMs < 3460) {
    const p = easeInCubic((actionMs - 2980) / 480);
    return {
      xPct: lerp(62, 74, p),
      yPct: lerp(37, 25, p),
      scaleX: 1.13 + p * 0.06,
      scaleY: 1.11,
      tiltDeg: lerp(6, 3, p),
      pose: 'DRAGON_BOOST',
      isHitStop: false,
    };
  }
  // 08. IMPACT (3460-4060ms): Brief hit-stop freeze (120ms) then recoil hold
  if (actionMs < 4060) {
    const elapsed = actionMs - 3460;
    const isHitStop = elapsed < 120;
    const recoil = isHitStop ? 0 : easeOutCubic((elapsed - 120) / 480);
    return {
      xPct: lerp(74, 70, recoil),
      yPct: lerp(25, 29, recoil),
      scaleX: isHitStop ? 1.2 : lerp(1.19, 1.1, recoil),
      scaleY: isHitStop ? 1.15 : lerp(1.14, 1.08, recoil),
      tiltDeg: isHitStop ? 0 : lerp(0, -3, recoil),
      pose: 'IMPACT',
      isHitStop,
    };
  }
  // 09. LANDING (4060-4540ms): Smooth arc back to ground + superhero landing crouch
  if (actionMs < 4540) {
    const p = (actionMs - 4060) / 480;
    const drop = easeOutCubic(Math.min(1, p * 1.35));
    const impactBounce = p > 0.65 ? Math.sin(((p - 0.65) / 0.35) * Math.PI) : 0;
    return {
      xPct: lerp(70, 38, easeInOutQuad(p)),
      yPct: lerp(29, 16, drop) - impactBounce * 1.2,
      scaleX: 1.05 + impactBounce * 0.09,
      scaleY: 1.04 - impactBounce * 0.1,
      tiltDeg: 0,
      pose: 'LANDING',
      isHitStop: false,
    };
  }
  // 10. FINISH (4540-5100ms): Heroic rise into iconic standing finish pose
  const p = easeOutBack(Math.min(1, (actionMs - 4540) / 260));
  return {
    xPct: lerp(38, 36, Math.min(1, p)),
    yPct: 16,
    scaleX: lerp(1.04, 1.08, Math.min(1, p)),
    scaleY: lerp(1.02, 1.08, Math.min(1, p)),
    tiltDeg: 0,
    pose: 'FINISH',
    isHitStop: false,
  };
}

// =========================================================================
// Low-res virtual pixel grid helper (zero blur, crisp square pixels!)
// We draw Layers 2, 3, and 4 on crisp low-res logical pixel canvases
// (e.g. 320x180 — exact 16:9 arcade SNES/GBA resolution scaled nearest-neighbor)
// =========================================================================
const PX_W = 320;
const PX_H = 180;

function drawPixelCircleRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  thickness: number,
  colorA: string,
  colorB: string,
  phase: number,
  segments = 28
) {
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2 + phase;
    const x = Math.round(cx + Math.cos(a) * rx);
    const y = Math.round(cy + Math.sin(a) * ry);
    ctx.fillStyle = (i + Math.floor(phase * 4)) % 2 === 0 ? colorA : colorB;
    ctx.fillRect(x - Math.floor(thickness / 2), y - Math.floor(thickness / 2), thickness, thickness);
  }
}

export const RyukiUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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
  const [stage, setStage] = useState<RyukiStage>('CARD_VENT');
  const [stageIdx, setStageIdx] = useState(0);
  const [hitFlash, setHitFlash] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [enemyStruck, setEnemyStruck] = useState(false);
  const [enemyDefeated, setEnemyDefeated] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);

  // Separate Canvas refs for true 4-Layer Architecture
  const ryukiLayerRef = useRef<HTMLCanvasElement | null>(null);    // Layer 1: Ryuki Character (~12 FPS pose + 60 FPS motion)
  const dragonLayerRef = useRef<HTMLCanvasElement | null>(null);   // Layer 2: Dragreder Dragon coil/fire-breath (~12 FPS)
  const fireLayerRef = useRef<HTMLCanvasElement | null>(null);     // Layer 3: Fire & Energy Effects (~16 FPS)
  const impactLayerRef = useRef<HTMLCanvasElement | null>(null);   // Layer 4: Impact, Shockwaves & Debris (~18 FPS)

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;
  const completedRef = useRef(false);

  const isFinal = formMode === 'FINAL';
  const scale = speedMultiplier >= 2 ? 0.62 : 1;

  const accentPrimary = isFinal ? '#FACC15' : '#DC2626';
  const accentSecondary = isFinal ? '#FB923C' : '#F97316';

  const resolvedTargets = useMemo<UltimateTargetEnemy[]>(() => {
    if (targetEnemies && targetEnemies.length > 0) {
      return targetEnemies.slice(0, 3);
    }
    return [FALLBACK_CUTSCENE_ENEMY];
  }, [targetEnemies]);

  const slashTitle = useMemo(() => {
    const raw = (skillName || 'DRAGON RIDER KICK').trim().toUpperCase();
    const withBang = raw.endsWith('!') ? raw : `${raw}!`;
    const words = withBang.split(/\s+/);
    if (words.length >= 2) {
      return {
        top: words.slice(0, -1).join(' '),
        main: words[words.length - 1],
      };
    }
    return { top: 'DRAGON RIDER', main: 'KICK!' };
  }, [skillName]);

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  // Pre-warm all 10 pose canvases immediately on mount
  useEffect(() => {
    STAGE_TIMELINE.forEach(({ stage: pose }) => {
      getRyukiPoseCanvas(pose);
    });
  }, []);

  // Main Cutscene Phase Controller (CHARGE -> CUTIN -> ACTION)
  useEffect(() => {
    completedRef.current = false;
    setPhase('CHARGE');
    setStage('CARD_VENT');
    setStageIdx(0);
    setHitFlash(false);
    setShaking(false);
    setEnemyStruck(false);
    setEnemyDefeated(false);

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

    // Phase 2: CUTIN (Ex-Aid signature Tokusatsu diagonal split)
    schedule(PHASE_CUTIN_MS, () => {
      setPhase('CUTIN');
      playCue(() => soundFx.cutsceneCue('sparkle'));
    });

    // Phase 3: ACTION (10-stage smooth Final Vent sequence)
    schedule(PHASE_ACTION_MS, () => {
      setPhase('ACTION');
      playCue(() => soundFx.skill());
    });

    // Synchronized Audio & Hit-Stop Cues across the 10 stages
    schedule(PHASE_ACTION_MS + 480, () => playCue(() => soundFx.buff('ultimate'))); // DRAGON_CALL
    schedule(PHASE_ACTION_MS + 1450, () => {
      setShaking(true);
      playCue(() => soundFx.hit());
      schedule(140, () => setShaking(false));
    }); // TAKEOFF
    schedule(PHASE_ACTION_MS + 1920, () => playCue(() => soundFx.tap())); // MIDAIR_SPIN
    schedule(PHASE_ACTION_MS + 2480, () => playCue(() => soundFx.ultimate())); // FLYING_KICK
    schedule(PHASE_ACTION_MS + 2980, () => playCue(() => soundFx.buff('ultimate'))); // DRAGON_BOOST
    schedule(PHASE_ACTION_MS + 3460, () => {
      // IMPACT: Hit-stop flash + screen shake + monster hit!
      setHitFlash(true);
      setShaking(true);
      setEnemyStruck(true);
      playCue(() => soundFx.explosion());
      timers.push(window.setTimeout(() => setHitFlash(false), 120));
      timers.push(window.setTimeout(() => setShaking(false), 380));
    });
    schedule(PHASE_ACTION_MS + 4060, () => {
      setEnemyDefeated(true);
      setEnemyStruck(false);
      playCue(() => soundFx.tap());
    }); // LANDING
    schedule(PHASE_ACTION_MS + 4540, () => playCue(() => soundFx.buff('ultimate'))); // FINISH

    schedule(RYUKI_ULTIMATE_DURATION_MS, () => {
      finishOnce();
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [allowAudio, scale]);

  // =========================================================================
  // 4-LAYER INDEPENDENT RENDER ENGINE (Single rAF driver at 60 FPS)
  //   - Layer 1 (Ryuki Character): Stepped crisp sprite + 60 FPS eased kinematics
  //   - Layer 2 (Dragreder Dragon): Independent ~12 FPS serpentine fire-tail & breath
  //   - Layer 3 (Fire & Energy FX): Independent ~16 FPS pixel portal, card ring, boost jet
  //   - Layer 4 (Impact & Explosion): Independent ~18 FPS shockwaves, rays, debris & dust
  // =========================================================================
  useEffect(() => {
    if (phase !== 'ACTION') return;

    const ryukiCanvas = ryukiLayerRef.current;
    const dragonCanvas = dragonLayerRef.current;
    const fireCanvas = fireLayerRef.current;
    const impactCanvas = impactLayerRef.current;
    if (!ryukiCanvas || !dragonCanvas || !fireCanvas || !impactCanvas) return;

    const rCtx = ryukiCanvas.getContext('2d');
    const dCtx = dragonCanvas.getContext('2d');
    const fCtx = fireCanvas.getContext('2d');
    const iCtx = impactCanvas.getContext('2d');
    if (!rCtx || !dCtx || !fCtx || !iCtx) return;

    // Strict nearest-neighbor rendering across all 4 layers
    [rCtx, dCtx, fCtx, iCtx].forEach((c) => {
      c.imageSmoothingEnabled = false;
    });

    let rafId = 0;
    const startTs = performance.now();
    let lastStageIdx = -1;
    let lastDragonTick = -1;
    let lastFireTick = -1;
    let lastImpactTick = -1;

    // Fixed debris & ember seeds (deterministic pixel art, no flicker)
    const debrisSeeds = Array.from({ length: 22 }, (_, k) => ({
      angle: (k / 22) * Math.PI * 2 + (k % 3) * 0.14,
      speed: 26 + ((k * 17) % 44),
      size: k % 4 === 0 ? 4 : k % 2 === 0 ? 3 : 2,
      color: k % 3 === 0 ? '#FEF08A' : k % 2 === 0 ? '#FB923C' : '#DC2626',
    }));

    const emberSeeds = Array.from({ length: 26 }, (_, k) => ({
      x: (k * 37 + 11) % PX_W,
      speedY: 18 + ((k * 13) % 28),
      phase: (k * 71) % 1000,
      size: k % 3 === 0 ? 3 : 2,
      color: k % 4 === 0 ? '#FEF08A' : k % 2 === 0 ? '#F97316' : '#EF4444',
    }));

    const drawFrame = (now: number) => {
      const elapsedReal = now - startTs;
      const actionMs = Math.min(ACTION_DURATION_MS, elapsedReal / scale);
      const kf = getStageAtTime(actionMs);
      const kfIdx = STAGE_TIMELINE.indexOf(kf);
      if (kfIdx !== lastStageIdx) {
        lastStageIdx = kfIdx;
        setStage(kf.stage);
        setStageIdx(kfIdx);
      }

      const kin = sampleRyukiKinematics(actionMs);
      const cxPx = Math.round((kin.xPct / 100) * PX_W);
      const feetYPx = Math.round(((100 - kin.yPct) / 100) * PX_H);
      const bodyCenterYPx = feetYPx - 28;

      // -----------------------------------------------------------------
      // LAYER 1: RYUKI CHARACTER (60 FPS smooth kinematics + crisp sprite)
      // -----------------------------------------------------------------
      rCtx.clearRect(0, 0, PX_W, PX_H);
      const sprite = getRyukiPoseCanvas(kin.pose);
      if (sprite) {
        // Uniform pixel unit scale matching 64px Ex-Aid/Kuuga grid inside 320x180 virtual frame
        const pxScale = 0.92;
        const dw = Math.round(sprite.width * pxScale);
        const dh = Math.round(sprite.height * pxScale);

        // Ground contact shadow on floor when near floor
        if (kin.yPct < 24) {
          const shadowW = Math.round(dw * 0.56);
          rCtx.fillStyle = 'rgba(0,0,0,0.58)';
          rCtx.fillRect(Math.round(cxPx - shadowW / 2), Math.round(PX_H * 0.84) - 2, shadowW, 4);
        }

        // Crisp pixelated afterimage trail during TAKEOFF / FLYING_KICK / DRAGON_BOOST
        if (kin.pose === 'TAKEOFF' || kin.pose === 'FLYING_KICK' || kin.pose === 'DRAGON_BOOST') {
          const trailOffsets = kin.pose === 'DRAGON_BOOST' ? [1, 2] : [1];
          trailOffsets.forEach((step) => {
            const ghost = sampleRyukiKinematics(Math.max(0, actionMs - step * 62));
            const gSprite = getRyukiPoseCanvas(ghost.pose);
            if (!gSprite) return;
            const gx = Math.round((ghost.xPct / 100) * PX_W);
            const gy = Math.round(((100 - ghost.yPct) / 100) * PX_H);
            rCtx.save();
            rCtx.globalAlpha = step === 1 ? 0.34 : 0.16;
            rCtx.drawImage(
              gSprite,
              Math.round(gx - (gSprite.width * pxScale) / 2),
              Math.round(gy - gSprite.height * pxScale),
              Math.round(gSprite.width * pxScale),
              Math.round(gSprite.height * pxScale)
            );
            rCtx.restore();
          });
        }

        rCtx.save();
        rCtx.translate(cxPx, feetYPx);
        if (kin.tiltDeg !== 0) {
          rCtx.rotate((kin.tiltDeg * Math.PI) / 180);
        }
        rCtx.scale(kin.scaleX, kin.scaleY);
        rCtx.drawImage(sprite, Math.round(-dw / 2), Math.round(-dh), dw, dh);
        rCtx.restore();
      }

      // -----------------------------------------------------------------
      // LAYER 2: DRAGREDER DRAGON (Independent ~12 FPS serpentine ribbon & fire breath)
      // -----------------------------------------------------------------
      const dragonTick = Math.floor(actionMs / 83); // ~12 FPS
      if (dragonTick !== lastDragonTick) {
        lastDragonTick = dragonTick;
        dCtx.clearRect(0, 0, PX_W, PX_H);

        // Serpentine fiery tail wake trailing behind Ryuki / Dragreder from DRAGON_CALL onward
        if (actionMs >= 480 && actionMs < 4950) {
          const dPhase = dragonTick * 0.55;
          const tailFade =
            actionMs < 760
              ? clamp01((actionMs - 480) / 280)
              : actionMs > 4450
                ? clamp01((4950 - actionMs) / 500)
                : 1;
          const segCount = kin.pose === 'DRAGON_BOOST' || kin.pose === 'FLYING_KICK' ? 16 : 11;

          for (let s = segCount; s >= 1; s--) {
            const lagMs = Math.max(480, actionMs - s * 46);
            const lagKin = sampleRyukiKinematics(lagMs);
            const baseX = (lagKin.xPct / 100) * PX_W - s * (kin.pose === 'DRAGON_BOOST' ? 6 : 4);
            const baseY = ((100 - lagKin.yPct) / 100) * PX_H - 34 + Math.sin(dPhase - s * 0.65) * 6;
            const size = Math.max(2, Math.round((8 - s * 0.35) * tailFade));
            if (size <= 0) continue;
            // Alternate Dragreder crimson scales & molten gold dorsal crest
            dCtx.fillStyle = s % 3 === 0 ? '#FDE047' : s % 2 === 0 ? '#DC2626' : '#F97316';
            dCtx.fillRect(Math.round(baseX - size / 2), Math.round(baseY - size / 2), size, size);
            if (s % 2 === 1) {
              dCtx.fillStyle = '#7F1D1D';
              dCtx.fillRect(Math.round(baseX - size / 2), Math.round(baseY + size / 2 - 1), size, 1);
            }
          }

          // Dragon Call Fire-Stream Sweep bursting straight from portal right edge
          if (kin.pose === 'DRAGON_CALL') {
            const p = clamp01((actionMs - 480) / 540);
            const streamLen = Math.round(p * 64);
            for (let x = 0; x < streamLen; x += 3) {
              const wy = Math.round(Math.sin(dPhase * 1.4 + x * 0.22) * 3);
              dCtx.fillStyle = x % 6 === 0 ? '#FEF08A' : '#FB923C';
              dCtx.fillRect(cxPx - 42 + x, bodyCenterYPx - 16 + wy, 3, x % 9 === 0 ? 4 : 2);
            }
          }

          // Continuous Dragreder Fire Breath beam during Flying Kick / Dragon Boost
          if (kin.pose === 'FLYING_KICK' || kin.pose === 'DRAGON_BOOST') {
            const breathX = cxPx + 20;
            const breathY = bodyCenterYPx - 10;
            const targetX = Math.round(PX_W * 0.84);
            const steps = 12;
            for (let b = 0; b < steps; b++) {
              const f = b / steps;
              const bx = Math.round(lerp(breathX, targetX, f));
              const by = Math.round(lerp(breathY, PX_H * 0.68, f) + Math.sin(dPhase * 2 + b) * 2);
              const sz = b % 2 === 0 ? 4 : 3;
              dCtx.fillStyle = b < 4 ? '#FEF08A' : b < 8 ? '#FB923C' : '#EF4444';
              dCtx.fillRect(bx, by, sz, sz);
            }
          }
        }
      }

      // -----------------------------------------------------------------
      // LAYER 3: FIRE & ENERGY EFFECTS (Independent ~16 FPS crisp square pixels)
      // -----------------------------------------------------------------
      const fireTick = Math.floor(actionMs / 62); // ~16 FPS
      if (fireTick !== lastFireTick) {
        lastFireTick = fireTick;
        fCtx.clearRect(0, 0, PX_W, PX_H);
        const fPhase = fireTick * 0.42;

        // Rising ambient pixel embers across Mirror World stage
        emberSeeds.forEach((em) => {
          const yOff = ((actionMs * em.speedY) / 1000 + em.phase) % 145;
          const ey = Math.round(PX_H * 0.84 - yOff);
          const ex = Math.round(em.x + Math.sin(fPhase + em.phase) * 3);
          fCtx.fillStyle = em.color;
          fCtx.fillRect(ex, ey, em.size, em.size);
        });

        // Stage 01: CARD_VENT — Advent Card crisp pixel scan brackets & energy ring
        if (kin.pose === 'CARD_VENT') {
          const pulse = (fireTick % 4) * 1.5;
          const cardX = cxPx + 22;
          const cardY = bodyCenterYPx - 6;
          fCtx.fillStyle = '#FEF08A';
          fCtx.fillRect(cardX - 7 - pulse, cardY - 10 - pulse, 4, 1);
          fCtx.fillRect(cardX - 7 - pulse, cardY - 10 - pulse, 1, 4);
          fCtx.fillRect(cardX + 4 + pulse, cardY - 10 - pulse, 4, 1);
          fCtx.fillRect(cardX + 7 + pulse, cardY - 10 - pulse, 1, 4);
          fCtx.fillRect(cardX - 7 - pulse, cardY + 9 + pulse, 4, 1);
          fCtx.fillRect(cardX - 7 - pulse, cardY + 6 + pulse, 1, 4);
          fCtx.fillRect(cardX + 4 + pulse, cardY + 9 + pulse, 4, 1);
          fCtx.fillRect(cardX + 7 + pulse, cardY + 6 + pulse, 1, 4);
          drawPixelCircleRing(fCtx, cxPx, feetYPx - 2, 24, 6, 2, '#FDE047', '#EF4444', fPhase, 20);
        }

        // Stage 02: DRAGON_CALL — Rotating vertical pixel fire portal ring
        if (kin.pose === 'DRAGON_CALL') {
          const openP = easeOutCubic(clamp01((actionMs - 480) / 360));
          drawPixelCircleRing(
            fCtx,
            cxPx - 24,
            bodyCenterYPx,
            13 * openP,
            28 * openP,
            3,
            '#FEF08A',
            '#EF4444',
            fPhase * 1.6,
            26
          );
          drawPixelCircleRing(
            fCtx,
            cxPx - 24,
            bodyCenterYPx,
            9 * openP,
            20 * openP,
            2,
            '#FB923C',
            '#FACC15',
            -fPhase * 2,
            18
          );
        }

        // Stage 03: JUMP_PREP — Coiling floor flame aura
        if (kin.pose === 'JUMP_PREP') {
          drawPixelCircleRing(fCtx, cxPx, feetYPx - 2, 28, 7, 3, '#FEF08A', '#F97316', fPhase * 2.2, 24);
          for (let j = 0; j < 8; j++) {
            const jx = cxPx - 22 + j * 6;
            const jh = 5 + ((fireTick + j * 3) % 9);
            fCtx.fillStyle = j % 2 === 0 ? '#FB923C' : '#FDE047';
            fCtx.fillRect(jx, feetYPx - jh, 3, jh);
          }
        }

        // Stage 04-07: Horizontal Arcade Pixel Speed Lines
        if (
          kin.pose === 'TAKEOFF' ||
          kin.pose === 'MIDAIR_SPIN' ||
          kin.pose === 'FLYING_KICK' ||
          kin.pose === 'DRAGON_BOOST'
        ) {
          const count = kin.pose === 'DRAGON_BOOST' ? 16 : 10;
          for (let l = 0; l < count; l++) {
            const ly = 14 + ((l * 11) % (PX_H - 42));
            const lw = 18 + ((l * 17) % 36);
            const lx = PX_W - (((actionMs * 0.55 + l * 43) % (PX_W + lw)) | 0);
            fCtx.fillStyle = l % 3 === 0 ? '#FEF08A' : l % 2 === 0 ? '#FB923C' : '#DC2626';
            fCtx.fillRect(lx, ly, lw, l % 4 === 0 ? 2 : 1);
          }
        }

        // Stage 05: MIDAIR_SPIN — Concentric spinning flame vortex pixels
        if (kin.pose === 'MIDAIR_SPIN') {
          drawPixelCircleRing(fCtx, cxPx, bodyCenterYPx, 34, 34, 3, '#FEF08A', '#F97316', fPhase * 3.1, 24);
          drawPixelCircleRing(fCtx, cxPx, bodyCenterYPx, 22, 22, 2, '#DC2626', '#FACC15', -fPhase * 3.5, 16);
        }

        // Stage 06-07: Dragon Boost Pixel Flame Rocket Stream trailing behind kick
        if (kin.pose === 'FLYING_KICK' || kin.pose === 'DRAGON_BOOST') {
          const jetLen = kin.pose === 'DRAGON_BOOST' ? 76 : 46;
          for (let s = 0; s < jetLen; s += 3) {
            const f = s / jetLen;
            const width = Math.max(2, Math.round((1 - f) * (kin.pose === 'DRAGON_BOOST' ? 16 : 10)));
            const jx = cxPx - 14 - s;
            const jy = bodyCenterYPx + 8 - Math.round(f * 26) + ((fireTick + s) % 3) - 1;
            fCtx.fillStyle = f < 0.25 ? '#FFFFFF' : f < 0.55 ? '#FEF08A' : f < 0.8 ? '#FB923C' : '#DC2626';
            fCtx.fillRect(jx, jy - Math.floor(width / 2), 3, width);
          }
        }

      }

      // -----------------------------------------------------------------
      // LAYER 4: IMPACT & EXPLOSION EFFECTS (Independent ~18 FPS shockwaves & debris)
      // -----------------------------------------------------------------
      const impactTick = Math.floor(actionMs / 55); // ~18 FPS
      if (impactTick !== lastImpactTick) {
        lastImpactTick = impactTick;
        iCtx.clearRect(0, 0, PX_W, PX_H);

        // Takeoff ground shockwave + pixel dust squares
        if (actionMs >= 1450 && actionMs < 1850) {
          const p = (actionMs - 1450) / 400;
          const r = 10 + p * 36;
          drawPixelCircleRing(iCtx, 92, Math.round(PX_H * 0.84) - 2, r, r * 0.22, 2, '#FEF08A', '#FDE68A', p * 2, 22);
          for (let d = 0; d < 6; d++) {
            const dir = d % 2 === 0 ? -1 : 1;
            const dx = 92 + dir * (12 + p * 26 + (d % 3) * 6);
            const dy = Math.round(PX_H * 0.84) - 4 - p * (6 + (d % 3) * 5);
            const sz = Math.max(2, Math.round(6 * (1 - p)));
            iCtx.fillStyle = '#E5DEC9';
            iCtx.fillRect(Math.round(dx), Math.round(dy), sz, sz);
          }
        }

        // IMPACT (3460-4150ms): Crisp pixel starburst rays + diamond shockwaves + flying debris!
        if (actionMs >= 3460 && actionMs < 4150) {
          const ip = clamp01((actionMs - 3460) / 690);
          const ix = Math.round(PX_W * 0.78);
          const iy = Math.round(PX_H * 0.64);

          // Starburst pixel spikes during initial burst
          if (ip < 0.65) {
            const spikeLen = (1 - ip / 0.65) * 68;
            for (let r = 0; r < 12; r++) {
              const a = (r / 12) * Math.PI * 2 + (ip > 0.15 ? 0.15 : 0);
              const steps = 10;
              for (let s = 1; s <= steps; s++) {
                const dist = (s / steps) * spikeLen;
                const sx = Math.round(ix + Math.cos(a) * dist);
                const sy = Math.round(iy + Math.sin(a) * dist);
                iCtx.fillStyle = s < 4 ? '#FFFFFF' : s < 7 ? '#FEF08A' : '#EF4444';
                const sz = s < 4 ? 4 : 3;
                iCtx.fillRect(sx, sy, sz, sz);
              }
            }
          }

          // Expanding crisp square shockwave rings
          const ringR = 14 + easeOutCubic(ip) * 78;
          drawPixelCircleRing(iCtx, ix, iy, ringR, ringR, 4, '#FEF08A', '#DC2626', ip * 3, 28);
          if (ip > 0.12) {
            const ringR2 = 8 + easeOutCubic(ip - 0.12) * 58;
            drawPixelCircleRing(iCtx, ix, iy, ringR2, ringR2, 3, '#FFFFFF', '#FB923C', -ip * 4, 22);
          }

          // Flying pixel debris chunks with gravity
          debrisSeeds.forEach((db) => {
            const dx = Math.cos(db.angle) * db.speed * ip;
            const dy = Math.sin(db.angle) * db.speed * ip + 22 * ip * ip;
            iCtx.fillStyle = db.color;
            iCtx.fillRect(Math.round(ix + dx), Math.round(iy + dy), db.size, db.size);
          });
        }

        // LANDING dust puffs (4060-4540ms)
        if (actionMs >= 4060 && actionMs < 4560) {
          const lp = (actionMs - 4060) / 500;
          const lx = Math.round(PX_W * 0.37);
          const ly = Math.round(PX_H * 0.84) - 4;
          drawPixelCircleRing(iCtx, lx, ly + 2, 10 + lp * 34, 4 + lp * 4, 2, '#FEF3C7', '#A8A29E', lp, 20);
          for (let d = 0; d < 8; d++) {
            const side = d % 2 === 0 ? -1 : 1;
            const px = lx + side * (10 + lp * (20 + (d % 4) * 9));
            const py = ly - lp * (4 + (d % 3) * 6);
            const sz = Math.max(2, Math.round(7 * (1 - lp)));
            iCtx.fillStyle = d % 2 === 0 ? '#E7E5E4' : '#D6D3D1';
            iCtx.fillRect(Math.round(px), Math.round(py), sz, sz);
          }
        }
      }

      if (actionMs < ACTION_DURATION_MS) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [phase, scale]);

  return (
    <div
      role="dialog"
      aria-label={`${character.title} Ultimate Finisher`}
      className={`fixed inset-0 z-[80] flex flex-col justify-between overflow-hidden bg-[#0A0306] select-none ${
        shaking ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Mirror World Crimson / Metallic Backdrop (Zero blur filters on sprites!) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 52% 60%, rgba(220,38,38,0.4) 0%, rgba(127,29,29,0.42) 38%, rgba(8,4,8,0.98) 82%)',
        }}
      />

      {/* Crisp Diagonal Mirror-Shard Pixel Stripes */}
      <div
        className="absolute inset-0 pointer-events-none opacity-15"
        style={{
          backgroundImage:
            'repeating-linear-gradient(-45deg, rgba(226,232,240,0.18) 0px, rgba(226,232,240,0.18) 2px, transparent 2px, transparent 28px)',
        }}
      />

      {/* Scanline CRT Arcade Overlay */}
      <div
        className="absolute inset-0 pointer-events-none opacity-25"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(251,146,60,0.08) 0px, rgba(251,146,60,0.08) 2px, transparent 2px, transparent 6px)',
        }}
      />

      {/* Giant Ryuki Crest Watermark */}
      {phase !== 'CUTIN' && (
        <img
          src={RYUKI_CREST_EMBLEM}
          alt=""
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[clamp(140px,28vw,310px)] h-auto pixelated transition-transform duration-300 ${
            stage === 'FINISH'
              ? 'opacity-35 scale-125'
              : phase === 'CHARGE' || stage === 'CARD_VENT'
                ? 'opacity-25 scale-105'
                : 'opacity-15 scale-95'
          }`}
        />
      )}

      {/* Horizon Mirror Grid Floor */}
      {phase !== 'CUTIN' && (
        <div
          className="absolute left-0 right-0 bottom-0 h-[16%] pointer-events-none border-t-2 border-red-400/65"
          style={{
            background: 'linear-gradient(180deg, rgba(52,14,18,0.96) 0%, rgba(18,6,10,0.99) 100%)',
          }}
        >
          <div
            className="absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(90deg, rgba(226,232,240,0.28) 1px, transparent 1px), linear-gradient(0deg, rgba(248,113,113,0.22) 1px, transparent 1px)',
              backgroundSize: '36px 20px',
            }}
          />
        </div>
      )}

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
            className="inline-flex items-center justify-center p-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-red-400/70 text-amber-200 cursor-pointer transition-colors"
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
          PHASE 1: CHARGE (Ex-Aid Signature Arcade Ring Charge — Crisp Pixel Border)
         ================================================================= */}
      {phase === 'CHARGE' && (
        <>
          <div className="relative z-20 mx-3 sm:mx-8 mt-2.5 sm:mt-4 border border-red-400/80 bg-[#1B090C]/92 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-amber-300">ADVENT · FINAL VENT</span>
            <span className="text-slate-100 hidden sm:inline">MIRROR WORLD · HEISEI #03</span>
            <span className="text-rose-300 pr-24">DRAGREDER READY</span>
          </div>

          <div className="relative z-20 flex-1 min-h-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center w-56 h-56 sm:w-72 sm:h-72 landscape-cutscene-ring-wrap">
              <div
                className="absolute w-56 h-56 sm:w-72 sm:h-72 rounded-full border-4 border-dashed animate-ult-ring pointer-events-none landscape-cutscene-ring"
                style={{ borderColor: accentPrimary }}
              />
              <div
                className="absolute w-44 h-44 sm:w-56 sm:h-56 rounded-full border-2 animate-ult-ring pointer-events-none landscape-cutscene-ring-inner"
                style={{
                  borderColor: accentSecondary,
                  animationDirection: 'reverse',
                  animationDuration: '0.85s',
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
                {`PLAYER 01 // ${character.name.toUpperCase()}`}
              </div>
              <div className="text-[11px] sm:text-sm font-mono font-bold text-rose-300 tracking-wider flex items-center gap-1.5">
                {isFinal && <Shield className="w-3.5 h-3.5 text-amber-300" />}
                <span>CARD VENT ENGAGED - FINAL VENT!</span>
              </div>
            </div>
          </div>

          <div className="relative z-20 mx-3 sm:mx-8 mb-2.5 sm:mb-4 border border-red-400/80 bg-[#1B090C]/92 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-amber-300">{character.name.toUpperCase()}</span>
            <span className="text-white hidden sm:inline">V-BUCKLE SYSTEM : ONLINE</span>
            <span className="text-rose-300">DRAGON CONTRACT</span>
          </div>
        </>
      )}

      {/* =================================================================
          PHASE 2: CUTIN (Ex-Aid Diagonal Tokusatsu Split Identity)
         ================================================================= */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#080306]">
          <div className="h-11 sm:h-16 bg-black border-b border-red-500/70 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-amber-200 inline-flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-red-400" />
              <span>FINAL VENT · ADVENT!!</span>
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#080306]">
            {/* UPPER-LEFT PANEL: Zoomed Pixel Ryuki Helmet & Visor */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#5C0E14] via-[#2A0A10] to-[#0D0609]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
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

            {/* LOWER-RIGHT PANEL: Zoomed Pixel V-Buckle Belt */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#7C2D12] via-[#2A0E08] to-[#1A050A]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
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

            {/* DIAGONAL CRIMSON-SILVER-GOLD SLASH RIBBON */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="relative py-2 sm:py-3.5 border-y-4 border-white shadow-[0_0_24px_rgba(220,38,38,0.85)] overflow-hidden landscape-cutscene-banner-box"
                  style={{
                    background:
                      'linear-gradient(90deg, #18181B 0%, #991B1B 28%, #DC2626 52%, #F59E0B 78%, #FEF08A 100%)',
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
              {`KAMEN RIDER ${character.name.toUpperCase()}`}
            </span>
          </div>
        </div>
      )}

      {/* =================================================================
          PHASE 3: ACTION (4-Layer Independent 10-Stage Final Vent Stage)
         ================================================================= */}
      {phase === 'ACTION' && (
        <>
          {/* Slim Top Bar with 10-Stage Progress Pips */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 pr-24 sm:pr-28 bg-black/88 border-b border-red-500/60 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={RYUKI_CREST_EMBLEM}
                alt="Ryuki Crest"
                className="w-5 h-5 sm:w-6 sm:h-6 object-contain pixelated shrink-0"
              />
              <span
                className="text-[11px] sm:text-sm font-bold tracking-[0.14em] text-amber-300 truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {`RYUKI · ${STAGE_TIMELINE[stageIdx]?.label || 'FINAL VENT'}`}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-1">
              {STAGE_TIMELINE.map((item, idx) => (
                <span
                  key={item.stage}
                  className={`h-1.5 w-3 transition-colors ${
                    idx <= stageIdx
                      ? 'bg-gradient-to-r from-red-500 to-amber-300'
                      : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* 4-Layer Responsive 16:9-Anchored Battle Stage */}
          <div className="relative z-20 flex-1 min-h-0 overflow-hidden flex items-center justify-center">
            <div className="relative w-full h-full max-w-[1440px]">
              {/* Real Pixelated Target Enemy(ies) */}
              <div
                className="absolute z-[15] flex items-end justify-center gap-2 sm:gap-4 transition-transform duration-100"
                style={{
                  right: enemyStruck ? '7%' : '11%',
                  bottom: '16%',
                  opacity: enemyDefeated ? 0 : 1,
                  transform: enemyStruck ? 'translateX(14px)' : 'translateX(0)',
                }}
              >
                {resolvedTargets.map((target, idx) => {
                  const isPrimary = idx === 0;
                  const monsterSize = isPrimary
                    ? target.enemyDef?.isBoss
                      ? 156
                      : 132
                    : 100;
                  return (
                    <div
                      key={`${target.name}-${idx}`}
                      className={`relative flex flex-col items-center ${
                        !isPrimary ? 'hidden sm:flex opacity-90' : ''
                      }`}
                    >
                      {!enemyStruck && isPrimary && stageIdx >= 1 && stageIdx <= 6 && (
                        <div
                          className="absolute -inset-2 rounded-full border-2 border-dashed animate-spin pointer-events-none opacity-80"
                          style={{ borderColor: '#FACC15', animationDuration: '1.8s' }}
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
                      <div className="mt-1 px-2 py-0.5 bg-black/85 border border-red-500/60 text-[9px] sm:text-[10px] font-mono font-bold text-rose-200 whitespace-nowrap max-w-[140px] truncate">
                        {target.name}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* LAYER 2: Dragreder Dragon (Independent ~12 FPS Pixel Canvas) */}
              <canvas
                ref={dragonLayerRef}
                width={PX_W}
                height={PX_H}
                className="pointer-events-none absolute inset-0 w-full h-full pixelated z-20"
                style={{ imageRendering: 'pixelated' }}
              />

              {/* LAYER 3: Fire and Energy Effects (Independent ~16 FPS Pixel Canvas) */}
              <canvas
                ref={fireLayerRef}
                width={PX_W}
                height={PX_H}
                className="pointer-events-none absolute inset-0 w-full h-full pixelated z-[25]"
                style={{ imageRendering: 'pixelated' }}
              />

              {/* LAYER 1: Ryuki Character (60 FPS smooth kinematics + 10-stage crisp sprite) */}
              <canvas
                ref={ryukiLayerRef}
                width={PX_W}
                height={PX_H}
                className="pointer-events-none absolute inset-0 w-full h-full pixelated z-30"
                style={{ imageRendering: 'pixelated' }}
              />

              {/* LAYER 4: Impact and Explosion Effects (Independent ~18 FPS Pixel Canvas) */}
              <canvas
                ref={impactLayerRef}
                width={PX_W}
                height={PX_H}
                className="pointer-events-none absolute inset-0 w-full h-full pixelated z-[35]"
                style={{ imageRendering: 'pixelated' }}
              />

              {/* Crisp Pixel Explosion on IMPACT only (no explosion overlay on FINISH stage) */}
              {stage === 'IMPACT' && (
                <div
                  className="pointer-events-none absolute z-[35] -translate-x-1/2 translate-y-1/2 flex items-center justify-center"
                  style={{
                    left: '78%',
                    bottom: '34%',
                  }}
                >
                  <PixelExplosionEffect
                    accentPrimary="#FDE047"
                    accentSecondary="#DC2626"
                    hideLabel
                  />
                </div>
              )}

              {/* Retro Comic Hit Popups on Impact */}
              {stage === 'IMPACT' &&
                HIT_POPUPS_RYUKI.map((pop) => (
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
          </div>

          {/* Slim Retro Arcade Bottom Footer */}
          <div className="relative z-20 h-9 sm:h-12 px-3 sm:px-6 bg-black/92 border-t border-red-500/60 flex items-center justify-center shrink-0">
            <span
              className="text-xs sm:text-lg md:text-xl font-black tracking-[0.2em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {stage === 'FINISH'
                ? 'ADVENT! · DRAGON RIDER KICK!'
                : stage === 'IMPACT'
                  ? 'FINAL VENT IMPACT!'
                  : `KAMEN RIDER ${character.name.toUpperCase()}`}
            </span>
          </div>
        </>
      )}

      {/* Brief Hit-Stop Impact Flash (Solid crisp flash, zero blur) */}
      {hitFlash && (
        <div className="pointer-events-none fixed inset-0 z-[85] bg-amber-100/80" />
      )}
    </div>
  );
};
