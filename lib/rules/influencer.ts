import { boxKey, heightRatio, worstOverlap, type Zone } from "../pixel";
import { foldTr, normalizeHandle, tokenize, type Token } from "../turkish";
import type { Box2D, ClaimQuote, RuleStatus, StoryFacts, StoryText } from "../types";

/**
 * Influencer rules (spec §7). Pure functions: facts + user input in, outcome out.
 * They return message KEYS and params; the Turkish text lives in data/rules.json.
 */

export type StoryContext = {
  facts: StoryFacts;
  /** Advertiser name as typed by the user, e.g. "Lumi Cosmetics". */
  brandName: string;
  /** Advertiser's Instagram handle, with or without "@". */
  handle: string;
  /** Optional post caption. Empty string when not given. */
  caption: string;
  /** Reels caption check: INF_001 looks at the caption only (VID_001 judges the video itself). */
  captionOnly?: boolean;
  /**
   * Text/background contrast measured in the browser for each image text box (key: boxKey).
   * Undefined until the measurement has run.
   */
  contrastByBox?: Record<string, number>;
};

export type MessagePart = {
  key: string;
  params?: Record<string, string | number>;
};

export type RuleOutcome = {
  ruleId: string;
  status: RuleStatus;
  parts: MessagePart[];
  box_2d?: Box2D;
  /** Video rules: the second the finding refers to. */
  time_s?: number;
  /** Overrides the rule title. */
  title?: string;
  measured?: Record<string, number | string>;
  /** Risky-claim rules: every quote of the category. */
  quotes?: ClaimQuote[];
};

/** What counts as a disclosure word (data/rules.json → INF_001.params). */
export type DisclosureConfig = {
  /** Word stems: "reklam" also matches "Reklamdır", "#reklam". */
  disclosureWords: string[];
  /** Stems that look like a disclosure but are not: "reklamsız", "reklamcı". */
  excludedPrefixes: string[];
  /** Stems that negate a disclosure: "Reklam değil", "Reklam değildir", "#reklamyok". */
  negations: string[];
  /** Whole words allowed between the disclosure and the negation: "reklam falan değil". */
  negationFillers: string[];
  /** At most this many fillers are skipped. */
  maxFillers: number;
};

/** A text item with a box: an image text, or a video overlay. */
type Placed = { content: string; box_2d: Box2D };

/** A token, the text item it came from and that item's reading-order row (caption tokens have neither). */
type PlacedToken<T extends Placed = StoryText> = Token & { text?: T; line?: number };

/** Punctuation and line breaks end a negation window: "Reklam, değil mi harika?" stays a disclosure. */
const CLAUSE_STOP_RE = /[.,!?:·|\n\r]/;

/**
 * True when the disclosure token at `i` is negated: written together ("#reklamdeğil"), or followed by a
 * negation with at most `maxFillers` filler words in between ("reklam falan değil"). The window ends at
 * punctuation or a line break. It crosses into the next text item only on the same row, with no punctuation
 * at the seam, and only when that item starts with the negation: AI Agent returns "#reklam değil" as two items
 * ("#reklam", "değil"), while "Reklam!" + "Değil mi harika?" stays a disclosure.
 */
export function isNegated(
  tokens: PlacedToken<Placed>[],
  i: number,
  cfg: DisclosureConfig,
): boolean {
  const token = tokens[i];
  const negations = cfg.negations.map(foldTr);
  const startsWithNegation = (w: string) =>
    negations.some((n) => w.startsWith(n));

  const stem = cfg.disclosureWords
    .map(foldTr)
    .find((w) => token.word.startsWith(w));
  // "#reklamdeğil", "#reklam_değil"
  if (stem && startsWithNegation(token.word.slice(stem.length).replace(/^_+/, ""))) return true;

  const fillers = new Set(cfg.negationFillers.map(foldTr));
  let skipped = 0;
  let prev = token;
  for (const next of tokens.slice(i + 1)) {
    if (next.text !== token.text) {
      const sameRow = token.line !== undefined && next.line === token.line;
      const tail = token.text?.content.normalize("NFC").slice(prev.end) ?? "";
      return (
        sameRow &&
        !CLAUSE_STOP_RE.test(tail) &&
        !CLAUSE_STOP_RE.test(next.gap) &&
        startsWithNegation(next.word)
      );
    }
    prev = next;
    if (CLAUSE_STOP_RE.test(next.gap)) return false;
    if (startsWithNegation(next.word)) return true;
    if (!fillers.has(next.word) || ++skipped > cfg.maxFillers) return false;
  }
  return false;
}

