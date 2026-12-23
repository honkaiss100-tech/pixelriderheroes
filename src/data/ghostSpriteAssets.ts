import { AnimState } from '../types/game';

export type GhostCombatPoseKey =
  | 'ghost_idle'
  | 'ghost_run'
  | 'ghost_atk_blade'
  | 'ghost_atk_gun'
  | 'ghost_dodge'
  | 'ghost_hurt'
  | 'ghost_prep'
  | 'ghost_omega_kick';

export type GhostFinisherPoseKey =
  | 'ghost_finisher_01_driver'
  | 'ghost_finisher_02_init'
  | 'ghost_finisher_03_ascension'
  | 'ghost_finisher_04_kick_prep'
  | 'ghost_finisher_05_kick'
  | 'ghost_finisher_06_impact'
  | 'ghost_finisher_07_recovery'
  | 'ghost_finisher_08_ending';

export type GhostAnyPoseKey = GhostCombatPoseKey | GhostFinisherPoseKey;

export type GhostVfxKey =
  | 'vfx_dash_afterimage'
  | 'vfx_blade_slash'
  | 'vfx_gun_muzzle'
  | 'vfx_gun_projectile'
  | 'vfx_dodge_afterimage'
  | 'vfx_hurt_spikes'
  | 'vfx_prep_rings'
  | 'vfx_kick_flame_sheet1'
  | 'vfx_driver_pulse'
  | 'vfx_init_eye_aura'
  | 'vfx_ascension_aura'
  | 'vfx_kick_prep_flame'
  | 'vfx_kick_trail'
  | 'vfx_impact_afterimage'
  | 'vfx_impact_burst_ring'
  | 'vfx_recovery_wisps'
  | 'vfx_ending_sparks';

export type GhostVfxCategory = 'DRIVER_AURA' | 'EYE_AFTERIMAGE' | 'TRAIL_IMPACT' | 'COMBAT';

export interface GhostPoseAsset {
  key: GhostAnyPoseKey;
  file: string;
  label: string;
  thLabel: string;
  width: number;
  height: number;
  pivotX: number;
  pivotY: number;
  airborne: boolean;
}

export interface GhostVfxAsset {
  key: GhostVfxKey;
  file: string;
  label: string;
  sourcePose: GhostAnyPoseKey;
  category: GhostVfxCategory;
  width: number;
  height: number;
  anchorDx: number;
  anchorDy: number;
}

export interface GhostVfxLayerRef {
  key: GhostVfxKey;
  z: 'behind' | 'front';
  dx?: number;
  dy?: number;
  opacity?: number;
}

export interface GhostOmegaDriveStage {
  id: string;
  phaseNumber: string;
  title: string;
  subtitle: string;
  pose: GhostFinisherPoseKey;
  durationMs: number;
  hitStopMs?: number;
  shake?: boolean;
  cue?: 'ultimate' | 'sparkle' | 'hit';
  cameraZoom: number;
  cameraPanX: number;
  cameraPanY: number;
  actorOffsetX: number;
  actorOffsetY: number;
  enemyOffsetX?: number;
  enemyAnim: 'IDLE' | 'DAMAGE';
  showEyeSymbol?: boolean;
  showParticles?: boolean;
  showDimBackdrop?: boolean;
  showFlash?: boolean;
  vfx: GhostVfxLayerRef[];
}

export const GHOST_ASSET_MANIFEST_URL = '/assets/ghost/manifest.json';

export interface GhostHdPoseAsset {
  key:
    | 'idle'
    | 'run'
    | 'atk_blade'
    | 'atk_gun'
    | 'atk_naginata'
    | 'hurt'
    | 'prep'
    | 'omega_kick'
    | 'fin_01_eyecon_pull'
    | 'fin_02_prep'
    | 'fin_03_spirit_float'
    | 'fin_04_emblem_forming'
    | 'fin_05_kick_descending'
    | 'fin_06_impact'
    | 'fin_07_landing'
    | 'fin_08_victory'
    | 'fin_explosion';
  file: string;
  width: number;
  height: number;
  /** Anchor pivot in normalized [0..1] coordinates */
  pivotX: number;
  pivotY: number;
}

/**
 * Clean high-detail pixel-art cutouts extracted directly from IMG_3397 & IMG_3398
 * for crisp nearest-neighbor rendering inside GhostUltimateCutscene.
 */
