"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  AIPlannerMode,
  AIResult,
  Category,
  FocusSession,
  PlannerBackup,
  PmRagDocument,
  PmWorkspace,
  Priority,
  SavedPlan,
  SubTask,
  Task,
  WorkflowCanvasMeta,
  WorkflowGraphEdge,
  WorkflowGraphNode,
  WorkflowStepNodeData,
} from "@/types/planner";

const priorities: Priority[] = ["High", "Medium", "Low"];

const MIN_CARD_W = 140;
const MAX_CARD_W = 640;
const MIN_CARD_H = 72;
const MAX_CARD_H = 760;

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function id(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

function emptyPmWorkspace(): PmWorkspace {
  const now = new Date().toISOString();
  return {
    topic: "",
    caseStudy: "",
    prioritization: "",
    ragQuestion: "",
    ragAnswer: "",
    updatedAt: now,
  };
}

function emptyWorkflowMeta(): WorkflowCanvasMeta {
  return { title: "", updatedAt: "" };
}

function emptyStepData(): WorkflowStepNodeData {
  return {
    label: "",
    description: "",
    dataIn: "",
    dataOut: "",
    startDate: "",
    endDate: "",
  };
}

interface CreateTaskInput {
  title: string;
  description: string;
  category: Category;
  priority: Priority;
  dueAt: string;
  subtasks?: Array<{
    title: string;
    priority?: Priority;
    done?: boolean;
  }>;
}

interface PlannerState {
  tasks: Task[];
  focusSessions: FocusSession[];
  aiResults: AIResult[];
  savedPlans: SavedPlan[];
  apiKey: string;
  autoCompleteAfterFocus: boolean;
  activeSection: "tasks" | "study" | "food" | "focus" | "weekly" | "settings" | "pm" | "workflow";
  pmRagDocument: PmRagDocument | null;
  pmWorkspace: PmWorkspace;
  pmRagStrict: boolean;
  workflowMeta: WorkflowCanvasMeta;
  workflowNodes: WorkflowGraphNode[];
  workflowEdges: WorkflowGraphEdge[];
  /** Full browser workflow mode: canvas + AI only (hides main app chrome). */
  workflowImmersive: boolean;
  setApiKey: (apiKey: string) => void;
  setAutoCompleteAfterFocus: (enabled: boolean) => void;
  setActiveSection: (section: PlannerState["activeSection"]) => void;
  setPmRagDocument: (doc: PmRagDocument | null) => void;
  clearPmRag: () => void;
  patchPmWorkspace: (patch: Partial<Omit<PmWorkspace, "updatedAt">>) => void;
  setPmRagStrict: (strict: boolean) => void;
  addTask: (input: CreateTaskInput) => void;
  addTasks: (inputs: CreateTaskInput[]) => void;
  updateTask: (taskId: string, patch: Partial<Task>) => void;
  deleteTask: (taskId: string) => void;
  toggleTaskDone: (taskId: string, done: boolean) => void;
  moveTask: (taskId: string, direction: "up" | "down") => void;
  addSubtask: (taskId: string, title: string) => void;
  updateSubtask: (taskId: string, subtaskId: string, patch: Partial<SubTask>) => void;
  deleteSubtask: (taskId: string, subtaskId: string) => void;
  addFocusSession: (session: FocusSession) => void;
  addAIResult: (result: AIResult) => void;
  addSavedPlan: (mode: AIPlannerMode, title: string, content: string) => string;
  markPlanAddedToTasks: (planId: string) => void;
  deleteSavedPlan: (planId: string) => void;
  importBackup: (backup: PlannerBackup) => void;
  resetPlanner: () => void;
  /** Clears tasks, plans, focus sessions, AI history. Keeps API key and settings. */
  clearAllSavedData: () => void;
  clearStudySectionData: () => void;
  clearFoodSectionData: () => void;
  clearCoachSectionData: () => void;
  clearPmSectionData: () => void;
  clearFocusHistory: () => void;
  clearWorkflowSectionData: () => void;
  setWorkflowFromAi: (nodes: WorkflowGraphNode[], edges: WorkflowGraphEdge[], title: string) => void;
  setWorkflowNodes: (nodes: WorkflowGraphNode[]) => void;
  setWorkflowEdges: (edges: WorkflowGraphEdge[]) => void;
  updateWorkflowNodePosition: (nodeId: string, position: { x: number; y: number }) => void;
  updateWorkflowNodeSize: (
    nodeId: string,
    size: { cardWidth?: number; cardHeight?: number },
  ) => void;
  patchWorkflowNodeData: (nodeId: string, patch: Partial<WorkflowStepNodeData>) => void;
  addWorkflowManualNode: () => void;
  deleteWorkflowNode: (nodeId: string) => void;
  addWorkflowEdge: (source: string, target: string) => void;
  deleteWorkflowEdge: (edgeId: string) => void;
  relayoutWorkflowStagger: () => void;
  setWorkflowImmersive: (value: boolean) => void;
}

export const usePlannerStore = create<PlannerState>()(
  persist(
    (set, get) => ({
      tasks: [],
      focusSessions: [],
      aiResults: [],
      savedPlans: [],
      apiKey: "",
      autoCompleteAfterFocus: true,
      activeSection: "tasks",
      pmRagDocument: null,
      pmWorkspace: emptyPmWorkspace(),
      pmRagStrict: true,
      workflowMeta: emptyWorkflowMeta(),
      workflowNodes: [],
      workflowEdges: [],
      workflowImmersive: false,
      setApiKey: (apiKey) => set({ apiKey }),
      setAutoCompleteAfterFocus: (autoCompleteAfterFocus) => set({ autoCompleteAfterFocus }),
      setActiveSection: (activeSection) =>
        set((state) => ({
          activeSection,
          workflowImmersive: activeSection === "workflow" ? state.workflowImmersive : false,
        })),
      setPmRagDocument: (pmRagDocument) => set({ pmRagDocument }),
      clearPmRag: () => set({ pmRagDocument: null }),
      patchPmWorkspace: (patch) =>
        set((state) => ({
          pmWorkspace: {
            ...state.pmWorkspace,
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        })),
      setPmRagStrict: (pmRagStrict) => set({ pmRagStrict }),
      addTask: (input) =>
        set((state) => ({
          tasks: [
            {
              id: id("task"),
              title: input.title,
              description: input.description,
              category: input.category,
              priority: input.priority,
              dueAt: input.dueAt,
              done: false,
              createdAt: new Date().toISOString(),
              subtasks:
                input.subtasks?.map((subtask) => ({
                  id: id("sub"),
                  title: subtask.title,
                  done: subtask.done ?? false,
                  priority: subtask.priority ?? "Medium",
                  createdAt: new Date().toISOString(),
                })) ?? [],
            },
            ...state.tasks,
          ],
        })),
      addTasks: (inputs) => {
        const now = new Date().toISOString();
        const newTasks: Task[] = inputs.map((input) => ({
          id: id("task"),
          title: input.title,
          description: input.description,
          category: input.category,
          priority: input.priority,
          dueAt: input.dueAt,
          done: false,
          createdAt: now,
          subtasks:
            input.subtasks?.map((subtask) => ({
              id: id("sub"),
              title: subtask.title,
              done: subtask.done ?? false,
              priority: subtask.priority ?? "Medium",
              createdAt: now,
            })) ?? [],
        }));
        set((state) => ({ tasks: [...newTasks, ...state.tasks] }));
      },
      updateTask: (taskId, patch) =>
        set((state) => ({
          tasks: state.tasks.map((task) => (task.id === taskId ? { ...task, ...patch } : task)),
        })),
      deleteTask: (taskId) =>
        set((state) => ({
          tasks: state.tasks.filter((task) => task.id !== taskId),
        })),
      toggleTaskDone: (taskId, done) =>
        set((state) => ({
          tasks: state.tasks.map((task) =>
            task.id === taskId
              ? {
                  ...task,
                  done,
                  completedAt: done ? new Date().toISOString() : undefined,
                }
              : task,
          ),
        })),
      moveTask: (taskId, direction) => {
        const tasks = [...get().tasks];
        const index = tasks.findIndex((task) => task.id === taskId);
        if (index < 0) return;
        const target = direction === "up" ? index - 1 : index + 1;
        if (target < 0 || target >= tasks.length) return;
        [tasks[index], tasks[target]] = [tasks[target], tasks[index]];
        set({ tasks });
      },
      addSubtask: (taskId, title) =>
        set((state) => ({
          tasks: state.tasks.map((task) =>
            task.id === taskId
              ? {
                  ...task,
                  subtasks: [
                    ...task.subtasks,
                    {
                      id: id("sub"),
                      title,
                      done: false,
                      priority: "Medium",
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }
              : task,
          ),
        })),
      updateSubtask: (taskId, subtaskId, patch) =>
        set((state) => ({
          tasks: state.tasks.map((task) => {
            if (task.id !== taskId) return task;
            const subtasks = task.subtasks.map((subtask) =>
              subtask.id === subtaskId ? { ...subtask, ...patch } : subtask,
            );
            const allDone = subtasks.length > 0 && subtasks.every((subtask) => subtask.done);
            const doneChanged = Object.prototype.hasOwnProperty.call(patch, "done");
            return {
              ...task,
              subtasks,
              done: doneChanged ? allDone : task.done,
              completedAt: doneChanged
                ? allDone
                  ? task.completedAt ?? new Date().toISOString()
                  : undefined
                : task.completedAt,
            };
          }),
        })),
      deleteSubtask: (taskId, subtaskId) =>
        set((state) => ({
          tasks: state.tasks.map((task) =>
            task.id === taskId
              ? { ...task, subtasks: task.subtasks.filter((subtask) => subtask.id !== subtaskId) }
              : task,
          ),
        })),
      addFocusSession: (session) =>
        set((state) => ({
          focusSessions: [session, ...state.focusSessions],
        })),
      addAIResult: (result) =>
        set((state) => ({
          aiResults: [result, ...state.aiResults].slice(0, 20),
        })),
      addSavedPlan: (mode, title, content) => {
        const planId = id("plan");
        set((state) => ({
          savedPlans: [
            {
              id: planId,
              mode,
              title,
              content,
              createdAt: new Date().toISOString(),
            },
            ...state.savedPlans,
          ],
        }));
        return planId;
      },
      markPlanAddedToTasks: (planId) =>
        set((state) => ({
          savedPlans: state.savedPlans.map((plan) =>
            plan.id === planId ? { ...plan, addedToTasksAt: new Date().toISOString() } : plan,
          ),
        })),
      deleteSavedPlan: (planId) =>
        set((state) => ({
          savedPlans: state.savedPlans.filter((plan) => plan.id !== planId),
        })),
      importBackup: (backup) =>
        set((state) => ({
          tasks: Array.isArray(backup.tasks) ? backup.tasks : [],
          focusSessions: Array.isArray(backup.focusSessions) ? backup.focusSessions : [],
          aiResults: Array.isArray(backup.aiResults) ? backup.aiResults : [],
          savedPlans: Array.isArray(backup.savedPlans) ? backup.savedPlans : [],
          pmRagDocument: backup.pmRagDocument !== undefined ? backup.pmRagDocument : state.pmRagDocument,
          pmWorkspace:
            backup.pmWorkspace !== undefined
              ? { ...emptyPmWorkspace(), ...backup.pmWorkspace }
              : state.pmWorkspace,
          pmRagStrict: backup.pmRagStrict !== undefined ? backup.pmRagStrict : state.pmRagStrict,
          workflowMeta:
            backup.workflowMeta && typeof backup.workflowMeta === "object"
              ? { ...emptyWorkflowMeta(), ...backup.workflowMeta }
              : state.workflowMeta,
          workflowNodes: Array.isArray(backup.workflowNodes) ? (backup.workflowNodes as WorkflowGraphNode[]) : state.workflowNodes,
          workflowEdges: Array.isArray(backup.workflowEdges) ? (backup.workflowEdges as WorkflowGraphEdge[]) : state.workflowEdges,
        })),
      resetPlanner: () =>
        set({
          tasks: [],
          focusSessions: [],
          aiResults: [],
          savedPlans: [],
          activeSection: "tasks",
          pmRagDocument: null,
          pmWorkspace: emptyPmWorkspace(),
          pmRagStrict: true,
          workflowMeta: emptyWorkflowMeta(),
          workflowNodes: [],
          workflowEdges: [],
          workflowImmersive: false,
        }),
      clearAllSavedData: () =>
        set((state) => ({
          tasks: [],
          focusSessions: [],
          aiResults: [],
          savedPlans: [],
          activeSection: state.activeSection,
          pmRagDocument: null,
          pmWorkspace: emptyPmWorkspace(),
          pmRagStrict: true,
          workflowMeta: emptyWorkflowMeta(),
          workflowNodes: [],
          workflowEdges: [],
          workflowImmersive: false,
        })),
      clearStudySectionData: () =>
        set((state) => ({
          savedPlans: state.savedPlans.filter((plan) => plan.mode !== "study"),
          aiResults: state.aiResults.filter((result) => result.mode !== "study"),
          tasks: state.tasks.filter((task) => task.category !== "Study"),
        })),
      clearFoodSectionData: () =>
        set((state) => ({
          savedPlans: state.savedPlans.filter((plan) => plan.mode !== "food"),
          aiResults: state.aiResults.filter((result) => result.mode !== "food"),
          tasks: state.tasks.filter((task) => task.category !== "Food"),
        })),
      clearCoachSectionData: () =>
        set((state) => ({
          savedPlans: state.savedPlans.filter((plan) => plan.mode !== "coach"),
          aiResults: state.aiResults.filter((result) => result.mode !== "coach"),
        })),
      clearPmSectionData: () =>
        set((state) => ({
          pmRagDocument: null,
          pmWorkspace: emptyPmWorkspace(),
          pmRagStrict: true,
          savedPlans: state.savedPlans.filter((plan) => plan.mode !== "pm"),
          aiResults: state.aiResults.filter((result) => result.mode !== "pm"),
        })),
      clearFocusHistory: () => set({ focusSessions: [] }),
      clearWorkflowSectionData: () =>
        set((state) => ({
          workflowImmersive: false,
          workflowMeta: emptyWorkflowMeta(),
          workflowNodes: [],
          workflowEdges: [],
          savedPlans: state.savedPlans.filter((plan) => plan.mode !== "workflow"),
          aiResults: state.aiResults.filter((result) => result.mode !== "workflow"),
        })),
      setWorkflowFromAi: (workflowNodes, workflowEdges, title) =>
        set({
          workflowNodes,
          workflowEdges,
          workflowMeta: { title, updatedAt: new Date().toISOString() },
        }),
      setWorkflowNodes: (workflowNodes) => set({ workflowNodes }),
      setWorkflowEdges: (workflowEdges) => set({ workflowEdges }),
      updateWorkflowNodePosition: (nodeId, position) =>
        set((state) => ({
          workflowNodes: state.workflowNodes.map((node) =>
            node.id === nodeId ? { ...node, position } : node,
          ),
        })),
      updateWorkflowNodeSize: (nodeId, size) =>
        set((state) => ({
          workflowNodes: state.workflowNodes.map((node) => {
            if (node.id !== nodeId) return node;
            const next = { ...node };
            if (size.cardWidth != null) next.cardWidth = clamp(size.cardWidth, MIN_CARD_W, MAX_CARD_W);
            if (size.cardHeight != null) next.cardHeight = clamp(size.cardHeight, MIN_CARD_H, MAX_CARD_H);
            return next;
          }),
        })),
      patchWorkflowNodeData: (nodeId, patch) =>
        set((state) => ({
          workflowNodes: state.workflowNodes.map((node) =>
            node.id === nodeId
              ? { ...node, data: { ...node.data, ...patch } }
              : node,
          ),
        })),
      addWorkflowManualNode: () =>
        set((state) => {
          const newId = id("wfn");
          const xs = state.workflowNodes.map((n) => n.position.x);
          const x = xs.length ? Math.max(...xs) + 300 : 48;
          const node: WorkflowGraphNode = {
            id: newId,
            position: { x, y: 96 },
            data: { ...emptyStepData(), label: "New step" },
          };
          return { workflowNodes: [...state.workflowNodes, node] };
        }),
      deleteWorkflowNode: (nodeId) =>
        set((state) => ({
          workflowNodes: state.workflowNodes.filter((n) => n.id !== nodeId),
          workflowEdges: state.workflowEdges.filter((e) => e.source !== nodeId && e.target !== nodeId),
        })),
      addWorkflowEdge: (source, target) => {
        if (source === target) return;
        const state = get();
        if (state.workflowEdges.some((e) => e.source === source && e.target === target)) return;
        set({
          workflowEdges: [...state.workflowEdges, { id: id("wfe"), source, target }],
        });
      },
      deleteWorkflowEdge: (edgeId) =>
        set((state) => ({
          workflowEdges: state.workflowEdges.filter((e) => e.id !== edgeId),
        })),
      relayoutWorkflowStagger: () =>
        set((state) => {
          const sorted = [...state.workflowNodes].sort((a, b) => a.position.x - b.position.x);
          const nodes = sorted.map((n, i) => ({
            ...n,
            position: { x: 48 + i * 300, y: 96 },
          }));
          return { workflowNodes: nodes };
        }),
      setWorkflowImmersive: (workflowImmersive) => set({ workflowImmersive }),
    }),
    {
      name: "flowmind_planner_v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        tasks: state.tasks,
        focusSessions: state.focusSessions,
        aiResults: state.aiResults,
        savedPlans: state.savedPlans,
        apiKey: state.apiKey,
        autoCompleteAfterFocus: state.autoCompleteAfterFocus,
        pmRagDocument: state.pmRagDocument,
        pmWorkspace: state.pmWorkspace,
        pmRagStrict: state.pmRagStrict,
        workflowMeta: state.workflowMeta,
        workflowNodes: state.workflowNodes,
        workflowEdges: state.workflowEdges,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        state.tasks = state.tasks.map((task) => ({
          ...task,
          priority: priorities.includes(task.priority) ? task.priority : "Medium",
        }));
        state.savedPlans = state.savedPlans ?? [];
        state.autoCompleteAfterFocus = state.autoCompleteAfterFocus ?? true;
        state.pmWorkspace = state.pmWorkspace ?? emptyPmWorkspace();
        state.pmWorkspace.topic = state.pmWorkspace.topic ?? "";
        state.pmWorkspace.caseStudy = state.pmWorkspace.caseStudy ?? "";
        state.pmWorkspace.prioritization = state.pmWorkspace.prioritization ?? "";
        state.pmWorkspace.ragQuestion = state.pmWorkspace.ragQuestion ?? "";
        state.pmWorkspace.ragAnswer = state.pmWorkspace.ragAnswer ?? "";
        state.pmRagStrict = state.pmRagStrict ?? true;
        state.pmRagDocument = state.pmRagDocument ?? null;
        state.workflowImmersive = false;
        state.workflowMeta = state.workflowMeta ?? emptyWorkflowMeta();
        state.workflowMeta.title = state.workflowMeta.title ?? "";
        state.workflowMeta.updatedAt = state.workflowMeta.updatedAt ?? "";
        state.workflowNodes = Array.isArray(state.workflowNodes) ? state.workflowNodes : [];
        state.workflowEdges = Array.isArray(state.workflowEdges) ? state.workflowEdges : [];
        state.workflowNodes = state.workflowNodes.map((node) => ({
          ...node,
          position: {
            x: typeof node.position?.x === "number" ? node.position.x : 0,
            y: typeof node.position?.y === "number" ? node.position.y : 0,
          },
          cardWidth: typeof node.cardWidth === "number" ? node.cardWidth : undefined,
          cardHeight: typeof node.cardHeight === "number" ? node.cardHeight : undefined,
          data: {
            ...emptyStepData(),
            ...node.data,
            label: node.data?.label ?? "",
            description: node.data?.description ?? "",
            dataIn: node.data?.dataIn ?? "",
            dataOut: node.data?.dataOut ?? "",
            startDate: node.data?.startDate ?? "",
            endDate: node.data?.endDate ?? "",
          },
        }));
      },
    },
  ),
);

