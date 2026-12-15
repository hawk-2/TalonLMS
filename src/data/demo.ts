// Demo records copied from the Talon design. No account is connected.
import type { Announcement, Assignment, Proposal, StudyBlock } from './types.ts';

export const DEMO_TODAY = '2026-12-14';

export const assignments: Assignment[] = [
  {
    id: 'lab-report',
    title: 'Lab report: energy transfer',
    course: 'Physics',
    source: 'Talon native LMS',
    status: 'open',
    points: 100,
    resources: ['Energy transfer lab rubric.pdf'],
    due: { date: '2026-12-14', time: '23:59' },
    instructions:
      'Summarize your experiment, include a results table and graph, and explain how the data supports your conclusion.',
  },
  {
    id: 'problem-set-6',
    title: 'Chapter 6 problem set',
    course: 'Algebra II',
    source: 'Blackbaud',
    status: 'open',
    due: { date: '2026-12-14', time: '23:59' },
  },
  {
    id: 'source-analysis',
    title: 'Primary source analysis',
    course: 'World History',
    source: 'Google Classroom',
    status: 'open',
    due: { date: '2026-12-15' },
  },
  {
    id: 'act-ii',
    title: 'Read and annotate Act II',
    course: 'English',
    source: 'Blackbaud',
    status: 'open',
    due: { date: '2026-12-16' },
  },
  {
    id: 'project-outline',
    title: 'Semester project outline',
    course: 'World History',
    source: 'Google Classroom',
    status: 'open',
    due: { date: '2026-12-18' },
  },
  {
    id: 'vectors',
    title: 'Vectors practice',
    course: 'Physics',
    source: 'Google Classroom',
    status: 'returned',
  },
];

export const announcements: Announcement[] = [
  {
    id: 'physics-units',
    course: 'Physics',
    postedAt: '2026-12-14T08:00:00',
    text: 'Remember to include units in your graph. Review the rubric before submitting.',
  },
  {
    id: 'history-deadline',
    course: 'World History',
    postedAt: '2026-12-13T15:00:00',
    text: 'Check the original LMS for the source analysis deadline time.',
  },
];

export const initialBlocks: StudyBlock[] = [
  { id: 'block-lab', assignmentId: 'lab-report', date: '2026-12-14', start: '16:00', end: '16:45' },
  {
    id: 'block-history',
    title: 'History reading',
    date: '2026-12-15',
    start: '16:00',
    end: '16:30',
  },
  {
    id: 'block-outline',
    assignmentId: 'project-outline',
    date: '2026-12-17',
    start: '17:00',
    end: '17:45',
  },
];

/** Slots the design suggests. */
export const proposals: Proposal[] = [
  { assignmentId: 'lab-report', date: '2026-12-14', start: '16:00', note: 'Due tonight.' },
  {
    assignmentId: 'problem-set-6',
    date: '2026-12-14',
    start: '17:00',
    note: 'Due tonight. Check your answers.',
  },
  {
    assignmentId: 'source-analysis',
    date: '2026-12-15',
    start: '16:45',
    note: 'Due tomorrow. Verify the deadline time.',
  },
];

/** Sample effort estimates in minutes. Nothing here was produced by a model. */
export const defaultEstimates: Record<string, number> = {
  'lab-report': 45,
  'problem-set-6': 45,
  'source-analysis': 40,
};
