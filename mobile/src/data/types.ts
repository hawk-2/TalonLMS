export type Source = 'Google Classroom' | 'Blackbaud' | 'Talon native LMS';

export type Due = {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Local 24-hour time, HH:MM. Absent when the source gives no time. */
  time?: string;
};

export type Assignment = {
  id: string;
  title: string;
  course: string;
  source: Source;
  status: 'open' | 'submitted' | 'returned';
  points?: number;
  resources?: string[];
  due?: Due;
  instructions?: string;
  /** The assignment's page on its platform. */
  url?: string;
};

export type Announcement = { id: string; course: string; text: string; postedAt?: string };

export type StudyBlock = {
  id: string;
  /** Absent for time that isn't tied to an assignment; `title` names it then. */
  assignmentId?: string;
  title?: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Local 24-hour times, HH:MM. */
  start: string;
  end: string;
};

/** A suggested slot for one assignment. Its length comes from the estimate. */
export type Proposal = {
  assignmentId: string;
  date: string;
  start: string;
  note: string;
};
