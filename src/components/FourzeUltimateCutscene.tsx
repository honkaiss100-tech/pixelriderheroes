import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import {
  FOURZE_FINISHER_FRAMES,
  FourzeFinisherFrameKey,
  preloadFourzeFinisherSprites,
} from '../data/fourzeSpriteAssets';
import {
  FOURZE_AUDIO_CUE_MAP,
  FourzeCameraState,
  FourzeFinisherPhase,
  FourzeKickBeat,
  computeFourzeCameraState,
  getFourzePhaseAtMs,
  getFourzeSpeedScale,
  getFourzeTotalDurationMs,
} from '../utils/fourzeCameraRig';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  PixelExplosionEffect,
  RiderCinemaPanelCanvas,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

const ACCENT_ORANGE = '#F97316';
const ACCENT_CYAN = '#38BDF8';
const ACCENT_WHITE = '#F8FAFC';
const ACTOR_SCALE = 1.48; // Crisp 128px -> ~190px heroic screen presence

export function getFourzeUltimateDurationMs(speedMultiplier = 1): number {
  return getFourzeTotalDurationMs(speedMultiplier, false);
}

const STARFIELD_PIXELS = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  leftPct: ((i * 19 + 7) % 94) + 3,
  topPct: ((i * 29 + 11) % 72) + 4,
  sizePx: i % 5 === 0 ? 4 : i % 2 === 0 ? 3 : 2,
  color: i % 7 === 0 ? ACCENT_ORANGE : i % 4 === 0 ? ACCENT_CYAN : ACCENT_WHITE,
  opacity: i % 3 === 0 ? 0.85 : 0.45,
}));

const DEBRIS_CHUNKS = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  angleDeg: i * 36 + 12,
  distPx: 68 + (i % 3) * 32,
  sizePx: i % 2 === 0 ? 8 : 6,
  color: i % 3 === 0 ? ACCENT_ORANGE : i % 2 === 0 ? '#FACC15' : ACCENT_CYAN,
}));

const PHASE_HUD_LABEL: Record<FourzeFinisherPhase, string> = {
  INTRO: 'LIMIT BREAK!!',
  SWITCH_ACT: 'ASTRO SWITCH ON',
  LIMIT_BREAK: 'LIMIT BREAK READY',
  ASCENT: 'ROCKET IGNITION!',
  AERIAL_ROT: 'TARGET LOCK',
  DRILL_CLOSE: 'DRILL CHARGE!',
  KICK: 'ROCKET DRILL KICK!',
  IMPACT: 'LIMIT BREAK IMPACT!',
  RECOVERY: 'UCHUU KITAAA!!',
};

const KICK_BEAT_BADGE: Record<FourzeKickBeat, string> = {
  A_LAUNCH: 'DIVE ENGAGE',
  B_CHASE: 'MACH THRUST',
  C_SIDE: 'R-ROCKET · L-DRILL',
  D_IMPACT: 'STRIKE INBOUND',
};