export const GHOST_HD_POSE_ASSETS: Record<GhostHdPoseAsset['key'], GhostHdPoseAsset> = {
  idle: { key: 'idle', file: '/assets/ghost/hd/ghost_idle.png', width: 161, height: 251, pivotX: 0.49, pivotY: 0.99 },
  run: { key: 'run', file: '/assets/ghost/hd/ghost_run.png', width: 254, height: 224, pivotX: 0.62, pivotY: 0.99 },
  atk_blade: { key: 'atk_blade', file: '/assets/ghost/hd/ghost_atk_blade.png', width: 302, height: 251, pivotX: 0.37, pivotY: 0.99 },
  atk_gun: { key: 'atk_gun', file: '/assets/ghost/hd/ghost_atk_gun.png', width: 332, height: 245, pivotX: 0.37, pivotY: 0.99 },
  atk_naginata: { key: 'atk_naginata', file: '/assets/ghost/hd/ghost_atk_naginata.png', width: 303, height: 259, pivotX: 0.44, pivotY: 0.99 },
  hurt: { key: 'hurt', file: '/assets/ghost/hd/ghost_hurt.png', width: 207, height: 263, pivotX: 0.44, pivotY: 0.99 },
  prep: { key: 'prep', file: '/assets/ghost/hd/ghost_prep.png', width: 218, height: 202, pivotX: 0.50, pivotY: 0.99 },
  omega_kick: { key: 'omega_kick', file: '/assets/ghost/hd/ghost_omega_kick.png', width: 298, height: 230, pivotX: 0.46, pivotY: 0.52 },
  fin_01_eyecon_pull: { key: 'fin_01_eyecon_pull', file: '/assets/ghost/hd/ghost_fin_01_eyecon_pull.png', width: 270, height: 246, pivotX: 0.34, pivotY: 0.99 },
  fin_02_prep: { key: 'fin_02_prep', file: '/assets/ghost/hd/ghost_fin_02_prep.png', width: 218, height: 202, pivotX: 0.50, pivotY: 0.99 },
  fin_03_spirit_float: { key: 'fin_03_spirit_float', file: '/assets/ghost/hd/ghost_fin_03_spirit_float.png', width: 230, height: 262, pivotX: 0.50, pivotY: 0.52 },
  fin_04_emblem_forming: { key: 'fin_04_emblem_forming', file: '/assets/ghost/hd/ghost_fin_04_emblem_forming.png', width: 282, height: 252, pivotX: 0.50, pivotY: 0.52 },
  fin_05_kick_descending: { key: 'fin_05_kick_descending', file: '/assets/ghost/hd/ghost_fin_05_kick_descending.png', width: 265, height: 223, pivotX: 0.45, pivotY: 0.52 },
  fin_06_impact: { key: 'fin_06_impact', file: '/assets/ghost/hd/ghost_fin_06_impact.png', width: 318, height: 240, pivotX: 0.42, pivotY: 0.52 },
  fin_07_landing: { key: 'fin_07_landing', file: '/assets/ghost/hd/ghost_fin_07_landing.png', width: 268, height: 192, pivotX: 0.56, pivotY: 0.99 },
  fin_08_victory: { key: 'fin_08_victory', file: '/assets/ghost/hd/ghost_fin_08_victory.png', width: 160, height: 260, pivotX: 0.49, pivotY: 0.99 },
  fin_explosion: { key: 'fin_explosion', file: '/assets/ghost/hd/ghost_fin_explosion.png', width: 325, height: 248, pivotX: 0.50, pivotY: 0.99 },
};

/**
 * Configurable audio hooks for Kamen Rider Ghost (Ore Damashii).
 * Ghost-specific MP3 assets are not present in public/assets/aistudio/, so each slot
 * defaults to null and gracefully falls back to the built-in synth cues in soundFx.ts.
 */
export const GHOST_AUDIO_CONFIG = {
  driverActivateUrl: null as string | null,
  omegaDriveChargeUrl: null as string | null,
  omegaDriveKickUrl: null as string | null,
  impactUrl: null as string | null,
  dissipationUrl: null as string | null,
  hasDedicatedAudio: false,
};

