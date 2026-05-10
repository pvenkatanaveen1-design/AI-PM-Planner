import type { WorkflowGraphEdge, WorkflowGraphNode } from "@/types/planner";

export type WorkflowDetailLevel = "high" | "low";

export interface WorkflowStepJson {
  id: string;
  title: string;
  description?: string;
  inputsExpected?: string;
  outputsDelivered?: string;
  suggestedStart?: string;
  suggestedEnd?: string;
  /** Step ids that must complete before this one. Empty = follow previous step in list. */
  dependsOn?: string[];
}

export interface WorkflowAiPayload {
  workflowTitle: string;
  steps: WorkflowStepJson[];
}

function stripCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)```$/im.exec(trimmed);
  if (fence) return fence[1].trim();
  return trimmed;
}

export function parseWorkflowAiJson(raw: string): WorkflowAiPayload {
  const text = stripCodeFence(raw);
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Workflow AI: response is not a JSON object.");
  }
  const obj = parsed as Record<string, unknown>;
  const workflowTitle = typeof obj.workflowTitle === "string" ? obj.workflowTitle : "Workflow";
  const stepsRaw = obj.steps;
  if (!Array.isArray(stepsRaw) || !stepsRaw.length) {
    throw new Error('Workflow AI: missing non-empty "steps" array.');
  }

  const steps: WorkflowStepJson[] = [];
  for (const item of stepsRaw) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const id = typeof s.id === "string" ? s.id.trim() : "";
    const title = typeof s.title === "string" ? s.title.trim() : "";
    if (!id || !title) continue;
    const dependsOn = Array.isArray(s.dependsOn)
      ? s.dependsOn.filter((d): d is string => typeof d === "string")
      : [];
    steps.push({
      id,
      title,
      description: typeof s.description === "string" ? s.description : "",
      inputsExpected: typeof s.inputsExpected === "string" ? s.inputsExpected : "",
      outputsDelivered: typeof s.outputsDelivered === "string" ? s.outputsDelivered : "",
      suggestedStart: typeof s.suggestedStart === "string" ? s.suggestedStart : "",
      suggestedEnd: typeof s.suggestedEnd === "string" ? s.suggestedEnd : "",
      dependsOn,
    });
  }

  if (!steps.length) {
    throw new Error('Workflow AI: no valid steps found in "steps".');
  }

  return { workflowTitle, steps };
}

/** Column depth for DAG layout; linear steps without dependsOn chain left-to-right. */
function computeDepths(steps: WorkflowStepJson[]): Map<string, number> {
  const idSet = new Set(steps.map((s) => s.id));
  const depth = new Map<string, number>();

  steps.forEach((s, i) => {
    const deps = (s.dependsOn ?? []).filter((d) => idSet.has(d));
    let d: number;
    if (deps.length) {
      d = Math.max(...deps.map((dep) => depth.get(dep) ?? 0)) + 1;
    } else if (i === 0) {
      d = 0;
    } else {
      const prevId = steps[i - 1].id;
      d = (depth.get(prevId) ?? 0) + 1;
    }
    depth.set(s.id, d);
  });

  return depth;
}

export function buildWorkflowGraphFromPayload(payload: WorkflowAiPayload): {
  nodes: WorkflowGraphNode[];
  edges: WorkflowGraphEdge[];
} {
  const { steps } = payload;
  const idSet = new Set(steps.map((s) => s.id));
  const depth = computeDepths(steps);
  const byDepth = new Map<number, string[]>();
  steps.forEach((s) => {
    const d = depth.get(s.id) ?? 0;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d)!.push(s.id);
  });

  const nodes: WorkflowGraphNode[] = steps.map((s) => {
    const d = depth.get(s.id) ?? 0;
    const row = byDepth.get(d)!.indexOf(s.id);
    return {
      id: s.id,
      position: { x: 48 + d * 300, y: 48 + row * 260 },
      data: {
        label: s.title,
        description: s.description ?? "",
        dataIn: s.inputsExpected ?? "",
        dataOut: s.outputsDelivered ?? "",
        startDate: s.suggestedStart ?? "",
        endDate: s.suggestedEnd ?? "",
      },
    };
  });

  const edges: WorkflowGraphEdge[] = [];
  let edgeCounter = 0;
  const edgeId = () => `wfe_${edgeCounter++}`;

  steps.forEach((s, i) => {
    const deps = (s.dependsOn ?? []).filter((d) => idSet.has(d));
    if (deps.length) {
      deps.forEach((src) => {
        edges.push({ id: edgeId(), source: src, target: s.id });
      });
    } else if (i > 0) {
      edges.push({ id: edgeId(), source: steps[i - 1].id, target: s.id });
    }
  });

  return { nodes, edges };
}
