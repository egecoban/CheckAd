import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  Contrast,
  FileUp,
  Gavel,
  ListOrdered,
  type LucideIcon,
  Megaphone,
  PanelBottom,
  ScanSearch,
  Tag,
  TextQuote,
  X,
} from "lucide-react";
import { AnnotatedImage } from "@/components/AnnotatedImage";
import { InstagramStoryChrome } from "@/components/InstagramStoryChrome";
import { IPhoneFrame } from "@/components/IPhoneFrame";
import { buttonVariants } from "@/components/ui/button";
import { precedentsFor } from "@/lib/precedents";
import { getRule } from "@/lib/rules/config";
import { STORY_RULE_IDS } from "@/lib/rules/engine";
import { cn } from "@/lib/utils";

// Box of the "#İŞBİRLİĞİ" tag in the homepage story (public/demo/home-story.jpg), measured from its pixels.
const SAMPLE_TAG_BOX: [number, number, number, number] = [869, 556, 947, 978];

const [precedent] = precedentsFor(["RK374_INFLUENCER"]);
const precedentDate = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
}).format(new Date(precedent.date));
// The decision's headline: the first sentence of the summary in data/precedents.json.
const precedentHeadline = precedent.summary.split(/(?<=\.)\s/)[0];

/** Each rule gets an icon on a solid tile from the Meta color family (white icon ≥ 4.5:1). */
const RULE_LOOK: Record<string, { icon: LucideIcon; tile: string }> = {
  INF_001: { icon: Megaphone, tile: "bg-[#6634dc]" },
  INF_002: { icon: BadgeCheck, tile: "bg-[#0058c7]" },
  INF_003: { icon: ListOrdered, tile: "bg-[#4338ca]" },
  INF_004: { icon: Contrast, tile: "bg-[#0f766e]" },
  INF_005: { icon: PanelBottom, tile: "bg-[#c2410c]" },
  INF_006: { icon: TextQuote, tile: "bg-[#be185d]" },
};

const STEPS: { icon: LucideIcon; title: string; text: string; tile: string }[] =
  [
    {
      icon: FileUp,
      title: "Yükleyin",
      text: "Story görselini bırakın, reklam verenin adını yazın.",
      tile: "bg-[#0058c7]",
    },
    {
      icon: ScanSearch,
      title: "Kontrol edin",
      text: "Yapay zekâ yazıları okur; kararı yönetmeliğe dayalı kurallar verir.",
      tile: "bg-[#6634dc]",
    },
    {
      icon: Tag,
      title: "Düzeltin",
      text: "Eksik etiketi tek tıkla ekleyin, uyum raporunu PDF olarak alın.",
      tile: "bg-[#be185d]",
    },
  ];

const delay = (ms: number) => ({ animationDelay: `${ms}ms` });

