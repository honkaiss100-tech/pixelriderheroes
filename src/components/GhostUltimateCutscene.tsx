import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Flame, Volume2, VolumeX } from 'lucide-react';
import {
  GHOST_AUDIO_CONFIG,
  GHOST_HD_POSE_ASSETS,
  GhostHdPoseAsset,
} from '../data/ghostSpriteAssets';
import { soundFx } from '../utils/soundFx';
import { FALLBACK_CUTSCENE_ENEMY, PixelExplosionEffect } from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

const GHOST_EMBLEM_URL = '/assets/emblems/17_ghost.png';

type GhostPhaseId =
  | 'PHASE_01A_FLASH'
  | 'PHASE_01B_CUTIN'
  | 'PHASE_02_ACTIVATION'
  | 'PHASE_03_LEAP'
  | 'PHASE_04_PREP'
  | 'PHASE_05A_KICK_DIVE'
  | 'PHASE_05B_KICK_IMPACT'
  | 'PHASE_06_IMPACT_FINISH'
  | 'PHASE_07_LANDING'
  | 'PHASE_08_COMPLETE';

interface GhostPhaseTiming {
  id: GhostPhaseId;
  phaseNumber: string;
  label: string;
  banner: string;
  durationMs: number;
  hitStopMs?: number;
  cue?: 'driver' | 'charge' | 'kick' | 'impact' | 'finish';
}

const GHOST_TIMELINE_PHASES: GhostPhaseTiming[] = [
  { id: 'PHASE_01A_FLASH', phaseNumber: '01', label: 'DRIVER ACTIVATE', banner: 'ORE EYECON — OPEN!', durationMs: 420, cue: 'driver' },
  { id: 'PHASE_01B_CUTIN', phaseNumber: '01', label: 'FINISHER CUT-IN', banner: 'ORE OMEGA DRIVE!', durationMs: 740, cue: 'charge' },
  { id: 'PHASE_02_ACTIVATION', phaseNumber: '02', label: 'ENERGY ACTIVATION', banner: 'SPIRITUAL CHARGE', durationMs: 560 },
  { id: 'PHASE_03_LEAP', phaseNumber: '03', label: 'LEAP', banner: 'SPIRIT FLOAT ASCENT', durationMs: 520 },
  { id: 'PHASE_04_PREP', phaseNumber: '04', label: 'OMEGA DRIVE PREP', banner: 'EYECON EMBLEM LOCK', durationMs: 520 },
  { id: 'PHASE_05A_KICK_DIVE', phaseNumber: '05', label: 'OMEGA DRIVE', banner: 'ORE OMEGA DRIVE!', durationMs: 300, cue: 'kick' },
  { id: 'PHASE_05B_KICK_IMPACT', phaseNumber: '05', label: 'SIGNATURE RIDER KICK', banner: 'ORE OMEGA DRIVE!', durationMs: 360, hitStopMs: 130, cue: 'impact' },
  { id: 'PHASE_06_IMPACT_FINISH', phaseNumber: '06', label: 'IMPACT & FINISH', banner: 'OMEGA BURST!', durationMs: 700, cue: 'finish' },
  { id: 'PHASE_07_LANDING', phaseNumber: '07', label: 'LANDING', banner: 'TOUCHDOWN', durationMs: 480 },
  { id: 'PHASE_08_COMPLETE', phaseNumber: '08', label: 'FINISHER COMPLETE', banner: 'OMEGA DRIVE COMPLETE', durationMs: 580 },
];

const TOTAL_BASE_MS = GHOST_TIMELINE_PHASES.reduce(
  (sum, p) => sum + p.durationMs + (p.hitStopMs ?? 0),
  0
);

export function getGhostUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(TOTAL_BASE_MS * scale);
}

// Precomputed deterministic pixel embers (avoids per-frame allocation)
const SOUL_PARTICLES = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  leftPct: ((i * 19 + 7) % 90) + 5,
  delayMs: (i * 105) % 1100,
  sizePx: i % 4 === 0 ? 8 : i % 2 === 0 ? 6 : 4,
  color: i % 4 === 0 ? '#FFF7ED' : i % 3 === 0 ? '#FDBA74' : i % 2 === 0 ? '#F97316' : '#EA580C',
}));

const IMPACT_SPARKS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2;
  const dist = 96 + (i % 3) * 34;
  return {
    id: i,
    tx: Math.round(Math.cos(angle) * dist),
    ty: Math.round(Math.sin(angle) * dist * 0.78),
    color: i % 3 === 0 ? '#FFF7ED' : i % 2 === 0 ? '#FDBA74' : '#F97316',
    size: i % 4 === 0 ? 10 : 6,
  };
});

// Precomputed right-leg charging particles for Phase 02
const LEG_CHARGE_PIXELS = [
  { dx: 10, dy: -46, size: 6, color: '#FFF7ED', delay: 0 },
  { dx: 26, dy: -36, size: 8, color: '#FDBA74', delay: 90 },
  { dx: 34, dy: -16, size: 6, color: '#F97316', delay: 160 },
  { dx: 14, dy: -10, size: 8, color: '#FB923C', delay: 40 },
  { dx: 22, dy: -28, size: 6, color: '#FEF3C7', delay: 130 },
  { dx: 40, dy: -26, size: 4, color: '#FDBA74', delay: 210 },
];

