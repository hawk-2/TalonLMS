export type Source = 'Google Classroom' | 'Blackbaud' | 'Talon native LMS';

export type Due = {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Local 24-hour time, HH:MM. Absent when the source gives no time. */
  time?: string;
};

/** What the teacher gave back for one assignment. Either part may be missing. */
export type AssignmentGrade = {
  /** The grade as the school shows it, such as "12/10" or "B+". */
  display?: string;
  /** The teacher's comment, as plain text. */
  feedback?: string;
};

/** A student's own progress on a Blackbaud assignment. */
export type AssignmentProgress = 'not-started' | 'in-progress' | 'completed';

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
  /** The unit the teacher filed it under. */
  topic?: string;
  grade?: AssignmentGrade;
  /** The student's own latest submission, as plain text. */
  submittedText?: string;
  /** Blackbaud only: where the student says they are with the work. */
  progress?: AssignmentProgress;
  /** Blackbaud only: true when the student can change `progress`. */
  hasStudentAssignment?: boolean;
};

/** A reading, handout or link the teacher shared with a class. */
export type Material = { id: string; course: string; title: string; topic?: string; text?: string };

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
