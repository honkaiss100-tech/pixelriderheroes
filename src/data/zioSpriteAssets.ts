export interface ZioPoseAsset {
  key: string;
  file: string;
  label: string;
  width: number;
  height: number;
  pivotX: number;
  pivotY: number;
  airborne: boolean;
  sourceBox: [number, number, number, number];
  sourceBodyBox: [number, number, number, number];
}

export interface ZioVfxAsset {
  key: string;
  file: string;
  label: string;
  sourcePose: string;
  width: number;
  height: number;
  anchorDx: number;
  anchorDy: number;
  category: 'DRIVER_AURA' | 'CLOCK_KATAKANA' | 'IMPACT_DUST' | 'COMBAT';
}

export type ZioBasePoseKey =
  | 'zio_idle'
  | 'zio_run'
  | 'zio_atk_melee'
  | 'zio_atk_sword'
  | 'zio_atk_gun'
  | 'zio_hurt'
  | 'zio_prep'
  | 'zio_time_break';

export type ZioFinisherPoseKey =
  | 'zio_finisher_01_activation'
  | 'zio_finisher_02_rotation'
  | 'zio_finisher_03_ready'
  | 'zio_finisher_04_takeoff'
  | 'zio_finisher_05_charge'
  | 'zio_finisher_06_execution'
  | 'zio_finisher_07_impact'
  | 'zio_finisher_08_recovery';

export type ZioVfxKey =
  | 'vfx_speed_lines'
  | 'vfx_melee_impact'
  | 'vfx_sword_slash'
  | 'vfx_gun_muzzle'
  | 'vfx_gun_projectile'
  | 'vfx_hurt_spark'
  | 'vfx_driver_ring_prep'
  | 'vfx_katakana_kick_single'
  | 'vfx_clock_circle_large'
  | 'vfx_time_break_impact_sheet1'
  | 'vfx_wrist_spark'
  | 'vfx_driver_spin_arcs'
  | 'vfx_ready_aura'
  | 'vfx_takeoff_streaks'
  | 'vfx_charge_trail'
  | 'vfx_katakana_kick_upper'
  | 'vfx_katakana_kick_lower'
  | 'vfx_kick_flare_exec'
  | 'vfx_katakana_kick_impact'
  | 'vfx_katakana_kiku_impact'
  | 'vfx_shockwave_ring'
  | 'vfx_impact_starburst'
  | 'vfx_landing_dust';

export const ZIO_ASSET_MANIFEST_URL = '/assets/zio/manifest.json';

export const ZIO_BASE_POSE_ASSETS: Record<ZioBasePoseKey, ZioPoseAsset> = {
  zio_idle: {
    key: 'zio_idle',
    file: '/assets/zio/poses/zio_idle.png',
    label: 'IDLE (WAIT)',
    width: 40,
    height: 64,
    pivotX: 19,
    pivotY: 63,
    airborne: false,
    sourceBox: [85, 95, 260, 356],
    sourceBodyBox: [98, 101, 254, 351],
  },
  zio_run: {
    key: 'zio_run',
    file: '/assets/zio/poses/zio_run.png',
    label: 'RUN / DASH',
    width: 52,
    height: 60,
    pivotX: 39,
    pivotY: 59,
    airborne: false,
    sourceBox: [320, 105, 575, 356],
    sourceBodyBox: [367, 115, 568, 350],
  },
  zio_atk_melee: {
    key: 'zio_atk_melee',
    file: '/assets/zio/poses/zio_atk_melee.png',
    label: 'ATK 1 (MELEE)',
    width: 57,
    height: 63,
    pivotX: 21,
    pivotY: 62,
    airborne: false,
    sourceBox: [640, 100, 922, 356],
    sourceBodyBox: [652, 106, 878, 351],
  },
  zio_atk_sword: {
    key: 'zio_atk_sword',
    file: '/assets/zio/poses/zio_atk_sword.png',
    label: 'ATK 2 (SWORD MODE)',
    width: 74,
    height: 60,
    pivotX: 37,
    pivotY: 59,
    airborne: false,
    sourceBox: [975, 108, 1278, 356],
    sourceBodyBox: [981, 116, 1271, 351],
  },
  zio_atk_gun: {
    key: 'zio_atk_gun',
    file: '/assets/zio/poses/zio_atk_gun.png',
    label: 'GUN MODE',
    width: 65,
    height: 62,
    pivotX: 22,
    pivotY: 61,
    airborne: false,
    sourceBox: [62, 440, 386, 696],
    sourceBodyBox: [68, 448, 320, 691],
  },
  zio_hurt: {
    key: 'zio_hurt',
    file: '/assets/zio/poses/zio_hurt.png',
    label: 'HURT',
    width: 50,
    height: 66,
    pivotX: 20,
    pivotY: 65,
    airborne: false,
    sourceBox: [410, 428, 616, 696],
    sourceBodyBox: [415, 435, 609, 690],
  },
  zio_prep: {
    key: 'zio_prep',
    file: '/assets/zio/poses/zio_prep.png',
    label: 'FINISH TIME (PREP)',
    width: 39,
    height: 65,
    pivotX: 19,
    pivotY: 64,
    airborne: false,
    sourceBox: [710, 432, 896, 696],
    sourceBodyBox: [717, 440, 867, 691],
  },
  zio_time_break: {
    key: 'zio_time_break',
    file: '/assets/zio/poses/zio_time_break.png',
    label: 'TIME BREAK (KICK)',
    width: 68,
    height: 54,
    pivotX: 34,
    pivotY: 27,
    airborne: true,
    sourceBox: [964, 422, 1300, 696],
    sourceBodyBox: [970, 429, 1238, 637],
  },
};

