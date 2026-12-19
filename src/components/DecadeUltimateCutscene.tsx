import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import { CharacterDefinition, RiderFormMode } from '../types/game';
import { soundFx } from '../utils/soundFx';
import {
  FALLBACK_CUTSCENE_ENEMY,
  PixelExplosionEffect,
  RiderCinemaPanelCanvas,
  UltimateTargetEnemy,
} from './CutsceneEffects';
import { PixelSprite } from './PixelSprite';

export type DecadeUltimatePhase = 'CHARGE' | 'CUTIN' | 'STRIKE' | 'IMPACT';

export interface DecadeUltimateCutsceneProps {
  character: CharacterDefinition;
  formMode?: RiderFormMode;
  customImageUrl?: string;
  skillName: string;
  speedMultiplier?: number;
  targetEnemies?: UltimateTargetEnemy[];
  showExplosionInCutscene?: boolean;
  allowAudio?: boolean;
  damageNumber?: number;
  onComplete: () => void;
}

export function getDecadeUltimateDurationMs(speedMultiplier = 1): number {
  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  return Math.round(4150 * scale);
}

const DECADE_PARTICLES = Array.from({ length: 28 }, (_, idx) => ({
  id: idx,
  leftPct: ((idx * 17 + 7) % 94) + 3,
  delayMs: (idx * 110) % 1200,
  sizePx: idx % 3 === 0 ? 8 : 5,
  color: idx % 3 === 0 ? '#22C55E' : idx % 2 === 0 ? '#EC4899' : '#F472B6',
}));

const DECADE_HIT_POPUPS = [
  { id: 'dh-1', text: 'CARD!', top: '24%', left: '52%', delay: 0, bg: 'from-pink-500 to-fuchsia-700', border: '#FFFFFF' },
  { id: 'dh-2', text: 'RIDE!', top: '44%', left: '68%', delay: 110, bg: 'from-emerald-400 to-green-700', border: '#FFFFFF' },
  { id: 'dh-3', text: 'CRITICAL!', top: '34%', left: '40%', delay: 200, bg: 'from-amber-400 via-pink-500 to-fuchsia-700', border: '#FEF08A' },
  { id: 'dh-4', text: 'DECADE!!', top: '60%', left: '56%', delay: 280, bg: 'from-fuchsia-500 via-pink-500 to-rose-600', border: '#FFFFFF' },
];

const DIMENSION_CARD_SLOTS = [
  { id: 'dc-0', left: '26%', top: '16%', scale: 0.72, delay: 0 },
  { id: 'dc-1', left: '36%', top: '24%', scale: 0.80, delay: 70 },
  { id: 'dc-2', left: '46%', top: '32%', scale: 0.88, delay: 140 },
  { id: 'dc-3', left: '56%', top: '40%', scale: 0.96, delay: 210 },
  { id: 'dc-4', left: '66%', top: '48%', scale: 1.04, delay: 280 },
];

/**
 * Iconic Pixel Rider Heroes Ultimate Cutscene for Kamen Rider Decade (PR-011):
 * Styled strictly after Ex-Aid's signature 4-phase Tokusatsu Arcade sequence:
 * 1. CHARGE  — Retro cyber grid, double neon ring, crisp pixel Decade model & PLAYER 01 // DECADE HUD
 * 2. CUTIN   — Full-bleed diagonal split: zoomed Decade helmet (top-left), zoomed Decadriver belt (bottom-right),
 *              and bold diagonal slash banner "FINAL ATTACK RIDE / DIMENSION KICK!"
 * 3. STRIKE  — Diving Dimension Kick straight through 5 glowing perspective Ride Cards into target enemy
 * 4. IMPACT  — Crisp 48x48 pixel explosion, shockwaves, 9,999 damage number & quote bar
 */
