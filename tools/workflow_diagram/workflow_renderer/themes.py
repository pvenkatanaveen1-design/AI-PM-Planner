from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class WorkflowTheme:
    name: str
    canvas_bg: str
    text: str
    muted_text: str
    primary: str
    primary_dark: str
    node_fill: str
    approval_fill: str
    milestone_fill: str
    api_fill: str
    data_fill: str
    start_fill: str
    end_fill: str
    cluster_fill: str
    cluster_border: str
    optional_edge: str
    feedback_edge: str
    blocked_edge: str


THEMES: dict[str, WorkflowTheme] = {
    "executive": WorkflowTheme(
        name="executive",
        canvas_bg="#FFFFFF",
        text="#12343B",
        muted_text="#5D6D73",
        primary="#087F6F",
        primary_dark="#005C50",
        node_fill="#ECFDF8",
        approval_fill="#F3F8FF",
        milestone_fill="#FFF7E6",
        api_fill="#EEF4FF",
        data_fill="#F7F3FF",
        start_fill="#E8FFF1",
        end_fill="#F0FAFF",
        cluster_fill="#F8FBFC",
        cluster_border="#B8D3D0",
        optional_edge="#5F8EA3",
        feedback_edge="#A05A2C",
        blocked_edge="#B42318",
    ),
    "slate": WorkflowTheme(
        name="slate",
        canvas_bg="#FFFFFF",
        text="#172033",
        muted_text="#64748B",
        primary="#2563EB",
        primary_dark="#1D4ED8",
        node_fill="#EFF6FF",
        approval_fill="#F5F3FF",
        milestone_fill="#FFFBEB",
        api_fill="#ECFEFF",
        data_fill="#F8FAFC",
        start_fill="#ECFDF5",
        end_fill="#F0F9FF",
        cluster_fill="#F8FAFC",
        cluster_border="#CBD5E1",
        optional_edge="#64748B",
        feedback_edge="#EA580C",
        blocked_edge="#DC2626",
    ),
}


def get_theme(name: str) -> WorkflowTheme:
    return THEMES.get(name, THEMES["executive"])
