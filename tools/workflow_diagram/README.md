# Professional Workflow Diagram Renderer

This tool generates executive-ready workflow diagrams using Python and Graphviz.

## Recommended Library Stack

Use **Graphviz** as the primary renderer.

Why Graphviz:

- Purpose-built graph layout engine with mature PDF/SVG output.
- Supports left-to-right and top-to-bottom process maps through `rankdir`.
- Provides automatic spacing, ranking, edge routing, clusters, and node shapes.
- Produces vector PDFs that stay sharp in presentations.
- Better suited than matplotlib for process diagrams because the layout engine understands graph structure.

Use this stack:

- `graphviz` Python package for DOT generation.
- System Graphviz binary for layout and PDF/SVG rendering.
- JSON configs for workflow definitions.
- Optional later: `networkx` for graph analysis before rendering.

## Why The Current Layout Looks Bad

The previous layout relied too heavily on canvas positions and simple connector routing. That creates common workflow problems:

- Nodes squeeze into one row when there are too many phases.
- Long feedback arrows cut through boxes.
- Arrows are routed after boxes or without awareness of node collisions.
- Box widths vary visually and create uneven rhythm.
- Dense labels make nodes too wide or text too small.
- Manual x/y layout does not understand dependencies, approvals, or graph ranks.

Professional workflow diagrams should let graph structure drive layout first, then apply visual polish.

## Design Principles

- Keep the main flow left-to-right for executive readability.
- Use phases/clusters to group related work.
- Use approval diamonds sparingly for true decision gates.
- Prefer short node labels; put long detail in a companion table or step appendix.
- Draw feedback loops as dashed, non-ranking edges so they do not destroy the main flow.
- Keep arrow labels short: `approved`, `rework`, `blocked`, `parallel`.
- Use vector PDF/SVG output for sharp presentation screens.
- Keep colors restrained: one primary connector color, subtle fills, muted phase containers.

## Folder Structure

```text
tools/workflow_diagram/
  README.md
  requirements.txt
  render_workflow.py
  sample_workflow.json
  workflow_renderer/
    __init__.py
    models.py
    renderer.py
    themes.py
```

## Setup

Install system Graphviz first:

- Windows: `winget install graphviz`
- macOS: `brew install graphviz`
- Ubuntu/Debian: `sudo apt-get install graphviz`

Then install Python dependencies:

```bash
cd tools/workflow_diagram
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## Render PDF

```bash
python render_workflow.py sample_workflow.json --out dist/product-launch-workflow.pdf --format pdf
```

## Render SVG

```bash
python render_workflow.py sample_workflow.json --out dist/product-launch-workflow.svg --format svg
```

## Export DOT For Debugging

```bash
python render_workflow.py sample_workflow.json --out dist/product-launch-workflow.dot --format dot
```

## Best Graphviz Settings Used

- `rankdir=LR`: clean left-to-right flow.
- `splines=ortho`: enterprise-style elbow connectors.
- `outputorder=edgesfirst`: boxes sit above connectors.
- `nodesep=0.60`: horizontal/vertical node breathing room.
- `ranksep=0.95`: separation between workflow stages.
- `compound=true`: supports clustered phase containers.
- `newrank=true`: improves cluster ranking behavior.
- Feedback edges use `constraint=false` to avoid breaking the main flow.

## Scaling For Complex Workflows

For large workflows:

- Split workflows into 8-12 node swimlane segments.
- Use phases to group nodes.
- Mark feedback loops as `kind: "feedback"` and `constraint: false`.
- Use concise labels in nodes and keep detailed descriptions outside the map.
- Generate both PDF for presentation and SVG for web embedding.
