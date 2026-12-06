import { describe, expect, it } from "vitest";
import demoConfig from "@/data/demo-campaign.json";
import demoFacts from "@/data/demo-facts.json";
import demoReelsFacts from "@/data/demo-reels-facts.json";
import rulesData from "@/data/rules.json";
import { demoAsset, influencerLink, poolSchedule, seedCampaigns, seedItems, starterItems } from "@/lib/campaign/demo";
import {
  agentFixable,
  columnCounts,
  columnOf,
  columnOrder,
  currentViolations,
  influencerView,
  latestPerThread,
  newSubmission,
  revise,
  shouldAgentFix,
  threadVersions,
  transition,
  type CheckResult,
  type Submission,
  type SubmissionStatus,
} from "@/lib/campaign/model";
import { evaluateReels, evaluateStory } from "@/lib/rules/engine";
import type { Box2D, ReelsFacts, StoryClaim, StoryFacts, StoryText, Violation } from "@/lib/types";

const T = "2026-12-06T10:00:00.000Z";
const brief = { brandName: "Lumi Cosmetics", handle: "lumicosmetics", caption: "" };
const label: StoryText = { content: "Reklam · Lumi Cosmetics", box_2d: [140, 40, 160, 500], kind: "disclosure" };
const tinyTag: StoryText = { content: "#işbirliği", box_2d: [900, 850, 910, 960], kind: "hashtag" };
const claim = (quote: string, category: string): StoryClaim => ({ quote, category, box_2d: [400, 100, 430, 900] as Box2D });

/** Every text box measured at a readable contrast (the browser measures it in the app). */
const readable = (texts: StoryText[]) => Object.fromEntries(texts.map((t) => [t.box_2d.join(","), 9]));

function story(texts: StoryText[], claims: StoryClaim[] = []): Violation[] {
  const facts: StoryFacts = { texts, brands_visible: [], claims, visual_flags: [] };
  return evaluateStory({ facts, ...brief, contrastByBox: readable(texts) });
}

const result = (violations: Violation[], fixed?: Violation[]): CheckResult => ({
  contrast: {},
  violations,
  demo: true,
  model: null,
  ...(fixed ? { fixed: { contrast: {}, violations: fixed, verified: true } } : {}),
});

function analyzing(assetType: "story" | "reels" = "story", id = "s1"): Submission {
  const s = newSubmission({ id, campaignId: "c1", influencer: "damlademirci", assetType, fileName: "a.png", blobKey: `file-${id}` }, T);
  return transition(s, { type: "START" }, T);
}

const clean = story([label]);
const noDisclosure = story([tinyTag]);
const treatment = story([label], [claim("Egzamam bu kremle iyileşti!", "health_treatment")]);
const resultOnly = story([label], [claim("Tamamen yok oldu", "absolute_result")]);

describe("agentFixable (data/rules.json)", () => {
  it("every rule says it; only the influencer disclosure rules are fixable by the agent", () => {
    for (const r of rulesData.rules) expect(typeof r.agentFixable, r.id).toBe("boolean");
    expect(rulesData.rules.filter((r) => r.agentFixable).map((r) => r.id)).toEqual(["INF_001", "INF_002", "INF_003", "INF_004", "INF_005", "INF_006"]);
    expect(agentFixable("CLM_TREATMENT")).toBe(false);
    expect(agentFixable("VID_001")).toBe(false);
  });

  it("the agent fixes a story only when every fail is fixable and the disclosure is missing or unreadable", () => {
    expect(shouldAgentFix("story", noDisclosure)).toBe(true);
    expect(shouldAgentFix("story", story([tinyTag], [claim("Egzamam iyileşti", "health_treatment")]))).toBe(false);
    expect(shouldAgentFix("story", clean)).toBe(false);
    expect(shouldAgentFix("story", resultOnly)).toBe(false); // warnings only: nothing to fix
  });

  it("a Reels is never fixed by the agent (the video is not edited)", () => {
    expect(shouldAgentFix("reels", noDisclosure)).toBe(false);
  });
});

