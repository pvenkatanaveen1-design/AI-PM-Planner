"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { ChevronDown, ChevronUp, CornerDownRight, FileDown, Link2, Maximize2, Minimize2, Move, Plus, Rows, Trash2, Undo2 } from "lucide-react";
import { usePlannerStore } from "@/store/plannerStore";
import { exportWorkflowPdf, exportWorkflowWord } from "@/utils/exportWorkflow";
import type { WorkflowGraphNode, WorkflowStepNodeData } from "@/types/planner";

const CARD_WIDTH_EXPANDED = 268;
const CARD_WIDTH_COMPACT = 168;
/** Vertical offset from card top to arrow anchor (compact vs expanded layout). */
const ANCHOR_Y_COMPACT = 52;
const ANCHOR_Y_EXPANDED = 138;
/** When starting a resize, seed height if the card has no stored `cardHeight` yet. */
const RESIZE_BASE_H_COMPACT = 100;
const RESIZE_BASE_H_EXPANDED = 300;

function effectiveCardWidth(n: WorkflowGraphNode, expanded: boolean): number {
  return n.cardWidth ?? (expanded ? CARD_WIDTH_EXPANDED : CARD_WIDTH_COMPACT);
}

function anchorYOffset(n: WorkflowGraphNode, expanded: boolean): number {
  if (n.cardHeight != null) return n.cardHeight / 2;
  return expanded ? ANCHOR_Y_EXPANDED : ANCHOR_Y_COMPACT;
}

function effectiveCardHeight(n: WorkflowGraphNode, expanded: boolean): number {
  return n.cardHeight ?? (expanded ? RESIZE_BASE_H_EXPANDED : RESIZE_BASE_H_COMPACT);
}