/**
 * Sorts image texts into reading order. Boxes whose vertical ranges overlap by at least half of the
 * shorter box form one row (so a taller "@HANDLE" sticker stays on the same line as "Reklam");
 * rows go top to bottom, items in a row left to right. Deterministic for any input order.
 */
export function readingOrder<T extends Placed>(texts: T[]): T[] {
  return readingRows(texts).flat();
}

/** Rows of `readingOrder`: each row's items left to right, rows top to bottom. */
function readingRows<T extends Placed>(texts: T[]): T[][] {
  const byCenter = [...texts].sort(
    (a, b) =>
      a.box_2d[0] + a.box_2d[2] - (b.box_2d[0] + b.box_2d[2]) ||
      a.box_2d[1] - b.box_2d[1],
  );
  const rows: { top: number; bottom: number; items: T[] }[] = [];
  for (const t of byCenter) {
    const [ymin, , ymax] = t.box_2d;
    const row = rows.at(-1);
    if (row) {
      const overlap = Math.min(row.bottom, ymax) - Math.max(row.top, ymin);
      const shorter = Math.min(row.bottom - row.top, ymax - ymin);
      if (shorter > 0 && overlap >= shorter / 2) {
        row.items.push(t);
        row.top = Math.min(row.top, ymin);
        row.bottom = Math.max(row.bottom, ymax);
        continue;
      }
    }
    rows.push({ top: ymin, bottom: ymax, items: [t] });
  }
  return rows.map((r) => r.items.sort((a, b) => a.box_2d[1] - b.box_2d[1]));
}

function placedTokens<T extends Placed>(texts: T[]): PlacedToken<T>[] {
  return readingRows(texts).flatMap((row, line) =>
    row.flatMap((text) => tokenize(text.content).map((t) => ({ ...t, text, line }))),
  );
}

function imageTokens(facts: StoryFacts): PlacedToken[] {
  return placedTokens(facts.texts);
}

function matcher(cfg: DisclosureConfig) {
  const words = cfg.disclosureWords.map(foldTr);
  const excluded = cfg.excludedPrefixes.map(foldTr);
  /** The token is a disclosure word (ignoring negation). Mentions like "@reklam" never count. */
  const isWord = (t: Token) =>
    t.prefix !== "@" &&
    words.some((w) => t.word.startsWith(w)) &&
    !excluded.some((e) => t.word.startsWith(e));
  /** Index of the first non-negated disclosure, or -1. */
  const firstIndex = (tokens: PlacedToken<Placed>[]) =>
    tokens.findIndex((t, i) => isWord(t) && !isNegated(tokens, i, cfg));
  return { isWord, firstIndex };
}

/** Image text items that contain a (non-negated) disclosure word, in reading order, without duplicates. */
export function imageDisclosureTexts(
  facts: StoryFacts,
  cfg: DisclosureConfig,
): StoryText[] {
  return disclosureItems(facts.texts, cfg);
}

/**
 * Text items (image texts, or video overlays on screen together) that contain a non-negated disclosure
 * word, in reading order. A negation in the next item on the same row counts ("#reklam" + "değil").
 */
export function disclosureItems<T extends Placed>(items: T[], cfg: DisclosureConfig): T[] {
  const { isWord } = matcher(cfg);
  const tokens = placedTokens(items);
  const found: T[] = [];
  tokens.forEach((t, i) => {
    if (
      t.text &&
      !found.includes(t.text) &&
      isWord(t) &&
      !isNegated(tokens, i, cfg)
    ) {
      found.push(t.text);
    }
  });
  return found;
}

