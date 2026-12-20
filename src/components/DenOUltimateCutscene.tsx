import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import { DENO_AURA_SWORD_BLADE, DENO_DENGASHER_HILT } from '../data/denoAnimSprites';
import {
  DENO_FINISHER_SPRITES,
  DenOFinisherPose,
} from '../data/denoFinisherSprites';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  RiderCinemaPanelCanvas,
  UltimateTargetEnemy,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';
import { UltimateCutsceneProps } from './UltimateCutscene';

type CutscenePhase = 'CHARGE' | 'CUTIN' | 'ACTION';
type ActionStageId =
  | 'FULL_CHARGE'
  | 'ORE_NO_HISSATSU'
  | 'BLADE_RELEASE'
  | 'ENERGY_CHARGE'
  | 'SWORD_LAUNCH'
  | 'EXTREME_SLASH'
  | 'IMPACT'
  | 'FINISH_POSE';

const DENO_EMBLEM = '/assets/emblems/08_den-o.png';

// Total duration: 6400ms (strictly inside 5–7s spec)
// CHARGE (0–650ms) + CUTIN (650–1300ms) + ACTION (1300–6400ms = 5100ms)
const PHASE_CUTIN_MS = 650;
const PHASE_ACTION_MS = 1300;
export const DENO_ULTIMATE_DURATION_MS = 6400;

const STAGE_TIMELINE: Array<{
  stage: ActionStageId;
  label: string;
  offsetMs: number;
}> = [
  { stage: 'FULL_CHARGE', label: '01 · FULL CHARGE', offsetMs: 0 },
  { stage: 'ORE_NO_HISSATSU', label: '02 · ORE NO HISSATSU!', offsetMs: 560 },
  { stage: 'BLADE_RELEASE', label: '03 · AURA SWORD RELEASE', offsetMs: 1120 },
  { stage: 'ENERGY_CHARGE', label: '04 · ENERGY CHARGE', offsetMs: 1740 },
  { stage: 'SWORD_LAUNCH', label: '05 · SWORD LAUNCH', offsetMs: 2360 },
  { stage: 'EXTREME_SLASH', label: '06 · EXTREME SLASH', offsetMs: 3000 },
  { stage: 'IMPACT', label: '07 · CROSS IMPACT', offsetMs: 3680 },
  { stage: 'FINISH_POSE', label: '08 · ORE, SANJOU!', offsetMs: 4380 },
];

export function getDenOUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(DENO_ULTIMATE_DURATION_MS * scale);
}

const IMPACT_SPARKS = Array.from({ length: 12 }, (_, idx) => {
  const angle = (idx * Math.PI * 2) / 12;
  return {
    id: idx,
    dx: Math.cos(angle),
    dy: Math.sin(angle),
    size: idx % 2 === 0 ? 6 : 4,
    color: idx % 3 === 0 ? '#FFF7ED' : idx % 2 === 0 ? '#FB923C' : '#DC2626',
  };
});

const ENERGY_TRAIL_LINES = Array.from({ length: 10 }, (_, idx) => ({
  id: idx,
  topPct: 18 + ((idx * 7.2) % 62),
  widthPct: 16 + ((idx * 11) % 24),
  color: idx % 3 === 0 ? '#FDE047' : idx % 2 === 0 ? '#FB923C' : '#EF4444',
  offset: (idx * 23) % 100,
}));

// Offscreen nearest-neighbor pixel canvas cache (Ex-Aid pipeline standard)
const denOFinisherCache = new Map<DenOFinisherPose, HTMLCanvasElement>();
const weaponCache = new Map<'HILT' | 'AURA_SWORD', HTMLCanvasElement>();

