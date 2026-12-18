import { Text as NativeText, type TextProps } from 'react-native';

import { fonts, palette, type Colors } from '@/theme/tokens';

// Display type is Krona One: wide, so it may grow less with large text.
const variants = {
  clock: { fontFamily: fonts.display, fontSize: 56, lineHeight: 64, grows: 1.3 },
  hero: { fontFamily: fonts.display, fontSize: 34, lineHeight: 42, grows: 1.3 },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 34, grows: 1.3 },
  heading: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, grows: 1.6 },
  item: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, grows: 1.6 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, grows: 1.6 },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, grows: 1.6 },
  subtitle: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, grows: 1.6 },
  meta: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, grows: 1.6 },
};

type Variant = keyof typeof variants;
type Props = TextProps & {
  variant?: Variant;
  color?: keyof Colors;
};

export function Text({ variant = 'body', color = 'text', style, maxFontSizeMultiplier, ...rest }: Props) {
  const { grows, ...type } = variants[variant];
  return (
    <NativeText
      {...rest}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? grows}
      style={[type, { color: palette.dark[color] }, style]}
    />
  );
}
