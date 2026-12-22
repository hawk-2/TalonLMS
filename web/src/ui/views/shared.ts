import type { Assignment, Block } from "../../core/records/index.ts";

export const title = (b: Block, assignments: Assignment[]) =>
  assignments.find((a) => a.id === b.assignmentId)?.title ?? b.topic ?? "Work";