// Precomputed ground landing debris for Phase 07
const LANDING_PIXELS = [
  { dx: -54, dy: -6, size: 8, color: '#FDBA74' },
  { dx: -34, dy: -14, size: 6, color: '#F97316' },
  { dx: 36, dy: -10, size: 8, color: '#FB923C' },
  { dx: 58, dy: -6, size: 6, color: '#FEF3C7' },
  { dx: -16, dy: -8, size: 6, color: '#FFF7ED' },
  { dx: 18, dy: -12, size: 6, color: '#EA580C' },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

/**
 * High-detail nearest-neighbor close-up canvas for Phase 01 diagonal cut-in.
 * Draws directly from Ghost's new IMG_3397 / IMG_3398 HD pixel-art cutouts.
 */
const GhostHdCloseupCanvas: React.FC<{ variant: 'HELMET' | 'DRIVER' }> = ({ variant }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasW = variant === 'HELMET' ? 460 : 540;
  const canvasH = 300;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const src =
      variant === 'HELMET'
        ? GHOST_HD_POSE_ASSETS.idle.file
        : GHOST_HD_POSE_ASSETS.fin_01_eyecon_pull.file;
    const img = new Image();
    img.src = src;

    let rafId = 0;
    let alive = true;
    const startMs = performance.now();

    const draw = (now: number) => {
      if (!alive) return;
      const elapsed = now - startMs;
      const frame = Math.floor(elapsed / 95) % 8;

      ctx.clearRect(0, 0, canvasW, canvasH);
      ctx.imageSmoothingEnabled = false;

      // Retro pixel speed lines
      const streakCols = ['#9A3412', '#EA580C', '#F97316', '#FDBA74'];
      for (let i = 0; i < 8; i++) {
        const sy = 12 + i * 36;
        const sx = ((elapsed * 0.65 + i * 87) % (canvasW + 180)) - 180;
        ctx.fillStyle = streakCols[i % streakCols.length];
        ctx.globalAlpha = 0.28;
        ctx.fillRect(Math.round(sx), sy, 130 + (i % 3) * 48, 6);
      }
      ctx.globalAlpha = 1;

      if (img.complete && img.naturalWidth > 0) {
        const iw = img.naturalWidth;
        const ih = img.naturalHeight;

        // Tight crop isolating helmet/eyes on IDLE or Driver/Ore Eyecon on EYECON PULL
        const crop =
          variant === 'HELMET'
            ? { sx: Math.round(iw * 0.14), sy: 0, sw: Math.round(iw * 0.72), sh: Math.round(ih * 0.44) }
            : { sx: Math.round(iw * 0.04), sy: Math.round(ih * 0.24), sw: Math.round(iw * 0.90), sh: Math.round(ih * 0.50) };

        const fitScale = Math.min((canvasW * 0.96) / crop.sw, (canvasH * 0.96) / crop.sh);
        const rw = Math.round(crop.sw * fitScale);
        const rh = Math.round(crop.sh * fitScale);
        const driftX = variant === 'HELMET' ? Math.round(Math.sin(elapsed * 0.008) * 6) : Math.round(-Math.sin(elapsed * 0.008) * 6);
        const rx =
          variant === 'HELMET'
            ? Math.round((canvasW - rw) / 2) - 10 + driftX
            : Math.round((canvasW - rw) / 2) + 8 + driftX;
        const ry = Math.round((canvasH - rh) / 2) + (variant === 'HELMET' ? 8 : 6);

        // Spectral orange ghost echo behind close-up
        ctx.save();
        ctx.globalAlpha = 0.24;
        ctx.filter = 'sepia(1) saturate(5) hue-rotate(-14deg) brightness(1.3)';
        ctx.drawImage(
          img,
          crop.sx,
          crop.sy,
          crop.sw,
          crop.sh,
          rx + (variant === 'HELMET' ? -14 : 14),
          ry - 4,
          rw,
          rh
        );
        ctx.restore();

        // Crisp main pixel close-up
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, rx, ry, rw, rh);

        if (variant === 'DRIVER') {
          // Glowing Ore Eyecon flash & rotating pixel ring centered on the Driver
          const cx = rx + Math.round(rw * 0.34);
          const cy = ry + Math.round(rh * 0.58);
          const p = 6;
          const ringR = 56 + (frame % 4) * 12;
          for (let deg = 0; deg < 360; deg += 22.5) {
            const rad = ((deg + elapsed * 0.14) * Math.PI) / 180;
            const px = Math.round((cx + Math.cos(rad) * ringR) / p) * p;
            const py = Math.round((cy + Math.sin(rad) * ringR) / p) * p;
            ctx.fillStyle = deg % 45 === 0 ? '#FFF7ED' : '#F97316';
            ctx.fillRect(px, py, p * 1.4, p * 1.4);
          }
          // Driver orange flash core
          const pulse = 0.35 + 0.35 * Math.sin(elapsed * 0.022);
          ctx.save();
          ctx.globalAlpha = pulse;
          ctx.fillStyle = '#FEF3C7';
          ctx.fillRect(cx - 14, cy - 14, 28, 28);
          ctx.globalAlpha = pulse * 0.65;
          ctx.fillStyle = '#F97316';
          ctx.fillRect(cx - 26, cy - 8, 52, 16);
          ctx.fillRect(cx - 8, cy - 26, 16, 52);
          ctx.restore();
        } else {
          // Animated visor glint sweep + rising orange sparks
          const sweepX = Math.round(rx + (((elapsed * 0.45) % (rw + 60)) - 30));
          ctx.save();
          ctx.globalAlpha = 0.22;
          ctx.fillStyle = '#FEF3C7';
          ctx.fillRect(sweepX, ry + 10, 18, rh - 16);
          ctx.restore();

          const p = 6;
          [
            [rx + rw * 0.2, ry + rh * 0.22],
            [rx + rw * 0.82, ry + rh * 0.28],
            [rx + rw * 0.72, ry + rh * 0.1],
            [rx + rw * 0.16, ry + rh * 0.68],
          ].forEach(([sx, sy], idx) => {
            const step = (frame + idx) % 4;
            ctx.fillStyle = step === 0 ? '#FFF7ED' : step === 1 ? '#FDBA74' : '#F97316';
            ctx.fillRect(Math.round(sx), Math.round(sy - step * 8), p * 1.5, p * 1.5);
          });
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    img.onload = () => {
      if (alive) draw(performance.now());
    };
    rafId = window.requestAnimationFrame(draw);

    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
    };
  }, [variant, canvasW, canvasH]);

  return (
    <canvas
      ref={canvasRef}
      width={canvasW}
      height={canvasH}
      className="w-full h-full object-contain pointer-events-none select-none"
      style={{ imageRendering: 'pixelated' }}
    />
  );
};