export default function Home() {
  return (
    <main className="relative isolate overflow-hidden">
      {/* Brand glow behind the hero: the Meta gradient, blurred and slowly drifting. */}
      <div
        className="pointer-events-none absolute -top-40 right-[-10%] -z-10 h-[720px] w-[760px]"
        aria-hidden
      >
        <div className="absolute inset-0 animate-drift rounded-full bg-meta opacity-25 blur-[120px]" />
      </div>

      <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-24 px-10 pt-16 pb-20 max-md:gap-14 max-md:px-5 max-md:pt-8 max-md:pb-12">
        {/* Hero */}
        <section className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-12 xl:gap-20 max-md:grid-cols-1 max-md:justify-items-center max-md:gap-10">
          <div className="flex max-w-[540px] flex-col gap-7">
            <h1
              className="animate-rise text-[54px] leading-[1.04] font-bold tracking-[-0.04em] text-ink max-md:text-[38px]"
              style={delay(0)}
            >
              Reklamınızı yayından önce kontrol edin.
            </h1>
            <p
              className="animate-rise text-[19px] leading-relaxed text-ink-soft max-md:text-[17px]"
              style={delay(90)}
            >
              CheckAd eksik “Reklam” ibaresini ve reklam verenin adını bulur,
              görselin üstünde gösterir, tek tıkla düzeltir.
            </p>
            <div
              className="flex animate-rise flex-wrap items-center gap-3"
              style={delay(180)}
            >
              <Link
                href="/story"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "h-12 rounded-full px-7 text-[16px]",
                )}
              >
                Story’yi kontrol et
                <ArrowRight
                  data-icon="inline-end"
                  className="transition-transform duration-300 group-hover/button:translate-x-0.5"
                  aria-hidden
                />
              </Link>
              <a
                href="#nasil"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "lg" }),
                  "h-12 rounded-full px-5 text-brand-700",
                )}
              >
                Nasıl çalışır?
              </a>
            </div>
            <ul
              className="flex animate-rise flex-wrap gap-x-5 gap-y-2 text-[14px] text-ink-soft"
              style={delay(270)}
            >
              {[
                "Yönetmelik m. 23/A",
                "Reklam Kurulu emsalleri",
                "PDF uyum raporu",
              ].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <span className="grid size-4 place-items-center rounded-full bg-brand-100 text-brand-700">
                    <Check className="size-2.5" strokeWidth={3.5} aria-hidden />
                  </span>
                  {t}
                </li>
              ))}
            </ul>
          </div>

          <ProductShot />
        </section>

        {/* How it works */}
        <section
          id="nasil"
          aria-labelledby="steps-title"
          className="flex scroll-mt-10 flex-col gap-8"
        >
          <SectionHead id="steps-title" title="Üç adımda yayına hazır">
            Kontrol birkaç saniye sürer.
          </SectionHead>
          <ol className="relative grid grid-cols-3 gap-5 max-md:grid-cols-1">
            {/* Connector in the gradient's own order: blue → violet → pink. */}
            <span
              className="absolute top-[52px] right-[16%] left-[16%] -z-10 h-0.5 bg-meta opacity-40 max-md:hidden"
              aria-hidden
            />
            {STEPS.map((s) => (
              <li
                key={s.title}
                className="group flex flex-col items-center gap-3 rounded-3xl bg-card px-6 pt-7 pb-8 text-center shadow-card ring-1 ring-brand-100/70 transition-[translate,box-shadow] duration-500 ease-out-expo hover:-translate-y-1 hover:shadow-lift"
              >
                <Tile icon={s.icon} tile={s.tile} size="lg" />
                <h3 className="mt-1 text-[18px] font-bold tracking-[-0.01em] text-ink">
                  {s.title}
                </h3>
                <p className="max-w-[30ch] leading-relaxed text-ink-soft">
                  {s.text}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* Rules */}
        <section aria-labelledby="rules-title" className="flex flex-col gap-8">
          <SectionHead id="rules-title" title="Altı kural, tek kontrol">
            Her madde Ticari Reklam Yönetmeliği m. 23/A’ya dayanır.
          </SectionHead>
          <ul className="grid grid-cols-3 gap-5 max-md:grid-cols-1 md:max-lg:grid-cols-2">
            {STORY_RULE_IDS.filter(
              (id) => getRule(id).package === "influencer",
            ).map((id) => {
              const rule = getRule(id);
              const look = RULE_LOOK[id];
              return (
                <li
                  key={id}
                  className="group relative flex flex-col gap-3 overflow-hidden rounded-3xl bg-card p-6 shadow-card ring-1 ring-brand-100/70 transition-[translate,box-shadow] duration-500 ease-out-expo hover:-translate-y-1 hover:shadow-lift"
                >
                  <div className="flex items-start justify-between gap-3">
                    <Tile icon={look.icon} tile={look.tile} />
                    <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[12px] font-semibold text-brand-700 tabular-nums">
                      {rule.article.replace("Yön. ", "")}
                    </span>
                  </div>
                  <h3 className="mt-1 text-[17px] font-bold tracking-[-0.01em] text-ink">
                    {rule.short}
                  </h3>
                  <p className="leading-relaxed text-ink-soft">
                    {rule.summary}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Why it matters */}
        <section
          aria-labelledby="why-title"
          className="relative isolate flex items-center gap-10 overflow-hidden rounded-[32px] bg-[#1d1238] px-12 py-11 text-white shadow-raised max-md:flex-col max-md:items-start max-md:gap-5 max-md:rounded-3xl max-md:px-6 max-md:py-8"
        >
          <div
            className="pointer-events-none absolute -right-24 -bottom-40 -z-10 h-[420px] w-[520px]"
            aria-hidden
          >
            <div className="absolute inset-0 animate-drift rounded-full bg-meta opacity-50 blur-[90px]" />
          </div>
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15">
            <Gavel className="size-7" strokeWidth={2} aria-hidden />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="text-[14px] font-semibold text-brand-200">
              Reklam Kurulu · {precedent.meeting}. toplantı · {precedentDate}
            </p>
            <h2
              id="why-title"
              className="max-w-[30ch] text-[28px] leading-tight font-bold tracking-[-0.02em] max-md:text-[23px]"
            >
              {precedentHeadline}
            </h2>
            <p className="text-[15px] text-white/75">
              Karar: {precedent.sanction}
            </p>
          </div>
          <Link
            href="/story"
            className={cn(
              buttonVariants({ size: "lg" }),
              "h-12 shrink-0 rounded-full bg-white px-6 text-[16px] text-brand-800 shadow-none hover:bg-brand-50 hover:shadow-none",
            )}
          >
            Paylaşımı kontrol et
            <ArrowRight data-icon="inline-end" aria-hidden />
          </Link>
        </section>
      </div>
    </main>
  );
}

function SectionHead({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h2
        id={id}
        className="text-[32px] leading-tight font-bold tracking-[-0.03em] text-ink max-md:text-[26px]"
      >
        {title}
      </h2>
      <p className="text-[17px] text-ink-soft">{children}</p>
    </div>
  );
}

function Tile({
  icon: Icon,
  tile,
  size = "md",
}: {
  icon: LucideIcon;
  tile: string;
  size?: "md" | "lg";
}) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center text-white shadow-[0_8px_18px_-8px_rgb(38_17_89/0.55)] transition-transform duration-500 ease-out-expo group-hover:scale-110 group-hover:-rotate-3",
        size === "lg" ? "size-14 rounded-2xl" : "size-11 rounded-[14px]",
        tile,
      )}
    >
      <Icon
        className={size === "lg" ? "size-6" : "size-5"}
        strokeWidth={2.2}
        aria-hidden
      />
    </span>
  );
}

