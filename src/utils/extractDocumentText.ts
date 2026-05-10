/** Fallback if `pdfjs-dist` build does not expose `version` in this environment. */
const PDFJS_VERSION_FALLBACK = "5.3.31";

/**
 * Pull plain text from uploads used for PM document Q&A / RAG.
 * Runs in the browser only (PDF worker loaded from CDN).
 */
export async function extractPlainTextFromUpload(file: File): Promise<string> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".txt") || name.endsWith(".md")) {
    return file.text();
  }

  if (name.endsWith(".docx")) {
    const mod = await import("mammoth");
    const extractRawText =
      typeof mod.extractRawText === "function"
        ? mod.extractRawText
        : typeof mod.default?.extractRawText === "function"
          ? mod.default.extractRawText
          : null;
    if (!extractRawText) throw new Error("Could not load Word (.docx) text extractor.");
    const arrayBuffer = await file.arrayBuffer();
    const result = await extractRawText({ arrayBuffer });
    return result.value ?? "";
  }

  if (name.endsWith(".pdf")) {
    if (typeof window === "undefined") {
      throw new Error("PDF parsing requires a browser environment.");
    }
    const arrayBuffer = await file.arrayBuffer();
    // Explicit path helps Next/Turbopack resolve the ESM entry (`pdfjs-dist-build.d.ts` maps typings).
    const pdfjs = await import("pdfjs-dist/build/pdf.mjs");
    const pdfjsVer =
      "version" in pdfjs && typeof (pdfjs as { version?: string }).version === "string"
        ? (pdfjs as { version: string }).version
        : PDFJS_VERSION_FALLBACK;
    pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsVer}/build/pdf.worker.min.mjs`;

    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
    const pdf = await loadingTask.promise;
    const parts: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const line = content.items
        .map((item) => {
          if (item && typeof item === "object" && "str" in item) {
            return String((item as { str: string }).str);
          }
          return "";
        })
        .join(" ");
      parts.push(line);
    }

    return parts.join("\n\n");
  }

  throw new Error("Unsupported file type for text extraction.");
}
