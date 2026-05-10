# AI PM Planner

**Repository:** [github.com/pvenkatanaveen1-design/AI-PM-Planner](https://github.com/pvenkatanaveen1-design/AI-PM-Planner)

Personal **AI product-management and life planner** in the browser: tasks, focus time, study/food/coach modes, **PM-style case research**, **document Q&A (RAG)**, and a **visual workflow studio**—with **PDF / Word / JSON** export. AI runs on **Google Gemini** using **your API key** (bring-your-own-key). Planner data stays **local** in this browser unless you export or clear it.

---

## How to run

**Requirements:** [Node.js](https://nodejs.org/) 20+ (or the version your team uses with Next.js 16).

```bash
git clone https://github.com/pvenkatanaveen1-design/AI-PM-Planner.git
cd AI-PM-Planner
npm install
npm run dev
```

- **Landing / start:** [http://localhost:3000](http://localhost:3000)  
- **Workspace (main app):** [http://localhost:3000/workspace](http://localhost:3000/workspace) — or click **Open workspace** on the start page.

**Production build:**

```bash
npm run build
npm run start
```

**Lint:**

```bash
npm run lint
```

---

## About the app

AI PM Planner is a **single-page workspace** with:

- A **task board** (tasks, subtasks, categories, priorities, due dates, filters: Today / Week / All / Pending).
- **Focus sessions** (timer + history; streaks and “focused time” in the header).
- **Product / PM workspace** for structured research and prioritization.
- **Workflow Studio** for AI-generated or hand-drawn step graphs (nodes and arrows), plus push-to-task-board.
- **Study**, **Food**, and **AI Coach** planners in the same shell.
- **Weekly view** and **Settings** (API key, preferences).

There is **no server-side user account**: persistence uses **browser storage**. Treat exports as your backup.

---

## Usage (quick guide)

1. **Gemini API key**  
   Create a key in [Google AI Studio](https://aistudio.google.com/apikey). In the app, open **Settings** or **API Key** and paste it. The key is stored **only in this browser**.

2. **Tasks**  
   Under **All Tasks**, add items, use filters, mark done, add subtasks, or **Start focus** on a task.

3. **PM workspace**  
   - Enter a **topic / initiative** and run **Research (case + prioritization)**.  
   - Output follows a PM-oriented structure: **Problem → Analysis → Solution → Real-world patterns → Expected result → AI Assistant Answer**, then a separate **Prioritization** block (options, scoring, next steps).  
   - **Upload** a `.txt`, `.md`, `.pdf`, or `.docx` file for **document Q&A**. Optional **Strict RAG** limits answers to the uploaded text.  
   - Add PM output to the task board or use **Export PDF / Word** from the workspace area (selected sections).

4. **Workflow Studio**  
   Describe an outcome, pick domain and detail level, **Generate workflow**, edit nodes/arrows, then **Add all to task board** if you want execution tasks.

5. **Global export** (header)  
   **Export PDF**, **Export Word**, or **Export JSON** for a full snapshot (tasks, PM fields, saved AI plans, focus, etc.—see in-app tooltips).  
   **Log out** returns to the start page (`/`).

---

## AI (Gemini)

| Topic | Detail |
|--------|--------|
| **Provider** | [Google Gemini](https://ai.google.dev/) (`generateContent` API). |
| **BYOK** | You supply the key in the app; there is no bundled API key in this repo. |
| **Model** | Configured in code (e.g. `gemini-2.5-flash` in `src/utils/gemini.ts`). Change there if you adopt a different model name. |
| **What AI does** | Drafts study/food/coach plans, PM case + prioritization, workflow JSON, RAG-grounded answers, workflow graph suggestions. |
| **RAG** | Uploaded files are chunked in the browser; relevant chunks are sent with the prompt (see `src/utils/rag.ts`). Not “Gemini memory”—context is rebuilt per request from your upload. |
| **Accuracy** | Treat generated content as **draft PM/Copilot output**. Verify facts; use **Strict RAG** when answers must stick to a document. |

---

## Tech stack

| Layer | Choice |
|--------|--------|
| Framework | **Next.js** 16 (App Router), **React** 19 |
| Language | **TypeScript** |
| Styling | **Tailwind CSS** 4 |
| State | **Zustand** |
| UI motion | **Framer Motion** (where used) |
| AI HTTP | **Gemini REST** (`fetch` in `src/utils/gemini.ts`) |
| PDF export | **jsPDF**, **jspdf-autotable** |
| Word export | **docx** |
| Downloads | **file-saver** |
| File ingestion | **pdfjs-dist**, **mammoth** (`.docx`), plain text for `.txt` / `.md` |
| Icons | **lucide-react** |
| Date helpers | **dayjs** |

---

## Project layout (high level)

```
src/app/           # Routes: / (landing), /workspace (main UI)
src/components/    # e.g. WorkflowStudio, LoginLandingActions
src/store/         # Zustand planner store
src/types/         # Shared TS types
src/utils/         # Gemini, prompts, RAG, PDF/Word export, workflow parsing
```

---

## Optional: generate a slide deck (local script)

If you use the included `generate-ppt.js` + `pptxgenjs`, run:

```bash
node generate-ppt.js
```

Output is a `.pptx` in the project folder (for your own decks; not required to run the app).

---

## Privacy & data

- Planner state lives in **local browser storage** until you **export** or **clear** it.
- **API keys** are stored locally; requests go **directly from the browser to Google** for Gemini (review Google’s terms and your org policies).
- For sensitive programs, prefer **Strict RAG** and avoid pasting secrets into topic fields.

---

## License

This project is private unless you add a public license file.
