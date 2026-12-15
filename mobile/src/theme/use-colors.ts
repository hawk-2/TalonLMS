import { useColorScheme } from 'react-native';

import { palette } from './tokens';

export function useColors() {
  return useColorScheme() === 'dark' ? palette.dark : palette.light;
}
