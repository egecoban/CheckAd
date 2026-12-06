import { getRule } from "@/lib/rules/config";
import type { AnalyzeMeta, AssetType, ReelsFacts, StoryFacts, Violation } from "@/lib/types";
import { needsLabel } from "./board";

/**
 * Campaign data model and the submission state machine (5 Aralık 2026, two-window demo). Pure: no storage,
 * no browser. The store (./store) persists these records; the processor (./processor) produces the results.
 */

export type Campaign = {
  id: string;
  name: string;
  advertiser: string;
  /** Instagram account of the advertiser, without "@". */
  handle: string;
  /** Influencer handles, without "@". */
  influencers: string[];
  createdAt: string;
  /** Brand's evidence files for this campaign: rule id → file name. */
  evidence: Record<string, string>;
};

export type SubmissionStatus =
  | "queued"
  | "analyzing"
  | "agent_fixed"
  | "needs_revision"
  | "ready"
  | "approved"
  | "superseded"
  /** The reading failed (network, quota); the board offers "Tekrar dene". */
  | "failed";

/** One reading of a file: AI Agent's facts, the browser's pixel measurements and the rule engine's result. */
export type Reading = {
  story?: StoryFacts;
  reels?: ReelsFacts;
  contrast: Record<string, number>;
  violations: Violation[];
  /** SHA-256 of the file. */
  hash?: string;
  /** Small JPEG data URL for the printed audit file. */
  thumb?: string;
};

export type CheckResult = Reading & {
  /** The facts came from the recorded AI Agent output (demo assets). */
  demo: boolean;
  model: string | null;
  /** Reels: what AI Agent took in (frames, sound, tokens). */
  meta?: AnalyzeMeta | null;
  /** The agent's fixed version (stories): label drawn, re-read and re-checked. */
  fixed?: Reading & { verified: boolean };
};

export type EventType = "SUBMIT" | "START" | "DONE" | "FAIL" | "RETRY" | "APPROVE" | "SEND_REVISION" | "REVISE";

export type Submission = {
  id: string;
  campaignId: string;
  /** Without "@". */
  influencer: string;
  assetType: AssetType;
  fileName: string;
  blobKey: string;
  version: number;
  /** Shared by every version of the same content (the id of version 1). */
  threadId: string;
  status: SubmissionStatus;
  result?: CheckResult;
  fixedBlobKey?: string;
  revision?: { text: string; sentAt: string };
  events: { type: EventType; at: string }[];
  createdAt: string;
  /** While analyzing: index into stepsFor(assetType). */
  step?: number;
  error?: string;
  /** Demo assets only: key of the recorded AI Agent output (path under public/demo). */
  demoKey?: string;
  /** Demo assets only: how long the "analysis" is shown, in ms. */
  demoMs?: number;
};

export type SubmissionEvent =
  | { type: "START" }
  | { type: "DONE"; result: CheckResult; fixedBlobKey?: string }
  | { type: "FAIL"; error: string }
  | { type: "RETRY" }
  | { type: "APPROVE" }
  | { type: "SEND_REVISION"; text: string }
  | { type: "REVISE" };

export type NewUpload = {
  id: string;
  campaignId: string;
  influencer: string;
  assetType: AssetType;
  fileName: string;
  blobKey: string;
  demoKey?: string;
  demoMs?: number;
};

export const isFail = (v: Violation) => v.status === "fail";
export const hasFail = (violations: Violation[]) => violations.some(isFail);

/** Whether the rule is one the agent can fix itself (data/rules.json agentFixable). */
export const agentFixable = (ruleId: string) => getRule(ruleId).agentFixable === true;

/**
 * Whether the agent tries its own fix: stories only (a video is never edited), at least one violation, every
 * violation one the label fixes, and the disclosure missing or unreadable (a readable one never gets a second
 * “Reklam”: data/campaign.json labelRules).
 */
export function shouldAgentFix(assetType: AssetType, violations: Violation[]): boolean {
  if (assetType !== "story") return false;
  const fails = violations.filter(isFail);
  return fails.length > 0 && fails.every((v) => agentFixable(v.ruleId)) && needsLabel(violations);
}

/** The violations that apply now: the agent's fixed version once it is accepted, else the first reading. */
export function currentViolations(s: Submission): Violation[] {
  if (!s.result) return [];
  if (s.result.fixed && (s.status === "agent_fixed" || s.status === "approved")) return s.result.fixed.violations;
  return s.result.violations;
}

function decide(s: Submission, result: CheckResult): SubmissionStatus {
  if (!hasFail(result.violations)) return "ready";
  if (shouldAgentFix(s.assetType, result.violations) && result.fixed && !hasFail(result.fixed.violations)) return "agent_fixed";
  return "needs_revision";
}

const log = (s: Submission, type: EventType, at: string) => [...s.events, { type, at }];

/**
 * The state machine. An event that does not apply to the current status returns the submission unchanged.
 *   START          queued → analyzing
 *   DONE(result)   analyzing → ready (no fail; warnings and n/a never block) | agent_fixed (every fail fixed by the
 *                  agent and the re-check has no fail) | needs_revision
 *   FAIL           analyzing → failed;  RETRY  failed → queued
 *   APPROVE        agent_fixed → approved
 *   SEND_REVISION  needs_revision stays, the message and its time are recorded
 *   REVISE         needs_revision → superseded (the new version comes from `revise`)
 */
