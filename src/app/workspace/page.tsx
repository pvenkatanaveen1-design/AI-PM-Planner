"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import dayjs from "dayjs";
import {
  Brain,
  Briefcase,
  CalendarDays,
  Download,
  GitBranch,
  GraduationCap,
  ListChecks,
  LogOut,
  PanelLeft,
  PanelLeftClose,
  PanelRight,
  PanelRightClose,
  Salad,
  Settings,
  Sparkles,
  Timer,
} from "lucide-react";
import { AIPlannerMode, Category, PlannerBackup, Priority, SavedPlan, Task } from "@/types/planner";
import { usePlannerStore } from "@/store/plannerStore";
import { callGemini } from "@/utils/gemini";
import {
  aiCoachPrompt,
  foodPlanPrompt,
  pmCaseStudyPrompt,
  pmPrioritizationPrompt,
  pmRagAnswerPrompt,
  studyPlanPrompt,
  workflowGraphPrompt,
} from "@/utils/geminiPrompts";
import { chunkPlainText, formatChunksForPrompt, retrieveRelevantChunks } from "@/utils/rag";
import { exportPmResearchPdf, exportPmWorkspacePdf, exportSingleTaskPdf, exportToPdf } from "@/utils/exportPdf";
import { exportPmWorkspaceWord, exportToWord } from "@/utils/exportWord";
import { WorkflowStudio } from "@/components/WorkflowStudio";
import { buildPmExport, savedPlansToExportRows } from "@/utils/exportPayload";
import { extractPlainTextFromUpload } from "@/utils/extractDocumentText";
import { buildWorkflowGraphFromPayload, parseWorkflowAiJson } from "@/utils/workflowFromAi";

const categories: Category[] = ["Study", "Work", "Personal", "Food", "Focus"];
const priorities: Priority[] = ["High", "Medium", "Low"];
const WELCOME_POPUP_STORAGE_KEY = "flowmind_welcome_dismissed_v1";
const SECTIONS_SIDEBAR_STORAGE_KEY = "flowmind_ui_sections_sidebar_open_v1";
const AI_PANEL_STORAGE_KEY = "flowmind_ui_ai_panel_open_v1";

function readSidebarBool(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === "1";
  } catch {
    return fallback;
  }
}

type TaskFilter = "Today" | "Week" | "Custom" | "All" | "Pending";

function getPriorityClass(priority: Priority): string {
  if (priority === "High") return "border-red-400/60 text-red-300";
  if (priority === "Medium") return "border-amber-300/60 text-amber-300";
  return "border-green-400/60 text-green-300";
}

function calculateProgress(task: Task): number {
  if (task.done) return 100;
  if (!task.subtasks.length) return task.done ? 100 : 0;
  const done = task.subtasks.filter((subtask) => subtask.done).length;
  return Math.round((done / task.subtasks.length) * 100);
}

function streakFromTasks(tasks: Task[]): number {
  const completionDays = Array.from(
    new Set(
      tasks
        .filter((task) => task.completedAt)
        .map((task) => dayjs(task.completedAt).format("YYYY-MM-DD")),
    ),
  ).sort((a, b) => dayjs(b).valueOf() - dayjs(a).valueOf());

  let streak = 0;
  for (let i = 0; i < completionDays.length; i += 1) {
    const expected = dayjs().subtract(i, "day").format("YYYY-MM-DD");
    if (completionDays.includes(expected)) streak += 1;
    else break;
  }
  return streak;
}

function id(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

type AppSection = "tasks" | "study" | "food" | "focus" | "weekly" | "settings" | "pm" | "workflow";
type PmExportKey = "topic" | "caseStudy" | "prioritization" | "ragFileName" | "ragQuestion" | "ragAnswer";
type ConfirmDialogState = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: (() => void) | null;
};

function categoryForSection(section: AppSection): Category {
  if (section === "study") return "Study";
  if (section === "food") return "Food";
  if (section === "focus") return "Focus";
  return "Work";
}

function getPlanTitle(content: string, mode: AIPlannerMode): string {
  const firstMeaningfulLine = content
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("━"));

  if (firstMeaningfulLine) return firstMeaningfulLine.replace(/^[^\w\d]+/, "").trim();
  if (mode === "study") return "Study Plan";
  if (mode === "food") return "Diet Plan";
  if (mode === "pm") return "PM Research";
  if (mode === "workflow") {
    try {
      const p = parseWorkflowAiJson(content);
      return p.workflowTitle?.trim() || "Workflow";
    } catch {
      return "Workflow";
    }
  }
  return "AI Coach Plan";
}

type GeneratedPlannerTask = {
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
};

function cleanPlanLine(line: string): string {
  return line
    .replace(/^[├└]──\s*/, "")
    .replace(/^\*\s*/, "")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function priorityFromLine(line: string): Priority {
  if (/revision|mock|pyq|test|current affairs/i.test(line)) return "High";
  if (/rest|avoid|tips?/i.test(line)) return "Low";
  return "Medium";
}

function parseStudyPlanToTasks(plan: SavedPlan): GeneratedPlannerTask[] {
  const lines = plan.content.split("\n").map((line) => line.trim());
  const tasks: GeneratedPlannerTask[] = [];
  let currentWeek: GeneratedPlannerTask | null = null;
  let weekIndex = 0;

  for (const line of lines) {
    const weekMatch = line.match(/^🗓️\s*(WEEK\s+\d+\s*[—-]\s*.+)$/i);
    if (weekMatch) {
      if (currentWeek) tasks.push(currentWeek);
      const title = cleanPlanLine(weekMatch[1]);
      currentWeek = {
        title,
        description: `${plan.title}\n${title}`,
        category: "Study",
        priority: "High",
        dueAt: dayjs().add(weekIndex * 7, "day").hour(9).minute(0).second(0).toISOString(),
        subtasks: [],
      };
      weekIndex += 1;
      continue;
    }

    if (currentWeek && /^[├└]──\s*Day\s+\d+/i.test(line)) {
      currentWeek.subtasks?.push({
        title: cleanPlanLine(line),
        priority: priorityFromLine(line),
      });
    }
  }

  if (currentWeek) tasks.push(currentWeek);
  return tasks;
}

function parseFoodPlanToTasks(plan: SavedPlan): GeneratedPlannerTask[] {
  const lines = plan.content
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const mealLines = lines.filter((line) => /^(☀️|🥤|🌞|🌆|🌙|🍛|🍌|🍲|🥜|🫕)/u.test(line));

  return [
    {
      title: plan.title || "Daily Diet Plan",
      description: plan.content,
      category: "Food",
      priority: "Medium",
      dueAt: dayjs().hour(7).minute(0).second(0).toISOString(),
      subtasks: mealLines.slice(0, 10).map((line) => ({
        title: cleanPlanLine(line),
        priority: "Medium",
      })),
    },
  ];
}

function parseCoachPlanToTasks(plan: SavedPlan): GeneratedPlannerTask[] {
  const usefulLines = plan.content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => {
      if (!line || line.startsWith("━")) return false;
      return /^(Step\s+\d+|✅|🕐|🕑|🕒|\d{1,2}[:.]\d{2})/u.test(line);
    });

  return [
    {
      title: plan.title || "AI Coach Action Plan",
      description: plan.content,
      category: "Focus",
      priority: "High",
      dueAt: dayjs().hour(9).minute(0).second(0).toISOString(),
      subtasks: usefulLines.slice(0, 12).map((line, index) => ({
        title: cleanPlanLine(line),
        priority: index < 3 ? "High" : "Medium",
      })),
    },
  ];
}

function planToTasks(plan: SavedPlan): GeneratedPlannerTask[] {
  if (plan.mode === "study") {
    const studyTasks = parseStudyPlanToTasks(plan);
    if (studyTasks.length) return studyTasks;
  }

  if (plan.mode === "food") return parseFoodPlanToTasks(plan);
  if (plan.mode === "coach") return parseCoachPlanToTasks(plan);
  if (plan.mode === "pm") {
    const lines = plan.content
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("=") && !/^Pattern\s+\d+/i.test(line));
    const bullets = lines.filter((line) => /^[-•*\d.]+\s/.test(line) || /^Option\s+[ABC]/i.test(line));
    if (bullets.length) {
      return [
        {
          title: plan.title || "PM priorities",
          description: plan.content.slice(0, 2000),
          category: "Work",
          priority: "High" as Priority,
          dueAt: dayjs().hour(9).minute(0).second(0).toISOString(),
          subtasks: bullets.slice(0, 12).map((line) => ({
            title: cleanPlanLine(line),
            priority: "Medium" as Priority,
          })),
        },
      ];
    }
  }

  return [
    {
      title: plan.title,
      description: plan.content,
      category: "Personal",
      priority: "Medium",
      dueAt: dayjs().hour(9).minute(0).second(0).toISOString(),
    },
  ];
}

function playDoneSound() {
  const AudioContextClass =
    window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return;
  const audio = new AudioContextClass();
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.connect(gain);
  gain.connect(audio.destination);
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.08, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.35);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.35);
}