export const GHOST_COMBAT_POSE_ASSETS: Record<GhostCombatPoseKey, GhostPoseAsset> = {
  ghost_idle: {
    key: 'ghost_idle',
    file: '/assets/ghost/poses/ghost_idle.png',
    label: '01 IDLE (GHOST STANCE)',
    thLabel: 'ท่ายืนวิญญาณ',
    width: 41,
    height: 64,
    pivotX: 20,
    pivotY: 63,
    airborne: false,
  },
  ghost_run: {
    key: 'ghost_run',
    file: '/assets/ghost/poses/ghost_run.png',
    label: '02 RUN / FLOAT',
    thLabel: 'พุ่งทะลวงวิญญาณ',
    width: 65,
    height: 57,
    pivotX: 40,
    pivotY: 56,
    airborne: false,
  },
  ghost_atk_blade: {
    key: 'ghost_atk_blade',
    file: '/assets/ghost/poses/ghost_atk_blade.png',
    label: '03 ATK 1 (SLASH)',
    thLabel: 'กันกันเซเบอร์ (ดาบ)',
    width: 77,
    height: 64,
    pivotX: 28,
    pivotY: 63,
    airborne: false,
  },
  ghost_atk_gun: {
    key: 'ghost_atk_gun',
    file: '/assets/ghost/poses/ghost_atk_gun.png',
    label: '04 ATK 2 (GUN MODE)',
    thLabel: 'กันกันเซเบอร์ (ปืน)',
    width: 85,
    height: 62,
    pivotX: 31,
    pivotY: 61,
    airborne: false,
  },
  ghost_dodge: {
    key: 'ghost_dodge',
    file: '/assets/ghost/poses/ghost_dodge.png',
    label: '05 GAN GUN SABER (NAGINATA)',
    thLabel: 'กันกันเซเบอร์ (นางินาตะ)',
    width: 77,
    height: 66,
    pivotX: 34,
    pivotY: 65,
    airborne: false,
  },
  ghost_hurt: {
    key: 'ghost_hurt',
    file: '/assets/ghost/poses/ghost_hurt.png',
    label: '06 HURT',
    thLabel: 'ชะงักเมื่อรับดาเมจ',
    width: 53,
    height: 67,
    pivotX: 23,
    pivotY: 66,
    airborne: false,
  },
  ghost_prep: {
    key: 'ghost_prep',
    file: '/assets/ghost/poses/ghost_prep.png',
    label: '07 OMEGA DRIVE PREP',
    thLabel: 'เตรียมปลดปล่อยเข็มขัด',
    width: 56,
    height: 52,
    pivotX: 28,
    pivotY: 51,
    airborne: false,
  },
  ghost_omega_kick: {
    key: 'ghost_omega_kick',
    file: '/assets/ghost/poses/ghost_omega_kick.png',
    label: '08 RIDER KICK (OMEGA DRIVE)',
    thLabel: 'ลูกเตะโอเมก้าไดรฟ์',
    width: 76,
    height: 59,
    pivotX: 35,
    pivotY: 30,
    airborne: true,
  },
};