/** Text of the image in reading order, one string, so phrases split across items still match. */
function imageString(facts: StoryFacts): {
  value: string;
  spans: { start: number; end: number; text: StoryText }[];
} {
  let value = "";
  const spans: { start: number; end: number; text: StoryText }[] = [];
  for (const text of readingOrder(facts.texts)) {
    if (value) value += " ";
    const start = value.length;
    value += text.content.normalize("NFC");
    spans.push({ start, end: value.length, text });
  }
  return { value, spans };
}

function boxAt(
  spans: { start: number; end: number; text: StoryText }[],
  index: number,
): Box2D | undefined {
  return spans.find((s) => index >= s.start && index < s.end)?.text.box_2d;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---------------------------------------------------------------------------

/** The line of `text` that contains index `at`, trimmed. */
function lineAt(text: string, at: number): string {
  const start = text.lastIndexOf("\n", at - 1) + 1;
  const end = text.indexOf("\n", at);
  return text.slice(start, end === -1 ? undefined : end).trim();
}

/** A sentence that says the post is not an ad, found by code (CLM_DENIAL, merged with AI Agent's ad_denial). */
export type Denial = { quote: string; box_2d?: Box2D; texts: StoryText[] };

/** A line cut mid-sentence gets "…" (not after . ! ? …, an emoji, or a closing quote or bracket). */
const CUT_RE = /[^.!?…\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F"”'’)\]]$/u;

function unionBox(boxes: Box2D[]): Box2D {
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3])),
  ];
}

/**
 * Lines that deny the ad with the disclosure word itself: "reklam falan değil", "#reklamdeğil" (the same
 * negation test that keeps them from counting as a disclosure). Image texts first, then caption lines.
 * When the negation is in the next item on the row ("#reklam" + "değil"), both are quoted and boxed.
 */
export function adDenials(facts: StoryFacts, caption: string, cfg: DisclosureConfig): Denial[] {
  const { isWord } = matcher(cfg);
  const img = imageTokens(facts);
  const seen = new Set<StoryText>();
  const fromImage: Denial[] = [];
  img.forEach((t, i) => {
    if (!t.text || seen.has(t.text) || !isWord(t) || !isNegated(img, i, cfg)) return;
    const own = placedTokens([t.text]);
    const alone = own.some((o, j) => isWord(o) && isNegated(own, j, cfg));
    const next = alone ? undefined : img.slice(i + 1).find((n) => n.text !== t.text)?.text;
    const texts = next ? [t.text, next] : [t.text];
    texts.forEach((x) => seen.add(x));
    const quote = texts.map((x) => x.content.trim()).join(" ");
    fromImage.push({ quote: quote.replace(CUT_RE, "$&…"), box_2d: unionBox(texts.map((x) => x.box_2d)), texts });
  });
  const capNfc = caption.normalize("NFC");
  const cap = tokenize(capNfc);
  const fromCaption = [
    ...new Set(cap.filter((t, i) => isWord(t) && isNegated(cap, i, cfg)).map((t) => lineAt(capNfc, t.start))),
  ].map((quote): Denial => ({ quote, texts: [] }));
  return [...fromImage, ...fromCaption];
}

/** INF_001: "Reklam" or "Tanıtım" must appear in the image, and in the caption if one is given. */
export function inf001(
  ctx: StoryContext,
  params: DisclosureConfig & { insufficientTags: string[] },
): RuleOutcome {
  const { firstIndex } = matcher(params);
  const weakTags = new Set(params.insufficientTags.map(foldTr));

  const imgTokens = imageTokens(ctx.facts);
  const imgFound = imgTokens[firstIndex(imgTokens)] as PlacedToken | undefined;
  const caption = ctx.caption.trim();
  const capTokens = caption ? tokenize(caption) : [];
  const capFound = capTokens[firstIndex(capTokens)] as Token | undefined;

  const weak = [...imgTokens, ...capTokens].filter(
    (t) => t.prefix === "#" && weakTags.has(foldTr(t.raw)),
  );

  const parts: MessagePart[] = [];
  if (!imgFound && !ctx.captionOnly) parts.push({ key: "fail_image" });
  if (caption && !capFound) parts.push({ key: "fail_caption" });

  if (parts.length === 0) {
    return {
      ruleId: "INF_001",
      status: "pass",
      parts: [{ key: "pass", params: { found: (imgFound ?? capFound)!.raw } }],
      box_2d: imgFound?.text?.box_2d,
    };
  }

  if (weak.length > 0) {
    const tags = [...new Set(weak.map((t) => t.raw))]
      .map((t) => `"${t}"`)
      .join(", ");
    parts.push({ key: "insufficient", params: { tags } });
  }
  const weakInImage = weak.find(
    (t): t is PlacedToken & { text: StoryText } => "text" in t && !!t.text,
  );
  return {
    ruleId: "INF_001",
    status: "fail",
    parts,
    box_2d: imgFound?.text?.box_2d ?? weakInImage?.text.box_2d,
    measured: weak.length
      ? { insufficientTags: weak.map((t) => t.raw).join(" ") }
      : undefined,
  };
}

