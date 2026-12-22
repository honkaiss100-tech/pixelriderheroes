import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import {
  preloadWFinisherAssets,
  W_CLOSEUP_ASSETS,
  W_EMBLEM_URL,
  W_FULL_FRAMES,
  W_HALF_DIMENSIONS,
  W_HALF_LAYERS,
  WFullPoseKey,
} from '../data/wHdAssets';
import { soundFx } from '../utils/soundFx';
import { FALLBACK_CUTSCENE_ENEMY } from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

// Deterministic 14.0-second 8-phase cinematic timeline for Kamen Rider W — Joker Extreme
export const W_ULTIMATE_DURATION_MS = 14000;

export function getWUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(W_ULTIMATE_DURATION_MS * scale);
}

type WPhaseId =
  | 'CUTIN'
  | 'MAX_DRIVE'
  | 'CYCLONE_AWAKENING'
  | 'VERTICAL_ASCENSION'
  | 'HALF_SEPARATION'
  | 'AERIAL_KICK'
  | 'TWO_STAGE_IMPACT'
  | 'RECOMBINATION_FINISH';

interface PhaseSpec {
  id: WPhaseId;
  start: number;
  end: number;
  label: string;
  sub: string;
}

const PHASES: PhaseSpec[] = [
  { id: 'CUTIN', start: 0, end: 1200, label: '01 · SIGNATURE CUT-IN', sub: 'CYCLONE! JOKER!' },
  { id: 'MAX_DRIVE', start: 1200, end: 3000, label: '02 · MAXIMUM DRIVE', sub: 'JOKER! MAXIMUM DRIVE!' },
  { id: 'CYCLONE_AWAKENING', start: 3000, end: 4800, label: '03 · CYCLONE AWAKENING', sub: 'RISING EMERALD WIND' },
  { id: 'VERTICAL_ASCENSION', start: 4800, end: 6500, label: '04 · VERTICAL ASCENSION', sub: 'SUPERNATURAL LIFT' },
  { id: 'HALF_SEPARATION', start: 6500, end: 8200, label: '05 · HALF-BODY SEPARATION', sub: 'ONE BODY · TWO HALVES' },
  { id: 'AERIAL_KICK', start: 8200, end: 10000, label: '06 · JOKER EXTREME KICK', sub: 'DIAGONAL TORNADO DIVE' },
  { id: 'TWO_STAGE_IMPACT', start: 10000, end: 11800, label: '07 · TWO-STAGE IMPACT', sub: 'CYCLONE → JOKER BURST' },
  { id: 'RECOMBINATION_FINISH', start: 11800, end: 14000, label: '08 · RECOMBINATION & FINISH', sub: 'COUNT UP YOUR SINS!' },
];

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
const easeInCubic = (t: number) => Math.pow(clamp(t), 3);
const easeInQuad = (t: number) => {
  const x = clamp(t);
  return x * x;
};
const easeInOutQuad = (t: number) => {
  const x = clamp(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
};

function getPhase(ms: number): { index: number; spec: PhaseSpec; local: number } {
  for (let i = 0; i < PHASES.length; i++) {
    const p = PHASES[i];
    if (ms < p.end || i === PHASES.length - 1) {
      const local = clamp((ms - p.start) / (p.end - p.start));
      return { index: i, spec: p, local };
    }
  }
  return { index: 0, spec: PHASES[0], local: 0 };
}

// High-clarity tornado & shockwave canvas resolution
const WIND_W = 960;
const WIND_H = 540;

const SKYLINE_BUILDINGS = Array.from({ length: 24 }, (_, i) => ({
  x: (i * 22) % 528 - 16,
  w: 14 + ((i * 7) % 14),
  h: 40 + ((i * 29 + 11) % 68),
  isTower: i === 11,
}));

const SPEED_STREAKS = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  offsetPct: (i * 13 + 5) % 100,
  lengthPx: 80 + ((i * 37) % 140),
  thickness: i % 3 === 0 ? 3 : 2,
  phase: (i * 0.19) % 1,
  color: i % 3 === 0 ? '#C084FC' : i % 2 === 0 ? '#4ADE80' : '#E2E8F0',
}));

const SEAM_SPARKS = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  yPct: 12 + ((i * 9) % 76),
  dir: i % 2 === 0 ? -1 : 1,
  phase: (i * 0.27) % 1,
  size: i % 3 === 0 ? 5 : 3,
  color: i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? '#4ADE80' : '#C084FC',
}));

interface WindState {
  originX: number; // 0..WIND_W
  originY: number; // 0..WIND_H
  tiltRad: number; // 0 = vertical upward funnel, -0.77 rad = aligned w/ -44deg dive
  length: number;
  baseRadius: number;
  topRadius: number;
  intensity: number; // 0..1
  purpleMix: number; // 0..1 restrained purple Joker accent ribbon
  burstProgress: number; // 0 = none, 0..1 expanding shockwave burst
  burstColor: 'emerald' | 'purple' | 'dual';
  burstX: number;
  burstY: number;
  spinPhase: number;
  debrisAmt: number;
  dissipate: number; // 0..1 fade out
}

