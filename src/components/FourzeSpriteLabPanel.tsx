import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play } from 'lucide-react';
import { FourzeAnimPose } from '../data/fourzeAnimSprites';
import { FOURZE_FINISHER_TIMELINE, FourzeFxSpriteKey } from '../data/fourzeFinisherSprites';
import {
  drawFourzeFxFrame,
  drawFourzePoseFrame,
  drawFourzeTimelineFrame,
} from '../utils/pixelSpriteRenderer';
import { soundFx } from '../utils/soundFx';

const FOURZE_POSES: Array<{ key: FourzeAnimPose; label: string }> = [
  { key: 'IDLE', label: '01 Idle' },
  { key: 'RUN', label: '02 Run' },
  { key: 'ATTACK', label: '03 Rocket' },
  { key: 'SLASH', label: '04 Slash' },
  { key: 'DODGE', label: '05 Dodge' },
  { key: 'HURT', label: '06 Hurt' },
  { key: 'SKILL', label: '07 Switch On' },
  { key: 'FINISHER', label: '08 Drill Kick' },
];

const FOURZE_EXPORT_SHEETS = [
  { file: 'fourze_keyposes_sheet.png', label: '2×4 Key Poses (Clean)' },
  { file: 'fourze_inbetweens_sheet.png', label: '16 In-Betweens (9×2)' },
  { file: 'fourze_fx_sheet.png', label: 'Modules & FX (3×2)' },
];

const FxCanvas: React.FC<{ fxKey: FourzeFxSpriteKey; w: number; h: number }> = ({ fxKey, w, h }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawFourzeFxFrame(ctx, w, h, fxKey);
  }, [fxKey, w, h]);
  return <canvas ref={ref} width={w} height={h} style={{ imageRendering: 'pixelated', width: w, height: h }} />;
};

const BodyCanvas: React.FC<{ idx?: number; pose?: FourzeAnimPose; size: number }> = ({
  idx,
  pose,
  size,
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    if (pose) drawFourzePoseFrame(ctx, size, size, pose, { showShadow: true });
    else drawFourzeTimelineFrame(ctx, size, size, idx ?? 0, { showShadow: true });
  }, [idx, pose, size]);
  return <canvas ref={ref} width={size} height={size} style={{ imageRendering: 'pixelated', width: size, height: size }} />;
};