export const ZIO_FINISHER_POSE_ASSETS: Record<ZioFinisherPoseKey, ZioPoseAsset> = {
  zio_finisher_01_activation: {
    key: 'zio_finisher_01_activation',
    file: '/assets/zio/finisher/zio_finisher_01_activation.png',
    label: '01 FINISH TIME ACTIVATION',
    width: 40,
    height: 64,
    pivotX: 19,
    pivotY: 63,
    airborne: false,
    sourceBox: [82, 95, 262, 356],
    sourceBodyBox: [98, 101, 252, 351],
  },
  zio_finisher_02_rotation: {
    key: 'zio_finisher_02_rotation',
    file: '/assets/zio/finisher/zio_finisher_02_rotation.png',
    label: '02 ZIKU-DRIVER ROTATION',
    width: 43,
    height: 64,
    pivotX: 21,
    pivotY: 63,
    airborne: false,
    sourceBox: [405, 96, 608, 356],
    sourceBodyBox: [422, 102, 588, 351],
  },
  zio_finisher_03_ready: {
    key: 'zio_finisher_03_ready',
    file: '/assets/zio/finisher/zio_finisher_03_ready.png',
    label: '03 TIME BREAK READY',
    width: 44,
    height: 57,
    pivotX: 21,
    pivotY: 56,
    airborne: false,
    sourceBox: [726, 122, 932, 356],
    sourceBodyBox: [751, 130, 924, 353],
  },
  zio_finisher_04_takeoff: {
    key: 'zio_finisher_04_takeoff',
    file: '/assets/zio/finisher/zio_finisher_04_takeoff.png',
    label: '04 TAKEOFF',
    width: 50,
    height: 61,
    pivotX: 25,
    pivotY: 31,
    airborne: true,
    sourceBox: [1032, 85, 1266, 356],
    sourceBodyBox: [1065, 91, 1260, 330],
  },
  zio_finisher_05_charge: {
    key: 'zio_finisher_05_charge',
    file: '/assets/zio/finisher/zio_finisher_05_charge.png',
    label: '05 TIME BREAK CHARGE',
    width: 52,
    height: 63,
    pivotX: 26,
    pivotY: 32,
    airborne: true,
    sourceBox: [74, 420, 290, 696],
    sourceBodyBox: [81, 427, 283, 671],
  },
  zio_finisher_06_execution: {
    key: 'zio_finisher_06_execution',
    file: '/assets/zio/finisher/zio_finisher_06_execution.png',
    label: '06 TIME BREAK EXECUTION',
    width: 65,
    height: 54,
    pivotX: 33,
    pivotY: 27,
    airborne: true,
    sourceBox: [322, 430, 658, 696],
    sourceBodyBox: [377, 437, 630, 645],
  },
  zio_finisher_07_impact: {
    key: 'zio_finisher_07_impact',
    file: '/assets/zio/finisher/zio_finisher_07_impact.png',
    label: '07 IMPACT',
    width: 49,
    height: 53,
    pivotX: 25,
    pivotY: 27,
    airborne: true,
    sourceBox: [692, 428, 1010, 696],
    sourceBodyBox: [701, 436, 890, 643],
  },
  zio_finisher_08_recovery: {
    key: 'zio_finisher_08_recovery',
    file: '/assets/zio/finisher/zio_finisher_08_recovery.png',
    label: '08 LANDING / RECOVERY',
    width: 44,
    height: 48,
    pivotX: 22,
    pivotY: 47,
    airborne: false,
    sourceBox: [1034, 496, 1272, 696],
    sourceBodyBox: [1081, 504, 1260, 693],
  },
};

