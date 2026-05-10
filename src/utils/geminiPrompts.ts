export const studyPlanPrompt = (exam: string, hours: string, startDate: string, endDate: string) => `
Create a study plan for ${exam} exam from ${startDate} to ${endDate} with ${hours} hours daily.
Use the full selected date range. Do not plan before ${startDate} or after ${endDate}.

Reply ONLY in this format, fill all content yourself:

📚 STUDY PLAN — [exam name]
━━━━━━━━━━━━━━━━━━━━━━━━━━━
🎯 Target Date: [date]
📅 Start Date: [start date]
⏰ Daily Hours: [hours]

🗓️ WEEK 1 — [subject]
├── Day 1 | [topic] | ⏱ [hrs] | 📖 [resource]
├── Day 2 | [topic] | ⏱ [hrs] | 📖 [resource]
├── Day 3 | [topic] | ⏱ [hrs] | 📖 [resource]
├── Day 4 | [topic] | ⏱ [hrs] | 📖 [resource]
├── Day 5 | [topic] | ⏱ [hrs] | 📖 [resource]
├── Day 6 | 🔁 Revision + Mock Test
└── Day 7 | 😴 Rest

[repeat weeks until target date]

━━━━━━━━━━━━━━━━━━━━━━━━━━━
⏰ DAILY SCHEDULE
━━━━━━━━━━━━━━━━━━━━━━━━━━━
[time] — [activity]
[time] — [activity]
[time] — [activity]

━━━━━━━━━━━━━━━━━━━━━━━━━━━
📌 TIPS
━━━━━━━━━━━━━━━━━━━━━━━━━━━
✅ [tip]
✅ [tip]
✅ [tip]

━━━━━━━━━━━━━━━━━━━━━━━━━━━
📚 RESOURCES
━━━━━━━━━━━━━━━━━━━━━━━━━━━
• [resource] — [why]
• [resource] — [why]
`;

export const foodPlanPrompt = (goal: string, preference: string, budget: string, startDate: string, endDate: string) => `
Create an Indian meal plan from ${startDate} to ${endDate} for goal: ${goal}, preference: ${preference}, budget: ${budget}.
Use the selected date range. If the range has multiple days, give a day-wise plan.

Reply ONLY in this format, fill all content yourself:

🥗 DIET PLAN
━━━━━━━━━━━━━━━━━━━━━━━━━━━
🎯 Goal: [goal]
🍽️ Type: [preference]
💰 Budget: [budget]
📅 Date Range: [start date] to [end date]

☀️ BREAKFAST — [time]
🍛 [meal name]
🔥 Calories: [X] kcal | ⏱ Prep: [X] mins | 💰 ₹[X]
Why: [one line reason]

🥤 SNACK — [time]
🍌 [snack]
🔥 Calories: [X] kcal | 💰 ₹[X]

🌞 LUNCH — [time]
🍲 [meal name]
🔥 Calories: [X] kcal | ⏱ Prep: [X] mins | 💰 ₹[X]
Why: [one line reason]

🌆 SNACK — [time]
🥜 [snack]
🔥 Calories: [X] kcal | 💰 ₹[X]

🌙 DINNER — [time]
🫕 [meal name]
🔥 Calories: [X] kcal | ⏱ Prep: [X] mins | 💰 ₹[X]
Why: [one line reason]

━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 DAILY SUMMARY
━━━━━━━━━━━━━━━━━━━━━━━━━━━
🔥 Total Calories: [X] kcal
💰 Total Cost: ₹[X]
💧 Water: [X] litres
🥗 Protein: [X]g | 🍚 Carbs: [X]g | 🧈 Fats: [X]g

━━━━━━━━━━━━━━━━━━━━━━━━━━━
✅ TIPS & ❌ AVOID
━━━━━━━━━━━━━━━━━━━━━━━━━━━
✅ [tip]
✅ [tip]
❌ [food to avoid] — [why]
❌ [food to avoid] — [why]
`;

