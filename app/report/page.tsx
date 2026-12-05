"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  FileText,
  Printer,
  X,
} from "lucide-react";
import { AnnotatedImage } from "@/components/AnnotatedImage";
import { Logo } from "@/components/Logo";
import { STATUS } from "@/components/ViolationList";
import { Button, buttonVariants } from "@/components/ui/button";
import { precedentsFor } from "@/lib/precedents";
import {
  fixedProblems,
  formatReportDate,
  parseReport,
  reportPrecedentIds,
  type ReportCheck,
  type StoryReport,
} from "@/lib/report";
import { readStoredReport, subscribeReport } from "@/lib/report-store";
import { getRule } from "@/lib/rules/config";
import { STORY_RULE_IDS, summarize } from "@/lib/rules/engine";
import { groupAnnotations, verdict } from "@/lib/story-view";
import { cn } from "@/lib/utils";

const seconds = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
/** m. 23/A rules in a story check; risky claims (CLM_*) are listed separately. */
const DISCLOSURE_RULES = STORY_RULE_IDS.filter(
  (id) => getRule(id).package === "influencer",
).length;
const shortDate = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Kaynak";
  }
}

export default function ReportPage() {
  // The report lives in localStorage (no server state); null on the server and before hydration.
  const raw = useSyncExternalStore(
    subscribeReport,
    readStoredReport,
    () => undefined,
  );
  const report = useMemo(
    () => (raw === undefined ? undefined : parseReport(raw)),
    [raw],
  );

  // The PDF's default file name comes from the page title.
  useEffect(() => {
    document.title = report
      ? `CheckAd uyum raporu ${report.id}`
      : "Uyum raporu · CheckAd";
  }, [report]);

  if (report === undefined) return null;
  if (!report) return <EmptyState />;

  return (
    <main className="flex flex-col items-center gap-5 px-8 pt-8 pb-16 print:p-0">
      <div className="flex w-full max-w-[860px] items-center justify-between gap-4 print:hidden">
        <Link href="/story" className={buttonVariants({ variant: "ghost" })}>
          <ArrowLeft data-icon="inline-start" aria-hidden />
          Story kontrolü
        </Link>
        <Button size="lg" onClick={() => window.print()}>
          <Printer data-icon="inline-start" aria-hidden />
          PDF olarak kaydet
        </Button>
      </div>
      <ReportSheet report={report} />
    </main>
  );
}

function EmptyState() {
  return (
    <main className="flex flex-col items-center px-8 pt-24 pb-16">
      <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl bg-card p-10 text-center shadow-card">
        <span className="grid size-12 place-items-center rounded-full bg-brand-100 text-brand-700">
          <FileText className="size-6" strokeWidth={2.2} aria-hidden />
        </span>
        <h1 className="text-[22px] font-bold text-ink">Henüz rapor yok</h1>
        <p className="text-ink-soft">
          Bir story kontrol edildikten sonra sonuç kartındaki “Uyum raporu” ile
          rapor oluşturulur.
        </p>
        <Link href="/story" className={buttonVariants({ size: "lg" })}>
          Story kontrolüne git
        </Link>
      </div>
    </main>
  );
}