export default function Home() {
  const {
    tasks,
    focusSessions,
    aiResults,
    savedPlans,
    apiKey,
    autoCompleteAfterFocus,
    activeSection,
    setApiKey,
    setAutoCompleteAfterFocus,
    setActiveSection,
    addTask,
    addTasks,
    updateTask,
    deleteTask,
    toggleTaskDone,
    moveTask,
    addSubtask,
    updateSubtask,
    deleteSubtask,
    addFocusSession,
    addAIResult,
    addSavedPlan,
    markPlanAddedToTasks,
    deleteSavedPlan,
    importBackup,
    clearAllSavedData,
    clearStudySectionData,
    clearFoodSectionData,
    clearCoachSectionData,
    clearPmSectionData,
    clearFocusHistory,
    clearWorkflowSectionData,
    setWorkflowFromAi,
    pmRagDocument,
    pmWorkspace,
    pmRagStrict,
    workflowMeta,
    workflowNodes,
    workflowEdges,
    setPmRagDocument,
    clearPmRag,
    patchPmWorkspace,
    setPmRagStrict,
    workflowImmersive,
    setWorkflowImmersive,
  } = usePlannerStore();

  const [pmSectionOpen, setPmSectionOpen] = useState({ case: true, prio: true, rag: true });
  const [pmRagQuestion, setPmRagQuestion] = useState("");
  const [pmResearchLoading, setPmResearchLoading] = useState(false);
  const [pmRagLoading, setPmRagLoading] = useState(false);
  const [pmExportSelection, setPmExportSelection] = useState<Record<PmExportKey, boolean>>({
    topic: true,
    caseStudy: true,
    prioritization: true,
    ragFileName: true,
    ragQuestion: true,
    ragAnswer: true,
  });

  const [taskFilter, setTaskFilter] = useState<TaskFilter>("Today");
  const [customDate, setCustomDate] = useState(dayjs().format("YYYY-MM-DD"));
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [editingTask, setEditingTask] = useState<string | null>(null);
  const [editingSubtask, setEditingSubtask] = useState<string | null>(null);

  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskCategory, setTaskCategory] = useState<Category>("Work");
  const [taskPriority, setTaskPriority] = useState<Priority>("Medium");
  const [taskDueAt, setTaskDueAt] = useState(dayjs().add(1, "hour").format("YYYY-MM-DDTHH:mm"));

  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [focusPaused, setFocusPaused] = useState(false);
  const [focusMode, setFocusMode] = useState<"work" | "break">("work");
  const [focusCycleStartedAt, setFocusCycleStartedAt] = useState<string | null>(null);

  const [studySubject, setStudySubject] = useState("");
  const [studyHours, setStudyHours] = useState(3);
  const [studyStartDate, setStudyStartDate] = useState(dayjs().format("YYYY-MM-DD"));
  const [studyEndDate, setStudyEndDate] = useState(dayjs().add(30, "day").format("YYYY-MM-DD"));
  const [foodGoal, setFoodGoal] = useState("energy");
  const [foodPreference, setFoodPreference] = useState("veg");
  const [foodBudget, setFoodBudget] = useState("₹200/day");
  const [foodStartDate, setFoodStartDate] = useState(dayjs().format("YYYY-MM-DD"));
  const [foodEndDate, setFoodEndDate] = useState(dayjs().add(7, "day").format("YYYY-MM-DD"));
  const [coachMessage, setCoachMessage] = useState("");
  const [coachStartDate, setCoachStartDate] = useState(dayjs().format("YYYY-MM-DD"));
  const [coachEndDate, setCoachEndDate] = useState(dayjs().add(7, "day").format("YYYY-MM-DD"));
  const [workflowGoal, setWorkflowGoal] = useState("");
  const [workflowDomain, setWorkflowDomain] = useState("Product / application from idea to launch");
  const [workflowDetailLevel, setWorkflowDetailLevel] = useState<"high" | "low">("high");
  const [aiSummary, setAiSummary] = useState("");
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [showWelcomePopup, setShowWelcomePopup] = useState(false);
  const [sectionsSidebarOpen, setSectionsSidebarOpen] = useState(true);
  const [aiPanelOpen, setAiPanelOpen] = useState(true);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    open: false,
    title: "",
    message: "",
    confirmLabel: "OK",
    cancelLabel: "Cancel",
    onConfirm: null,
  });
  /** Mount inputs/buttons only after hydration so extensions cannot mutate SSR DOM (e.g. fdprocessedid) before React attaches. */
  const [hydrationSafe, setHydrationSafe] = useState(false);

  useEffect(() => {
    setHydrationSafe(true);
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setSectionsSidebarOpen(readSidebarBool(SECTIONS_SIDEBAR_STORAGE_KEY, true));
      setAiPanelOpen(readSidebarBool(AI_PANEL_STORAGE_KEY, true));
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const workflowFocusMode = workflowImmersive && activeSection === "workflow";

  useEffect(() => {
    if (!workflowFocusMode) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [workflowFocusMode]);

  useEffect(() => {
    if (!confirmDialog.open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setConfirmDialog((prev) => ({ ...prev, open: false, onConfirm: null }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmDialog.open]);

  useEffect(() => {
    const showIfNeeded = () => {
      let shouldShow = false;
      try {
        shouldShow = !window.localStorage.getItem(WELCOME_POPUP_STORAGE_KEY);
      } catch {
        shouldShow = true;
      }
      if (shouldShow) {
        setShowWelcomePopup(true);
      }
    };
    const id = window.requestAnimationFrame(() => {
      showIfNeeded();
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  const completeTimerCycle = useCallback(() => {
    if (!focusTaskId) return;
    const selectedTask = tasks.find((task) => task.id === focusTaskId);
    if (!selectedTask) {
      setFocusTaskId(null);
      setFocusCycleStartedAt(null);
      return;
    }

    const cycleStartedAt =
      focusCycleStartedAt && dayjs(focusCycleStartedAt).isValid()
        ? focusCycleStartedAt
        : dayjs().subtract(focusMode === "work" ? focusMinutes : breakMinutes, "minute").toISOString();
    const elapsedMinutes = Math.max(1, Math.round(dayjs().diff(dayjs(cycleStartedAt), "second") / 60));

    if (focusMode === "work") {
      playDoneSound();
      addFocusSession({
        id: id("focus"),
        taskId: selectedTask.id,
        taskTitle: selectedTask.title,
        startedAt: cycleStartedAt,
        endedAt: new Date().toISOString(),
        durationMinutes: Math.min(focusMinutes, elapsedMinutes),
        type: "work",
      });
      if (autoCompleteAfterFocus && !selectedTask.subtasks.length) {
        toggleTaskDone(selectedTask.id, true);
      } else if (autoCompleteAfterFocus && selectedTask.subtasks.length) {
        setErrorText("Focus session logged. This task has subtasks, so mark the right checklist items manually.");
      }
      setFocusMode("break");
      setSecondsLeft(breakMinutes * 60);
      setFocusPaused(true);
      setFocusCycleStartedAt(new Date().toISOString());
      return;
    }

    addFocusSession({
      id: id("focus"),
      taskId: selectedTask.id,
      taskTitle: selectedTask.title,
      startedAt: cycleStartedAt,
      endedAt: new Date().toISOString(),
      durationMinutes: Math.min(breakMinutes, elapsedMinutes),
      type: "break",
    });
    setFocusTaskId(null);
    setFocusMode("work");
    setFocusPaused(false);
    setFocusCycleStartedAt(null);
  }, [
    addFocusSession,
    autoCompleteAfterFocus,
    breakMinutes,
    focusCycleStartedAt,
    focusMode,
    focusMinutes,
    focusTaskId,
    tasks,
    toggleTaskDone,
  ]);

  useEffect(() => {
    if (!focusTaskId || focusPaused) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.setTimeout(() => completeTimerCycle(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [completeTimerCycle, focusPaused, focusTaskId]);

  const visibleTasks = useMemo(() => {
    const sectionFiltered =
      activeSection === "study"
        ? tasks.filter((task) => task.category === "Study")
        : activeSection === "food"
          ? tasks.filter((task) => task.category === "Food")
          : activeSection === "focus"
            ? tasks.filter((task) => task.category === "Focus")
            : tasks;

    if (taskFilter === "All") {
      return sectionFiltered;
    }
    if (taskFilter === "Pending") {
      return sectionFiltered.filter((task) => !task.done);
    }
    if (taskFilter === "Today") {
      return sectionFiltered.filter((task) => dayjs(task.dueAt).isSame(dayjs(), "day"));
    }
    if (taskFilter === "Week") {
      return sectionFiltered.filter((task) => dayjs(task.dueAt).isSame(dayjs(), "week"));
    }
    return sectionFiltered.filter((task) => dayjs(task.dueAt).format("YYYY-MM-DD") === customDate);
  }, [activeSection, customDate, taskFilter, tasks]);

  const doneToday = useMemo(
    () =>
      tasks.filter(
        (task) => task.done && task.completedAt && dayjs(task.completedAt).isSame(dayjs(), "day"),
      ).length,
    [tasks],
  );

  const pendingCount = useMemo(() => tasks.filter((task) => !task.done).length, [tasks]);
  const focusedMinutes = useMemo(
    () =>
      focusSessions
        .filter((session) => session.type === "work")
        .reduce((total, session) => total + session.durationMinutes, 0),
    [focusSessions],
  );
  const streak = useMemo(() => streakFromTasks(tasks), [tasks]);

  const navColumnClass = sectionsSidebarOpen ? "md:col-span-2" : "md:col-span-1";
  const aiColumnClass = aiPanelOpen ? "md:col-span-5" : "md:col-span-1";
  const mainColumnClass = useMemo(() => {
    if (sectionsSidebarOpen && aiPanelOpen) return "md:col-span-5";
    if (sectionsSidebarOpen && !aiPanelOpen) return "md:col-span-9";
    if (!sectionsSidebarOpen && aiPanelOpen) return "md:col-span-6";
    return "md:col-span-10";
  }, [sectionsSidebarOpen, aiPanelOpen]);

  const plannerExportPayload = useMemo(
    () => ({
      tasks,
      focusSessions,
      savedPlans: savedPlansToExportRows(savedPlans),
      pm: buildPmExport(
        pmWorkspace.topic,
        pmWorkspace.caseStudy,
        pmWorkspace.prioritization,
        pmWorkspace.ragQuestion,
        pmWorkspace.ragAnswer,
        pmRagDocument?.fileName ?? null,
      ),
    }),
    [tasks, focusSessions, savedPlans, pmWorkspace, pmRagDocument],
  );

  const showAllAiPanels = activeSection === "tasks" || activeSection === "weekly";
  const isSettingsMainSection = activeSection === "settings";
  const showPmAiPanel = !isSettingsMainSection && (showAllAiPanels || activeSection === "pm");
  const showStudyAiPanel = !isSettingsMainSection && (showAllAiPanels || activeSection === "study");
  const showFoodAiPanel = !isSettingsMainSection && (showAllAiPanels || activeSection === "food");
  const showCoachAiPanel = !isSettingsMainSection && (showAllAiPanels || activeSection === "focus");
  const showWorkflowAiPanel = !isSettingsMainSection && (showAllAiPanels || activeSection === "workflow");

  const aiAssistantSubtitle = isSettingsMainSection
    ? "This page: API key only. Open another section for AI generators."
    : showAllAiPanels
      ? "All tools: PM, study, food, coach, workflow builder."
      : activeSection === "pm"
        ? "PM only: research, upload, document Q&A."
        : activeSection === "study"
          ? "Study planner only."
          : activeSection === "food"
            ? "Food planner only."
            : activeSection === "focus"
              ? "AI coach only — planning and focus."
              : activeSection === "workflow"
                ? "Workflow builder only — n8n-style steps from AI."
                : "";

  const filteredAiResultsForSection = useMemo(() => {
    if (activeSection === "tasks" || activeSection === "weekly" || activeSection === "settings") {
      return aiResults;
    }
    if (activeSection === "study") return aiResults.filter((r) => r.mode === "study");
    if (activeSection === "food") return aiResults.filter((r) => r.mode === "food");
    if (activeSection === "focus") return aiResults.filter((r) => r.mode === "coach");
    if (activeSection === "pm") return aiResults.filter((r) => r.mode === "pm");
    if (activeSection === "workflow") return aiResults.filter((r) => r.mode === "workflow");
    return aiResults;
  }, [aiResults, activeSection]);

  const weekStart = dayjs().startOf("week");
  const weekEnd = dayjs().endOf("week");

  const weeklyGroups = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => {
        const day = weekStart.add(index, "day");
        return {
          label: day.format("ddd, DD MMM"),
          tasks: tasks.filter((task) => dayjs(task.dueAt).isSame(day, "day")),
        };
      }),
    [tasks, weekStart],
  );

  const selectedFocusTask = focusTaskId ? tasks.find((task) => task.id === focusTaskId) : null;
  const totalSeconds = focusMode === "work" ? focusMinutes * 60 : breakMinutes * 60;
  const progress = totalSeconds ? Math.round(((totalSeconds - secondsLeft) / totalSeconds) * 100) : 0;
  const todayWorkSessions = focusSessions.filter(
    (session) => session.type === "work" && dayjs(session.startedAt).isSame(dayjs(), "day"),
  ).length;

  function resetTaskForm(sectionOverride?: AppSection) {
    const section = sectionOverride ?? activeSection;
    setTaskTitle("");
    setTaskDescription("");
    setTaskCategory(categoryForSection(section));
    setTaskPriority("Medium");
    setTaskDueAt(dayjs().add(1, "hour").format("YYYY-MM-DDTHH:mm"));
  }

  function handleSectionSelect(section: AppSection) {
    setActiveSection(section);
    setTaskCategory(categoryForSection(section));
    if (section === "tasks" || section === "study" || section === "food" || section === "focus" || section === "pm" || section === "workflow") {
      setTaskFilter("All");
    }
  }

  function toggleSectionsSidebar() {
    setSectionsSidebarOpen((open) => {
      const next = !open;
      try {
        window.localStorage.setItem(SECTIONS_SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function toggleAiPanel() {
    setAiPanelOpen((open) => {
      const next = !open;
      try {
        window.localStorage.setItem(AI_PANEL_STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function dismissWelcomePopup(options?: { openSettings?: boolean }) {
    try {
      window.localStorage.setItem(WELCOME_POPUP_STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
    setShowWelcomePopup(false);
    if (options?.openSettings) {
      handleSectionSelect("settings");
    }
  }

  function clearAiOutput() {
    setAiSummary("");
    setActivePlanId(null);
    setErrorText("");
  }

  function resetStudyInputs() {
    setStudySubject("");
    setStudyHours(3);
    setStudyStartDate(dayjs().format("YYYY-MM-DD"));
    setStudyEndDate(dayjs().add(30, "day").format("YYYY-MM-DD"));
  }

  function resetFoodInputs() {
    setFoodGoal("energy");
    setFoodPreference("veg");
    setFoodBudget("₹200/day");
    setFoodStartDate(dayjs().format("YYYY-MM-DD"));
    setFoodEndDate(dayjs().add(7, "day").format("YYYY-MM-DD"));
  }

  function resetCoachInputs() {
    setCoachMessage("");
    setCoachStartDate(dayjs().format("YYYY-MM-DD"));
    setCoachEndDate(dayjs().add(7, "day").format("YYYY-MM-DD"));
  }

  function validateDateRange(label: string, start: string, end: string): string | null {
    const startDay = dayjs(start);
    const endDay = dayjs(end);
    if (!startDay.isValid() || !endDay.isValid()) return `${label}: choose valid start and end dates.`;
    if (endDay.isBefore(startDay, "day")) return `${label}: end date must be on or after start date.`;
    return null;
  }

  function resetAllLocalUiState() {
    resetTaskForm("tasks");
    setTaskFilter("All");
    setCustomDate(dayjs().format("YYYY-MM-DD"));
    resetStudyInputs();
    resetFoodInputs();
    resetCoachInputs();
    setWorkflowGoal("");
    setWorkflowDomain("Product / application from idea to launch");
    setWorkflowDetailLevel("high");
    setPmRagQuestion("");
    clearAiOutput();
    setAiLoading(false);
    setEditingTask(null);
    setEditingSubtask(null);
  }

  function openConfirmDialog(params: {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    onConfirm: () => void;
  }) {
    setConfirmDialog({
      open: true,
      title: params.title,
      message: params.message,
      confirmLabel: params.confirmLabel ?? "OK",
      cancelLabel: params.cancelLabel ?? "Cancel",
      onConfirm: params.onConfirm,
    });
  }

  function closeConfirmDialog() {
    setConfirmDialog((prev) => ({ ...prev, open: false, onConfirm: null }));
  }

  function submitConfirmDialog() {
    const callback = confirmDialog.onConfirm;
    closeConfirmDialog();
    if (callback) callback();
  }

  function confirmClearTaskFilters() {
    openConfirmDialog({
      title: "Reset task filters?",
      message: "This only changes Today/Week/All view. Nothing saved will be deleted.",
      onConfirm: () => {
        setTaskFilter("All");
        setCustomDate(dayjs().format("YYYY-MM-DD"));
      },
    });
  }

  function confirmClearTaskForm() {
    openConfirmDialog({
      title: "Clear add task form?",
      message: "Tasks already on the board stay saved.",
      onConfirm: () => resetTaskForm(),
    });
  }

  function confirmClearStudySection() {
    openConfirmDialog({
      title: "Clear everything saved for Study?",
      message:
        "This deletes all saved study plans, study AI history, and all Study tasks. Your API key is kept.",
      onConfirm: () => {
        clearStudySectionData();
        resetStudyInputs();
        clearAiOutput();
      },
    });
  }

  function confirmClearFoodSection() {
    openConfirmDialog({
      title: "Clear everything saved for Food?",
      message:
        "This deletes all saved food plans, food AI history, and all Food tasks. Your API key is kept.",
      onConfirm: () => {
        clearFoodSectionData();
        resetFoodInputs();
        clearAiOutput();
      },
    });
  }

  function confirmClearCoachSection() {
    openConfirmDialog({
      title: "Clear everything saved for AI Coach?",
      message:
        "This deletes all saved coach plans and coach AI history. Tasks on the board are not removed. Your API key is kept.",
      onConfirm: () => {
        clearCoachSectionData();
        resetCoachInputs();
        clearAiOutput();
      },
    });
  }

  function confirmClearPmSection() {
    openConfirmDialog({
      title: "Clear Product / PM workspace?",
      message:
        "Removes uploaded document chunks, case studies, prioritization, and doc Q&A from this browser. PM-related saved plans and AI history are removed. Tasks stay unless you delete them separately.",
      onConfirm: () => {
        clearPmSectionData();
        setPmRagQuestion("");
        setErrorText("");
      },
    });
  }

  function confirmClearWorkflowSection() {
    openConfirmDialog({
      title: "Clear Workflow Studio?",
      message:
        "Removes all cards, arrows, saved workflow plans, and workflow AI history from this browser. Your API key is kept.",
      onConfirm: () => {
        clearWorkflowSectionData();
        setWorkflowGoal("");
        clearAiOutput();
      },
    });
  }

  function confirmClearFocusHistory() {
    openConfirmDialog({
      title: "Clear all focus session history?",
      message: "Saved pomodoro sessions will be removed. Tasks are not deleted.",
      onConfirm: () => clearFocusHistory(),
    });
  }

  function confirmClearAllSaved() {
    openConfirmDialog({
      title: "Clear ALL saved data in this app?",
      message:
        "This removes every task, plan, focus session log, AI history, PM workspace (uploaded doc chunks and notes), and Workflow Studio graphs from this browser. Your API key and settings (like auto-complete) stay.\n\nExport JSON first if you need a backup. This cannot be undone.",
      confirmLabel: "OK",
      cancelLabel: "Cancel",
      onConfirm: () => {
        clearAllSavedData();
        setActiveSection("tasks");
        resetAllLocalUiState();
      },
    });
  }

  function createTask() {
    if (!taskTitle.trim()) return;
    if (!dayjs(taskDueAt).isValid()) {
      setErrorText("Choose a valid task due date/time.");
      return;
    }
    addTask({
      title: taskTitle.trim(),
      description: taskDescription.trim(),
      category: taskCategory,
      priority: taskPriority,
      dueAt: new Date(taskDueAt).toISOString(),
    });
    resetTaskForm();
  }

  function startFocus(taskId: string) {
    setFocusTaskId(taskId);
    setFocusPaused(false);
    setFocusMode("work");
    setSecondsLeft(focusMinutes * 60);
    setFocusCycleStartedAt(new Date().toISOString());
  }

  function toggleFocusPaused() {
    setFocusPaused((prev) => {
      const next = !prev;
      if (prev && focusMode === "break") {
        setFocusCycleStartedAt(new Date().toISOString());
      }
      return next;
    });
  }

  async function runPmResearch() {
    setErrorText("");
    if (!apiKey.trim()) {
      setErrorText("Add Gemini API key in Settings/API Key first.");
      return;
    }
    const topic = pmWorkspace.topic.trim();
    if (!topic) {
      setErrorText("Enter a topic or initiative first.");
      return;
    }
    setPmResearchLoading(true);
    try {
      const caseRaw = await callGemini(apiKey.trim(), pmCaseStudyPrompt(topic));
      patchPmWorkspace({ caseStudy: caseRaw, prioritization: "", ragAnswer: "", ragQuestion: "" });
      const prioRaw = await callGemini(apiKey.trim(), pmPrioritizationPrompt(topic, caseRaw));
      patchPmWorkspace({ prioritization: prioRaw });
      const combined = `${caseRaw}\n\n${prioRaw}`;
      addAIResult({ mode: "pm", raw: combined, createdAt: new Date().toISOString() });
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "AI request failed.");
    } finally {
      setPmResearchLoading(false);
    }
  }

  async function runPmDocQuestion() {
    setErrorText("");
    if (!apiKey.trim()) {
      setErrorText("Add Gemini API key in Settings/API Key first.");
      return;
    }
    const q = pmRagQuestion.trim();
    if (!q) {
      setErrorText("Enter a question about your document.");
      return;
    }
    if (!pmRagDocument?.chunks.length) {
      setErrorText("Upload a .txt, .md, .pdf, or .docx file first so answers can use your context.");
      return;
    }
    setPmRagLoading(true);
    try {
      const picked = retrieveRelevantChunks(q, pmRagDocument.chunks, 8);
      if (!picked.length) {
        setErrorText("No chunks matched your question. Try different keywords.");
        setPmRagLoading(false);
        return;
      }
      const contextBlock = formatChunksForPrompt(picked);
      const prompt = pmRagAnswerPrompt(q, contextBlock, pmRagStrict);
      const raw = await callGemini(apiKey.trim(), prompt);
      patchPmWorkspace({ ragAnswer: raw, ragQuestion: q });
      addAIResult({ mode: "pm", raw: `Q: ${q}\n\n${raw}`, createdAt: new Date().toISOString() });
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "AI request failed.");
    } finally {
      setPmRagLoading(false);
    }
  }

  async function handlePmDocUpload(file: File | undefined) {
    if (!file) return;
    const name = file.name.toLowerCase();
    const allowed =
      name.endsWith(".txt") ||
      name.endsWith(".md") ||
      name.endsWith(".pdf") ||
      name.endsWith(".docx");
    if (!allowed) {
      setErrorText("Upload a .txt, .md, .pdf, or .docx file for document Q&A.");
      return;
    }
    setErrorText("");
    try {
      const text = await extractPlainTextFromUpload(file);
      const chunks = chunkPlainText(text, file.name);
      if (!chunks.length) {
        setErrorText(
          "No text could be extracted (file empty, or scanned PDF with no text). Try another file or a text-based PDF.",
        );
        return;
      }
      setPmRagDocument({
        fileName: file.name,
        chunks,
        uploadedAt: new Date().toISOString(),
      });
      patchPmWorkspace({ ragAnswer: "", ragQuestion: "" });
    } catch (e) {
      setErrorText(e instanceof Error ? e.message : "Could not read that file.");
    }
  }

  async function runAi(mode: "study" | "food" | "coach") {
    setErrorText("");
    setAiSummary("");
    if (!apiKey.trim()) {
      setErrorText("Add Gemini API key in Settings/API Key first.");
      return;
    }

    let prompt = "";
    if (mode === "study") {
      if (!studySubject.trim()) {
        setErrorText("Enter a subject or exam before generating a study plan.");
        return;
      }
      const rangeError = validateDateRange("Study plan", studyStartDate, studyEndDate);
      if (rangeError) {
        setErrorText(rangeError);
        return;
      }
      prompt = studyPlanPrompt(studySubject, String(Math.max(1, studyHours)), studyStartDate, studyEndDate);
    }
    if (mode === "food") {
      if (!foodGoal.trim()) {
        setErrorText("Enter a food or health goal before generating a meal plan.");
        return;
      }
      const rangeError = validateDateRange("Food plan", foodStartDate, foodEndDate);
      if (rangeError) {
        setErrorText(rangeError);
        return;
      }
      prompt = foodPlanPrompt(foodGoal, foodPreference, foodBudget, foodStartDate, foodEndDate);
    }
    if (mode === "coach") {
      if (!coachMessage.trim()) {
        setErrorText("Tell the coach what you need help planning.");
        return;
      }
      const rangeError = validateDateRange("Coach plan", coachStartDate, coachEndDate);
      if (rangeError) {
        setErrorText(rangeError);
        return;
      }
      prompt = aiCoachPrompt(coachMessage, coachStartDate, coachEndDate);
    }

    setAiLoading(true);
    try {
      const raw = await callGemini(apiKey.trim(), prompt);
      const planId = addSavedPlan(mode, getPlanTitle(raw, mode), raw);
      setAiSummary(raw);
      setActivePlanId(planId);
      addAIResult({ mode, raw, createdAt: new Date().toISOString() });
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "AI request failed.");
    } finally {
      setAiLoading(false);
    }
  }

  async function runWorkflowAi() {
    setErrorText("");
    setAiSummary("");
    if (!apiKey.trim()) {
      setErrorText("Add Gemini API key in Settings/API Key first.");
      return;
    }
    if (!workflowGoal.trim()) {
      setErrorText("Describe what you are building or planning (Workflow goal).");
      return;
    }

    const prompt = workflowGraphPrompt(workflowGoal.trim(), workflowDomain.trim() || "General work", workflowDetailLevel);
    setAiLoading(true);
    try {
      const raw = await callGemini(apiKey.trim(), prompt);
      const payload = parseWorkflowAiJson(raw);
      const { nodes, edges } = buildWorkflowGraphFromPayload(payload);
      setWorkflowFromAi(nodes, edges, payload.workflowTitle || "Workflow");
      const planId = addSavedPlan("workflow", getPlanTitle(raw, "workflow"), raw);
      setAiSummary(raw);
      setActivePlanId(planId);
      addAIResult({ mode: "workflow", raw, createdAt: new Date().toISOString() });
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "AI request failed.");
    } finally {
      setAiLoading(false);
    }
  }

  function exportJson() {
    const payload = JSON.stringify(
      {
        tasks,
        focusSessions,
        aiResults,
        savedPlans,
        pmRagDocument,
        pmWorkspace,
        pmRagStrict,
        workflowMeta,
        workflowNodes,
        workflowEdges,
        exportedAt: new Date().toISOString(),
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ai-life-planner-export.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function addPlanToBoard(plan: SavedPlan) {
    const generatedTasks = planToTasks(plan);
    if (!generatedTasks.length) {
      setErrorText("Could not find task-like lines in this plan.");
      return;
    }
    addTasks(generatedTasks);
    markPlanAddedToTasks(plan.id);
    setErrorText("");
  }

  function addPmInfoAsTask(kind: "case" | "prioritization" | "rag") {
    const researchTopic = pmWorkspace.topic.trim() || "PM";
    const body =
      kind === "case"
        ? pmWorkspace.caseStudy.trim()
        : kind === "prioritization"
          ? pmWorkspace.prioritization.trim()
          : pmWorkspace.ragAnswer.trim();
    if (!body) {
      setErrorText("Nothing to add yet for this section.");
      return;
    }
    const labels = { case: "Case study & patterns", prioritization: "Prioritization", rag: "Document Q&A" } as const;

    const titleSuffix =
      kind === "rag"
        ? (() => {
            const raw = pmRagDocument?.fileName?.trim();
            if (raw) return raw.replace(/^.*[/\\]/, "");
            return "Uploaded document";
          })()
        : researchTopic;

    const qForTask = (pmWorkspace.ragQuestion || pmRagQuestion).trim();
    const description =
      kind === "rag" && qForTask ? `Question:\n${qForTask}\n\n---\n\n${body}` : body;

    const title = `Info: ${labels[kind]} — ${titleSuffix}`.slice(0, 200);
    addTask({
      title,
      description,
      category: "Work",
      priority: "Medium",
      dueAt: dayjs().hour(9).minute(0).second(0).toISOString(),
      subtasks: [],
    });
    setErrorText("");
  }

  function addPmResearchCombinedAsTask() {
    const caseT = pmWorkspace.caseStudy.trim();
    const prioT = pmWorkspace.prioritization.trim();
    if (!caseT && !prioT) {
      setErrorText("Run research first — need case study and/or prioritization.");
      return;
    }
    const topicBit = pmWorkspace.topic.trim() || "PM";
    const description = [
      caseT ? `CASE STUDIES AND PATTERNS\n\n${caseT}` : "",
      prioT ? `PRIORITIZATION\n\n${prioT}` : "",
    ]
      .filter(Boolean)
      .join("\n\n---\n\n");
    addTask({
      title: `PM research — ${topicBit}`.slice(0, 200),
      description,
      category: "Work",
      priority: "High",
      dueAt: dayjs().hour(9).minute(0).second(0).toISOString(),
      subtasks: [],
    });
    setErrorText("");
  }

  function downloadPmResearchPdfOnly() {
    const caseT = pmWorkspace.caseStudy.trim();
    const prioT = pmWorkspace.prioritization.trim();
    if (!caseT && !prioT) {
      setErrorText("Nothing to export — run PM research first.");
      return;
    }
    exportPmResearchPdf({
      topic: pmWorkspace.topic.trim(),
      caseStudy: caseT,
      prioritization: prioT,
    });
    setErrorText("");
  }

  function togglePmExportSelection(key: PmExportKey) {
    setPmExportSelection((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function selectedPmExportPayload() {
    const topic = pmExportSelection.topic ? pmWorkspace.topic.trim() : "";
    const caseStudy = pmExportSelection.caseStudy ? pmWorkspace.caseStudy.trim() : "";
    const prioritization = pmExportSelection.prioritization ? pmWorkspace.prioritization.trim() : "";
    const ragFileName = pmExportSelection.ragFileName ? pmRagDocument?.fileName?.trim() ?? "" : "";
    const ragQuestion = pmExportSelection.ragQuestion ? pmWorkspace.ragQuestion.trim() : "";
    const ragAnswer = pmExportSelection.ragAnswer ? pmWorkspace.ragAnswer.trim() : "";
    return { topic, caseStudy, prioritization, ragFileName, ragQuestion, ragAnswer };
  }

  function exportSelectedPmPdf() {
    const selected = selectedPmExportPayload();
    const hasAny = Object.values(selected).some((value) => value.length > 0);
    if (!hasAny) {
      setErrorText("Select at least one PM section with content to export.");
      return;
    }
    exportPmWorkspacePdf(selected);
    setErrorText("");
  }

  async function exportSelectedPmWord() {
    const selected = selectedPmExportPayload();
    const hasAny = Object.values(selected).some((value) => value.length > 0);
    if (!hasAny) {
      setErrorText("Select at least one PM section with content to export.");
      return;
    }
    await exportPmWorkspaceWord(selected);
    setErrorText("");
  }

  async function importJsonBackup(file: File) {
    try {
      const text = await file.text();
      const backup = JSON.parse(text) as PlannerBackup;
      importBackup(backup);
      setErrorText("");
    } catch {
      setErrorText("Could not import this JSON backup.");
    }
  }

  function renderAiAssistantBlocks(): ReactNode {
    return (
      <>
        {showPmAiPanel ? (
            <div className="space-y-3 rounded-lg border border-violet-400/30 bg-slate-950/40 p-3 text-sm">
            <p className="text-violet-300">Product / PM workspace</p>
            <p className="text-xs text-slate-500">
              Topic, case studies, prioritization, and optional doc Q&amp;A (upload .txt, .md, .pdf, or .docx).
            </p>
            <input
              value={pmWorkspace.topic}
              onChange={(event) => patchPmWorkspace({ topic: event.target.value })}
              placeholder="Topic or initiative (e.g. onboarding redesign)"
              className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void runPmResearch()}
                disabled={pmResearchLoading}
                className="rounded-md border border-violet-400/50 px-2 py-1 text-violet-100 hover:bg-violet-500/10 disabled:opacity-50"
              >
                {pmResearchLoading ? "Researching…" : "Research (case + prioritization)"}
              </button>
              <button
                type="button"
                onClick={() => handleSectionSelect("pm")}
                className="rounded-md border border-slate-600 px-2 py-1 text-slate-300 hover:bg-slate-800"
              >
                Open PM view
              </button>
            </div>
            <label className="block text-xs text-slate-400">
              Upload context (.txt, .md, .pdf, .docx)
              <input
                type="file"
                accept=".txt,.md,.pdf,.docx,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="mt-1 block w-full text-xs file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-1"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  void handlePmDocUpload(file);
                  event.target.value = "";
                }}
              />
            </label>
            {pmRagDocument ? (
              <p className="text-xs text-slate-400">
                Loaded: {pmRagDocument.fileName} — {pmRagDocument.chunks.length} chunks
                <button
                  type="button"
                  onClick={() => {
                    clearPmRag();
                    patchPmWorkspace({ ragAnswer: "", ragQuestion: "" });
                  }}
                  className="ml-2 rounded border border-slate-600 px-2 py-0.5 text-slate-300 hover:bg-slate-800"
                >
                  Remove doc
                </button>
              </p>
            ) : null}
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={pmRagStrict}
                onChange={(event) => setPmRagStrict(event.target.checked)}
              />
              Strict RAG (answers only from uploaded doc)
            </label>
            <textarea
              value={pmRagQuestion}
              onChange={(event) => setPmRagQuestion(event.target.value)}
              placeholder="Question about your uploaded document…"
              className="min-h-20 w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void runPmDocQuestion()}
                disabled={pmRagLoading}
                className="rounded-md border border-violet-400/50 px-2 py-1 text-violet-100 hover:bg-violet-500/10 disabled:opacity-50"
              >
                {pmRagLoading ? "Asking…" : "Ask document"}
              </button>
              <button
                type="button"
                onClick={confirmClearPmSection}
                className="rounded-md border border-slate-600 px-2 py-1 text-slate-300 hover:bg-slate-800"
              >
                Clear all PM
              </button>
            </div>
            </div>
          ) : null}

          {showStudyAiPanel ? (
            <div className="space-y-3 rounded-lg border border-slate-700 bg-slate-950/40 p-3 text-sm">
              <p className="text-cyan-300">Study Planner</p>
            <input
              value={studySubject}
              onChange={(event) => setStudySubject(event.target.value)}
              placeholder="Subject / Exam"
              className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
            />
            <input
              type="number"
              min={1}
              value={studyHours}
              onChange={(event) => setStudyHours(Number(event.target.value))}
              placeholder="Hours per day"
              className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-400">
                Start date
                <input
                  type="date"
                  value={studyStartDate}
                  onChange={(event) => setStudyStartDate(event.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
                />
              </label>
              <label className="text-xs text-slate-400">
                End date
                <input
                  type="date"
                  value={studyEndDate}
                  onChange={(event) => setStudyEndDate(event.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => runAi("study")}
                disabled={aiLoading}
                className="rounded-md border border-cyan-300/50 px-2 py-1 hover:bg-cyan-500/10 disabled:opacity-50"
              >
                {aiLoading ? "Generating…" : "Generate Study Plan"}
              </button>
              <button
                type="button"
                onClick={confirmClearStudySection}
                className="rounded-md border border-slate-600 px-2 py-1 text-slate-300 hover:bg-slate-800"
              >
                Clear Study
              </button>
            </div>
          </div>
          ) : null}

          {showFoodAiPanel ? (
          <div className="space-y-3 rounded-lg border border-slate-700 bg-slate-950/40 p-3 text-sm">
            <p className="text-cyan-300">Food / Diet Planner</p>
            <input
              value={foodGoal}
              onChange={(event) => setFoodGoal(event.target.value)}
              placeholder="Goal"
              className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
            />
            <input
              value={foodPreference}
              onChange={(event) => setFoodPreference(event.target.value)}
              placeholder="Preference"
              className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
            />
            <input
              value={foodBudget}
              onChange={(event) => setFoodBudget(event.target.value)}
              placeholder="Budget"
              className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-400">
                Start date
                <input
                  type="date"
                  value={foodStartDate}
                  onChange={(event) => setFoodStartDate(event.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
                />
              </label>
              <label className="text-xs text-slate-400">
                End date
                <input
                  type="date"
                  value={foodEndDate}
                  onChange={(event) => setFoodEndDate(event.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => runAi("food")}
                disabled={aiLoading}
                className="rounded-md border border-cyan-300/50 px-2 py-1 hover:bg-cyan-500/10 disabled:opacity-50"
              >
                {aiLoading ? "Generating…" : "Generate Food Plan"}
              </button>
              <button
                type="button"
                onClick={confirmClearFoodSection}
                className="rounded-md border border-slate-600 px-2 py-1 text-slate-300 hover:bg-slate-800"
              >
                Clear Food
              </button>
            </div>
          </div>
          ) : null}

          {showCoachAiPanel ? (
          <div className="space-y-3 rounded-lg border border-slate-700 bg-slate-950/40 p-3 text-sm">
            <p className="text-cyan-300">General AI Coach</p>
            <textarea
              value={coachMessage}
              onChange={(event) => setCoachMessage(event.target.value)}
              placeholder='e.g. "I have 3 hours, plan my day"'
              className="min-h-24 w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-400">
                Start date
                <input
                  type="date"
                  value={coachStartDate}
                  onChange={(event) => setCoachStartDate(event.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
                />
              </label>
              <label className="text-xs text-slate-400">
                End date
                <input
                  type="date"
                  value={coachEndDate}
                  onChange={(event) => setCoachEndDate(event.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => runAi("coach")}
                disabled={aiLoading}
                className="rounded-md border border-cyan-300/50 px-2 py-1 hover:bg-cyan-500/10 disabled:opacity-50"
              >
                {aiLoading ? "Generating…" : "Ask Coach"}
              </button>
              <button
                type="button"
                onClick={confirmClearCoachSection}
                className="rounded-md border border-slate-600 px-2 py-1 text-slate-300 hover:bg-slate-800"
              >
                Clear Coach
              </button>
            </div>
          </div>
          ) : null}

          {showWorkflowAiPanel ? (
          <div className="space-y-3 rounded-lg border border-emerald-400/25 bg-slate-950/40 p-3 text-sm">
            <p className="text-emerald-300">Workflow builder (n8n-style)</p>
            <p className="text-xs text-slate-500">
              AI returns JSON steps with inputs/outputs and dependencies. The canvas turns them into draggable cards and
              arrows; extend with manual steps and custom links.
            </p>
            <textarea
              value={workflowGoal}
              onChange={(event) => setWorkflowGoal(event.target.value)}
              placeholder="Describe the outcome: e.g. ship a mobile app MVP, run a technical migration, deliver a PRD + roadmap…"
              className="min-h-20 w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-xs"
            />
            <label className="block text-xs text-slate-400">
              Domain / lens
              <select
                value={workflowDomain}
                onChange={(event) => setWorkflowDomain(event.target.value)}
                className="mt-1 w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
              >
                <option value="Product / application from idea to launch">Product / application (idea → launch)</option>
                <option value="Technical engineering / platform work">Technical / platform engineering</option>
                <option value="Product management rituals and discovery">PM / discovery & rituals</option>
                <option value="Research paper or certification prep">Study / certification</option>
                <option value="General — adapt to the goal">General (infer from goal)</option>
              </select>
            </label>
            <fieldset className="space-y-1 text-xs text-slate-400">
              <legend className="text-slate-500">Detail level</legend>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="wf-detail"
                  checked={workflowDetailLevel === "high"}
                  onChange={() => setWorkflowDetailLevel("high")}
                />
                High — many concrete steps, artifacts, handoffs
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="wf-detail"
                  checked={workflowDetailLevel === "low"}
                  onChange={() => setWorkflowDetailLevel("low")}
                />
                Low — fewer strategic phases / milestones
              </label>
            </fieldset>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void runWorkflowAi()}
                disabled={aiLoading}
                className="rounded-md border border-emerald-400/55 px-2 py-1 text-emerald-100 hover:bg-emerald-500/10 disabled:opacity-50"
              >
                {aiLoading ? "Generating…" : "Generate workflow"}
              </button>
              <button
                type="button"
                onClick={confirmClearWorkflowSection}
                className="rounded-md border border-slate-600 px-2 py-1 text-slate-300 hover:bg-slate-800"
              >
                Clear workflow
              </button>
            </div>
          </div>
          ) : null}

          <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3 text-xs text-slate-300">
            <p className="mb-2 text-cyan-300">Settings + API Key</p>
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder="Paste Gemini API key"
              className="w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1"
            />
            {aiLoading || pmResearchLoading || pmRagLoading ? (
              <p className="mt-2 text-cyan-200">Generating plan…</p>
            ) : null}
            {errorText ? <p className="mt-2 text-red-300">{errorText}</p> : null}
            {aiSummary ? (
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap gap-2">
                  {activePlanId ? (
                    (() => {
                      const plan = savedPlans.find((item) => item.id === activePlanId);
                      if (!plan) return null;
                      if (plan.mode === "workflow") {
                        return (
                          <p className="text-[10px] text-slate-500">
                            Workflow JSON is on the canvas — use <strong className="text-slate-400">Add all to task board</strong>{" "}
                            in Workflow Studio.
                          </p>
                        );
                      }
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            addPlanToBoard(plan);
                          }}
                          className="rounded-md border border-green-400/60 px-2 py-1 text-green-300 hover:bg-green-500/10"
                        >
                          Add Plan to Board
                        </button>
                      );
                    })()
                  ) : null}
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(aiSummary)}
                    className="rounded-md border border-cyan-300/40 px-2 py-1 text-cyan-200 hover:bg-cyan-500/10"
                  >
                    Copy
                  </button>
                </div>
                <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md bg-slate-950/70 p-2 text-green-300">
                  {aiSummary}
                </pre>
              </div>
            ) : null}
          </div>

          {!isSettingsMainSection ? (
          <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3 text-xs text-slate-300">
            <p className="mb-2 text-cyan-300">Recent AI Suggestions</p>
            <div className="max-h-40 space-y-2 overflow-y-auto pr-1">
              {filteredAiResultsForSection.slice(0, 6).map((result, index) => (
                <div key={`${result.createdAt}_${index}`} className="rounded-md border border-slate-700 p-2">
                  <p className="text-cyan-200">{result.mode.toUpperCase()}</p>
                  <pre className="whitespace-pre-wrap">{result.raw}</pre>
                </div>
              ))}
              {!filteredAiResultsForSection.length ? <p>No suggestions yet.</p> : null}
            </div>
          </div>
          ) : null}

          {showAllAiPanels ? (
          <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3 text-xs text-slate-300">
            <p className="mb-2 flex items-center gap-2 text-cyan-300">
              <Download size={14} /> Why this is not just Gemini
            </p>
            <p>
              Gemini is the brain. This planner is the system: persistent tasks, subtasks, focus sessions, and actionable workflows.
              Optional PM doc chunks are stored locally and passed into each Q&amp;A request—they are not Gemini memory.
            </p>
          </div>
          ) : null}
      </>
    );
  }

  return (
    <main className="min-h-screen bg-[#080c12] text-slate-100">
      {!hydrationSafe ? (
        <div
          className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#080c12] px-6 text-slate-500"
          aria-busy="true"
          aria-live="polite"
        >
          <div className="h-12 w-56 animate-pulse rounded-lg bg-slate-800/80" />
          <div className="h-4 w-40 animate-pulse rounded bg-slate-800/60" />
          <p className="text-sm text-slate-600">Loading…</p>
        </div>
      ) : (
        <>
      {!workflowFocusMode && (
        <>
      <header className="sticky top-0 z-20 border-b border-cyan-400/20 bg-slate-900/70 px-6 py-4 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1700px] flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="font-mono text-lg font-semibold tracking-wider text-cyan-300">AI PM PLANNER</h1>
            <Link
              href="/"
              className="text-[11px] text-slate-500 underline-offset-2 hover:text-cyan-400/90 hover:underline"
            >
              Start page
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => handleSectionSelect("settings")}
              className="rounded-md border border-cyan-300/30 px-3 py-1 hover:bg-cyan-500/10"
            >
              API Key
            </button>
            <button
              type="button"
              onClick={() => handleSectionSelect("settings")}
              className="rounded-md border border-cyan-300/30 px-3 py-1 hover:bg-cyan-500/10"
            >
              Settings
            </button>
            <button
              type="button"
              onClick={() => exportToPdf(plannerExportPayload)}
              className="rounded-md border border-cyan-300/30 px-3 py-1 hover:bg-cyan-500/10"
              title="Sections: Main tasks, Subtasks, PM workspace, Saved AI plans, Focus"
            >
              Export PDF
            </button>
            <button
              type="button"
              onClick={() => void exportToWord(plannerExportPayload)}
              className="rounded-md border border-cyan-300/30 px-3 py-1 hover:bg-cyan-500/10"
              title="Sections: Main tasks, Subtasks, PM workspace, Saved AI plans, Focus"
            >
              Export Word
            </button>
            <button
              type="button"
              onClick={exportJson}
              className="rounded-md border border-cyan-300/30 px-3 py-1 hover:bg-cyan-500/10"
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={confirmClearAllSaved}
              className="rounded-md border border-red-400/50 px-3 py-1 text-red-300 hover:bg-red-500/15"
            >
              Clear all saved
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-500/50 px-3 py-1 text-slate-200 hover:bg-slate-800/90"
              title="Return to start page"
            >
              <LogOut size={14} aria-hidden />
              Log out
            </Link>
          </div>
        </div>
        <div className="mx-auto mt-3 grid w-full max-w-[1700px] grid-cols-2 gap-2 text-xs md:grid-cols-4">
          <div className="rounded-md border border-cyan-400/20 bg-slate-950/50 px-3 py-2">✅ {doneToday} done today</div>
          <div className="rounded-md border border-cyan-400/20 bg-slate-950/50 px-3 py-2">🔥 {streak}-day streak</div>
          <div className="rounded-md border border-cyan-400/20 bg-slate-950/50 px-3 py-2">
            ⏱️ {Math.floor(focusedMinutes / 60)}h {focusedMinutes % 60}m focused
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveSection("tasks");
              setTaskFilter("Pending");
              setTaskCategory("Work");
            }}
            className="rounded-md border border-cyan-400/20 bg-slate-950/50 px-3 py-2 text-left hover:bg-cyan-500/10"
          >
            📋 {pendingCount} pending
          </button>
        </div>
      </header>

      <section className="mx-auto grid w-full max-w-[1700px] grid-cols-12 gap-4 p-4 xl:gap-5">
        <aside
          className={`col-span-12 flex flex-col rounded-xl border border-cyan-400/20 bg-slate-900/50 p-3 backdrop-blur md:p-4 ${navColumnClass} min-h-0 min-w-0`}
        >
          <div className="mb-2 flex items-center justify-between gap-2 md:mb-3">
            {sectionsSidebarOpen ? (
              <p className="text-sm font-medium text-cyan-300">Sections</p>
            ) : (
              <span className="hidden w-0 shrink-0 md:block" aria-hidden />
            )}
            <button
              type="button"
              onClick={toggleSectionsSidebar}
              title={sectionsSidebarOpen ? "Hide sections sidebar" : "Show sections sidebar"}
              className="ml-auto inline-flex shrink-0 items-center justify-center rounded-md border border-cyan-400/35 p-2 text-cyan-200 hover:bg-cyan-500/10"
            >
              {sectionsSidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}
            </button>
          </div>
          <div
            className={`flex min-h-0 flex-1 flex-col gap-2 ${!sectionsSidebarOpen ? "md:items-stretch" : ""}`}
          >
            {[
              { key: "tasks", icon: ListChecks, label: "All Tasks" },
              { key: "pm", icon: Briefcase, label: "PM Workspace" },
              { key: "workflow", icon: GitBranch, label: "Workflow Studio" },
              { key: "study", icon: GraduationCap, label: "Study Mode" },
              { key: "food", icon: Salad, label: "Food Planner" },
              { key: "focus", icon: Timer, label: "Focus Sessions" },
              { key: "weekly", icon: CalendarDays, label: "Weekly View" },
              { key: "settings", icon: Settings, label: "Settings" },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.key;
              const compact = !sectionsSidebarOpen;
              return (
                <button
                  type="button"
                  key={item.key}
                  title={item.label}
                  onClick={() => handleSectionSelect(item.key as AppSection)}
                  className={`flex w-full items-center gap-2 rounded-md py-2 text-left text-sm transition ${
                    compact ? "md:justify-center md:px-2" : "px-3"
                  } ${
                    active
                      ? "bg-cyan-500/20 text-cyan-200 shadow-[0_0_16px_rgba(0,212,255,0.2)]"
                      : "hover:bg-slate-800"
                  }`}
                >
                  <Icon size={16} className="shrink-0" />
                  <span className={compact ? "md:sr-only" : ""}>{item.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        <section
          className={`col-span-12 rounded-xl border border-cyan-400/20 bg-slate-900/50 p-4 backdrop-blur ${mainColumnClass} min-h-0 min-w-0 md:max-h-[calc(100vh-7rem)] md:overflow-y-auto`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-cyan-300">
              {activeSection === "study"
                ? "Study Plans"
                : activeSection === "food"
                  ? "Food Plans"
                  : activeSection === "focus"
                    ? "Focus Sessions"
                    : activeSection === "pm"
                      ? "Product / PM workspace"
                    : activeSection === "weekly"
                      ? "Weekly View"
                      : activeSection === "settings"
                        ? "Settings"
                        : activeSection === "workflow"
                          ? "Workflow Studio"
                          : "Main Task Board"}
            </h2>
            <div
              className={`flex flex-wrap items-center gap-2 text-xs ${
                activeSection === "weekly" || activeSection === "settings" || activeSection === "workflow" ? "hidden" : ""
              }`}
            >
              {(["Today", "Week", "All", "Pending", "Custom"] as const).map((mode) => (
                <button
                  type="button"
                  key={mode}
                  onClick={() => setTaskFilter(mode)}
                  className={`rounded-md border px-3 py-1 ${
                    taskFilter === mode ? "border-cyan-300 bg-cyan-500/20" : "border-slate-600 hover:bg-slate-800"
                  }`}
                >
                  {mode}
                </button>
              ))}
              {taskFilter === "Custom" ? (
                <input
                  type="date"
                  value={customDate}
                  onChange={(event) => setCustomDate(event.target.value)}
                  className="rounded-md border border-slate-600 bg-slate-950 px-2 py-1"
                />
              ) : null}
              <button
                type="button"
                onClick={confirmClearTaskFilters}
                className="rounded-md border border-slate-600 px-3 py-1 text-slate-300 hover:bg-slate-800"
              >
                Clear Filter
              </button>
            </div>
          </div>

          {activeSection === "pm" ? (
            <div className="mb-4 space-y-3 rounded-lg border border-violet-400/25 bg-slate-950/40 p-3">
              <p className="text-xs leading-relaxed text-slate-400">
                PM workspace is split into sections below. <strong className="text-slate-300">Add to board</strong> creates tasks <strong className="text-slate-300">without subtasks</strong>. Case study / prioritization titles use your <strong className="text-slate-300">research topic</strong>; <strong className="text-slate-300">Document Q&amp;A</strong> titles use the <strong className="text-slate-300">uploaded file name</strong> (RAG source), not the topic field — your question is stored in the task description.{" "}
                <strong className="text-slate-300">Download PM research PDF</strong> is only case study + prioritization. <strong className="text-slate-300">Export PDF / Word</strong> (header) includes <strong className="text-slate-300">Question</strong> and <strong className="text-slate-300">Answer</strong> together under Document Q&amp;A for the same upload. Stay on this tab after adding; open <strong className="text-slate-300">All Tasks</strong> to see everything.
              </p>
              <div className="flex flex-wrap gap-2 rounded-lg border border-violet-500/25 bg-slate-900/60 p-2">
                <button
                  type="button"
                  onClick={addPmResearchCombinedAsTask}
                  className="rounded-md border border-green-400/55 bg-green-500/10 px-3 py-1.5 text-xs font-medium text-green-200 hover:bg-green-500/20"
                >
                  Add case + prioritization (1 task)
                </button>
                <button
                  type="button"
                  onClick={downloadPmResearchPdfOnly}
                  className="rounded-md border border-cyan-400/50 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/15"
                >
                  Download PM research PDF
                </button>
                <button
                  type="button"
                  onClick={confirmClearPmSection}
                  className="rounded-md border border-red-400/50 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/10"
                >
                  Clear all PM workspace data
                </button>
              </div>

              <div className="space-y-2 rounded-lg border border-violet-500/25 bg-slate-900/60 p-3">
                <p className="text-xs font-medium text-violet-200">Select PM sections to export</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    { key: "topic", label: "Topic", hasContent: !!pmWorkspace.topic.trim() },
                    { key: "caseStudy", label: "Case studies & patterns", hasContent: !!pmWorkspace.caseStudy.trim() },
                    { key: "prioritization", label: "Prioritization", hasContent: !!pmWorkspace.prioritization.trim() },
                    { key: "ragFileName", label: "RAG source file", hasContent: !!pmRagDocument?.fileName?.trim() },
                    { key: "ragQuestion", label: "RAG question", hasContent: !!pmWorkspace.ragQuestion.trim() },
                    { key: "ragAnswer", label: "RAG answer", hasContent: !!pmWorkspace.ragAnswer.trim() },
                  ].map((option) => (
                    <label
                      key={option.key}
                      className={`flex items-center gap-2 rounded-md border px-2 py-1 text-xs ${
                        option.hasContent
                          ? "border-slate-600 text-slate-200"
                          : "border-slate-700 text-slate-500"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={pmExportSelection[option.key as PmExportKey]}
                        onChange={() => togglePmExportSelection(option.key as PmExportKey)}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={exportSelectedPmPdf}
                    className="rounded-md border border-cyan-400/50 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/15"
                  >
                    Export selected to PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void exportSelectedPmWord()}
                    className="rounded-md border border-cyan-400/50 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/15"
                  >
                    Export selected to Word
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="overflow-hidden rounded-lg border border-slate-700 bg-slate-900/40">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium text-violet-200 hover:bg-slate-800/80"
                    onClick={() => setPmSectionOpen((o) => ({ ...o, case: !o.case }))}
                  >
                    <span>1. Case studies &amp; patterns</span>
                    <span className="text-xs text-slate-400">{pmSectionOpen.case ? "Hide ▲" : "Show ▼"}</span>
                  </button>
                  {pmSectionOpen.case ? (
                    <div className="space-y-2 border-t border-slate-700 p-3">
                      {pmWorkspace.caseStudy ? (
                        <>
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => addPmInfoAsTask("case")}
                              className="rounded-md border border-green-400/50 px-2 py-1 text-xs text-green-300 hover:bg-green-500/10"
                            >
                              Add this section to board (info)
                            </button>
                          </div>
                          <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-700 bg-slate-950/70 p-3 text-xs text-slate-200">
                            {pmWorkspace.caseStudy}
                          </pre>
                        </>
                      ) : (
                        <p className="text-sm text-slate-500">Run <strong>Research</strong> in the AI panel to fill this section.</p>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="overflow-hidden rounded-lg border border-slate-700 bg-slate-900/40">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium text-violet-200 hover:bg-slate-800/80"
                    onClick={() => setPmSectionOpen((o) => ({ ...o, prio: !o.prio }))}
                  >
                    <span>2. Prioritization</span>
                    <span className="text-xs text-slate-400">{pmSectionOpen.prio ? "Hide ▲" : "Show ▼"}</span>
                  </button>
                  {pmSectionOpen.prio ? (
                    <div className="space-y-2 border-t border-slate-700 p-3">
                      {pmWorkspace.prioritization ? (
                        <>
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => addPmInfoAsTask("prioritization")}
                              className="rounded-md border border-green-400/50 px-2 py-1 text-xs text-green-300 hover:bg-green-500/10"
                            >
                              Add this section to board (info)
                            </button>
                          </div>
                          <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-700 bg-slate-950/70 p-3 text-xs text-slate-200">
                            {pmWorkspace.prioritization}
                          </pre>
                        </>
                      ) : (
                        <p className="text-sm text-slate-500">Appears after research completes.</p>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="overflow-hidden rounded-lg border border-slate-700 bg-slate-900/40">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium text-violet-200 hover:bg-slate-800/80"
                    onClick={() => setPmSectionOpen((o) => ({ ...o, rag: !o.rag }))}
                  >
                    <span>3. Document Q&amp;A (RAG)</span>
                    <span className="text-xs text-slate-400">{pmSectionOpen.rag ? "Hide ▲" : "Show ▼"}</span>
                  </button>
                  {pmSectionOpen.rag ? (
                    <div className="space-y-2 border-t border-slate-700 p-3">
                      {pmWorkspace.ragQuestion || pmWorkspace.ragAnswer ? (
                        <>
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => addPmInfoAsTask("rag")}
                              className="rounded-md border border-green-400/50 px-2 py-1 text-xs text-green-300 hover:bg-green-500/10 disabled:opacity-40"
                              disabled={!pmWorkspace.ragAnswer.trim()}
                            >
                              Add this answer to board (info)
                            </button>
                          </div>
                          {pmWorkspace.ragQuestion ? (
                            <div>
                              <p className="mb-1 text-xs font-medium text-slate-400">Question (same doc)</p>
                              <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-600 bg-slate-950/70 p-3 text-xs text-slate-300">
                                {pmWorkspace.ragQuestion}
                              </pre>
                            </div>
                          ) : null}
                          {pmWorkspace.ragAnswer ? (
                            <div>
                              <p className="mb-1 text-xs font-medium text-slate-400">Answer</p>
                              <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-700 bg-slate-950/70 p-3 text-xs text-slate-200">
                                {pmWorkspace.ragAnswer}
                              </pre>
                            </div>
                          ) : null}
                        </>
                      ) : (
                        <p className="text-sm text-slate-500">
                          Upload .txt, .md, .pdf, or .docx and use Ask document in the AI panel.
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs text-slate-400">
                Tip: keep only required sections checked before export to share focused PM research.
              </div>
            </div>
          ) : null}

          {activeSection === "study" || activeSection === "food" ? (
            <div className="mb-4 space-y-3 rounded-lg border border-slate-700 bg-slate-950/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-300">
                  Saved {activeSection === "study" ? "study" : "food"} plans. Convert any plan into actionable tasks.
                </p>
                <button
                  onClick={activeSection === "study" ? confirmClearStudySection : confirmClearFoodSection}
                  className="rounded-md border border-red-400/50 px-2 py-1 text-xs text-red-300 hover:bg-red-500/10"
                >
                  Clear all {activeSection === "study" ? "Study" : "Food"} saved
                </button>
              </div>
              {savedPlans.filter((plan) => plan.mode === activeSection).length ? null : (
                <p className="rounded-md border border-dashed border-slate-700 p-3 text-sm text-slate-400">
                  No saved plans yet. Generate one from the AI Assistant.
                </p>
              )}
              {savedPlans
                .filter((plan) => plan.mode === activeSection)
                .map((plan) => (
                  <article key={plan.id} className="rounded-lg border border-cyan-400/20 bg-slate-900/60 p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-cyan-200">{plan.title}</p>
                        <p className="text-xs text-slate-400">{dayjs(plan.createdAt).format("DD MMM YYYY, hh:mm A")}</p>
                      </div>
                      <div className="flex gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => addPlanToBoard(plan)}
                          className="rounded-md border border-green-400/60 px-2 py-1 text-green-300 hover:bg-green-500/10"
                        >
                          Add to Board ({planToTasks(plan).length})
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSavedPlan(plan.id)}
                          className="rounded-md border border-red-400/60 px-2 py-1 text-red-300 hover:bg-red-500/10"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    {plan.addedToTasksAt ? (
                      <p className="mb-2 text-xs text-green-300">
                        Added to tasks {dayjs(plan.addedToTasksAt).format("DD MMM, hh:mm A")}
                      </p>
                    ) : null}
                    <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md bg-slate-950/70 p-3 text-xs text-slate-200">
                      {plan.content}
                    </pre>
                  </article>
                ))}
            </div>
          ) : null}

          {activeSection === "workflow" && !workflowImmersive ? (
            <div className="mb-4 space-y-3">
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={confirmClearWorkflowSection}
                  className="rounded-md border border-red-400/45 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10"
                >
                  Clear workflow data
                </button>
              </div>
              <WorkflowStudio />
            </div>
          ) : null}

          {activeSection === "weekly" ? (
            <div className="mb-4 space-y-3">
              <div className="rounded-lg border border-cyan-400/20 bg-slate-950/40 p-3 text-sm text-slate-300">
                Calendar range: {weekStart.format("DD MMM YYYY")} to {weekEnd.format("DD MMM YYYY")}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {weeklyGroups.map((group) => (
                  <div key={group.label} className="rounded-lg border border-slate-700 bg-slate-950/40 p-3">
                    <p className="mb-2 text-sm font-medium text-cyan-300">{group.label}</p>
                    {group.tasks.length ? (
                      <div className="space-y-2">
                        {group.tasks.map((task) => (
                          <div key={task.id} className="rounded-md border border-slate-700 p-2 text-xs">
                            <p className="text-slate-100">{task.title}</p>
                            <p className="text-slate-400">
                              {task.category} • {task.priority} • Start {dayjs(task.createdAt).format("DD MMM YYYY")} • End{" "}
                              {dayjs(task.dueAt).format("DD MMM YYYY")}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">No tasks planned.</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {activeSection === "focus" ? (
            <div className="mb-4 rounded-lg border border-slate-700 bg-slate-950/40 p-3">
              <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="grid flex-1 gap-2 text-xs md:grid-cols-3">
                  <div className="rounded-md border border-slate-700 p-3">Today sessions: {todayWorkSessions}</div>
                  <div className="rounded-md border border-slate-700 p-3">Total focused: {focusedMinutes} min</div>
                  <div className="rounded-md border border-slate-700 p-3">
                    Work/break: {focusMinutes}/{breakMinutes} min
                  </div>
                </div>
                <button
                  type="button"
                  onClick={confirmClearFocusHistory}
                  className="shrink-0 rounded-md border border-red-400/50 px-3 py-2 text-xs text-red-300 hover:bg-red-500/10"
                >
                  Clear focus history
                </button>
              </div>
              <div className="max-h-56 space-y-2 overflow-y-auto">
                {focusSessions.slice(0, 12).map((session) => (
                  <div key={session.id} className="rounded-md border border-slate-700 p-2 text-xs text-slate-300">
                    {session.type.toUpperCase()} • {session.taskTitle} • {session.durationMinutes} min •{" "}
                    {dayjs(session.startedAt).format("DD MMM, hh:mm A")}
                  </div>
                ))}
                {!focusSessions.length ? <p className="text-sm text-slate-400">No focus sessions yet.</p> : null}
              </div>
            </div>
          ) : null}

          {activeSection === "settings" ? (
            <div className="mb-4 space-y-4 rounded-lg border border-slate-700 bg-slate-950/40 p-3">
              <label className="block text-sm text-slate-300">
                Gemini API key
                <input
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder="Paste Gemini API key"
                  className="mt-2 w-full rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={autoCompleteAfterFocus}
                  onChange={(event) => setAutoCompleteAfterFocus(event.target.checked)}
                />
                Auto-complete task when focus work session finishes
              </label>
              <div className="flex flex-wrap gap-2 text-xs">
                <label className="cursor-pointer rounded-md border border-cyan-300/40 px-3 py-2 hover:bg-cyan-500/10">
                  Import JSON Backup
                  <input
                    type="file"
                    accept="application/json"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void importJsonBackup(file);
                      event.target.value = "";
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={confirmClearAllSaved}
                  className="rounded-md border border-red-400/60 px-3 py-2 text-red-300 hover:bg-red-500/10"
                >
                  Clear all saved data
                </button>
              </div>
              <p className="text-xs text-slate-500">
                Data is stored locally in this browser. Use Export JSON before resetting or changing browsers.
              </p>
            </div>
          ) : null}

          <div
            className={`mb-4 grid gap-2 rounded-lg border border-slate-700 bg-slate-950/40 p-3 md:grid-cols-2 ${
              activeSection === "settings" || activeSection === "weekly" || activeSection === "workflow" ? "hidden" : ""
            }`}
          >
            <input
              value={taskTitle}
              onChange={(event) => setTaskTitle(event.target.value)}
              placeholder="Task title"
              className="rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
            />
            <input
              value={taskDescription}
              onChange={(event) => setTaskDescription(event.target.value)}
              placeholder="Task description"
              className="rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
            />
            <select
              value={taskCategory}
              onChange={(event) => setTaskCategory(event.target.value as Category)}
              className="rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
            >
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
            <select
              value={taskPriority}
              onChange={(event) => setTaskPriority(event.target.value as Priority)}
              className="rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
            >
              {priorities.map((priority) => (
                <option key={priority}>{priority}</option>
              ))}
            </select>
            <input
              type="datetime-local"
              value={taskDueAt}
              onChange={(event) => setTaskDueAt(event.target.value)}
              className="rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={createTask}
                className="rounded-md border border-cyan-300/50 bg-cyan-500/20 px-3 py-2 text-sm hover:bg-cyan-500/30"
              >
                Add Task
              </button>
              <button
                type="button"
                onClick={confirmClearTaskForm}
                className="rounded-md border border-slate-600 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                Clear Form
              </button>
            </div>
          </div>

          <div className={`space-y-3 ${activeSection === "settings" || activeSection === "weekly" || activeSection === "workflow" ? "hidden" : ""}`}>
            {visibleTasks.length ? null : (
              <div className="rounded-lg border border-dashed border-slate-700 p-4 text-sm text-slate-400">
                No tasks in this view. Add one above or use AI to generate.
              </div>
            )}
            {visibleTasks.map((task) => {
              const collapsedSubtasks = collapsed[task.id] ?? false;
              const progressPct = calculateProgress(task);
              const showFocusAction = activeSection === "tasks" || activeSection === "focus";
              return (
                <article key={task.id} className="rounded-xl border border-cyan-400/20 bg-slate-950/40 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-[18rem] flex-1 space-y-1">
                      {editingTask === task.id ? (
                        <div className="space-y-3 rounded-lg border border-cyan-500/20 bg-slate-900/70 p-3">
                          <div className="grid gap-2 md:grid-cols-2">
                            <label className="text-xs text-slate-400">
                              Title
                              <input
                                value={task.title}
                                onChange={(event) => updateTask(task.id, { title: event.target.value })}
                                className="mt-1 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                              />
                            </label>
                            <label className="text-xs text-slate-400">
                              Due date
                              <input
                                type="datetime-local"
                                value={dayjs(task.dueAt).format("YYYY-MM-DDTHH:mm")}
                                onChange={(event) => {
                                  if (dayjs(event.target.value).isValid()) {
                                    updateTask(task.id, { dueAt: new Date(event.target.value).toISOString() });
                                  }
                                }}
                                className="mt-1 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                              />
                            </label>
                          </div>
                          <label className="block text-xs text-slate-400">
                            Description / context
                            <textarea
                              value={task.description}
                              onChange={(event) => updateTask(task.id, { description: event.target.value })}
                              className="mt-1 min-h-32 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                            />
                          </label>
                          <div className="grid gap-2 md:grid-cols-3">
                            <label className="text-xs text-slate-400">
                              Category
                              <select
                                value={task.category}
                                onChange={(event) => updateTask(task.id, { category: event.target.value as Category })}
                                className="mt-1 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                              >
                                {categories.map((category) => (
                                  <option key={category}>{category}</option>
                                ))}
                              </select>
                            </label>
                            <label className="text-xs text-slate-400">
                              Priority
                              <select
                                value={task.priority}
                                onChange={(event) => updateTask(task.id, { priority: event.target.value as Priority })}
                                className="mt-1 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                              >
                                {priorities.map((priority) => (
                                  <option key={priority}>{priority}</option>
                                ))}
                              </select>
                            </label>
                            <button
                              type="button"
                              onClick={() => setEditingTask(null)}
                              className="self-end rounded-md border border-cyan-400/50 px-3 py-2 text-sm text-cyan-200 hover:bg-cyan-500/10"
                            >
                              Done editing
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <h3 className="text-base font-semibold text-white">{task.title}</h3>
                          <p className="text-sm text-slate-300">{task.description}</p>
                          {task.subtasks.length ? (
                            <ul className="mt-2 space-y-0.5 border-l-2 border-cyan-500/30 pl-3 text-xs text-slate-400">
                              {task.subtasks.slice(0, 6).map((sub) => (
                                <li key={sub.id} className={sub.done ? "text-slate-600 line-through" : ""}>
                                  {sub.title}
                                </li>
                              ))}
                              {task.subtasks.length > 6 ? (
                                <li className="text-slate-500">+{task.subtasks.length - 6} more (expand below)</li>
                              ) : null}
                            </ul>
                          ) : (
                            <p className="mt-1 text-xs text-slate-600">No subtasks yet.</p>
                          )}
                        </>
                      )}
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`rounded-full border px-2 py-0.5 ${getPriorityClass(task.priority)}`}>{task.priority}</span>
                        <span className="rounded-full border border-slate-600 px-2 py-0.5">{task.category}</span>
                        <span className="rounded-full border border-slate-600 px-2 py-0.5">
                          Due {dayjs(task.dueAt).format("DD MMM YYYY")}
                        </span>
                        <span className="rounded-full border border-cyan-500/40 px-2 py-0.5 text-cyan-200/90">
                          {task.subtasks.length} subtask{task.subtasks.length === 1 ? "" : "s"}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 text-xs">
                      <button
                        type="button"
                        onClick={() => exportSingleTaskPdf(task)}
                        className="rounded-md border border-cyan-400/50 px-2 py-1 text-cyan-200 hover:bg-cyan-500/10"
                        title="Download this task and its subtasks as PDF"
                      >
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleTaskDone(task.id, !task.done)}
                        className="rounded-md border border-slate-600 px-2 py-1 hover:bg-slate-800"
                      >
                        {task.done ? "Undo" : "Done"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTask(editingTask === task.id ? null : task.id)}
                        className="rounded-md border border-slate-600 px-2 py-1 hover:bg-slate-800"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openConfirmDialog({
                            title: "Delete this task?",
                            message: "This removes the task and all its subtasks.",
                            onConfirm: () => deleteTask(task.id),
                          })
                        }
                        className="rounded-md border border-red-500/60 px-2 py-1 text-red-300 hover:bg-red-500/10"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => moveTask(task.id, "up")}
                        className="rounded-md border border-slate-600 px-2 py-1 hover:bg-slate-800"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => moveTask(task.id, "down")}
                        className="rounded-md border border-slate-600 px-2 py-1 hover:bg-slate-800"
                      >
                        ↓
                      </button>
                      {showFocusAction ? (
                        <button
                          type="button"
                          onClick={() => startFocus(task.id)}
                          className="rounded-md border border-green-400/60 px-2 py-1 text-green-300 hover:bg-green-500/10"
                        >
                          Start Focus
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs text-slate-300">
                      <span>Progress</span>
                      <span>{progressPct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-700">
                      <div className="h-2 rounded-full bg-cyan-400 transition-all" style={{ width: `${progressPct}%` }} />
                    </div>
                  </div>

                  <div className="mt-3 rounded-md border border-slate-700 bg-slate-900/40 p-2">
                    <button
                      type="button"
                      onClick={() => setCollapsed((prev) => ({ ...prev, [task.id]: !collapsedSubtasks }))}
                      className="mb-2 text-xs text-cyan-300"
                    >
                      {collapsedSubtasks ? "Show subtasks" : "Hide subtasks"}
                    </button>
                    {collapsedSubtasks ? null : (
                      <>
                        <button
                          type="button"
                          onClick={() => addSubtask(task.id, "New subtask")}
                          className="mb-2 rounded-md border border-slate-600 px-2 py-1 text-xs hover:bg-slate-800"
                        >
                          + Add Subtask
                        </button>
                        <div className="space-y-2">
                          {task.subtasks.map((subtask) => (
                            <div key={subtask.id} className="grid items-center gap-2 rounded-md border border-slate-700 p-2 md:grid-cols-[auto,1fr,auto,auto,auto]">
                              <input
                                type="checkbox"
                                checked={subtask.done}
                                onChange={(event) => updateSubtask(task.id, subtask.id, { done: event.target.checked })}
                              />
                              {editingSubtask === subtask.id ? (
                                <input
                                  value={subtask.title}
                                  onChange={(event) => updateSubtask(task.id, subtask.id, { title: event.target.value })}
                                  className="rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-sm"
                                />
                              ) : (
                                <p className={`text-sm ${subtask.done ? "text-slate-500 line-through" : "text-slate-200"}`}>{subtask.title}</p>
                              )}
                              <select
                                value={subtask.priority}
                                onChange={(event) =>
                                  updateSubtask(task.id, subtask.id, { priority: event.target.value as Priority })
                                }
                                className="rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-xs"
                              >
                                {priorities.map((priority) => (
                                  <option key={priority}>{priority}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingSubtask(editingSubtask === subtask.id ? null : subtask.id)
                                }
                                className="rounded-md border border-slate-600 px-2 py-1 text-xs hover:bg-slate-800"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteSubtask(task.id, subtask.id)}
                                className="rounded-md border border-red-500/60 px-2 py-1 text-xs text-red-300 hover:bg-red-500/10"
                              >
                                Delete
                              </button>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>


        </section>

        <aside
          className={`col-span-12 flex flex-col gap-3 rounded-xl border border-cyan-400/20 bg-slate-900/50 p-4 backdrop-blur ${aiColumnClass} min-h-0 min-w-0 md:max-h-[calc(100vh-7rem)] md:overflow-y-auto`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className={`min-w-0 flex-1 ${!aiPanelOpen ? "md:sr-only" : ""}`}>
              <h2 className="flex items-center gap-2 font-semibold text-cyan-300">
                <Brain size={16} /> AI Assistant
              </h2>
              <p className="mt-1 text-xs text-slate-500">{aiAssistantSubtitle}</p>
            </div>
            <button
              type="button"
              onClick={toggleAiPanel}
              title={aiPanelOpen ? "Hide AI panel" : "Show AI panel"}
              className="inline-flex shrink-0 items-center justify-center rounded-md border border-cyan-400/35 p-2 text-cyan-200 hover:bg-cyan-500/10"
            >
              {aiPanelOpen ? <PanelRightClose size={18} /> : <PanelRight size={18} />}
            </button>
          </div>

          {aiPanelOpen ? renderAiAssistantBlocks() : (
            <div className="hidden min-h-[120px] flex-1 flex-col items-center justify-center gap-2 text-center md:flex">
              <Brain size={28} className="text-cyan-400/50" />
              <p className="max-w-[4.5rem] text-[10px] leading-tight text-slate-500">Open the AI panel with the button above</p>
            </div>
          )}
        </aside>
      </section>
        </>
      )}

      {workflowFocusMode ? (
        <div
          className="fixed inset-0 z-[360] flex items-center justify-center bg-slate-950/85 p-2 backdrop-blur-sm md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Workflow canvas full screen"
          onClick={(event) => {
            if (event.target === event.currentTarget) setWorkflowImmersive(false);
          }}
        >
          <div
            className="flex h-[min(100dvh,100vh)] max-h-[100dvh] w-full max-w-[1800px] flex-col overflow-hidden rounded-2xl border border-cyan-400/25 bg-[#080c12] shadow-[0_0_0_1px_rgba(34,211,238,0.08),0_25px_80px_rgba(0,0,0,0.75)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex min-h-0 flex-1 flex-col p-2 md:p-3">
              <WorkflowStudio />
            </div>
          </div>
        </div>
      ) : null}

      {showWelcomePopup ? (
        <div
          className="fixed inset-0 z-[400] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="welcome-title"
        >
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-cyan-400/35 bg-gradient-to-b from-slate-900 via-slate-950 to-[#060a10] shadow-[0_0_0_1px_rgba(34,211,238,0.12),0_25px_80px_rgba(0,0,0,0.65),0_0_60px_rgba(34,211,238,0.12)]">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent" />
            <div className="pointer-events-none absolute -left-20 -top-20 h-40 w-40 rounded-full bg-cyan-500/10 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-16 -right-16 h-36 w-36 rounded-full bg-violet-500/10 blur-3xl" />

            <div className="relative px-8 pb-8 pt-10 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/25 bg-cyan-500/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                <Sparkles className="text-cyan-300" size={28} strokeWidth={1.5} />
              </div>
              <h2 id="welcome-title" className="font-mono text-xl font-semibold tracking-[0.2em] text-cyan-200">
                AI PM PLANNER
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Your personal AI PM planner — tasks, focus, study, food, workflows, and PM workspace.
              </p>
              <ul className="mt-6 space-y-2 text-left text-xs text-slate-400">
                <li className="flex gap-2">
                  <span className="shrink-0 text-cyan-500">◆</span>
                  <span>Data stays in this browser until you export or clear it.</span>
                </li>
                <li className="flex gap-2">
                  <span className="shrink-0 text-cyan-500">◆</span>
                  <span>Add your Gemini key in Settings to unlock AI features.</span>
                </li>
              </ul>
              <div className="mt-8 flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={() => dismissWelcomePopup()}
                  className="w-full max-w-[220px] rounded-xl border border-cyan-400/40 bg-gradient-to-b from-cyan-500/25 to-cyan-600/10 px-8 py-3.5 text-center text-sm font-semibold tracking-wide text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.2)] transition hover:border-cyan-300/60 hover:from-cyan-500/35 hover:shadow-[0_0_32px_rgba(34,211,238,0.28)] active:scale-[0.98]"
                >
                  Go
                </button>
                <button
                  type="button"
                  onClick={() => dismissWelcomePopup({ openSettings: true })}
                  className="text-xs text-slate-500 underline-offset-2 hover:text-slate-400 hover:underline"
                >
                  Go and open API key settings
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {confirmDialog.open ? (
        <div
          className="fixed inset-0 z-[430] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeConfirmDialog();
          }}
        >
          <div className="w-full max-w-xl rounded-2xl border border-cyan-400/25 bg-[#0a1119] p-5 shadow-[0_0_0_1px_rgba(34,211,238,0.1),0_20px_70px_rgba(0,0,0,0.65)] md:p-6">
            <h3 id="confirm-dialog-title" className="text-lg font-semibold text-cyan-200">
              {confirmDialog.title}
            </h3>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-300">
              {confirmDialog.message}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeConfirmDialog}
                className="rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800"
              >
                {confirmDialog.cancelLabel}
              </button>
              <button
                type="button"
                onClick={submitConfirmDialog}
                className="rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-4 py-2 text-sm font-medium text-cyan-100 hover:bg-cyan-500/25"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {focusTaskId && selectedFocusTask ? (
        <div className="fixed inset-0 z-[380] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-cyan-300/30 bg-slate-950/95 p-5 shadow-[0_0_50px_rgba(0,212,255,0.2)]">
            <h3 className="mb-2 text-center text-lg font-semibold text-cyan-300">FOCUS SESSION</h3>
            <p className="text-center text-sm text-slate-300">
              {focusMode === "work" ? "Completing" : "Break after"}: {selectedFocusTask.title}
            </p>
            <p className="my-4 text-center font-mono text-5xl">
              {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:
              {String(secondsLeft % 60).padStart(2, "0")}
            </p>
            <div className="mb-2 h-3 rounded-full bg-slate-700">
              <div className="h-3 rounded-full bg-green-400 transition-all" style={{ width: `${progress}%` }} />
            </div>
            <p className="mb-4 text-center text-xs text-slate-300">{progress}% complete</p>
            <div className="mb-3 grid grid-cols-3 gap-2 text-sm">
              <button
                onClick={toggleFocusPaused}
                className="rounded-md border border-slate-600 px-3 py-2 hover:bg-slate-800"
              >
                {focusPaused ? (focusMode === "break" ? "Start Break" : "Resume") : "Pause"}
              </button>
              <button
                onClick={completeTimerCycle}
                className="rounded-md border border-amber-300/60 px-3 py-2 text-amber-300 hover:bg-amber-500/10"
              >
                Skip
              </button>
              <button
                onClick={() => {
                  setFocusTaskId(null);
                  setFocusMode("work");
                  setFocusPaused(false);
                  setSecondsLeft(0);
                  setFocusCycleStartedAt(null);
                }}
                className="rounded-md border border-red-400/60 px-3 py-2 text-red-300 hover:bg-red-500/10"
              >
                Stop
              </button>
            </div>
            <p className="text-center text-xs text-slate-300">
              {todayWorkSessions} work session{todayWorkSessions === 1 ? "" : "s"} logged today
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <label className="rounded-md border border-slate-700 p-2">
                Work (min)
                <input
                  type="number"
                  min={5}
                  value={focusMinutes}
                  onChange={(event) => setFocusMinutes(Number(event.target.value))}
                  className="mt-1 w-full rounded bg-slate-900 px-2 py-1"
                />
              </label>
              <label className="rounded-md border border-slate-700 p-2">
                Break (min)
                <input
                  type="number"
                  min={1}
                  value={breakMinutes}
                  onChange={(event) => setBreakMinutes(Number(event.target.value))}
                  className="mt-1 w-full rounded bg-slate-900 px-2 py-1"
                />
              </label>
            </div>
          </div>
        </div>
      ) : null}
        </>
      )}
    </main>
  );
}
