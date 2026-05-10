import type { FocusSession, SavedPlan, Task } from "@/types/planner";

export interface SavedPlanExportRow {
  mode: string;
  title: string;
  content: string;
  createdAt: string;
}

export interface PmWorkspaceExport {
  topic: string;
  caseStudy: string;
  prioritization: string;
  ragQuestion: string;
  ragAnswer: string;
  ragFileName: string | null;
}

/** Data for section-structured PDF / Word exports. */
export interface PlannerExportPayload {
  tasks: Task[];
  focusSessions: FocusSession[];
  savedPlans: SavedPlanExportRow[];
  pm: PmWorkspaceExport | null;
}

export function savedPlansToExportRows(savedPlans: SavedPlan[]): SavedPlanExportRow[] {
  return [...savedPlans].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).map((plan) => ({
    mode: plan.mode,
    title: plan.title,
    content: plan.content,
    createdAt: plan.createdAt,
  }));
}

function normPmField(value: string | null | undefined): string {
  return String(value ?? "").trim();
}

export function buildPmExport(
  topic: string | null | undefined,
  caseStudy: string | null | undefined,
  prioritization: string | null | undefined,
  ragQuestion: string | null | undefined,
  ragAnswer: string | null | undefined,
  ragFileName: string | null | undefined,
): PmWorkspaceExport | null {
  const t = normPmField(topic);
  const cs = normPmField(caseStudy);
  const p = normPmField(prioritization);
  const rq = normPmField(ragQuestion);
  const ra = normPmField(ragAnswer);
  const fn = ragFileName != null ? String(ragFileName).trim() : "";

  const has = t || cs || p || rq || ra || fn;
  if (!has) return null;
  return {
    topic: t,
    caseStudy: cs,
    prioritization: p,
    ragQuestion: rq,
    ragAnswer: ra,
    ragFileName: fn || null,
  };
}
