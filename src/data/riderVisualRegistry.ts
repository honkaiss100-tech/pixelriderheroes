import { AnimState, CharacterDefinition, HeroProgress, RiderFormMode } from '../types/game';
import { ELEMENT_META } from '../utils/elementSystem';
import { HEISEI_RIDER_EMBLEMS } from './heiseiRiderEmblems';
import { REIWA_RIDER_ASSETS } from './reiwaSprites';
import { hasCinematicUltimate } from '../components/UltimateCutscene';

/**
 * ============================================================================
 * DUAL CHARACTER ART REGISTRY — NEO PIXEL INTERFACE
 * ============================================================================
 * Separates outside-combat FULL-BODY display artwork (Collection cards,
 * Character Details, Form previews) from in-combat CHIBI pixel sprites and
 * sprite sheets (Battle & Anim Lab).
 *
 * HOW TO ADD FUTURE FULL-BODY PIXEL ARTWORK (512×768 or 768×1024 transparent PNG/WebP):
 * 1. Place the asset inside `/public/assets/fullbody/` (do NOT move existing battle sprites).
 *    Example: `/public/assets/fullbody/pr-001_kuuga_base.png`
 * 2. Register the URL under the Rider's ID and form (`BASE` or `FINAL`) below:
 *
 *    'PR-001': {
 *      forms: {
 *        BASE: {
 *          portrait: '/assets/fullbody/pr-001_kuuga_portrait.png',
 *          fullBodyArt: '/assets/fullbody/pr-001_kuuga_base.png',
 *          cardArt: '/assets/fullbody/pr-001_kuuga_card.png',
 *          icon: '/assets/emblems/01_kuuga.png',
 *          combatSpriteId: 'PR-001',
 *        },
 *        FINAL: {
 *          fullBodyArt: '/assets/fullbody/pr-001_kuuga_ultimate.png',
 *          accentColor: '#F59E0B',
 *          secondaryColor: '#1E293B',
 *        },
 *      },
 *    },
 *
 * Missing artwork falls back gracefully in order:
 *   1. User-uploaded customFullBodyImage (if present in HeroProgress)
 *   2. Registered `fullBodyArt` (or `cardArt` on collection cards)
 *   3. Existing pixel sprite rendered unstretched (`object-fit: contain`)
 *   4. Clean geometric Rider silhouette placeholder (never a broken <img>)
 */

export type NeoEraFilter = 'ALL' | 'HEISEI' | 'REIWA' | 'EVENT' | 'SECRET';

export interface RiderFormVisualAssets {
  /** Optional square portrait/bust icon (e.g. for Quick Rider Switcher). */
  portrait?: string;
  /** Optional tall transparent full-body art (512x768 / 768x1024) for Details & Form previews. */
  fullBodyArt?: string;
  /** Optional vertical 2:3 card art for Collection cards (defaults to fullBodyArt). */
  cardArt?: string;
  /** Optional small emblem/crest icon. */
  icon?: string;
  /** Optional override accent colors for the Region C geometric backdrop. */
  accentColor?: string;
  secondaryColor?: string;
  /** Existing combat sprite identifier (kept strictly intact for Battle & Anim Lab). */
  combatSpriteId?: string;
  /** Optional list of supported animation states for Anim Lab display. */
  combatAnimationsSupported?: AnimState[];
  /** Optional cinematic Ultimate cutscene identifier. */
  ultimateCutsceneId?: string;
}

export interface RiderVisualRegistryEntry {
  forms: {
    BASE?: RiderFormVisualAssets;
    FINAL?: RiderFormVisualAssets;
  };
}

export const DEFAULT_ANIM_STATES: AnimState[] = [
  'IDLE',
  'RUN',
  'ATTACK',
  'SLASH',
  'DASH',
  'SKILL',
  'FINISHER',
  'DAMAGE',
  'VICTORY',
];

/**
 * Only paths verified to exist on disk in `/public/assets/` are registered here.
 * Heisei 1–20 emblems live in `/public/assets/emblems/01_kuuga.png..20_zi-o.png`
 * and are automatically resolved via `HEISEI_RIDER_EMBLEMS`.
 * Reiwa full-body vertical pixel sprites live in `/public/assets/reiwa/*.png` (148–189px x 348–388px RGBA).
 */
