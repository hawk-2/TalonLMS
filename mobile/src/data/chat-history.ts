import { readBlocks, type Block } from './blocks.ts';
import type { ChatContext } from './chat-context.ts';
import type { LiveMessage, SourceRef } from './chat-live.ts';

/** One question and its reply as saved. A turn with neither an answer nor an error was cut off. */
export type Turn = {
  question: string;
  answer?: string;
  blocks?: Block[];
  sources?: SourceRef[];
  error?: string;
};

/** Which classes the chat read. Pinned items are not kept. */
export type SavedContext = Pick<ChatContext, 'all' | 'courses'>;

export type Conversation = { id: string; updatedAt: number; turns: Turn[]; context?: SavedContext };

export const MAX_CHATS = 30;
export const MAX_TURNS = 50;
export const TITLE_LENGTH = 72;
export const INTERRUPTED = 'This reply was interrupted.';

export const chatTitle = (chat: Conversation) =>
  chat.turns[0]?.question.slice(0, TITLE_LENGTH) || 'New chat';

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => !!value && typeof value === 'object';

/** Widgets saved with a reply. Assignment cards keep the assignment they open. */
function readSavedBlocks(value: unknown): Block[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const blocks = value.flatMap((raw): Block[] => {
    const [block] = readBlocks([raw]);
    // A proposed progress change is never saved: it only makes sense while it is being reviewed.
    if (!block || block.type === 'progress-change') return [];
    if (block.type === 'assignments' && isObject(raw) && Array.isArray(raw.items)) {
      const refs = new Map<string, string>();
      for (const item of raw.items) {
        if (isObject(item) && typeof item.id === 'string' && typeof item.ref === 'string') refs.set(item.id, item.ref);
      }
      return [{ ...block, items: block.items.map((item) => ({ ...item, ref: refs.get(item.id) })) }];
    }
    return [block];
  });
  return blocks.length ? blocks : undefined;
}

function readSources(value: unknown): SourceRef[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((source): SourceRef[] =>
    isObject(source) &&
    typeof source.id === 'string' &&
    typeof source.title === 'string' &&
    typeof source.course === 'string' &&
    (source.ref === undefined || typeof source.ref === 'string')
      ? [{ id: source.id, title: source.title, course: source.course, ref: source.ref }]
      : [],
  );
}

function readTurn(value: unknown): Turn[] {
  if (!isObject(value) || typeof value.question !== 'string' || !value.question.trim()) return [];
  const answer = typeof value.answer === 'string' && value.answer ? value.answer : undefined;
  return [
    {
      question: value.question,
      answer,
      blocks: readSavedBlocks(value.blocks),
      sources: readSources(value.sources),
      error: answer ? undefined : typeof value.error === 'string' && value.error ? value.error : INTERRUPTED,
    },
  ];
}

const newestFirst = (a: Conversation, b: Conversation) => b.updatedAt - a.updatedAt;

/** The newest chats, each trimmed to its latest turns. */
function capped(chats: Conversation[]): Conversation[] {
  return chats
    .slice(0, MAX_CHATS)
    .map((chat) => (chat.turns.length > MAX_TURNS ? { ...chat, turns: chat.turns.slice(-MAX_TURNS) } : chat));
}

/** Reads what was saved. Bad entries are dropped; a bad file gives an empty list. */
export function parseChatHistory(text: string | null | undefined): Conversation[] {
  let data: unknown;
  try {
    data = JSON.parse(text ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const chats = data
    .flatMap((chat): Conversation[] => {
      if (
        !isObject(chat) ||
        typeof chat.id !== 'string' ||
        !chat.id ||
        typeof chat.updatedAt !== 'number' ||
        !Number.isFinite(chat.updatedAt) ||
        !Array.isArray(chat.turns)
      ) {
        return [];
      }
      const turns = chat.turns.flatMap(readTurn);
      const context = isObject(chat.context) ? chat.context : {};
      return turns.length
        ? [
            {
              id: chat.id,
              updatedAt: chat.updatedAt,
              turns,
              context: {
                all: context.all === true,
                courses: Array.isArray(context.courses)
                  ? context.courses.filter((course): course is string => typeof course === 'string')
                  : [],
              },
            },
          ]
        : [];
    })
    .sort(newestFirst)
    // Two entries with one id are the same chat; the newest wins.
    .filter((chat) => !seen.has(chat.id) && !!seen.add(chat.id));
  return capped(chats);
}

/** Adds the chat, or replaces the saved one with its id. Newest first, within the caps. */
export function upsertChat(chats: Conversation[], chat: Conversation): Conversation[] {
  return capped([chat, ...chats.filter((saved) => saved.id !== chat.id)].sort(newestFirst));
}

export const deleteChat = (chats: Conversation[], id: string): Conversation[] =>
  chats.filter((chat) => chat.id !== id);

export const savedContext = ({ all, courses }: ChatContext): SavedContext => ({ all, courses: [...courses] });

/** The chat as the thread shows it. */
export const toMessages = (turns: Turn[]): LiveMessage[] =>
  turns.map((turn, index) => ({
    id: index + 1,
    question: turn.question,
    answer: turn.answer,
    blocks: turn.blocks,
    sources: turn.sources ?? [],
    error: turn.error,
  }));

/** The thread as it is saved. */
export const toTurns = (messages: LiveMessage[]): Turn[] =>
  messages.map((message) => ({
    question: message.question,
    answer: message.answer,
    blocks: message.blocks,
    sources: message.sources,
    error: message.error,
  }));

export function newChatId(now = Date.now(), random = Math.random) {
  return `${now.toString(36)}-${Math.floor(random() * 36 ** 6).toString(36).padStart(6, '0')}`;
}
