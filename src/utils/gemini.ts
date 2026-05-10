function extractText(payload: unknown): string {
  const data = payload as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return parts.map((part) => part.text ?? "").join("\n").trim();
}

function geminiErrorMessage(status: number, statusText: string, payload: unknown): string {
  const data = payload as { error?: { message?: string; status?: string } };
  const detail = data.error?.message || statusText;
  if (status === 400) return `Gemini could not process this request. ${detail}`;
  if (status === 401 || status === 403) return "Gemini API key was rejected. Check the key in Settings and make sure Gemini API access is enabled.";
  if (status === 429) return "Gemini quota or rate limit reached. Wait a bit, then try again.";
  if (status >= 500) return "Gemini service is temporarily unavailable. Try again shortly.";
  return `Gemini request failed (${status}). ${detail}`;
}

export async function callGemini(apiKey: string, prompt: string): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    }),
  });

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    throw new Error(geminiErrorMessage(response.status, response.statusText, payload));
  }

  const data = (await response.json()) as unknown;
  const text = extractText(data);
  if (!text) {
    throw new Error("Gemini returned empty content.");
  }
  return text;
}
