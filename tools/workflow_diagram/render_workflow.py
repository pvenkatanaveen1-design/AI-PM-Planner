from __future__ import annotations

import argparse
import json
from pathlib import Path

from workflow_renderer.models import workflow_from_dict
from workflow_renderer.renderer import WorkflowRenderer


def main() -> None:
    parser = argparse.ArgumentParser(description="Render professional workflow diagrams to PDF/SVG.")
    parser.add_argument("config", type=Path, help="Path to workflow JSON config.")
    parser.add_argument("--out", type=Path, default=Path("dist/workflow.pdf"), help="Output file path.")
    parser.add_argument("--format", choices=["pdf", "svg", "dot"], default="pdf", help="Export format.")
    args = parser.parse_args()

    raw = json.loads(args.config.read_text(encoding="utf-8"))
    config = workflow_from_dict(raw)
    renderer = WorkflowRenderer(config)
    args.out.parent.mkdir(parents=True, exist_ok=True)

    if args.format == "pdf":
        result = renderer.render_pdf(args.out)
    elif args.format == "svg":
        result = renderer.render_svg(args.out)
    else:
        result = renderer.save_dot(args.out)

    print(f"Rendered {result}")


if __name__ == "__main__":
    main()
