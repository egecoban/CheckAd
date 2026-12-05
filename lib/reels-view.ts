import uiZones from "@/data/ui-zones.json";
import type { Zone } from "./pixel";
import { getRule } from "./rules/config";
import { firstVideoDisclosure } from "./rules/engine";
import { videoInsufficientTags, videoDisclosures } from "./rules/video";
import type { Box2D, ReelsFacts, Violation } from "./types";

/** How a Reels result is shown: bands and markers on the timeline, boxes on the video. */

export type TimelineTone = "fail" | "warn" | "pass";

/** An on-screen text interval; its box is drawn on the video while it is visible. */
export type TimelineBand = {
  id: string;
  start: number;
  end: number;
  tone: TimelineTone;
  label: string;
  content: string;
  box_2d: Box2D;
};

/** A spoken moment: a risky claim or the spoken disclosure. */
export type TimelineMarker = {
  id: string;
  t: number;
  tone: TimelineTone;
  label: string;
  quote?: string;
};

const REELS_ZONES = uiZones.instagram_reels as Zone[];
const LABEL_BY_REASON: Record<string, string> = { none: "label_none", late: "label_late", short: "label_short" };

export function reelsTimeline(facts: ReelsFacts, violations: Violation[]) {
  const find = (id: string) => violations.find((v) => v.ruleId === id);
  const vid001 = find("VID_001");
  const vid001Messages = getRule("VID_001").messages;
  const bands: TimelineBand[] = [];
  const first = firstVideoDisclosure(facts);

  if (first) {
    // Every failing rule about this disclosure names itself on the box (max two, like the story).
    const labels: string[] = [];
    if (vid001?.status === "fail") labels.push(vid001Messages[LABEL_BY_REASON[String(vid001.measured?.reason)]] ?? "");
    for (const id of ["INF_005", "INF_004"]) {
      const v = find(id);
      if (v?.status === "fail") labels.push(getRule(id).boxLabels?.fail ?? getRule(id).short);
    }
    const failing = labels.filter(Boolean);
    bands.push({
      id: `d-${first.start_s}-${first.content}`,
      start: first.start_s,
      end: first.end_s,
      tone: failing.length ? "fail" : "pass",
      label: failing.length ? failing.slice(0, 2).join(" · ") : vid001Messages.label_pass,
      content: first.content,
      box_2d: first.box_2d,
    });
    // Later disclosures are shown, but only the first one is judged.
    const disclosureCfg = getRule("INF_001").params as Parameters<typeof videoDisclosures>[1];
    for (const t of videoDisclosures(facts, disclosureCfg).slice(1)) {
      bands.push({
        id: `d-${t.start_s}-${t.content}`,
        start: t.start_s,
        end: t.end_s,
        tone: "pass",
        label: vid001Messages.label_pass,
        content: t.content,
        box_2d: t.box_2d,
      });
    }
  } else {
    const tags = getRule("INF_001").params.insufficientTags as string[];
    const seen = new Set<OnscreenKey>();
    for (const { text } of videoInsufficientTags(facts, tags)) {
      const key: OnscreenKey = `${text.start_s}-${text.content}`;
      if (seen.has(key)) continue;
      seen.add(key);
      bands.push({
        id: `w-${key}`,
        start: text.start_s,
        end: text.end_s,
        tone: "fail",
        label: vid001Messages.label_none,
        content: text.content,
        box_2d: text.box_2d,
      });
    }
  }

  const markers: TimelineMarker[] = [];
  for (const v of violations) {
    if (v.time_s === undefined) continue;
    // Risky claims (CLM_*): one row per category, one marker per quote.
    if (getRule(v.ruleId).package === "claims" && (v.status === "fail" || v.status === "warn")) {
      for (const q of v.quotes ?? []) {
        if (q.time_s === undefined) continue;
        markers.push({ id: `c-${q.time_s}-${v.ruleId}`, t: q.time_s, tone: v.status, label: v.title, quote: q.quote });
      }
    }
    if (v.ruleId === "VID_002" && v.status === "pass") {
      markers.push({
        id: `s-${v.time_s}`,
        t: v.time_s,
        tone: "pass",
        label: getRule("VID_002").short,
        quote: facts.spoken_disclosure.quote ?? undefined,
      });
    }
  }
  markers.sort((a, b) => a.t - b.t);

  const collision = find("INF_005");
  const collisionZone =
    collision?.status === "fail" ? (REELS_ZONES.find((z) => z.name === collision.measured?.zone) ?? null) : null;

  return { bands, markers, collisionZone };
}

type OnscreenKey = `${number}-${string}`;
