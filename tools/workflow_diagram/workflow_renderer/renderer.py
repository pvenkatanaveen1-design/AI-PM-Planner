from __future__ import annotations

import html
import textwrap
from pathlib import Path

from graphviz import Digraph

from .models import WorkflowConfig, WorkflowEdge, WorkflowNode
from .themes import WorkflowTheme, get_theme


class WorkflowRenderer:
    """Graphviz-based workflow renderer optimized for presentation PDFs."""

    def __init__(self, config: WorkflowConfig):
        self.config = config
        self.theme = get_theme(config.theme)

    def render_pdf(self, output_path: str | Path) -> Path:
        output_path = Path(output_path)
        dot = self.build_graph()
        rendered = dot.render(
            filename=output_path.stem,
            directory=str(output_path.parent),
            format="pdf",
            cleanup=True,
        )
        return Path(rendered)

    def render_svg(self, output_path: str | Path) -> Path:
        output_path = Path(output_path)
        dot = self.build_graph()
        rendered = dot.render(
            filename=output_path.stem,
            directory=str(output_path.parent),
            format="svg",
            cleanup=True,
        )
        return Path(rendered)

    def save_dot(self, output_path: str | Path) -> Path:
        output_path = Path(output_path)
        output_path.write_text(self.build_graph().source, encoding="utf-8")
        return output_path

    def build_graph(self) -> Digraph:
        graph = Digraph("workflow", engine="dot")
        self._apply_graph_defaults(graph)
        self._add_title(graph)
        self._add_nodes(graph)
        self._add_edges(graph)
        self._add_legend(graph)
        return graph

    def _apply_graph_defaults(self, graph: Digraph) -> None:
        graph.attr(
            rankdir=self.config.direction,
            bgcolor=self.theme.canvas_bg,
            pad="0.35",
            margin="0.10",
            nodesep="0.60",
            ranksep="0.95",
            splines="ortho",
            overlap="false",
            outputorder="edgesfirst",
            concentrate="false",
            newrank="true",
            compound="true",
            fontname="Inter, Arial, Helvetica, sans-serif",
            labeljust="l",
        )
        graph.attr(
            "node",
            shape="rect",
            style="rounded,filled",
            fontname="Inter, Arial, Helvetica, sans-serif",
            fontsize="11",
            margin="0.12,0.08",
            penwidth="1.4",
            color=self.theme.primary,
            fontcolor=self.theme.text,
            width="1.45",
            height="0.55",
            fixedsize="false",
        )
        graph.attr(
            "edge",
            color=self.theme.primary_dark,
            penwidth="1.7",
            arrowsize="0.75",
            fontname="Inter, Arial, Helvetica, sans-serif",
            fontsize="9",
            fontcolor=self.theme.muted_text,
        )

    def _add_title(self, graph: Digraph) -> None:
        subtitle = f'<BR/><FONT POINT-SIZE="12" COLOR="{self.theme.muted_text}">{_esc(self.config.subtitle)}</FONT>' if self.config.subtitle else ""
        graph.attr(
            label=f'<\n<FONT POINT-SIZE="22"><B>{_esc(self.config.title)}</B></FONT>{subtitle}\n>',
            labelloc="t",
        )

    def _add_nodes(self, graph: Digraph) -> None:
        phase_ids = {phase.id for phase in self.config.phases}
        nodes_by_phase: dict[str | None, list[WorkflowNode]] = {}
        for node in self.config.nodes:
            phase_id = node.phase if node.phase in phase_ids else None
            nodes_by_phase.setdefault(phase_id, []).append(node)

        for phase in self.config.phases:
            phase_nodes = nodes_by_phase.pop(phase.id, [])
            if not phase_nodes:
                continue
            with graph.subgraph(name=f"cluster_{_dot_id(phase.id)}") as cluster:
                cluster.attr(
                    label=phase.label,
                    color=phase.color or self.theme.cluster_border,
                    fillcolor=self.theme.cluster_fill,
                    style="rounded,filled",
                    penwidth="1.0",
                    fontname="Inter, Arial, Helvetica, sans-serif",
                    fontsize="12",
                    fontcolor=self.theme.muted_text,
                    margin="12",
                )
                for node in phase_nodes:
                    cluster.node(_dot_id(node.id), label=self._node_label(node), **self._node_attrs(node))

        for node in nodes_by_phase.pop(None, []):
            graph.node(_dot_id(node.id), label=self._node_label(node), **self._node_attrs(node))

    def _add_edges(self, graph: Digraph) -> None:
        for edge in self.config.edges:
            graph.edge(
                _dot_id(edge.source),
                _dot_id(edge.target),
                label=_esc(edge.label or ""),
                **self._edge_attrs(edge),
            )

    def _add_legend(self, graph: Digraph) -> None:
        if not self.config.legend:
            return

        lines = [
            f'<TR><TD ALIGN="LEFT"><B>{_esc(item.label)}</B></TD><TD ALIGN="LEFT">{_esc(item.description)}</TD></TR>'
            for item in self.config.legend
        ]
        label = (
            '<<TABLE BORDER="0" CELLBORDER="0" CELLPADDING="4">'
            '<TR><TD ALIGN="LEFT" COLSPAN="2"><B>Legend</B></TD></TR>'
            + "".join(lines)
            + "</TABLE>>"
        )
        graph.node(
            "__legend",
            label=label,
            shape="plain",
            fontname="Inter, Arial, Helvetica, sans-serif",
            fontcolor=self.theme.muted_text,
        )

    def _node_label(self, node: WorkflowNode) -> str:
        label = _wrapped_html(node.label, width=22)
        if node.description:
            description = _wrapped_html(node.description, width=28, color=self.theme.muted_text, size=9)
            return f"<{label}<BR/>{description}>"
        return f"<{label}>"

    def _node_attrs(self, node: WorkflowNode) -> dict[str, str]:
        shape = "rect"
        fill = self.theme.node_fill
        width = "1.55"
        height = "0.56"

        if node.kind == "start":
            shape = "oval"
            fill = self.theme.start_fill
        elif node.kind == "end":
            shape = "oval"
            fill = self.theme.end_fill
        elif node.kind == "approval":
            shape = "diamond"
            fill = self.theme.approval_fill
            width = "1.45"
            height = "0.95"
        elif node.kind == "milestone":
            shape = "doublecircle"
            fill = self.theme.milestone_fill
            width = "0.85"
            height = "0.85"
        elif node.kind == "api":
            shape = "component"
            fill = self.theme.api_fill
        elif node.kind == "data":
            shape = "cylinder"
            fill = self.theme.data_fill

        return {
            "shape": shape,
            "fillcolor": fill,
            "width": width,
            "height": height,
        }

    def _edge_attrs(self, edge: WorkflowEdge) -> dict[str, str]:
        attrs = {
            "constraint": "true" if edge.constraint else "false",
            "minlen": str(max(1, edge.minlen)),
            "weight": str(max(1, edge.weight)),
        }

        if edge.kind == "optional":
            attrs.update({"color": self.theme.optional_edge, "style": "dashed", "penwidth": "1.3"})
        elif edge.kind == "feedback":
            attrs.update(
                {
                    "color": self.theme.feedback_edge,
                    "style": "dashed",
                    "constraint": "false",
                    "weight": "1",
                    "penwidth": "1.3",
                },
            )
        elif edge.kind == "blocked":
            attrs.update({"color": self.theme.blocked_edge, "style": "bold", "penwidth": "1.8"})

        return attrs


def _dot_id(value: str) -> str:
    return value.replace("-", "_").replace(" ", "_")


def _esc(value: str | None) -> str:
    return html.escape(value or "")


def _wrapped_html(value: str, width: int, color: str | None = None, size: int | None = None) -> str:
    lines = textwrap.wrap(value, width=width, break_long_words=False) or [value]
    attrs = []
    if color:
        attrs.append(f'COLOR="{color}"')
    if size:
        attrs.append(f'POINT-SIZE="{size}"')
    font_open = f"<FONT {' '.join(attrs)}>" if attrs else ""
    font_close = "</FONT>" if attrs else ""
    return font_open + "<BR/>".join(_esc(line) for line in lines) + font_close