export const ZIO_VFX_ASSETS: Record<ZioVfxKey, ZioVfxAsset> = {
  vfx_speed_lines: {
    key: 'vfx_speed_lines',
    file: '/assets/zio/vfx/vfx_speed_lines.png',
    label: 'Run Speed Lines',
    sourcePose: 'zio_run',
    width: 37,
    height: 37,
    anchorDx: -49,
    anchorDy: -55,
    category: 'COMBAT',
  },
  vfx_melee_impact: {
    key: 'vfx_melee_impact',
    file: '/assets/zio/vfx/vfx_melee_impact.png',
    label: 'Melee Fist Impact Starburst',
    sourcePose: 'zio_atk_melee',
    width: 21,
    height: 21,
    anchorDx: 26,
    anchorDy: -49,
    category: 'COMBAT',
  },
  vfx_sword_slash: {
    key: 'vfx_sword_slash',
    file: '/assets/zio/vfx/vfx_sword_slash.png',
    label: 'Zikan Girade Ken Slash Arc',
    sourcePose: 'zio_atk_sword',
    width: 31,
    height: 52,
    anchorDx: 7,
    anchorDy: -58,
    category: 'COMBAT',
  },
  vfx_gun_muzzle: {
    key: 'vfx_gun_muzzle',
    file: '/assets/zio/vfx/vfx_gun_muzzle.png',
    label: 'Zikan Girade Ju Muzzle Flash',
    sourcePose: 'zio_atk_gun',
    width: 9,
    height: 15,
    anchorDx: 36,
    anchorDy: -47,
    category: 'COMBAT',
  },
  vfx_gun_projectile: {
    key: 'vfx_gun_projectile',
    file: '/assets/zio/vfx/vfx_gun_projectile.png',
    label: 'Energy Bolt Projectile',
    sourcePose: 'zio_atk_gun',
    width: 13,
    height: 7,
    anchorDx: 46,
    anchorDy: -44,
    category: 'COMBAT',
  },
  vfx_hurt_spark: {
    key: 'vfx_hurt_spark',
    file: '/assets/zio/vfx/vfx_hurt_spark.png',
    label: 'Hurt Impact Spikes',
    sourcePose: 'zio_hurt',
    width: 9,
    height: 22,
    anchorDx: 9,
    anchorDy: -53,
    category: 'COMBAT',
  },
  vfx_driver_ring_prep: {
    key: 'vfx_driver_ring_prep',
    file: '/assets/zio/vfx/vfx_driver_ring_prep.png',
    label: 'Ziku-Driver Prep Clock Ring',
    sourcePose: 'zio_prep',
    width: 46,
    height: 19,
    anchorDx: -21,
    anchorDy: -38,
    category: 'DRIVER_AURA',
  },
  vfx_katakana_kick_single: {
    key: 'vfx_katakana_kick_single',
    file: '/assets/zio/vfx/vfx_katakana_kick_single.png',
    label: 'Katakana キック (Kick)',
    sourcePose: 'zio_time_break',
    width: 25,
    height: 14,
    anchorDx: 23,
    anchorDy: -14,
    category: 'CLOCK_KATAKANA',
  },
  vfx_clock_circle_large: {
    key: 'vfx_clock_circle_large',
    file: '/assets/zio/vfx/vfx_clock_circle_large.png',
    label: 'Time Break Clock Ring',
    sourcePose: 'zio_time_break',
    width: 52,
    height: 54,
    anchorDx: -28,
    anchorDy: -23,
    category: 'CLOCK_KATAKANA',
  },
  vfx_time_break_impact_sheet1: {
    key: 'vfx_time_break_impact_sheet1',
    file: '/assets/zio/vfx/vfx_time_break_impact_sheet1.png',
    label: 'Time Break Kick Starburst (Sheet 1)',
    sourcePose: 'zio_time_break',
    width: 37,
    height: 35,
    anchorDx: 7,
    anchorDy: 3,
    category: 'IMPACT_DUST',
  },
  vfx_wrist_spark: {
    key: 'vfx_wrist_spark',
    file: '/assets/zio/vfx/vfx_wrist_spark.png',
    label: 'Ridewatch Activation Spark',
    sourcePose: 'zio_finisher_01_activation',
    width: 13,
    height: 7,
    anchorDx: -10,
    anchorDy: -32,
    category: 'DRIVER_AURA',
  },
  vfx_driver_spin_arcs: {
    key: 'vfx_driver_spin_arcs',
    file: '/assets/zio/vfx/vfx_driver_spin_arcs.png',
    label: 'Ziku-Driver Spin Arcs',
    sourcePose: 'zio_finisher_02_rotation',
    width: 48,
    height: 12,
    anchorDx: -23,
    anchorDy: -32,
    category: 'DRIVER_AURA',
  },
  vfx_ready_aura: {
    key: 'vfx_ready_aura',
    file: '/assets/zio/vfx/vfx_ready_aura.png',
    label: 'Time Break Charging Aura',
    sourcePose: 'zio_finisher_03_ready',
    width: 51,
    height: 32,
    anchorDx: -25,
    anchorDy: -32,
    category: 'DRIVER_AURA',
  },
  vfx_takeoff_streaks: {
    key: 'vfx_takeoff_streaks',
    file: '/assets/zio/vfx/vfx_takeoff_streaks.png',
    label: 'Takeoff Launch Streaks',
    sourcePose: 'zio_finisher_04_takeoff',
    width: 27,
    height: 17,
    anchorDx: -32,
    anchorDy: 15,
    category: 'DRIVER_AURA',
  },
  vfx_charge_trail: {
    key: 'vfx_charge_trail',
    file: '/assets/zio/vfx/vfx_charge_trail.png',
    label: 'Airborne Energy Trail',
    sourcePose: 'zio_finisher_05_charge',
    width: 21,
    height: 33,
    anchorDx: -25,
    anchorDy: -17,
    category: 'DRIVER_AURA',
  },
  vfx_katakana_kick_upper: {
    key: 'vfx_katakana_kick_upper',
    file: '/assets/zio/vfx/vfx_katakana_kick_upper.png',
    label: 'Katakana キック (Upper Right)',
    sourcePose: 'zio_finisher_06_execution',
    width: 30,
    height: 36,
    anchorDx: 7,
    anchorDy: -25,
    category: 'CLOCK_KATAKANA',
  },
  vfx_katakana_kick_lower: {
    key: 'vfx_katakana_kick_lower',
    file: '/assets/zio/vfx/vfx_katakana_kick_lower.png',
    label: 'Katakana キック (Lower Left)',
    sourcePose: 'zio_finisher_06_execution',
    width: 37,
    height: 36,
    anchorDx: -46,
    anchorDy: -1,
    category: 'CLOCK_KATAKANA',
  },
  vfx_kick_flare_exec: {
    key: 'vfx_kick_flare_exec',
    file: '/assets/zio/vfx/vfx_kick_flare_exec.png',
    label: 'Flying Kick Energy Flare',
    sourcePose: 'zio_finisher_06_execution',
    width: 29,
    height: 24,
    anchorDx: 4,
    anchorDy: 6,
    category: 'IMPACT_DUST',
  },
  vfx_katakana_kick_impact: {
    key: 'vfx_katakana_kick_impact',
    file: '/assets/zio/vfx/vfx_katakana_kick_impact.png',
    label: 'Katakana キック (Impact)',
    sourcePose: 'zio_finisher_07_impact',
    width: 25,
    height: 12,
    anchorDx: 25,
    anchorDy: -12,
    category: 'CLOCK_KATAKANA',
  },
  vfx_katakana_kiku_impact: {
    key: 'vfx_katakana_kiku_impact',
    file: '/assets/zio/vfx/vfx_katakana_kiku_impact.png',
    label: 'Katakana キク (Impact)',
    sourcePose: 'zio_finisher_07_impact',
    width: 18,
    height: 16,
    anchorDx: 6,
    anchorDy: 22,
    category: 'CLOCK_KATAKANA',
  },
  vfx_shockwave_ring: {
    key: 'vfx_shockwave_ring',
    file: '/assets/zio/vfx/vfx_shockwave_ring.png',
    label: 'Temporal Shockwave Ring',
    sourcePose: 'zio_finisher_07_impact',
    width: 31,
    height: 28,
    anchorDx: -22,
    anchorDy: 4,
    category: 'CLOCK_KATAKANA',
  },
  vfx_impact_starburst: {
    key: 'vfx_impact_starburst',
    file: '/assets/zio/vfx/vfx_impact_starburst.png',
    label: 'Time Break Impact Starburst',
    sourcePose: 'zio_finisher_07_impact',
    width: 39,
    height: 26,
    anchorDx: 13,
    anchorDy: 0,
    category: 'IMPACT_DUST',
  },
  vfx_landing_dust: {
    key: 'vfx_landing_dust',
    file: '/assets/zio/vfx/vfx_landing_dust.png',
    label: 'Landing Dust Puff',
    sourcePose: 'zio_finisher_08_recovery',
    width: 13,
    height: 17,
    anchorDx: -33,
    anchorDy: -17,
    category: 'IMPACT_DUST',
  },
};

