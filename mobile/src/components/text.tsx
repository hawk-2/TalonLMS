import { Text as NativeText, type TextProps } from 'react-native';

import { fonts, type Colors } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

const variants = {
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 36 },
  heading: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24 },
  item: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  subtitle: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  meta: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
};

type Props = TextProps & {
  variant?: keyof typeof variants;
  color?: keyof Colors;
};

export function Text({ variant = 'body', color = 'text', style, ...rest }: Props) {
  const colors = useColors();
  return <NativeText {...rest} style={[variants[variant], { color: colors[color] }, style]} />;
}
