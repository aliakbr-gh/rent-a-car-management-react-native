export const colors = {
  background: '#F2F5F9',
  surface: '#FFFFFF',
  text: '#14202E',
  muted: '#566476',
  border: '#D8E0E9',
  primary: '#0F4C81',
  primarySoft: '#E3EDF7',
  accent: '#D97706',
  success: '#1B6E3C',
  successSoft: '#E2F2E8',
  danger: '#B3261E',
  dangerSoft: '#FBE9E7',
  warning: '#8A5300',
  warningSoft: '#FFF1D9',
  onPrimary: '#FFFFFF',
  scrim: 'rgba(13, 24, 38, 0.45)',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;
export const radius = { s: 8, m: 12, l: 16 } as const;
/** Smallest comfortable touch target. */
export const TOUCH = 48;

/** Registered in MainApplication.kt from assets/fonts/UrduNastaliq.ttf. */
export const URDU_FONT = 'UrduNastaliq';
/** Noori Nastaleeq draws small for its size. Use about 0.9 with Noto Nastaliq Urdu. */
export const URDU_SCALE = 1.3;