const GhostHdActor: React.FC<{
  asset: GhostHdPoseAsset;
  displayHeight: number;
  flash?: boolean;
  afterimages?: number;
  afterDx?: number;
  afterDy?: number;
  scaleX?: number;
  scaleY?: number;
  rotateDeg?: number;
}> = ({
  asset,
  displayHeight,
  flash = false,
  afterimages = 0,
  afterDx = -24,
  afterDy = -8,
  scaleX = 1,
  scaleY = 1,
  rotateDeg = 0,
}) => {
  const aspect = asset.width / Math.max(1, asset.height);
  const w = Math.round(displayHeight * aspect);
  const h = Math.round(displayHeight);
  const left = -Math.round(w * asset.pivotX);
  const top = -Math.round(h * asset.pivotY);

  return (
    <div
      className="relative w-0 h-0 pointer-events-none"
      style={{
        transform: `rotate(${rotateDeg}deg) scale(${scaleX}, ${scaleY})`,
        transformOrigin: '0 0',
      }}
    >
      {Array.from({ length: afterimages }, (_, i) => {
        const step = i + 1;
        return (
          <img
            key={step}
            src={asset.file}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="absolute max-w-none pointer-events-none"
            style={{
              left: left + step * afterDx,
              top: top + step * afterDy,
              width: w,
              height: h,
              imageRendering: 'pixelated',
              opacity: Math.max(0.16, 0.38 - step * 0.1),
              filter: 'sepia(1) saturate(5) hue-rotate(-14deg) brightness(1.3)',
            }}
          />
        );
      })}
      <img
        src={asset.file}
        alt="Kamen Rider Ghost Ore Damashii"
        draggable={false}
        className="absolute max-w-none pointer-events-none z-10"
        style={{
          left,
          top,
          width: w,
          height: h,
          imageRendering: 'pixelated',
          filter: flash
            ? 'brightness(1.36) drop-shadow(0 0 18px rgba(254,243,199,0.95)) drop-shadow(0 0 30px rgba(249,115,22,0.9))'
            : 'drop-shadow(0 0 12px rgba(249,115,22,0.45))',
        }}
      />
    </div>
  );
};

