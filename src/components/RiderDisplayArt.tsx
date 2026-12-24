import React, { useEffect, useState } from 'react';
import { CharacterDefinition, HeroProgress, RiderFormMode } from '../types/game';
import { resolveRiderVisuals } from '../data/riderVisualRegistry';
import { PixelSprite } from './PixelSprite';

export interface RiderDisplayArtProps {
  character: CharacterDefinition;
  formMode?: RiderFormMode;
  progress?: Pick<HeroProgress, 'customFullBodyImage'>;
  variant: 'card' | 'detail' | 'portrait';
  /** Fallback sprite pixel size when no dedicated full-body artwork is registered. */
  fallbackSpriteSize?: number;
  className?: string;
  imgClassName?: string;
  loading?: 'lazy' | 'eager';
  alt?: string;
  grayscale?: boolean;
}

/**
 * Clean inline geometric Rider silhouette placeholder used ONLY when both
 * registered artwork and pixel sprite rendering are unavailable or fail to load.
 */
const RiderSilhouetteFallback: React.FC<{ accent: string; className?: string }> = ({
  accent,
  className = '',
}) => (
  <svg
    viewBox="0 0 120 180"
    aria-hidden="true"
    className={`w-full h-full max-w-[140px] object-contain opacity-65 ${className}`}
  >
    <defs>
      <linearGradient id="rider-sil-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#3B4859" stopOpacity="0.9" />
        <stop offset="100%" stopColor="#1E2530" stopOpacity="0.95" />
      </linearGradient>
    </defs>
    {/* V-crest antennae */}
    <path d="M60 28 L42 6 L47 4 L60 21 L73 4 L78 6 Z" fill={accent} opacity="0.85" />
    {/* Helmet */}
    <ellipse cx="60" cy="36" rx="16" ry="18" fill="url(#rider-sil-grad)" />
    {/* Compound visor */}
    <path d="M47 34 L58 37 L55 44 L46 40 Z M73 34 L62 37 L65 44 L74 40 Z" fill={accent} opacity="0.7" />
    {/* Chest armor & shoulders */}
    <path d="M32 62 L60 54 L88 62 L84 102 L60 110 L36 102 Z" fill="url(#rider-sil-grad)" />
    {/* Rider Belt */}
    <rect x="40" y="96" width="40" height="10" rx="2" fill="#252C36" />
    <circle cx="60" cy="101" r="4.5" fill={accent} />
    {/* Arms */}
    <path d="M32 64 L18 106 L27 110 L38 78 Z M88 64 L102 106 L93 110 L82 78 Z" fill="url(#rider-sil-grad)" />
    {/* Legs */}
    <path d="M40 108 L34 168 L49 168 L58 122 L62 122 L71 168 L86 168 L80 108 Z" fill="url(#rider-sil-grad)" />
  </svg>
);

/**
 * Dual-Art Display Renderer for outside-combat UI (Collection, Details, Switcher).
 * Never stretches chibi sprites or alters combat sprite assets.
 *
 * Fallback chain:
 *   1. User-uploaded customFullBodyImage
 *   2. Registered fullBodyArt / cardArt / portrait
 *   3. Existing unstretched PixelSprite (FULL_BODY mode, object-fit: contain)
 *   4. Geometric Rider silhouette SVG placeholder
 */
export const RiderDisplayArt: React.FC<RiderDisplayArtProps> = ({
  character,
  formMode = 'BASE',
  progress,
  variant,
  fallbackSpriteSize,
  className = '',
  imgClassName = '',
  loading = 'lazy',
  alt,
  grayscale = false,
}) => {
  const visuals = resolveRiderVisuals(character, formMode, progress);
  const candidateUrl =
    variant === 'portrait'
      ? visuals.portraitUrl || visuals.cardArtUrl || visuals.displayArtUrl
      : variant === 'card'
        ? visuals.cardArtUrl || visuals.displayArtUrl
        : visuals.displayArtUrl;

  const [imgFailed, setImgFailed] = useState(false);
  const [spriteFailed, setSpriteFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setSpriteFailed(false);
  }, [character.id, formMode, candidateUrl]);

  const filterClass = grayscale ? 'grayscale contrast-90 opacity-65' : '';
  const size =
    fallbackSpriteSize ??
    (variant === 'detail' ? 220 : variant === 'card' ? 116 : 42);

  if (candidateUrl && !imgFailed) {
    return (
      <div className={`relative w-full h-full flex items-center justify-center overflow-hidden ${className}`}>
        <img
          src={candidateUrl}
          alt={alt ?? character.name}
          loading={loading}
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-contain select-none pixelated transition-transform duration-200 ${filterClass} ${imgClassName}`}
        />
      </div>
    );
  }

  if (!spriteFailed) {
    return (
      <div
        className={`relative w-full h-full flex items-center justify-center overflow-hidden ${className}`}
        onError={() => setSpriteFailed(true)}
      >
        <PixelSprite
          character={character}
          mode="FULL_BODY"
          anim="IDLE"
          size={size}
          formMode={formMode}
          customImageUrl={undefined}
          className={`max-w-full max-h-full object-contain transition-transform duration-200 ${filterClass} ${imgClassName}`}
        />
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full flex items-center justify-center overflow-hidden ${className}`}>
      <RiderSilhouetteFallback accent={visuals.accentColor} className={filterClass} />
    </div>
  );
};