export function transition(s: Submission, event: SubmissionEvent, at: string): Submission {
  switch (event.type) {
    case "START":
      if (s.status !== "queued") return s;
      return { ...s, status: "analyzing", step: 0, error: undefined, events: log(s, "START", at) };
    case "DONE": {
      if (s.status !== "analyzing") return s;
      const status = decide(s, event.result);
      return {
        ...s,
        status,
        result: event.result,
        fixedBlobKey: status === "agent_fixed" ? event.fixedBlobKey : undefined,
        step: undefined,
        events: log(s, "DONE", at),
      };
    }
    case "FAIL":
      if (s.status !== "analyzing") return s;
      return { ...s, status: "failed", error: event.error, step: undefined, events: log(s, "FAIL", at) };
    case "RETRY":
      if (s.status !== "failed") return s;
      return { ...s, status: "queued", error: undefined, events: log(s, "RETRY", at) };
    case "APPROVE":
      if (s.status !== "agent_fixed") return s;
      return { ...s, status: "approved", events: log(s, "APPROVE", at) };
    case "SEND_REVISION":
      if (s.status !== "needs_revision" || !event.text.trim()) return s;
      return { ...s, revision: { text: event.text.trim(), sentAt: at }, events: log(s, "SEND_REVISION", at) };
    case "REVISE":
      if (s.status !== "needs_revision") return s;
      return { ...s, status: "superseded", events: log(s, "REVISE", at) };
  }
}

/** A new piece of content: version 1 of its own thread, queued. */
export function newSubmission(u: NewUpload, at: string): Submission {
  return {
    ...u,
    version: 1,
    threadId: u.id,
    status: "queued",
    events: [{ type: "SUBMIT", at }],
    createdAt: at,
  };
}

/**
 * The influencer sends a revised file: the old version is superseded and version + 1 of the same thread is
 * queued, to be checked by the same rules. Null when the old version is not waiting for a revision.
 */
export function revise(old: Submission, u: Omit<NewUpload, "campaignId" | "influencer">, at: string): [Submission, Submission] | null {
  const superseded = transition(old, { type: "REVISE" }, at);
  if (superseded === old) return null;
  const next: Submission = {
    ...u,
    campaignId: old.campaignId,
    influencer: old.influencer,
    version: old.version + 1,
    threadId: old.threadId,
    status: "queued",
    events: [{ type: "SUBMIT", at }],
    createdAt: at,
  };
  return [superseded, next];
}

/** Only the latest version of each thread, oldest thread first. */
export function latestPerThread(subs: Submission[]): Submission[] {
  const latest = new Map<string, Submission>();
  for (const s of subs) {
    const cur = latest.get(s.threadId);
    if (!cur || s.version > cur.version) latest.set(s.threadId, s);
  }
  return [...latest.values()].sort((a, b) => threadStart(subs, a.threadId).localeCompare(threadStart(subs, b.threadId)));
}

function threadStart(subs: Submission[], threadId: string): string {
  return subs.find((s) => s.id === threadId)?.createdAt ?? "";
}

/** Every version of a thread, v1 first. */
export function threadVersions(subs: Submission[], threadId: string): Submission[] {
  return subs.filter((s) => s.threadId === threadId).sort((a, b) => a.version - b.version);
}

export type BoardColumn = "review" | "fixed" | "influencer" | "ready";

/** Columns in board order, with their Turkish titles. */
export const COLUMNS: { id: BoardColumn; title: string; hint: string }[] = [
  { id: "review", title: "İnceleniyor", hint: "Ajan okuyor, ölçüyor, düzeltiyor" },
  { id: "fixed", title: "Ajan düzeltti", hint: "Onayınızı bekliyor" },
  { id: "influencer", title: "Influencer'a geri", hint: "Revize gerekiyor" },
  { id: "ready", title: "Yayına hazır", hint: "Paylaşılabilir" },
];

/** Where a submission sits on the board; superseded versions are not on it. */
export function columnOf(status: SubmissionStatus): BoardColumn | null {
  switch (status) {
    case "queued":
    case "analyzing":
    case "failed":
      return "review";
    case "agent_fixed":
      return "fixed";
    case "needs_revision":
      return "influencer";
    case "ready":
    case "approved":
      return "ready";
    case "superseded":
      return null;
  }
}

/** Board order inside a column: in "Influencer'a geri", cards whose message is not sent yet come first. */
export function columnOrder(a: Submission, b: Submission): number {
  if (a.status === "needs_revision" && b.status === "needs_revision" && !!a.revision !== !!b.revision) return a.revision ? 1 : -1;
  return 0;
}

export type InfluencerView = "reviewing" | "revision" | "approved";

/**
 * What the influencer sees. The brand's internal states stay hidden: until the brand sends a message or the
 * content is ready, it is "Marka inceliyor".
 */
export function influencerView(s: Submission): InfluencerView | null {
  switch (s.status) {
    case "superseded":
      return null;
    case "ready":
    case "approved":
      return "approved";
    case "needs_revision":
      return s.revision ? "revision" : "reviewing";
    default:
      return "reviewing";
  }
}

/** Count of a campaign's current (latest-version) submissions per board column. */
export function columnCounts(subs: Submission[]): Record<BoardColumn, number> {
  const counts: Record<BoardColumn, number> = { review: 0, fixed: 0, influencer: 0, ready: 0 };
  for (const s of latestPerThread(subs)) {
    const col = columnOf(s.status);
    if (col) counts[col]++;
  }
  return counts;
}

/** Indexes into the analysis steps shown on a card (components/AnalysisSteps stepsFor). */
export const STORY_STEP = { read: 0, extract: 1, rules: 2, fix: 3, verify: 4 } as const;
export const REELS_STEP = { read: 0, screen: 1, speech: 2, rules: 3 } as const;