export const GhostUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
  speedMultiplier = 1,
  targetEnemies,
  showExplosionInCutscene = false,
  allowAudio = true,
  onComplete,
}) => {
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [phaseProgress, setPhaseProgress] = useState(0);
  const [inHitStop, setInHitStop] = useState(false);
  const [viewportFitScale, setViewportFitScale] = useState(() =>
    typeof window !== 'undefined' ? Math.max(0.68, Math.min(1, window.innerHeight / 540)) : 1
  );
  const [audioMuted, setAudioMuted] = useState(
    () => !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      setViewportFitScale(Math.max(0.68, Math.min(1, window.innerHeight / 540)));
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const finishedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const mutedRef = useRef(audioMuted);
  mutedRef.current = audioMuted;
  const showExplosionRef = useRef(showExplosionInCutscene);
  showExplosionRef.current = showExplosionInCutscene;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const playedCuesRef = useRef<Set<string>>(new Set());

  const speedScale = speedMultiplier >= 2 ? 0.62 : 1;

  const stopAnyAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
  };

  const finishOnce = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    stopAnyAudio();
    onCompleteRef.current();
  };

  const playPhaseCue = (cue: NonNullable<GhostPhaseTiming['cue']>) => {
    if (playedCuesRef.current.has(cue)) return;
    playedCuesRef.current.add(cue);
    if (mutedRef.current || !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001) {
      return;
    }
    const configuredUrl =
      cue === 'driver'
        ? GHOST_AUDIO_CONFIG.driverActivateUrl
        : cue === 'charge'
          ? GHOST_AUDIO_CONFIG.omegaDriveChargeUrl
          : cue === 'kick'
            ? GHOST_AUDIO_CONFIG.omegaDriveKickUrl
            : cue === 'impact'
              ? GHOST_AUDIO_CONFIG.impactUrl
              : GHOST_AUDIO_CONFIG.dissipationUrl;

    if (configuredUrl) {
      try {
        stopAnyAudio();
        const a = new Audio(configuredUrl);
        a.volume = 0.72;
        audioRef.current = a;
        void a.play().catch(() => {
          soundFx.cutsceneCue(cue === 'impact' ? 'hit' : 'sparkle');
        });
        return;
      } catch {
        // Fallback cleanly to synth hook
      }
    }

    if (cue === 'charge') soundFx.ultimate();
    else if (cue === 'impact') {
      soundFx.cutsceneCue('hit');
      if (showExplosionRef.current) soundFx.explosion();
    } else if (cue === 'finish') {
      soundFx.explosion();
    } else {
      soundFx.cutsceneCue('sparkle');
    }
  };

  // Preload HD cutouts so phase switches are instant with zero pop-in
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const keys: Array<GhostHdPoseAsset['key']> = [
      'idle',
      'fin_01_eyecon_pull',
      'fin_02_prep',
      'fin_03_spirit_float',
      'fin_04_emblem_forming',
      'fin_05_kick_descending',
      'fin_06_impact',
      'fin_07_landing',
      'fin_08_victory',
      'fin_explosion',
    ];
    keys.forEach((k) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = GHOST_HD_POSE_ASSETS[k].file;
    });
  }, []);

  // Single delta-time requestAnimationFrame timeline (never drifts, never sticks, fires onComplete once)
  useEffect(() => {
    finishedRef.current = false;
    playedCuesRef.current.clear();

    const scaledPhases = GHOST_TIMELINE_PHASES.map((p) => ({
      ...p,
      dur: Math.round(p.durationMs * speedScale),
      stop: Math.round((p.hitStopMs ?? 0) * speedScale),
    }));

    let idx = 0;
    let phaseElapsed = 0;
    let lastTs = performance.now();

    if (scaledPhases[0].cue) {
      playPhaseCue(scaledPhases[0].cue);
    }

    const tick = (now: number) => {
      if (finishedRef.current) return;
      const dt = Math.min(80, Math.max(0, now - lastTs));
      lastTs = now;
      phaseElapsed += dt;

      let cur = scaledPhases[idx];
      while (cur && phaseElapsed >= cur.dur + cur.stop) {
        phaseElapsed -= cur.dur + cur.stop;
        idx += 1;
        if (idx >= scaledPhases.length) {
          finishOnce();
          return;
        }
        cur = scaledPhases[idx];
        if (cur.cue) playPhaseCue(cur.cue);
      }

      const active = scaledPhases[idx];
      const hittingStop = active.stop > 0 && phaseElapsed >= active.dur;
      setPhaseIdx(idx);
      setInHitStop(hittingStop);
      setPhaseProgress(Math.max(0, Math.min(1, phaseElapsed / Math.max(1, active.dur))));
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      stopAnyAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speedScale]);

  const primaryEnemy = useMemo(
    () => (targetEnemies && targetEnemies.length > 0 ? targetEnemies[0] : FALLBACK_CUTSCENE_ENEMY),
    [targetEnemies]
  );

  const phase = GHOST_TIMELINE_PHASES[phaseIdx] ?? GHOST_TIMELINE_PHASES[0];
  const t = phaseProgress;
  const e = easeOutCubic(t);
  const e2 = easeInOutQuad(t);

  // Derive continuous presentation-layer camera & actor choreography (does not touch combat coordinates)
  let camZoom = 1;
  let camPanX = 0;
  let camPanY = 0;
  let actorX = -110;
  let actorY = 0;
  let actorAsset: GhostHdPoseAsset = GHOST_HD_POSE_ASSETS.fin_01_eyecon_pull;
  let actorHeight = 205;
  let actorRotate = 0;
  let actorScaleX = 1;
  let actorScaleY = 1;
  let actorFlash = false;
  let actorAfterimages = 0;
  let enemyX = 136;
  let enemyAnim: 'IDLE' | 'DAMAGE' = 'IDLE';
  let shaking = false;
  let showEyeRing = false;
  let showKickTrail = false;
  let showFlash = false;
  let showRightLegCharge = false;
  let showImpactBurst = false;
  let showLandingDust = false;

  switch (phase.id) {
    case 'PHASE_01A_FLASH':
      camZoom = lerp(1.0, 1.12, e);
      actorAsset = GHOST_HD_POSE_ASSETS.fin_01_eyecon_pull;
      actorX = -12;
      actorY = 4;
      actorHeight = 228;
      actorFlash = t > 0.55;
      showEyeRing = true;
      break;
    case 'PHASE_01B_CUTIN':
      // Rendered by fullscreen diagonal split view below
      break;
    case 'PHASE_02_ACTIVATION':
      camZoom = lerp(1.04, 1.14, e2);
      camPanX = lerp(18, 36, e2);
      camPanY = lerp(8, 18, e2);
      actorAsset = t < 0.36 ? GHOST_HD_POSE_ASSETS.idle : GHOST_HD_POSE_ASSETS.fin_02_prep;
      actorHeight = t < 0.36 ? 210 : 186;
      actorX = -132;
      actorY = 0;
      showRightLegCharge = true;
      showEyeRing = true;
      break;
    case 'PHASE_03_LEAP':
      // Low-angle camera tracking upward leap
      camZoom = lerp(1.12, 1.16, e);
      camPanX = lerp(34, 8, e);
      camPanY = lerp(22, 34, e);
      actorAsset = GHOST_HD_POSE_ASSETS.fin_03_spirit_float;
      actorHeight = 216;
      actorX = lerp(-124, -84, e);
      actorY = lerp(-16, -98, e);
      actorAfterimages = 2;
      showEyeRing = true;
      break;
    case 'PHASE_04_PREP':
      // Dynamic three-quarter air shot with winged Eyecon forming
      camZoom = lerp(1.16, 1.22, e2);
      camPanX = lerp(8, -12, e2);
      camPanY = lerp(32, 20, e2);
      actorAsset = GHOST_HD_POSE_ASSETS.fin_04_emblem_forming;
      actorHeight = 226;
      actorX = lerp(-84, -56, e);
      actorY = lerp(-98, -108, e) + Math.sin(t * Math.PI) * -10;
      actorRotate = lerp(-6, 6, e2);
      actorAfterimages = 1;
      showEyeRing = true;
      break;
    case 'PHASE_05A_KICK_DIVE':
      // Side-tracking camera diving straight at enemy
      camZoom = lerp(1.18, 1.24, e);
      camPanX = lerp(-12, -56, e);
      camPanY = lerp(18, 4, e);
      actorAsset = GHOST_HD_POSE_ASSETS.fin_05_kick_descending;
      actorHeight = 208;
      actorX = lerp(-56, 62, e2);
      actorY = lerp(-112, -66, e2);
      actorAfterimages = 2;
      showKickTrail = true;
      shaking = t > 0.65;
      break;
    case 'PHASE_05B_KICK_IMPACT':
      // Impact close-up + brief freeze-frame emphasizing right boot contact with enemy chest
      camZoom = inHitStop ? 1.32 : lerp(1.26, 1.30, e);
      camPanX = -76;
      camPanY = 2;
      actorAsset = GHOST_HD_POSE_ASSETS.fin_06_impact;
      actorHeight = 214;
      actorX = lerp(70, 86, e);
      actorY = lerp(-66, -56, e);
      actorFlash = inHitStop || t < 0.25;
      actorAfterimages = 1;
      enemyX = lerp(136, 162, e);
      enemyAnim = 'DAMAGE';
      shaking = true;
      showKickTrail = true;
      showImpactBurst = true;
      showFlash = inHitStop || t < 0.22;
      break;
    case 'PHASE_06_IMPACT_FINISH':
      // Wide pullback showing enemy knocked back & Ghost's iconic back-turned explosion pose
      camZoom = lerp(1.22, 1.03, e);
      camPanX = lerp(-52, 0, e);
      camPanY = lerp(2, 0, e);
      actorAsset = GHOST_HD_POSE_ASSETS.fin_explosion;
      actorHeight = 228;
      actorX = lerp(-10, -28, e);
      actorY = 0;
      actorFlash = t < 0.16;
      enemyX = lerp(164, 206, e);
      enemyAnim = 'DAMAGE';
      shaking = t < 0.42;
      showImpactBurst = t < 0.65;
      showFlash = t < 0.14;
      break;
    case 'PHASE_07_LANDING':
      // Natural descent into three-point landing/slide with fading embers
      camZoom = lerp(1.03, 1.02, e);
      camPanX = lerp(-8, 4, e);
      camPanY = lerp(-2, 4, e);
      actorAsset = GHOST_HD_POSE_ASSETS.fin_07_landing;
      actorHeight = 164;
      actorX = lerp(-64, -92, e);
      actorY = t < 0.2 ? lerp(-34, 0, t / 0.2) : 0;
      actorScaleY = t > 0.15 && t < 0.42 ? 0.94 : 1;
      actorScaleX = t > 0.15 && t < 0.42 ? 1.06 : 1;
      enemyX = 192;
      enemyAnim = 'DAMAGE';
      showLandingDust = t > 0.12 && t < 0.9;
      break;
    case 'PHASE_08_COMPLETE':
      // Clean wide view, victory pose, OMEGA DRIVE COMPLETE
      camZoom = 1.0;
      camPanX = 0;
      camPanY = 0;
      actorAsset = GHOST_HD_POSE_ASSETS.fin_08_victory;
      actorHeight = 216;
      actorX = -96;
      actorY = 0;
      enemyX = 186;
      enemyAnim = 'DAMAGE';
      break;
  }

  const toggleMute = () => {
    soundFx.unlockAudio();
    const next = !audioMuted;
    setAudioMuted(next);
    if (next) stopAnyAudio();
  };

  const isCutIn = phase.id === 'PHASE_01B_CUTIN';
  const isComplete = phase.id === 'PHASE_08_COMPLETE';
  const isDimmed = phase.id !== 'PHASE_07_LANDING' && phase.id !== 'PHASE_08_COMPLETE';

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider Ghost Ore Omega Drive Finisher"
      className={`fixed inset-0 z-[100] overflow-hidden select-none flex flex-col justify-between bg-[#050406] ${
        shaking ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Spectral Battlefield Backdrop */}
      <div
        className="absolute inset-0 pointer-events-none transition-opacity duration-300"
        style={{
          background: isDimmed
            ? 'radial-gradient(circle at 52% 46%, rgba(249,115,22,0.28) 0%, rgba(24,10,4,0.94) 56%, #040305 100%)'
            : 'radial-gradient(circle at 46% 52%, rgba(234,88,12,0.16) 0%, rgba(14,10,9,0.86) 64%, #060507 100%)',
        }}
      />

      {/* Parallax Spectral Grid Horizon */}
      {!isCutIn && (
        <div
          className="absolute inset-x-0 bottom-0 h-[32%] pointer-events-none opacity-55"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(249,115,22,0.26) 1px, transparent 1px), linear-gradient(to bottom, rgba(251,146,60,0.34) 1px, transparent 1px)',
            backgroundSize: '44px 26px',
            transform: `perspective(360px) rotateX(62deg) translate3d(${Math.round(camPanX * 0.4)}px, ${Math.round(camPanY * 0.6)}px, 0)`,
            transformOrigin: 'bottom center',
          }}
        />
      )}

      {/* Rising Pixel Embers */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {SOUL_PARTICLES.map((p) => (
          <span
            key={p.id}
            className="absolute bottom-6 animate-ult-particle"
            style={{
              left: `${p.leftPct}%`,
              width: `${p.sizePx}px`,
              height: `${p.sizePx}px`,
              backgroundColor: p.color,
              opacity: isComplete ? 0.28 : 0.8,
              animationDelay: `${p.delayMs}ms`,
              boxShadow: `0 0 8px ${p.color}`,
            }}
          />
        ))}
      </div>

      {/* Audio Mute & Skip Controls */}
      <div className="absolute top-2.5 right-3 z-50 flex items-center gap-2">
        {allowAudio && (
          <button
            type="button"
            onClick={toggleMute}
            aria-label={audioMuted ? 'เปิดเสียงท่าไม้ตาย' : 'ปิดเสียงท่าไม้ตาย'}
            className="inline-flex items-center justify-center p-1.5 bg-[#0C0806]/90 hover:bg-orange-950/80 border border-orange-400/70 text-orange-200 cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          type="button"
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0C0806]/90 hover:bg-orange-600/80 border border-amber-300/80 text-amber-100 text-xs font-mono font-bold cursor-pointer transition-colors"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* ================================================================= */}
      {/* PHASE 01B — DIAGONAL PIXEL RIDER HEROES CUT-IN                    */}
      {/* ================================================================= */}
      {isCutIn ? (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#050304]">
          <div className="h-10 sm:h-14 bg-black border-b border-orange-500/60 flex items-center justify-center gap-2.5">
            <img
              src={GHOST_EMBLEM_URL}
              alt=""
              aria-hidden="true"
              className="w-6 h-6 sm:w-8 sm:h-8 object-contain"
              style={{ imageRendering: 'pixelated' }}
            />
            <span
              className="text-xs sm:text-xl font-bold tracking-[0.2em] text-amber-200"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAIGAN · ORE DAMASHII!
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#060304]">
            {/* Upper-Left: Ghost Helmet Close-Up */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#2E0F03] via-[#170904] to-[#080608]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-70"
                style={{
                  background:
                    'radial-gradient(circle at 26% 32%, rgba(249,115,22,0.68) 0%, rgba(194,65,12,0.22) 45%, transparent 72%)',
                }}
              />
              <div className="absolute left-[2%] sm:left-[5%] top-[1%] w-[58vw] max-w-[500px] h-[70%]">
                <GhostHdCloseupCanvas variant="HELMET" />
              </div>
            </div>

            {/* Lower-Right: Ghost Driver & Ore Eyecon Close-Up */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#431407] via-[#1C0B05] to-[#080509]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-75"
                style={{
                  background:
                    'radial-gradient(circle at 72% 66%, rgba(251,146,60,0.66) 0%, rgba(234,88,12,0.26) 44%, transparent 72%)',
                }}
              />
              <div className="absolute right-[2%] sm:right-[4%] bottom-[1%] w-[64vw] max-w-[560px] h-[68%]">
                <GhostHdCloseupCanvas variant="DRIVER" />
              </div>
            </div>

            {/* Diagonal Banner Slam */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[14deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="relative py-2 sm:py-3.5 border-y-4 border-[#FEF3C7] shadow-[0_0_44px_rgba(249,115,22,0.95)] overflow-hidden"
                  style={{
                    background:
                      'linear-gradient(90deg, #090607 0%, #9A3412 22%, #EA580C 48%, #F59E0B 78%, #FEF3C7 100%)',
                  }}
                >
                  <div className="relative flex items-center justify-center">
                    <span
                      className="text-2xl sm:text-4xl md:text-6xl font-black italic tracking-wide text-[#FFF7ED]"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '2.5px #090607',
                        textShadow: '5px 5px 0 #090607, 0 0 26px rgba(249,115,22,0.95)',
                      }}
                    >
                      ORE OMEGA DRIVE!
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="h-10 sm:h-14 bg-black border-t border-amber-400/60 flex items-center justify-center">
            <span
              className="text-xs sm:text-xl font-bold tracking-[0.2em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAMEN RIDER GHOST · ORE DAMASHII
            </span>
          </div>
        </div>
      ) : (
        /* ================================================================= */
        /* PHASES 01A & 02–08 — FULL BATTLEFIELD CINEMATIC STAGE             */
        /* ================================================================= */
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          {/* Top Phase Bar */}
          <div className="relative z-40 mx-3 sm:mx-8 mt-2.5 sm:mt-4 border border-orange-500/70 bg-[#0E0704]/88 px-3 sm:px-5 py-1 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-orange-300 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              <span>PHASE {phase.phaseNumber} · {phase.label}</span>
            </span>
            <span className="text-amber-200 pr-24">ORE DAMASHII</span>
          </div>

          {/* Camera-Tracked Presentation Stage (responsive landscape safe) */}
          <div
            className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden"
            style={{
              transform: `scale(${Number((camZoom * viewportFitScale).toFixed(3))}) translate3d(${camPanX}px, ${camPanY}px, 0)`,
              transformOrigin: 'center center',
            }}
          >
            {/* Background Eyecon Ring */}
            {showEyeRing && (
              <div
                className="absolute left-1/2 top-[48%] -translate-x-1/2 -translate-y-1/2 w-[260px] h-[260px] sm:w-[340px] sm:h-[340px] rounded-full border-2 border-orange-500/65 flex items-center justify-center animate-ult-ring pointer-events-none z-0"
                style={{
                  boxShadow:
                    'inset 0 0 42px rgba(234,88,12,0.34), 0 0 46px rgba(249,115,22,0.3)',
                }}
              >
                <img
                  src={GHOST_EMBLEM_URL}
                  alt=""
                  aria-hidden="true"
                  className="w-36 h-36 sm:w-48 sm:h-48 object-contain opacity-28"
                  style={{ imageRendering: 'pixelated' }}
                />
              </div>
            )}

            {/* Diagonal Kick Trail (Phase 05) */}
            {showKickTrail && (
              <div
                className="absolute w-[145%] h-10 sm:h-14 rotate-[18deg] pointer-events-none z-10"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(154,52,18,0.5) 20%, #EA580C 44%, #FDBA74 68%, #FFF7ED 84%, transparent 100%)',
                  boxShadow: '0 0 36px rgba(249,115,22,0.88)',
                  opacity: phase.id === 'PHASE_05B_KICK_IMPACT' ? 0.58 : 0.88,
                }}
              />
            )}

            {/* Enemy Object (preserved single instance on the right) */}
            {phase.id !== 'PHASE_01A_FLASH' && (
              <div
                className="absolute bottom-[56px] sm:bottom-[68px] left-1/2 z-20"
                style={{ transform: `translate3d(${enemyX}px, 0, 0)` }}
              >
                {phase.id !== 'PHASE_05B_KICK_IMPACT' && phase.id !== 'PHASE_06_IMPACT_FINISH' && (
                  <div
                    className="absolute -inset-3 rounded-full border-2 border-dashed border-orange-400/70 animate-spin pointer-events-none"
                    style={{ animationDuration: '2s' }}
                  />
                )}
                <div className={phase.id === 'PHASE_05B_KICK_IMPACT' ? 'animate-ult-monster-hit' : ''}>
                  {primaryEnemy.isRivalRider && primaryEnemy.charDef ? (
                    <PixelSprite
                      character={primaryEnemy.charDef}
                      mode="BATTLE"
                      anim={enemyAnim}
                      size={156}
                      flipX
                    />
                  ) : (
                    <PixelSprite
                      enemy={primaryEnemy.enemyDef ?? FALLBACK_CUTSCENE_ENEMY.enemyDef}
                      anim={enemyAnim}
                      size={156}
                      flipX={false}
                    />
                  )}
                </div>

                {/* Circular Spiritual Shockwave + Pixel Impact Sparks */}
                {showImpactBurst && (
                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-40">
                    <div
                      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-amber-200"
                      style={{
                        width: Math.round(lerp(60, 260, phase.id === 'PHASE_06_IMPACT_FINISH' ? e : e * 0.7)),
                        height: Math.round(lerp(60, 260, phase.id === 'PHASE_06_IMPACT_FINISH' ? e : e * 0.7)),
                        opacity: phase.id === 'PHASE_06_IMPACT_FINISH' ? 1 - e * 0.9 : 0.9,
                        boxShadow: '0 0 28px rgba(249,115,22,0.95)',
                      }}
                    />
                    {IMPACT_SPARKS.map((sp) => (
                      <span
                        key={sp.id}
                        className="absolute animate-ult-debris"
                        style={
                          {
                            width: sp.size,
                            height: sp.size,
                            backgroundColor: sp.color,
                            boxShadow: `0 0 10px ${sp.color}`,
                            '--dx': `${sp.tx}px`,
                            '--dy': `${sp.ty}px`,
                          } as React.CSSProperties
                        }
                      />
                    ))}
                    {showExplosionInCutscene && phase.id === 'PHASE_06_IMPACT_FINISH' && (
                      <div className="pointer-events-none -mt-10 -ml-10">
                        <PixelExplosionEffect
                          accentPrimary="#F97316"
                          accentSecondary="#FEF3C7"
                          hideLabel
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Kamen Rider Ghost Ore Damashii Actor */}
            <div
              className="absolute bottom-[62px] sm:bottom-[72px] left-1/2 z-30"
              style={{ transform: `translate3d(${actorX}px, ${actorY}px, 0)` }}
            >
              {/* Attached Right-Leg Orange Spiritual Energy (Phase 02) */}
              {showRightLegCharge && (
                <div className="absolute left-0 top-0 pointer-events-none z-40">
                  <div
                    className="absolute rounded-full border-2 border-orange-300/90 animate-pulse"
                    style={{
                      left: -18,
                      top: -58,
                      width: 46,
                      height: 46,
                      boxShadow: '0 0 22px rgba(249,115,22,0.95), inset 0 0 14px rgba(254,243,199,0.65)',
                    }}
                  />
                  {LEG_CHARGE_PIXELS.map((lp, idx) => (
                    <span
                      key={idx}
                      className="absolute animate-bounce"
                      style={{
                        left: lp.dx,
                        top: lp.dy,
                        width: lp.size,
                        height: lp.size,
                        backgroundColor: lp.color,
                        boxShadow: `0 0 8px ${lp.color}`,
                        animationDelay: `${lp.delay}ms`,
                      }}
                    />
                  ))}
                </div>
              )}

              {/* Ground Landing Impact Pixels (Phase 07) */}
              {showLandingDust && (
                <div className="absolute left-0 top-0 pointer-events-none z-40">
                  <div
                    className="absolute rounded-full border-2 border-amber-200/80"
                    style={{
                      left: -Math.round(lerp(24, 96, e)),
                      top: -10,
                      width: Math.round(lerp(48, 192, e)),
                      height: 18,
                      opacity: 1 - e,
                    }}
                  />
                  {LANDING_PIXELS.map((dp, idx) => (
                    <span
                      key={idx}
                      className="absolute"
                      style={{
                        left: Math.round(dp.dx * lerp(0.5, 1.3, e)),
                        top: Math.round(dp.dy - e * 14),
                        width: dp.size,
                        height: dp.size,
                        backgroundColor: dp.color,
                        opacity: 1 - e,
                      }}
                    />
                  ))}
                </div>
              )}

              {/* Single Crisp Nearest-Neighbor Ghost Sprite */}
              <GhostHdActor
                asset={actorAsset}
                displayHeight={actorHeight}
                flash={actorFlash}
                afterimages={actorAfterimages}
                rotateDeg={actorRotate}
                scaleX={actorScaleX}
                scaleY={actorScaleY}
              />
            </div>

            {/* Phase 05 / Phase 08 On-Screen Callouts */}
            {(phase.id === 'PHASE_05B_KICK_IMPACT' || isComplete) && (
              <div className="absolute top-[8%] left-1/2 -translate-x-1/2 z-40 pointer-events-none text-center animate-ult-hit-pop whitespace-nowrap">
                <div
                  className={`${
                    isComplete ? 'text-xl sm:text-3xl md:text-4xl' : 'text-2xl sm:text-4xl md:text-5xl'
                  } font-black italic tracking-wider text-[#FFF7ED]`}
                  style={{
                    fontFamily: 'var(--font-display)',
                    WebkitTextStroke: '2px #090607',
                    textShadow: '4px 4px 0 #090607, 0 0 24px rgba(249,115,22,1)',
                  }}
                >
                  {isComplete ? 'OMEGA DRIVE COMPLETE' : 'ORE OMEGA DRIVE!'}
                </div>
              </div>
            )}
          </div>

          {/* Short Orange-White Impact Flash */}
          {showFlash && (
            <div
              className="absolute inset-0 pointer-events-none z-40"
              style={{
                background:
                  'radial-gradient(circle at 60% 54%, rgba(255,247,237,0.78) 0%, rgba(253,186,116,0.44) 24%, rgba(234,88,12,0.22) 50%, transparent 72%)',
              }}
            />
          )}

          {/* Bottom Subtitle Bar */}
          <div className="relative z-40 mx-3 sm:mx-8 mb-2.5 sm:mb-4 border border-orange-500/80 bg-[#0E0704]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between">
            <span
              className="text-xs sm:text-base font-bold tracking-[0.14em] text-orange-300"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {phase.banner}
            </span>
            <span className="text-[10px] sm:text-xs font-mono font-bold text-amber-200">
              {isComplete ? 'RESTORING BATTLE' : 'ORE OMEGA DRIVE'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
