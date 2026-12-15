// Values come from Alula's tokens (hawk-2/alula, packages/tokens), which the Talon design uses.
export const palette = {
  light: {
    background: '#f5f6fa',
    surface: '#ffffff',
    divider: '#d9dce5',
    text: '#141519',
    textMuted: '#292c37',
    primary: '#344b80',
    onPrimary: '#ffffff',
    primaryPressed: '#283a67',
    selected: '#e0e7ff',
    onSelected: '#19274a',
    error: '#79353e',
    outline: '#777b89',
  },
  dark: {
    background: '#141519',
    surface: '#1b1e26',
    divider: '#292c37',
    text: '#ededf5',
    textMuted: '#ededf5',
    primary: '#b0c2f8',
    onPrimary: '#19274a',
    primaryPressed: '#94a8e2',
    selected: '#19274a',
    onSelected: '#e0e7ff',
    error: '#f2a8af',
    outline: '#777b89',
  },
};

export type Colors = typeof palette.light;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { card: 8, control: 12 };

export const fonts = {
  display: 'Manrope_700Bold',
  body: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  bold: 'Inter_700Bold',
};
