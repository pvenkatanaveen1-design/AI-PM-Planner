import { Brain, FileDown, GitBranch, KeyRound, LayoutDashboard, Shield } from "lucide-react";
import { LoginLandingActions } from "@/components/LoginLandingActions";

const GEMINI_KEY_URL = "https://aistudio.google.com/apikey";

export default function LoginPage() {
  return (
    <main className="relative h-dvh max-h-dvh overflow-hidden bg-[#080c12] text-slate-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(34,211,238,0.08),transparent_45%),radial-gradient(circle_at_80%_0%,rgba(139,92,246,0.06),transparent_40%)]" />
      <div className="relative mx-auto flex h-full max-h-full w-full max-w-4xl flex-col px-4 py-3 sm:px-5 sm:py-4">
        {/* Top: brand + enter workspace / Gemini */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 pb-2.5 sm:pb-3">
          <p className="font-mono text-[10px] font-semibold tracking-[0.28em] text-cyan-400/90 sm:text-[11px] sm:tracking-[0.32em]">
            AI PM PLANNER
          </p>
          <LoginLandingActions />
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-center gap-3 overflow-y-auto overscroll-contain py-3 sm:gap-3.5 sm:overflow-visible sm:py-2 md:py-4">
          <header className="shrink-0">
            <h1 className="text-lg font-semibold leading-snug tracking-tight text-slate-50 sm:text-xl md:text-2xl">
              Your workspace for planning, PM research, and workflows
            </h1>
            <p className="mt-2 max-w-3xl text-xs leading-relaxed text-slate-400 sm:text-sm">
              Manage <strong className="font-medium text-slate-300">tasks</strong>,{" "}
              <strong className="font-medium text-slate-300">subtasks</strong>, and{" "}
              <strong className="font-medium text-slate-300">focus sessions</strong>. Use the{" "}
              <strong className="font-medium text-slate-300">Product / PM workspace</strong> for topic research,
              prioritization, and optional <strong className="font-medium text-slate-300">document Q&amp;A</strong> — upload{" "}
              <strong className="font-medium text-slate-300">.txt</strong>, <strong className="font-medium text-slate-300">.md</strong>,{" "}
              <strong className="font-medium text-slate-300">.pdf</strong>, or <strong className="font-medium text-slate-300">.docx</strong>{" "}
              in the PM panel for RAG-style answers. Map processes in <strong className="font-medium text-slate-300">Workflow Studio</strong>{" "}
              (steps and arrows). Export plans from the <strong className="font-medium text-slate-300">workspace header</strong> to{" "}
              <strong className="font-medium text-slate-300">PDF</strong> or <strong className="font-medium text-slate-300">Word</strong>.
            </p>
            <p className="mt-2 max-w-3xl text-xs leading-relaxed text-slate-500 sm:text-sm">
              <strong className="font-medium text-slate-400">AI:</strong> study, food, coach, PM, and workflow generation use
              Google Gemini. Add your API key under <strong className="text-slate-300">Settings</strong> or{" "}
              <strong className="text-slate-300">API Key</strong> after you enter the workspace.
            </p>
          </header>

          <ul className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
            <li className="flex gap-2 rounded-lg border border-cyan-500/25 bg-slate-900/70 p-2.5 backdrop-blur sm:p-3">
              <LayoutDashboard className="mt-0.5 shrink-0 text-cyan-400" size={16} />
              <div className="min-w-0">
                <p className="text-xs font-medium text-cyan-200">Workspace</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500 sm:text-xs sm:leading-relaxed">
                  Boards for tasks and subtasks, filters, and focus timers. Everything stays in this browser until you export
                  or clear it.
                </p>
              </div>
            </li>
            <li className="flex gap-2 rounded-lg border border-violet-500/25 bg-slate-900/70 p-2.5 backdrop-blur sm:p-3">
              <Brain className="mt-0.5 shrink-0 text-violet-400" size={16} />
              <div className="min-w-0">
                <p className="text-xs font-medium text-violet-200">PM workspace</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500 sm:text-xs sm:leading-relaxed">
                  Case-style research, prioritization, and optional RAG answers from files you upload.
                </p>
              </div>
            </li>
            <li className="flex gap-2 rounded-lg border border-emerald-500/25 bg-slate-900/70 p-2.5 backdrop-blur sm:p-3">
              <GitBranch className="mt-0.5 shrink-0 text-emerald-400" size={16} />
              <div className="min-w-0">
                <p className="text-xs font-medium text-emerald-200">Workflow Studio</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500 sm:text-xs sm:leading-relaxed">
                  Visual steps and connections; arrange the flow and export workflow summaries when you need to share.
                </p>
              </div>
            </li>
            <li className="flex gap-2 rounded-lg border border-amber-500/25 bg-slate-900/70 p-2.5 backdrop-blur sm:p-3">
              <FileDown className="mt-0.5 shrink-0 text-amber-400" size={16} />
              <div className="min-w-0">
                <p className="text-xs font-medium text-amber-200">PDF &amp; Word</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500 sm:text-xs sm:leading-relaxed">
                  Full planner from the top bar or workspace header; workflow/PM-only exports stay inside the app where those
                  tools are.
                </p>
              </div>
            </li>
          </ul>

          <div className="shrink-0 rounded-lg border border-slate-700/80 bg-slate-950/80 px-3 py-2.5 backdrop-blur sm:px-4">
            <div className="flex gap-2.5">
              <KeyRound className="mt-0.5 shrink-0 text-cyan-400" size={18} />
              <div>
                <h2 className="text-xs font-semibold text-slate-200 sm:text-sm">Where to get a Gemini API key</h2>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400 sm:text-xs sm:leading-relaxed">
                  Create or copy a key in{" "}
                  <a
                    href={GEMINI_KEY_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-cyan-400 underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-300"
                  >
                    Google AI Studio
                  </a>
                  . After you open the workspace, paste it under <strong className="text-slate-300">Settings</strong> /{" "}
                  <strong className="text-slate-300">API Key</strong>. Keys are stored only in this browser.
                </p>
              </div>
            </div>
          </div>

          <p className="flex shrink-0 items-start gap-2 text-[11px] leading-snug text-slate-500 sm:text-xs">
            <Shield className="mt-0.5 shrink-0 text-slate-500" size={15} />
            <span>
              Built for personal productivity: your data stays on this device unless you export it or clear storage — there is
              no cloud account in this app.
            </span>
          </p>
        </div>
      </div>
    </main>
  );
}
