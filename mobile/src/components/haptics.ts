import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

type Kind = 'tap' | 'thud' | 'tick' | 'success';

// A phone can run this code on a build made before haptics were added. Importing the package there
// ends the app even inside a try, because the module loader reports the error as fatal first. So ask
// for the native part before importing.
const supported = Platform.OS !== 'web' && requireOptionalNativeModule('ExpoHaptics') !== null;

async function play(kind: Kind): Promise<void> {
  if (!supported) return;
  try {
    const haptics = await import('expo-haptics');
    if (kind === 'tap') await haptics.impactAsync(haptics.ImpactFeedbackStyle.Light);
    else if (kind === 'thud') await haptics.impactAsync(haptics.ImpactFeedbackStyle.Heavy);
    else if (kind === 'tick') await haptics.selectionAsync();
    else await haptics.notificationAsync(haptics.NotificationFeedbackType.Success);
  } catch {
    // No native haptics on this device. Nothing to do.
  }
}

export function tap() {
  void play('tap');
}

export function thud() {
  void play('thud');
}

export function tick() {
  void play('tick');
}

export function success() {
  void play('success');
}