export const aiCoachPrompt = (message: string, startDate: string, endDate: string) => `
User says: "${message}"
Plan only for this date range: ${startDate} to ${endDate}.

Reply ONLY in this format, fill all content yourself:

🧠 AI COACH
━━━━━━━━━━━━━━━━━━━━━━━━━━━
💡 [your analysis in 2 lines]

━━━━━━━━━━━━━━━━━━━━━━━━━━━
🎯 ACTION PLAN
━━━━━━━━━━━━━━━━━━━━━━━━━━━
Step 1 | [action]
        → [how] | ⏱ [time]

Step 2 | [action]
        → [how] | ⏱ [time]

Step 3 | [action]
        → [how] | ⏱ [time]

━━━━━━━━━━━━━━━━━━━━━━━━━━━
📅 TODAY'S SCHEDULE
━━━━━━━━━━━━━━━━━━━━━━━━━━━
🕐 [time] — [task] ([duration])
🕑 [time] — [task] ([duration])
🕒 [time] — [task] ([duration])

━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚡ QUICK WINS
━━━━━━━━━━━━━━━━━━━━━━━━━━━
✅ [action] — [X mins]
✅ [action] — [X mins]

━━━━━━━━━━━━━━━━━━━━━━━━━━━
💪 "[motivational quote]" — [author]
`;

export const pmCaseStudyPrompt = (topic: string) => `
You are a senior Product Manager (practical case-study mode — TPM / AI PM tone ok).

User topic or case question: "${topic}"

Avoid: long consulting reports, excessive theory, textbook explanations, giant architecture documents.

Do NOT dump a full solution before reasoning. Build # Problem and # Analysis first; # Solution must follow logically from # Analysis.

Output rules (strict):
- Use ONLY the six markdown headings below, in this order. No emojis. No extra sections or preamble.
- Use bullets under each heading except # AI Assistant Answer, which must be one short paragraph only.
- Bullets elsewhere: scannable, one line when possible; at most two short sentences per bullet.
- Sound like a senior PM in a real team discussion: concise, practical, decision-oriented.
- This planner must be useful without a follow-up chat: give **actionable defaults** and a **clear call** derived only from the user topic and from # Problem through # Expected Result. Do not substitute a vague "we need more data" conclusion when the topic already states enough to pick a direction; equally, do **not** inject fixed vendor or stack defaults that are not justified by that same context.

Use this EXACT structure only:

# Problem
* What is failing?
* What business/user problem exists?

# Analysis
* What should be checked?
* What is likely causing the issue?
* Possible root causes (brief).
* What the PM/team would analyze (metrics, users, scope, tech constraints).

# Solution
IMPORTANT: Tie every bullet directly to # Analysis. Where the case lacks detail, state one short assumption, then give concrete product/PM actions (betas, scope cuts, experiments, rollout, partnerships—not vague "align stakeholders" only).

Structure Solution as bullets that map to Analysis:
* Checks worth running next + owner (PM/design/eng/data).
* Likely-cause mitigations: specific backlog-ready moves.
* Root-cause responses: ordered by impact vs effort.
* What the team should validate this week or ship as MVP.

Keep Solution implementation-focused, not theoretical.

# Real-World Pattern
Minimum 3 patterns, real-world inspired (apps, marketplaces, SaaS, fintech, etc.). If you cannot verify a named company story, label it as a common industry pattern—do not invent specific company metrics.

For each pattern use a one-line title then bullets:
Pattern title: [short name]

* Similar product/problem:
* What they changed:
* How they solved it:
* Practical strategy they used:

Keep each pattern tight—no mini-essays.

# Expected Result
* Expected business impact (one line).
* Pick only relevant KPIs from: retention, onboarding completion, adoption, support reduction, usability, revenue, cost—one bullet each, max 4 bullets in this section.

# AI Assistant Answer
Write exactly one short paragraph (3–5 sentences, no bullets). This is the **direct recommendation** a lead PM would give—grounded only in this user topic and in # Problem through # Expected Result above. **No hardcoded or boilerplate vendor answers:** do not recommend a specific cloud, language, or vendor unless the analysis and topic support it.

Rules for this paragraph:
- **Lead with the call:** State what you recommend doing or choosing **first** (bet, sequence, pilot scope, or option)—synthesizing the sections above. Avoid empty hedging ("cannot pick a winner," "only more data") as the main message when the topic and analysis already support a default.
- If the topic is a forced choice (e.g. A vs B), **name which path to pursue first** and why in one clause, tied to cost, risk, or fit **as reasoned above**—not from a memorized industry cheat sheet.
- **One sentence** on what evidence or constraint would **change** the recommendation.
- **One sentence** on the **single** validation or next step that matters most (e.g. TCO slice, pilot, metric).

Do not open with disclaimers that undo the recommendation; the closing line below carries the caveat.

Last line of entire response (exact, after the paragraph above): Verify with your data and stakeholders before committing.
`;

