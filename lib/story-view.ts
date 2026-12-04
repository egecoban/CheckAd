import type { Annotation } from "@/components/AnnotatedImage";
import { getRule } from "./rules/config";
import type { summarize } from "./rules/engine";
import { boxKey } from "./pixel";
import type { RuleStatus, Violation } from "./types";

/** How a story result is shown: box labels on the image and the verdict wording. */

function boxLabel(ruleId: string, status: RuleStatus) {
  const rule = getRule(ruleId);
  return (status !== "na" && rule.boxLabels?.[status]) || rule.short;
}

const TONE = { fail: "fail", warn: "warn", pass: "pass", na: "neutral" } as const;

/**
 * One box per text item: several rules often point at the same disclosure. The worst status sets
 * the color; the labels of all rules at that status are joined (max two). Expects worst-first order.
 */
export function groupAnnotations(sorted: Violation[]): Annotation[] {
  const groups = new Map<string, Violation[]>();
  for (const v of sorted) {
    if (!v.box_2d || v.status === "na") continue;
    const key = boxKey(v.box_2d);
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  return [...groups].map(([key, items]) => {
    const worst = items[0].status;
    const labels = [
      ...new Set(items.filter((v) => v.status === worst).map((v) => boxLabel(v.ruleId, v.status))),
    ];
    return {
      id: key,
      box_2d: items[0].box_2d!,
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