/** INF_002: advertiser name, or "@handle tarafından sağlandı" / "@handle ... teşekkürler"; bare @handle = warn. */
export function inf002(
  ctx: StoryContext,
  params: { handlePhrases: string[] },
): RuleOutcome {
  const brand = ctx.brandName.trim();
  const handle = normalizeHandle(ctx.handle);
  const phrases = params.handlePhrases.map(foldTr);
  const img = imageString(ctx.facts);
  const captionNfc = ctx.caption.normalize("NFC");
  const sources = [
    { original: img.value, value: foldTr(img.value), spans: img.spans },
    {
      original: captionNfc,
      value: foldTr(captionNfc),
      spans: [] as typeof img.spans,
    },
  ];
  const display = { brand: brand || "—", handle: handle || "marka" };

  // 1) Advertiser name as whole words ("Lumi Cosmetics", "LUMI COSMETICS'ten"), not inside "@lumicosmetics".
  if (brand) {
    const words = foldTr(brand).split(/\s+/).map(escapeRe).join("\\s+");
    const re = new RegExp(
      `(?<![\\p{L}\\p{N}_@#.])${words}(?![\\p{L}\\p{N}_])`,
      "u",
    );
    for (const src of sources) {
      const m = re.exec(src.value);
      if (m) {
        return {
          ruleId: "INF_002",
          status: "pass",
          parts: [{ key: "pass_brand", params: display }],
          box_2d: boxAt(src.spans, m.index),
        };
      }
    }
  }

  if (handle) {
    // The handle must end here; a following "." only counts as part of it when more name follows ("@lumi.tr").
    const handleRe = new RegExp(
      `@${escapeRe(handle)}(?![\\p{L}\\p{N}_]|\\.[\\p{L}\\p{N}_])`,
      "gu",
    );
    let bareBox: Box2D | undefined;
    let bareFound = false;
    for (const src of sources) {
      for (const m of src.value.matchAll(handleRe)) {
        // 2) A regulation phrase right after the handle (AI Agent may split it into separate items).
        const after = src.value.slice(m.index, m.index + m[0].length + 60);
        if (phrases.some((p) => after.includes(p))) {
          const original = src.original.slice(
            m.index,
            m.index + m[0].length + 60,
          );
          return {
            ruleId: "INF_002",
            status: "pass",
            parts: [
              {
                key: "pass_phrase",
                params: { text: trimPhrase(original, phrases) },
              },
            ],
            box_2d: boxAt(src.spans, m.index),
          };
        }
        bareFound = true;
        bareBox ??= boxAt(src.spans, m.index);
      }
    }
    // 3) Only the bare handle.
    if (bareFound) {
      return {
        ruleId: "INF_002",
        status: "warn",
        parts: [{ key: "warn_handle", params: display }],
        box_2d: bareBox,
      };
    }
  }

  return {
    ruleId: "INF_002",
    status: "fail",
    parts: [{ key: "fail", params: display }],
  };
}

/** Cuts the matched snippet right after the word that completes the regulation phrase, for display. */
function trimPhrase(snippet: string, phrases: string[]): string {
  const lower = foldTr(snippet);
  let end = snippet.length;
  for (const p of phrases) {
    const i = lower.indexOf(p);
    if (i >= 0) {
      const wordEnd = lower.slice(i + p.length).search(/[^\p{L}]/u);
      end = Math.min(
        end,
        i + p.length + (wordEnd === -1 ? lower.length - i - p.length : wordEnd),
      );
    }
  }
  return snippet.slice(0, end).trim();
}