function getDenOFinisherCanvas(pose: DenOFinisherPose): HTMLCanvasElement | null {
  const cached = denOFinisherCache.get(pose);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const frame = DENO_FINISHER_SPRITES[pose];
  if (!frame) return null;
  const cvs = document.createElement('canvas');
  cvs.width = frame.width;
  cvs.height = frame.height;
  const ctx = cvs.getContext('2d');
  if (!ctx) return null;
  for (let r = 0; r < frame.height; r++) {
    for (let c = 0; c < frame.width; c++) {
      const hex = frame.matrix[r]?.[c];
      if (!hex) continue;
      ctx.fillStyle = hex;
      ctx.fillRect(c, r, 1, 1);
    }
  }
  denOFinisherCache.set(pose, cvs);
  return cvs;
}

function getWeaponCanvas(kind: 'HILT' | 'AURA_SWORD'): HTMLCanvasElement | null {
  const cached = weaponCache.get(kind);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const mat = kind === 'HILT' ? DENO_DENGASHER_HILT : DENO_AURA_SWORD_BLADE;
  const cvs = document.createElement('canvas');
  cvs.width = mat[0].length;
  cvs.height = mat.length;
  const ctx = cvs.getContext('2d');
  if (!ctx) return null;
  for (let r = 0; r < mat.length; r++) {
    for (let c = 0; c < mat[0].length; c++) {
      const hex = mat[r]?.[c];
      if (!hex) continue;
      ctx.fillStyle = hex;
      ctx.fillRect(c, r, 1, 1);
    }
  }
  weaponCache.set(kind, cvs);
  return cvs;
}

const PixelPoseCanvas: React.FC<{
  pose: DenOFinisherPose;
  heightPx: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({ pose, heightPx, className = '', style }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frame = DENO_FINISHER_SPRITES[pose];
  // Uniform 64px Ex-Aid reference height scaling
  const scale = heightPx / 64;
  const w = Math.max(16, Math.round((frame?.width ?? 47) * scale));
  const h = Math.max(16, Math.round((frame?.height ?? 64) * scale));

  useEffect(() => {
    const cvs = canvasRef.current;
    const src = getDenOFinisherCanvas(pose);
    if (!cvs || !src) return;
    cvs.width = src.width;
    cvs.height = src.height;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, src.width, src.height);
    ctx.drawImage(src, 0, 0);
  }, [pose]);

  return (
    <canvas
      ref={canvasRef}
      width={frame?.width ?? 47}
      height={frame?.height ?? 64}
      className={className}
      style={{
        width: `${w}px`,
        height: `${h}px`,
        imageRendering: 'pixelated',
        ...style,
      }}
    />
  );
};

const WeaponLayerCanvas: React.FC<{
  kind: 'HILT' | 'AURA_SWORD';
  scale: number;
  style?: React.CSSProperties;
}> = ({ kind, scale, style }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mat = kind === 'HILT' ? DENO_DENGASHER_HILT : DENO_AURA_SWORD_BLADE;
  const w = mat[0].length;
  const h = mat.length;

  useEffect(() => {
    const cvs = canvasRef.current;
    const src = getWeaponCanvas(kind);
    if (!cvs || !src) return;
    cvs.width = w;
    cvs.height = h;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0);
  }, [kind, w, h]);

  return (
    <canvas
      ref={canvasRef}
      width={w}
      height={h}
      style={{
        width: `${Math.round(w * scale)}px`,
        height: `${Math.round(h * scale)}px`,
        imageRendering: 'pixelated',
        ...style,
      }}
    />
  );
};

function getStagePose(stage: ActionStageId): DenOFinisherPose {
  switch (stage) {
    case 'FULL_CHARGE':
      return 'FULL_CHARGE';
    case 'ORE_NO_HISSATSU':
      return 'HISSATSU_STANCE';
    case 'BLADE_RELEASE':
      return 'BLADE_DETACH';
    case 'ENERGY_CHARGE':
      return 'ENERGY_CHARGE';
    case 'SWORD_LAUNCH':
      return 'FLYING_SLASH';
    case 'EXTREME_SLASH':
      return 'EXTREME_SLASH';
    case 'IMPACT':
      return 'EXTREME_SLASH';
    case 'FINISH_POSE':
      return 'FINISH_POSE';
  }
}

