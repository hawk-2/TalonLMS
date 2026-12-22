import type { JsonObject } from "@bufbuild/protobuf";

export function assignmentContent(assignment: JsonObject): { instructions?: string; resources: string[]; files: { id: string; name: string }[] };
export function readProgress(progress: unknown): "not-started" | "in-progress" | "completed" | undefined;