export const FourzeSpriteLabPanel: React.FC = () => {
  const [section, setSection] = useState<'TIMELINE' | 'KEYS' | 'SHEETS'>('TIMELINE');
  const [frameIdx, setFrameIdx] = useState(13); // start preview on iconic Rider Rocket Drill Kick
  const [playing, setPlaying] = useState(false);
  const [selectedPose, setSelectedPose] = useState<FourzeAnimPose>('IDLE');
  const [showBody, setShowBody] = useState(true);
  const [showRocket, setShowRocket] = useState(true);
  const [showDrill, setShowDrill] = useState(true);
  const [showFx, setShowFx] = useState(true);

  useEffect(() => {
    if (!playing || section !== 'TIMELINE') return;
    const timer = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % FOURZE_FINISHER_TIMELINE.length);
    }, 170);
    return () => window.clearInterval(timer);
  }, [playing, section]);

  const current = FOURZE_FINISHER_TIMELINE[frameIdx] ?? FOURZE_FINISHER_TIMELINE[0];

  return (
    <div className="pt-2 border-t border-sky-500/35 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] font-mono font-bold text-sky-300 tracking-wide">
          FOURZE BASE STATES · R-ARM ROCKET / L-SHIN DRILL (24F)
        </div>
        <div className="flex items-center gap-1">
          {(['TIMELINE', 'KEYS', 'SHEETS'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => {
                soundFx.tap();
                setSection(tab);
              }}
              className={`px-2 py-1 text-[10px] font-mono font-bold border cursor-pointer ${
                section === tab
                  ? 'bg-sky-500 text-[#050C14] border-white'
                  : 'bg-[#0B0E1A] text-slate-300 border-[#28314D] hover:border-orange-400/60'
              }`}
            >
              {tab === 'TIMELINE' ? '24f Playback' : tab === 'KEYS' ? '8 Key Poses' : 'PNG Sheets'}
            </button>
          ))}
        </div>
      </div>

      {section === 'TIMELINE' && (
        <div className="bg-[#070D18] border border-sky-500/30 p-2.5 space-y-2">
          <div className="flex flex-col sm:flex-row gap-3 items-center">
            <div className="relative shrink-0 w-[156px] h-[156px] flex items-center justify-center bg-[#0F172A] border border-orange-500/30 overflow-hidden">
              {showFx && frameIdx >= 3 && frameIdx <= 6 && (
                <div className="absolute inset-0 flex items-center justify-center z-0">
                  <FxCanvas fxKey="LIMIT_BREAK_RING" w={132} h={132} />
                </div>
              )}
              {showBody && (
                <div className="relative z-10">
                  <BodyCanvas idx={frameIdx} size={134} />
                </div>
              )}
              {showRocket && current.rocketOnRightForearm && (
                <div
                  className="absolute z-20 pointer-events-none"
                  style={{ left: 2, top: 44, transform: 'rotate(8deg)' }}
                >
                  {showFx && frameIdx >= 8 && frameIdx <= 18 && (
                    <div className="absolute -left-7 top-0">
                      <FxCanvas fxKey="ROCKET_THRUST" w={36} h={22} />
                    </div>
                  )}
                  <FxCanvas fxKey="ROCKET_MODULE" w={52} h={28} />
                </div>
              )}
              {showDrill && current.drillOnLeftShin && (
                <div
                  className="absolute z-20 pointer-events-none"
                  style={{ left: 96, top: 96, transform: 'rotate(30deg)' }}
                >
                  <FxCanvas fxKey="DRILL_MODULE" w={56} h={34} />
                </div>
              )}
              {showFx && frameIdx >= 17 && frameIdx <= 19 && (
                <div className="absolute right-0 bottom-2 z-30">
                  <FxCanvas fxKey="DRILL_IMPACT_BURST" w={68} h={68} />
                </div>
              )}
              {showFx && frameIdx >= 20 && frameIdx <= 22 && (
                <div className="absolute bottom-1 z-30">
                  <FxCanvas fxKey="DUST_PUFF" w={84} h={42} />
                </div>
              )}
              <span className="absolute top-1 left-1.5 text-[9px] font-mono font-bold text-sky-300 z-30">
                F{String(frameIdx + 1).padStart(2, '0')}
              </span>
            </div>

            <div className="flex-1 w-full space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                <span className="text-sky-300 font-bold">{current.label}</span>
                <span className="text-orange-300">
                  {current.isKeyPose ? 'KEY POSE' : 'IN-BETWEEN'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={FOURZE_FINISHER_TIMELINE.length - 1}
                value={frameIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setFrameIdx(Number(e.target.value));
                }}
                className="w-full accent-orange-500 cursor-pointer"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => {
                    soundFx.tap();
                    setPlaying((p) => !p);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-500 hover:bg-sky-400 text-[#050C14] text-[10px] font-mono font-bold cursor-pointer"
                >
                  {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{playing ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  onClick={() => setShowBody((v) => !v)}
                  className={`px-1.5 py-1 text-[10px] font-mono font-bold border cursor-pointer ${
                    showBody ? 'bg-slate-200/15 border-slate-300 text-white' : 'bg-[#0E121F] border-[#2C3552] text-slate-400'
                  }`}
                >
                  Body
                </button>
                <button
                  onClick={() => setShowRocket((v) => !v)}
                  className={`px-1.5 py-1 text-[10px] font-mono font-bold border cursor-pointer ${
                    showRocket ? 'bg-orange-500/20 border-orange-400 text-orange-200' : 'bg-[#0E121F] border-[#2C3552] text-slate-400'
                  }`}
                >
                  Rocket (R-Arm)
                </button>
                <button
                  onClick={() => setShowDrill((v) => !v)}
                  className={`px-1.5 py-1 text-[10px] font-mono font-bold border cursor-pointer ${
                    showDrill ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-[#0E121F] border-[#2C3552] text-slate-400'
                  }`}
                >
                  Drill (L-Shin)
                </button>
                <button
                  onClick={() => setShowFx((v) => !v)}
                  className={`px-1.5 py-1 text-[10px] font-mono font-bold border cursor-pointer ${
                    showFx ? 'bg-sky-500/20 border-sky-400 text-sky-200' : 'bg-[#0E121F] border-[#2C3552] text-slate-400'
                  }`}
                >
                  FX
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'KEYS' && (
        <div className="flex flex-col sm:flex-row gap-2.5 items-center bg-[#070D18] border border-sky-500/30 p-2.5">
          <div className="shrink-0 w-[132px] h-[132px] flex items-center justify-center bg-[#0F172A] border border-sky-500/35">
            <BodyCanvas pose={selectedPose} size={122} />
          </div>
          <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-1.5 w-full">
            {FOURZE_POSES.map((p) => (
              <button
                key={p.key}
                onClick={() => {
                  soundFx.tap();
                  setSelectedPose(p.key);
                }}
                className={`px-2 py-1.5 text-[10px] font-mono font-bold border cursor-pointer ${
                  selectedPose === p.key
                    ? 'bg-sky-500/25 border-orange-400 text-white'
                    : 'bg-[#101624] border-[#28314D] text-slate-300 hover:border-sky-400/60'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {section === 'SHEETS' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {FOURZE_EXPORT_SHEETS.map((sheet) => (
            <div
              key={sheet.file}
              className="bg-[#070D18] border border-sky-500/25 p-2 flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-sky-300 font-bold truncate">{sheet.label}</span>
                <a
                  href={`/assets/sprites/${sheet.file}`}
                  download={sheet.file}
                  className="inline-flex items-center gap-1 text-orange-300 hover:text-white shrink-0"
                >
                  <Download className="w-3 h-3" />
                  <span>PNG</span>
                </a>
              </div>
              <div className="bg-[#0F172A] border border-white/10 p-1 flex items-center justify-center min-h-[64px]">
                <img
                  src={`/assets/sprites/${sheet.file}`}
                  alt={sheet.label}
                  className="max-h-[84px] w-auto object-contain"
                  style={{ imageRendering: 'pixelated' }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
