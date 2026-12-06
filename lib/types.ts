/** AI Agent standard: [ymin, xmin, ymax, xmax], each normalized to 0–1000. */
export type Box2D = [number, number, number, number];

export type AssetType = "story" | "reels";

export const TEXT_KINDS = ["hashtag", "mention", "disclosure", "other"] as const;
export type TextKind = (typeof TEXT_KINDS)[number];

export type StoryText = {
  content: string;
  box_2d: Box2D;
  kind: TextKind;
};

/** A risky claim written in the image; `category` is an id from data/claim-categories.json. */
export type StoryClaim = {
  quote: string;
  /** Tight box around the whole sentence (it may span several lines). */
  box_2d: Box2D;
  category: string;
};

export const VISUAL_FLAGS = ["gambling_ui"] as const;

/** What the image shows besides text, so CheckAd's label is not drawn over it (a fact, never a verdict). */
export const SUBJECT_KINDS = ["face", "product"] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];
export type StorySubject = { kind: SubjectKind; box_2d: Box2D };
export type VisualFlag = (typeof VISUAL_FLAGS)[number];

/** Facts extracted by AI Agent from a story image. No decisions here. */
export type StoryFacts = {
  texts: StoryText[];
  brands_visible: string[];
  claims: StoryClaim[];
  visual_flags: VisualFlag[];
  /** Faces and products in the image. Missing in recordings made before 2026-12-05. */
  subjects?: StorySubject[];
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
  /** Risky-claim rules (CLM_*): every quote of the category, with its box (story) or second (video). */
  quotes?: ClaimQuote[];
  precedentIds: string[];
};

export type ClaimQuote = {
  quote: string;
  box_2d?: Box2D;
  time_s?: number;
};

/** Input tokens AI Agent reports per kind of content (usageMetadata.promptTokensDetails). */
export type InputTokens = { video: number; audio: number; image: number; text: number };

export type AnalyzeMeta = {
  model: string;
  ms: number;
  /** What AI Agent actually took in: shows the frames and the sound were processed. */
  tokens?: InputTokens;
  /** Frames per second sampled from a video (AI Agent's default is 1). */
  fps?: number;
};

export type AnalyzeResponse =
  | { ok: true; assetType: "story"; facts: StoryFacts; meta: AnalyzeMeta }
  | { ok: false; error: string };

// --- Reels (spec §6.2) ---------------------------------------------------------

/** A text overlay in the video and the seconds it is on screen. */
export type OnscreenText = {
  content: string;
  start_s: number;
  end_s: number;
  box_2d: Box2D;
};

export type SpokenDisclosure = {
  present: boolean;
  start_s: number | null;
  quote: string | null;
};

/** A spoken sentence that makes a risky claim; `category` is an id from data/claim-categories.json. */
export type Claim = {
  t: number;
  quote: string;
  category: string;
};

/** A sentence heard in the video and the second it starts. */
export type SpokenLine = { t: number; text: string };

/** Facts extracted by AI Agent from a Reels video. No decisions here. */
export type ReelsFacts = {
  /** Everything said in the video, sentence by sentence (shown as proof that the audio was heard; no rule reads it). */
  transcript?: SpokenLine[];
  duration_s: number;
  onscreen_texts: OnscreenText[];
  spoken_disclosure: SpokenDisclosure;
  claims: Claim[];
};

export type ReelsAnalyzeResponse =
  | { ok: true; assetType: "reels"; facts: ReelsFacts; meta: AnalyzeMeta }
  | { ok: false; error: string };
