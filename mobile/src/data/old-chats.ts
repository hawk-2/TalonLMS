import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'talon.chat.v1:';

/** Deletes the chats that versions with Smart Chat saved on this phone. */
export async function clearOldChats(): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  } catch {
    // Storage that can't be read has nothing to clear.
  }
}
