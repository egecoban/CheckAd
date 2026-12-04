/** Gemini standard: [ymin, xmin, ymax, xmax], each normalized to 0–1000. */
export type Box2D = [number, number, number, number];

export type AssetType = "story" | "reels";

export const TEXT_KINDS = ["hashtag", "mention", "disclosure", "other"] as const;
export type TextKind = (typeof TEXT_KINDS)[number];

export type StoryText = {
  content: string;
  box_2d: Box2D;
  kind: TextKind;
};

/** Facts extracted by Gemini from a story image. No decisions here. */
export type StoryFacts = {
  texts: StoryText[];
  brands_visible: string[];
};

/** "na" = not applicable (e.g. no caption given), shown grey, never counted as a pass. */
export type RuleStatus = "fail" | "warn" | "pass" | "na";

export type Violation = {
  ruleId: string;
  status: RuleStatus;
  title: string;
  /** Turkish, filled from data/rules.json templates. */
  message: string;
  article: string;
  /** True when the threshold is CheckAd's interpretation, not a number in the regulation. */
  interpretation: boolean;
  box_2d?: Box2D;
  time_s?: number;
  measured?: Record<string, number | string>;
  precedentIds: string[];
};

export type AnalyzeMeta = {
  model: string;
  ms: number;
};

export type AnalyzeResponse =
  | { ok: true; assetType: "story"; facts: StoryFacts; meta: AnalyzeMeta }
  | { ok: false; error: string };
