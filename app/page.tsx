import Link from "next/link";
import { ArrowRight, Check, Gavel, X } from "lucide-react";
import { AnnotatedImage } from "@/components/AnnotatedImage";
import { buttonVariants } from "@/components/ui/button";
import { precedentsFor } from "@/lib/precedents";
import { getRule } from "@/lib/rules/config";
import { STORY_RULE_IDS } from "@/lib/rules/engine";
import { cn } from "@/lib/utils";

// Box of the tiny "#işbirliği" tag in the sample story (public/demo/story-test.png).
const SAMPLE_TAG_BOX: [number, number, number, number] = [886, 826, 911, 966];

const [precedent] = precedentsFor(["RK374_INFLUENCER"]);
const precedentDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" }).format(
  new Date(precedent.date),
);

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-[1180px] flex-col gap-16 px-10 pt-14 pb-20">
      <section className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-12 xl:gap-16">
        <div className="flex max-w-[560px] flex-col gap-6">
          <h1 className="text-[46px] leading-[1.08] font-bold tracking-[-0.035em] text-ink">
            Influencer paylaşımını yayından önce kontrol edin.
          </h1>
          <p className="text-[18px] leading-relaxed text-ink-soft">
            1 Ağustos 2026&apos;dan beri influencer reklamlarında “Reklam” ya da “Tanıtım” ibaresi ve reklam verenin adı
            zorunlu. CheckAd story görselini okur, eksiği görselin üstünde işaretler ve dayanağı olan maddeyi gösterir.
          </p>
          <div className="flex items-center gap-4">
            <Link href="/story" className={cn(buttonVariants({ size: "lg" }), "px-6")}>
              Story kontrolüne başla
              <ArrowRight data-icon="inline-end" aria-hidden />
            </Link>
            <span className="text-ink-soft">Reels kontrolü yakında</span>
          </div>
        </div>

        <ProductShot />
      </section>

      <section aria-labelledby="checks-title" className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <h2 id="checks-title" className="text-[24px] font-bold tracking-[-0.02em] text-ink">
            Neye bakıyoruz
          </h2>
          <p className="max-w-[68ch] text-ink-soft">
            Kurallar Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği m. 23/A&apos;ya dayanır. Görseldeki yazıları
            yapay zekâ okur; ihlal kararını her zaman kural motoru verir.
          </p>
        </div>
        <ol className="grid grid-cols-2 overflow-hidden rounded-2xl bg-card shadow-card">
          {STORY_RULE_IDS.map((id, i) => {
            const rule = getRule(id);
            return (
              <li
                key={id}
                className={cn(
                  "flex flex-col gap-1.5 p-6",
                  i % 2 === 1 && "border-l border-blue-100",
                  i >= 2 && "border-t border-blue-100",
                )}
              >
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="text-[16px] font-bold text-ink">{rule.title}</h3>
                  <span className="shrink-0 text-[13px] text-ink-soft tabular-nums">{rule.article}</span>
                </div>
                <p className="leading-relaxed text-ink-soft">{rule.summary}</p>
              </li>
            );
          })}
        </ol>
      </section>

      <section
        aria-labelledby="why-title"
        className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-6 rounded-2xl bg-blue-100/70 p-7"
      >
        <span className="grid size-12 place-items-center rounded-full bg-card text-blue-700">
          <Gavel className="size-6" strokeWidth={2.1} aria-hidden />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2 id="why-title" className="text-[18px] font-bold text-ink">
            Reklam Kurulu {precedent.meeting}. toplantı · {precedentDate}
          </h2>
          <p className="max-w-[78ch] leading-relaxed text-ink">{precedent.summary}</p>
          <p className="font-semibold text-blue-900">Karar: {precedent.sanction}</p>
        </div>
      </section>
    </main>
  );
}

/** Static product shot built from the real components and the sample story. */
function ProductShot() {
  return (
    <div className="relative [--fh:480px] xl:mr-16 xl:[--fh:520px]" aria-hidden>
      <div className="h-[var(--fh)] w-[calc(var(--fh)*9/16)] rounded-[34px] bg-ink p-2.5 shadow-raised">
        <div className="relative grid size-full place-items-center overflow-hidden rounded-[26px] bg-[#0c1620]">
          <AnnotatedImage
            src="/demo/story-test.png"
            alt=""
            imgClassName="max-h-[calc(var(--fh)-20px)]"
            annotations={[{ id: "INF_001", box_2d: SAMPLE_TAG_BOX, label: "İbare sayılmaz", tone: "fail" }]}
          />
          <div className="absolute inset-x-3 top-2.5 flex gap-1">
            <span className="h-[3px] flex-1 rounded-full bg-white/90" />
            <span className="h-[3px] flex-1 rounded-full bg-white/40" />
            <span className="h-[3px] flex-1 rounded-full bg-white/40" />
          </div>
        </div>
      </div>

      <div className="absolute bottom-20 -left-10 w-[280px] xl:-left-44 xl:w-[300px] overflow-hidden rounded-2xl bg-card shadow-raised">
        <div className="flex items-center gap-3 bg-fail-surface px-4 py-3.5">
          <span className="grid size-8 place-items-center rounded-full bg-fail-mark text-white">
            <X className="size-4" strokeWidth={2.8} />
          </span>
          <div>
            <p className="font-bold leading-tight text-ink">Yayına hazır değil</p>
            <p className="text-[13px] text-ink-soft">2 ihlal</p>
          </div>
        </div>
        <ul className="divide-y divide-blue-100 text-[14px]">
          <ShotRow text="“Reklam” veya “Tanıtım” ibaresi" />
          <ShotRow text="Reklam verenin adı" />
        </ul>
      </div>
    </div>
  );
}

function ShotRow({ ok = false, text }: { ok?: boolean; text: string }) {
  return (
    <li className="flex items-center gap-2.5 px-4 py-2.5">
      <span
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-full text-white",
          ok ? "bg-pass-mark" : "bg-fail-mark",
        )}
      >
        {ok ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
      </span>
      <span className="font-semibold text-ink">{text}</span>
    </li>
  );
}