export const GHOST_FINISHER_POSE_ASSETS: Record<GhostFinisherPoseKey, GhostPoseAsset> = {
  ghost_finisher_01_driver: {
    key: 'ghost_finisher_01_driver',
    file: '/assets/ghost/finisher/ghost_finisher_01_driver.png',
    label: '01 EYECON PULL (CHARGE)',
    thLabel: 'ดึงอายคอนเปิดใช้งานไดรเวอร์',
    width: 69,
    height: 63,
    pivotX: 23,
    pivotY: 62,
    airborne: false,
  },
  ghost_finisher_02_init: {
    key: 'ghost_finisher_02_init',
    file: '/assets/ghost/finisher/ghost_finisher_02_init.png',
    label: '02 OMEGA DRIVE PREP',
    thLabel: 'รวมพลังโอเมก้าไดรฟ์',
    width: 56,
    height: 52,
    pivotX: 28,
    pivotY: 51,
    airborne: false,
  },
  ghost_finisher_03_ascension: {
    key: 'ghost_finisher_03_ascension',
    file: '/assets/ghost/finisher/ghost_finisher_03_ascension.png',
    label: '03 SPIRIT FLOAT (ASCENT)',
    thLabel: 'ลอยตัวขึ้นสู่มิติวิญญาณ',
    width: 59,
    height: 67,
    pivotX: 30,
    pivotY: 34,
    airborne: true,
  },
  ghost_finisher_04_kick_prep: {
    key: 'ghost_finisher_04_kick_prep',
    file: '/assets/ghost/finisher/ghost_finisher_04_kick_prep.png',
    label: '04 EMBLEM FORMING',
    thLabel: 'ผนึกตราสัญลักษณ์อายคอน',
    width: 72,
    height: 64,
    pivotX: 36,
    pivotY: 32,
    airborne: true,
  },
  ghost_finisher_05_kick: {
    key: 'ghost_finisher_05_kick',
    file: '/assets/ghost/finisher/ghost_finisher_05_kick.png',
    label: '05 KICK DESCENDING',
    thLabel: 'พุ่งทะยานโอเมก้าไดรฟ์',
    width: 68,
    height: 57,
    pivotX: 31,
    pivotY: 29,
    airborne: true,
  },
  ghost_finisher_06_impact: {
    key: 'ghost_finisher_06_impact',
    file: '/assets/ghost/finisher/ghost_finisher_06_impact.png',
    label: '06 IMPACT (OMEGA DRIVE)',
    thLabel: 'ปะทะพลังงานวิญญาณ',
    width: 81,
    height: 61,
    pivotX: 34,
    pivotY: 31,
    airborne: true,
  },
  ghost_finisher_07_recovery: {
    key: 'ghost_finisher_07_recovery',
    file: '/assets/ghost/finisher/ghost_finisher_07_recovery.png',
    label: '07 LANDING / SLIDE',
    thLabel: 'ลงสู่พื้นพร้อมรับแรงกระแทก',
    width: 68,
    height: 49,
    pivotX: 38,
    pivotY: 48,
    airborne: false,
  },
  ghost_finisher_08_ending: {
    key: 'ghost_finisher_08_ending',
    file: '/assets/ghost/finisher/ghost_finisher_08_ending.png',
    label: '08 VICTORY / IDLE POSE',
    thLabel: 'ท่าจบคืนสู่สมรภูมิ',
    width: 41,
    height: 66,
    pivotX: 20,
    pivotY: 65,
    airborne: false,
  },
};

