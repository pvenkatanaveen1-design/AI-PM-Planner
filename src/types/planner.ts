export type Priority = "High" | "Medium" | "Low";

export type Category = "Study" | "Work" | "Personal" | "Food" | "Focus";

export interface SubTask {
  id: string;
  title: string;
  done: boolean;
  priority: Priority;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  category: Category;
  priority: Priority;
  dueAt: string;
  done: boolean;
  createdAt: string;
  completedAt?: string;
  subtasks: SubTask[];
}

export interface FocusSession {
  id: string;
  taskId: string;
  taskTitle: string;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  type: "work" | "break";
}

export type AIPlannerMode = "study" | "food" | "coach" | "pm" | "workflow";

/** One step on the workflow canvas (n8n-style). */
export interface WorkflowStepNodeData {
  label: string;
  description: string;
  dataIn: string;
  dataOut: string;
  startDate: string;
  endDate: string;
}

export interface WorkflowGraphNode {
  id: string;
  position: { x: number; y: number };
  data: WorkflowStepNodeData;
  /** User-resized card width in px (persisted). If omitted, width follows compact/expanded defaults. */
  cardWidth?: number;
  /** User-resized minimum card height in px (persisted). Body scrolls when content is taller. */
  cardHeight?: number;
}

export interface WorkflowGraphEdge {
  id: string;
  source: string;
  target: string;
}

export interface WorkflowCanvasMeta {
  title: string;
  updatedAt: string;
}

export interface AIResult {
  mode: AIPlannerMode;
  raw: string;
  createdAt: string;
}

export interface SavedPlan {
  id: string;
  mode: AIPlannerMode;
  title: string;
  content: string;
  createdAt: string;
  addedToTasksAt?: string;
}

export interface RagChunk {
  id: string;
  text: string;
}

/** Uploaded doc split for client-side RAG (survives tab switches via Zustand persist). */
export interface PmRagDocument {
  fileName: string;
  chunks: RagChunk[];
  uploadedAt: string;
}

export interface PmWorkspace {
  topic: string;
  caseStudy: string;
  prioritization: string;
  /** Last question asked against the uploaded doc (pairs with ragAnswer). */
  ragQuestion: string;
  ragAnswer: string;
  updatedAt: string;
}

export interface PlannerBackup {
  tasks: Task[];
  focusSessions: FocusSession[];
  aiResults: AIResult[];
  savedPlans: SavedPlan[];
  pmRagDocument?: PmRagDocument | null;
  pmWorkspace?: PmWorkspace | null;
  pmRagStrict?: boolean;
  exportedAt?: string;
  workflowMeta?: WorkflowCanvasMeta;
  workflowNodes?: WorkflowGraphNode[];
  workflowEdges?: WorkflowGraphEdge[];
}

