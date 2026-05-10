import { saveAs } from "file-saver";
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import type { PlannerExportPayload, SavedPlanExportRow } from "@/utils/exportPayload";
import { pmBlocksToDocxParagraphs, parsePmMarkdownLikeBlocks } from "@/utils/pmExportStructure";

function cleanText(value: string): string {
  return value
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
    .replace(/[━─├└│]/g, "-")
    .replace(/[₹]/g, "Rs.")
    .replace(/[—–→]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function row(cells: string[]): TableRow {
  return new TableRow({
    children: cells.map(
      (value) =>
        new TableCell({
          width: { size: 20, type: WidthType.PERCENTAGE },
          children: [new Paragraph(cleanText(value))],
        }),
    ),
  });
}

function modeLabel(mode: string): string {
  if (mode === "study") return "Study";
  if (mode === "food") return "Food";
  if (mode === "coach") return "Coach";
  if (mode === "pm") return "Product / PM";
  if (mode === "workflow") return "Workflow";
  return mode;
}

function textToParagraphs(text: string): Paragraph[] {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => new Paragraph(cleanText(line)));
}

function slugFilePart(text: string): string {
  const s = cleanText(text)
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 48);
  return s || "export";
}

export async function exportToWord(payload: PlannerExportPayload): Promise<void> {
  const { tasks, focusSessions, savedPlans, pm } = payload;

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      children: [new TextRun("AI Life Planner — Export")],
    }),
    new Paragraph(`Generated: ${new Date().toLocaleString()}`),
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("1. Main — Tasks")] }),
  ];

  const taskTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      row(["Title", "Priority", "Category", "Due", "Status"]),
      ...tasks.map((task) =>
        row([
          task.title,
          task.priority,
          task.category,
          new Date(task.dueAt).toLocaleDateString(),
          task.done ? "Done" : "Pending",
        ]),
      ),
    ],
  });
  children.push(taskTable);

  const subtaskRows = tasks.flatMap((task) =>
    task.subtasks.map((subtask) =>
      row([task.title, subtask.title, subtask.priority, subtask.done ? "Done" : "Pending"]),
    ),
  );

  children.push(
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("2. Main — Subtasks")] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [row(["Task", "Subtask", "Priority", "Status"]), ...subtaskRows],
    }),
  );

  children.push(
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("3. Product / PM workspace")] }),
  );
  if (pm) {
    if (pm.topic) {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun("Topic")] }));
      children.push(new Paragraph(cleanText(pm.topic)));
    }
    if (pm.caseStudy) {
      children.push(
        new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun("Case studies & patterns")] }),
      );
      children.push(...pmBlocksToDocxParagraphs(parsePmMarkdownLikeBlocks(pm.caseStudy), { firstHeadingLevel: 4 }));
    }
    if (pm.prioritization) {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun("Prioritization")] }));
      children.push(
        ...pmBlocksToDocxParagraphs(parsePmMarkdownLikeBlocks(pm.prioritization), { firstHeadingLevel: 4 }),
      );
    }
    if (pm.ragFileName || pm.ragQuestion || pm.ragAnswer) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          children: [new TextRun("Document Q&A (same upload)")],
        }),
      );
      if (pm.ragFileName) {
        children.push(new Paragraph({ heading: HeadingLevel.HEADING_4, children: [new TextRun("Source file")] }));
        children.push(new Paragraph(cleanText(pm.ragFileName)));
      }
      if (pm.ragQuestion) {
        children.push(new Paragraph({ heading: HeadingLevel.HEADING_4, children: [new TextRun("Question")] }));
        children.push(...textToParagraphs(pm.ragQuestion));
      }
      if (pm.ragAnswer) {
        children.push(new Paragraph({ heading: HeadingLevel.HEADING_4, children: [new TextRun("Answer")] }));
        children.push(...textToParagraphs(pm.ragAnswer));
      }
    }
    if (!pm.topic && !pm.caseStudy && !pm.prioritization && !pm.ragAnswer && !pm.ragFileName && !pm.ragQuestion) {
      children.push(new Paragraph("No PM workspace content saved."));
    }
  } else {
    children.push(new Paragraph("No PM workspace content saved."));
  }

  children.push(
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("4. Saved AI plans")] }),
  );
  if (!savedPlans.length) {
    children.push(new Paragraph("No saved plans yet."));
  } else {
    const byMode = new Map<string, SavedPlanExportRow[]>();
    for (const plan of savedPlans) {
      const list = byMode.get(plan.mode) ?? [];
      list.push(plan);
      byMode.set(plan.mode, list);
    }
    const order = ["study", "food", "coach", "pm", "workflow"];
    for (const mode of order) {
      const list = byMode.get(mode);
      if (!list?.length) continue;
      children.push(
        new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(modeLabel(mode))] }),
      );
      for (const plan of list) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_4,
            children: [new TextRun(cleanText(plan.title))],
          }),
        );
        children.push(new Paragraph(`Saved: ${new Date(plan.createdAt).toLocaleString()}`));
        children.push(...textToParagraphs(plan.content));
      }
      byMode.delete(mode);
    }
    for (const [, list] of byMode) {
      for (const plan of list) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_4,
            children: [new TextRun(`[${modeLabel(plan.mode)}] ${cleanText(plan.title)}`)],
          }),
        );
        children.push(...textToParagraphs(plan.content));
      }
    }
  }

  const focusTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      row(["Task", "Type", "Started", "Duration"]),
      ...focusSessions.map((session) =>
        row([
          session.taskTitle,
          session.type,
          new Date(session.startedAt).toLocaleDateString(),
          `${session.durationMinutes} min`,
        ]),
      ),
    ],
  });

  children.push(
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("5. Focus sessions")] }),
    focusTable,
  );

  const document = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(document);
  saveAs(blob, "ai-life-planner-export.docx");
}