export const FourzeUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
  character,
  formMode = 'BASE',
  customImageUrl,
  speedMultiplier = 1,
  targetEnemies,
  showExplosionInCutscene = false,
  allowAudio = true,
  onComplete,
}) => {
  const [phase, setPhase] = useState<FourzeFinisherPhase>('INTRO');
  const [frameKey, setFrameKey] = useState<FourzeFinisherFrameKey>('F01');
  const [kickBeat, setKickBeat] = useState<FourzeKickBeat>('A_LAUNCH');
  const [isHitStop, setIsHitStop] = useState(false);
  const [showCodexExplosion, setShowCodexExplosion] = useState(false);
  const [audioMuted, setAudioMuted] = useState(
    () => !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001
  );

  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;
  const completedRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const firedCuesRef = useRef<Set<string>>(new Set());

  // 60fps virtual camera DOM refs
  const starLayerRef = useRef<HTMLDivElement | null>(null);
  const floorLayerRef = useRef<HTMLDivElement | null>(null);
  const cutinFaceRef = useRef<HTMLDivElement | null>(null);
  const cutinBeltRef = useRef<HTMLDivElement | null>(null);
  const arenaCamRef = useRef<HTMLDivElement | null>(null);
  const actorWrapRef = useRef<HTMLDivElement | null>(null);
  const actorImgWrapRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const rocketFlameRef = useRef<HTMLDivElement | null>(null);
  const drillSpinRef = useRef<HTMLDivElement | null>(null);
  const drillCloseCamRef = useRef<HTMLDivElement | null>(null);
  const drillCloseRingRef = useRef<HTMLDivElement | null>(null);
  const switchRingRef = useRef<HTMLDivElement | null>(null);
  const streakRef = useRef<HTMLDivElement | null>(null);
  const impactRingRef = useRef<HTMLDivElement | null>(null);
  const impactBurstRef = useRef<HTMLDivElement | null>(null);
  const landingDustRef = useRef<HTMLDivElement | null>(null);
  const impactFlashRef = useRef<HTMLDivElement | null>(null);

  const speedScale = getFourzeSpeedScale(speedMultiplier);
  const totalBaseMs = showExplosionInCutscene
    ? FOURZE_AUDIO_CUE_MAP.codexExplosionEndMs
    : FOURZE_AUDIO_CUE_MAP.battleEndMs;

  const resolvedTargets = useMemo(
    () =>
      targetEnemies && targetEnemies.length > 0
        ? targetEnemies.slice(0, 3)
        : [FALLBACK_CUTSCENE_ENEMY],
    [targetEnemies]
  );

  // Configurable cue triggers via FOURZE_AUDIO_CUE_MAP (synthesized cues; no dedicated Fourze MP3 yet)
  const playCue = (key: string, kind: 'sparkle' | 'hit' | 'ultimate') => {
    if (firedCuesRef.current.has(key)) return;
    firedCuesRef.current.add(key);
    if (!allowAudio || audioMutedRef.current || soundFx.getEffectiveVolume('ultimate') <= 0.001) {
      return;
    }
    if (kind === 'ultimate') soundFx.ultimate();
    else soundFx.cutsceneCue(kind);
  };

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    onComplete();
  };

  const applyCamera = (cam: FourzeCameraState, rawMs: number) => {
    if (starLayerRef.current) {
      starLayerRef.current.style.transform = `translate3d(${(cam.bgParallaxX * 0.45).toFixed(1)}px, ${(cam.bgParallaxY * 0.45).toFixed(1)}px, 0) scale(1.12)`;
    }
    if (floorLayerRef.current) {
      floorLayerRef.current.style.transform = `translate3d(${(cam.bgParallaxX * 0.2).toFixed(1)}px, ${cam.floorOffsetYpx.toFixed(1)}px, 0) perspective(420px) rotateX(${cam.floorTiltDeg.toFixed(1)}deg)`;
    }
    if (cutinFaceRef.current) {
      cutinFaceRef.current.style.transform = `translate3d(${cam.cutinFaceX.toFixed(1)}px, 0, 0) scale(${cam.cutinFaceScale.toFixed(3)})`;
    }
    if (cutinBeltRef.current) {
      cutinBeltRef.current.style.transform = `translate3d(${cam.cutinBeltX.toFixed(1)}px, 0, 0) scale(${cam.cutinBeltScale.toFixed(3)})`;
    }
    if (arenaCamRef.current) {
      arenaCamRef.current.style.transform = `translate3d(${cam.camPanX.toFixed(2)}%, ${cam.camPanY.toFixed(2)}%, 0) translate3d(${cam.shakeX.toFixed(1)}px, ${cam.shakeY.toFixed(1)}px, 0) scale(${cam.camScale.toFixed(4)}) rotate(${cam.camRollDeg.toFixed(2)}deg)`;
    }
    if (actorWrapRef.current) {
      actorWrapRef.current.style.transform = `translate(${cam.actorXvw.toFixed(2)}vw, ${cam.actorYpx.toFixed(1)}px)`;
    }
    if (actorImgWrapRef.current) {
      // Subtle physical tilt only — NEVER scaleX(-1) / mirror Fourze!
      actorImgWrapRef.current.style.transform = `scale(${cam.actorScale.toFixed(3)}) rotate(${cam.actorTiltDeg.toFixed(2)}deg)`;
    }
    if (shadowRef.current) {
      shadowRef.current.style.transform = `translateX(${cam.actorXvw.toFixed(2)}vw) translateX(-50%) scaleX(${cam.shadowScale.toFixed(3)})`;
      shadowRef.current.style.opacity = cam.shadowOpacity.toFixed(2);
    }
    if (rocketFlameRef.current) {
      const flicker = 0.85 + Math.sin(rawMs * 0.085) * 0.18 + Math.cos(rawMs * 0.14) * 0.1;
      const sx = Math.max(0.05, cam.rocketFlame * flicker);
      rocketFlameRef.current.style.opacity = cam.rocketFlame > 0.02 ? '1' : '0';
      rocketFlameRef.current.style.transform = `translate(-100%, -50%) scaleX(${sx.toFixed(3)}) scaleY(${(0.85 + cam.rocketFlame * 0.25).toFixed(3)})`;
    }
    if (drillSpinRef.current) {
      const rot = (rawMs * 1.15) % 360;
      drillSpinRef.current.style.opacity = cam.drillSpin > 0.02 ? Math.min(1, cam.drillSpin).toFixed(2) : '0';
      drillSpinRef.current.style.transform = `translate(-50%, -50%) rotate(${rot.toFixed(1)}deg) scale(${(0.8 + cam.drillSpin * 0.35).toFixed(3)})`;
    }
    if (drillCloseCamRef.current) {
      drillCloseCamRef.current.style.transform = `translate3d(${cam.shakeX.toFixed(1)}px, ${cam.shakeY.toFixed(1)}px, 0) scale(${cam.camScale.toFixed(3)}) rotate(${cam.camRollDeg.toFixed(2)}deg)`;
    }
    if (drillCloseRingRef.current) {
      const rot = (rawMs * 1.45) % 360;
      drillCloseRingRef.current.style.transform = `translate(-50%, -50%) rotate(${rot.toFixed(1)}deg)`;
    }
    if (switchRingRef.current) {
      const p = cam.switchRingProgress;
      const show = cam.phase === 'SWITCH_ACT' || cam.phase === 'LIMIT_BREAK';
      switchRingRef.current.style.opacity = show && p > 0 ? Math.min(0.95, p * 1.1).toFixed(2) : '0';
      switchRingRef.current.style.transform = `translate(-50%, -50%) scale(${(0.65 + p * 0.55).toFixed(3)}) rotate(${(rawMs * 0.24).toFixed(1)}deg)`;
    }
    if (streakRef.current) {
      const op =
        cam.phase === 'RECOVERY'
          ? Math.max(0, cam.diagonalStreakProgress * 0.72)
          : cam.diagonalStreakProgress > 0
            ? 0.9
            : 0;
      streakRef.current.style.opacity = op.toFixed(2);
      streakRef.current.style.transform = `translate(-50%, -50%) rotate(22deg) scaleX(${Math.max(0.05, cam.diagonalStreakProgress).toFixed(3)})`;
    }
    if (impactRingRef.current) {
      const p = cam.impactRingProgress;
      impactRingRef.current.style.opacity = p > 0 ? ((1 - p) * 0.95).toFixed(2) : '0';
      impactRingRef.current.style.transform = `translate(-50%, -50%) scale(${(0.32 + p * 2.15).toFixed(3)}) rotate(${(p * 85).toFixed(1)}deg)`;
    }
    if (impactBurstRef.current) {
      const p = cam.impactRingProgress;
      impactBurstRef.current.style.opacity = p > 0 && p < 0.92 ? (1 - p).toFixed(2) : '0';
      impactBurstRef.current.style.transform = `translate(-50%, -50%) scale(${(0.45 + p * 1.3).toFixed(3)})`;
    }
    if (landingDustRef.current) {
      const p = cam.landingDustProgress;
      landingDustRef.current.style.opacity = p > 0 && p < 1 ? ((1 - p) * 0.85).toFixed(2) : '0';
      landingDustRef.current.style.transform = `translateX(${cam.actorXvw.toFixed(2)}vw) translateX(-50%) scaleX(${(0.5 + p * 1.4).toFixed(3)})`;
    }
    if (impactFlashRef.current) {
      impactFlashRef.current.style.opacity = cam.impactFlashAlpha.toFixed(2);
    }
  };

  useEffect(() => {
    completedRef.current = false;
    firedCuesRef.current.clear();
    preloadFourzeFinisherSprites();

    const startWallMs = performance.now();
    let prevPhase: FourzeFinisherPhase = 'INTRO';
    let prevFrame: FourzeFinisherFrameKey = 'F01';
    let prevBeat: FourzeKickBeat = 'A_LAUNCH';
    let prevHitStop = false;
    let prevBoom = false;

    const tick = () => {
      if (completedRef.current) return;
      const rawMs = (performance.now() - startWallMs) / speedScale;

      if (rawMs >= totalBaseMs) {
        finishOnce();
        return;
      }

      const cam = computeFourzeCameraState(rawMs, showExplosionInCutscene);
      const nextPhase = getFourzePhaseAtMs(rawMs);

      if (nextPhase !== prevPhase) {
        prevPhase = nextPhase;
        setPhase(nextPhase);
      }
      if (cam.frameKey !== prevFrame) {
        prevFrame = cam.frameKey;
        setFrameKey(cam.frameKey);
      }
      if (cam.kickBeat !== prevBeat) {
        prevBeat = cam.kickBeat;
        setKickBeat(cam.kickBeat);
      }
      if (cam.isHitStop !== prevHitStop) {
        prevHitStop = cam.isHitStop;
        setIsHitStop(cam.isHitStop);
      }
      const nextBoom =
        showExplosionInCutscene && rawMs >= FOURZE_AUDIO_CUE_MAP.codexExplosionStartMs;
      if (nextBoom !== prevBoom) {
        prevBoom = nextBoom;
        setShowCodexExplosion(nextBoom);
      }

      // Configurable synthesized cue triggers (no dedicated Fourze audio file yet)
      if (rawMs >= FOURZE_AUDIO_CUE_MAP.introStartMs) playCue('intro', 'ultimate');
      if (rawMs >= FOURZE_AUDIO_CUE_MAP.rocketOnMs) playCue('rocketOn', 'sparkle');
      if (rawMs >= FOURZE_AUDIO_CUE_MAP.drillOnMs) playCue('drillOn', 'sparkle');
      if (rawMs >= FOURZE_AUDIO_CUE_MAP.limitBreakMs) playCue('limitBreak', 'sparkle');
      if (rawMs >= FOURZE_AUDIO_CUE_MAP.ignitionMs) playCue('ignition', 'hit');
      if (rawMs >= FOURZE_AUDIO_CUE_MAP.drillCloseMs) playCue('drillClose', 'sparkle');
      if (rawMs >= FOURZE_AUDIO_CUE_MAP.diveStartMs) playCue('dive', 'hit');
      if (rawMs >= FOURZE_AUDIO_CUE_MAP.impactMs) playCue('impact', 'ultimate');
      if (rawMs >= FOURZE_AUDIO_CUE_MAP.victoryMs) playCue('victory', 'sparkle');

      applyCamera(cam, rawMs);
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speedScale, totalBaseMs, showExplosionInCutscene, allowAudio]);

  const activeFrame = FOURZE_FINISHER_FRAMES[frameKey] ?? FOURZE_FINISHER_FRAMES.F01;
  const spriteW = Math.round(activeFrame.width * ACTOR_SCALE);
  const spriteH = Math.round(activeFrame.height * ACTOR_SCALE);
  const spriteLeft = Math.round(-activeFrame.pivotX * ACTOR_SCALE);
  // Grounded frames align boot pivot directly to baseline y=0; airborne frames center cleanly above ground
  const spriteTop = activeFrame.airborne
    ? Math.round(-activeFrame.pivotY * ACTOR_SCALE - 56)
    : Math.round(-activeFrame.pivotY * ACTOR_SCALE);

  const nozzleX = activeFrame.rocketNozzleAnchor
    ? spriteLeft + Math.round(spriteW * activeFrame.rocketNozzleAnchor[0])
    : 0;
  const nozzleY = activeFrame.rocketNozzleAnchor
    ? spriteTop + Math.round(spriteH * activeFrame.rocketNozzleAnchor[1])
    : 0;
  const drillX = activeFrame.drillTipAnchor
    ? spriteLeft + Math.round(spriteW * activeFrame.drillTipAnchor[0])
    : 0;
  const drillY = activeFrame.drillTipAnchor
    ? spriteTop + Math.round(spriteH * activeFrame.drillTipAnchor[1])
    : 0;

  const isTargetHit = phase === 'IMPACT' || (phase === 'RECOVERY' && frameKey !== 'F24');
  const showArena = phase !== 'INTRO' && phase !== 'DRILL_CLOSE';

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider Fourze Rider Rocket Drill Kick Finisher"
      className="fixed inset-0 z-[80] overflow-hidden select-none flex flex-col justify-between bg-[#060C18]"
    >
      {/* Space-Tech Starfield Parallax Layer */}
      <div
        ref={starLayerRef}
        className="absolute inset-0 pointer-events-none will-change-transform"
        style={{
          background:
            'radial-gradient(ellipse at 50% 24%, #0E1F3A 0%, #071022 54%, #030712 100%)',
        }}
      >
        {STARFIELD_PIXELS.map((st) => (
          <span
            key={st.id}
            className="absolute"
            style={{
              left: `${st.leftPct}%`,
              top: `${st.topPct}%`,
              width: `${st.sizePx}px`,
              height: `${st.sizePx}px`,
              backgroundColor: st.color,
              opacity: st.opacity,
            }}
          />
        ))}
        {/* Crisp orbital horizon ring arcs */}
        <div
          className="absolute left-1/2 top-[34%] w-[92vw] max-w-[900px] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border border-sky-400/15"
        />
        <div
          className="absolute left-1/2 top-[34%] w-[64vw] max-w-[620px] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border border-orange-400/15"
        />
      </div>

      {/* Top Controls (Outside virtual camera transform so always crisp & clickable) */}
      <div className="absolute top-2.5 right-3 z-50 flex items-center gap-2">
        {allowAudio && (
          <button
            onClick={() => {
              soundFx.unlockAudio();
              setAudioMuted((prev) => !prev);
            }}
            aria-label={audioMuted ? 'เปิดเสียงท่าไม้ตาย' : 'ปิดเสียงท่าไม้ตาย'}
            className="inline-flex items-center justify-center p-1.5 bg-[#060C18]/90 hover:bg-[#111E36] border border-sky-400/75 text-sky-200 cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#060C18]/90 hover:bg-[#111E36] border border-orange-400/85 text-orange-100 text-xs font-mono font-bold cursor-pointer transition-colors"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* ================================================================= */}
      {/* PHASE 1: INTRO — Diagonal Pixel-Art Cut-In (Space-Tech Orange/Sky) */}
      {/* ================================================================= */}
      {phase === 'INTRO' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#040914]">
          <div className="h-11 sm:h-16 bg-black border-b border-orange-500/60 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-orange-300 drop-shadow-[0_0_10px_rgba(249,115,22,0.7)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              LIMIT BREAK!!
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#060C18]">
            {/* Upper-Left Diagonal: Helmet Visor Close-Up */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{
                clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)',
                background: 'linear-gradient(135deg, #2D1206 0%, #0E1F3A 62%, #060C18 100%)',
              }}
            >
              <div
                ref={cutinFaceRef}
                className="absolute left-[2%] sm:left-[7%] top-[4%] w-[56vw] sm:w-[440px] max-w-[460px] h-[64%] sm:h-[70%] will-change-transform landscape-cutscene-face-panel"
              >
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="FACE"
                  accentPrimary={ACCENT_ORANGE}
                  accentSecondary={ACCENT_CYAN}
                />
              </div>
            </div>

            {/* Lower-Right Diagonal: Fourze Driver & Switch Bank */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{
                clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)',
                background: 'linear-gradient(315deg, #0A2540 0%, #101B33 56%, #060C18 100%)',
              }}
            >
              <div
                ref={cutinBeltRef}
                className="absolute right-[2%] sm:right-[6%] bottom-[2%] w-[64vw] sm:w-[480px] max-w-[500px] h-[62%] sm:h-[68%] will-change-transform landscape-cutscene-beltfoot-panel"
              >
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="BELT_FOOT"
                  accentPrimary={ACCENT_ORANGE}
                  accentSecondary={ACCENT_CYAN}
                />
              </div>
            </div>

            {/* Crisp Locked Diagonal Title Banner */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[146%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="py-2 sm:py-3.5 border-y-4 border-white shadow-[0_0_32px_rgba(249,115,22,0.75)] flex flex-col items-center justify-center leading-none landscape-cutscene-banner-box"
                  style={{
                    background:
                      'linear-gradient(90deg, #9A3412 0%, #F97316 38%, #FACC15 62%, #38BDF8 100%)',
                  }}
                >
                  <span
                    className="text-lg sm:text-3xl font-black italic tracking-wider text-white -mb-0.5 sm:-mb-1 landscape-cutscene-slash-top"
                    style={{
                      fontFamily: 'var(--font-display)',
                      WebkitTextStroke: '1.5px #090A0F',
                      textShadow: '2px 2px 0 #090A0F',
                    }}
                  >
                    LIMIT BREAK!!
                  </span>
                  <span
                    className="text-xl sm:text-4xl font-black italic tracking-wide text-white landscape-cutscene-slash-bottom"
                    style={{
                      fontFamily: 'var(--font-display)',
                      WebkitTextStroke: '2px #090A0F',
                      textShadow: '4px 4px 0 #090A0F',
                    }}
                  >
                    RIDER ROCKET DRILL KICK!
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="h-11 sm:h-16 bg-black border-t border-sky-400/55 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAMEN RIDER FOURZE
            </span>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* PHASE 6: DRILL_CLOSE — Dramatic Foreground Drill Module Focus     */}
      {/* (Rotates ONLY the energy spiral around the drill cone axis!)      */}
      {/* ================================================================= */}
      {phase === 'DRILL_CLOSE' && (
        <div className="relative z-20 flex-1 min-h-0 overflow-hidden flex items-center justify-center bg-[#060C18]">
          {/* Diagonal cyan/orange speed backdrop */}
          <div
            className="absolute inset-0 opacity-65 pointer-events-none"
            style={{
              backgroundImage:
                'repeating-linear-gradient(-24deg, rgba(56,189,248,0.14) 0px, rgba(56,189,248,0.14) 6px, transparent 6px, transparent 22px)',
            }}
          />
          <div
            ref={drillCloseCamRef}
            className="relative flex items-center justify-center w-full h-full will-change-transform"
          >
            {/* Zoomed crop focused directly on F16's spinning Drill Module (L-leg) */}
            <div className="relative w-[340px] h-[340px] sm:w-[440px] sm:h-[440px] overflow-visible flex items-center justify-center">
              <img
                src={FOURZE_FINISHER_FRAMES.F16.file}
                alt="Drill Module Close-Up"
                draggable={false}
                className="max-w-none pointer-events-none"
                style={{
                  width: FOURZE_FINISHER_FRAMES.F16.width * 3.1,
                  height: FOURZE_FINISHER_FRAMES.F16.height * 3.1,
                  imageRendering: 'pixelated',
                  transform: 'translate(-22%, -26%)',
                  filter: 'drop-shadow(0 0 22px rgba(249,115,22,0.55))',
                }}
              />
              {/* Spinning Spiral Energy Rings strictly centered on the Drill tip axis */}
              <div
                ref={drillCloseRingRef}
                className="absolute left-[68%] top-[58%] w-52 h-52 sm:w-64 sm:h-64 pointer-events-none will-change-transform"
                style={{ transform: 'translate(-50%, -50%)' }}
              >
                <svg viewBox="0 0 120 120" className="w-full h-full">
                  <circle cx="60" cy="60" r="52" fill="none" stroke={ACCENT_CYAN} strokeWidth="4" strokeDasharray="24 14" />
                  <circle cx="60" cy="60" r="38" fill="none" stroke="#FACC15" strokeWidth="5" strokeDasharray="18 12" />
                  <circle cx="60" cy="60" r="24" fill="none" stroke={ACCENT_ORANGE} strokeWidth="4" strokeDasharray="12 8" />
                </svg>
              </div>
            </div>
          </div>

          <div className="absolute top-3 left-3 sm:left-8 px-3 py-1 bg-black/85 border border-sky-400/80 font-mono text-xs font-bold text-sky-300 tracking-wider">
            DRILL MODULE · FULL RPM
          </div>
          <div className="absolute bottom-4 inset-x-0 flex justify-center pointer-events-none">
            <div
              className="px-4 py-1.5 bg-[#060C18]/90 border-2 border-orange-400 text-lg sm:text-2xl font-black italic tracking-widest text-white shadow-[0_0_24px_rgba(249,115,22,0.65)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              LIMIT BREAK!
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* ARENA PHASES: SWITCH_ACT / LIMIT_BREAK / ASCENT / AERIAL / KICK / IMPACT / RECOVERY */}
      {/* ================================================================= */}
      {showArena && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          {/* Minimalist Top HUD Badge */}
          <div className="relative z-40 mx-3 sm:mx-8 mt-2.5 sm:mt-4 flex items-center gap-2">
            <div className="px-2.5 py-1 bg-black/85 border border-orange-400/85 font-mono text-[10px] sm:text-xs font-bold text-orange-300 tracking-wider">
              {PHASE_HUD_LABEL[phase]}
            </div>
            {phase === 'KICK' && (
              <div className="px-2 py-0.5 bg-sky-500/20 border border-sky-400/75 font-mono text-[10px] font-bold text-sky-200">
                {KICK_BEAT_BADGE[kickBeat]}
              </div>
            )}
            {isHitStop && (
              <div className="px-2 py-0.5 bg-orange-400 text-[#060C18] font-mono text-[10px] font-black">
                CRITICAL
              </div>
            )}
          </div>

          {/* Virtual Camera Stage */}
          <div
            ref={arenaCamRef}
            className="relative flex-1 min-h-0 w-full flex items-center justify-center will-change-transform"
          >
            {/* Perspective Launch Grid Floor (Drops downward during vertical Rocket Ascent!) */}
            <div
              ref={floorLayerRef}
              className="absolute inset-x-[-20%] bottom-[-6%] h-[36%] pointer-events-none opacity-65 will-change-transform"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(56,189,248,0.42) 1px, transparent 1px), linear-gradient(to bottom, rgba(249,115,22,0.28) 1px, transparent 1px)',
                backgroundSize: '42px 26px',
                transformOrigin: 'bottom center',
                borderTop: '2px solid rgba(56,189,248,0.45)',
              }}
            />

            {/* Single Clean Orange-White-Cyan Diagonal Dive Streak */}
            <div
              ref={streakRef}
              className="absolute left-1/2 top-[52%] w-[155vw] h-16 sm:h-24 pointer-events-none opacity-0 will-change-transform"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(249,115,22,0.5) 18%, rgba(254,240,138,0.92) 48%, rgba(56,189,248,0.78) 78%, transparent 100%)',
                boxShadow: '0 0 30px rgba(249,115,22,0.6)',
              }}
            />

            {/* Ground Contact Shadow (Scales down dynamically with altitude!) */}
            <div
              ref={shadowRef}
              className="absolute left-1/2 top-[67%] w-24 sm:w-28 h-3 sm:h-3.5 rounded-full bg-black/80 pointer-events-none will-change-transform"
              style={{ transform: 'translateX(-50%)' }}
            />

            {/* Landing Dust Burst (Pixel blocks fanning out on touchdown) */}
            <div
              ref={landingDustRef}
              className="absolute left-1/2 top-[66%] flex items-end gap-4 pointer-events-none opacity-0 will-change-transform"
            >
              <span className="w-5 h-3 bg-slate-200/80" />
              <span className="w-3 h-2 bg-sky-300/75" />
              <span className="w-8 h-1 bg-transparent" />
              <span className="w-3 h-2 bg-orange-300/75" />
              <span className="w-5 h-3 bg-slate-200/80" />
            </div>

            {/* Target Enemy Group (Stays grounded below during Fourze's vertical ascent!) */}
            <div className="absolute left-1/2 top-[66%] -translate-y-full translate-x-[6vw] z-20 flex items-end gap-2">
              {resolvedTargets.map((target, idx) => {
                const isPrimary = idx === 0;
                const enemySize = isPrimary ? (target.enemyDef?.isBoss ? 168 : 148) : 104;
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
                          size={enemySize}
                          formMode={target.formMode || 'BASE'}
                          flipX
                        />
                      ) : (
                        <PixelSprite
                          enemy={target.enemyDef}
                          anim={isTargetHit ? 'DAMAGE' : 'IDLE'}
                          size={enemySize}
                        />
                      )}
                    </div>
                    <div className="mt-1 px-2 py-0.5 bg-black/80 border border-rose-500/60 text-[9px] sm:text-[10px] font-mono font-bold text-rose-200 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}

              {/* Drill Contact Shockwaves & Pixel Debris */}
              {phase === 'IMPACT' && (
                <div className="absolute left-1/2 top-[44%] w-0 h-0 z-30 pointer-events-none">
                  <div
                    ref={impactRingRef}
                    className="absolute left-0 top-0 w-48 h-48 sm:w-60 sm:h-60 rounded-full border-4 border-orange-400 shadow-[0_0_26px_#F97316] will-change-transform"
                    style={{ transform: 'translate(-50%, -50%)' }}
                  >
                    <div className="absolute inset-4 rounded-full border-2 border-sky-300/95" />
                  </div>
                  <div
                    ref={impactBurstRef}
                    className="absolute left-0 top-0 w-0 h-0 will-change-transform"
                  >
                    {DEBRIS_CHUNKS.map((d) => {
                      const rad = (d.angleDeg * Math.PI) / 180;
                      const x = Math.round(Math.cos(rad) * d.distPx);
                      const y = Math.round(Math.sin(rad) * d.distPx);
                      return (
                        <span
                          key={d.id}
                          className="absolute"
                          style={{
                            left: x - d.sizePx / 2,
                            top: y - d.sizePx / 2,
                            width: d.sizePx,
                            height: d.sizePx,
                            backgroundColor: d.color,
                            boxShadow: `0 0 8px ${d.color}`,
                          }}
                        />
                      );
                    })}
                  </div>
                  <div className="absolute left-0 top-[-74px] sm:top-[-92px] -translate-x-1/2 whitespace-nowrap animate-bounce">
                    <span
                      className="text-xl sm:text-3xl font-black italic text-white"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '1.5px #9A3412',
                        textShadow: '3px 3px 0 #090A0F, 0 0 18px #F97316',
                      }}
                    >
                      DRILL BREAK!
                    </span>
                  </div>
                </div>
              )}

              {/* Codex-only Finish Explosion */}
              {showCodexExplosion && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-40">
                  <PixelExplosionEffect
                    accentPrimary={ACCENT_ORANGE}
                    accentSecondary={ACCENT_CYAN}
                  />
                </div>
              )}
            </div>

            {/* Fourze Actor (STRICTLY unmirrored! R-Arm Rocket, L-Leg Drill) */}
            <div
              ref={actorWrapRef}
              className="absolute left-1/2 top-[66%] z-30 w-0 h-0 will-change-transform pointer-events-none"
            >
              {/* Limit Break Activation Ring (SWITCH_ACT / LIMIT_BREAK) */}
              <div
                ref={switchRingRef}
                className="absolute left-0 -top-[92px] w-48 h-48 sm:w-56 sm:h-56 rounded-full border-2 border-sky-400/90 opacity-0 pointer-events-none will-change-transform"
                style={{
                  boxShadow: '0 0 24px rgba(56,189,248,0.6), inset 0 0 16px rgba(249,115,22,0.35)',
                }}
              >
                <div className="absolute inset-3 rounded-full border-2 border-dashed border-orange-400/90" />
              </div>

              <div
                ref={actorImgWrapRef}
                className="relative w-0 h-0 will-change-transform"
              >
                {/* Nozzle-Attached Stepped Pixel Rocket Exhaust (Always locked to R-Arm Nozzle!) */}
                <div
                  ref={rocketFlameRef}
                  className="absolute flex items-center justify-end pointer-events-none opacity-0 will-change-transform"
                  style={{
                    left: nozzleX + 4,
                    top: nozzleY,
                    width: 96,
                    height: 36,
                    transformOrigin: 'right center',
                  }}
                >
                  <div className="w-full h-3 bg-gradient-to-l from-white via-yellow-300 to-transparent shadow-[0_0_14px_#F97316]" />
                  <div className="absolute right-0 w-[82%] h-6 bg-orange-500/85" />
                  <div className="absolute right-0 w-[56%] h-4 bg-yellow-300" />
                  <div className="absolute right-0 w-[26%] h-2.5 bg-white" />
                </div>

                {/* Crisp 128px Nearest-Neighbor Extracted Finisher Frame */}
                <img
                  src={activeFrame.file}
                  alt={activeFrame.label}
                  draggable={false}
                  className="absolute max-w-none pointer-events-none"
                  style={{
                    left: spriteLeft,
                    top: spriteTop,
                    width: spriteW,
                    height: spriteH,
                    imageRendering: 'pixelated',
                    filter:
                      phase === 'IMPACT'
                        ? 'brightness(1.2) drop-shadow(0 0 16px rgba(249,115,22,0.9))'
                        : phase === 'LIMIT_BREAK' || phase === 'KICK'
                          ? 'drop-shadow(0 0 12px rgba(56,189,248,0.55))'
                          : 'drop-shadow(0 0 8px rgba(249,115,22,0.35))',
                  }}
                />

                {/* Longitudinal-Axis Spinning Drill Energy Overlay (Anchored to L-Leg Drill Tip!) */}
                {activeFrame.hasDrill && activeFrame.drillTipAnchor && (
                  <div
                    ref={drillSpinRef}
                    className="absolute w-16 h-16 pointer-events-none opacity-0 will-change-transform"
                    style={{
                      left: drillX - 10,
                      top: drillY - 8,
                    }}
                  >
                    <svg viewBox="0 0 64 64" className="w-full h-full">
                      <circle cx="32" cy="32" r="24" fill="none" stroke={ACCENT_CYAN} strokeWidth="3" strokeDasharray="14 10" />
                      <circle cx="32" cy="32" r="15" fill="none" stroke="#FACC15" strokeWidth="3" strokeDasharray="10 8" />
                    </svg>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Minimalist Bottom Bar */}
          <div className="relative z-40 mx-3 sm:mx-8 mb-2.5 sm:mb-4 border border-sky-400/75 bg-[#060C18]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-orange-300">KAMEN RIDER FOURZE</span>
            <span className="text-white hidden sm:inline">
              {phase === 'RECOVERY' && frameKey === 'F24'
                ? 'UCHUU KITAAA!!'
                : 'RIDER ROCKET DRILL KICK'}
            </span>
            <span className="text-sky-300">
              {activeFrame.key} · {phase === 'RECOVERY' ? 'COMPLETE' : 'LIMIT BREAK'}
            </span>
          </div>
        </div>
      )}

      {/* Restrained Orange-White Impact Flash (capped <= 0.44, never whiteout) */}
      <div
        ref={impactFlashRef}
        className="absolute inset-0 z-45 pointer-events-none opacity-0"
        style={{
          background:
            'radial-gradient(circle at 56% 52%, rgba(255,250,235,0.9) 0%, rgba(249,115,22,0.62) 44%, rgba(56,189,248,0.28) 70%, transparent 88%)',
        }}
      />
    </div>
  );
};
