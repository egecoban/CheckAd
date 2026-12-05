import { ArrowUpRight, Gavel } from "lucide-react";
import type { Precedent } from "@/lib/precedents";

const dateFmt = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC", // dates are calendar days ("2026-10-08"), parsed as UTC midnight
});

function sourceName(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Kaynak";
  }
}

/** A real Reklam Kurulu decision that matches the failing rules. */
export function PrecedentCard({ precedent }: { precedent: Precedent }) {
  return (
    <article className="rounded-3xl bg-card p-5 shadow-card ring-1 ring-brand-100/70">
      <div className="flex items-start gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-brand-600 text-white shadow-[0_8px_18px_-8px_rgb(102_52_220/0.7)]">
          <Gavel className="size-5" strokeWidth={2.2} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="text-[15px] font-bold text-ink">
            Reklam Kurulu, {precedent.meeting}. toplantı
          </h3>
          <p className="text-[13px] text-ink-soft">
            Emsal karar · {dateFmt.format(new Date(precedent.date))}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-fail-surface px-2.5 py-1 text-xs font-bold text-fail">
          {precedent.sanction}
        </span>
      </div>
      <p className="mt-3.5 leading-relaxed text-ink">{precedent.summary}</p>
      <div className="mt-3.5 flex flex-wrap gap-2">
        {precedent.sources.map((src) => (
          <a
            key={src}
            href={src}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1.5 text-[13px] font-semibold text-brand-700 transition-colors hover:bg-brand-100"
          >
            {sourceName(src)}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        ))}
      </div>
    </article>
  );
}

/**
 * One line under a failing verdict: what the Reklam Kurulu decided in a matching case. The sanction text
 * comes only from data/precedents.json (RK374's is "Durdurma", no fine), never written here.
 */
export function SanctionNote({ precedents }: { precedents: Precedent[] }) {
  if (precedents.length === 0) return null;
  return (
    <span className="mt-2 flex flex-col gap-1">
      {precedents.map((p) => (
        <span key={p.id} className="flex items-start gap-1.5 text-[13px] text-ink">
          <Gavel className="mt-0.5 size-3.5 shrink-0 text-fail" strokeWidth={2.4} aria-hidden />
          <span>
            Benzer paylaşımlar için Reklam Kurulu kararı:{" "}
            <strong className="font-bold">{p.sanction}</strong> ({p.meeting}. toplantı,{" "}
            {dateFmt.format(new Date(p.date))})
          </span>
        </span>
      ))}
    </span>
  );
}
