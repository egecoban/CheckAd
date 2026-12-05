import type { Annotation } from "@/components/AnnotatedImage";
import { getRule } from "./rules/config";
import type { summarize } from "./rules/engine";
import { boxKey } from "./pixel";
import type { Box2D, RuleStatus, Violation } from "./types";

/** How a story result is shown: box labels on the image and the verdict wording. */

function boxLabel(ruleId: string, status: RuleStatus) {
  const rule = getRule(ruleId);
  return (status !== "na" && rule.boxLabels?.[status]) || rule.short;
}

const TONE = { fail: "fail", warn: "warn", pass: "pass", na: "neutral" } as const;

/**
 * Every box a finding points at: its own, plus one per quote (a CLM_* row lists all quotes of its
 * category, e.g. two "kesin sonuç" sentences, and each gets a box on the image). Unique, in order.
 */
export function violationBoxes(v: Violation): Box2D[] {
  if (v.status === "na") return [];
  const boxes = [v.box_2d, ...(v.quotes ?? []).map((q) => q.box_2d)].filter((b): b is Box2D => !!b);
  const seen = new Set<string>();
  return boxes.filter((b) => !seen.has(boxKey(b)) && !!seen.add(boxKey(b)));
}

/**
 * One box per text item: several rules often point at the same disclosure. The worst status sets
 * the color; the labels of all rules at that status are joined (max two). Expects worst-first order.
 */
export function groupAnnotations(sorted: Violation[]): Annotation[] {
  const groups = new Map<string, { box: Box2D; items: Violation[] }>();
  for (const v of sorted) {
    for (const box of violationBoxes(v)) {
      const key = boxKey(box);
      const g = groups.get(key) ?? { box, items: [] };
      g.items.push(v);
      groups.set(key, g);
    }
  }
  return [...groups].map(([key, { box, items }]) => {
    const worst = items[0].status;
    const labels = [
      ...new Set(items.filter((v) => v.status === worst).map((v) => boxLabel(v.ruleId, v.status))),
    ];
    return {
      id: key,
      box_2d: box,
      label: (worst === "pass" ? labels.slice(0, 1) : labels.slice(0, 2)).join(" · "),
      tone: TONE[worst],
    };
  });
}

/** Verdict wording shared by the results header, the before/after switch and the report. */
export function verdict(summary: ReturnType<typeof summarize>) {
  const { count } = summary;
  const tone = count.fail ? "fail" : count.warn ? "warn" : "pass";
  const title = count.fail ? "Yayına hazır değil" : count.warn ? "Yayından önce gözden geçirin" : "Yayına hazır";
  const short = count.fail ? `${count.fail} ihlal` : count.warn ? `${count.warn} riskli` : "Yayına hazır";
  return { tone, title, short } as const;
}
