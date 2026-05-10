from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal


NodeKind = Literal["start", "process", "approval", "milestone", "api", "data", "end"]
EdgeKind = Literal["primary", "optional", "feedback", "blocked"]


@dataclass(frozen=True)
class WorkflowNode:
    id: str
    label: str
    phase: str | None = None
    kind: NodeKind = "process"
    description: str | None = None


@dataclass(frozen=True)
class WorkflowEdge:
    source: str
    target: str
    label: str | None = None
    kind: EdgeKind = "primary"
    constraint: bool = True
    minlen: int = 1
    weight: int = 2


@dataclass(frozen=True)
class WorkflowPhase:
    id: str
    label: str
    color: str | None = None


@dataclass(frozen=True)
class WorkflowLegendItem:
    label: str
    kind: NodeKind | EdgeKind
    description: str


@dataclass(frozen=True)
class WorkflowConfig:
    title: str
    subtitle: str | None
    direction: Literal["LR", "TB"]
    theme: str
    phases: list[WorkflowPhase]
    nodes: list[WorkflowNode]
    edges: list[WorkflowEdge]
    legend: list[WorkflowLegendItem] = field(default_factory=list)


def workflow_from_dict(raw: dict[str, Any]) -> WorkflowConfig:
    phases = [WorkflowPhase(**phase) for phase in raw.get("phases", [])]
    nodes = [WorkflowNode(**node) for node in raw.get("nodes", [])]
    edges = [WorkflowEdge(**edge) for edge in raw.get("edges", [])]
    legend = [WorkflowLegendItem(**item) for item in raw.get("legend", [])]

    if not nodes:
        raise ValueError("Workflow config must contain at least one node.")

    node_ids = {node.id for node in nodes}
    if len(node_ids) != len(nodes):
        raise ValueError("Workflow node ids must be unique.")

    for edge in edges:
        if edge.source not in node_ids:
            raise ValueError(f"Edge source '{edge.source}' does not match any node id.")
        if edge.target not in node_ids:
            raise ValueError(f"Edge target '{edge.target}' does not match any node id.")

    return WorkflowConfig(
        title=str(raw.get("title") or "Workflow"),
        subtitle=raw.get("subtitle"),
        direction=raw.get("direction", "LR"),
        theme=raw.get("theme", "executive"),
        phases=phases,
        nodes=nodes,
        edges=edges,
        legend=legend,
    )
