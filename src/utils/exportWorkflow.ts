import { saveAs } from "file-saver";
import jsPDF from "jspdf";
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import type { WorkflowCanvasMeta, WorkflowGraphEdge, WorkflowGraphNode } from "@/types/planner";

function cleanText(value: string): string {
  return value
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
    .replace(/[━─├└│]/g, "-")
    .replace(/[₹]/g, "Rs.")
    .replace(/[—–→]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function slugFilePart(text: string): string {
  const s = cleanText(text)
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 48);
  return s || "workflow";
}

/** Order steps for reading: DAG topological order when possible, else left-to-right canvas order. */
function orderWorkflowNodes(nodes: WorkflowGraphNode[], edges: WorkflowGraphEdge[]): WorkflowGraphNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const posSort = (a: WorkflowGraphNode, b: WorkflowGraphNode) =>
    a.position.x - b.position.x || a.position.y - b.position.y;

  if (!edges.length) {
    return [...nodes].sort(posSort);
  }

  const inDegree = new Map<string, number>();
  const outs = new Map<string, string[]>();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    outs.set(n.id, []);
  }
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
    outs.get(e.source)!.push(e.target);
  }

  const q: string[] = [];
  for (const [id, deg] of inDegree) {
    if (deg === 0) q.push(id);
  }
  q.sort((a, b) => posSort(byId.get(a)!, byId.get(b)!));

  const orderedIds: string[] = [];
  while (q.length) {
    const id = q.shift()!;
    orderedIds.push(id);
    for (const t of outs.get(id) ?? []) {
      const d = (inDegree.get(t) ?? 0) - 1;
      inDegree.set(t, d);
      if (d === 0) q.push(t);
    }
    q.sort((a, b) => posSort(byId.get(a)!, byId.get(b)!));
  }

  const seen = new Set(orderedIds);
  const rest = nodes.filter((n) => !seen.has(n.id)).sort(posSort);
  return [...orderedIds.map((id) => byId.get(id)!), ...rest];
}

function labelForNodeId(nodes: WorkflowGraphNode[], id: string): string {
  const n = nodes.find((x) => x.id === id);
  const title = cleanText(n?.data.label ?? "");
  return title || id;
}

function posCmp(nodes: WorkflowGraphNode[], a: string, b: string): number {
  const ma = new Map(nodes.map((n) => [n.id, n]));
  const na = ma.get(a);
  const nb = ma.get(b);
  if (!na || !nb) return a.localeCompare(b);
  return na.position.x - nb.position.x || na.position.y - nb.position.y || a.localeCompare(b);
}

function childrenMapFromEdges(
  nodes: WorkflowGraphNode[],
  edges: WorkflowGraphEdge[],
): Map<string, string[]> {
  const ids = new Set(nodes.map((n) => n.id));
  const m = new Map<string, string[]>();
  for (const n of nodes) m.set(n.id, []);
  for (const e of edges) {
    if (ids.has(e.source) && ids.has(e.target)) m.get(e.source)!.push(e.target);
  }
  for (const targets of m.values()) {
    targets.sort((a, b) => posCmp(nodes, a, b));
  }
  return m;
}

/** Roots = no incoming edge; plus unreachable-from-those (cycles / islands). */
function workflowRootIds(nodes: WorkflowGraphNode[], edges: WorkflowGraphEdge[]): string[] {
  const ids = new Set(nodes.map((n) => n.id));
  const hasIn = new Set<string>();
  for (const e of edges) {
    if (ids.has(e.target)) hasIn.add(e.target);
  }
  const fromRoots = nodes.filter((n) => !hasIn.has(n.id)).map((n) => n.id);
  fromRoots.sort((a, b) => posCmp(nodes, a, b));

  const ch = childrenMapFromEdges(nodes, edges);
  const reachable = new Set<string>();
  function mark(id: string) {
    if (reachable.has(id)) return;
    reachable.add(id);
    for (const c of ch.get(id) ?? []) mark(c);
  }
  for (const r of fromRoots) mark(r);

  const leftover = nodes.filter((n) => !reachable.has(n.id)).map((n) => n.id);
  leftover.sort((a, b) => posCmp(nodes, a, b));

  return [...fromRoots, ...leftover];
}

