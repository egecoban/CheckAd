import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cooldownMs,
  errorStatus,
  modelChain,
  parseModelList,
  resetCooldowns,
  withModelFallback,
} from "@/lib/model-fallback";

/** Shape of @google/genai's ApiError: an Error with a numeric `status`. */
function apiError(status: number, message = `{"error":{"code":${status}}}`) {
  return Object.assign(new Error(message), { status });
}

beforeEach(() => {
  resetCooldowns();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("modelChain / parseModelList", () => {
  it("keeps order, drops duplicates and blanks", () => {
    expect(modelChain("a", ["b", " a", "", "c"])).toEqual(["a", "b", "c"]);
    expect(parseModelList(" x, y ,,z ")).toEqual(["x", "y", "z"]);
    expect(parseModelList(undefined)).toEqual([]);
  });
});

describe("errorStatus / cooldownMs", () => {
  it("reads ApiError.status, or the code inside a JSON message", () => {
    expect(errorStatus(apiError(429))).toBe(429);
    expect(errorStatus(new Error('{"error":{"code": 503,"status":"UNAVAILABLE"}}'))).toBe(503);
    expect(errorStatus(new Error("network down"))).toBeNull();
  });

  it("skips a model longer for a daily quota than a per-minute one", () => {
    expect(cooldownMs(429, "GenerateRequestsPerDayPerProjectPerModel-FreeTier")).toBe(3_600_000);
    expect(cooldownMs(429, "PerMinute")).toBe(60_000);
    expect(cooldownMs(503, "")).toBe(30_000);
  });
});

describe("withModelFallback", () => {
  it("moves to the next model on 429 / 503 / 404", async () => {
    const call = vi.fn(async (m: string) => {
      if (m === "a") throw apiError(429);
      if (m === "b") throw apiError(503);
      if (m === "c") throw apiError(404);
      return `ok:${m}`;
    });
    const r = await withModelFallback(["a", "b", "c", "d"], call);
    expect(r.value).toBe("ok:d");
    expect(r.model).toBe("d");
    expect(r.attempts.map((x) => [x.model, x.status])).toEqual([
      ["a", 429],
      ["b", 503],
      ["c", 404],
    ]);
  });

  it("throws other errors at once (bad request, bad key)", async () => {
    const call = vi.fn(async () => {
      throw apiError(400);
    });
    await expect(withModelFallback(["a", "b"], call)).rejects.toThrow();
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("tries a model in cooldown last, and still uses it when nothing else answers", async () => {
    let t = 1_000;
    const now = () => t;
    await withModelFallback(["a", "b"], async (m) => {
      if (m === "a") throw apiError(429, "PerDay");
      return m;
    }, { now });

    t += 60_000; // "a" is still skipped (an hour)
    const order: string[] = [];
    const r = await withModelFallback(["a", "b"], async (m) => {
      order.push(m);
      if (m === "b") throw apiError(503);
      return m;
    }, { now });
    expect(order).toEqual(["b", "a"]);
    expect(r.model).toBe("a");
  });

  it("stops trying further models when the time budget is spent or the request is aborted", async () => {
    let t = 0;
    const slow503 = async (m: string) => {
      t += 20_000;
      if (m !== "c") throw apiError(503, `busy ${m}`);
      return m;
    };
    await expect(withModelFallback(["a", "b", "c"], slow503, { budgetMs: 30_000, now: () => t })).rejects.toThrow(
      "busy b",
    );

    resetCooldowns();
    const ctrl = new AbortController();
    const call = vi.fn(async () => {
      ctrl.abort();
      throw apiError(429);
    });
    await expect(withModelFallback(["a", "b"], call, { signal: ctrl.signal })).rejects.toThrow();
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("moves on when one model is slower than attemptTimeoutMs", async () => {
    const call = vi.fn(
      (m: string, signal?: AbortSignal) =>
        new Promise<string>((resolve, reject) => {
          if (m === "fast") return resolve(m);
          signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const r = await withModelFallback(["slow", "fast"], call, { attemptTimeoutMs: 20 });
    expect(r.model).toBe("fast");
    expect(r.attempts).toEqual([expect.objectContaining({ model: "slow", status: 408 })]);
  });

  it("throws the last error when every model fails", async () => {
    await expect(
      withModelFallback(["a", "b"], async (m) => {
        throw apiError(429, `quota ${m}`);
      }),
    ).rejects.toThrow("quota b");
  });
});