export async function exportPmWorkspaceWord(params: {
  topic?: string;
  caseStudy?: string;
  prioritization?: string;
  ragFileName?: string;
  ragQuestion?: string;
  ragAnswer?: string;
}): Promise<void> {
  const topic = params.topic?.trim() ?? "";
  const caseStudy = params.caseStudy?.trim() ?? "";
  const prioritization = params.prioritization?.trim() ?? "";
  const ragFileName = params.ragFileName?.trim() ?? "";
  const ragQuestion = params.ragQuestion?.trim() ?? "";
  const ragAnswer = params.ragAnswer?.trim() ?? "";

  const children: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      children: [new TextRun("PM workspace - selected export")],
    }),
    new Paragraph(`Generated: ${new Date().toLocaleString()}`),
  ];

  if (topic) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Topic")] }));
    children.push(new Paragraph(cleanText(topic)));
  }
  if (caseStudy) {
    children.push(
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Case studies & patterns")] }),
    );
    children.push(...pmBlocksToDocxParagraphs(parsePmMarkdownLikeBlocks(caseStudy)));
  }
  if (prioritization) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Prioritization")] }));
    children.push(...pmBlocksToDocxParagraphs(parsePmMarkdownLikeBlocks(prioritization)));
  }
  if (ragFileName || ragQuestion || ragAnswer) {
    children.push(
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Document Q&A (same upload)")] }),
    );
    if (ragFileName) {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun("Source file")] }));
      children.push(new Paragraph(cleanText(ragFileName)));
    }
    if (ragQuestion) {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun("Question")] }));
      children.push(...textToParagraphs(ragQuestion));
    }
    if (ragAnswer) {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun("Answer")] }));
      children.push(...textToParagraphs(ragAnswer));
    }
  }

  const document = new Document({
    sections: [{ children }],
  });
  const blob = await Packer.toBlob(document);
  saveAs(blob, `pm-selected-${slugFilePart(topic || "workspace")}.docx`);
}