export const GHOST_VFX_ASSETS: Record<GhostVfxKey, GhostVfxAsset> = {
  vfx_dash_afterimage: {
    key: 'vfx_dash_afterimage',
    file: '/assets/ghost/vfx/vfx_dash_afterimage.png',
    label: 'Spectral Dash Afterimage',
    sourcePose: 'ghost_run',
    category: 'EYE_AFTERIMAGE',
    width: 44,
    height: 56,
    anchorDx: -51,
    anchorDy: -57,
  },
  vfx_blade_slash: {
    key: 'vfx_blade_slash',
    file: '/assets/ghost/vfx/vfx_blade_slash.png',
    label: 'Gan Gun Saber Slash Arc',
    sourcePose: 'ghost_atk_blade',
    category: 'COMBAT',
    width: 30,
    height: 47,
    anchorDx: 19,
    anchorDy: -63,
  },
  vfx_gun_muzzle: {
    key: 'vfx_gun_muzzle',
    file: '/assets/ghost/vfx/vfx_gun_muzzle.png',
    label: 'Gun Mode Muzzle Flash',
    sourcePose: 'ghost_atk_gun',
    category: 'COMBAT',
    width: 9,
    height: 15,
    anchorDx: 42,
    anchorDy: -49,
  },
  vfx_gun_projectile: {
    key: 'vfx_gun_projectile',
    file: '/assets/ghost/vfx/vfx_gun_projectile.png',
    label: 'Spiritual Energy Bolt',
    sourcePose: 'ghost_atk_gun',
    category: 'COMBAT',
    width: 16,
    height: 10,
    anchorDx: 47,
    anchorDy: -44,
  },
  vfx_dodge_afterimage: {
    key: 'vfx_dodge_afterimage',
    file: '/assets/ghost/vfx/vfx_dodge_afterimage.png',
    label: 'Spectral Dodge Afterimage',
    sourcePose: 'ghost_dodge',
    category: 'EYE_AFTERIMAGE',
    width: 33,
    height: 62,
    anchorDx: 8,
    anchorDy: -62,
  },
  vfx_hurt_spikes: {
    key: 'vfx_hurt_spikes',
    file: '/assets/ghost/vfx/vfx_hurt_spikes.png',
    label: 'Hurt Impact Spikes',
    sourcePose: 'ghost_hurt',
    category: 'COMBAT',
    width: 12,
    height: 24,
    anchorDx: 7,
    anchorDy: -54,
  },
  vfx_prep_rings: {
    key: 'vfx_prep_rings',
    file: '/assets/ghost/vfx/vfx_prep_rings.png',
    label: 'Ghost Driver Prep Rings',
    sourcePose: 'ghost_prep',
    category: 'DRIVER_AURA',
    width: 50,
    height: 21,
    anchorDx: -25,
    anchorDy: -39,
  },
  vfx_kick_flame_sheet1: {
    key: 'vfx_kick_flame_sheet1',
    file: '/assets/ghost/vfx/vfx_kick_flame_sheet1.png',
    label: 'Omega Drive Flame Trail (Sheet 1)',
    sourcePose: 'ghost_omega_kick',
    category: 'TRAIL_IMPACT',
    width: 32,
    height: 29,
    anchorDx: 5,
    anchorDy: 0,
  },
  vfx_driver_pulse: {
    key: 'vfx_driver_pulse',
    file: '/assets/ghost/vfx/vfx_driver_pulse.png',
    label: 'Ghost Driver Energy Pulse',
    sourcePose: 'ghost_finisher_01_driver',
    category: 'DRIVER_AURA',
    width: 41,
    height: 13,
    anchorDx: -21,
    anchorDy: -30,
  },
  vfx_init_eye_aura: {
    key: 'vfx_init_eye_aura',
    file: '/assets/ghost/vfx/vfx_init_eye_aura.png',
    label: 'Spectral Eye & Charge Aura',
    sourcePose: 'ghost_finisher_02_init',
    category: 'EYE_AFTERIMAGE',
    width: 60,
    height: 54,
    anchorDx: -29,
    anchorDy: -53,
  },
  vfx_ascension_aura: {
    key: 'vfx_ascension_aura',
    file: '/assets/ghost/vfx/vfx_ascension_aura.png',
    label: 'Ascension Spectral Glow',
    sourcePose: 'ghost_finisher_03_ascension',
    category: 'DRIVER_AURA',
    width: 48,
    height: 67,
    anchorDx: -25,
    anchorDy: -35,
  },
  vfx_kick_prep_flame: {
    key: 'vfx_kick_prep_flame',
    file: '/assets/ghost/vfx/vfx_kick_prep_flame.png',
    label: 'Kick Charge Boot Flame',
    sourcePose: 'ghost_finisher_04_kick_prep',
    category: 'TRAIL_IMPACT',
    width: 32,
    height: 37,
    anchorDx: -39,
    anchorDy: -7,
  },
  vfx_kick_trail: {
    key: 'vfx_kick_trail',
    file: '/assets/ghost/vfx/vfx_kick_trail.png',
    label: 'Omega Drive Flame Trail',
    sourcePose: 'ghost_finisher_05_kick',
    category: 'TRAIL_IMPACT',
    width: 32,
    height: 35,
    anchorDx: -40,
    anchorDy: -2,
  },
  vfx_impact_afterimage: {
    key: 'vfx_impact_afterimage',
    file: '/assets/ghost/vfx/vfx_impact_afterimage.png',
    label: 'Impact Spectral Afterimage',
    sourcePose: 'ghost_finisher_06_impact',
    category: 'EYE_AFTERIMAGE',
    width: 33,
    height: 50,
    anchorDx: -30,
    anchorDy: -23,
  },
  vfx_impact_burst_ring: {
    key: 'vfx_impact_burst_ring',
    file: '/assets/ghost/vfx/vfx_impact_burst_ring.png',
    label: 'Omega Drive Impact Ring',
    sourcePose: 'ghost_finisher_06_impact',
    category: 'TRAIL_IMPACT',
    width: 32,
    height: 41,
    anchorDx: 11,
    anchorDy: -10,
  },
  vfx_recovery_wisps: {
    key: 'vfx_recovery_wisps',
    file: '/assets/ghost/vfx/vfx_recovery_wisps.png',
    label: 'Dissipating Spectral Wisps',
    sourcePose: 'ghost_finisher_07_recovery',
    category: 'DRIVER_AURA',
    width: 43,
    height: 48,
    anchorDx: -23,
    anchorDy: -30,
  },
  vfx_ending_sparks: {
    key: 'vfx_ending_sparks',
    file: '/assets/ghost/vfx/vfx_ending_sparks.png',
    label: 'Spiritual Ember Sparks',
    sourcePose: 'ghost_finisher_08_ending',
    category: 'DRIVER_AURA',
    width: 39,
    height: 36,
    anchorDx: -20,
    anchorDy: -50,
  },
};

