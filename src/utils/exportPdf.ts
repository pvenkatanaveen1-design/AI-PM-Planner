import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Task } from "@/types/planner";
import type { PlannerExportPayload } from "@/utils/exportPayload";
import { compactPmBlocks, parsePmMarkdownLikeBlocks } from "@/utils/pmExportStructure";

function cleanText(value: string): string {
  return value
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
    .replace(/[━─├└│]/g, "-")
    .replace(/[₹]/g, "Rs.")
    .replace(/[—–→]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function modeLabel(mode: string): string {
  if (mode === "study") return "Study";
  if (mode === "food") return "Food";
  if (mode === "coach") return "Coach";
  if (mode === "pm") return "Product / PM";
  if (mode === "workflow") return "Workflow";
  return mode;
}

export function exportToPdf(payload: PlannerExportPayload): void {
  const { tasks, focusSessions, savedPlans, pm } = payload;
  const doc = new jsPDF();
  const pageH = doc.internal.pageSize.getHeight();
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentW = pageW - 2 * margin;

  const writeHeading = (size: number, text: string, y: number): number => {
    if (y > pageH - 30) {
      doc.addPage();
      return writeHeading(size, text, 20);
    }
    doc.setFontSize(size);
    doc.setFont("helvetica", "bold");
    doc.text(text, margin, y);
    doc.setFont("helvetica", "normal");
    return y + size * 0.5 + 4;
  };

  const writeBody = (text: string, y: number): number => {
    let pos = y;
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(cleanText(text), contentW);
    for (const line of lines) {
      if (pos > pageH - 18) {
        doc.addPage();
        pos = 20;
      }
      doc.text(line, margin, pos);
      pos += 5;
    }
    return pos + 4;
  };

  let y = 18;
  y = writeHeading(16, "AI Life Planner — Export", y);
  doc.setFontSize(10);
  doc.text(`Generated: ${new Date().toLocaleString()}`, margin, y);
  y += 10;

  y = writeHeading(14, "1. Main — Tasks", y);
  autoTable(doc, {
    startY: y,
    head: [["Title", "Priority", "Category", "Due", "Status", "Progress"]],
    body: tasks.map((task) => {
      const completed = task.subtasks.filter((item) => item.done).length;
      const progress = task.subtasks.length
        ? `${Math.round((completed / task.subtasks.length) * 100)}%`
        : task.done
          ? "100%"
          : "0%";
      return [
        cleanText(task.title),
        task.priority,
        task.category,
        new Date(task.dueAt).toLocaleDateString(),
        task.done ? "Done" : "Pending",
        progress,
      ];
    }),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  doc.addPage();
  y = 18;
  y = writeHeading(14, "2. Main — Subtasks", y);
  autoTable(doc, {
    startY: y,
    head: [["Task", "Subtask", "Priority", "Status"]],
    body: tasks.flatMap((task) =>
      task.subtasks.map((subtask) => [
        cleanText(task.title),
        cleanText(subtask.title),
        subtask.priority,
        subtask.done ? "Done" : "Pending",
      ]),
    ),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  doc.addPage();
  y = 18;
  y = writeHeading(14, "3. Product / PM workspace", y);
  if (pm) {
    if (pm.topic) {
      y = writeHeading(11, "Topic", y);
      y = writeBody(pm.topic, y);
    }
    if (pm.caseStudy) {
      y = writeHeading(11, "Case studies & patterns", y);
      y = writePmStructuredPdfBlocks(doc, pageH, margin, contentW, y, pm.caseStudy);
    }
    if (pm.prioritization) {
      y = writeHeading(11, "Prioritization", y);
      y = writePmStructuredPdfBlocks(doc, pageH, margin, contentW, y, pm.prioritization);
    }
    if (pm.ragFileName || pm.ragQuestion || pm.ragAnswer) {
      y = writeHeading(11, "Document Q&A (same upload)", y);
      if (pm.ragFileName) {
        y = writeHeading(10, "Source file", y);
        y = writeBody(pm.ragFileName, y);
      }
      if (pm.ragQuestion) {
        y = writeHeading(10, "Question", y);
        y = writeBody(pm.ragQuestion, y);
      }
      if (pm.ragAnswer) {
        y = writeHeading(10, "Answer", y);
        y = writeBody(pm.ragAnswer, y);
      }
    }
    if (!pm.topic && !pm.caseStudy && !pm.prioritization && !pm.ragAnswer && !pm.ragFileName && !pm.ragQuestion) {
      y = writeBody("No PM workspace content saved.", y);
    }
  } else {
    y = writeBody("No PM workspace content saved.", y);
  }

  doc.addPage();
  y = 18;
  y = writeHeading(14, "4. Saved AI plans", y);
  if (!savedPlans.length) {
    y = writeBody("No saved plans yet.", y);
  } else {
    const byMode = new Map<string, typeof savedPlans>();
    for (const plan of savedPlans) {
      const list = byMode.get(plan.mode) ?? [];
      list.push(plan);
      byMode.set(plan.mode, list);
    }
    const order = ["study", "food", "coach", "pm", "workflow"];
    for (const mode of order) {
      const list = byMode.get(mode);
      if (!list?.length) continue;
      if (y > pageH - 40) {
        doc.addPage();
        y = 18;
      }
      y = writeHeading(12, modeLabel(mode), y);
      for (const plan of list) {
        if (y > pageH - 50) {
          doc.addPage();
          y = 18;
        }
        y = writeHeading(10, cleanText(plan.title), y);
        doc.setFontSize(9);
        doc.text(`Saved: ${new Date(plan.createdAt).toLocaleString()}`, margin, y);
        y += 5;
        y = writeBody(plan.content, y);
      }
      byMode.delete(mode);
    }
    for (const [, list] of byMode) {
      for (const plan of list) {
        if (y > pageH - 50) {
          doc.addPage();
          y = 18;
        }
        y = writeHeading(10, `[${modeLabel(plan.mode)}] ${cleanText(plan.title)}`, y);
        y = writeBody(plan.content, y);
      }
    }
  }

  doc.addPage();
  y = 18;
  y = writeHeading(14, "5. Focus sessions", y);
  autoTable(doc, {
    startY: y,
    head: [["Task", "Type", "Date", "Duration (min)"]],
    body: focusSessions.map((session) => [
      cleanText(session.taskTitle),
      session.type,
      new Date(session.startedAt).toLocaleDateString(),
      String(session.durationMinutes),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  doc.save("ai-life-planner-export.pdf");
}

function slugFilePart(text: string): string {
  const s = cleanText(text)
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 48);
  return s || "export";
}

/** Renders PM case study / prioritization blobs with headings and bullets (PDF). */
function writePmStructuredPdfBlocks(
  doc: jsPDF,
  pageH: number,
  margin: number,
  contentW: number,
  yStart: number,
  raw: string,
): number {
  if (!raw.trim()) {
    let pos = yStart;
    doc.setFontSize(10);
    doc.setFont("helvetica", "italic");
    if (pos > pageH - 20) {
      doc.addPage();
      pos = 20;
    }
    doc.text("(none)", margin, pos);
    doc.setFont("helvetica", "normal");
    return pos + 8;
  }
  let pos = yStart;
  const blocks = compactPmBlocks(parsePmMarkdownLikeBlocks(raw));
  const ensureBottom = (minFromBottom: number) => {
    if (pos > pageH - minFromBottom) {
      doc.addPage();
      pos = 20;
    }
  };

  for (const b of blocks) {
    if (b.kind === "spacer") {
      pos += 4;
      continue;
    }
    if (b.kind === "h1") {
      ensureBottom(36);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      const lines = doc.splitTextToSize(b.text, contentW);
      for (const ln of lines) {
        ensureBottom(20);
        doc.text(ln, margin, pos);
        pos += 6;
      }
      doc.setFont("helvetica", "normal");
      doc.setTextColor(0, 0, 0);
      pos += 2;
      continue;
    }
    if (b.kind === "h2") {
      ensureBottom(32);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(b.text, contentW);
      for (const ln of lines) {
        ensureBottom(20);
        doc.text(ln, margin, pos);
        pos += 6;
      }
      doc.setFont("helvetica", "normal");
      doc.setTextColor(0, 0, 0);
      pos += 2;
      continue;
    }
    if (b.kind === "h3") {
      ensureBottom(28);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      const lines = doc.splitTextToSize(b.text, contentW);
      for (const ln of lines) {
        ensureBottom(18);
        doc.text(ln, margin, pos);
        pos += 5.5;
      }
      doc.setFont("helvetica", "normal");
      pos += 2;
      continue;
    }
    if (b.kind === "bullet") {
      ensureBottom(18);
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      const indent = 5;
      const wrapped = doc.splitTextToSize(`• ${b.text}`, contentW - indent);
      for (let i = 0; i < wrapped.length; i++) {
        ensureBottom(18);
        doc.text(wrapped[i], margin + indent, pos);
        pos += 5;
      }
      continue;
    }
    ensureBottom(18);
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    const lines = doc.splitTextToSize(b.text || "(blank)", contentW);
    for (const ln of lines) {
      ensureBottom(18);
      doc.text(ln, margin, pos);
      pos += 5;
    }
  }
  return pos + 4;
}

/** Short document: case study + prioritization only (not full planner). */
export function exportPmResearchPdf(params: {
  topic: string;
  caseStudy: string;
  prioritization: string;
}): void {
  const { topic, caseStudy, prioritization } = params;
  const doc = new jsPDF();
  const pageH = doc.internal.pageSize.getHeight();
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentW = pageW - 2 * margin;

  const writeBody = (text: string, y: number): number => {
    let pos = y;
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    const lines = doc.splitTextToSize(cleanText(text) || "(none)", contentW);
    for (const line of lines) {
      if (pos > pageH - 18) {
        doc.addPage();
        pos = 20;
      }
      doc.text(line, margin, pos);
      pos += 5;
    }
    return pos + 6;
  };

  let y = 18;
  doc.setFontSize(15);
  doc.setFont("helvetica", "bold");
  doc.text("PM research: case study & prioritization", margin, y);
  doc.setFont("helvetica", "normal");
  y += 9;
  doc.setFontSize(10);
  if (topic) {
    doc.setFont("helvetica", "bold");
    doc.text("Topic", margin, y);
    doc.setFont("helvetica", "normal");
    y += 5;
    y = writeBody(topic, y);
  }
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleString()}`, margin, y);
  doc.setTextColor(0, 0, 0);
  y += 10;

  doc.setFontSize(13);
  doc.setFont("helvetica", "bold");
  doc.text("1. Case studies & patterns", margin, y);
  y += 8;
  y = writePmStructuredPdfBlocks(doc, pageH, margin, contentW, y, caseStudy);

  doc.setFontSize(13);
  doc.setFont("helvetica", "bold");
  doc.text("2. Prioritization", margin, y);
  y += 8;
  y = writePmStructuredPdfBlocks(doc, pageH, margin, contentW, y, prioritization);

  doc.save(`pm-research-${slugFilePart(topic || "document")}.pdf`);
}

export function exportPmWorkspacePdf(params: {
  topic?: string;
  caseStudy?: string;
  prioritization?: string;
  ragFileName?: string;
  ragQuestion?: string;
  ragAnswer?: string;
}): void {
  const topic = params.topic?.trim() ?? "";
  const caseStudy = params.caseStudy?.trim() ?? "";
  const prioritization = params.prioritization?.trim() ?? "";
  const ragFileName = params.ragFileName?.trim() ?? "";
  const ragQuestion = params.ragQuestion?.trim() ?? "";
  const ragAnswer = params.ragAnswer?.trim() ?? "";

  const doc = new jsPDF();
  const pageH = doc.internal.pageSize.getHeight();
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentW = pageW - 2 * margin;

  const writeHeading = (size: number, text: string, y: number): number => {
    if (y > pageH - 30) {
      doc.addPage();
      return writeHeading(size, text, 20);
    }
    doc.setFontSize(size);
    doc.setFont("helvetica", "bold");
    doc.text(text, margin, y);
    doc.setFont("helvetica", "normal");
    return y + size * 0.5 + 4;
  };

  const writeBody = (text: string, y: number): number => {
    let pos = y;
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(cleanText(text) || "(none)", contentW);
    for (const line of lines) {
      if (pos > pageH - 18) {
        doc.addPage();
        pos = 20;
      }
      doc.text(line, margin, pos);
      pos += 5;
    }
    return pos + 4;
  };

  let y = 18;
  y = writeHeading(15, "PM workspace - selected export", y);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleString()}`, margin, y);
  doc.setTextColor(0, 0, 0);
  y += 9;

  if (topic) {
    y = writeHeading(11, "Topic", y);
    y = writeBody(topic, y);
  }
  if (caseStudy) {
    y = writeHeading(11, "Case studies & patterns", y);
    y = writePmStructuredPdfBlocks(doc, pageH, margin, contentW, y, caseStudy);
  }
  if (prioritization) {
    y = writeHeading(11, "Prioritization", y);
    y = writePmStructuredPdfBlocks(doc, pageH, margin, contentW, y, prioritization);
  }
  if (ragFileName || ragQuestion || ragAnswer) {
    y = writeHeading(11, "Document Q&A (same upload)", y);
    if (ragFileName) {
      y = writeHeading(10, "Source file", y);
      y = writeBody(ragFileName, y);
    }
    if (ragQuestion) {
      y = writeHeading(10, "Question", y);
      y = writeBody(ragQuestion, y);
    }
    if (ragAnswer) {
      y = writeHeading(10, "Answer", y);
      y = writeBody(ragAnswer, y);
    }
  }
  doc.save(`pm-selected-${slugFilePart(topic || "workspace")}.pdf`);
}

/** One task + its subtasks only. */
export function exportSingleTaskPdf(task: Task): void {
  const doc = new jsPDF();
  const margin = 14;
  const pageW = doc.internal.pageSize.getWidth();
  const contentW = pageW - 2 * margin;
  let y = 18;

  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  const titleLines = doc.splitTextToSize(cleanText(task.title), contentW);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 6 + 4;

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Category: ${task.category}  |  Priority: ${task.priority}  |  Due: ${new Date(task.dueAt).toLocaleDateString()}  |  Status: ${task.done ? "Done" : "Pending"}`,
    margin,
    y,
  );
  y += 8;

  doc.setFont("helvetica", "bold");
  doc.text("Description", margin, y);
  y += 6;
  doc.setFont("helvetica", "normal");
  const descLines = doc.splitTextToSize(cleanText(task.description) || "(no description)", contentW);
  for (const line of descLines) {
    doc.text(line, margin, y);
    y += 5;
    if (y > doc.internal.pageSize.getHeight() - 24) {
      doc.addPage();
      y = 20;
    }
  }
  y += 8;

  doc.setFont("helvetica", "bold");
  doc.text("Subtasks", margin, y);
  y += 4;

  if (task.subtasks.length) {
    autoTable(doc, {
      startY: y,
      head: [["Subtask", "Priority", "Status"]],
      body: task.subtasks.map((subtask) => [
        cleanText(subtask.title),
        subtask.priority,
        subtask.done ? "Done" : "Pending",
      ]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [15, 23, 42] },
    });
  } else {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("No subtasks.", margin, y + 6);
  }

  doc.save(`task-${slugFilePart(task.title)}.pdf`);
}
