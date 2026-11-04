// Design-system tokens for shft — single source of truth.
// All component code must import from here; never hard-code colours or sizes.

export const Colors = {
  // Canvas & surfaces
  black: '#000000',
  surface1: '#1C1C1E',
  surface2: '#2C2C2E',
  surface3: '#3A3A3C',

  // Text
  textPrimary: '#FFFFFF',
  textSecondary: '#8E8E93',
  textTertiary: '#636366',

  // Accent — today / live only
  amber: '#FF9F0A',

  // Semantic
  red: '#FF3B30',    // recording, destructive
  green: '#30D158',  // switch on

  // Separator / hairline
  separator: 'rgba(255,255,255,0.08)',
  hairline: 'rgba(255,255,255,0.15)',
} as const;

export const Typography = {
  largeTitle: { fontSize: 34, fontWeight: '700' as const, letterSpacing: -0.4 },
  title:      { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.3 },
  title2:     { fontSize: 22, fontWeight: '600' as const, letterSpacing: -0.2 },
  headline:   { fontSize: 17, fontWeight: '600' as const, letterSpacing: 0 },
  body:       { fontSize: 17, fontWeight: '400' as const, letterSpacing: 0 },
  subhead:    { fontSize: 15, fontWeight: '400' as const, letterSpacing: 0 },
  footnote:   { fontSize: 13, fontWeight: '400' as const, letterSpacing: 0 },
  caption:    { fontSize: 12, fontWeight: '400' as const, letterSpacing: 0 },
  tabular:    { fontVariant: ['tabular-nums'] as const },
} as const;

export const Spacing = {
  // 8-pt grid
  xs:  4,
  s:   8,
  m:   12,
  l:   16,
  xl:  20,  // screen margin
  xxl: 24,
  xxxl: 32,
} as const;

export const Radii = {
  button: 12,
  card:   20,
  sheet:  28,
  pill:   100,
} as const;

export const Motion = {
  fast:   200,
  normal: 300,
  slow:   450,
} as const;

export const HitSlop = { top: 10, bottom: 10, left: 10, right: 10 } as const;

export const ZIndex = {
  tabBar:  10,
  sheet:   20,
  toast:   30,
} as const;