describe("transition", () => {
  it("SUBMIT → queued, START → analyzing", () => {
    const s = newSubmission({ id: "a", campaignId: "c1", influencer: "x", assetType: "story", fileName: "a.png", blobKey: "k" }, T);
    expect(s.status).toBe("queued");
    expect(s.version).toBe(1);
    expect(s.threadId).toBe("a");
    expect(s.events.map((e) => e.type)).toEqual(["SUBMIT"]);
    const started = transition(s, { type: "START" }, T);
    expect(started.status).toBe("analyzing");
    expect(started.events.map((e) => e.type)).toEqual(["SUBMIT", "START"]);
  });

  it("no fail → ready; warnings do not block (they stay as notes)", () => {
    expect(transition(analyzing(), { type: "DONE", result: result(clean) }, T).status).toBe("ready");
    const warned = transition(analyzing(), { type: "DONE", result: result(resultOnly) }, T);
    expect(warned.status).toBe("ready");
    expect(currentViolations(warned).some((v) => v.status === "warn")).toBe(true);
  });

  it("every fail fixed by the agent and the re-check clean → agent_fixed, keeping the fixed image", () => {
    const s = transition(analyzing(), { type: "DONE", result: result(noDisclosure, clean), fixedBlobKey: "fixed-s1" }, T);
    expect(s.status).toBe("agent_fixed");
    expect(s.fixedBlobKey).toBe("fixed-s1");
    expect(currentViolations(s)).toBe(s.result!.fixed!.violations);
  });

  it("the re-check still fails, there is no fix, or a fail is not fixable → needs_revision", () => {
    expect(transition(analyzing(), { type: "DONE", result: result(noDisclosure, noDisclosure), fixedBlobKey: "f" }, T).status).toBe("needs_revision");
    expect(transition(analyzing(), { type: "DONE", result: result(noDisclosure) }, T).status).toBe("needs_revision");
    const s = transition(analyzing(), { type: "DONE", result: result(treatment) }, T);
    expect(s.status).toBe("needs_revision");
    expect(s.fixedBlobKey).toBeUndefined();
  });

  it("a Reels never becomes agent_fixed, even with a clean re-check", () => {
    const s = transition(analyzing("reels"), { type: "DONE", result: result(noDisclosure, clean), fixedBlobKey: "f" }, T);
    expect(s.status).toBe("needs_revision");
  });

  it("APPROVE only from agent_fixed; SEND_REVISION records the message and stays", () => {
    const fixed = transition(analyzing(), { type: "DONE", result: result(noDisclosure, clean), fixedBlobKey: "f" }, T);
    expect(transition(fixed, { type: "APPROVE" }, T).status).toBe("approved");
    const ready = transition(analyzing(), { type: "DONE", result: result(clean) }, T);
    expect(transition(ready, { type: "APPROVE" }, T)).toBe(ready);

    const back = transition(analyzing(), { type: "DONE", result: result(treatment) }, T);
    const sent = transition(back, { type: "SEND_REVISION", text: "  Lütfen düzelt  " }, "2026-12-06T10:05:00.000Z");
    expect(sent.status).toBe("needs_revision");
    expect(sent.revision).toEqual({ text: "Lütfen düzelt", sentAt: "2026-12-06T10:05:00.000Z" });
    expect(transition(back, { type: "SEND_REVISION", text: "  " }, T)).toBe(back);
    expect(transition(ready, { type: "SEND_REVISION", text: "x" }, T)).toBe(ready);
  });

  it("FAIL and RETRY; events that do not apply change nothing", () => {
    const failed = transition(analyzing(), { type: "FAIL", error: "Kota doldu" }, T);
    expect(failed.status).toBe("failed");
    expect(failed.error).toBe("Kota doldu");
    expect(transition(failed, { type: "RETRY" }, T).status).toBe("queued");
    const queued = newSubmission({ id: "q", campaignId: "c", influencer: "x", assetType: "story", fileName: "q.png", blobKey: "k" }, T);
    expect(transition(queued, { type: "DONE", result: result(clean) }, T)).toBe(queued);
    expect(transition(queued, { type: "REVISE" }, T)).toBe(queued);
  });
});

describe("version chain", () => {
  const v1 = transition(
    transition(analyzing(), { type: "DONE", result: result(treatment) }, T),
    { type: "SEND_REVISION", text: "Tedavi iddiasını çıkar" },
    T,
  );

  it("REVISE supersedes v1 and queues v2 in the same thread", () => {
    const pair = revise(v1, { id: "s2", assetType: "story", fileName: "b-v2.png", blobKey: "file-s2" }, T)!;
    const [old, next] = pair;
    expect(old.status).toBe("superseded");
    expect(next).toMatchObject({ id: "s2", threadId: v1.threadId, version: 2, status: "queued", influencer: v1.influencer, campaignId: v1.campaignId });
    expect(influencerView(old)).toBeNull();
    expect(columnOf(old.status)).toBeNull();
  });

  it("a clean v2 goes straight to ready, without the brand's approval", () => {
    const [, next] = revise(v1, { id: "s2", assetType: "story", fileName: "b-v2.png", blobKey: "file-s2" }, T)!;
    const done = transition(transition(next, { type: "START" }, T), { type: "DONE", result: result(clean) }, T);
    expect(done.status).toBe("ready");
    expect(influencerView(done)).toBe("approved");
  });

  it("only a version waiting for a revision can be revised; the board shows the latest version only", () => {
    const ready = transition(analyzing("story", "r"), { type: "DONE", result: result(clean) }, T);
    expect(revise(ready, { id: "x", assetType: "story", fileName: "x.png", blobKey: "k" }, T)).toBeNull();
    const [old, next] = revise(v1, { id: "s2", assetType: "story", fileName: "b-v2.png", blobKey: "file-s2" }, T)!;
    const other = { ...ready, createdAt: "2026-12-06T09:00:00.000Z" };
    const latest = latestPerThread([old, next, other]);
    expect(latest.map((s) => s.id)).toEqual(["r", "s2"]);
    expect(threadVersions([next, old, other], v1.threadId).map((s) => s.version)).toEqual([1, 2]);
    expect(columnCounts([old, next, other])).toEqual({ review: 1, fixed: 0, influencer: 0, ready: 1 });
  });
});