export const DecadeUltimateCutscene: React.FC<DecadeUltimateCutsceneProps> = ({
  character,
  formMode = 'BASE',
  customImageUrl,
  skillName,
  speedMultiplier = 1,
  targetEnemies,
  showExplosionInCutscene = false,
  allowAudio = true,
  damageNumber = 9999,
  onComplete,
}) => {
  const [phase, setPhase] = useState<DecadeUltimatePhase>('CHARGE');
  const [strikeHit, setStrikeHit] = useState(false);
  const [strikePassed, setStrikePassed] = useState(false);
  const [litCards, setLitCards] = useState(0);
  const [audioMuted, setAudioMuted] = useState(
    () => !allowAudio || soundFx.getEffectiveVolume('ultimate') <= 0.001
  );

  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const resolvedTargets = useMemo(
    () => (targetEnemies && targetEnemies.length > 0 ? targetEnemies.slice(0, 3) : [FALLBACK_CUTSCENE_ENEMY]),
    [targetEnemies]
  );

  const scale = speedMultiplier >= 2 ? 0.62 : 1;
  const accentPrimary = '#EC4899';
  const accentSecondary = '#22C55E';

  const slashTitle = useMemo(() => {
    const clean = (skillName || 'DIMENSION KICK').trim().toUpperCase();
    if (clean.includes('DIMENSION')) {
      return { top: 'FINAL ATTACK RIDE', main: 'DIMENSION KICK!' };
    }
    const words = clean.split(/\s+/);
    if (words.length >= 2) {
      return { top: words[0], main: `${words.slice(1).join(' ').replace(/!+$/, '')}!` };
    }
    return { top: 'FINAL ATTACK RIDE', main: `${clean.replace(/!+$/, '')}!` };
  }, [skillName]);

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    soundFx.stopGachaPhaseSfx(60);
    onCompleteRef.current();
  };

  useEffect(() => {
    return soundFx.subscribeSettings(() => {
      if (!allowAudio) return;
      setAudioMuted(soundFx.getEffectiveVolume('ultimate') <= 0.001);
    });
  }, [allowAudio]);

  useEffect(() => {
    completedRef.current = false;
    setPhase('CHARGE');
    setStrikeHit(false);
    setStrikePassed(false);
    setLitCards(0);

    const playCue = (fn: () => void) => {
      if (allowAudio && !audioMutedRef.current && soundFx.getEffectiveVolume('ultimate') > 0.001) {
        fn();
      }
    };

    playCue(() => {
      soundFx.cutsceneCue('sparkle');
      soundFx.gachaCardReveal('SR');
    });

    const chargeMs = 1150;
    const cutinMs = 2650;
    const hitMs = cutinMs + 420;
    const passMs = cutinMs + 780;
    const detonateMs = 4150;
    const doneMs = 5150;

    const timers: number[] = [
      // Phase 2: Iconic Ex-Aid-style diagonal Face / Decadriver / Banner Cut-In
      window.setTimeout(() => {
        setPhase('CUTIN');
        playCue(() => {
          soundFx.cutsceneCue('hit');
          soundFx.gachaCardReveal('UR');
        });
      }, Math.round(chargeMs * scale)),

      // Phase 3: Diving Dimension Kick through 5 glowing Dimension Ride Cards
      window.setTimeout(() => {
        setPhase('STRIKE');
        setLitCards(1);
        playCue(() => soundFx.ultimate());
      }, Math.round(cutinMs * scale)),

      window.setTimeout(() => setLitCards(2), Math.round((cutinMs + 95) * scale)),
      window.setTimeout(() => setLitCards(3), Math.round((cutinMs + 190) * scale)),
      window.setTimeout(() => setLitCards(4), Math.round((cutinMs + 285) * scale)),
      window.setTimeout(() => setLitCards(5), Math.round((cutinMs + 370) * scale)),

      window.setTimeout(() => {
        setStrikeHit(true);
        playCue(() => soundFx.cutsceneCue('hit'));
      }, Math.round(hitMs * scale)),

      window.setTimeout(() => {
        setStrikePassed(true);
      }, Math.round(passMs * scale)),
    ];

    if (showExplosionInCutscene) {
      timers.push(
        window.setTimeout(() => {
          setStrikeHit(true);
          setStrikePassed(true);
          setPhase('IMPACT');
          playCue(() => soundFx.explosion());
        }, Math.round(detonateMs * scale)),
        window.setTimeout(() => {
          finishOnce();
        }, Math.round(doneMs * scale))
      );
    } else {
      timers.push(
        window.setTimeout(() => {
          finishOnce();
        }, Math.round(detonateMs * scale))
      );
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      soundFx.stopGachaPhaseSfx(40);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, formMode, scale, showExplosionInCutscene, allowAudio]);

  const content = (
    <div
      role="dialog"
      aria-label={`${character.title} Ultimate Finisher`}
      className={`fixed inset-0 z-[9999] overflow-hidden select-none flex flex-col justify-between bg-[#090412] ${
        phase === 'STRIKE' || phase === 'IMPACT' ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Background: Retro Arcade Cyber Grid (Exact Ex-Aid Style) */}
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(236,72,153,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,197,94,0.12) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />

      {/* 3D Perspective Neon Horizon Floor */}
      <div
        className="absolute inset-x-0 bottom-0 h-[28%] pointer-events-none opacity-60"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(236,72,153,0.32) 1px, transparent 1px), linear-gradient(to bottom, rgba(236,72,153,0.32) 1px, transparent 1px)',
          backgroundSize: '40px 24px',
          transform: 'perspective(380px) rotateX(62deg)',
          transformOrigin: 'bottom center',
        }}
      />

      {/* Rising Magenta & Emerald Pixel Sparks */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {DECADE_PARTICLES.map((p) => (
          <span
            key={p.id}
            className="absolute bottom-6 animate-ult-particle"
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

      {/* Top Right Mute & Skip Controls */}
      <div className="absolute top-2.5 right-3 z-50 flex items-center gap-2">
        {allowAudio && (
          <button
            type="button"
            onClick={() => {
              soundFx.unlockAudio();
              setAudioMuted((prev) => {
                const next = !prev;
                if (next) soundFx.stopGachaPhaseSfx(40);
                else soundFx.tap();
                return next;
              });
            }}
            aria-label={audioMuted ? 'เปิดเสียงท่าไม้ตาย' : 'ปิดเสียงท่าไม้ตาย'}
            className="inline-flex items-center justify-center p-1.5 bg-[#0B0C14]/90 hover:bg-[#191D30] border border-pink-400/75 text-pink-200 cursor-pointer transition-colors"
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
          PHASE 1: CHARGE (Matches Ex-Aid IMG_2994 Exactly!)
         ================================================================= */}
      {phase === 'CHARGE' && (
        <>
          <div className="relative z-20 mx-3 sm:mx-8 mt-2.5 sm:mt-4 border border-pink-500/80 bg-[#0C0617]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-pink-300">FINAL ATTACK RIDE</span>
            <span className="text-white hidden sm:inline">DECADRIVER // HEISEI #10</span>
            <span className="text-emerald-300 pr-24">DIMENSION READY</span>
          </div>

          <div className="relative z-20 flex-1 min-h-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center w-56 h-56 sm:w-72 sm:h-72 landscape-cutscene-ring-wrap">
              {/* Double Rotating Concentric Energy Rings (Magenta + Visor Green) */}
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
              <div className="relative z-10 drop-shadow-[0_0_24px_rgba(236,72,153,0.9)] landscape-cutscene-sprite">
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
                style={{ fontFamily: 'var(--font-display)', color: '#F9A8D4' }}
              >
                {`PLAYER 01 // ${character.name.toUpperCase()}`}
              </div>
              <div className="text-[11px] sm:text-sm font-mono font-bold text-emerald-300 tracking-wider">
                RIDE CARD INSERT! - DECADRIVER READY
              </div>
            </div>
          </div>

          <div className="relative z-20 mx-3 sm:mx-8 mb-2.5 sm:mb-4 border border-pink-500/80 bg-[#0C0617]/90 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider">
            <span className="text-pink-300">{character.name.toUpperCase()}</span>
            <span className="text-white hidden sm:inline">FINISHER SYSTEM : ONLINE</span>
            <span className="text-emerald-300">BARCODE POWER</span>
          </div>
        </>
      )}

      {/* =================================================================
          PHASE 2: FULL-BLEED DIAGONAL CUT-IN (Matches Ex-Aid IMG_2995!)
          Top-Left: Zoomed Decade Helmet/Face
          Bottom-Right: Zoomed Decadriver Belt
          Center Diagonal Banner: FINAL ATTACK RIDE / DIMENSION KICK!
         ================================================================= */}
      {phase === 'CUTIN' && (
        <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between bg-[#05040A]">
          <div className="h-11 sm:h-16 bg-black border-b border-pink-500/50 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-pink-200 drop-shadow-[0_0_12px_rgba(236,72,153,0.9)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              DE-DE-DE-DECADE!!
            </span>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#06040C]">
            {/* UPPER-LEFT PANEL: Crisp Zoomed Pixel-Art Decade Face & Visor */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#4A0731] via-[#210D38] to-[#0F172A]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 74%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-65"
                style={{
                  background: `radial-gradient(circle at 26% 32%, ${accentPrimary}88 0%, transparent 70%)`,
                }}
              />
              {/* Subtle Barcode Watermark on Right of Upper Panel */}
              <div className="hidden sm:flex items-stretch gap-1.5 absolute right-[7%] top-[8%] h-[22%] opacity-25 pointer-events-none">
                {[3, 1, 2, 1, 4, 2, 1, 3, 2, 1, 3].map((w, i) => (
                  <span
                    key={i}
                    className="bg-pink-300"
                    style={{ width: `${w * 4}px` }}
                  />
                ))}
              </div>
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

            {/* LOWER-RIGHT PANEL: Crisp Zoomed Pixel-Art Decadriver Belt */}
            <div
              className="absolute inset-0 overflow-hidden bg-gradient-to-tl from-[#064E3B] via-[#131736] to-[#3B073A]"
              style={{ clipPath: 'polygon(0 74%, 100% 24%, 100% 100%, 0 100%)' }}
            >
              <div
                className="absolute inset-0 pointer-events-none opacity-70"
                style={{
                  background: `radial-gradient(circle at 75% 70%, ${accentSecondary}77 0%, ${accentPrimary}40 45%, transparent 74%)`,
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

            {/* FULL-BLEED DIAGONAL SLASH RIBBON (Matches Ex-Aid IMG_2995!) */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[144%] z-30 pointer-events-none -rotate-[15deg]">
              <div className="animate-ult-banner-slam w-full">
                <div
                  className="relative py-2 sm:py-3.5 border-y-4 border-white shadow-[0_0_42px_rgba(236,72,153,0.92)] overflow-hidden landscape-cutscene-banner-box"
                  style={{
                    background:
                      'linear-gradient(90deg, #BE185D 0%, #EC4899 30%, #FDF2F8 52%, #4ADE80 76%, #059669 100%)',
                  }}
                >
                  <div className="relative flex flex-col items-center justify-center leading-none">
                    <span
                      className="text-xl sm:text-3xl md:text-4xl font-black italic tracking-wider text-white landscape-cutscene-slash-top -mb-1 sm:-mb-1.5"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '1.5px #090A0F',
                        textShadow: '3px 3px 0 #090A0F, 0 0 16px rgba(236,72,153,0.95)',
                      }}
                    >
                      {slashTitle.top}
                    </span>
                    <span
                      className="text-2xl sm:text-4xl md:text-6xl font-black italic tracking-wide text-[#FFE4E6] landscape-cutscene-slash-main"
                      style={{
                        fontFamily: 'var(--font-display)',
                        WebkitTextStroke: '2px #090A0F',
                        textShadow: '4px 4px 0 #090A0F, 0 0 22px rgba(236,72,153,0.95)',
                      }}
                    >
                      {slashTitle.main}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="h-11 sm:h-16 bg-black border-t border-pink-500/50 flex items-center justify-center landscape-cutscene-bar">
            <span
              className="text-sm sm:text-2xl font-bold tracking-[0.2em] text-white drop-shadow-[0_0_12px_rgba(236,72,153,0.85)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {`KAMEN RIDER ${character.name.toUpperCase()}`}
            </span>
          </div>
        </div>
      )}

      {/* =================================================================
          PHASE 3 & 4: STRIKE & IMPACT
          Diving Dimension Kick Through 5 Glowing Perspective Ride Cards!
         ================================================================= */}
      {(phase === 'STRIKE' || phase === 'IMPACT') && (
        <div className="relative z-20 flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#240621] via-[#0B0617] to-[#06211A]">
          <div className="relative w-full h-full flex items-center justify-center animate-ult-camera-track">
            {/* Diagonal Magenta-White-Green Dimension Kick Beam Trail */}
            <div
              className="absolute w-[160%] h-14 sm:h-20 -rotate-[26deg] opacity-90 pointer-events-none"
              style={{
                background:
                  'linear-gradient(90deg, transparent, #EC4899, #FFFFFF, #4ADE80, #EC4899, transparent)',
                boxShadow: `0 0 42px ${accentPrimary}`,
              }}
            />

            {/* 5 Glowing Perspective Dimension Ride Cards Aligned Along Kick Trajectory */}
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
              {DIMENSION_CARD_SLOTS.map((card, i) => {
                const isLit = litCards >= i + 1;
                return (
                  <div
                    key={card.id}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-150 ${
                      phase === 'IMPACT' ? 'opacity-20 scale-125' : 'opacity-100'
                    }`}
                    style={{
                      left: card.left,
                      top: card.top,
                      transform: `translate(-50%, -50%) skewY(-18deg) scale(${card.scale})`,
                    }}
                  >
                    <div
                      className="w-12 h-20 sm:w-16 sm:h-26 border-2 sm:border-[3px] flex flex-col justify-between p-1"
                      style={{
                        borderColor: isLit ? '#FFFFFF' : '#F472B6',
                        backgroundColor: isLit ? 'rgba(255,255,255,0.72)' : 'rgba(131,24,67,0.48)',
                        boxShadow: isLit
                          ? '0 0 28px #FFFFFF, 0 0 44px #EC4899'
                          : '0 0 18px rgba(236,72,153,0.8)',
                      }}
                    >
                      {/* Barcode Header */}
                      <div className="flex items-stretch justify-center gap-[2px] h-2">
                        {[2, 1, 2, 1, 1, 2, 1].map((bw, bi) => (
                          <span
                            key={bi}
                            className={isLit ? 'bg-pink-700' : 'bg-white/90'}
                            style={{ width: `${bw * 2}px` }}
                          />
                        ))}
                      </div>
                      {/* Decade Emblem Silhouette */}
                      <div className="flex-1 flex items-center justify-center">
                        <div
                          className="w-6 h-8 sm:w-8 sm:h-10 border-2 rounded-xs flex items-center justify-center"
                          style={{
                            borderColor: isLit ? '#EC4899' : '#FFFFFF',
                            backgroundColor: isLit ? 'rgba(236,72,153,0.28)' : 'rgba(34,197,94,0.35)',
                          }}
                        >
                          <div className="flex gap-1">
                            <span className="w-1.5 h-3 bg-emerald-300 -rotate-12" />
                            <span className="w-1.5 h-3 bg-emerald-300 rotate-12" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Target Monster / Rival Center-Left */}
            <div className="relative z-20 -translate-x-[12vw] sm:-translate-x-[10vw] translate-y-2 flex items-end justify-center gap-2 sm:gap-4">
              {resolvedTargets.map((target, idx) => {
                const isPrimary = idx === 0;
                const isStruck = strikeHit || phase === 'IMPACT';
                const monsterSize = isPrimary ? (target.enemyDef?.isBoss ? 172 : 148) : 112;
                return (
                  <div
                    key={`${target.name}-${idx}`}
                    className={`relative flex flex-col items-center ${!isPrimary ? 'hidden sm:flex opacity-90' : ''}`}
                  >
                    {!isStruck && (
                      <div
                        className="absolute -inset-3 rounded-full border-2 border-dashed animate-spin pointer-events-none opacity-80"
                        style={{ borderColor: accentPrimary, animationDuration: '2.2s' }}
                      />
                    )}

                    <div
                      className={`relative landscape-cutscene-monster ${
                        isStruck ? 'animate-ult-monster-hit' : ''
                      }`}
                    >
                      {target.isRivalRider && target.charDef ? (
                        <PixelSprite
                          character={target.charDef}
                          mode="BATTLE"
                          anim={isStruck ? 'DAMAGE' : 'IDLE'}
                          size={monsterSize}
                          formMode={target.formMode || 'BASE'}
                          flipX
                        />
                      ) : (
                        <PixelSprite
                          enemy={target.enemyDef}
                          anim={isStruck ? 'DAMAGE' : 'IDLE'}
                          size={monsterSize}
                        />
                      )}
                    </div>

                    {/* Damage Number Pop on Impact */}
                    {isPrimary && phase === 'IMPACT' && (
                      <div
                        className="pointer-events-none absolute -top-10 sm:-top-14 left-1/2 -translate-x-1/2 z-50 font-mono font-black text-3xl sm:text-5xl text-rose-400 tracking-wider animate-bounce"
                        style={{
                          textShadow:
                            '-2px -2px 0 #FFF, 2px -2px 0 #FFF, -2px 2px 0 #000, 2px 2px 0 #000, 0 0 20px #EC4899',
                        }}
                      >
                        {damageNumber.toLocaleString()}
                      </div>
                    )}

                    {/* Pixel Explosion Inside Cutscene When Previewed Outside Battle */}
                    {showExplosionInCutscene && isPrimary && phase === 'IMPACT' && (
                      <div className="absolute inset-0 flex items-center justify-center z-40 pointer-events-none">
                        <PixelExplosionEffect
                          accentPrimary={accentPrimary}
                          accentSecondary={accentSecondary}
                        />
                      </div>
                    )}

                    <div className="mt-1 px-2 py-0.5 bg-black/80 border border-pink-500/70 text-[9px] sm:text-[10px] font-mono font-bold text-pink-100 whitespace-nowrap">
                      {target.name}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Diving Decade Kicking Cleanly Through Cards & Enemy */}
            <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
              <div className="animate-ult-kick-dive landscape-cutscene-sprite">
                <PixelSprite
                  character={character}
                  mode="BATTLE"
                  anim={strikePassed ? 'SKILL' : 'FINISHER'}
                  size={182}
                  formMode={formMode}
                  customImageUrl={customImageUrl}
                  flipX={strikePassed}
                  className="drop-shadow-[0_0_26px_rgba(236,72,153,0.9)]"
                />
              </div>
            </div>

            <div
              className="absolute w-36 h-36 sm:w-52 sm:h-52 border-4 rotate-45 animate-shockwave pointer-events-none"
              style={{
                borderColor: accentPrimary,
                boxShadow: `0 0 36px ${accentPrimary}`,
              }}
            />
            <div
              className="absolute w-24 h-24 sm:w-36 sm:h-36 border-4 rotate-12 animate-shockwave pointer-events-none"
              style={{
                borderColor: accentSecondary,
                animationDelay: '100ms',
                boxShadow: `0 0 30px ${accentSecondary}`,
              }}
            />
          </div>

          {DECADE_HIT_POPUPS.map((pop) => (
            <div
              key={pop.id}
              className="absolute z-30 pointer-events-none animate-ult-hit-pop"
              style={{
                top: pop.top,
                left: pop.left,
                animationDelay: `${pop.delay}ms`,
              }}
            >
              <div
                className={`px-2.5 sm:px-5 py-1 sm:py-2 bg-gradient-to-r ${pop.bg} border-2 font-black italic text-base sm:text-3xl text-white tracking-wider shadow-[4px_4px_0_#090A0F] landscape-cutscene-pop`}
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

          {/* Decade Iconic Subtitle Quote Bar */}
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 bg-[#0A0514]/92 border-2 border-pink-400/75 shadow-[0_0_20px_rgba(0,0,0,0.9)] flex items-center gap-2 font-mono text-[10px] sm:text-sm tracking-wider text-white whitespace-nowrap">
            <Volume2 className="w-3.5 h-3.5 text-pink-400 shrink-0" />
            <span>
              DECADE :{' '}
              <span className="text-amber-200 font-bold">
                &quot;FINAL ATTACK RIDE... DECADE!&quot;
              </span>
            </span>
          </div>

          {phase === 'IMPACT' && (
            <div
              className="absolute inset-0 z-40 pointer-events-none animate-arena-flash"
              style={{
                background:
                  'radial-gradient(circle at 72% 62%, rgba(255,255,255,0.68) 0%, rgba(236,72,153,0.46) 44%, rgba(34,197,94,0.22) 100%)',
              }}
            />
          )}
        </div>
      )}
    </div>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
};