function getHeroPosition(stage: ActionStageId): { leftPct: number; bottomPct: number; scale: number } {
  switch (stage) {
    case 'FULL_CHARGE':
      return { leftPct: 24, bottomPct: 16, scale: 1.06 };
    case 'ORE_NO_HISSATSU':
      return { leftPct: 26, bottomPct: 16, scale: 1.08 };
    case 'BLADE_RELEASE':
      return { leftPct: 28, bottomPct: 16, scale: 1.08 };
    case 'ENERGY_CHARGE':
      return { leftPct: 32, bottomPct: 16, scale: 1.1 };
    case 'SWORD_LAUNCH':
      return { leftPct: 36, bottomPct: 18, scale: 1.12 };
    case 'EXTREME_SLASH':
      return { leftPct: 48, bottomPct: 18, scale: 1.12 };
    case 'IMPACT':
      return { leftPct: 48, bottomPct: 18, scale: 1.1 };
    case 'FINISH_POSE':
      return { leftPct: 26, bottomPct: 16, scale: 1.08 };
  }
}

export const DenOUltimateCutscene: React.FC<UltimateCutsceneProps> = ({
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
  const [stage, setStage] = useState<ActionStageId>('FULL_CHARGE');
  const [fxTick, setFxTick] = useState(0);
  const [audioMuted, setAudioMuted] = useState(
    () => !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001
  );
  const completedRef = useRef(false);
  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;

  const scale = speedMultiplier >= 2 ? 0.62 : 1;

  const resolvedTargets: UltimateTargetEnemy[] = useMemo(
    () => (targetEnemies && targetEnemies.length > 0 ? targetEnemies.slice(0, 3) : [FALLBACK_CUTSCENE_ENEMY]),
    [targetEnemies]
  );

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  };

  useEffect(() => {
    completedRef.current = false;
    setPhase('CHARGE');
    setStage('FULL_CHARGE');

    const playCue = (fn: () => void) => {
      if (allowAudio && !audioMutedRef.current && soundFx.getEffectiveVolume('ultimate') > 0.001) {
        fn();
      }
    };

    const timers: number[] = [];
    timers.push(
      window.setTimeout(() => {
        setPhase('CUTIN');
        playCue(() => soundFx.ultimate());
      }, Math.round(PHASE_CUTIN_MS * scale)),
      window.setTimeout(() => {
        setPhase('ACTION');
        setStage('FULL_CHARGE');
        playCue(() => soundFx.cutsceneCue('sparkle'));
      }, Math.round(PHASE_ACTION_MS * scale))
    );

    STAGE_TIMELINE.slice(1).forEach(({ stage: nextStage, offsetMs }) => {
      timers.push(
        window.setTimeout(() => {
          setStage(nextStage);
          if (nextStage === 'BLADE_RELEASE' || nextStage === 'ENERGY_CHARGE') {
            playCue(() => soundFx.cutsceneCue('sparkle'));
          } else if (nextStage === 'EXTREME_SLASH' || nextStage === 'IMPACT') {
            playCue(() => soundFx.cutsceneCue('hit'));
          }
        }, Math.round((PHASE_ACTION_MS + offsetMs) * scale))
      );
    });

    timers.push(window.setTimeout(finishOnce, Math.round(DENO_ULTIMATE_DURATION_MS * scale)));

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, scale, allowAudio]);

  // 15 FPS deterministic pixel FX clock (~66ms, matching Ex-Aid standard)
  useEffect(() => {
    const id = window.setInterval(() => setFxTick((t) => (t + 1) % 60), 66);
    return () => window.clearInterval(id);
  }, []);

  const currentStageMeta = STAGE_TIMELINE.find((s) => s.stage === stage) ?? STAGE_TIMELINE[0];
  const isEnemyHit = stage === 'EXTREME_SLASH' || stage === 'IMPACT';
  const showEnergyTrails = stage === 'ENERGY_CHARGE' || stage === 'SWORD_LAUNCH' || stage === 'EXTREME_SLASH';
  const heroPos = getHeroPosition(stage);
  const currentPose = getStagePose(stage);

  // Separate Layer 3 (Aura Sword) projectile travel across screen during SWORD_LAUNCH -> EXTREME_SLASH
  const auraSwordProgress =
    stage === 'BLADE_RELEASE'
      ? 0.25
      : stage === 'SWORD_LAUNCH'
        ? Math.min(1, 0.35 + ((fxTick % 10) / 10) * 0.65)
        : 0;

  return (
    <div
      role="dialog"
      aria-label="Kamen Rider Den-O Sword Form Extreme Slash"
      className={`fixed inset-0 z-[80] overflow-hidden select-none flex flex-col justify-between bg-[#0E0707] ${
        stage === 'IMPACT' ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Audio & Skip controls */}
      <div className="absolute top-2.5 right-3 z-50 flex items-center gap-2">
        {allowAudio && (
          <button
            onClick={() => {
              soundFx.unlockAudio();
              setAudioMuted((prev) => !prev);
            }}
            aria-label={audioMuted ? 'เปิดเสียงท่าไม้ตาย' : 'ปิดเสียงท่าไม้ตาย'}
            className="inline-flex items-center justify-center p-1.5 bg-[#1B0A0A]/90 hover:bg-[#311111] border border-orange-400/70 text-orange-200 cursor-pointer"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
        <button
          onClick={finishOnce}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1B0A0A]/90 hover:bg-[#311111] border border-amber-300/80 text-amber-100 text-xs font-mono font-bold cursor-pointer"
        >
          <span>SKIP</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* PHASE 1: FULL CHARGE (Rider Pass Scan at Den-O Belt) */}
      {phase === 'CHARGE' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col items-center justify-center bg-[#120707]">
          <div
            className="absolute inset-0 pointer-events-none opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(239,68,68,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(251,146,60,0.18) 1px, transparent 1px)',
              backgroundSize: '32px 32px',
            }}
          />

          <div className="relative w-56 h-56 sm:w-72 sm:h-72 flex items-center justify-center">
            <div
              className="absolute w-44 h-44 sm:w-56 sm:h-56 border-2 border-orange-400 pointer-events-none"
              style={{
                transform: `rotate(${(fxTick * 8) % 360}deg)`,
              }}
            />
            <div className="relative z-10">
              <PixelPoseCanvas pose="FULL_CHARGE" heightPx={172} />
            </div>
          </div>

          <div className="mt-2 px-4 py-1 bg-[#1A0909]/95 border border-red-500/80 text-center">
            <div
              className="text-sm sm:text-xl font-black tracking-[0.18em] text-orange-200"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              FULL CHARGE!
            </div>
            <div className="text-[10px] sm:text-xs font-mono text-red-300 tracking-widest">
              RIDER PASS SCANNED · DEN-O BELT
            </div>
          </div>
        </div>
      )}

      {/* PHASE 2: TOKUSATSU CUT-IN */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#090404]">
          <div className="h-11 sm:h-14 bg-black border-b border-red-500/50 flex items-center justify-center gap-3">
            <img
              src={DENO_EMBLEM}
              alt="Den-O Emblem"
              className="w-6 h-6 sm:w-8 sm:h-8 object-contain"
              style={{ imageRendering: 'pixelated' }}
            />
            <span
              className="text-sm sm:text-2xl font-black tracking-[0.18em] text-orange-200"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              ORE NO HISSATSU WAZA · PART 2
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#0A0404]">
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#450A0A] via-[#991B1B]/85 to-[#1C1917]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 26%, 0 74%)' }}
            >
              <div className="absolute left-[4%] sm:left-[7%] top-[4%] w-[56vw] sm:w-[420px] max-w-[440px] h-[66%]">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="FACE"
                  accentPrimary="#EF4444"
                  accentSecondary="#FB923C"
                />
              </div>
            </div>

            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#7C2D12] via-[#1C1917] to-[#450A0A]"
              style={{ clipPath: 'polygon(0 74%, 100% 26%, 100% 100%, 0 100%)' }}
            >
              <div className="absolute right-[4%] sm:right-[6%] bottom-[4%] w-[68vw] sm:w-[500px] max-w-[520px] h-[64%]">
                <RiderCinemaPanelCanvas
                  character={character}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  variant="BELT_FOOT"
                  accentPrimary="#FB923C"
                  accentSecondary="#FDE047"
                />
              </div>
            </div>

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[142%] z-30 pointer-events-none -rotate-[13deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="py-2 sm:py-3 border-y-4 border-amber-200 flex flex-col items-center justify-center"
                  style={{
                    background: 'linear-gradient(90deg, #7F1D1D 0%, #DC2626 35%, #F97316 70%, #7C2D12 100%)',
                  }}
                >
                  <span
                    className="text-xl sm:text-4xl md:text-5xl font-black italic tracking-[0.14em] text-white"
                    style={{
                      fontFamily: 'var(--font-display)',
                      WebkitTextStroke: '1.5px #090A0F',
                      textShadow: '3px 3px 0 #090A0F',
                    }}
                  >
                    {skillName.toUpperCase()}!
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="h-10 sm:h-12 bg-black border-t border-red-500/50 flex items-center justify-center">
            <span
              className="text-xs sm:text-xl font-bold tracking-[0.22em] text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KAMEN RIDER DEN-O · SWORD FORM
            </span>
          </div>
        </div>
      )}

      {/* PHASE 3: 8-STAGE EXTREME SLASH (5 Independent Layers, Zero Blur) */}
      {phase === 'ACTION' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          <div className="relative z-[42] mx-3 sm:mx-8 mt-2.5 flex items-center justify-between px-3 py-1 bg-[#180808]/90 border border-red-500/70">
            <div className="flex items-center gap-2">
              <img
                src={DENO_EMBLEM}
                alt="Den-O"
                className="w-4 h-4 sm:w-5 sm:h-5 object-contain"
                style={{ imageRendering: 'pixelated' }}
              />
              <span className="text-[10px] sm:text-xs font-mono font-bold tracking-wider text-orange-200">
                {currentStageMeta.label}
              </span>
            </div>
            <span className="text-[10px] sm:text-xs font-mono font-bold text-red-300 pr-20 sm:pr-24">
              {stage === 'SWORD_LAUNCH' ? 'AURA SWORD DETACHED' : stage === 'IMPACT' ? 'EXTREME SLASH HIT!' : 'SWORD FORM'}
            </span>
          </div>

          <div
            className="relative flex-1 min-h-0 overflow-hidden"
            style={{
              background:
                stage === 'EXTREME_SLASH' || stage === 'IMPACT'
                  ? 'linear-gradient(180deg, #2C0B0B 0%, #451010 56%, #140707 100%)'
                  : 'linear-gradient(180deg, #1E1313 0%, #2C1818 58%, #100808 100%)',
            }}
          >
            {/* Subtle Arena Ground */}
            <div
              className="absolute inset-x-0 bottom-0 h-[24%] pointer-events-none border-t border-red-500/40"
              style={{
                background: 'linear-gradient(180deg, #2B1212 0%, #0D0505 100%)',
              }}
            />

            {/* Layer 4: Energy Trails (crisp red-orange horizontal energy lines) */}
            {showEnergyTrails && (
              <div className="absolute inset-0 z-[22] pointer-events-none overflow-hidden">
                {ENERGY_TRAIL_LINES.map((line) => {
                  const left = ((line.offset - fxTick * 12) % 135 + 135) % 135 - 20;
                  return (
                    <div
                      key={line.id}
                      className="absolute h-[2px]"
                      style={{
                        top: `${line.topPct}%`,
                        left: `${left}%`,
                        width: `${line.widthPct}%`,
                        backgroundColor: line.color,
                        opacity: 0.58,
                      }}
                    />
                  );
                })}
              </div>
            )}

            {/* Target Opponent(s) */}
            <div className="absolute right-[10%] sm:right-[15%] bottom-[16%] z-[25] flex items-end gap-2">
              {resolvedTargets.map((target, idx) => {
                const isPrimary = idx === 0;
                const sz = isPrimary ? (target.enemyDef?.isBoss ? 156 : 138) : 104;
                return (
                  <div
                    key={`${target.name}-${idx}`}
                    className={`relative flex flex-col items-center ${!isPrimary ? 'hidden sm:flex opacity-85' : ''}`}
                    style={{
                      transform:
                        stage === 'IMPACT'
                          ? 'translateX(12px)'
                          : stage === 'EXTREME_SLASH'
                            ? 'translateX(6px)'
                            : undefined,
                    }}
                  >
                    {target.isRivalRider && target.charDef ? (
                      <PixelSprite
                        character={target.charDef}
                        mode="BATTLE"
                        anim={isEnemyHit ? 'DAMAGE' : 'IDLE'}
                        size={sz}
                        formMode={target.formMode || 'BASE'}
                        flipX
                      />
                    ) : (
                      <PixelSprite
                        enemy={target.enemyDef}
                        anim={isEnemyHit ? 'DAMAGE' : 'IDLE'}
                        size={sz}
                      />
                    )}
                    <div className="mt-1 px-2 py-0.5 bg-black/85 border border-red-500/50 text-[9px] sm:text-[10px] font-mono font-bold text-orange-100 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Layer 1: Character (Den-O Sword Form, exact Ex-Aid 64px pixel grid) */}
            <div
              className="absolute z-[32]"
              style={{
                left: `${heroPos.leftPct}%`,
                bottom: `${heroPos.bottomPct}%`,
                transform: `translateX(-50%) scale(${heroPos.scale})`,
                transition: 'left 260ms steps(6), bottom 180ms steps(4)',
              }}
            >
              <PixelPoseCanvas pose={currentPose} heightPx={164} />
            </div>

            {/* Layer 2: DenGasher Hilt + Red Tether Cord (separate visual layer on release/launch) */}
            {(stage === 'BLADE_RELEASE' || stage === 'SWORD_LAUNCH') && (
              <>
                <div
                  className="absolute z-[33] pointer-events-none"
                  style={{
                    left: `${heroPos.leftPct - 2}%`,
                    bottom: `${heroPos.bottomPct + 14}%`,
                  }}
                >
                  <WeaponLayerCanvas kind="HILT" scale={3.2} />
                </div>
                <svg
                  className="absolute inset-0 w-full h-full z-[31] pointer-events-none"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  <path
                    d={`M ${heroPos.leftPct + 1} ${100 - (heroPos.bottomPct + 16)} Q ${heroPos.leftPct + 18} ${100 - (heroPos.bottomPct + 4 + (fxTick % 3))} ${
                      stage === 'BLADE_RELEASE' ? heroPos.leftPct + 20 : 38 + auraSwordProgress * 36
                    } ${stage === 'BLADE_RELEASE' ? 100 - (heroPos.bottomPct + 20) : 100 - (heroPos.bottomPct + 22)}`}
                    fill="none"
                    stroke="#EF4444"
                    strokeWidth="0.65"
                  />
                  <path
                    d={`M ${heroPos.leftPct + 1} ${100 - (heroPos.bottomPct + 16)} Q ${heroPos.leftPct + 18} ${100 - (heroPos.bottomPct + 4 + (fxTick % 3))} ${
                      stage === 'BLADE_RELEASE' ? heroPos.leftPct + 20 : 38 + auraSwordProgress * 36
                    } ${stage === 'BLADE_RELEASE' ? 100 - (heroPos.bottomPct + 20) : 100 - (heroPos.bottomPct + 22)}`}
                    fill="none"
                    stroke="#FDE047"
                    strokeWidth="0.24"
                  />
                </svg>
              </>
            )}

            {/* Layer 3: Detached Aura Sword launching straight toward opponent */}
            {stage === 'SWORD_LAUNCH' && (
              <div
                className="absolute z-[34] pointer-events-none"
                style={{
                  left: `${36 + auraSwordProgress * 36}%`,
                  bottom: `${heroPos.bottomPct + 18}%`,
                  transform: 'translate(-50%, 50%) rotate(18deg)',
                }}
              >
                <WeaponLayerCanvas kind="AURA_SWORD" scale={4.2} />
              </div>
            )}

            {/* Layer 5: Cross-Shaped Energy Impact & Expanding Shockwave (Zero Blur, NO cartoon fireball) */}
            {stage === 'IMPACT' && (
              <div
                className="absolute z-[36] pointer-events-none flex items-center justify-center"
                style={{
                  left: '70%',
                  bottom: '34%',
                  transform: 'translate(-50%, 50%)',
                }}
              >
                {/* Crisp Cross-Shaped Red-Orange Energy Slash */}
                <div
                  className="absolute bg-red-500 border border-amber-200"
                  style={{
                    width: `${130 + (fxTick % 4) * 20}px`,
                    height: '12px',
                    transform: 'rotate(38deg)',
                  }}
                />
                <div
                  className="absolute bg-orange-300 border border-white"
                  style={{
                    width: `${130 + (fxTick % 4) * 20}px`,
                    height: '10px',
                    transform: 'rotate(-38deg)',
                  }}
                />
                {/* Expanding Shockwave Rings */}
                <div
                  className="absolute border-4 border-orange-300"
                  style={{
                    width: `${82 + (fxTick % 4) * 22}px`,
                    height: `${82 + (fxTick % 4) * 22}px`,
                    transform: 'rotate(45deg)',
                  }}
                />
                <div
                  className="absolute border-2 border-red-400 rounded-full"
                  style={{
                    width: `${118 + (fxTick % 4) * 24}px`,
                    height: `${118 + (fxTick % 4) * 24}px`,
                  }}
                />
                <div className="absolute w-8 h-8 bg-[#FFF7ED] border-2 border-orange-400 rotate-45" />
                {IMPACT_SPARKS.map((s) => {
                  const dist = 28 + (fxTick % 5) * 18;
                  return (
                    <div
                      key={s.id}
                      className="absolute"
                      style={{
                        width: `${s.size}px`,
                        height: `${s.size}px`,
                        backgroundColor: s.color,
                        transform: `translate(${Math.round(s.dx * dist)}px, ${Math.round(s.dy * dist)}px)`,
                      }}
                    />
                  );
                })}
              </div>
            )}

            {/* Iconic Crisp Callout Banner */}
            {(stage === 'ORE_NO_HISSATSU' || stage === 'EXTREME_SLASH' || stage === 'FINISH_POSE') && (
              <div className="absolute z-[40] left-1/2 -translate-x-1/2 top-[12%] pointer-events-none">
                <div
                  className="px-4 sm:px-6 py-1 border-2 border-amber-200 bg-[#220909]/92 font-black italic text-base sm:text-3xl tracking-[0.14em] text-white whitespace-nowrap"
                  style={{
                    fontFamily: 'var(--font-display)',
                    textShadow: '2px 2px 0 #090A0F',
                  }}
                >
                  {stage === 'ORE_NO_HISSATSU'
                    ? 'ORE NO HISSATSU!'
                    : stage === 'EXTREME_SLASH'
                      ? 'EXTREME SLASH!'
                      : 'ORE, SANJOU!'}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Stage Progress Strip */}
          <div className="relative z-[42] mx-3 sm:mx-8 mb-2.5 flex items-center gap-1">
            {STAGE_TIMELINE.map((s) => {
              const active = s.stage === stage;
              const passed = STAGE_TIMELINE.indexOf(s) < STAGE_TIMELINE.findIndex((x) => x.stage === stage);
              return (
                <div
                  key={s.stage}
                  className={`flex-1 h-1.5 border ${
                    active
                      ? 'bg-orange-300 border-white'
                      : passed
                        ? 'bg-red-600 border-red-400'
                        : 'bg-zinc-900 border-zinc-700'
                  }`}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