/** Tree-shaped ASCII lines for PDF/Word (Helvetica-friendly ASCII only). */
export function buildWorkflowTreeLines(nodes: WorkflowGraphNode[], edges: WorkflowGraphEdge[]): string[] {
  if (!nodes.length) return ["(no steps)"];
  const ch = childrenMapFromEdges(nodes, edges);
  const lineFor = (id: string) => {
    const lab = labelForNodeId(nodes, id);
    const shortId = cleanText(id).slice(0, 36);
    return `${lab} [${shortId}]`;
  };

  const lines: string[] = [];
  const roots = workflowRootIds(nodes, edges);

  function emitSubtree(id: string, indent: string, isLast: boolean, isRoot: boolean, path: Set<string>) {
    if (path.has(id)) {
      const arm = isRoot ? "" : isLast ? "\\-- " : "|-- ";
      lines.push((isRoot ? "* " : indent + arm) + `(cycle -> ${lineFor(id)})`);
      return;
    }
    const nextPath = new Set(path);
    nextPath.add(id);

    if (isRoot) {
      lines.push(`* ${lineFor(id)}`);
    } else {
      const arm = isLast ? "\\-- " : "|-- ";
      lines.push(indent + arm + lineFor(id));
    }

    const kids = ch.get(id) ?? [];
    const childIndent = indent + (isRoot ? "" : isLast ? "    " : "|   ");
    kids.forEach((kid, i) => {
      emitSubtree(kid, childIndent, i === kids.length - 1, false, nextPath);
    });
  }

  roots.forEach((rid, ri) => {
    if (ri > 0) lines.push("");
    emitSubtree(rid, "", true, true, new Set());
  });

  if (!edges.length) {
    lines.push("");
    lines.push("(no arrows — steps listed in canvas order as separate roots)");
  }

  return lines;
}

export function exportWorkflowPdf(params: {
  meta: WorkflowCanvasMeta;
  nodes: WorkflowGraphNode[];
  edges: WorkflowGraphEdge[];
}): void {
  const { meta, nodes, edges } = params;
  const doc = new jsPDF();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const maxTextW = pageW - margin * 2;
  const lineH = 4.2;
  const sectionGap = 8;

  let y = 18;
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text(cleanText(meta.title || "Workflow export"), margin, y);
  doc.setFont("helvetica", "normal");
  y += 7;
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated: ${new Date().toLocaleString()}${meta.updatedAt ? `  ·  Last edited: ${new Date(meta.updatedAt).toLocaleString()}` : ""}`,
    margin,
    y,
  );
  doc.setTextColor(0, 0, 0);
  y += 11;

  const bottomLimit = pageH - 16;

  function ensureSpace(extra: number) {
    if (y + extra > bottomLimit) {
      doc.addPage();
      y = 18;
    }
  }

  function writeBoldLabel(label: string, size = 9) {
    ensureSpace(lineH + 3);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(size);
    doc.setTextColor(51, 65, 85);
    doc.text(label, margin, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(0, 0, 0);
    y += lineH;
  }

  function writeBody(text: string, size = 9) {
    const body = cleanText(text) || "—";
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(body, maxTextW);
    ensureSpace(lines.length * lineH + 4);
    doc.text(lines, margin, y);
    y += lines.length * lineH + 2;
  }

  if (!nodes.length) {
    doc.setFontSize(11);
    doc.text("No workflow steps on the canvas.", margin, y);
    doc.save(`workflow-${slugFilePart(meta.title)}.pdf`);
    return;
  }

  ensureSpace(32);
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text("Workflow connections", margin, y);
  doc.setFont("helvetica", "normal");
  y += sectionGap;

  writeBody(
    "This section explains the workflow path in text form. Each line shows which card is connected to which card.",
    9,
  );

  if (!edges.length) {
    writeBody("No cards are connected yet. Add arrows on the workflow canvas to show the path.", 9);
  } else {
    const validEdges = edges.filter((e) => nodes.some((n) => n.id === e.source) && nodes.some((n) => n.id === e.target));
    validEdges.forEach((edge, index) => {
      const from = labelForNodeId(nodes, edge.source);
      const to = labelForNodeId(nodes, edge.target);
      writeBody(`${index + 1}. ${from} (${cleanText(edge.source)}) -> ${to} (${cleanText(edge.target)})`, 9);
    });
  }

  y += sectionGap;

  ensureSpace(22);
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text("Step details", margin, y);
  doc.setFont("helvetica", "normal");
  y += sectionGap;

  const ordered = orderWorkflowNodes(nodes, edges);

  ordered.forEach((n, index) => {
    const stepTitle = cleanText(n.data.label) || "Untitled step";
    ensureSpace(48);
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(13, 148, 136);
    doc.text(`Step ${index + 1}: ${stepTitle}`, margin, y);
    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "normal");
    y += 5;

    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Step id: ${cleanText(n.id)}`, margin, y);
    doc.setTextColor(0, 0, 0);
    y += 5;

    writeBoldLabel("Description", 9);
    writeBody(n.data.description || "—", 9);

    writeBoldLabel("Inputs / data expected", 9);
    writeBody(n.data.dataIn || "—", 9);

    writeBoldLabel("Outputs / data delivered", 9);
    writeBody(n.data.dataOut || "—", 9);

    writeBoldLabel("Planned window", 9);
    const start = n.data.startDate?.trim() || "—";
    const end = n.data.endDate?.trim() || "—";
    writeBody(`Start: ${start}    End: ${end}`, 9);

    y += sectionGap;
  });

  doc.save(`workflow-${slugFilePart(meta.title)}.pdf`);
}