export const RIDER_VISUAL_REGISTRY: Record<string, RiderVisualRegistryEntry> = {
  'PR-R01': {
    forms: {
      BASE: {
        fullBodyArt: REIWA_RIDER_ASSETS['PR-R01'],
        cardArt: REIWA_RIDER_ASSETS['PR-R01'],
        accentColor: '#84CC16',
        secondaryColor: '#1E293B',
        combatSpriteId: 'PR-R01',
      },
    },
  },
  'PR-R02': {
    forms: {
      BASE: {
        fullBodyArt: REIWA_RIDER_ASSETS['PR-R02'],
        cardArt: REIWA_RIDER_ASSETS['PR-R02'],
        accentColor: '#EF4444',
        secondaryColor: '#334155',
        combatSpriteId: 'PR-R02',
      },
    },
  },
  'PR-R03': {
    forms: {
      BASE: {
        fullBodyArt: REIWA_RIDER_ASSETS['PR-R03'],
        cardArt: REIWA_RIDER_ASSETS['PR-R03'],
        accentColor: '#06B6D4',
        secondaryColor: '#EC4899',
        combatSpriteId: 'PR-R03',
      },
    },
  },
  'PR-R04': {
    forms: {
      BASE: {
        fullBodyArt: REIWA_RIDER_ASSETS['PR-R04'],
        cardArt: REIWA_RIDER_ASSETS['PR-R04'],
        accentColor: '#EF4444',
        secondaryColor: '#475569',
        combatSpriteId: 'PR-R04',
      },
    },
  },
  'PR-R05': {
    forms: {
      BASE: {
        fullBodyArt: REIWA_RIDER_ASSETS['PR-R05'],
        cardArt: REIWA_RIDER_ASSETS['PR-R05'],
        accentColor: '#0EA5E9',
        secondaryColor: '#0284C7',
        combatSpriteId: 'PR-R05',
      },
    },
  },
  'PR-R06': {
    forms: {
      BASE: {
        fullBodyArt: REIWA_RIDER_ASSETS['PR-R06'],
        cardArt: REIWA_RIDER_ASSETS['PR-R06'],
        accentColor: '#8B5CF6',
        secondaryColor: '#EC4899',
        combatSpriteId: 'PR-R06',
      },
    },
  },
  'PR-R07': {
    forms: {
      BASE: {
        fullBodyArt: REIWA_RIDER_ASSETS['PR-R07'],
        cardArt: REIWA_RIDER_ASSETS['PR-R07'],
        accentColor: '#F59E0B',
        secondaryColor: '#0EA5E9',
        combatSpriteId: 'PR-R07',
      },
    },
  },
};

export interface ResolvedRiderVisuals {
  /** Best image URL for tall Details display (undefined triggers unstretched sprite fallback). */
  displayArtUrl?: string;
  /** Best image URL for Collection 2:3 card (undefined triggers unstretched sprite fallback). */
  cardArtUrl?: string;
  /** Optional square portrait URL for Quick Rider Switcher. */
  portraitUrl?: string;
  /** Optional emblem/crest URL (real PNGs for Heisei 1–20). */
  emblemUrl?: string;
  /** Source tier for transparent fallback tracking. */
  displayArtSource: 'CUSTOM' | 'REGISTRY' | 'SPRITE_FALLBACK';
  accentColor: string;
  secondaryColor: string;
  combatSpriteId: string;
  combatAnimationsSupported: AnimState[];
  hasUltimateCutscene: boolean;
}

export function getRiderEmblemUrl(char: Pick<CharacterDefinition, 'id' | 'codexIndex'>): string | undefined {
  const registered = RIDER_VISUAL_REGISTRY[char.id]?.forms.BASE?.icon;
  if (registered) return registered;
  const heisei = HEISEI_RIDER_EMBLEMS.find((e) => e.codexIndex === char.codexIndex);
  if (heisei) return heisei.iconUrl;
  if (char.id === 'PR-020M') {
    return HEISEI_RIDER_EMBLEMS.find((e) => e.id === 'ex-aid')?.iconUrl;
  }
  return undefined;
}