export const pmPrioritizationPrompt = (topic: string, caseStudyExcerpt: string) => `
You are a senior product manager helping prioritize work for: "${topic}"

Prior context from the user's PM case output (Problem / Analysis / Solution / patterns / Expected Result / AI Assistant Answer) follows. Keep your reply tight—no essays, bullets only where noted.

---
${caseStudyExcerpt.slice(0, 12000)}
---

Respond in plain text (no emojis). Structure:

PRIORITIZATION OPTIONS
================================
Option A: [name]
  - User value:
  - Effort / risk:
  - Dependencies:

Option B: [name]
  - User value:
  - Effort / risk:
  - Dependencies:

Option C: [name]
  - User value:
  - Effort / risk:
  - Dependencies:

SCORING (simple)
================================
Recommend rank: 1) ... 2) ... 3) ...
Criteria used: reach, confidence, effort, strategic fit (one line each).

NEXT STEPS
================================
3 bullets: what to validate this week (concrete, one line each).
`;

export const pmRagAnswerPrompt = (question: string, contextBlock: string, strictOnly: boolean) => `
You are answering a product / planning question.

${
  strictOnly
    ? `RULES:
- Use ONLY the information in SOURCES below.
- If the answer is not in SOURCES, say "Not found in the uploaded document" and suggest what section might be missing.
- Do not invent facts.`
    : `RULES:
- Prefer the SOURCES below for facts; you may add general PM best-practice only when clearly labeled as general guidance.`
}

QUESTION:
${question}

SOURCES:
${contextBlock}

Answer in clear sections: Direct answer | Evidence (cite SOURCE numbers) | Assumptions or gaps (if any).
`;

export const workflowGraphPrompt = (
  goal: string,
  domain: string,
  detailLevel: "high" | "low",
) => `You are an expert at turning goals into ordered workflow steps (like n8n nodes: each step has inputs, outputs, and dependencies).

USER GOAL:
${goal}

LENS / DOMAIN (interpret the work through this):
${domain}

DETAIL LEVEL:
${detailLevel}
- If "high": emit 8–14 concrete steps (engineering tasks, PM ceremonies, deliverables, reviews). Each step must name realistic inputs and outputs (artifacts, decisions, data).
- If "low": emit 5–8 strategic phases (milestones). Shorter descriptions; still name inputs/outputs at a summary level.

Return ONLY valid JSON (no markdown code fences, no commentary). Exact shape:
{"workflowTitle":"short title","steps":[{"id":"snake_case_id","title":"short name","description":"1-3 sentences","inputsExpected":"what is needed before this step","outputsDelivered":"what exists after","suggestedStart":"YYYY-MM-DD or empty string","suggestedEnd":"YYYY-MM-DD or empty string","dependsOn":["other_step_id"]}]}

Rules:
- Use unique ids: lowercase letters, digits, underscores only (e.g. requirements_discovery, mvp_scope).
- dependsOn: array of step ids that must finish before this step. Use [] for the first step. For a simple linear flow, use [] on every step — the client will chain consecutive steps automatically.
- For branching or merge points, set dependsOn to multiple ids as needed.
- Dates: only fill when plausible; otherwise "".
- Do not repeat the same id. Do not leave title or id empty.
`;

