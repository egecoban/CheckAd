import "server-only";
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from "@google/genai";
import { normalizeBox } from "./box";
import { TEXT_KINDS, type StoryFacts, type StoryText, type TextKind } from "./types";

/**
 * Gemini only extracts facts. It never decides whether something is a violation:
 * that is the job of lib/rules/*.
 */

// Benchmarked 2026-12-05 on the test story (scripts/bench-gemini.mjs): gemini-3.5-flash
// boxes the small tag within ±1/1000 in 3–6 s; gemini-3.8-flash is as accurate but took 80–90 s.
// Override with GEMINI_MODEL.
const DEFAULT_MODEL = "gemini-3.5-flash";

export function getModelName() {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

let client: GoogleGenAI | null = null;
function getClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new MissingApiKeyError();
  client ??= new GoogleGenAI({ apiKey });
  return client;
}

export class MissingApiKeyError extends Error {
  constructor() {
    super("GEMINI_API_KEY tanımlı değil. .env.local dosyasına ekleyin.");
  }
}

const STORY_PROMPT = `You are a precise OCR and layout extraction tool. You do not judge or interpret.

Return EVERY legible piece of text in this image, including very small, faint, low-contrast or partially hidden text, stickers and text near the edges.

Rules:
- One item per text line. Hashtags (#...) and mentions (@...) are ALWAYS separate items, even when they sit on the same line as other text.
- "content": the text exactly as written, preserving Turkish characters (ç, ğ, ı, İ, ö, ş, ü) and the original case. Do not translate or correct.
- "box_2d": a TIGHT box around the glyphs only, as [ymin, xmin, ymax, xmax], each an integer normalized to 0-1000 relative to the full image.
- "kind": "hashtag" if it starts with #, "mention" if it starts with @, "disclosure" if it is a standalone advertising label word such as "Reklam" or "Tanıtım" without #, otherwise "other".
- "brands_visible": brand or company names that are visibly written or shown as a logo. Empty array if none.
- Do not invent text. If nothing is legible, return an empty "texts" array.`;

const storySchema: Schema = {
  type: Type.OBJECT,
  properties: {
    texts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          content: { type: Type.STRING },
          box_2d: {
            type: Type.ARRAY,
            items: { type: Type.INTEGER },
            minItems: "4",
            maxItems: "4",
          },
          kind: { type: Type.STRING, enum: [...TEXT_KINDS] },
        },
        required: ["content", "box_2d", "kind"],
        propertyOrdering: ["content", "box_2d", "kind"],
      },
    },
    brands_visible: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["texts", "brands_visible"],
  propertyOrdering: ["texts", "brands_visible"],
};

/** Validates and cleans the raw model output so the rule engine can trust its shape. */
export function parseStoryFacts(raw: unknown): StoryFacts {
  const obj = (raw ?? {}) as { texts?: unknown; brands_visible?: unknown };
  const texts: StoryText[] = [];
  if (Array.isArray(obj.texts)) {
    for (const t of obj.texts as Array<Record<string, unknown>>) {
      const content = typeof t?.content === "string" ? t.content.trim() : "";
      const box = normalizeBox(t?.box_2d);
      if (!content || !box) continue;
      const kind = TEXT_KINDS.includes(t.kind as TextKind) ? (t.kind as TextKind) : "other";
      texts.push({ content, box_2d: box, kind });
    }
  }
  const brands_visible = Array.isArray(obj.brands_visible)
    ? obj.brands_visible.filter((b): b is string => typeof b === "string" && b.trim() !== "")
    : [];
  return { texts, brands_visible };
}

export async function extractStoryFacts(image: { base64: string; mimeType: string }) {
  const model = getModelName();
  const response = await getClient().models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [{ inlineData: { data: image.base64, mimeType: image.mimeType } }, { text: STORY_PROMPT }],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: storySchema,
      // Extraction needs little reasoning; LOW roughly halves latency with the same boxes.
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      // No temperature override: newer Gemini models are tuned for the default and
      // can loop at low temperatures, which would truncate the JSON.
    },
  });

  const text = response.text;
  if (!text) throw new Error("Gemini boş yanıt döndürdü.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Gemini yanıtı JSON olarak okunamadı.");
  }
  return { facts: parseStoryFacts(raw), model };
}
