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