export const GHOST_COMBAT_POSE_LIST: GhostPoseAsset[] = Object.values(GHOST_COMBAT_POSE_ASSETS);
export const GHOST_FINISHER_POSE_LIST: GhostPoseAsset[] = Object.values(GHOST_FINISHER_POSE_ASSETS);
export const GHOST_VFX_LIST: GhostVfxAsset[] = Object.values(GHOST_VFX_ASSETS);

export const GHOST_COMBAT_POSE_PAIRED_VFX: Record<GhostCombatPoseKey, GhostVfxLayerRef[]> = {
  ghost_idle: [],
  ghost_run: [],
  ghost_atk_blade: [],
  ghost_atk_gun: [],
  ghost_dodge: [],
  ghost_hurt: [],
  ghost_prep: [],
  ghost_omega_kick: [],
};

/**
 * 8-phase Kamen Rider Ghost Ore Damashii — ORE OMEGA DRIVE sequence.
 * Strictly preserves Ghost's black bodysuit, orange hood/eyes, Ghost Driver & Ore Eyecon identity.
 */
export const GHOST_OMEGA_DRIVE_SEQUENCE: GhostOmegaDriveStage[] = [
  {
    id: 'PHASE_01_CUTIN',
    phaseNumber: '01',
    title: 'FINISHER CUT-IN',
    subtitle: 'ORE OMEGA DRIVE!',
    pose: 'ghost_finisher_01_driver',
    durationMs: 780,
    cue: 'sparkle',
    cameraZoom: 1.08,
    cameraPanX: 0,
    cameraPanY: 0,
    actorOffsetX: 0,
    actorOffsetY: 0,
    enemyAnim: 'IDLE',
    showDimBackdrop: true,
    showParticles: true,
    showEyeSymbol: true,
    vfx: [],
  },
  {
    id: 'PHASE_02_ACTIVATION',
    phaseNumber: '02',
    title: 'ENERGY ACTIVATION',
    subtitle: 'ORE EYECON — CHARGE RIGHT LEG',
    pose: 'ghost_finisher_02_init',
    durationMs: 560,
    cue: 'ultimate',
    cameraZoom: 1.12,
    cameraPanX: 34,
    cameraPanY: 12,
    actorOffsetX: -128,
    actorOffsetY: 0,
    enemyAnim: 'IDLE',
    showDimBackdrop: true,
    showParticles: true,
    showEyeSymbol: true,
    vfx: [],
  },
  {
    id: 'PHASE_03_LEAP',
    phaseNumber: '03',
    title: 'LEAP',
    subtitle: 'SPIRIT FLOAT — ASCENT!',
    pose: 'ghost_finisher_03_ascension',
    durationMs: 520,
    cameraZoom: 1.14,
    cameraPanX: 16,
    cameraPanY: 22,
    actorOffsetX: -96,
    actorOffsetY: -64,
    enemyAnim: 'IDLE',
    showDimBackdrop: true,
    showParticles: true,
    showEyeSymbol: true,
    vfx: [],
  },
  {
    id: 'PHASE_04_PREP',
    phaseNumber: '04',
    title: 'OMEGA DRIVE PREPARATION',
    subtitle: 'EYECON EMBLEM FORMING!',
    pose: 'ghost_finisher_04_kick_prep',
    durationMs: 500,
    cameraZoom: 1.18,
    cameraPanX: -10,
    cameraPanY: 18,
    actorOffsetX: -62,
    actorOffsetY: -86,
    enemyAnim: 'IDLE',
    showDimBackdrop: true,
    showParticles: true,
    showEyeSymbol: true,
    vfx: [],
  },
  {
    id: 'PHASE_05_RIDER_KICK',
    phaseNumber: '05',
    title: 'SIGNATURE RIDER KICK',
    subtitle: 'ORE OMEGA DRIVE!',
    pose: 'ghost_finisher_05_kick',
    durationMs: 520,
    hitStopMs: 130,
    shake: true,
    cue: 'sparkle',
    cameraZoom: 1.28,
    cameraPanX: -66,
    cameraPanY: 4,
    actorOffsetX: 84,
    actorOffsetY: -22,
    enemyOffsetX: 18,
    enemyAnim: 'DAMAGE',
    showDimBackdrop: true,
    showParticles: true,
    showFlash: true,
    vfx: [],
  },
  {
    id: 'PHASE_06_IMPACT_FINISH',
    phaseNumber: '06',
    title: 'IMPACT & FINISH',
    subtitle: 'OMEGA DRIVE — BURST!',
    pose: 'ghost_finisher_06_impact',
    durationMs: 680,
    hitStopMs: 110,
    shake: true,
    cue: 'hit',
    cameraZoom: 1.06,
    cameraPanX: -18,
    cameraPanY: 0,
    actorOffsetX: 10,
    actorOffsetY: -6,
    enemyOffsetX: 48,
    enemyAnim: 'DAMAGE',
    showDimBackdrop: true,
    showParticles: true,
    showFlash: true,
    vfx: [],
  },
  {
    id: 'PHASE_07_LANDING',
    phaseNumber: '07',
    title: 'LANDING',
    subtitle: 'TOUCHDOWN — ENERGY FADING',
    pose: 'ghost_finisher_07_recovery',
    durationMs: 460,
    cameraZoom: 1.04,
    cameraPanX: 8,
    cameraPanY: 4,
    actorOffsetX: -76,
    actorOffsetY: 0,
    enemyOffsetX: 38,
    enemyAnim: 'DAMAGE',
    showDimBackdrop: false,
    showParticles: true,
    vfx: [],
  },
  {
    id: 'PHASE_08_COMPLETE',
    phaseNumber: '08',
    title: 'FINISHER COMPLETE',
    subtitle: 'OMEGA DRIVE COMPLETE',
    pose: 'ghost_finisher_08_ending',
    durationMs: 560,
    cameraZoom: 1.0,
    cameraPanX: 0,
    cameraPanY: 0,
    actorOffsetX: -88,
    actorOffsetY: 0,
    enemyOffsetX: 32,
    enemyAnim: 'DAMAGE',
    showDimBackdrop: false,
    showParticles: true,
    vfx: [],
  },
];

