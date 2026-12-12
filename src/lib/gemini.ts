import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";

export const PRIMARY_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const FALLBACK_GEMINI_MODELS = ["gemini-3.5-flash"] as const;

const MODEL_CHAIN = [PRIMARY_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS] as const;

function getErrorStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status: unknown }).status;
    if (typeof status === "number") return status;
  }
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('"code":429') || msg.includes("RESOURCE_EXHAUSTED")) {
    return 429;
  }
  if (msg.includes('"code":404') || msg.includes("NOT_FOUND")) {
    return 404;
  }
  if (msg.includes('"code":503') || msg.includes("UNAVAILABLE")) {
    return 503;
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs Gemini generateContent with automatic retry on transient 429/503 errors
 * and automatic model fallback if a model returns 404/NOT_FOUND or remains unavailable.
 */
export async function generateContentWithFallback(
  apiKey: string,
  params: Omit<GenerateContentParameters, "model">
) {
  const ai = new GoogleGenAI({ apiKey });
  let lastError: unknown;

  for (const model of MODEL_CHAIN) {
    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await ai.models.generateContent({
          ...params,
          model,
        });
      } catch (error: unknown) {
        lastError = error;
        const status = getErrorStatus(error);

        // Model deprecated / not found -> immediately try next fallback model
        if (status === 404) {
          break;
        }

        // Transient rate limit or overload -> short backoff retry, then fallback
        if (status === 429 || status === 503) {
          if (attempt < maxAttempts) {
            await sleep(1000 * attempt);
            continue;
          }
          break;
        }

        // Non-retryable client error (e.g., 400 invalid input, 401/403 bad key)
        throw error;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All Gemini models failed to respond.");
}
