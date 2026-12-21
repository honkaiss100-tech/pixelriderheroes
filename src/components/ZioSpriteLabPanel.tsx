import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play } from 'lucide-react';
import { ZioAnimPose } from '../data/zioAnimSprites';
import { ZIO_FINISHER_TIMELINE, ZioFxSpriteKey } from '../data/zioFinisherSprites';
import {
  drawZioFxFrame,
  drawZioPoseFrame,
  drawZioTimelineFrame,
} from '../utils/pixelSpriteRenderer';
import { soundFx } from '../utils/soundFx';

const ZIO_POSES: Array<{ key: ZioAnimPose; label: string }> = [
  { key: 'IDLE', label: '01 Idle' },
  { key: 'RUN', label: '02 Run' },
  { key: 'KEN_MODE', label: '03 Girade Ken' },
  { key: 'JU_MODE', label: '04 Girade Ju' },
  { key: 'DODGE', label: '05 Dodge' },
  { key: 'HURT', label: '06 Hurt' },
  { key: 'SKILL', label: '07 Driver Spin' },
  { key: 'TIME_BREAK', label: '08 Time Break' },
];

const ZIO_EXPORT_SHEETS = [
  { file: 'zio_keyposes_sheet.png', label: '2×4 Key Poses (Clean)' },
  { file: 'zio_inbetweens_sheet.png', label: 'In-Betweens (10×2)' },
  { file: 'zio_fx_sheet.png', label: 'Time & Weapon FX (4×2)' },
  { file: 'zio_zikan_girade_sheet.png', label: 'Zikan Girade Set' },
];

const FxCanvas: React.FC<{ fxKey: ZioFxSpriteKey; w: number; h: number }> = ({ fxKey, w, h }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawZioFxFrame(ctx, w, h, fxKey);
  }, [fxKey, w, h]);
  return <canvas ref={ref} width={w} height={h} style={{ imageRendering: 'pixelated', width: w, height: h }} />;
};

const BodyCanvas: React.FC<{ idx?: number; pose?: ZioAnimPose; size: number }> = ({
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
    if (pose) drawZioPoseFrame(ctx, size, size, pose, { showShadow: true });
    else drawZioTimelineFrame(ctx, size, size, idx ?? 0, { showShadow: true });
  }, [idx, pose, size]);
  return <canvas ref={ref} width={size} height={size} style={{ imageRendering: 'pixelated', width: size, height: size }} />;
};