export function mapAnimStateToGhostPose(anim: AnimState, frame: number): GhostCombatPoseKey {
  const f = frame % 4;
  switch (anim) {
    case 'RUN':
    case 'DASH':
      return 'ghost_run';
    case 'ATTACK':
      return 'ghost_atk_blade';
    case 'SLASH':
      return f < 2 ? 'ghost_dodge' : 'ghost_atk_gun';
    case 'SKILL':
      return 'ghost_prep';
    case 'FINISHER':
      return 'ghost_omega_kick';
    case 'DAMAGE':
      return 'ghost_hurt';
    case 'VICTORY':
      return 'ghost_idle';
    case 'IDLE':
    default:
      return 'ghost_idle';
  }
}

export interface GhostCachedCanvasPair {
  normal: HTMLCanvasElement;
  flash: HTMLCanvasElement;
  tint: HTMLCanvasElement;
  width: number;
  height: number;
}

const ghostPoseCache = new Map<GhostAnyPoseKey, GhostCachedCanvasPair>();
const ghostPoseLoading = new Set<GhostAnyPoseKey>();
const ghostVfxCache = new Map<GhostVfxKey, HTMLCanvasElement>();
const ghostVfxLoading = new Set<GhostVfxKey>();
const ghostLoadListeners = new Set<() => void>();
let ghostPreloadStarted = false;

const ALL_GHOST_POSES: Record<GhostAnyPoseKey, GhostPoseAsset> = {
  ...GHOST_COMBAT_POSE_ASSETS,
  ...GHOST_FINISHER_POSE_ASSETS,
};

function notifyListeners(): void {
  ghostLoadListeners.forEach((cb) => cb());
}