/** Static product shot built from the real components and the sample story; assembles on load. */
function ProductShot() {
  return (
    <div className="relative [--fh:540px] xl:mr-14 xl:[--fh:580px] max-md:[--fh:470px]" aria-hidden>
      <div className="animate-rise" style={delay(120)}>
        <IPhoneFrame>
          <AnnotatedImage
            src="/demo/home-story.jpg"
            alt=""
            className="w-full"
            imgClassName="w-full rounded-[calc(var(--fh)*0.012)]"
            annotations={[
              {
                id: "INF_001",
                box_2d: SAMPLE_TAG_BOX,
                label: "İbare sayılmaz",
                tone: "fail",
              },
            ]}
          >
            <InstagramStoryChrome visible />
          </AnnotatedImage>
        </IPhoneFrame>
      </div>

      {/* Result card: what the check finds. */}
      <div
        className="absolute bottom-24 -left-16 w-[280px] animate-rise xl:-left-28 min-[1400px]:-left-48 xl:w-[300px] max-md:bottom-12 max-md:-left-10 max-md:w-[240px] max-md:text-[13px]"
        style={delay(620)}
      >
        <div className="animate-float overflow-hidden rounded-3xl bg-card shadow-raised ring-1 ring-brand-100/70">
          <div className="flex items-center gap-3 bg-fail-surface px-4 py-3.5">
            <span className="grid size-9 place-items-center rounded-full bg-fail-mark text-white">
              <X className="size-4" strokeWidth={2.8} />
            </span>
            <div>
              <p className="leading-tight font-bold text-ink">
                Yayına hazır değil
              </p>
              <p className="text-[13px] text-ink-soft">2 ihlal</p>
            </div>
          </div>
          <ul className="divide-y divide-brand-100 text-[14px]">
            <ShotRow text="“Reklam” veya “Tanıtım” ibaresi" />
            <ShotRow text="Reklam verenin adı" />
          </ul>
        </div>
      </div>

      {/* Fix chip: what one click does. */}
      <div
        className="absolute top-16 -right-10 animate-rise max-md:top-10 max-md:-right-8"
        style={delay(980)}
      >
        <div
          className="flex animate-float items-center gap-2.5 rounded-full bg-card py-2 pr-4 pl-2 shadow-raised ring-1 ring-brand-100/70"
          style={{ animationDelay: "1.4s" }}
        >
          <span className="grid size-8 place-items-center rounded-full bg-pass-mark text-white">
            <Check className="size-4" strokeWidth={3} />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-[14px] font-bold text-ink">
              Tek tıkla düzelt
            </span>
            <span className="text-[12px] text-pass">
              “Reklam · Lumi Cosmetics” eklenir
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

function ShotRow({ text }: { text: string }) {
  return (
    <li className="flex items-center gap-2.5 px-4 py-2.5">
      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-fail-mark text-white">
        <X className="size-3" strokeWidth={3} />
      </span>
      <span className="font-semibold text-ink">{text}</span>
    </li>
  );
}
