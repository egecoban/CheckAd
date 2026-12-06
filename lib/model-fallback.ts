/**
 * AI Agent model fallback: when a model is out of quota (429) or overloaded (5xx), the same request goes to
 * the next model in the chain (also when a model has been removed: 404). A model that failed that way is skipped for a while (daily quota: an hour),
 * so later requests do not wait on it again. Other errors (bad request, bad key) are thrown at once.
 */

export type FallbackAttempt = { model: string; status: number; reason: string };

/** How long a model is skipped after it failed with `status`. */
export function cooldownMs(status: number, message: string): number {
  if (status === 404) return 24 * 60 * 60_000;
  if (status === TIMEOUT) return 60_000;
  if (status === 429) return /PerDay/i.test(message) ? 60 * 60_000 : 60_000;
  return 30_000;
}

/** HTTP status of an SDK error (ApiError.status), or of a fetch-style error with "code"; else null. */
export function errorStatus(err: unknown): number | null {
  if (err && typeof err === "object") {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  const message = err instanceof Error ? err.message : String(err);
  const m = /"code"\s*:\s*(\d{3})/.exec(message);
  return m ? Number(m[1]) : null;
}

/** Our own per-attempt timeout (the model did not answer within `attemptTimeoutMs`). */
export const TIMEOUT = 408;

/** Errors that another model may not have: quota, overload, server error, too slow, or removed (404). */
export function shouldFallBack(status: number | null): boolean {
  return status === TIMEOUT || status === 404 || status === 429 || status === 500 || status === 503 || status === 504;
}

/** Primary model first, then the fallbacks, without duplicates or empty names. */
export function modelChain(primary: string, fallbacks: string[]): string[] {
  return [...new Set([primary, ...fallbacks].map((m) => m.trim()).filter(Boolean))];
}

/** Parses a comma-separated model list ("a, b,c"). */
export function parseModelList(value: string | undefined): string[] {
  return (value ?? "").split(",").map((m) => m.trim()).filter(Boolean);
}

const skippedUntil = new Map<string, number>();

/** For tests. */
export function resetCooldowns() {
  skippedUntil.clear();
}

export type FallbackOptions = {
  /** No new model is tried after this many ms (the client gives up around then anyway). */
  budgetMs?: number;
  /** One model gets at most this long; then the next one is tried. */
  attemptTimeoutMs?: number;
  /** The caller left (browser aborted): stop trying further models. */
  signal?: AbortSignal;
  now?: () => number;
};

/**
 * Runs `call` with each model of `chain` until one answers. Models in cooldown go last (they are still
 * tried if nothing else is left). Throws the last error when every model fails, the time budget runs out
 * or the request is aborted.
 */
export async function withModelFallback<T>(
  chain: string[],
  call: (model: string, signal?: AbortSignal) => Promise<T>,
  { budgetMs = Infinity, attemptTimeoutMs, signal, now = Date.now }: FallbackOptions = {},
): Promise<{ value: T; model: string; attempts: FallbackAttempt[] }> {
  const t = now();
  const ready = chain.filter((m) => (skippedUntil.get(m) ?? 0) <= t);
  const cooling = chain.filter((m) => (skippedUntil.get(m) ?? 0) > t);
  const attempts: FallbackAttempt[] = [];
  let lastError: unknown = new Error("AI_AGENT_MODEL tanımlı değil. .env.local dosyasına ekleyin.");

  for (const model of [...ready, ...cooling]) {
    if (attempts.length > 0 && (signal?.aborted || now() - t > budgetMs)) break;
    // An attempt never runs past the budget (at least 1 s, so a late fallback still gets a chance).
    const limit = attemptTimeoutMs && Math.max(1000, Math.min(attemptTimeoutMs, budgetMs - (now() - t)));
    const timer = limit ? AbortSignal.timeout(limit) : undefined;
    const attemptSignal = timer && signal ? AbortSignal.any([signal, timer]) : (timer ?? signal);
    try {
      const value = await call(model, attemptSignal);
      skippedUntil.delete(model);
      return { value, model, attempts };
    } catch (err) {
      // Our attempt timer fired (not the caller's abort): too slow, try the next model.
      const status = timer?.aborted && !signal?.aborted ? TIMEOUT : errorStatus(err);
      if (!shouldFallBack(status)) throw err;
      const message = err instanceof Error ? err.message : String(err);
      skippedUntil.set(model, now() + cooldownMs(status!, message));
      attempts.push({ model, status: status!, reason: message.slice(0, 200) });
      console.warn(`[ai-agent] ${model} → ${status}; sıradaki modele geçiliyor`);
      lastError = err;
    }
  }
  throw lastError;
}