// Smooth tapered helical wind ribbons (reads clearly as swirling cyclone wind, NOT confetti squares!)
function drawTornadoLayer(
  ctx: CanvasRenderingContext2D,
  state: WindState,
  pass: 'rear' | 'front'
) {
  ctx.clearRect(0, 0, WIND_W, WIND_H);
  const alphaScale = clamp(state.intensity * (1 - state.dissipate));

  if (alphaScale > 0.01) {
    ctx.save();
    ctx.translate(state.originX, state.originY);
    ctx.rotate(state.tiltRad);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const halfLen = state.length * 0.5;
    const ribbonCount = 5;
    const steps = 96;

    // Subtle soft atmospheric wind column glow in rear pass
    if (pass === 'rear') {
      const grad = ctx.createLinearGradient(0, halfLen, 0, -halfLen);
      grad.addColorStop(0, `rgba(16, 185, 129, ${(0.04 * alphaScale).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(34, 197, 94, ${(0.18 * alphaScale).toFixed(3)})`);
      grad.addColorStop(1, `rgba(147, 51, 234, ${(0.10 * alphaScale * state.purpleMix).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-state.baseRadius * 0.9, halfLen);
      ctx.lineTo(state.baseRadius * 0.9, halfLen);
      ctx.lineTo(state.topRadius * 0.9, -halfLen);
      ctx.lineTo(-state.topRadius * 0.9, -halfLen);
      ctx.closePath();
      ctx.fill();
    }

    // Draw continuous sweeping helical ribbon arcs split cleanly by depth (cos(theta))
    for (let r = 0; r < ribbonCount; r++) {
      const isPurple = r === 4 && state.purpleMix > 0.1;
      const isCoreWhite = r === 0;
      const phaseOffset = (r / ribbonCount) * Math.PI * 2;
      const speedMult = 1 + (r % 2) * 0.22;
      const twists = 2.4 + (r % 3) * 0.3;

      let prevX = 0;
      let prevY = 0;
      let drawing = false;

      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const yLocal = lerp(halfLen, -halfLen, u);
        const radius = lerp(state.baseRadius, state.topRadius, u);
        const envelope = Math.sin(u * Math.PI);
        const theta = state.spinPhase * speedMult + phaseOffset + u * twists * Math.PI * 2;
        const depth = Math.cos(theta); // -1 rear, +1 front
        const xLocal = Math.sin(theta) * radius;

        const inPass = pass === 'rear' ? depth <= 0.12 : depth > -0.08;

        if (!inPass || envelope < 0.08) {
          drawing = false;
          continue;
        }

        if (drawing) {
          const depthFactor = pass === 'rear' ? 0.38 + (depth + 1) * 0.18 : 0.65 + depth * 0.35;
          const widthBase = isCoreWhite ? 5.2 : isPurple ? 6.2 : 8.5;
          ctx.lineWidth = Math.max(1.5, widthBase * (0.28 + 0.9 * envelope));

          if (isPurple) {
            ctx.strokeStyle =
              depth > 0.45
                ? `rgba(232, 121, 249, ${(depthFactor * alphaScale * state.purpleMix * 0.86).toFixed(3)})`
                : `rgba(147, 51, 234, ${(depthFactor * alphaScale * state.purpleMix * 0.78).toFixed(3)})`;
          } else if (isCoreWhite) {
            ctx.strokeStyle =
              depth > 0.25
                ? `rgba(236, 253, 245, ${(depthFactor * alphaScale * 0.82).toFixed(3)})`
                : `rgba(110, 231, 183, ${(depthFactor * alphaScale * 0.68).toFixed(3)})`;
          } else {
            ctx.strokeStyle =
              depth > 0.15
                ? `rgba(74, 222, 128, ${(depthFactor * alphaScale * 0.78).toFixed(3)})`
                : `rgba(16, 185, 129, ${(depthFactor * alphaScale * 0.62).toFixed(3)})`;
          }

          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(xLocal, yLocal);
          ctx.stroke();
        }

        prevX = xLocal;
        prevY = yLocal;
        drawing = true;
      }
    }

    // Small restrained pixel wind sparks orbiting strictly along the outer edge (12 total max)
    const sparkCount = Math.round(6 + 6 * state.debrisAmt);
    for (let p = 0; p < sparkCount; p++) {
      const pu = ((p * 0.173 + state.spinPhase * 0.08) % 1 + 1) % 1;
      const py = lerp(halfLen * 0.9, -halfLen * 0.9, pu);
      const pr = lerp(state.baseRadius, state.topRadius, pu) * (1.05 + ((p * 17) % 20) / 100);
      const pTheta = state.spinPhase * (1.1 + (p % 2) * 0.25) + p * 1.9;
      const pDepth = Math.cos(pTheta);
      if (pass === 'rear' && pDepth > 0) continue;
      if (pass === 'front' && pDepth <= 0) continue;

      const px = Math.sin(pTheta) * pr;
      const sz = p % 3 === 0 ? 6 : 4;
      ctx.globalAlpha = clamp(alphaScale * (pass === 'rear' ? 0.35 : 0.85) * Math.sin(pu * Math.PI));
      ctx.fillStyle = p % 4 === 0 && state.purpleMix > 0.2 ? '#C084FC' : p % 2 === 0 ? '#FFFFFF' : '#6EE7B7';
      ctx.fillRect(Math.round(px - sz / 2), Math.round(py - sz / 2), sz, sz);
    }

    ctx.restore();
  }

  // Hollow crisp shockwave slash arcs centered on ENEMY (drawn in REAR pass so W stays crystal clear in front!)
  if (pass === 'rear' && state.burstProgress > 0 && state.burstProgress < 1) {
    const bp = state.burstProgress;
    const inv = 1 - bp;
    const cx = state.burstX;
    const cy = state.burstY;

    ctx.save();
    ctx.globalAlpha = clamp(inv);

    const drawHollowRing = (rx: number, ry: number, color: string, lineWidth: number, alpha: number) => {
      if (rx <= 2 || alpha <= 0.02) return;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, -0.35, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.globalAlpha = clamp(alpha);
      ctx.stroke();
    };

    // Brief central impact flash glow (never opaque enough to hide silhouettes)
    if (bp < 0.35) {
      const flashA = (1 - bp / 0.35) * 0.55;
      const radGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 150);
      radGrad.addColorStop(0, `rgba(255,255,255,${flashA.toFixed(3)})`);
      radGrad.addColorStop(
        0.45,
        state.burstColor === 'purple'
          ? `rgba(192,132,252,${(flashA * 0.7).toFixed(3)})`
          : `rgba(74,222,128,${(flashA * 0.7).toFixed(3)})`
      );
      radGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = radGrad;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 150, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state.burstColor === 'emerald' || state.burstColor === 'dual') {
      drawHollowRing(24 + easeOutCubic(bp) * 190, 18 + easeOutCubic(bp) * 135, '#4ADE80', 10 * inv + 2, inv * 0.92);
      drawHollowRing(18 + easeOutCubic(bp) * 130, 14 + easeOutCubic(bp) * 95, '#ECFDF5', 5 * inv + 1, inv * 0.85);
    }
    if (state.burstColor === 'purple' || state.burstColor === 'dual') {
      const extra = state.burstColor === 'dual' ? 28 : 0;
      drawHollowRing(22 + easeOutCubic(bp) * (175 + extra), 16 + easeOutCubic(bp) * (125 + extra), '#C084FC', 11 * inv + 2, inv * 0.95);
      drawHollowRing(16 + easeOutCubic(bp) * (115 + extra), 12 + easeOutCubic(bp) * (82 + extra), '#F5D0FE', 5 * inv + 1, inv * 0.85);
    }

    // Sharp radial slash spikes bursting cleanly outward
    const spikes = 14;
    ctx.lineCap = 'round';
    for (let i = 0; i < spikes; i++) {
      const ang = (i / spikes) * Math.PI * 2 + (state.burstColor === 'purple' ? 0.22 : 0);
      const r0 = 26 + easeOutCubic(bp) * 65;
      const r1 = r0 + 28 + (i % 3) * 26 * inv;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0 * 0.85);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.85);
      ctx.strokeStyle =
        state.burstColor === 'emerald'
          ? i % 3 === 0 ? '#FFFFFF' : '#4ADE80'
          : state.burstColor === 'purple'
            ? i % 3 === 0 ? '#FFFFFF' : '#E879F9'
            : i % 2 === 0 ? '#4ADE80' : '#C084FC';
      ctx.lineWidth = (i % 2 === 0 ? 4.5 : 3) * inv + 1;
      ctx.globalAlpha = clamp(inv * 0.95);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export const WUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
  speedMultiplier = 1,
  targetEnemies,
  allowAudio = true,
  onComplete,
}) => {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [audioMuted, setAudioMuted] = useState(
    () => !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001
  );
  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;

  const completedRef = useRef(false);
  const firedCuesRef = useRef<Set<string>>(new Set());
  const rearWindRef = useRef<HTMLCanvasElement | null>(null);
  const frontWindRef = useRef<HTMLCanvasElement | null>(null);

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

  useEffect(() => {
    void preloadWFinisherAssets();
  }, []);

  useEffect(() => {
    completedRef.current = false;
    firedCuesRef.current.clear();
    setElapsedMs(0);

    const startTime = performance.now();
    let rafId = 0;

    const fireOnce = (key: string, fn: () => void) => {
      if (firedCuesRef.current.has(key)) return;
      firedCuesRef.current.add(key);
      if (allowAudio && !audioMutedRef.current && soundFx.getEffectiveVolume('ultimate') > 0.001) {
        fn();
      }
    };

    const tick = (now: number) => {
      if (completedRef.current) return;
      const realElapsed = now - startTime;
      const storyMs = Math.min(W_ULTIMATE_DURATION_MS, realElapsed / scale);

      if (storyMs >= 40) fireOnce('cutin', () => soundFx.ultimate());
      if (storyMs >= 1320) fireOnce('driver', () => soundFx.cutsceneCue('sparkle'));
      if (storyMs >= 2180) fireOnce('maxdrive', () => soundFx.ultimate());
      if (storyMs >= 3120) fireOnce('wind', () => soundFx.cutsceneCue('sparkle'));
      if (storyMs >= 4920) fireOnce('lift', () => soundFx.cutsceneCue('sparkle'));
      if (storyMs >= 6480) fireOnce('split', () => soundFx.ultimate());
      if (storyMs >= 8260) fireOnce('launch', () => soundFx.cutsceneCue('sparkle'));
      if (storyMs >= 10000) fireOnce('hit1', () => soundFx.cutsceneCue('hit'));
      if (storyMs >= 10420) fireOnce('hit2', () => soundFx.explosion());
      if (storyMs >= 11850) fireOnce('recombine', () => soundFx.cutsceneCue('sparkle'));
      if (storyMs >= 12920) fireOnce('land', () => soundFx.cutsceneCue('hit'));
      if (storyMs >= 13380) fireOnce('finish', () => soundFx.cutsceneCue('victory'));

      setElapsedMs(storyMs);

      if (storyMs >= W_ULTIMATE_DURATION_MS) {
        finishOnce();
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale, allowAudio]);

  // Brief ~80ms visual hit-stop on Cyclone & Joker impact beats
  let effectiveMs = elapsedMs;
  const hitStop1 = elapsedMs >= 10010 && elapsedMs < 10090;
  const hitStop2 = elapsedMs >= 10430 && elapsedMs < 10510;
  if (hitStop1) effectiveMs = 10010;
  else if (hitStop2) effectiveMs = 10430;

  const { index: phaseIdx, spec: currentPhase, local } = getPhase(effectiveMs);

  const heroBaseX = -22;
  const enemyBaseX = 24;
  const groundY = 14;

  // Unified camera state
  let camScale = 1.0;
  let camPanX = 0;
  let camPanY = 0;
  let camTiltDeg = 0;
  let shakeX = 0;
  let shakeY = 0;

  let altitudePx = 0;
  let groundOpacity = 1;

  // Actor state (SPLIT_SHEAR matches user's IMG_3305_119ad7c2.jpeg exact diagonal staggered split!)
  let actorMode: 'HIDDEN' | 'FULL' | 'SPLIT_SHEAR' = 'FULL';
  let fullPose: WFullPoseKey = 'f01_stance';
  let actorX = heroBaseX;
  let actorY = groundY;
  let actorScale = 1.0;

  // Exact independent half-body shear geometry
  let splitGapPx = 0; // horizontal separation across central seam (opens briefly during Phase 05 cleave, then locks flush for shear!)
  let splitShearPx = 0; // Cyclone slides UP (-Y), Joker slides DOWN (+Y) along exact straight vertical seam!
  let splitRotDeg = 0; // 0 = upright facing camera, -44 = diagonal Joker Extreme dive (head upper-left, feet lower-right!)
  let seamGlow = 0;
  let showSplitAfterimages = false;
  let driverCloseupAlpha = 0;

  // Impact & enemy state
  let enemyHitPhase: 'NONE' | 'CYCLONE' | 'JOKER' | 'RECOIL' = 'NONE';
  let flashAlpha = 0;
  let flashColor = 'rgba(255,255,255,0.5)';
  let showLandingDust = false;
  let showSpeedLines = false;
  let showExtremeBanner = false;
  let showCyclonePop = false;
  let showJokerPop = false;

  const worldPctToWindX = (pctX: number) => WIND_W * 0.5 + (pctX / 100) * WIND_W;
  const worldPctToWindY = (pctY: number) => WIND_H * 0.5 + (pctY / 100) * WIND_H;
  const continuousSpin = (effectiveMs / 1000) * 8.2;

  const wind: WindState = {
    originX: worldPctToWindX(heroBaseX),
    originY: worldPctToWindY(groundY),
    tiltRad: 0,
    length: 180,
    baseRadius: 56,
    topRadius: 112,
    intensity: 0,
    purpleMix: 0.18,
    burstProgress: 0,
    burstColor: 'dual',
    burstX: worldPctToWindX(enemyBaseX),
    burstY: worldPctToWindY(groundY - 6),
    spinPhase: continuousSpin,
    debrisAmt: 0.4,
    dissipate: 0,
  };

  if (currentPhase.id === 'CUTIN') {
    actorMode = 'HIDDEN';
    wind.intensity = 0;
  } else if (currentPhase.id === 'MAX_DRIVE') {
    if (local < 0.52) {
      driverCloseupAlpha = 1;
      actorMode = 'HIDDEN';
      camScale = 1.06;
    } else {
      const t = (local - 0.52) / 0.48;
      driverCloseupAlpha = Math.max(0, 1 - t * 3.5);
      actorMode = 'FULL';
      if (t < 0.25) fullPose = 'f01_stance';
      else if (t < 0.5) fullPose = 'f02_memory_hold';
      else if (t < 0.78) fullPose = 'f03_memory_insert';
      else fullPose = 'f04_max_drive';
      camScale = lerp(1.22, 1.04, easeOutCubic(t));
      camPanX = lerp(12, 8, t);
      camPanY = lerp(-4, -2, t);
      wind.originX = worldPctToWindX(actorX);
      wind.originY = worldPctToWindY(actorY + 2);
      wind.intensity = lerp(0, 0.3, t);
      wind.length = lerp(75, 145, t);
      wind.baseRadius = 46;
      wind.topRadius = 74;
      wind.purpleMix = 0.3;
    }
  } else if (currentPhase.id === 'CYCLONE_AWAKENING') {
    actorMode = 'FULL';
    fullPose = local < 0.48 ? 'f05_wind_swirl' : 'f06_arms_open';
    camScale = lerp(1.04, 1.15, easeInOutQuad(local));
    camPanX = lerp(8, 12, local);
    camPanY = lerp(-2, -6, local);
    actorX = heroBaseX;
    actorY = groundY;
    wind.originX = worldPctToWindX(actorX);
    wind.originY = worldPctToWindY(actorY - 2);
    wind.tiltRad = 0;
    wind.length = lerp(145, 310, easeOutCubic(local));
    wind.baseRadius = lerp(52, 74, local);
    wind.topRadius = lerp(82, 152, local);
    wind.intensity = lerp(0.32, 0.95, easeOutCubic(local));
    wind.purpleMix = lerp(0.25, 0.36, local);
    wind.debrisAmt = lerp(0.3, 1.0, local);
  } else if (currentPhase.id === 'VERTICAL_ASCENSION') {
    actorMode = 'FULL';
    if (local < 0.16) fullPose = 'f07_levitate_front';
    else if (local < 0.32) fullPose = 'f08_levitate_angle';
    else if (local < 0.48) fullPose = 'f09_levitate_wide';
    else if (local < 0.66) fullPose = 'f10_levitate_scarf';
    else if (local < 0.84) fullPose = 'f11_levitate_high';
    else fullPose = 'f12_split_beam';

    const rise = easeInOutQuad(local);
    actorX = lerp(heroBaseX, -4, rise);
    actorY = lerp(groundY, -4, rise);
    altitudePx = rise * 210;
    groundOpacity = clamp(1 - rise * 1.45);
    seamGlow = local > 0.78 ? easeOutCubic((local - 0.78) / 0.22) : 0;

    camScale = lerp(1.15, 1.24, rise);
    camPanX = lerp(12, 2, rise);
    camPanY = lerp(-6, 4, rise);
    camTiltDeg = lerp(0, -1.6, rise);
    showSpeedLines = local > 0.25;

    wind.originX = worldPctToWindX(actorX);
    wind.originY = worldPctToWindY(actorY + 3);
    wind.tiltRad = lerp(0, 0.04, rise);
    wind.length = lerp(310, 440, rise);
    wind.baseRadius = lerp(64, 54, rise);
    wind.topRadius = lerp(148, 122, rise);
    wind.intensity = 1.0;
    wind.purpleMix = lerp(0.36, 0.54, rise);
    wind.debrisAmt = 0.85;
  } else if (currentPhase.id === 'HALF_SEPARATION') {
    // True vertical half-body separation!
    // Stage 1 (0..42%): upright cleave opens clean horizontal gap (0 -> 22px) so both independent halves are unmistakably visible.
    // Stage 2 (42..100%): halves lock along glowing straight seam (gap -> 0px) while shearing vertically
    //   (Cyclone UP -44px, Joker DOWN +44px) and starting to tilt toward -12deg, morphing right into IMG_3305!
    actorMode = 'SPLIT_SHEAR';
    actorX = -4;
    actorY = -3;
    actorScale = 1.18;
    altitudePx = 220;
    groundOpacity = 0;
    seamGlow = 1;

    if (local < 0.42) {
      const t = easeOutCubic(local / 0.42);
      splitGapPx = lerp(0, 22, t);
      splitShearPx = lerp(0, 6, t);
      splitRotDeg = 0;
    } else {
      const t = easeInOutQuad((local - 0.42) / 0.58);
      splitGapPx = lerp(22, 0, t);
      splitShearPx = lerp(6, 44, t);
      splitRotDeg = lerp(0, -14, t);
    }

    camScale = lerp(1.24, 1.32, easeInOutQuad(local));
    camPanX = 2;
    camPanY = 2;
    camTiltDeg = lerp(-1.6, -2.2, local);

    wind.originX = worldPctToWindX(actorX);
    wind.originY = worldPctToWindY(actorY);
    wind.tiltRad = lerp(0.04, -0.22, local > 0.6 ? (local - 0.6) / 0.4 : 0);
    wind.length = 410;
    wind.baseRadius = 86;
    wind.topRadius = 118;
    wind.intensity = 0.92;
    wind.purpleMix = 0.68;
    wind.debrisAmt = 0.8;
  } else if (currentPhase.id === 'AERIAL_KICK') {
    // EXACT IMG_3305_119ad7c2.jpeg staggered diagonal Rider Kick!
    // Rotated -44deg counter-clockwise: head upper-left, both straight legs drive diagonally down-right into enemy!
    // Cyclone (green + silver scarf) slides UP-LEFT along seam; Joker (black/purple) slides DOWN-RIGHT leading the kick!
    actorMode = 'SPLIT_SHEAR';
    showSplitAfterimages = true;
    showSpeedLines = true;
    altitudePx = lerp(220, 90, local);
    groundOpacity = clamp((local - 0.52) * 1.6);

    const rotT = easeOutCubic(clamp(local * 2.2));
    splitRotDeg = lerp(-14, -44, rotT);
    splitGapPx = 0;
    splitShearPx = lerp(44, 52, easeInOutQuad(clamp(local * 1.3)));
    seamGlow = 1;

    const diveT = easeInCubic(local);
    actorX = lerp(-10, enemyBaseX - 10, diveT);
    actorY = lerp(-16, groundY - 8, diveT);
    actorScale = lerp(1.18, 1.24, diveT);

    camScale = lerp(1.28, 1.18, local);
    camPanX = lerp(4, -12, easeInOutQuad(local));
    camPanY = lerp(5, -2, easeInOutQuad(local));
    camTiltDeg = lerp(-2.2, -3.5, local);

    // Same continuous tornado smoothly pivots onto exact -44deg diagonal kick axis!
    wind.originX = worldPctToWindX(actorX);
    wind.originY = worldPctToWindY(actorY);
    wind.tiltRad = lerp(-0.22, -0.77, easeOutCubic(clamp(local * 1.75)));
    wind.length = lerp(410, 500, local);
    wind.baseRadius = 82;
    wind.topRadius = 56;
    wind.intensity = 1.0;
    wind.purpleMix = 0.85;
    wind.debrisAmt = 0.9;
  } else if (currentPhase.id === 'TWO_STAGE_IMPACT') {
    // Stage 1 (10.00–10.42s): Emerald Cyclone burst; Stage 2 (10.42–11.80s): Purple Joker burst
    actorMode = 'SPLIT_SHEAR';
    altitudePx = 60;
    groundOpacity = 0.9;
    showSpeedLines = local < 0.32;
    const isStage2 = effectiveMs >= 10420;
    const stage1T = clamp((effectiveMs - 10000) / 420);
    const stage2T = clamp((effectiveMs - 10420) / 1380);

    splitRotDeg = -44;
    splitGapPx = isStage2 ? easeOutCubic(stage2T) * 14 : 0;
    splitShearPx = isStage2 ? lerp(52, 38, stage2T) : 52;
    seamGlow = isStage2 ? Math.max(0.3, 1 - stage2T * 0.7) : 1;

    // Hold W's diagonal sheared strike cleanly in front of the enemy contact explosion!
    actorX = isStage2 ? lerp(enemyBaseX - 10, enemyBaseX - 17, easeOutCubic(stage2T)) : enemyBaseX - 10;
    actorY = isStage2 ? lerp(groundY - 8, groundY - 14, easeOutCubic(stage2T)) : groundY - 8;
    actorScale = 1.24;

    enemyHitPhase = isStage2 ? (stage2T < 0.65 ? 'JOKER' : 'RECOIL') : 'CYCLONE';
    showCyclonePop = !isStage2 || stage2T < 0.35;
    showJokerPop = isStage2 && stage2T < 0.82;
    showExtremeBanner = isStage2 && stage2T > 0.08 && stage2T < 0.88;

    camScale = isStage2 ? lerp(1.22, 1.12, stage2T) : 1.22;
    camPanX = -13;
    camPanY = -2;
    camTiltDeg = isStage2 ? lerp(-3.0, -0.8, stage2T) : -3.5;

    if (hitStop1 || (effectiveMs >= 10090 && effectiveMs < 10260)) {
      const mag = hitStop1 ? 8 : 5 * (1 - (effectiveMs - 10090) / 170);
      shakeX = Math.sin(effectiveMs * 0.19) * mag;
      shakeY = Math.cos(effectiveMs * 0.24) * mag;
      flashAlpha = hitStop1 ? 0.38 : Math.max(0, 0.22 * (1 - (effectiveMs - 10090) / 170));
      flashColor = 'rgba(74, 222, 128, 0.65)';
    } else if (hitStop2 || (effectiveMs >= 10510 && effectiveMs < 10850)) {
      const mag = hitStop2 ? 11 : 7 * (1 - (effectiveMs - 10510) / 340);
      shakeX = Math.sin(effectiveMs * 0.22) * mag;
      shakeY = Math.cos(effectiveMs * 0.27) * mag;
      flashAlpha = hitStop2 ? 0.48 : Math.max(0, 0.28 * (1 - (effectiveMs - 10510) / 340));
      flashColor = 'rgba(192, 132, 252, 0.7)';
    }

    wind.originX = worldPctToWindX(actorX);
    wind.originY = worldPctToWindY(actorY);
    wind.tiltRad = -0.77;
    wind.length = 380;
    wind.baseRadius = 86;
    wind.topRadius = 60;
    wind.intensity = isStage2 ? Math.max(0.18, 0.75 * (1 - stage2T)) : 0.78;
    wind.purpleMix = 0.88;
    wind.burstColor = isStage2 ? 'dual' : 'emerald';
    wind.burstX = worldPctToWindX(enemyBaseX);
    wind.burstY = worldPctToWindY(groundY - 5);
    wind.burstProgress = isStage2 ? clamp(stage2T * 1.15) : clamp(stage1T * 1.15);
  } else {
    // Phase 08 (11.8–14.0s): Smooth un-shear back upright -> merge into 1 body -> descend -> land -> finish pose!
    groundOpacity = 1;
    altitudePx = 0;
    camTiltDeg = 0;
    enemyHitPhase = local < 0.3 ? 'RECOIL' : 'NONE';

    if (local < 0.29) {
      const t = easeInOutQuad(local / 0.29);
      actorMode = 'SPLIT_SHEAR';
      splitRotDeg = lerp(-44, 0, t);
      splitGapPx = lerp(14, 0, t);
      splitShearPx = lerp(38, 0, t);
      seamGlow = Math.sin(t * Math.PI);
      actorX = lerp(enemyBaseX - 17, heroBaseX, t);
      actorY = lerp(groundY - 14, -4, t);
      actorScale = lerp(1.16, 1.05, t);
      camScale = lerp(1.12, 1.05, t);
      camPanX = lerp(-4, 6, t);
      camPanY = lerp(2, 0, t);

      if (t > 0.92) {
        flashAlpha = 0.42 * (1 - (t - 0.92) / 0.08);
        flashColor = 'rgba(255,255,255,0.85)';
      }

      wind.originX = worldPctToWindX(actorX);
      wind.originY = worldPctToWindY(actorY);
      wind.tiltRad = lerp(-0.4, 0, t);
      wind.length = 260;
      wind.baseRadius = 68;
      wind.topRadius = 98;
      wind.intensity = lerp(0.55, 0.35, t);
      wind.purpleMix = lerp(0.5, 0.2, t);
      wind.dissipate = lerp(0.15, 0.48, t);
    } else if (local < 0.49) {
      const t = easeInQuad((local - 0.29) / 0.2);
      actorMode = 'FULL';
      fullPose = t < 0.35 ? 'f20_recombine' : 'f21_descend';
      actorX = heroBaseX;
      actorY = lerp(-4, groundY, t);
      actorScale = 1.02;
      camScale = lerp(1.05, 1.02, t);
      camPanX = lerp(6, 4, t);
      camPanY = 0;

      wind.originX = worldPctToWindX(actorX);
      wind.originY = worldPctToWindY(actorY);
      wind.tiltRad = 0;
      wind.length = lerp(230, 140, t);
      wind.baseRadius = 62;
      wind.topRadius = 86;
      wind.intensity = 0.4;
      wind.purpleMix = 0.2;
      wind.dissipate = lerp(0.48, 0.78, t);
    } else if (local < 0.68) {
      const t = (local - 0.49) / 0.19;
      actorMode = 'FULL';
      fullPose = 'f22_land_crouch';
      actorX = heroBaseX;
      actorY = groundY;
      actorScale = 1.04;
      showLandingDust = true;
      camScale = lerp(1.08, 1.04, easeOutCubic(t));
      camPanX = 5;
      camPanY = lerp(-3, -1, t);
      if (t < 0.28) {
        shakeY = Math.sin(t * 28) * 3.5 * (1 - t / 0.28);
      }

      wind.originX = worldPctToWindX(actorX);
      wind.originY = worldPctToWindY(actorY + 3);
      wind.tiltRad = 0;
      wind.length = 110;
      wind.baseRadius = 82;
      wind.topRadius = 104;
      wind.intensity = 0.32;
      wind.dissipate = lerp(0.78, 0.98, t);
    } else {
      const t = (local - 0.68) / 0.32;
      actorMode = 'FULL';
      fullPose = t < 0.28 ? 'f23_stand_ready' : 'f24_finish_point';
      actorX = heroBaseX;
      actorY = groundY;
      actorScale = lerp(1.04, 1.12, easeOutCubic(Math.min(1, t * 1.6)));
      camScale = lerp(1.04, 1.1, easeOutCubic(t));
      camPanX = lerp(5, 8, t);
      camPanY = -1;
      wind.intensity = 0;
      wind.dissipate = 1;
    }
  }

  useEffect(() => {
    const rear = rearWindRef.current?.getContext('2d');
    const front = frontWindRef.current?.getContext('2d');
    if (rear) drawTornadoLayer(rear, wind, 'rear');
    if (front) drawTornadoLayer(front, wind, 'front');
  });

  const exitFadeOpacity = effectiveMs > 13720 ? clamp((effectiveMs - 13720) / 280) : 0;
  const isTargetStruck =
    enemyHitPhase === 'CYCLONE' || enemyHitPhase === 'JOKER' || enemyHitPhase === 'RECOIL';

  // Exact pixel sizing for sheared unflipped split_13 halves
  const cycDim = W_HALF_DIMENSIONS.split_13_cyclone; // 71x167
  const jokDim = W_HALF_DIMENSIONS.split_13_joker; // 58x167
  const halfScale = 1.04;
  const cycW = Math.round(cycDim.w * halfScale);
  const jokW = Math.round(jokDim.w * halfScale);
  const halfH = Math.round(cycDim.h * halfScale);
  // Wrapper width comfortably fits both halves + max horizontal cleave gap so Tailwind max-w never squishes!
  const splitBoxW = cycW + jokW + 64;

  const renderShearedBody = (isAfterimage = false, ghostOpacity = 1) => (
    <div
      className="relative pointer-events-none"
      style={{
        width: `${splitBoxW}px`,
        height: `${halfH + 110}px`,
        transform: `rotate(${splitRotDeg}deg)`,
        opacity: ghostOpacity,
      }}
    >
      {/* Glowing vertical/diagonal dividing energy beam strictly along the center cut line */}
      {!isAfterimage && seamGlow > 0.02 && (
        <div
          className="absolute left-1/2 -translate-x-1/2 pointer-events-none"
          style={{
            top: `${Math.max(4, 55 - splitShearPx - 14)}px`,
            bottom: `${Math.max(4, 55 - splitShearPx - 14)}px`,
            width: '3px',
            backgroundColor: '#FFFFFF',
            opacity: clamp(seamGlow),
            boxShadow: '0 0 12px #FFFFFF, 0 0 22px #4ADE80, 0 0 22px #C084FC',
            zIndex: 2,
          }}
        >
          {SEAM_SPARKS.map((sp) => {
            const drift = ((sp.phase + effectiveMs / 360) % 1) * Math.max(10, splitGapPx * 0.7 + 12);
            return (
              <span
                key={sp.id}
                className="absolute"
                style={{
                  top: `${sp.yPct}%`,
                  left: `calc(50% + ${sp.dir * drift}px)`,
                  width: `${sp.size}px`,
                  height: `${sp.size}px`,
                  backgroundColor: sp.color,
                  opacity: (1 - drift / Math.max(14, splitGapPx * 0.75 + 16)) * clamp(seamGlow),
                }}
              />
            );
          })}
        </div>
      )}

      {/* CYCLONE HALF (strictly UNFLIPPED — viewer left/upper, 1 eye, 1 green arm, 1 green leg, silver scarf attached!) */}
      <img
        src={W_HALF_LAYERS.split_13_cyclone}
        alt={isAfterimage ? '' : 'Cyclone half'}
        aria-hidden={isAfterimage ? true : undefined}
        className="absolute max-w-none shrink-0 pointer-events-none"
        style={{
          width: `${cycW}px`,
          height: `${halfH}px`,
          left: '50%',
          top: '50%',
          transform: `translate(calc(-100% - ${splitGapPx * 0.5}px), calc(-50% - ${splitShearPx}px))`,
          imageRendering: 'pixelated',
          filter: isAfterimage
            ? 'brightness(1.45) drop-shadow(0 0 12px #4ADE80)'
            : 'drop-shadow(0 0 14px rgba(74,222,128,0.88))',
        }}
      />

      {/* JOKER HALF (strictly UNFLIPPED — viewer right/lower, 1 eye, 1 black arm, 1 black leg, NO scarf!) */}
      <img
        src={W_HALF_LAYERS.split_13_joker}
        alt={isAfterimage ? '' : 'Joker half'}
        aria-hidden={isAfterimage ? true : undefined}
        className="absolute max-w-none shrink-0 pointer-events-none"
        style={{
          width: `${jokW}px`,
          height: `${halfH}px`,
          left: '50%',
          top: '50%',
          transform: `translate(${splitGapPx * 0.5}px, calc(-50% + ${splitShearPx}px))`,
          imageRendering: 'pixelated',
          filter: isAfterimage
            ? 'brightness(1.45) drop-shadow(0 0 12px #C084FC)'
            : 'drop-shadow(0 0 14px rgba(192,132,252,0.88))',
        }}
      />
    </div>
  );

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider W Joker Extreme Ultimate Finisher"
      className="fixed inset-0 z-[80] overflow-hidden select-none bg-[#04070B]"
    >
      {/* STATIONARY TOP CONTROLS */}
      <div className="absolute top-2.5 right-3 z-50 flex items-center gap-2">
        {allowAudio && (
          <button
            onClick={() => {
              soundFx.unlockAudio();
              setAudioMuted((prev) => !prev);
            }}
            aria-label={audioMuted ? 'เปิดเสียงท่าไม้ตาย' : 'ปิดเสียงท่าไม้ตาย'}
            className="inline-flex items-center justify-center p-1.5 bg-[#090D14]/90 hover:bg-[#141D2B] border border-emerald-400/70 text-emerald-200 cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#090D14]/90 hover:bg-[#141D2B] border border-amber-300/80 text-amber-100 text-xs font-mono font-bold cursor-pointer transition-colors"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* PHASE 01: SIGNATURE DIAGONAL CUT-IN (Preserves iconic emerald/purple ribbon identity with crisp pixel art!) */}
      {currentPhase.id === 'CUTIN' && (
        <div className="relative z-30 w-full h-full flex flex-col justify-between bg-[#05060A]">
          <div className="h-10 sm:h-14 bg-black border-b-2 border-emerald-500/60 flex items-center justify-center gap-3">
            <img
              src={W_EMBLEM_URL}
              alt="W"
              className="w-6 h-6 sm:w-8 sm:h-8 object-contain"
              style={{ imageRendering: 'pixelated' }}
            />
            <span
              className="text-xs sm:text-xl font-bold tracking-[0.22em] text-emerald-300 drop-shadow-[0_0_10px_rgba(34,197,94,0.85)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              DOUBLE DRIVER · MAXIMUM DRIVE!
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#06040C]">
            {/* UPPER-LEFT: Emerald Cyclone Helmet Close-Up */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{
                background: 'linear-gradient(135deg, #022C22 0%, #065F46 48%, #042F2E 100%)',
                clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 76%)',
              }}
            >
              <div className="absolute inset-0 pointer-events-none opacity-45">
                {SPEED_STREAKS.slice(0, 8).map((st) => (
                  <div
                    key={st.id}
                    className="absolute"
                    style={{
                      top: `${st.offsetPct * 0.65}%`,
                      left: `${((st.phase * 100 + local * 180) % 120) - 20}%`,
                      width: `${st.lengthPx}px`,
                      height: `${st.thickness + 1}px`,
                      backgroundColor: st.id % 2 === 0 ? '#4ADE80' : '#D1FAE5',
                    }}
                  />
                ))}
              </div>
              <div
                className="absolute left-[4%] sm:left-[10%] top-[6%] sm:top-[8%] h-[62%] sm:h-[68%] flex items-center"
                style={{
                  transform: `translateX(${lerp(-18, 0, easeOutCubic(Math.min(1, local * 2.2)))}px) scale(${lerp(1.06, 1.14, local)})`,
                }}
              >
                <div className="relative">
                  <img
                    src={W_CLOSEUP_ASSETS.helmet}
                    alt="Kamen Rider W Helmet"
                    className="h-36 sm:h-52 md:h-60 w-auto object-contain drop-shadow-[0_0_24px_rgba(74,222,128,0.65)]"
                    style={{ imageRendering: 'pixelated' }}
                  />
                  <div
                    className="absolute top-[8%] bottom-[12%] left-[48.5%] w-[3px] bg-white pointer-events-none"
                    style={{
                      boxShadow: '0 0 12px #FFFFFF, 0 0 22px #4ADE80',
                      opacity: 0.45 + 0.55 * Math.sin(local * Math.PI * 2),
                    }}
                  />
                </div>
              </div>
            </div>

            {/* LOWER-RIGHT: Deep Purple Joker Double Driver Close-Up */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{
                background: 'linear-gradient(315deg, #2E1065 0%, #3B0764 45%, #1E1B4B 100%)',
                clipPath: 'polygon(0 76%, 100% 24%, 100% 100%, 0 100%)',
              }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-30"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(192,132,252,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(192,132,252,0.22) 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                }}
              />
              <div
                className="absolute right-[5%] sm:right-[10%] bottom-[4%] sm:bottom-[6%] h-[56%] sm:h-[62%] flex items-end"
                style={{
                  transform: `translateX(${lerp(20, 0, easeOutCubic(Math.min(1, local * 2.2)))}px) scale(${lerp(1.06, 1.16, local)})`,
                }}
              >
                <div className="relative">
                  <img
                    src={W_CLOSEUP_ASSETS.driver}
                    alt="Double Driver"
                    className="h-32 sm:h-48 md:h-52 w-auto object-contain drop-shadow-[0_0_24px_rgba(192,132,252,0.75)]"
                    style={{ imageRendering: 'pixelated' }}
                  />
                  <div
                    className="absolute left-[46%] top-[44%] w-5 h-5 bg-white rotate-45 pointer-events-none"
                    style={{
                      boxShadow: '0 0 16px #E879F9, 0 0 28px #C084FC',
                      opacity: Math.sin(local * Math.PI) * 0.9,
                      transform: `scale(${0.6 + 0.8 * Math.sin(local * Math.PI)}) rotate(45deg)`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* ICONIC DIAGONAL CYCLONE-TO-JOKER SLASH RIBBON */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div
                className="w-full"
                style={{ transform: `scaleY(${easeOutCubic(Math.min(1, local * 3.8))})` }}
              >
                <div
                  className="relative py-2.5 sm:py-4 border-y-4 border-white overflow-hidden"
                  style={{
                    background:
                      'linear-gradient(90deg, #15803D 0%, #4ADE80 38%, #F8FAFC 50%, #A855F7 62%, #3B0764 100%)',
                    boxShadow: '0 0 36px rgba(34,197,94,0.75), 0 0 36px rgba(168,85,247,0.7)',
                  }}
                >
                  <div className="relative flex flex-col items-center justify-center leading-none">
                    <span
                      className="text-lg sm:text-3xl font-black italic tracking-[0.14em] text-white -mb-0.5 sm:-mb-1"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '1.5px #090A0F',
                        textShadow: '3px 3px 0 #090A0F',
                      }}
                    >
                      CYCLONE! JOKER!
                    </span>
                    <span
                      className="text-2xl sm:text-5xl md:text-6xl font-black italic tracking-[0.06em] text-[#FEF08A]"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '2px #090A0F',
                        textShadow: '4px 4px 0 #090A0F',
                      }}
                    >
                      JOKER EXTREME!
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="h-10 sm:h-14 bg-black border-t-2 border-purple-500/60 flex items-center justify-center">
            <span
              className="text-xs sm:text-xl font-bold tracking-[0.26em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAMEN RIDER W · CYCLONEJOKER
            </span>
          </div>
        </div>
      )}

      {/* PHASES 02–08: UNIFIED WORLD-SPACE CAMERA STAGE */}
      {currentPhase.id !== 'CUTIN' && (
        <div className="relative w-full h-full overflow-hidden">
          <div
            className="absolute inset-0 will-change-transform"
            style={{
              transform: `translate(${camPanX}%, ${camPanY}%) translate(${shakeX}px, ${shakeY}px) scale(${camScale}) rotate(${camTiltDeg}deg)`,
              transformOrigin: '50% 50%',
            }}
          >
            {/* Sky Backdrop */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, #030712 0%, #05201A 44%, #10112A 78%, #1A0B2E 100%)',
              }}
            />
            <div
              className="absolute inset-0 opacity-60 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 30% 42%, rgba(16,185,129,0.22) 0%, transparent 50%), radial-gradient(circle at 74% 58%, rgba(147,51,234,0.24) 0%, transparent 52%)',
              }}
            />

            {/* Parallax Fuuto Skyline Silhouette */}
            <div
              className="absolute inset-x-[-10%] bottom-[22%] h-[42%] pointer-events-none flex items-end justify-around"
              style={{
                transform: `translateY(${altitudePx * 0.72}px)`,
                opacity: clamp(0.85 - altitudePx / 320),
              }}
            >
              {SKYLINE_BUILDINGS.map((b, idx) => (
                <div
                  key={idx}
                  className="relative shrink-0 bg-[#05080F] border-t border-emerald-500/20"
                  style={{ width: `${b.w * 2.1}px`, height: `${b.h * 2.1}px` }}
                >
                  {idx % 2 === 0 && (
                    <div
                      className="absolute top-3 left-1.5 right-1.5 h-2 opacity-40"
                      style={{
                        backgroundImage:
                          idx % 4 === 0
                            ? 'repeating-linear-gradient(90deg, #4ADE80 0 4px, transparent 4px 10px)'
                            : 'repeating-linear-gradient(90deg, #C084FC 0 4px, transparent 4px 10px)',
                      }}
                    />
                  )}
                  {b.isTower && (
                    <div
                      className="absolute -top-9 left-1/2 -translate-x-1/2 w-16 h-16 pointer-events-none opacity-65"
                      style={{
                        transform: `translateX(-50%) rotate(${(effectiveMs / 25) % 360}deg)`,
                      }}
                    >
                      <div className="absolute left-1/2 top-0 -translate-x-1/2 w-1.5 h-full bg-emerald-400/50" />
                      <div className="absolute top-1/2 left-0 -translate-y-1/2 w-full h-1.5 bg-emerald-400/50" />
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Ground Deck */}
            <div
              className="absolute inset-x-[-20%] bottom-[-4%] h-[32%] pointer-events-none"
              style={{
                opacity: groundOpacity,
                transform: `translateY(${altitudePx * 1.15}px) perspective(340px) rotateX(60deg)`,
                transformOrigin: 'bottom center',
                backgroundImage:
                  'linear-gradient(to right, rgba(34,197,94,0.34) 1px, transparent 1px), linear-gradient(to bottom, rgba(168,85,247,0.30) 1px, transparent 1px)',
                backgroundSize: '36px 22px',
              }}
            />

            {/* Speed Lines during Ascension & Diagonal Kick */}
            {showSpeedLines && (
              <div
                className="absolute inset-0 pointer-events-none overflow-hidden"
                style={{
                  transform:
                    currentPhase.id === 'AERIAL_KICK' || currentPhase.id === 'TWO_STAGE_IMPACT'
                      ? 'rotate(44deg)'
                      : 'rotate(90deg)',
                }}
              >
                {SPEED_STREAKS.map((st) => (
                  <div
                    key={st.id}
                    className="absolute opacity-40"
                    style={{
                      top: `${st.offsetPct}%`,
                      left: `${((st.phase * 140 + (effectiveMs / 1000) * 260) % 140) - 20}%`,
                      width: `${st.lengthPx}px`,
                      height: `${st.thickness}px`,
                      backgroundColor: st.color,
                    }}
                  />
                ))}
              </div>
            )}

            {/* REAR SWEEPING WIND TORNADO & ENEMY-CENTERED HOLLOW SHOCKWAVE CANVAS */}
            <canvas
              ref={rearWindRef}
              width={WIND_W}
              height={WIND_H}
              className="absolute inset-0 w-full h-full pointer-events-none z-10"
            />

            {/* TARGET ENEMY */}
            <div
              className="absolute z-20 flex items-end justify-center gap-3 pointer-events-none"
              style={{
                left: `${50 + enemyBaseX}%`,
                top: `${50 + groundY}%`,
                transform: 'translate(-50%, -82%)',
                opacity: currentPhase.id === 'HALF_SEPARATION' || currentPhase.id === 'VERTICAL_ASCENSION' ? 0.25 : 1,
                transition: 'opacity 180ms ease',
              }}
            >
              {resolvedTargets.map((target, idx) => {
                const isPrimary = idx === 0;
                const monsterSize = isPrimary ? (target.enemyDef?.isBoss ? 176 : 154) : 108;
                const hitShift =
                  isPrimary && isTargetStruck
                    ? enemyHitPhase === 'JOKER'
                      ? 'translate(18px, -10px) scale(0.96, 1.06)'
                      : enemyHitPhase === 'CYCLONE'
                        ? 'translate(10px, -4px) rotate(4deg)'
                        : 'translate(12px, 0px)'
                    : 'none';

                return (
                  <div
                    key={`${target.name}-${idx}`}
                    className={`relative flex flex-col items-center ${!isPrimary ? 'hidden sm:flex opacity-85' : ''}`}
                    style={{
                      transform: hitShift,
                      filter:
                        isPrimary && enemyHitPhase === 'CYCLONE'
                          ? 'drop-shadow(0 0 18px rgba(74,222,128,0.95)) brightness(1.45)'
                          : isPrimary && enemyHitPhase === 'JOKER'
                            ? 'drop-shadow(0 0 22px rgba(192,132,252,0.95)) brightness(1.65)'
                            : undefined,
                    }}
                  >
                    {target.isRivalRider && target.charDef ? (
                      <PixelSprite
                        character={target.charDef}
                        mode="BATTLE"
                        anim={isTargetStruck ? 'DAMAGE' : 'IDLE'}
                        size={monsterSize}
                        formMode={target.formMode || 'BASE'}
                        flipX
                      />
                    ) : (
                      <PixelSprite
                        enemy={target.enemyDef}
                        anim={isTargetStruck ? 'DAMAGE' : 'IDLE'}
                        size={monsterSize}
                      />
                    )}
                    <div className="mt-1 px-2 py-0.5 bg-black/80 border border-rose-500/60 text-[9px] sm:text-[10px] font-mono font-bold text-rose-200 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* KAMEN RIDER W — FULL BODY (Phases 02, 03, 04, 08) */}
            {actorMode === 'FULL' && (
              <div
                className="absolute z-30 pointer-events-none flex items-end justify-center"
                style={{
                  left: `${50 + actorX}%`,
                  top: `${50 + actorY}%`,
                  transform: `translate(-50%, -84%) scale(${actorScale})`,
                }}
              >
                {currentPhase.id === 'RECOMBINATION_FINISH' && fullPose === 'f24_finish_point' && (
                  <img
                    src={W_EMBLEM_URL}
                    alt="W"
                    className="absolute w-36 h-36 sm:w-44 sm:h-44 object-contain opacity-25 -top-4 pointer-events-none"
                    style={{ imageRendering: 'pixelated' }}
                  />
                )}

                {showLandingDust && (
                  <>
                    <div className="absolute -left-12 bottom-1 w-10 h-4 bg-emerald-200/75 pointer-events-none shadow-[0_0_12px_#6EE7B7]" />
                    <div className="absolute -right-12 bottom-1 w-10 h-4 bg-purple-200/65 pointer-events-none shadow-[0_0_12px_#D8B4FE]" />
                  </>
                )}

                <div className="relative">
                  <img
                    src={W_FULL_FRAMES[fullPose]}
                    alt="Kamen Rider W CycloneJoker"
                    className="w-40 h-40 sm:w-48 sm:h-48 max-w-none object-contain"
                    style={{
                      imageRendering: 'pixelated',
                      filter:
                        fullPose === 'f12_split_beam'
                          ? 'drop-shadow(0 0 22px rgba(255,255,255,0.8)) drop-shadow(0 0 18px rgba(74,222,128,0.65))'
                          : 'drop-shadow(0 0 16px rgba(34,197,94,0.45)) drop-shadow(0 0 14px rgba(168,85,247,0.35))',
                    }}
                  />
                  {seamGlow > 0.02 && (
                    <div
                      className="absolute top-[8%] bottom-[4%] left-1/2 -translate-x-1/2 w-[3px] bg-white pointer-events-none"
                      style={{
                        opacity: seamGlow,
                        boxShadow: '0 0 14px #FFFFFF, 0 0 26px #4ADE80, 0 0 26px #C084FC',
                      }}
                    />
                  )}
                </div>
              </div>
            )}

            {/* KAMEN RIDER W — EXACT IMG_3305 STAGGERED VERTICAL/DIAGONAL HALF-BODY SHEAR SPLIT */}
            {actorMode === 'SPLIT_SHEAR' && (
              <>
                {showSplitAfterimages &&
                  [1, 2].map((ghost) => (
                    <div
                      key={ghost}
                      className="absolute z-20 pointer-events-none"
                      style={{
                        left: `${50 + actorX - ghost * 4.4}%`,
                        top: `${50 + actorY - ghost * 4.2}%`,
                        transform: `translate(-50%, -50%) scale(${actorScale * (ghost === 1 ? 0.98 : 0.95)})`,
                      }}
                    >
                      {renderShearedBody(true, ghost === 1 ? 0.34 : 0.14)}
                    </div>
                  ))}

                <div
                  className="absolute z-30 pointer-events-none"
                  style={{
                    left: `${50 + actorX}%`,
                    top: `${50 + actorY}%`,
                    transform: `translate(-50%, -50%) scale(${actorScale})`,
                  }}
                >
                  {renderShearedBody(false, 1)}
                </div>
              </>
            )}

            {/* FRONT SWEEPING WIND TORNADO CANVAS (wraps smoothly in front of W!) */}
            <canvas
              ref={frontWindRef}
              width={WIND_W}
              height={WIND_H}
              className="absolute inset-0 w-full h-full pointer-events-none z-40"
            />
          </div>

          {/* PHASE 02 DOUBLE DRIVER CLOSE-UP */}
          {driverCloseupAlpha > 0.02 && (
            <div
              className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none"
              style={{ opacity: driverCloseupAlpha }}
            >
              <div className="relative flex flex-col items-center">
                <div
                  className="absolute inset-[-28px] rounded-full border-4 border-purple-400/75"
                  style={{
                    boxShadow: '0 0 36px rgba(168,85,247,0.75), inset 0 0 28px rgba(34,197,94,0.45)',
                    transform: `scale(${0.92 + 0.14 * Math.sin(local * Math.PI * 3)})`,
                  }}
                />
                <img
                  src={W_CLOSEUP_ASSETS.driver}
                  alt="Double Driver Maximum Drive"
                  className="w-64 sm:w-80 md:w-96 h-auto object-contain drop-shadow-[0_0_28px_rgba(192,132,252,0.85)]"
                  style={{
                    imageRendering: 'pixelated',
                    transform: `scale(${lerp(1.0, 1.12, Math.min(1, local * 2))})`,
                  }}
                />
                <div
                  className="mt-2 px-4 py-1 bg-black/85 border-2 border-purple-400 text-xs sm:text-base font-black italic tracking-[0.2em] text-purple-200"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  JOKER! MAXIMUM DRIVE!
                </div>
              </div>
            </div>
          )}

          {/* CRISP SLANTED TOKUSATSU IMPACT CALLOUTS (kept well clear of the kick silhouette!) */}
          {showCyclonePop && (
            <div
              className="absolute z-40 pointer-events-none right-[7%] top-[18%] -skew-x-[12deg] px-4 sm:px-6 py-1.5 border-2 border-emerald-100 font-black italic text-xl sm:text-4xl text-white shadow-[5px_5px_0_#04070B]"
              style={{
                fontFamily: 'var(--font-display)',
                background: 'linear-gradient(90deg, #047857 0%, #10B981 55%, #4ADE80 100%)',
                WebkitTextStroke: '1px #04070B',
                textShadow: '2px 2px 0 #04070B',
              }}
            >
              CYCLONE!
            </div>
          )}
          {showJokerPop && (
            <div
              className="absolute z-40 pointer-events-none right-[5%] top-[33%] -skew-x-[12deg] px-4 sm:px-6 py-1.5 border-2 border-fuchsia-100 font-black italic text-xl sm:text-4xl text-white shadow-[5px_5px_0_#04070B]"
              style={{
                fontFamily: 'var(--font-display)',
                background: 'linear-gradient(90deg, #3B0764 0%, #7E22CE 55%, #C084FC 100%)',
                WebkitTextStroke: '1px #04070B',
                textShadow: '2px 2px 0 #04070B',
              }}
            >
              JOKER!
            </div>
          )}
          {showExtremeBanner && (
            <div className="absolute z-40 pointer-events-none inset-x-0 top-[9%] flex justify-center">
              <div
                className="-skew-x-[12deg] px-6 sm:px-10 py-1.5 border-y-4 border-white font-black italic text-xl sm:text-4xl tracking-wider text-[#FEF08A] shadow-[0_6px_0_#04070B]"
                style={{
                  fontFamily: 'var(--font-display)',
                  background:
                    'linear-gradient(90deg, #15803D 0%, #4ADE80 38%, #FFFFFF 50%, #A855F7 62%, #3B0764 100%)',
                  WebkitTextStroke: '1.5px #04070B',
                  textShadow: '3px 3px 0 #04070B',
                }}
              >
                JOKER EXTREME!
              </div>
            </div>
          )}

          {/* IMPACT FLASH OVERLAY */}
          {flashAlpha > 0.01 && (
            <div
              className="absolute inset-0 z-40 pointer-events-none"
              style={{ background: flashColor, opacity: flashAlpha }}
            />
          )}

          {/* MINIMAL HUD */}
          <div className="absolute top-2.5 left-3 z-40 flex items-center gap-2 pointer-events-none">
            <div className="px-2.5 py-1 bg-black/80 border border-emerald-400/70 font-mono text-[10px] sm:text-xs font-bold text-emerald-300 tracking-wider">
              {currentPhase.label}
            </div>
            <div className="px-2 py-1 bg-black/75 border border-purple-400/60 font-mono text-[10px] sm:text-xs font-bold text-purple-200 hidden sm:block">
              {currentPhase.sub}
            </div>
          </div>

          <div className="absolute inset-x-3 sm:inset-x-8 bottom-2.5 sm:bottom-4 z-40 grid grid-cols-8 gap-1 pointer-events-none">
            {PHASES.map((p, idx) => (
              <div
                key={p.id}
                className={`h-1.5 border border-white/15 ${
                  idx < phaseIdx
                    ? 'bg-emerald-400'
                    : idx === phaseIdx
                      ? 'bg-gradient-to-r from-emerald-400 to-purple-400 shadow-[0_0_8px_#4ADE80]'
                      : 'bg-white/10'
                }`}
              />
            ))}
          </div>

          {exitFadeOpacity > 0.01 && (
            <div
              className="absolute inset-0 z-50 bg-black pointer-events-none"
              style={{ opacity: exitFadeOpacity }}
            />
          )}
        </div>
      )}
    </div>
  );
};