function buildPairFromImage(img: HTMLImageElement): GhostCachedCanvasPair | null {
  if (typeof document === 'undefined') return null;
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) return null;

  const normal = document.createElement('canvas');
  normal.width = w;
  normal.height = h;
  const nCtx = normal.getContext('2d');
  if (!nCtx) return null;
  nCtx.imageSmoothingEnabled = false;
  nCtx.drawImage(img, 0, 0, w, h);

  // Warm orange-white hit flash silhouette
  const flash = document.createElement('canvas');
  flash.width = w;
  flash.height = h;
  const fCtx = flash.getContext('2d');
  if (!fCtx) return null;
  fCtx.imageSmoothingEnabled = false;
  fCtx.drawImage(img, 0, 0, w, h);
  fCtx.globalCompositeOperation = 'source-in';
  fCtx.fillStyle = '#FFEDD5';
  fCtx.fillRect(0, 0, w, h);
  fCtx.globalCompositeOperation = 'source-over';

  // Translucent spectral orange afterimage silhouette
  const tint = document.createElement('canvas');
  tint.width = w;
  tint.height = h;
  const tCtx = tint.getContext('2d');
  if (!tCtx) return null;
  tCtx.imageSmoothingEnabled = false;
  tCtx.drawImage(img, 0, 0, w, h);
  tCtx.globalCompositeOperation = 'source-in';
  tCtx.fillStyle = '#FB923C';
  tCtx.fillRect(0, 0, w, h);
  tCtx.globalCompositeOperation = 'source-over';

  return { normal, flash, tint, width: w, height: h };
}

function loadGhostPose(poseKey: GhostAnyPoseKey): void {
  if (typeof window === 'undefined' || ghostPoseCache.has(poseKey) || ghostPoseLoading.has(poseKey)) {
    return;
  }
  const asset = ALL_GHOST_POSES[poseKey];
  if (!asset) return;
  ghostPoseLoading.add(poseKey);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    const built = buildPairFromImage(img);
    if (built) {
      ghostPoseCache.set(poseKey, built);
      notifyListeners();
    }
    ghostPoseLoading.delete(poseKey);
  };
  img.onerror = () => {
    ghostPoseLoading.delete(poseKey);
  };
  img.src = asset.file;
}

function loadGhostVfx(vfxKey: GhostVfxKey): void {
  if (typeof window === 'undefined' || ghostVfxCache.has(vfxKey) || ghostVfxLoading.has(vfxKey)) {
    return;
  }
  const asset = GHOST_VFX_ASSETS[vfxKey];
  if (!asset) return;
  ghostVfxLoading.add(vfxKey);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    if (typeof document !== 'undefined') {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (w > 0 && h > 0) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const cCtx = c.getContext('2d');
        if (cCtx) {
          cCtx.imageSmoothingEnabled = false;
          cCtx.drawImage(img, 0, 0, w, h);
          ghostVfxCache.set(vfxKey, c);
          notifyListeners();
        }
      }
    }
    ghostVfxLoading.delete(vfxKey);
  };
  img.onerror = () => {
    ghostVfxLoading.delete(vfxKey);
  };
  img.src = asset.file;
}

export function preloadGhostCombatSprites(): void {
  if (ghostPreloadStarted || typeof window === 'undefined') return;
  ghostPreloadStarted = true;
  (Object.keys(GHOST_COMBAT_POSE_ASSETS) as GhostCombatPoseKey[]).forEach(loadGhostPose);
  const combatVfx: GhostVfxKey[] = [
    'vfx_dash_afterimage',
    'vfx_blade_slash',
    'vfx_gun_muzzle',
    'vfx_gun_projectile',
    'vfx_dodge_afterimage',
    'vfx_hurt_spikes',
    'vfx_prep_rings',
    'vfx_kick_flame_sheet1',
  ];
  combatVfx.forEach(loadGhostVfx);
}

export function getGhostPoseCanvases(poseKey: GhostAnyPoseKey): GhostCachedCanvasPair | null {
  const existing = ghostPoseCache.get(poseKey);
  if (existing) return existing;
  preloadGhostCombatSprites();
  loadGhostPose(poseKey);
  return null;
}

export function getGhostVfxCanvas(vfxKey: GhostVfxKey): HTMLCanvasElement | null {
  const existing = ghostVfxCache.get(vfxKey);
  if (existing) return existing;
  preloadGhostCombatSprites();
  loadGhostVfx(vfxKey);
  return null;
}

export function subscribeGhostSpritesLoaded(listener: () => void): () => void {
  preloadGhostCombatSprites();
  ghostLoadListeners.add(listener);
  return () => {
    ghostLoadListeners.delete(listener);
  };
}