export function getRiderAccentColors(
  char: Pick<CharacterDefinition, 'id' | 'codexIndex' | 'element' | 'palette'>,
  formMode: RiderFormMode = 'BASE'
): { primary: string; secondary: string } {
  const entry = RIDER_VISUAL_REGISTRY[char.id];
  const formAssets = formMode === 'FINAL' ? entry?.forms.FINAL ?? entry?.forms.BASE : entry?.forms.BASE;
  if (formAssets?.accentColor) {
    return {
      primary: formAssets.accentColor,
      secondary: formAssets.secondaryColor ?? ELEMENT_META[char.element]?.colorHex ?? '#18A6C4',
    };
  }
  const heisei = HEISEI_RIDER_EMBLEMS.find((e) => e.codexIndex === char.codexIndex);
  if (heisei) {
    return {
      primary: heisei.primaryColor,
      secondary: heisei.secondaryColor,
    };
  }
  if (char.id === 'PR-020M') {
    return { primary: '#EAB308', secondary: '#EC4899' };
  }
  const elMeta = ELEMENT_META[char.element];
  return {
    primary: elMeta?.colorHex || char.palette?.armorPrimary || '#18A6C4',
    secondary: char.palette?.trim || char.palette?.armorSecondary || '#64748B',
  };
}

export function resolveRiderVisuals(
  char: CharacterDefinition,
  formMode: RiderFormMode = 'BASE',
  progress?: Pick<HeroProgress, 'customFullBodyImage'>
): ResolvedRiderVisuals {
  const entry = RIDER_VISUAL_REGISTRY[char.id];
  const baseAssets = entry?.forms.BASE;
  const activeAssets = formMode === 'FINAL' ? entry?.forms.FINAL ?? baseAssets : baseAssets;
  const colors = getRiderAccentColors(char, formMode);
  const customUrl = progress?.customFullBodyImage?.trim() || undefined;
  const regFull = activeAssets?.fullBodyArt || (formMode === 'BASE' ? baseAssets?.fullBodyArt : undefined);
  const regCard = activeAssets?.cardArt || regFull;

  return {
    displayArtUrl: customUrl || regFull,
    cardArtUrl: customUrl || regCard,
    portraitUrl: activeAssets?.portrait || baseAssets?.portrait,
    emblemUrl: activeAssets?.icon || getRiderEmblemUrl(char),
    displayArtSource: customUrl ? 'CUSTOM' : regFull ? 'REGISTRY' : 'SPRITE_FALLBACK',
    accentColor: colors.primary,
    secondaryColor: colors.secondary,
    combatSpriteId: activeAssets?.combatSpriteId || char.id,
    combatAnimationsSupported: activeAssets?.combatAnimationsSupported || DEFAULT_ANIM_STATES,
    hasUltimateCutscene: hasCinematicUltimate(char.id),
  };
}

/**
 * Era classifier for the Neo Pixel Collection filter drawer.
 * Preserves all 31+ Riders (Heisei, Reiwa, Event/Limited, Secret) without modifying IDs.
 */
export function matchesNeoEraFilter(
  char: Pick<CharacterDefinition, 'id' | 'codexIndex' | 'rarity' | 'isLimited' | 'secretExclusive'>,
  era: NeoEraFilter
): boolean {
  if (era === 'ALL') return true;
  const isSecret = char.rarity === 'SECRET' || Boolean(char.secretExclusive);
  if (era === 'SECRET') return isSecret;
  const isReiwa = char.id.startsWith('PR-R');
  if (era === 'REIWA') return isReiwa;
  const isHeisei = (char.codexIndex >= 1 && char.codexIndex <= 20) || char.id === 'PR-020M';
  if (era === 'HEISEI') return isHeisei;
  // EVENT: non-Heisei, non-Reiwa, non-Secret limited/special Riders (e.g. PR-L01, PR-M01, PR-M02)
  return !isHeisei && !isReiwa && !isSecret;
}

export function getNeoEraBadgeLabel(
  char: Pick<CharacterDefinition, 'id' | 'codexIndex' | 'rarity' | 'isLimited' | 'secretExclusive'>
): string {
  if (char.rarity === 'SECRET' || char.secretExclusive) return 'SECRET';
  if (char.id.startsWith('PR-R')) return 'REIWA';
  if (char.codexIndex >= 1 && char.codexIndex <= 20) return 'HEISEI';
  return char.isLimited ? 'EVENT' : 'SPECIAL';
}
