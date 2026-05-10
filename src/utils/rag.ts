import type { RagChunk } from "@/types/planner";

const CHUNK_SIZE = 900;
const CHUNK_OVERLAP = 120;
const MAX_TOTAL_CHARS = 400_000;

function id(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

/** Split plain text into overlapping chunks for retrieval. */
export function chunkPlainText(fullText: string, fileName: string): RagChunk[] {
  const safeName = fileName.replace(/[^\w.-]+/g, "_").slice(0, 48);
  const trimmed = fullText.replace(/\r\n/g, "\n").trim();
  if (!trimmed) return [];
  const capped = trimmed.length > MAX_TOTAL_CHARS ? trimmed.slice(0, MAX_TOTAL_CHARS) : trimmed;
  const chunks: RagChunk[] = [];
  let start = 0;
  let part = 0;
  while (start < capped.length) {
    const end = Math.min(start + CHUNK_SIZE, capped.length);
    const slice = capped.slice(start, end).trim();
    if (slice.length > 0) {
      chunks.push({ id: id(`chunk_${safeName}_${part}`), text: slice });
      part += 1;
    }
    if (end >= capped.length) break;
    start = Math.max(0, end - CHUNK_OVERLAP);
  }
  return chunks;
}

function tokenizeForMatch(s: string): string[] {
  return s
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 2);
}

/** Cheap lexical retrieval — good enough for MVP without embeddings. */
export function retrieveRelevantChunks(query: string, chunks: RagChunk[], topK: number): RagChunk[] {
  if (!chunks.length || !query.trim()) return [];
  const terms = tokenizeForMatch(query);
  if (!terms.length) return chunks.slice(0, topK);

  const scored = chunks.map((chunk) => {
    const lower = chunk.text.toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (lower.includes(t)) score += 1;
    }
    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const picked: RagChunk[] = [];
  for (const { chunk, score } of scored) {
    if (score === 0 && picked.length >= topK) break;
    if (picked.length >= topK) break;
    if (score > 0 || picked.length === 0) picked.push(chunk);
  }
  return picked.slice(0, topK);
}

export function formatChunksForPrompt(chunks: RagChunk[]): string {
  return chunks.map((c, i) => `[SOURCE ${i + 1} id=${c.id}]\n${c.text}`).join("\n\n---\n\n");
}
