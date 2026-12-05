"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, KanbanSquare, LoaderCircle, Plus, RotateCcw } from "lucide-react";
import { useDemoMode, useResetShortcut } from "@/components/campaign/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCampaign } from "@/lib/campaign/actions";
import { columnCounts, COLUMNS, type BoardColumn } from "@/lib/campaign/model";
import { resetDemo, useCampaignStore } from "@/lib/campaign/store";
import { cn } from "@/lib/utils";

const DOT: Record<BoardColumn, string> = {
  review: "bg-brand-400",
  fixed: "bg-brand-600",
  influencer: "bg-warn-mark",
  ready: "bg-pass-mark",
};

const handles = (text: string) =>
  [...new Set(text.split(/[\s,;]+/).map((h) => h.trim().replace(/^@+/, "")).filter(Boolean))];

export default function CampaignsPage() {
  const store = useCampaignStore();
  const demo = useDemoMode();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", advertiser: "", handle: "", influencers: "" });
  const [saving, setSaving] = useState(false);
  useResetShortcut(demo);
  const q = demo ? "?demo=1" : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const c = await createCampaign({
        name: form.name.trim(),
        advertiser: form.advertiser.trim(),
        handle: form.handle.trim().replace(/^@+/, ""),
        influencers: handles(form.influencers),
      });
      router.push(`/campaigns/${c.id}${q}`);
    } finally {
      setSaving(false);
    }
  }

  const valid = form.name.trim() && form.advertiser.trim() && handles(form.influencers).length > 0;

  return (
    <main className="flex flex-col gap-6 px-8 pt-8 pb-12 max-md:px-4 max-md:pt-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <p className="flex items-center gap-2 text-[13px] font-semibold tracking-[0.06em] text-brand-600 uppercase">
            <KanbanSquare className="size-4" aria-hidden />
            Kampanyalar
          </p>
          <h1 className="text-[30px] leading-tight font-bold tracking-[-0.03em] text-ink max-md:text-[26px]">Kampanyalarınız</h1>
          <p className="max-w-[64ch] text-ink-soft">
            Her kampanyanın kendi panosu var: influencer’lar gönderir, ajan kontrol eder, siz onaylarsınız.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {demo && (
            <Button variant="ghost" onClick={() => void resetDemo()} className="text-brand-700" title="Kısayol: Shift+R">
              <RotateCcw data-icon="inline-start" aria-hidden />
              Demo’yu sıfırla
            </Button>
          )}
          <Button onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
            <Plus data-icon="inline-start" aria-hidden />
            Yeni kampanya
          </Button>
        </div>
      </header>

      {creating && (
        <form
          onSubmit={(e) => void submit(e)}
          className="grid animate-rise gap-4 rounded-3xl bg-card p-5 shadow-card ring-1 ring-brand-100/70 md:grid-cols-2"
          aria-label="Yeni kampanya"
        >
          <Field id="c-name" label="Kampanya adı" value={form.name} onChange={(name) => setForm({ ...form, name })} placeholder="Lumi Bahar Kampanyası" />
          <Field id="c-adv" label="Reklam veren" value={form.advertiser} onChange={(advertiser) => setForm({ ...form, advertiser })} placeholder="Lumi Cosmetics" />
          <Field id="c-handle" label="Instagram hesabı" value={form.handle} onChange={(handle) => setForm({ ...form, handle })} placeholder="@lumicosmetics" />
          <Field
            id="c-inf"
            label="Influencer hesapları"
            value={form.influencers}
            onChange={(influencers) => setForm({ ...form, influencers })}
            placeholder="@damlademirci, @nisaakgun"
            hint="Virgül ya da boşlukla ayırın."
          />
          <div className="flex justify-end gap-2 md:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={!valid || saving}>
              {saving && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
              Kampanyayı oluştur
            </Button>
          </div>
        </form>
      )}

      {!store.loaded ? (
        <div className="grid min-h-[30vh] place-items-center text-ink-soft">
          <LoaderCircle className="size-6 animate-spin" aria-label="Yükleniyor" />
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {store.campaigns.map((c) => {
            const counts = columnCounts(store.submissions.filter((s) => s.campaignId === c.id));
            const total = Object.values(counts).reduce((a, b) => a + b, 0);
            return (
              <li key={c.id}>
                <Link
                  href={`/campaigns/${c.id}${q}`}
                  className="group flex h-full flex-col gap-4 rounded-3xl bg-card p-5 shadow-card ring-1 ring-brand-100/70 transition-[box-shadow,translate] duration-300 hover:-translate-y-0.5 hover:shadow-lift"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <h2 className="truncate text-[18px] font-bold text-ink">{c.name}</h2>
                      <p className="truncate text-[13px] text-ink-soft">
                        {c.advertiser} · @{c.handle} · {c.influencers.length} influencer
                      </p>
                    </div>
                    <ArrowRight className="size-5 shrink-0 text-brand-500 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
                  </div>
                  <div className="flex h-2 overflow-hidden rounded-full bg-brand-50" aria-hidden>
                    {COLUMNS.map((col) =>
                      counts[col.id] ? <span key={col.id} className={cn("h-full", DOT[col.id])} style={{ flexGrow: counts[col.id] }} /> : null,
                    )}
                  </div>
                  <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
                    {COLUMNS.map((col) => (
                      <li key={col.id} className="flex items-center gap-2">
                        <span className={cn("size-2 shrink-0 rounded-full", DOT[col.id])} aria-hidden />
                        <span className="truncate text-ink-soft">{col.title}</span>
                        <span className="ml-auto font-bold text-ink tabular-nums">{counts[col.id]}</span>
                      </li>
                    ))}
                  </ul>
                  {total === 0 && <p className="text-[13px] text-ink-soft">Henüz içerik yok.</p>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" />
      {hint && <p className="text-[12px] text-ink-soft">{hint}</p>}
    </div>
  );
}
