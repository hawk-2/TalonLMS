import type { ChatContext } from "../../mobile/src/data/chat-context";
import type { SourceRef } from "../../mobile/src/data/chat-live";

export type Turn = { question: string; answer?: string; blocks?: unknown[]; sources?: SourceRef[]; error?: string };
export type Conversation = { id: string; updatedAt: number; turns: Turn[]; context?: Pick<ChatContext, "all" | "courses"> };

export function chatTitle(chat: Conversation) {
  return chat.turns[0]?.question.slice(0, 72) || "New chat";
}

export function loadChatHistory(key: string): Conversation[] {
  const data: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
  if (!Array.isArray(data)) return [];
  return data.flatMap((chat): Conversation[] => {
    if (!chat || typeof chat.id !== "string" || !Number.isFinite(chat.updatedAt) || !Array.isArray(chat.turns)) return [];
    const turns = chat.turns.flatMap((turn: Turn): Turn[] => {
      if (!turn || typeof turn.question !== "string" || !turn.question.trim()) return [];
      const answer = typeof turn.answer === "string" ? turn.answer : undefined;
      return [{
        question: turn.question,
        answer,
        blocks: Array.isArray(turn.blocks) ? turn.blocks : undefined,
        sources: Array.isArray(turn.sources) ? turn.sources.filter((source) =>
          source && typeof source.id === "string" && typeof source.title === "string" && typeof source.course === "string" &&
          (source.ref === undefined || typeof source.ref === "string")) : undefined,
        error: !answer ? typeof turn.error === "string" ? turn.error : "This reply was interrupted." : undefined,
      }];
    });
    const context = {
      all: chat.context?.all === true,
      courses: Array.isArray(chat.context?.courses)
        ? chat.context.courses.filter((course: unknown) => typeof course === "string")
        : [],
    };
    return turns.length ? [{ id: chat.id, updatedAt: chat.updatedAt, turns, context }] : [];
  }).sort((a, b) => b.updatedAt - a.updatedAt);
}
