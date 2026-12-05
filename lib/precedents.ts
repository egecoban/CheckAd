import data from "@/data/precedents.json";

export type Precedent = {
  id: string;
  ruleIds: string[];
  meeting: string;
  date: string;
  summary: string;
  sanction: string;
  sources: string[];
};

const PRECEDENTS = data as Precedent[];

/** Precedents referenced by the given ids, in data order, without duplicates. */
export function precedentsFor(ids: Iterable<string>): Precedent[] {
  const wanted = new Set(ids);
  return PRECEDENTS.filter((p) => wanted.has(p.id));
}

/** Precedents of the failing violations only (the sanction line is shown for violations, not warnings). */
export function failPrecedents(violations: { status: string; precedentIds: string[] }[]): Precedent[] {
  return precedentsFor(violations.filter((v) => v.status === "fail").flatMap((v) => v.precedentIds));
}
