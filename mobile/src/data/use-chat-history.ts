import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import {
  newChatId,
  savedContext,
  toMessages,
  toTurns,
  type Conversation,
} from './chat-history';
import { chatHistoryKey, loadChatHistory, removeChat, saveChat } from './chat-history-storage';
import { initialContext, type ChatContext } from './chat-context';
import type { LiveMessage } from './chat-live';
import { getDeviceId } from './secure';
import { useStore } from './store';

/** The one live conversation in the store. Saved chats are copied into and out of it. */
export const LIVE_THREAD = 'all';

// Which saved chat is open lives here and not in a screen, so leaving the Chat tab keeps it.
let activeId: string | undefined;
let restoredFor: string | undefined;
const listeners = new Set<() => void>();
const setActive = (id: string | undefined) => {
  activeId = id;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/**
 * Saved chats for the signed-in student on this phone. `restore` opens the newest chat once per
 * app start, the way the website does.
 */
export function useChatHistory({ restore = false }: { restore?: boolean } = {}) {
  const { account, liveChats, updateLiveChat, setChatContext } = useStore();
  const instance = account.blackbaud?.instance;
  const [saved, setSaved] = useState<{ key: string; chats: Conversation[] }>();
  const openId = useSyncExternalStore(subscribe, () => activeId);
  const messages = liveChats[LIVE_THREAD];
  const empty = !messages || messages.length === 0;
  const waiting = !!messages?.some((m) => !m.answer && !m.error);

  const resolveKey = useCallback(async () => chatHistoryKey(await getDeviceId(), instance), [instance]);

  useEffect(() => {
    let current = true;
    void (async () => {
      const key = await resolveKey();
      const chats = await loadChatHistory(key);
      if (current) setSaved({ key, chats });
    })();
    return () => {
      current = false;
    };
  }, [resolveKey]);

  const show = useCallback(
    (chat?: Conversation) => {
      setActive(chat?.id);
      updateLiveChat(LIVE_THREAD, () => (chat ? toMessages(chat.turns) : []));
      setChatContext({ ...initialContext, ...chat?.context, pins: [] });
    },
    [updateLiveChat, setChatContext],
  );

  const newest = saved?.chats[0];
  const key = saved?.key;
  useEffect(() => {
    if (!restore || !key || restoredFor === key) return;
    restoredFor = key;
    if (empty && newest) show(newest);
  }, [restore, key, empty, newest, show]);

  /** The id to save the next turn under: the open chat, or a new one when the thread is empty. */
  const chatIdFor = (current: LiveMessage[]) => {
    if (current.length === 0 || !activeId) setActive(newChatId());
    return activeId as string;
  };

  /** Saves the chat. Resolves false when the phone's storage refuses it. */
  const save = async (id: string, turns: LiveMessage[], context: ChatContext) => {
    if (turns.length === 0) return true;
    try {
      const key = await resolveKey();
      const chats = await saveChat(key, {
        id,
        updatedAt: Date.now(),
        turns: toTurns(turns),
        context: savedContext(context),
      });
      setSaved({ key, chats });
      return true;
    } catch {
      return false;
    }
  };

  const remove = async (id: string) => {
    const key = await resolveKey();
    setSaved({ key, chats: await removeChat(key, id) });
    if (id === activeId) show(undefined);
  };

  return {
    /** Saved chats, newest first. Empty until they have loaded. */
    chats: saved?.chats ?? [],
    openId,
    /** A reply is still on its way, so the thread can't be swapped yet. */
    waiting,
    /** The open chat has turns. */
    started: !empty,
    chatIdFor,
    save,
    open: (chat: Conversation) => show(chat),
    startNew: () => show(undefined),
    remove,
  };
}