function boldP(text: string): Paragraph {
  return new Paragraph({
    children: [new TextRun({ text: cleanText(text), bold: true })],
  });
}

export async function exportWorkflowWord(params: {
  meta: WorkflowCanvasMeta;
  nodes: WorkflowGraphNode[];
  edges: WorkflowGraphEdge[];
}): Promise<void> {
  const { meta, nodes, edges } = params;

  const children: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      children: [new TextRun(cleanText(meta.title || "Workflow export"))],
    }),
    new Paragraph(
      `Generated: ${new Date().toLocaleString()}${meta.updatedAt ? `  ·  Last edited: ${new Date(meta.updatedAt).toLocaleString()}` : ""}`,
    ),
  ];

  if (!nodes.length) {
    children.push(new Paragraph("No workflow steps on the canvas."));
  } else {
    children.push(
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Workflow flow (tree)")] }),
    );
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: buildWorkflowTreeLines(nodes, edges).join("\n"),
            font: "Courier New",
          }),
        ],
      }),
    );
    children.push(
      new Paragraph(
        "Roots (*) are steps with no incoming arrows. Branches follow links on the canvas. The tree can repeat a step if several paths converge.",
      ),
    );

    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Step details")] }));

    const ordered = orderWorkflowNodes(nodes, edges);
    ordered.forEach((n, index) => {
      const stepTitle = cleanText(n.data.label) || "Untitled step";
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          children: [new TextRun(`Step ${index + 1}: ${stepTitle}`)],
        }),
      );
      children.push(
        new Paragraph({
          children: [new TextRun({ text: `Step id: ${cleanText(n.id)}`, italics: true, size: 20 })],
        }),
      );
      children.push(boldP("Description"));
      children.push(new Paragraph(cleanText(n.data.description) || "—"));
      children.push(boldP("Inputs / data expected"));
      children.push(new Paragraph(cleanText(n.data.dataIn) || "—"));
      children.push(boldP("Outputs / data delivered"));
      children.push(new Paragraph(cleanText(n.data.dataOut) || "—"));
      children.push(boldP("Planned window"));
      const start = n.data.startDate?.trim() || "—";
      const end = n.data.endDate?.trim() || "—";
      children.push(new Paragraph(`Start: ${start}    End: ${end}`));
    });
  }

  const document = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(document);
  saveAs(blob, `workflow-${slugFilePart(meta.title)}.docx`);
}