function ReportSheet({ report }: { report: StoryReport }) {
  const after = summarize(report.after.violations);
  const before = report.before ? summarize(report.before.violations) : null;
  const v = verdict(after);
  const problems = fixedProblems(report);
  const precedents = precedentsFor(reportPrecedentIds(report));
  const created = formatReportDate(report.createdAt);
  const handle = report.handle ? `@${report.handle}` : "—";
  const hasInterpretation = report.after.violations.some(
    (x) => x.interpretation && x.status !== "na",
  );

  const { count } = after;
  const counts = [
    count.fail && `${count.fail} ihlal`,
    count.warn && `${count.warn} riskli nokta`,
    count.pass && `${count.pass} uygun`,
    count.na && `${count.na} değerlendirilmedi`,
  ].filter(Boolean);

  return (
    <article
      className={cn(
        "flex w-full max-w-[860px] flex-col gap-8 print:gap-6 rounded-2xl bg-card px-12 py-11 text-ink shadow-raised",
        "print:max-w-none print:rounded-none print:p-0 print:shadow-none",
      )}
    >
      {/* Letterhead */}
      <header className="flex items-start justify-between gap-6 border-b border-brand-100 pb-6">
        <Logo />
        <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-right text-[13px]">
          <dt className="text-ink-soft">Rapor no</dt>
          <dd className="font-mono font-semibold tabular-nums">{report.id}</dd>
          <dt className="text-ink-soft">Oluşturulma</dt>
          <dd className="font-semibold">{created}</dd>
        </dl>
      </header>

      <section className="flex flex-col gap-2">
        <p className="text-[13px] font-semibold tracking-[0.06em] text-brand-600 uppercase">
          Yayın öncesi uyum raporu
        </p>
        <h1 className="text-[30px] leading-tight font-bold tracking-[-0.02em]">
          Instagram story · {report.brandName || handle}
        </h1>
        <p className="max-w-[64ch] text-ink-soft">
          Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği m. 23/A (1
          Ağustos 2026’dan itibaren yürürlükteki hali) kapsamında influencer
          paylaşımı için reklam ibaresi kontrolü ve riskli ifade taraması.
        </p>
      </section>

      {/* Verdict */}
      <section
        className={cn(
          "flex items-start gap-4 rounded-xl px-5 py-4 break-inside-avoid",
          v.tone === "fail"
            ? "bg-fail-surface"
            : v.tone === "warn"
              ? "bg-warn-surface"
              : "bg-pass-surface",
        )}
      >
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-5",
            STATUS[v.tone].dot,
          )}
          aria-hidden
        >
          {v.tone === "fail" ? (
            <X strokeWidth={2.8} />
          ) : v.tone === "warn" ? (
            <AlertTriangle strokeWidth={2.6} />
          ) : (
            <Check strokeWidth={2.8} />
          )}
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="text-[20px] leading-tight font-bold">{v.title}</h2>
          <p className="text-ink-soft">{counts.join(" · ")}</p>
          {before && (
            <p className="text-ink">
              Düzeltme öncesinde{" "}
              {verdict(before).short.toLocaleLowerCase("tr-TR")} vardı; görsele
              CheckAd’in önerdiği ibare etiketi eklenip görsel yeniden okundu.
            </p>
          )}
        </div>
      </section>

      {/* Facts of the check */}
      <dl className="grid grid-cols-3 gap-x-6 gap-y-4 rounded-xl border border-brand-100 px-5 py-4 text-[14px] break-inside-avoid">
        <Fact term="Reklam veren">{report.brandName || "—"}</Fact>
        <Fact term="Instagram hesabı">{handle}</Fact>
        <Fact term="İçerik türü">Instagram story</Fact>
        <Fact term="Görsel okuma">
          <Reading check={report.after} />
        </Fact>
        <Fact term="Kontrol edilen">
          {DISCLOSURE_RULES} madde · m. 23/A, riskli ifadeler
        </Fact>
        <Fact term="Kontrol tarihi">{created}</Fact>
      </dl>

      {/* Images */}
      <section className="flex flex-col gap-4 break-inside-avoid">
        <SectionTitle>Kontrol edilen görsel</SectionTitle>
        <div className="flex flex-wrap justify-center gap-10 rounded-xl bg-brand-50 px-6 py-6 print:py-5">
          {report.before && before && (
            <Figure
              check={report.before}
              caption={`Düzeltme öncesi · ${verdict(before).short}`}
            />
          )}
          <Figure
            check={report.after}
            caption={report.before ? `Düzeltme sonrası · ${v.short}` : v.short}
          />
        </div>
        <p className="text-[13px] text-ink-soft">
          Kutular, ilgili maddelerin görselde ölçüldüğü yazıları gösterir.
          Kırmızı: ihlal, sarı: riskli, yeşil: uygun.
        </p>
      </section>

      {/* Rule by rule */}
      <section className="flex flex-col gap-3">
        <SectionTitle>
          Madde madde sonuç{report.before ? " (düzeltme sonrası)" : ""}
        </SectionTitle>
        <RuleTable violations={after.sorted} />
        {hasInterpretation && (
          <p className="text-[13px] text-ink-soft">
            * Yönetmelik bu madde için sayısal bir eşik vermez; kullanılan eşik
            CheckAd’in yorumudur ve ayarlanabilir.
          </p>
        )}
      </section>

      {problems.length > 0 && (
        <section className="flex flex-col gap-3">
          <SectionTitle>Düzeltme öncesi tespit edilenler</SectionTitle>
          <ul className="flex flex-col divide-y divide-brand-100 rounded-xl border border-brand-100">
            {problems.map((p) => (
              <li
                key={p.ruleId}
                className="flex gap-3 px-4 py-3 break-inside-avoid"
              >
                <StatusBadge status={p.status} />
                <div className="flex flex-col gap-0.5">
                  <p className="font-semibold">{p.title}</p>
                  <p className="text-[14px] leading-relaxed text-ink-soft">
                    {p.message}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {report.after.caption.trim() && (
        <section className="flex flex-col gap-3 break-inside-avoid">
          <SectionTitle>
            Açıklama metni{report.before ? " (düzeltme sonrası)" : ""}
          </SectionTitle>
          <blockquote className="rounded-xl border-l-4 border-brand-300 bg-brand-50 px-5 py-4 whitespace-pre-line">
            {report.after.caption}
          </blockquote>
        </section>
      )}

      {precedents.length > 0 && (
        <section className="flex flex-col gap-3">
          <SectionTitle>İlgili Reklam Kurulu kararları</SectionTitle>
          <div className="flex flex-col gap-3">
            {precedents.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-brand-100 px-5 py-4 break-inside-avoid"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="font-bold">
                    Reklam Kurulu, {p.meeting}. toplantı{" "}
                    <span className="font-normal text-ink-soft">
                      · {shortDate.format(new Date(p.date))}
                    </span>
                  </p>
                  <span className="rounded-full bg-fail-surface px-2.5 py-0.5 text-xs font-bold text-fail">
                    {p.sanction}
                  </span>
                </div>
                <p className="mt-2 text-[14px] leading-relaxed">{p.summary}</p>
                <p className="mt-2 flex flex-wrap gap-x-3 text-[13px] text-ink-soft">
                  Kaynak:
                  {p.sources.map((s) => (
                    <a
                      key={s}
                      href={s}
                      target="_blank"
                      rel="noreferrer"
                      className="text-brand-700 underline"
                    >
                      {hostname(s)}
                    </a>
                  ))}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3 break-inside-avoid">
        <SectionTitle>Yöntem ve sınırlar</SectionTitle>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-relaxed text-ink-soft marker:text-brand-300">
          <li>
            Görseldeki yazılar ve konumları yapay zekâ (Google Gemini) ile
            okunur. Yapay zekâ karar vermez; her madde CheckAd’in kural motoru
            tarafından, yazılı kurallara göre değerlendirilir.
          </li>
          <li>
            Kontrast ve yazı büyüklüğü, görselin pikselleri üzerinden tarayıcıda
            ölçülür.
          </li>
          <li>
            Instagram arayüzünün kapladığı alanlar yaklaşık değerlerdir; farklı
            cihazlarda birkaç piksel değişebilir.
          </li>
          <li>
            Bu rapor yayın öncesi bir ön kontroldür, hukuki görüş değildir.
          </li>
        </ul>
      </section>

      <footer className="flex justify-between gap-4 border-t border-brand-100 pt-4 text-[12px] text-ink-soft print:break-before-avoid">
        <span>CheckAd · Yayın öncesi reklam mevzuatı kontrolü</span>
        <span className="tabular-nums">
          {report.id} · {created}
        </span>
      </footer>
    </article>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[17px] font-bold tracking-[-0.01em] break-after-avoid">{children}</h2>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[13px] text-ink-soft">{term}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

function Reading({ check }: { check: ReportCheck }) {
  if (check.reading.kind === "demo") return <>Demo modu · kayıtlı sonuç</>;
  return (
    <>
      {check.reading.model} · {seconds.format(check.reading.ms / 1000)} sn
    </>
  );
}

function Figure({ check, caption }: { check: ReportCheck; caption: string }) {
  // On a small printed image, chips only for problems; passing boxes keep just their outline.
  const annotations = groupAnnotations(summarize(check.violations).sorted).map(
    (a) => (a.tone === "pass" ? { ...a, label: undefined } : a),
  );
  return (
    <figure className="flex flex-col items-center gap-3">
      <AnnotatedImage
        src={check.image}
        alt={caption}
        annotations={annotations}
        obstacles={check.texts}
        legend
        className="overflow-visible rounded-lg ring-1 ring-brand-200"
        // One width on screen and in print: chip spots are measured on screen.
        imgClassName="w-[175px] rounded-lg"
      />
      <figcaption className="text-[14px] font-semibold">{caption}</figcaption>
    </figure>
  );
}

function StatusBadge({ status }: { status: keyof typeof STATUS }) {
  const s = STATUS[status];
  return (
    <span
      className={cn(
        "h-fit shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
        s.badge,
      )}
    >
      {s.label}
    </span>
  );
}

function RuleTable({ violations }: { violations: ReportCheck["violations"] }) {
  return (
    <table className="w-full border-collapse overflow-hidden rounded-xl text-left text-[14px] ring-1 ring-brand-100">
      <thead className="bg-brand-50 text-[13px] text-ink-soft">
        <tr>
          <th scope="col" className="w-[34%] px-4 py-2.5 font-semibold">
            Madde
          </th>
          <th scope="col" className="w-[14%] px-4 py-2.5 font-semibold">
            Sonuç
          </th>
          <th scope="col" className="px-4 py-2.5 font-semibold">
            Açıklama
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-brand-100">
        {violations.map((v) => (
          <tr key={v.ruleId} className="break-inside-avoid align-top">
            <td className="px-4 py-3">
              <p className="font-semibold leading-snug">
                {v.title}
                {v.interpretation && v.status !== "na" && (
                  <span className="text-ink-soft"> *</span>
                )}
              </p>
              <p className="mt-0.5 text-[13px] text-ink-soft">{v.article}</p>
            </td>
            <td className="px-4 py-3">
              <StatusBadge status={v.status} />
            </td>
            <td className="px-4 py-3 leading-relaxed text-ink-soft">
              {v.message}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
