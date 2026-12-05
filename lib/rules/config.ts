import rulesData from "@/data/rules.json";

export type RuleDef = {
  id: string;
  package: string;
  /** The campaign agent can fix it itself (label on the image, disclosure at the start of the caption). */
  agentFixable: boolean;
  title: string;
  /** Short label for chips on the image. */
  short: string;
  /** One plain-language sentence explaining the rule. */
  summary: string;
  /** Label for the box on the image, per status (falls back to `short`). */
  boxLabels?: Partial<Record<"fail" | "warn" | "pass", string>>;
  article: string;
  interpretation: boolean;
  precedentIds: string[];
  params: Record<string, unknown>;
  messages: Record<string, string>;
};

const RULES = new Map<string, RuleDef>((rulesData.rules as unknown as RuleDef[]).map((r) => [r.id, r]));

export function getRule(id: string): RuleDef {
  const rule = RULES.get(id);
  if (!rule) throw new Error(`Unknown rule: ${id}`);
  return rule;
}

/** Fills "{name}" placeholders. Unknown placeholders are left as-is so gaps are visible. */
export function fillTemplate(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in params ? String(params[key]) : whole));
}
