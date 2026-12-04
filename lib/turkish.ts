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
};

const TOKEN_RE = /[#@]?[\p{L}\p{N}_]+(?:[.'’][\p{L}\p{N}_]+)*/gu;

/** Splits text into words, hashtags and mentions, keeping positions. */
export function tokenize(text: string): Token[] {
  const source = text.normalize("NFC");
  const tokens: Token[] = [];
  for (const m of source.matchAll(TOKEN_RE)) {
    const raw = m[0];
    const prefix = raw[0] === "#" || raw[0] === "@" ? (raw[0] as "#" | "@") : "";
    tokens.push({
      raw,
      word: foldTr(prefix ? raw.slice(1) : raw),
      prefix,
      start: m.index,
      end: m.index + raw.length,
    });
  }
  return tokens;
}

/** "@Lumi.Cosmetics " → "lumi.cosmetics" (as a matching key) */
export function normalizeHandle(handle: string): string {
  return foldTr(handle.trim().replace(/^@+/, ""));
}
