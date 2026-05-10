"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

const GEMINI_KEY_URL = "https://aistudio.google.com/apikey";

export function LoginLandingActions() {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
      <Link
        href="/workspace"
        className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-[11px] font-medium text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.08)] transition hover:border-cyan-300/60 hover:bg-cyan-500/25 sm:px-4 sm:py-2 sm:text-xs"
      >
        Open workspace
        <ArrowRight size={14} className="sm:h-4 sm:w-4" />
      </Link>
      <a
        href={GEMINI_KEY_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center rounded-lg border border-slate-600 px-3 py-1.5 text-[11px] text-slate-300 transition hover:border-slate-500 hover:bg-slate-800/80 sm:px-4 sm:py-2 sm:text-xs"
      >
        Gemini key
      </a>
    </div>
  );
}
