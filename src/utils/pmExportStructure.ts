import { HeadingLevel, Paragraph, TextRun } from "docx";

/** Parsed block for PM case study / prioritization exports (PDF + Word). */
export type PmExportBlock =
  | { kind: "h1"; text: string }
  | { kind: "h2"; text: string }
  | { kind: "h3"; text: string }
  | { kind: "p"; text: string }
  | { kind: "bullet"; text: string }
  | { kind: "spacer" };

/** Light cleanup: keep single-line readable; strip markdown emphasis noise for exports. */
export function cleanPmExportFragment(value: string): string {
  return value
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
    .replace(/[━─├└│]/g, "-")
    .replace(/[₹]/g, "Rs.")
    .replace(/[—–→]/g, "-")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Insert line breaks so # headings, Pattern titles, and bullets are not glued to prior text
 * (common when the model returns "# Problem * bullet" on one line).
 */
export function normalizePmExportRaw(raw: string): string {
  let s = raw.replace(/\r\n/g, "\n").trim();
  // "# Heading *" → newline before bullet
  s = s.replace(/(#\s+[^\n#]+?)\s+(\*\s+)/g, "$1\n$2");
  // Non-newline before # heading
  s = s.replace(/([^\n])(#{1,6}\s)/g, "$1\n\n$2");
  // Pattern title:
  s = s.replace(/([^\n])(Pattern title:)/gi, "$1\n\n$2");
  // AI Assistant Answer heading
  s = s.replace(/([^\n])(#\s*AI\s+Assistant\s+Answer\b)/gi, "$1\n\n$2");
  return s;
}

export function parsePmMarkdownLikeBlocks(raw: string): PmExportBlock[] {
  const normalized = normalizePmExportRaw(raw);
  const lines = normalized.split("\n");
  const out: PmExportBlock[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      out.push({ kind: "spacer" });
      continue;
    }
    if (/^={3,}$/.test(line) || /^-{3,}$/.test(line)) {
      out.push({ kind: "spacer" });
      continue;
    }

    if (/^PRIORITIZATION\s+OPTIONS\b/i.test(line)) {
      const cleaned = cleanPmExportFragment(line.replace(/=+$/g, ""));
      out.push({ kind: "h2", text: cleaned || "Prioritization options" });
      continue;
    }

    const hashMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (hashMatch) {
      const level = hashMatch[1].length;
      const text = cleanPmExportFragment(hashMatch[2]);
      if (!text) continue;
      if (level <= 1) out.push({ kind: "h1", text });
      else if (level === 2) out.push({ kind: "h2", text });
      else out.push({ kind: "h3", text });
      continue;
    }

    if (/^pattern title:/i.test(line)) {
      const rest = line.replace(/^pattern title:\s*/i, "").trim();
      out.push({ kind: "h3", text: cleanPmExportFragment(rest || "Pattern") });
      continue;
    }

    if (/^option\s+[a-z0-9]+:/i.test(line)) {
      out.push({ kind: "h3", text: cleanPmExportFragment(line) });
      continue;
    }

    if (/^SCORING\b/i.test(line) || /^NEXT\s+STEPS\b/i.test(line)) {
      out.push({ kind: "h3", text: cleanPmExportFragment(line.replace(/=+$/g, "")) });
      continue;
    }

    const starBullet = line.match(/^\*\s+(.+)$/);
    if (starBullet) {
      out.push({ kind: "bullet", text: cleanPmExportFragment(starBullet[1]) });
      continue;
    }

    const dashBullet = line.match(/^-\s+(.+)$/);
    if (dashBullet) {
      out.push({ kind: "bullet", text: cleanPmExportFragment(dashBullet[1]) });
      continue;
    }

    out.push({ kind: "p", text: cleanPmExportFragment(line) });
  }

  return out;
}

/** Merge consecutive spacers into one for cleaner PDF/Word output. */
export function compactPmBlocks(blocks: PmExportBlock[]): PmExportBlock[] {
  const merged: PmExportBlock[] = [];
  let lastSpacer = false;
  for (const b of blocks) {
    if (b.kind === "spacer") {
      if (!lastSpacer) {
        merged.push(b);
        lastSpacer = true;
      }
      continue;
    }
    lastSpacer = false;
    merged.push(b);
  }
  return merged;
}

const DOCX_HEADING_SCALE = [
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
] as const;

function docxHeadingForDepth(firstLevel: 3 | 4, depth: 1 | 2 | 3): (typeof HeadingLevel)[keyof typeof HeadingLevel] {
  const idx = firstLevel - 3 + (depth - 1);
  return DOCX_HEADING_SCALE[Math.min(Math.max(idx, 0), DOCX_HEADING_SCALE.length - 1)];
}

/**
 * Map structured blocks to Word paragraphs. `firstHeadingLevel` should be 4 when the parent section title is already Heading 3 (e.g. full planner export).
 */
export function pmBlocksToDocxParagraphs(blocks: PmExportBlock[], options?: { firstHeadingLevel?: 3 | 4 }): Paragraph[] {
  const firstLevel = options?.firstHeadingLevel ?? 3;
  const compact = compactPmBlocks(blocks);
  const paras: Paragraph[] = [];
  for (const b of compact) {
    if (b.kind === "spacer") {
      paras.push(new Paragraph({ text: "" }));
      continue;
    }
    if (b.kind === "h1") {
      paras.push(
        new Paragraph({
          heading: docxHeadingForDepth(firstLevel, 1),
          children: [new TextRun(b.text)],
        }),
      );
      continue;
    }
    if (b.kind === "h2") {
      paras.push(
        new Paragraph({
          heading: docxHeadingForDepth(firstLevel, 2),
          children: [new TextRun(b.text)],
        }),
      );
      continue;
    }
    if (b.kind === "h3") {
      paras.push(
        new Paragraph({
          heading: docxHeadingForDepth(firstLevel, 3),
          children: [new TextRun(b.text)],
        }),
      );
      continue;
    }
    if (b.kind === "bullet") {
      paras.push(
        new Paragraph({
          bullet: { level: 0 },
          children: [new TextRun(b.text)],
        }),
      );
      continue;
    }
    paras.push(new Paragraph({ children: [new TextRun(b.text)] }));
  }
  return paras;
}