/** INF_003: the disclosure must come before other hashtags/mentions. Caption → fail, image → warn. */
export function inf003(
  ctx: StoryContext,
  params: DisclosureConfig,
): RuleOutcome {
  const { isWord, firstIndex } = matcher(params);
  const check = (tokens: PlacedToken[]) => {
    const disclosureIdx = firstIndex(tokens);
    if (disclosureIdx === -1) return { found: false as const };
    const tagIdx = tokens.findIndex((t) => t.prefix !== "" && !isWord(t));
    const before = tagIdx !== -1 && tagIdx < disclosureIdx;
    return {
      found: true as const,
      before,
      disclosure: tokens[disclosureIdx],
      firstTag: tokens[tagIdx],
    };
  };

  const cap = ctx.caption.trim()
    ? check(tokenize(ctx.caption))
    : { found: false as const };
  const img = check(imageTokens(ctx.facts));

  if (!cap.found && !img.found)
    return { ruleId: "INF_003", status: "na", parts: [{ key: "na" }] };

  if (cap.found && cap.before) {
    return {
      ruleId: "INF_003",
      status: "fail",
      parts: [
        {
          key: "fail_caption",
          params: {
            disclosure: cap.disclosure.raw,
            firstTag: cap.firstTag.raw,
          },
        },
      ],
    };
  }
  if (img.found && img.before) {
    return {
      ruleId: "INF_003",
      status: "warn",
      parts: [{ key: "warn_image", params: { firstTag: img.firstTag.raw } }],
      box_2d: img.firstTag.text?.box_2d,
    };
  }
  return {
    ruleId: "INF_003",
    status: "pass",
    parts: [{ key: "pass" }],
    box_2d: img.found ? img.disclosure.text?.box_2d : undefined,
  };
}

/** User-visible characters: an emoji with modifiers (❤️, 👍🏽) counts as one, as on Instagram. */
function visibleLength(s: string): number {
  return [...new Intl.Segmenter("tr", { granularity: "grapheme" }).segment(s)]
    .length;
}

/**
 * INF_006: in the caption the disclosure must be visible before "...devamı": it must end within the
 * first `captionVisibleChars` characters AND sit on one of the first `captionVisibleLines` lines
 * (catches the ".\n.\n.\n#reklam" trick that pushes tags below the fold).
 */
export function inf006(
  ctx: StoryContext,
  params: DisclosureConfig & {
    captionVisibleChars: number;
    captionVisibleLines: number;
  },
): RuleOutcome {
  const caption = ctx.caption.trim();
  if (!caption)
    return {
      ruleId: "INF_006",
      status: "na",
      parts: [{ key: "na_nocaption" }],
    };

  const source = caption.normalize("NFC");
  const tokens = tokenize(source);
  const token = tokens[matcher(params).firstIndex(tokens)];
  if (!token)
    return {
      ruleId: "INF_006",
      status: "na",
      parts: [{ key: "na_nodisclosure" }],
    };

  const before = source.slice(0, token.end);
  const position = visibleLength(before);
  const line = before.split("\n").length;
  const limit = params.captionVisibleChars;
  const lines = params.captionVisibleLines;
  const measured = { position, line, limit, lines };

  if (line > lines) {
    return {
      ruleId: "INF_006",
      status: "fail",
      parts: [{ key: "fail_lines", params: { line, lines } }],
      measured,
    };
  }
  if (position > limit) {
    return {
      ruleId: "INF_006",
      status: "fail",
      parts: [{ key: "fail", params: { position, limit } }],
      measured,
    };
  }
  return {
    ruleId: "INF_006",
    status: "pass",
    parts: [{ key: "pass", params: { limit } }],
    measured,
  };
}

const decimal = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

/**
 * INF_004: the disclosure in the image must stand out from its background (contrast) and be
 * readably large (box height vs image height). With several disclosures, the best one counts.
 */
