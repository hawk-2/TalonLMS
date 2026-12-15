// Sample conversation from the Talon design. No model is connected.
import type { ReplyKind } from './intelligence.ts';

export type Message = { id: number; question: string; reply: ReplyKind };

export const SAMPLE_QUESTIONS = [
  'How should I explain uncertainty in my energy transfer lab?',
  'Can you give me the teacher’s answer key?',
  'What does the rubric say about uncertainty?',
];

export const openingMessages: Message[] = [
  { id: 1, question: SAMPLE_QUESTIONS[0], reply: 'study' },
];

type Block = { text: string; strong?: boolean };

export const REPLIES: Record<ReplyKind, Block[]> = {
  study: [
    { text: 'Uncertainty describes how precisely your measurements are known.' },
    { text: '1. Identify uncertainty', strong: true },
    { text: 'State instrument resolution or variation across trials.' },
    { text: '2. Connect it to the graph', strong: true },
    { text: 'Explain how uncertainty affects the trend.' },
    { text: '3. Qualify your conclusion', strong: true },
    { text: 'Explain what the evidence supports and its limits.' },
    { text: '[1] Lab report: energy transfer. Talon native LMS, instructions.' },
  ],
  restricted: [
    {
      text: 'I can help you understand the lab, but I can’t access private teacher materials or provide a restricted answer key.',
    },
    { text: 'We can practice interpreting a graph using your available materials.' },
  ],
  unavailable: [
    { text: 'I don’t have access to the rubric in this conversation.', strong: true },
    {
      text: 'I can explain uncertainty in general, but cannot verify your teacher’s specific grading requirements.',
    },
  ],
  unknown: [
    {
      text: 'No AI is connected in this demo, so I can only answer the sample questions about the energy transfer lab.',
    },
  ],
};

/** Kept for the web and desktop clients that still list these. */
export const OTHER_CONVERSATIONS = [
  { title: 'Quadratic functions', course: 'Algebra II' },
  { title: 'History source analysis', course: 'World History' },
];

/** The design's conversation names, by class. */
export const CONVERSATION_TITLES: Record<string, string> = {
  Physics: 'Energy transfer lab',
  'Algebra II': 'Quadratic functions',
  'World History': 'History source analysis',
};
