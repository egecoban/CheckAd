/** Turkish-aware text helpers. Every text comparison in the rules goes through these. */

/** Lowercase with Turkish rules (I→ı, İ→i) and Unicode NFC so composed/decomposed forms match. */
export function normalizeTr(s: string): string {
  return s.normalize("NFC").toLocaleLowerCase("tr-TR");
}

/**
 * Matching key: Turkish lowercase, then dotless ı folded to i. Needed because foreign brand
 * names in capitals ("LUMI COSMETICS") lowercase to "lumı cosmetıcs" under Turkish rules.
 * Same length as the input after NFC, so indexes stay valid.
 */
export function foldTr(s: string): string {
  return normalizeTr(s).replace(/ı/g, "i");
}

export type Token = {
  /** Original text of the token, e.g. "#İşbirliği". */
  raw: string;
  /** Matching key (foldTr) without the leading # or @, e.g. "işbirliği". */
  word: string;
  /** "#", "@" or "" */
  prefix: "#" | "@" | "";
  /** Start index in the source string. */
  start: number;
  /** End index (exclusive) in the source string. */
  end: number;
  /** Raw text between the previous token (or the start) and this one: spaces, punctuation, line breaks. */
  gap: string;
};

const TOKEN_RE = /[#@]?[\p{L}\p{N}_]+(?:[.'’][\p{L}\p{N}_]+)*/gu;

/** Splits text into words, hashtags and mentions, keeping positions. */
export function tokenize(text: string): Token[] {
  const source = text.normalize("NFC");
  const tokens: Token[] = [];
  let last = 0;
  for (const m of source.matchAll(TOKEN_RE)) {
    const raw = m[0];
    const prefix = raw[0] === "#" || raw[0] === "@" ? (raw[0] as "#" | "@") : "";
    tokens.push({
      raw,
      word: foldTr(prefix ? raw.slice(1) : raw),
      prefix,
      start: m.index,
      end: m.index + raw.length,
      gap: source.slice(last, m.index),
    });
    last = m.index + raw.length;
  }
  return tokens;
}

/** "@Lumi.Cosmetics " → "lumi.cosmetics" (as a matching key) */
export function normalizeHandle(handle: string): string {
  return foldTr(handle.trim().replace(/^@+/, ""));
}

// Locative suffix of the LAST word of a number as read aloud (14 → "on dört" → "te").
const UNIT_LOC = ["da", "de", "de", "te", "te", "te", "da", "de", "de", "da"]; // sıfır, bir … dokuz
const TEN_LOC = ["", "da", "de", "da", "ta", "de"]; // on, yirmi, otuz, kırk, elli

/**
 * Locative suffix for a whole number 0–59 by Turkish vowel harmony and consonant assimilation:
 * 7 → "de" (yedi'de), 14 → "te" (dört'te), 30 → "da" (otuz'da), 40 → "ta" (kırk'ta).
 */
export function numberLocative(n: number): "da" | "de" | "ta" | "te" {
  const v = Math.abs(Math.floor(n)) % 60;
  const loc = v % 10 !== 0 || v === 0 ? UNIT_LOC[v % 10] : TEN_LOC[v / 10];
  return loc as "da" | "de" | "ta" | "te";
}
