import AsyncStorage from '@react-native-async-storage/async-storage';

import { deleteChat, parseChatHistory, upsertChat, type Conversation } from './chat-history';

const PREFIX = 'talon.chat.v1:';

/**
 * Where one student's saved chats live: this phone, plus the school sign-in when there is one.
 * The key is JSON, like the website's, so no part of it can run into another.
 */
export const chatHistoryKey = (deviceId: string, instance?: string) =>
  `${PREFIX}${JSON.stringify([deviceId, instance ?? ''])}`;

export async function loadChatHistory(key: string): Promise<Conversation[]> {
  try {
    return parseChatHistory(await AsyncStorage.getItem(key));
  } catch {
    return [];
  }
}

// Saves and deletes run one at a time, so two finishing at once can't write over each other.
let queue: Promise<unknown> = Promise.resolve();
function change(key: string, edit: (chats: Conversation[]) => Conversation[]): Promise<Conversation[]> {
  const run = queue.then(async () => {
    const next = edit(await loadChatHistory(key));
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  });
  queue = run.catch(() => {});
  return run;
}

/** Saves the chat. Rejects when the phone's storage refuses it. */
export const saveChat = (key: string, chat: Conversation) => change(key, (chats) => upsertChat(chats, chat));

export const removeChat = (key: string, id: string) => change(key, (chats) => deleteChat(chats, id));

/** Removes every saved chat for every student on this phone. Call it when signing out. */
export async function clearChatHistory(): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  } catch {
    // Storage that can't be read has nothing to clear.
  }
}