function edgePath(x1: number, y1: number, x2: number, y2: number): string {
  const gap = x2 - x1;
  if (gap >= 0) {
    const dx = Math.max(80, gap * 0.45);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }

  const loop = Math.max(88, Math.abs(gap) * 0.24);
  const midY = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1 + loop} ${y1}, ${x1 + loop} ${midY}, ${x1} ${midY} S ${x2 - loop} ${midY}, ${x2 - loop} ${y2} S ${x2 - 24} ${y2}, ${x2} ${y2}`;
}

export function WorkflowStudio() {
  const workflowMeta = usePlannerStore((s) => s.workflowMeta);
  const workflowNodes = usePlannerStore((s) => s.workflowNodes);
  const workflowEdges = usePlannerStore((s) => s.workflowEdges);
  const patchWorkflowNodeData = usePlannerStore((s) => s.patchWorkflowNodeData);
  const updateWorkflowNodePosition = usePlannerStore((s) => s.updateWorkflowNodePosition);
  const addWorkflowManualNode = usePlannerStore((s) => s.addWorkflowManualNode);
  const deleteWorkflowNode = usePlannerStore((s) => s.deleteWorkflowNode);
  const addWorkflowEdge = usePlannerStore((s) => s.addWorkflowEdge);
  const deleteWorkflowEdge = usePlannerStore((s) => s.deleteWorkflowEdge);
  const relayoutWorkflowStagger = usePlannerStore((s) => s.relayoutWorkflowStagger);
  const setWorkflowNodes = usePlannerStore((s) => s.setWorkflowNodes);
  const setWorkflowEdges = usePlannerStore((s) => s.setWorkflowEdges);
  const addTasks = usePlannerStore((s) => s.addTasks);
  const workflowImmersive = usePlannerStore((s) => s.workflowImmersive);
  const setWorkflowImmersive = usePlannerStore((s) => s.setWorkflowImmersive);

  const markerSuffix = useId().replace(/:/g, "");
  const [exportBusy, setExportBusy] = useState(false);
  const [quickFrom, setQuickFrom] = useState("");
  const [quickTo, setQuickTo] = useState("");
  const [pendingSource, setPendingSource] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [drag, setDrag] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const [expandedCardIds, setExpandedCardIds] = useState<Record<string, boolean>>({});
  const [undoDepth, setUndoDepth] = useState(0);
  const undoStackRef = useRef<Array<{ nodes: WorkflowGraphNode[]; edges: typeof workflowEdges }>>([]);

  const nodeMap = useMemo(() => new Map(workflowNodes.map((n) => [n.id, n])), [workflowNodes]);

  const selectedEdge = useMemo(
    () => workflowEdges.find((e) => e.id === selectedEdgeId) ?? null,
    [workflowEdges, selectedEdgeId],
  );

  const cloneNodes = useCallback(
    (nodes: WorkflowGraphNode[]) =>
      nodes.map((node) => ({
        ...node,
        position: { ...node.position },
        data: { ...node.data },
      })),
    [],
  );

  const cloneEdges = useCallback(
    (edges: typeof workflowEdges) => edges.map((edge) => ({ ...edge })),
    [],
  );

  const pushUndoSnapshot = useCallback(() => {
    const snapshot = {
      nodes: cloneNodes(workflowNodes),
      edges: cloneEdges(workflowEdges),
    };
    const stack = undoStackRef.current;
    const last = stack[stack.length - 1];
    if (last) {
      const same =
        JSON.stringify(last.nodes) === JSON.stringify(snapshot.nodes) &&
        JSON.stringify(last.edges) === JSON.stringify(snapshot.edges);
      if (same) return;
    }
    stack.push(snapshot);
    if (stack.length > 50) stack.shift();
    setUndoDepth(stack.length);
  }, [cloneEdges, cloneNodes, workflowEdges, workflowNodes]);

  const undoWorkflow = useCallback(() => {
    const stack = undoStackRef.current;
    const prev = stack.pop();
    if (!prev) return;
    setWorkflowNodes(prev.nodes);
    setWorkflowEdges(prev.edges);
    setPendingSource(null);
    setSelectedEdgeId(null);
    setUndoDepth(stack.length);
  }, [setWorkflowEdges, setWorkflowNodes]);

  const runWithUndoSnapshot = useCallback(
    (action: () => void) => {
      pushUndoSnapshot();
      action();
    },
    [pushUndoSnapshot],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        const t = e.target as HTMLElement;
        if (t.closest("input, textarea, select, [contenteditable=true]")) return;
        e.preventDefault();
        undoWorkflow();
        return;
      }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const edgeId = selectedEdge?.id;
      if (!edgeId) return;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      runWithUndoSnapshot(() => deleteWorkflowEdge(edgeId));
      setSelectedEdgeId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedEdge, deleteWorkflowEdge, runWithUndoSnapshot, undoWorkflow]);

  const anchorOut = useCallback(
    (n: WorkflowGraphNode) => {
      const expanded = expandedCardIds[n.id] ?? false;
      const w = effectiveCardWidth(n, expanded);
      const yOff = anchorYOffset(n, expanded);
      return { x: n.position.x + w, y: n.position.y + yOff };
    },
    [expandedCardIds],
  );

  const anchorIn = useCallback(
    (n: WorkflowGraphNode) => {
      const expanded = expandedCardIds[n.id] ?? false;
      const yOff = anchorYOffset(n, expanded);
      return { x: n.position.x, y: n.position.y + yOff };
    },
    [expandedCardIds],
  );

  const toggleCardExpanded = useCallback((id: string) => {
    setExpandedCardIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      updateWorkflowNodePosition(drag.id, {
        x: Math.max(0, drag.origX + dx),
        y: Math.max(0, drag.origY + dy),
      });
    };
    const onUp = () => setDrag(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [drag, updateWorkflowNodePosition]);

  const resolvedQuickFrom = useMemo(() => {
    if (!workflowNodes.length) return "";
    if (quickFrom && workflowNodes.some((n) => n.id === quickFrom)) return quickFrom;
    return workflowNodes[0].id;
  }, [workflowNodes, quickFrom]);

  const resolvedQuickTo = useMemo(() => {
    if (!workflowNodes.length) return "";
    if (quickTo && workflowNodes.some((n) => n.id === quickTo)) return quickTo;
    if (workflowNodes.length > 1) return workflowNodes[1].id;
    return workflowNodes[0].id;
  }, [workflowNodes, quickTo]);

  function startDrag(nodeId: string, e: React.PointerEvent) {
    const node = nodeMap.get(nodeId);
    if (!node) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    pushUndoSnapshot();
    setDrag({
      id: nodeId,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.position.x,
      origY: node.position.y,
    });
  }

  function handleOutClick(nodeId: string) {
    setSelectedEdgeId(null);
    setPendingSource(nodeId);
  }

  function handleInClick(nodeId: string) {
    setSelectedEdgeId(null);
    if (pendingSource && pendingSource !== nodeId) {
      runWithUndoSnapshot(() => addWorkflowEdge(pendingSource, nodeId));
    }
    setPendingSource(null);
  }

  function addAllStepsAsTasks() {
    if (!workflowNodes.length) return;
    const due = dayjs().hour(9).minute(0).second(0);
    addTasks(
      workflowNodes.map((n, i) => ({
        title: n.data.label || `Step ${i + 1}`,
        description: [n.data.description, `Inputs: ${n.data.dataIn}`, `Outputs: ${n.data.dataOut}`]
          .filter(Boolean)
          .join("\n\n"),
        category: "Work" as const,
        priority: "Medium" as const,
        dueAt: due.add(i, "day").toISOString(),
      })),
    );
  }

  function handleExportPdfSafe() {
    try {
      exportWorkflowPdf({
        meta: workflowMeta,
        nodes: workflowNodes,
        edges: workflowEdges,
      });
    } catch {
      window.alert("Could not export PDF. Try again or check the browser download settings.");
    }
  }

  async function handleExportWordSafe() {
    setExportBusy(true);
    try {
      await exportWorkflowWord({
        meta: workflowMeta,
        nodes: workflowNodes,
        edges: workflowEdges,
      });
    } catch {
      window.alert("Could not export Word document.");
    } finally {
      setExportBusy(false);
    }
  }

  function addQuickEdge() {
    if (!resolvedQuickFrom || !resolvedQuickTo || resolvedQuickFrom === resolvedQuickTo) return;
    runWithUndoSnapshot(() => addWorkflowEdge(resolvedQuickFrom, resolvedQuickTo));
  }

  const canvasMinClass = workflowImmersive ? "min-h-0 flex-1" : "min-h-[540px]";
  const scrollAreaClass = workflowImmersive ? "flex min-h-0 flex-1 flex-col" : "";
  const markerId = `arrowHead-${markerSuffix}`;
  const canvasSize = useMemo(() => {
    const minWidth = 1200;
    const minHeight = workflowImmersive ? 520 : 540;
    if (!workflowNodes.length) return { width: minWidth, height: minHeight };

    let maxX = minWidth;
    let maxY = minHeight;
    for (const n of workflowNodes) {
      const expanded = expandedCardIds[n.id] ?? false;
      maxX = Math.max(maxX, n.position.x + effectiveCardWidth(n, expanded) + 180);
      maxY = Math.max(maxY, n.position.y + effectiveCardHeight(n, expanded) + 160);
    }
    return { width: maxX, height: maxY };
  }, [expandedCardIds, workflowImmersive, workflowNodes]);

  const quickLinkRow =
    workflowNodes.length >= 2 ? (
      <div className="flex flex-wrap items-end gap-2 rounded-md border border-slate-600/80 bg-slate-950/60 p-2 text-xs">
        <label className="text-slate-400">
          From
          <select
            value={resolvedQuickFrom}
            onChange={(event) => setQuickFrom(event.target.value)}
            className="mt-1 block w-36 rounded border border-slate-600 bg-slate-900 px-2 py-1 text-slate-200 md:w-44"
          >
            {workflowNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.data.label?.trim() || n.id}
              </option>
            ))}
          </select>
        </label>
        <span className={`text-slate-500 ${workflowImmersive ? "pb-1.5" : "pb-2"}`}>→</span>
        <label className="text-slate-400">
          To
          <select
            value={resolvedQuickTo}
            onChange={(event) => setQuickTo(event.target.value)}
            className="mt-1 block w-36 rounded border border-slate-600 bg-slate-900 px-2 py-1 text-slate-200 md:w-44"
          >
            {workflowNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.data.label?.trim() || n.id}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={addQuickEdge}
          disabled={!resolvedQuickFrom || !resolvedQuickTo || resolvedQuickFrom === resolvedQuickTo}
          className="rounded-md border border-cyan-400/50 px-2 py-1 text-cyan-200 hover:bg-cyan-500/10 disabled:opacity-40"
        >
          Add arrow
        </button>
      </div>
    ) : null;

  return (
    <div className={workflowImmersive ? "flex h-full min-h-0 flex-col gap-2" : "space-y-3"}>
      {workflowImmersive ? (
        <div className="flex min-h-0 shrink-0 flex-wrap items-center gap-2 border-b border-slate-700/50 pb-2">
          <button
            type="button"
            onClick={() => setWorkflowImmersive(false)}
            className="flex items-center gap-1 rounded-md border border-slate-500/50 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
            title="Close full screen"
          >
            <Minimize2 size={14} /> Exit
          </button>
          <button
            type="button"
            onClick={() => runWithUndoSnapshot(addWorkflowManualNode)}
            className="flex items-center gap-1 rounded-md border border-cyan-400/45 px-2 py-1 text-xs text-cyan-200 hover:bg-cyan-500/10"
          >
            <Plus size={14} /> Manual step
          </button>
          <button
            type="button"
            onClick={undoWorkflow}
            disabled={!undoDepth}
            className="flex items-center gap-1 rounded-md border border-amber-400/50 px-2 py-1 text-xs text-amber-200 hover:bg-amber-500/10 disabled:opacity-40"
            title="Undo last canvas edit (Ctrl/Cmd + Z)"
          >
            <Undo2 size={14} /> Undo
          </button>
          {quickLinkRow}
          {workflowMeta.title ? (
            <span className="ml-auto truncate text-[10px] text-violet-300 md:max-w-[12rem]" title={workflowMeta.title}>
              {workflowMeta.title}
            </span>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-cyan-300">Workflow Studio</p>
              <p className="text-xs text-slate-500">
                Drag cards; link <strong className="text-slate-300">any</strong> step to{" "}
                <strong className="text-slate-300">any</strong> other (A→B, C→B, branches) using ● out then ● in, or the
                From → To row.{" "}
                <strong className="text-slate-300">Full screen</strong> opens a popup with only the canvas for arranging
                cards and arrows.
              </p>
              {workflowMeta.title ? (
                <p className="mt-1 text-xs text-violet-300">Current: {workflowMeta.title}</p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setWorkflowImmersive(true)}
                className="flex items-center gap-1 rounded-md border border-violet-400/45 px-2 py-1 text-xs text-violet-200 hover:bg-violet-500/10"
                title="Popup: only cards, arrows, and layout — no AI panel"
              >
                <Maximize2 size={14} /> Full screen
              </button>
              <button
                type="button"
                onClick={handleExportPdfSafe}
                className="flex items-center gap-1 rounded-md border border-red-400/40 px-2 py-1 text-xs text-red-200 hover:bg-red-500/10"
                title="Download workflow as PDF"
              >
                <FileDown size={14} /> PDF
              </button>
              <button
                type="button"
                onClick={() => void handleExportWordSafe()}
                disabled={exportBusy}
                className="flex items-center gap-1 rounded-md border border-blue-400/40 px-2 py-1 text-xs text-blue-200 hover:bg-blue-500/10 disabled:opacity-50"
                title="Download workflow as Word"
              >
                <FileDown size={14} /> Word
              </button>
              <button
                type="button"
                onClick={() => runWithUndoSnapshot(addWorkflowManualNode)}
                className="flex items-center gap-1 rounded-md border border-cyan-400/45 px-2 py-1 text-xs text-cyan-200 hover:bg-cyan-500/10"
              >
                <Plus size={14} /> Manual step
              </button>
              <button
                type="button"
                onClick={undoWorkflow}
                disabled={!undoDepth}
                className="flex items-center gap-1 rounded-md border border-amber-400/50 px-2 py-1 text-xs text-amber-200 hover:bg-amber-500/10 disabled:opacity-40"
                title="Undo last canvas edit (Ctrl/Cmd + Z)"
              >
                <Undo2 size={14} /> Undo
              </button>
              <button
                type="button"
                onClick={() => runWithUndoSnapshot(relayoutWorkflowStagger)}
                className="flex items-center gap-1 rounded-md border border-slate-600 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
                title="Snap cards into a horizontal row in current order"
              >
                <Rows size={14} /> Relayout
              </button>
              <button
                type="button"
                onClick={addAllStepsAsTasks}
                disabled={!workflowNodes.length}
                className="rounded-md border border-green-400/50 px-2 py-1 text-xs text-green-200 hover:bg-green-500/10 disabled:opacity-40"
              >
                Add all to task board
              </button>
            </div>
          </div>

          {quickLinkRow}
        </>
      )}

      {pendingSource ? (
        <div className="flex items-center gap-2 rounded-md border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <Link2 size={14} />
          <span>
            Link mode: choose <strong className="text-slate-100">input ●</strong> on the target card to connect from{" "}
            <strong className="text-slate-100">{pendingSource}</strong>
          </span>
          <button
            type="button"
            className="ml-auto rounded border border-slate-600 px-2 py-0.5 text-slate-300 hover:bg-slate-800"
            onClick={() => setPendingSource(null)}
          >
            Cancel
          </button>
        </div>
      ) : null}

      <div className={scrollAreaClass}>
        <div
          className={`relative overflow-auto rounded-xl border border-slate-700 bg-[#0a1018] bg-[radial-gradient(circle_at_1px_1px,_rgba(148,163,184,0.12)_1px,_transparent_0)] bg-[length:20px_20px] ${canvasMinClass}`}
        >
          <svg
            className="pointer-events-none absolute left-0 top-0"
            width={canvasSize.width}
            height={canvasSize.height}
            viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
            style={{ minWidth: canvasSize.width, minHeight: canvasSize.height }}
          >
          <defs>
            <marker id={markerId} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" className="fill-cyan-400/80" />
            </marker>
          </defs>
          {workflowEdges.map((edge) => {
            const src = nodeMap.get(edge.source);
            const tgt = nodeMap.get(edge.target);
            if (!src || !tgt) return null;
            const p1 = anchorOut(src);
            const p2 = anchorIn(tgt);
            const d = edgePath(p1.x, p1.y, p2.x, p2.y);
            const selected = selectedEdge?.id === edge.id;
            return (
              <path
                key={edge.id}
                d={d}
                fill="none"
                stroke={selected ? "rgb(34 211 238)" : "rgba(34, 211, 238, 0.45)"}
                strokeWidth={selected ? 3 : 2}
                markerEnd={`url(#${markerId})`}
                className="pointer-events-auto cursor-pointer"
                onClick={() => setSelectedEdgeId((cur) => (cur === edge.id ? null : edge.id))}
              />
            );
          })}
        </svg>

          <div
            className={`relative p-4 ${workflowImmersive ? "flex-1 md:min-h-0" : ""}`}
            style={{ width: canvasSize.width, minHeight: canvasSize.height }}
          >
          {workflowNodes.map((node) => (
            <WorkflowCard
              key={node.id}
              node={node}
              expanded={expandedCardIds[node.id] ?? false}
              onToggleExpand={() => toggleCardExpanded(node.id)}
              selectedOut={pendingSource === node.id}
              onDragHeader={(e) => startDrag(node.id, e)}
              onPatch={(patch) => patchWorkflowNodeData(node.id, patch)}
              onDelete={() => runWithUndoSnapshot(() => deleteWorkflowNode(node.id))}
              onResizeStart={pushUndoSnapshot}
              onOutClick={() => handleOutClick(node.id)}
              onInClick={() => handleInClick(node.id)}
            />
          ))}
          {!workflowNodes.length ? (
            <p className="absolute left-8 top-8 max-w-md text-sm text-slate-500">
              {workflowImmersive ? (
                <>
                  No steps on the canvas. Exit full screen and use the AI <strong className="text-slate-300">Workflow builder</strong>,{" "}
                  or tap <strong className="text-slate-300">Manual step</strong> above.
                </>
              ) : (
                <>
                  No steps yet. Open the AI Assistant → <strong className="text-slate-300">Workflow builder</strong>, choose
                  high or low level detail, and generate. You can also add manual steps and draw arrows between cards.
                </>
              )}
            </p>
          ) : null}
          </div>
        </div>
      </div>

      {selectedEdge ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-cyan-500/35 bg-cyan-950/30 px-3 py-2 text-xs text-cyan-100">
          <span className="text-slate-300">Arrow selected</span>
          <code className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-400">
            {selectedEdge.source} → {selectedEdge.target}
          </code>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <button
              type="button"
              className="flex items-center gap-1 rounded border border-red-500/40 px-2 py-1 text-red-200 hover:bg-red-500/15"
              onClick={() => {
                runWithUndoSnapshot(() => deleteWorkflowEdge(selectedEdge.id));
                setSelectedEdgeId(null);
              }}
            >
              <Trash2 size={12} /> Delete arrow
            </button>
            <button
              type="button"
              className="rounded border border-slate-600 px-2 py-1 text-slate-300 hover:bg-slate-800"
              onClick={() => setSelectedEdgeId(null)}
            >
              Clear selection
            </button>
          </div>
        </div>
      ) : null}

      {!workflowImmersive && workflowEdges.length ? (
        <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3">
          <p className="mb-2 text-xs font-medium text-cyan-300">Connections (arrows)</p>
          <ul className="max-h-32 space-y-1 overflow-y-auto text-xs text-slate-300">
            {workflowEdges.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 rounded border border-slate-700/80 px-2 py-1">
                <button
                  type="button"
                  className={`flex-1 text-left hover:text-cyan-200 ${selectedEdge?.id === e.id ? "text-cyan-200" : ""}`}
                  onClick={() => setSelectedEdgeId(e.id === selectedEdgeId ? null : e.id)}
                >
                  {e.source} → {e.target}
                </button>
                <button
                  type="button"
                  className="rounded border border-slate-600 p-1 text-slate-400 hover:bg-slate-800 hover:text-red-300"
                  title="Remove connection"
                  onClick={() => {
                    runWithUndoSnapshot(() => deleteWorkflowEdge(e.id));
                    if (selectedEdgeId === e.id) setSelectedEdgeId(null);
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </li>
            ))}
          </ul>
          {selectedEdge ? (
            <p className="mt-2 text-[10px] text-slate-500">
              Selected arrow is highlighted on the canvas. Use Delete arrow below or press Delete / Backspace (when not typing in a field).
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function WorkflowCard({
  node,
  expanded,
  onToggleExpand,
  selectedOut,
  onDragHeader,
  onPatch,
  onDelete,
  onResizeStart,
  onOutClick,
  onInClick,
}: {
  node: WorkflowGraphNode;
  expanded: boolean;
  onToggleExpand: () => void;
  selectedOut: boolean;
  onDragHeader: (e: React.PointerEvent) => void;
  onPatch: (patch: Partial<WorkflowStepNodeData>) => void;
  onDelete: () => void;
  onResizeStart: () => void;
  onOutClick: () => void;
  onInClick: () => void;
}) {
  const { position, data, id } = node;
  const updateWorkflowNodeSize = usePlannerStore((s) => s.updateWorkflowNodeSize);
  const width = effectiveCardWidth(node, expanded);
  const anchorY = anchorYOffset(node, expanded);
  const hasSizedBox = node.cardHeight != null;

  const [resize, setResize] = useState<{
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    if (!resize) return;
    const onMove = (e: PointerEvent) => {
      const dw = e.clientX - resize.startX;
      const dh = e.clientY - resize.startY;
      updateWorkflowNodeSize(id, {
        cardWidth: resize.origW + dw,
        cardHeight: resize.origH + dh,
      });
    };
    const onUp = () => setResize(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [resize, id, updateWorkflowNodeSize]);

  const expandedFields = (
    <>
      <input
        value={data.label}
        onChange={(e) => onPatch({ label: e.target.value })}
        className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1 text-sm font-medium text-cyan-100"
        placeholder="Step title"
      />
      <textarea
        value={data.description}
        onChange={(e) => onPatch({ description: e.target.value })}
        className="h-16 w-full shrink-0 resize-none rounded border border-slate-600 bg-slate-950 px-2 py-1 text-xs text-slate-300"
        placeholder="Description"
      />
      <label className="block shrink-0 text-[10px] text-slate-500">
        Data / inputs expected
        <textarea
          value={data.dataIn}
          onChange={(e) => onPatch({ dataIn: e.target.value })}
          className="mt-0.5 h-12 w-full resize-none rounded border border-slate-600 bg-slate-950 px-2 py-1 text-xs text-slate-300"
        />
      </label>
      <label className="block shrink-0 text-[10px] text-slate-500">
        Data / outputs delivered
        <textarea
          value={data.dataOut}
          onChange={(e) => onPatch({ dataOut: e.target.value })}
          className="mt-0.5 h-12 w-full resize-none rounded border border-slate-600 bg-slate-950 px-2 py-1 text-xs text-slate-300"
        />
      </label>
      <div className="grid shrink-0 grid-cols-2 gap-1">
        <label className="text-[10px] text-slate-500">
          Start
          <input
            type="date"
            value={data.startDate}
            onChange={(e) => onPatch({ startDate: e.target.value })}
            className="mt-0.5 w-full rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-[10px]"
          />
        </label>
        <label className="text-[10px] text-slate-500">
          End
          <input
            type="date"
            value={data.endDate}
            onChange={(e) => onPatch({ endDate: e.target.value })}
            className="mt-0.5 w-full rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-[10px]"
          />
        </label>
      </div>
    </>
  );

  return (
    <div
      className={`absolute flex flex-col rounded-xl border border-slate-600 bg-slate-900/95 shadow-[0_8px_30px_rgba(0,0,0,0.45)] ${
        hasSizedBox ? "overflow-hidden" : ""
      }`}
      style={{
        left: position.x,
        top: position.y,
        width,
        minHeight: node.cardHeight ?? undefined,
      }}
    >
      <button
        type="button"
        title="Connect arrow into this step"
        onClick={(e) => {
          e.stopPropagation();
          onInClick();
        }}
        className="absolute z-10 h-4 w-4 rounded-full border-2 border-cyan-400 bg-slate-900 hover:scale-110"
        style={{ left: -8, top: anchorY - 8 }}
      />
      <button
        type="button"
        title="Start connection from this step"
        onClick={(e) => {
          e.stopPropagation();
          onOutClick();
        }}
        className={`absolute z-10 h-4 w-4 rounded-full border-2 bg-slate-900 hover:scale-110 ${
          selectedOut ? "border-amber-400 ring-2 ring-amber-400/50" : "border-cyan-400"
        }`}
        style={{ right: -8, top: anchorY - 8 }}
      />

      <div className="flex shrink-0 items-center justify-between gap-1 rounded-t-xl border-b border-slate-700 bg-slate-800/80 px-2 py-1.5">
        <div
          onPointerDown={onDragHeader}
          className="flex min-w-0 flex-1 cursor-grab items-center gap-1 text-left active:cursor-grabbing"
        >
          <Move size={12} className="shrink-0 text-slate-500" />
          <span className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">{id}</span>
        </div>
        <button
          type="button"
          className="shrink-0 rounded border border-slate-600 p-1 text-slate-400 hover:bg-slate-700 hover:text-cyan-200"
          title={expanded ? "Collapse card" : "Expand — view all fields"}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand();
          }}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        <button
          type="button"
          className="shrink-0 rounded border border-red-400/40 px-1.5 py-0.5 text-[10px] text-red-300 hover:bg-red-500/10"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          Delete
        </button>
      </div>

      {expanded ? (
        hasSizedBox ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div
              className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5 pb-6"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {expandedFields}
            </div>
          </div>
        ) : (
          <div className="relative space-y-2 p-2.5 pb-6" onPointerDown={(e) => e.stopPropagation()}>
            {expandedFields}
          </div>
        )
      ) : hasSizedBox ? (
        <button
          type="button"
          className="min-h-0 flex-1 overflow-y-auto rounded-b-xl px-2.5 py-2.5 text-left transition hover:bg-slate-800/60"
          onClick={onToggleExpand}
        >
          <p className="truncate text-sm font-medium text-cyan-100">{data.label?.trim() || "Untitled step"}</p>
          {(data.description ?? "").trim() ? (
            <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-500">{data.description}</p>
          ) : (
            <p className="mt-1 text-[10px] text-slate-600">Click for full details</p>
          )}
        </button>
      ) : (
        <button
          type="button"
          className="w-full rounded-b-xl px-2.5 py-2.5 text-left transition hover:bg-slate-800/60"
          onClick={onToggleExpand}
        >
          <p className="truncate text-sm font-medium text-cyan-100">{data.label?.trim() || "Untitled step"}</p>
          {(data.description ?? "").trim() ? (
            <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-500">{data.description}</p>
          ) : (
            <p className="mt-1 text-[10px] text-slate-600">Click for full details</p>
          )}
        </button>
      )}

      <button
        type="button"
        className="absolute bottom-0 right-0 z-20 cursor-nwse-resize rounded-tl border border-slate-600 bg-slate-800/95 p-0.5 text-slate-500 hover:border-cyan-500/50 hover:text-cyan-300"
        title="Drag to resize card"
        aria-label="Resize card"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          onResizeStart();
          const baseW = node.cardWidth ?? (expanded ? CARD_WIDTH_EXPANDED : CARD_WIDTH_COMPACT);
          const baseH =
            node.cardHeight ?? (expanded ? RESIZE_BASE_H_EXPANDED : RESIZE_BASE_H_COMPACT);
          setResize({
            startX: e.clientX,
            startY: e.clientY,
            origW: baseW,
            origH: baseH,
          });
        }}
      >
        <CornerDownRight size={12} strokeWidth={2} />
      </button>
    </div>
  );
}
