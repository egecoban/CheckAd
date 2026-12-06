"use client";

import settings from "@/data/campaign.json";
import demoFacts from "@/data/demo-facts.json";
import demoReelsFacts from "@/data/demo-reels-facts.json";
import { readAsset, sha256 } from "@/lib/campaign-agent";
import { disclosureLabelText, labelAsFact, textObstacles } from "@/lib/fix";
import { drawDisclosureLabel } from "@/lib/fix-canvas";
import { measureContrastByBox, measureContrastInVideo } from "@/lib/measure";
import { evaluateReels, evaluateStory, firstVideoDisclosure } from "@/lib/rules/engine";
import type { AnalyzeMeta, ReelsFacts, StoryFacts } from "@/lib/types";
import { FIX_STEP_MS } from "./demo";
import { REELS_STEP, shouldAgentFix, STORY_STEP, transition, type Campaign, type CheckResult, type Submission } from "./model";
import { getBlob, getSnapshot, onReset, putBlob, subscribe, updateSubmission } from "./store";

/**
 * The campaign agent (browser only, runs on the board page): takes queued submissions, at most `concurrency`
 * at a time, and runs the same pipeline as /story and /reels — AI Agent reads (or the recorded reading of a demo
 * file), the browser measures pixels, the rule engine decides, the agent draws the disclosure label and checks
 * its own work with a fresh reading. Only one processor runs per browser (navigator.locks), so a board open in
 * two windows never processes an item twice.
 */

const STORY_TIMEOUT_MS = 30_000;
const REELS_TIMEOUT_MS = 50_000;
const CONCURRENCY = settings.concurrency;

type RecordedStory = Omit<StoryFacts, "claims" | "visual_flags"> & Partial<Pick<StoryFacts, "claims" | "visual_flags">>;
const STORY_RECORDINGS = demoFacts as unknown as Record<string, RecordedStory | undefined>;
const REELS_RECORDINGS = demoReelsFacts as unknown as Record<string, ReelsFacts | undefined>;
/** The real AI Agent call each recorded Reels came from (data/demo-reels-facts.json _readings). */
const REELS_READINGS = (demoReelsFacts as unknown as { _readings?: Record<string, AnalyzeMeta | undefined> })._readings ?? {};