export interface ZioVfxLayerRef {
  key: ZioVfxKey;
  z: 'behind' | 'front';
  /** Optional extra offset in native px relative to manifest anchorDx/anchorDy */
  dx?: number;
  dy?: number;
  opacity?: number;
}

export interface ZioTimeBreakStage {
  id: string;
  stageCode: string;
  title: string;
  subtitle: string;
  pose: ZioFinisherPoseKey;
  durationMs: number;
  hitStopMs?: number;
  shake?: boolean;
  cue?: 'sparkle' | 'hit' | 'ultimate';
  /** Horizontal offset in vw relative to arena center */
  offsetXvw: number;
  /** Vertical offset in px relative to grounded baseline */
  offsetYpx: number;
  /** Independent VFX layers composited over/under the clean body sprite */
  vfx: ZioVfxLayerRef[];
}

export const ZIO_TIME_BREAK_SEQUENCE: ZioTimeBreakStage[] = [
  {
    id: 'zio-tb-01',
    stageCode: '01',
    title: '01 · FINISH TIME',
    subtitle: 'RIDEWATCH ACTIVATION',
    pose: 'zio_finisher_01_activation',
    durationMs: 360,
    cue: 'ultimate',
    offsetXvw: -19,
    offsetYpx: 0,
    vfx: [{ key: 'vfx_wrist_spark', z: 'front' }],
  },
  {
    id: 'zio-tb-02',
    stageCode: '02',
    title: '02 · ZIKU-DRIVER',
    subtitle: '360° ROTATION',
    pose: 'zio_finisher_02_rotation',
    durationMs: 420,
    cue: 'sparkle',
    offsetXvw: -18,
    offsetYpx: 0,
    vfx: [{ key: 'vfx_driver_spin_arcs', z: 'front' }],
  },
  {
    id: 'zio-tb-03',
    stageCode: '03',
    title: '03 · TIME BREAK READY',
    subtitle: 'HOLD & COIL',
    pose: 'zio_finisher_03_ready',
    durationMs: 360,
    offsetXvw: -16,
    offsetYpx: 0,
    vfx: [{ key: 'vfx_ready_aura', z: 'behind' }],
  },
  {
    id: 'zio-tb-04',
    stageCode: '04',
    title: '04 · TAKEOFF',
    subtitle: 'LAUNCH ASCENT',
    pose: 'zio_finisher_04_takeoff',
    durationMs: 280,
    cue: 'sparkle',
    offsetXvw: -10,
    offsetYpx: -62,
    vfx: [
      { key: 'vfx_takeoff_streaks', z: 'behind' },
      { key: 'vfx_clock_circle_large', z: 'behind', dx: 0, dy: 0, opacity: 0.72 },
    ],
  },
  {
    id: 'zio-tb-05',
    stageCode: '05',
    title: '05 · TIME BREAK CHARGE',
    subtitle: 'CLOCK RESONANCE',
    pose: 'zio_finisher_05_charge',
    durationMs: 290,
    offsetXvw: -2,
    offsetYpx: -84,
    vfx: [
      { key: 'vfx_charge_trail', z: 'behind' },
      { key: 'vfx_clock_circle_large', z: 'behind', opacity: 0.88 },
    ],
  },
  {
    id: 'zio-tb-06',
    stageCode: '06',
    title: '06 · TIME BREAK',
    subtitle: 'FLYING RIDER KICK!',
    pose: 'zio_finisher_06_execution',
    durationMs: 340,
    cue: 'hit',
    offsetXvw: 7,
    offsetYpx: -50,
    vfx: [
      { key: 'vfx_clock_circle_large', z: 'behind', dx: -4, dy: -2, opacity: 0.82 },
      { key: 'vfx_katakana_kick_upper', z: 'front' },
      { key: 'vfx_katakana_kick_lower', z: 'front' },
      { key: 'vfx_kick_flare_exec', z: 'front' },
    ],
  },
  {
    id: 'zio-tb-07',
    stageCode: '07',
    title: '07 · IMPACT',
    subtitle: 'TEMPORAL BURST!',
    pose: 'zio_finisher_07_impact',
    durationMs: 420,
    hitStopMs: 140,
    shake: true,
    cue: 'ultimate',
    offsetXvw: 11,
    offsetYpx: -42,
    vfx: [
      { key: 'vfx_shockwave_ring', z: 'behind' },
      { key: 'vfx_impact_starburst', z: 'front' },
      { key: 'vfx_katakana_kick_impact', z: 'front' },
      { key: 'vfx_katakana_kiku_impact', z: 'front' },
    ],
  },
  {
    id: 'zio-tb-08',
    stageCode: '08',
    title: '08 · RECOVERY',
    subtitle: 'TIME BREAK LANDING',
    pose: 'zio_finisher_08_recovery',
    durationMs: 480,
    offsetXvw: -11,
    offsetYpx: 0,
    vfx: [{ key: 'vfx_landing_dust', z: 'behind' }],
  },
];

export const ZIO_BASE_POSE_PAIRED_VFX: Record<ZioBasePoseKey, ZioVfxKey[]> = {
  zio_idle: [],
  zio_run: ['vfx_speed_lines'],
  zio_atk_melee: ['vfx_melee_impact'],
  zio_atk_sword: ['vfx_sword_slash'],
  zio_atk_gun: ['vfx_gun_muzzle', 'vfx_gun_projectile'],
  zio_hurt: ['vfx_hurt_spark'],
  zio_prep: ['vfx_driver_ring_prep'],
  zio_time_break: ['vfx_clock_circle_large', 'vfx_katakana_kick_single', 'vfx_time_break_impact_sheet1'],
};

export const ZIO_BASE_POSE_LIST: ZioPoseAsset[] = Object.values(ZIO_BASE_POSE_ASSETS);
export const ZIO_FINISHER_POSE_LIST: ZioPoseAsset[] = Object.values(ZIO_FINISHER_POSE_ASSETS);
export const ZIO_VFX_LIST: ZioVfxAsset[] = Object.values(ZIO_VFX_ASSETS);
