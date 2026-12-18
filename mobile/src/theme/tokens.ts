// One dark theme at every hour, from docs/redesign/plan.md. The sky changes; panels and text don't.
const night = {
  background: '#0b1428',
  surface: '#121d38',
  raised: '#1a2848',
  divider: '#2a3960',
  text: '#f5efe3',
  textMuted: '#aebad4',
  primary: '#f2bd6b',
  onPrimary: '#1a1830',
  primaryPressed: '#d9a253',
  selected: '#1a2848',
  onSelected: '#f5efe3',
  ember: '#f08a5d',
  error: '#f08a5d',
  outline: '#4f669c',
};

// Both schemes hold the same values so current screens keep compiling.
export const palette = { light: night, dark: night };

export type Colors = typeof palette.light;

export const feather = ['#4fb9b3', '#ee8a3c', '#5b7df0', '#b5e0ea', '#d9688a', '#8fb35c'];

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
export const radius = { card: 20, control: 16 };

export const fonts = {
  display: 'KronaOne_400Regular',
  body: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
};
