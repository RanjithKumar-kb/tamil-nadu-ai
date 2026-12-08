import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

export function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) return null;
  const key = process.env.GEMINI_API_KEY!.trim();
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = key;
  }
  return cachedClient;
}

export function isTransientAiError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown }).status;
  const msg = String((err as { message?: unknown }).message ?? '');
  return (
    status === 503 ||
    status === 429 ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

export function classifyGeminiError(err: unknown): string {
  if (!isGeminiConfigured()) {
    return 'Local discovery mode active (Gemini API key is not configured).';
  }
  if (isTransientAiError(err)) {
    return 'Live Gemini model is temporarily busy (high demand); results were generated using local discovery fallback.';
  }
  return 'Live Gemini request could not be completed; results were generated using local discovery fallback.';
}

export async function withGeminiRetry<T>(fn: () => Promise<T>, delayMs = 400): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isTransientAiError(err)) {
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return await fn();
  }
}
