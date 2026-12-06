import config from "@/data/demo-campaign.json";
import type { AssetType } from "@/lib/types";
import type { Campaign } from "./model";

/**
 * The two-window demo's fixed data (data/demo-campaign.json). Pure: what to seed, which recorded AI Agent output
 * belongs to which demo file, when the pool drops in. No results here: every item goes through the processor.
 */

export type DemoAsset = { assetType: AssetType; facts: string; revision?: string };
export type DemoItem = { campaignId: string; influencer: string; asset: string };

const ASSETS = config.assets as Record<string, DemoAsset | undefined>;

export const DEMO_CAMPAIGN_ID = config.starter.campaignId;
export const DEMO_INFLUENCER = config.starter.influencer;

/** The seeded campaigns, with fixed ids (window URLs can be prepared in advance). */
export function seedCampaigns(): Campaign[] {
  return config.campaigns.map((c) => ({ ...c, influencers: [...c.influencers], evidence: {} }));
}

/** Items created at seed time (another campaign's content, so the list shows campaigns tracked apart). */
export function seedItems(): DemoItem[] {
  return config.seed.map((s) => ({ ...s }));
}

/** A demo file's type, recorded facts key and prepared revision; null for anything else (real uploads). */
export function demoAsset(path: string): DemoAsset | null {
  return ASSETS[path] ?? null;
}

/** The influencer's two stories behind “Demo: 2 story gönder”. */
export function starterItems(): DemoItem[] {
  return config.starter.assets.map((asset) => ({ campaignId: config.starter.campaignId, influencer: config.starter.influencer, asset }));
}

/** A value from a [min, max] range. */
export function pick([min, max]: number[], random: () => number): number {
  return Math.round(min + (max - min) * random());
}

/** When each pool item drops in, in ms after the starter (cumulative, increasing). */
export function poolSchedule(random: () => number): { item: DemoItem; atMs: number }[] {
  let at = config.pool.startDelayMs;
  return config.pool.items.map((p, i) => {
    if (i > 0) at += pick(config.pool.gapMs, random);
    return { item: { campaignId: config.starter.campaignId, influencer: p.influencer, asset: p.asset }, atMs: at };
  });
}

export const analysisMs = (random: () => number) => pick(config.analysisMs, random);
export const seedAnalysisMs = (random: () => number) => pick(config.seedAnalysisMs, random);
export const FIX_STEP_MS = config.fixMs;

/** Whether the page runs in demo mode (?demo=1). Browser only. */
export function isDemoMode(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).has("demo");
}

/** Link the influencer opens: /i/[handle]?c=[campaignId], keeping demo mode. */
export function influencerLink(origin: string, handle: string, campaignId: string, demo: boolean): string {
  const q = new URLSearchParams({ c: campaignId });
  if (demo) q.set("demo", "1");
  return `${origin}/i/${encodeURIComponent(handle)}?${q}`;
}