export function inf004(
  ctx: StoryContext,
  params: DisclosureConfig & { minContrast: number; minHeightRatio: number },
): RuleOutcome {
  const candidates = imageDisclosureTexts(ctx.facts, params);
  if (candidates.length === 0)
    return {
      ruleId: "INF_004",
      status: "na",
      parts: [{ key: "na_nodisclosure" }],
    };
  if (!ctx.contrastByBox) {
    return {
      ruleId: "INF_004",
      status: "na",
      parts: [{ key: "na_measuring" }],
      box_2d: candidates[0].box_2d,
    };
  }

  const judged = candidates.map((text) => {
    const contrast = ctx.contrastByBox![boxKey(text.box_2d)];
    const height = heightRatio(text.box_2d);
    // An unmeasurable box (e.g. outside the image) is judged on size only.
    const contrastOk = contrast === undefined || contrast >= params.minContrast;
    const sizeOk = height >= params.minHeightRatio;
    return {
      text,
      contrast,
      height,
      contrastOk,
      sizeOk,
      score: Number(contrastOk) + Number(sizeOk),
    };
  });
  const best = judged.reduce((a, b) => (b.score > a.score ? b : a));

  const fmt = {
    // Rounded down, so a failing 4.46 is never shown as the 4.5 limit.
    contrast:
      best.contrast === undefined
        ? "?"
        : decimal.format(Math.floor(best.contrast * 10) / 10),
    height: decimal.format(best.height * 100),
    minContrast: decimal.format(params.minContrast),
    minHeight: decimal.format(params.minHeightRatio * 100),
  };
  const measured: Record<string, number> = {
    heightPct: Math.round(best.height * 1000) / 10,
  };
  if (best.contrast !== undefined)
    measured.contrast = Math.round(best.contrast * 100) / 100;

  const parts: MessagePart[] = [];
  if (!best.contrastOk) parts.push({ key: "fail_contrast", params: fmt });
  if (!best.sizeOk) parts.push({ key: "fail_size", params: fmt });
  if (parts.length)
    return {
      ruleId: "INF_004",
      status: "fail",
      parts,
      box_2d: best.text.box_2d,
      measured,
    };
  // Size is fine but contrast could not be measured: never report that as a clean pass.
  if (best.contrast === undefined) {
    return {
      ruleId: "INF_004",
      status: "warn",
      parts: [{ key: "warn_unmeasured", params: fmt }],
      box_2d: best.text.box_2d,
      measured,
    };
  }
  return {
    ruleId: "INF_004",
    status: "pass",
    parts: [{ key: "pass", params: fmt }],
    box_2d: best.text.box_2d,
    measured,
  };
}

/**
 * INF_005: the disclosure must not sit under the platform's own UI (profile row, reply bar).
 * Fails when more than `maxOverlapRatio` of its box lies in a UI zone. With several disclosures,
 * the least covered one counts.
 */
export function inf005(
  ctx: StoryContext,
  params: DisclosureConfig & { maxOverlapRatio: number; zones: Zone[] },
): RuleOutcome {
  const candidates = imageDisclosureTexts(ctx.facts, params);
  if (candidates.length === 0)
    return {
      ruleId: "INF_005",
      status: "na",
      parts: [{ key: "na_nodisclosure" }],
    };

  const judged = candidates.map((text) => ({
    text,
    worst: worstOverlap(text.box_2d, params.zones),
  }));
  const best = judged.reduce((a, b) =>
    (b.worst?.ratio ?? 0) < (a.worst?.ratio ?? 0) ? b : a,
  );
  const ratio = best.worst?.ratio ?? 0;
  const measured = { overlapPct: Math.round(ratio * 100) };

  if (best.worst && ratio > params.maxOverlapRatio + 1e-9) {
    return {
      ruleId: "INF_005",
      status: "fail",
      parts: [
        {
          key: "fail",
          params: {
            overlap: Math.round(ratio * 100),
            zone: best.worst.zone.name,
          },
        },
      ],
      box_2d: best.text.box_2d,
      measured: { ...measured, zone: best.worst.zone.name },
    };
  }
  return {
    ruleId: "INF_005",
    status: "pass",
    parts: [{ key: "pass" }],
    box_2d: best.text.box_2d,
    measured,
  };
}