function recordedStory(key: string | undefined): StoryFacts | null {
  const rec = key ? STORY_RECORDINGS[key] : undefined;
  return rec?.texts ? { ...rec, claims: rec.claims ?? [], visual_flags: rec.visual_flags ?? [] } : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();

/** Thrown when the demo was reset while an item was being processed: its results are dropped. */
class Stale extends Error {}

/** A small cover-cropped JPEG of a story or a Reels frame, embedded in the printed audit file. */
export async function snapshot(url: string, kind: "story" | "reels"): Promise<string | undefined> {
  const W = 216;
  const H = 384;
  try {
    let source: CanvasImageSource;
    let sw: number;
    let sh: number;
    if (kind === "reels") {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = url;
      await new Promise<void>((res, rej) => {
        v.onloadeddata = () => res();
        v.onerror = () => rej(new Error("video"));
        setTimeout(() => rej(new Error("timeout")), 6000);
      });
      await new Promise<void>((res, rej) => {
        v.onseeked = () => res();
        setTimeout(() => rej(new Error("timeout")), 6000);
        v.currentTime = Math.min(1, (v.duration || 2) / 2);
      });
      source = v;
      sw = v.videoWidth;
      sh = v.videoHeight;
    } else {
      const img = new Image();
      img.src = url;
      await img.decode();
      source = img;
      sw = img.naturalWidth;
      sh = img.naturalHeight;
    }
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const scale = Math.max(W / sw, H / sh);
    canvas.getContext("2d")!.drawImage(source, (W - sw * scale) / 2, (H - sh * scale) / 2, sw * scale, sh * scale);
    return canvas.toDataURL("image/jpeg", 0.82);
  } catch {
    return undefined;
  }
}

/**
 * Starts the processor for this window. `prefer`: the campaign on screen goes first. Returns a stop function
 * (page closed): the lock is released and another board window takes over.
 */
export function startProcessor(prefer?: string): () => void {
  const stop = new AbortController();
  if (!navigator.locks) {
    // Without Web Locks (very old browsers) this window simply processes.
    void loop(stop.signal, prefer);
  } else {
    navigator.locks
      .request("checkad-processor", { signal: stop.signal }, () => loop(stop.signal, prefer))
      .catch(() => undefined); // aborted while waiting for the lock
  }
  return () => stop.abort();
}

const requeue = (id: string) =>
  updateSubmission(id, (cur) => (cur.status === "analyzing" ? { ...cur, status: "queued", step: undefined } : cur));

/** Resolves once the store has read IndexedDB in this window. */
function loaded(): Promise<void> {
  return new Promise((resolve) => {
    if (getSnapshot().loaded) return resolve();
    const off = subscribe(() => {
      if (!getSnapshot().loaded) return;
      off();
      resolve();
    });
  });
}

async function loop(signal: AbortSignal, prefer?: string) {
  await loaded();
  if (signal.aborted) return;
  // Only one processor runs: anything still "analyzing" was left by a window that closed mid-way.
  for (const s of getSnapshot().submissions.filter((x) => x.status === "analyzing")) await requeue(s.id);
  const running = new Set<string>();
  /** Ids that vanished under us (a reset in progress): not tried again until the snapshot catches up. */
  const skip = new Set<string>();
  let generation = 0;
  return new Promise<void>((resolve) => {
    const pump = () => {
      if (signal.aborted) return;
      const snap = getSnapshot();
      if (!snap.loaded) return;
      const queued = snap.submissions
        .filter((s) => s.status === "queued" && !running.has(s.id) && !skip.has(s.id))
        .sort((a, b) => Number(b.campaignId === prefer) - Number(a.campaignId === prefer) || a.createdAt.localeCompare(b.createdAt));
      while (running.size < CONCURRENCY && queued.length) {
        const s = queued.shift()!;
        const campaign = snap.campaigns.find((c) => c.id === s.campaignId);
        if (!campaign) continue;
        running.add(s.id);
        const gen = generation;
        void process(s, campaign, () => signal.aborted || gen !== generation)
          .then((gone) => {
            if (gone) skip.add(s.id);
          })
          .catch(async (err) => {
            if (gen !== generation) return void (await requeue(s.id)); // reset: usually gone; if not, back in the queue
            // This board was closed or left: the item waits in the queue for the next processor.
            if (signal.aborted) return void (await requeue(s.id));
            if (err instanceof Stale) return;
            await updateSubmission(s.id, (cur) => transition(cur, { type: "FAIL", error: err instanceof Error ? err.message : "Beklenmeyen hata" }, now()));
          })
          .finally(() => {
            if (gen !== generation) return;
            running.delete(s.id);
            pump();
          });
      }
    };
    const offReset = onReset(() => {
      generation++;
      running.clear();
      skip.clear();
    });
    const unsubscribe = subscribe(pump);
    const stop = () => {
      unsubscribe();
      offReset();
      resolve();
    };
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    pump();
  });
}

/** Resolves to true when the submission no longer exists (nothing to do). */
async function process(s: Submission, campaign: Campaign, stale: () => boolean): Promise<boolean> {
  const check = () => {
    if (stale()) throw new Stale();
  };
  const setStep = async (step: number) => {
    check();
    const r = await updateSubmission(s.id, (cur) => (cur.status === "analyzing" ? { ...cur, step } : cur));
    if (!r) throw new Stale();
  };

  const started = await updateSubmission(s.id, (cur) => transition(cur, { type: "START" }, now()));
  if (!started) return true;
  if (started.status !== "analyzing") return false;

  const blob = await getBlob(s.blobKey);
  if (!blob) throw new Error("Dosya bulunamadı.");
  const file = new File([blob], s.fileName, { type: blob.type });
  const url = URL.createObjectURL(blob);
  const demo = !!s.demoKey;
  // Demo files: the recorded reading answers at once, so each step is shown for a share of demoMs.
  const pace = (share: number) => (demo ? sleep((s.demoMs ?? 0) * share) : Promise.resolve());
  const brief = { brandName: campaign.advertiser, handle: campaign.handle };

  try {
    const hash = await sha256(file).catch(() => undefined);
    const thumb = await snapshot(url, s.assetType);

    if (s.assetType === "reels") {
      const recorded = demo ? (REELS_RECORDINGS[s.demoKey!] ?? null) : null;
      const reading = readAsset<ReelsFacts>("reels", file, recorded, { forceDemo: demo, timeoutMs: REELS_TIMEOUT_MS });
      await pace(0.3);
      await setStep(REELS_STEP.screen);
      await pace(0.25);
      const read = await reading;
      if ("error" in read) throw new Error(read.error);
      await setStep(REELS_STEP.speech);
      await pace(0.25);
      await setStep(REELS_STEP.rules);
      const first = firstVideoDisclosure(read.facts);
      const contrast = first ? await measureContrastInVideo(url, first.start_s, [first.box_2d]).catch(() => ({})) : {};
      const violations = evaluateReels({ facts: read.facts, ...brief, contrastByBox: contrast });
      await pace(0.2);
      check();
      const meta = read.meta ?? (read.demo && s.demoKey ? (REELS_READINGS[s.demoKey] ?? null) : null);
      const result: CheckResult = { reels: read.facts, contrast, violations, hash, thumb, demo: read.demo, model: read.meta?.model ?? meta?.model ?? null, meta };
      await updateSubmission(s.id, (cur) => transition(cur, { type: "DONE", result }, now()));
      return false;
    }

    const reading = readAsset<StoryFacts>("story", file, recordedStory(s.demoKey), { forceDemo: demo, timeoutMs: STORY_TIMEOUT_MS });
    await pace(0.35);
    await setStep(STORY_STEP.extract);
    await pace(0.3);
    const read = await reading;
    if ("error" in read) throw new Error(read.error);
    await setStep(STORY_STEP.rules);
    const contrast = await measureContrastByBox(url, read.facts.texts.map((t) => t.box_2d)).catch(() => ({}));
    const violations = evaluateStory({ facts: read.facts, ...brief, caption: "", contrastByBox: contrast });
    await pace(0.35);
    const result: CheckResult = { story: read.facts, contrast, violations, hash, thumb, demo: read.demo, model: read.meta?.model ?? null };

    // The agent fixes what it can (the disclosure label) and checks its own work with a fresh reading.
    const label = disclosureLabelText(brief.brandName, brief.handle);
    let fixedBlobKey: string | undefined;
    if (label && shouldAgentFix("story", violations)) {
      await setStep(STORY_STEP.fix);
      let drawn: Awaited<ReturnType<typeof drawDisclosureLabel>> | null = null;
      try {
        drawn = await drawDisclosureLabel(url, label, `duzeltilmis-${s.fileName.replace(/\.\w+$/, "")}.png`, [
          ...textObstacles(read.facts.texts),
          ...(read.facts.subjects ?? []),
        ]);
        if (demo) await sleep(FIX_STEP_MS);
        await setStep(STORY_STEP.verify);
        const labelFact = labelAsFact(drawn.layout, drawn.width, drawn.height, label);
        const reread = await readAsset<StoryFacts>(
          "story",
          drawn.file,
          { ...read.facts, texts: [labelFact, ...read.facts.texts] },
          { forceDemo: demo || read.demo, timeoutMs: STORY_TIMEOUT_MS },
        );
        if ("error" in reread) throw new Error(reread.error);
        const contrast2 = await measureContrastByBox(drawn.url, reread.facts.texts.map((t) => t.box_2d)).catch(() => ({}));
        const violations2 = evaluateStory({ facts: reread.facts, ...brief, caption: "", contrastByBox: contrast2 });
        if (demo) await sleep(FIX_STEP_MS);
        check();
        fixedBlobKey = `fixed-${s.id}`;
        await putBlob(fixedBlobKey, drawn.file);
        result.fixed = {
          story: reread.facts,
          contrast: contrast2,
          violations: violations2,
          // A live reading that fell back to the saved facts is not a verification.
          verified: !reread.demo || read.demo,
          hash: await sha256(drawn.file).catch(() => undefined),
          thumb: await snapshot(drawn.url, "story"),
        };
      } catch (err) {
        // The label could not be drawn or checked: the content goes back to the influencer like any other.
        if (err instanceof Stale) throw err;
        fixedBlobKey = undefined;
      } finally {
        if (drawn) URL.revokeObjectURL(drawn.url);
      }
    }
    check();
    await updateSubmission(s.id, (cur) => transition(cur, { type: "DONE", result, fixedBlobKey }, now()));
    return false;
  } finally {
    URL.revokeObjectURL(url);
  }
}