export const ZioSpriteLabPanel: React.FC = () => {
  const [section, setSection] = useState<'TIMELINE' | 'GIRADE' | 'KEYS' | 'SHEETS'>('TIMELINE');
  const [frameIdx, setFrameIdx] = useState(14); // preview on iconic Time Break kick
  const [playing, setPlaying] = useState(false);
  const [selectedPose, setSelectedPose] = useState<ZioAnimPose>('IDLE');
  const [giradeMode, setGiradeMode] = useState<'KEN' | 'JU'>('KEN');
  const [showBody, setShowBody] = useState(true);
  const [showDriverFx, setShowDriverFx] = useState(true);
  const [showTimeFx, setShowTimeFx] = useState(true);

  useEffect(() => {
    if (!playing || section !== 'TIMELINE') return;
    const timer = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % ZIO_FINISHER_TIMELINE.length);
    }, 170);
    return () => window.clearInterval(timer);
  }, [playing, section]);

  const current = ZIO_FINISHER_TIMELINE[frameIdx] ?? ZIO_FINISHER_TIMELINE[0];

  return (
    <div className="pt-2 border-t border-pink-500/35 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] font-mono font-bold text-pink-300 tracking-wide">
          ZI-O BASE FORM · TIME BREAK (24F) & ZIKAN GIRADE
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {(['TIMELINE', 'GIRADE', 'KEYS', 'SHEETS'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => {
                soundFx.tap();
                setSection(tab);
              }}
              className={`px-2 py-1 text-[10px] font-mono font-bold border cursor-pointer ${
                section === tab
                  ? 'bg-pink-500 text-[#0B0C14] border-white'
                  : 'bg-[#0B0E1A] text-slate-300 border-[#28314D] hover:border-pink-400/60'
              }`}
            >
              {tab === 'TIMELINE'
                ? '24f Time Break'
                : tab === 'GIRADE'
                  ? 'Zikan Girade'
                  : tab === 'KEYS'
                    ? '8 Key Poses'
                    : 'PNG Sheets'}
            </button>
          ))}
        </div>
      </div>

      {section === 'TIMELINE' && (
        <div className="bg-[#090612] border border-pink-500/30 p-2.5 space-y-2">
          <div className="flex flex-col sm:flex-row gap-3 items-center">
            <div className="relative shrink-0 w-[156px] h-[156px] flex items-center justify-center bg-[#120D1F] border border-slate-400/30 overflow-hidden">
              {showTimeFx && frameIdx >= 10 && frameIdx <= 14 && (
                <div className="absolute inset-0 flex items-center justify-center z-0 opacity-50">
                  <FxCanvas fxKey="TIME_CLOCK_DIAL" w={128} h={128} />
                </div>
              )}
              {showTimeFx && frameIdx >= 4 && frameIdx <= 13 && (
                <div className="absolute left-1 top-3 z-0 opacity-85">
                  <FxCanvas fxKey="CLOCK_GEAR_PAIR" w={56} h={42} />
                </div>
              )}
              {showBody && (
                <div className="relative z-10">
                  <BodyCanvas idx={frameIdx} size={134} />
                </div>
              )}
              {showDriverFx && frameIdx >= 3 && frameIdx <= 6 && (
                <div className="absolute bottom-6 z-20">
                  <FxCanvas fxKey="ZIKU_DRIVER_RING" w={98} h={52} />
                </div>
              )}
              {showTimeFx && frameIdx >= 15 && frameIdx <= 18 && (
                <div className="absolute right-0 top-12 z-20">
                  <FxCanvas fxKey="TIME_CLOCK_PORTAL" w={60} h={60} />
                </div>
              )}
              {showTimeFx && frameIdx >= 17 && frameIdx <= 19 && (
                <div className="absolute right-0 bottom-5 z-30">
                  <FxCanvas fxKey="TIME_BREAK_BURST" w={62} h={62} />
                </div>
              )}
              {showTimeFx && frameIdx >= 20 && frameIdx <= 21 && (
                <div className="absolute bottom-1 z-30">
                  <FxCanvas fxKey="DUST_PUFF" w={82} h={40} />
                </div>
              )}
              <span className="absolute top-1 left-1.5 text-[9px] font-mono font-bold text-pink-300 z-30">
                F{String(frameIdx + 1).padStart(2, '0')}
              </span>
            </div>

            <div className="flex-1 w-full space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                <span className="text-pink-300 font-bold">{current.label}</span>
                <span className="text-slate-300">
                  {current.isKeyPose ? 'KEY POSE' : 'IN-BETWEEN'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={ZIO_FINISHER_TIMELINE.length - 1}
                value={frameIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setFrameIdx(Number(e.target.value));
                }}
                className="w-full accent-pink-500 cursor-pointer"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => {
                    soundFx.tap();
                    setPlaying((p) => !p);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-pink-500 hover:bg-pink-400 text-[#0B0C14] text-[10px] font-mono font-bold cursor-pointer"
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
                  onClick={() => setShowDriverFx((v) => !v)}
                  className={`px-1.5 py-1 text-[10px] font-mono font-bold border cursor-pointer ${
                    showDriverFx ? 'bg-pink-500/20 border-pink-400 text-pink-200' : 'bg-[#0E121F] border-[#2C3552] text-slate-400'
                  }`}
                >
                  Driver FX
                </button>
                <button
                  onClick={() => setShowTimeFx((v) => !v)}
                  className={`px-1.5 py-1 text-[10px] font-mono font-bold border cursor-pointer ${
                    showTimeFx ? 'bg-slate-300/20 border-slate-300 text-slate-100' : 'bg-[#0E121F] border-[#2C3552] text-slate-400'
                  }`}
                >
                  Time FX
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Separate Zikan Girade Weapon Animation Set (NOT mixed into Time Break!) */}
      {section === 'GIRADE' && (
        <div className="bg-[#090612] border border-pink-500/30 p-2.5 flex flex-col sm:flex-row gap-3 items-center">
          <div className="relative shrink-0 w-[148px] h-[148px] flex items-center justify-center bg-[#120D1F] border border-pink-500/35 overflow-hidden">
            <div className="relative z-10">
              <BodyCanvas pose={giradeMode === 'KEN' ? 'KEN_MODE' : 'JU_MODE'} size={130} />
            </div>
            {giradeMode === 'KEN' ? (
              <div className="absolute right-0 top-6 z-20 pointer-events-none">
                <FxCanvas fxKey="KEN_SLASH_ARC" w={58} h={72} />
              </div>
            ) : (
              <div className="absolute right-0 top-[46px] z-20 pointer-events-none">
                <FxCanvas fxKey="JU_BLAST_MUZZLE" w={54} h={42} />
              </div>
            )}
          </div>
          <div className="flex-1 w-full space-y-2">
            <div className="text-[10px] font-mono font-bold text-slate-200">
              ZIKAN GIRADE · {giradeMode === 'KEN' ? 'KEN MODE (SWORD)' : 'JU MODE (RANGED GUN)'}
            </div>
            <div className="flex gap-1.5">
              <button
                onClick={() => {
                  soundFx.tap();
                  setGiradeMode('KEN');
                }}
                className={`px-3 py-1.5 text-[10px] font-mono font-bold border cursor-pointer ${
                  giradeMode === 'KEN'
                    ? 'bg-pink-500/25 border-white text-white'
                    : 'bg-[#101624] border-[#28314D] text-slate-300'
                }`}
              >
                Ken Mode (Sword)
              </button>
              <button
                onClick={() => {
                  soundFx.tap();
                  setGiradeMode('JU');
                }}
                className={`px-3 py-1.5 text-[10px] font-mono font-bold border cursor-pointer ${
                  giradeMode === 'JU'
                    ? 'bg-pink-500/25 border-white text-white'
                    : 'bg-[#101624] border-[#28314D] text-slate-300'
                }`}
              >
                Ju Mode (Gun)
              </button>
            </div>
            <div className="text-[9px] font-mono text-slate-400">
              Kept separate from the Time Break Rider Kick timeline.
            </div>
          </div>
        </div>
      )}

      {section === 'KEYS' && (
        <div className="flex flex-col sm:flex-row gap-2.5 items-center bg-[#090612] border border-pink-500/30 p-2.5">
          <div className="shrink-0 w-[132px] h-[132px] flex items-center justify-center bg-[#120D1F] border border-pink-500/35">
            <BodyCanvas pose={selectedPose} size={122} />
          </div>
          <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-1.5 w-full">
            {ZIO_POSES.map((p) => (
              <button
                key={p.key}
                onClick={() => {
                  soundFx.tap();
                  setSelectedPose(p.key);
                }}
                className={`px-2 py-1.5 text-[10px] font-mono font-bold border cursor-pointer ${
                  selectedPose === p.key
                    ? 'bg-pink-500/25 border-white text-white'
                    : 'bg-[#101624] border-[#28314D] text-slate-300 hover:border-pink-400/60'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {section === 'SHEETS' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ZIO_EXPORT_SHEETS.map((sheet) => (
            <div
              key={sheet.file}
              className="bg-[#090612] border border-pink-500/25 p-2 flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-pink-300 font-bold truncate">{sheet.label}</span>
                <a
                  href={`/assets/sprites/${sheet.file}`}
                  download={sheet.file}
                  className="inline-flex items-center gap-1 text-slate-200 hover:text-white shrink-0"
                >
                  <Download className="w-3 h-3" />
                  <span>PNG</span>
                </a>
              </div>
              <div className="bg-[#120D1F] border border-white/10 p-1 flex items-center justify-center min-h-[64px]">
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