describe("board columns and the influencer's view", () => {
  const cases: [SubmissionStatus, string | null, string | null][] = [
    ["queued", "review", "reviewing"],
    ["analyzing", "review", "reviewing"],
    ["failed", "review", "reviewing"],
    ["agent_fixed", "fixed", "reviewing"],
    ["needs_revision", "influencer", "reviewing"],
    ["ready", "ready", "approved"],
    ["approved", "ready", "approved"],
    ["superseded", null, null],
  ];
  it.each(cases)("%s → column %s, influencer sees %s", (status, column, view) => {
    const s = { ...analyzing(), status };
    expect(columnOf(status)).toBe(column);
    expect(influencerView(s)).toBe(view);
  });

  it("a sent revision is “Revize istendi” for the influencer and goes to the end of its column", () => {
    const back = { ...analyzing(), status: "needs_revision" as const };
    const sent = { ...back, id: "z", revision: { text: "x", sentAt: T } };
    expect(influencerView(sent)).toBe("revision");
    expect([sent, back].sort(columnOrder).map((s) => s.id)).toEqual(["s1", "z"]);
  });
});

describe("demo seed (data/demo-campaign.json)", () => {
  it("has the fixed ids the window URLs use", () => {
    const campaigns = seedCampaigns();
    expect(campaigns.map((c) => c.id)).toEqual(["lumi-yaz", "lumi-kis"]);
    const yaz = campaigns[0];
    expect(yaz).toMatchObject({ name: "Lumi Yaz Kampanyası", advertiser: "Lumi Cosmetics", handle: "lumicosmetics", evidence: {} });
    expect(yaz.influencers).toEqual(["damlademirci", "nisaakgun", "aysegulkaraoglan", "ozanyalcin", "egemenilerigelen", "nevaakburak", "oyaungan"]);
    expect(influencerLink("http://localhost:3000", "damlademirci", "lumi-yaz", true)).toBe("http://localhost:3000/i/damlademirci?c=lumi-yaz&demo=1");
    expect(seedItems().every((s) => s.campaignId === "lumi-kis")).toBe(true);
  });

  it("starter, pool and seed use demo files with recorded AI Agent output; the pool drops in 300–600 ms apart", () => {
    const items = [...starterItems(), ...seedItems(), ...demoConfig.pool.items.map((p) => ({ ...p, campaignId: "lumi-yaz" }))];
    for (const it of items) {
      const asset = demoAsset(it.asset);
      expect(asset, it.asset).not.toBeNull();
      const recorded = asset!.assetType === "reels" ? (demoReelsFacts as Record<string, unknown>)[asset!.facts] : (demoFacts as Record<string, unknown>)[asset!.facts];
      expect(recorded, it.asset).toBeTruthy();
    }
    expect(starterItems().map((s) => s.influencer)).toEqual(["damlademirci", "damlademirci"]);
    const schedule = poolSchedule(() => 0.5);
    expect(schedule[0].atMs).toBe(demoConfig.pool.startDelayMs);
    for (let i = 1; i < schedule.length; i++) {
      const gap = schedule[i].atMs - schedule[i - 1].atMs;
      expect(gap).toBeGreaterThanOrEqual(300);
      expect(gap).toBeLessThanOrEqual(600);
    }
    expect(schedule.filter((s) => demoAsset(s.item.asset)!.assetType === "reels")).toHaveLength(1);
  });

  it("the recorded readings of damla's stories give A → ready, B → treatment fail (back to her), B-v2 → ready", () => {
    const decide = (key: string) => {
      const facts = (demoFacts as unknown as Record<string, StoryFacts>)[key];
      const v = evaluateStory({ facts: { ...facts, claims: facts.claims ?? [], visual_flags: facts.visual_flags ?? [] }, ...brief, contrastByBox: readable(facts.texts) });
      return { v, status: transition(analyzing(), { type: "DONE", result: result(v) }, T).status };
    };
    expect(decide("campaign/damla-a.png").status).toBe("ready");
    const b = decide("campaign/damla-b.png");
    expect(b.status).toBe("needs_revision");
    expect(b.v.find((x) => x.ruleId === "CLM_TREATMENT")?.status).toBe("fail");
    expect(shouldAgentFix("story", b.v)).toBe(false);
    expect(decide("campaign/damla-b-v2.png").status).toBe("ready");
    expect(demoAsset("campaign/damla-b.png")?.revision).toBe("campaign/damla-b-v2.png");
  });

  it("the demo Reels goes back to the influencer", () => {
    const facts = (demoReelsFacts as unknown as Record<string, ReelsFacts>)["reels-bad.mp4"];
    const v = evaluateReels({ facts, brandName: brief.brandName, handle: brief.handle, contrastByBox: {} });
    expect(transition(analyzing("reels"), { type: "DONE", result: result(v) }, T).status).toBe("needs_revision");
  });
});
