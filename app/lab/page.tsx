"use client";

import { useState } from "react";
import { AnnotatedImage, type Annotation } from "@/components/AnnotatedImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resizeImage } from "@/lib/resize";
import type { AnalyzeResponse } from "@/lib/types";

type Prepared = Awaited<ReturnType<typeof resizeImage>>;

/** M0 test page: upload an image, see Gemini's raw facts and boxes. */
export default function LabPage() {
  const [image, setImage] = useState<Prepared | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [loading, setLoading] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setResult(null);
    try {
      const prepared = await resizeImage(file);
      if (image) URL.revokeObjectURL(image.url);
      setImage(prepared);
    } catch {
      setResult({ ok: false, error: "Görsel açılamadı. PNG, JPEG veya WebP deneyin." });
    }
  }

  async function analyze() {
    if (!image) return;
    setLoading(true);
    setResult(null);
    try {
      const body = new FormData();
      body.set("assetType", "story");
      body.set("file", image.file);
      const res = await fetch("/api/analyze", { method: "POST", body });
      setResult((await res.json()) as AnalyzeResponse);
    } catch (err) {
      setResult({ ok: false, error: err instanceof Error ? err.message : "Bağlantı hatası" });
    } finally {
      setLoading(false);
    }
  }

  const annotations: Annotation[] =
    result?.ok === true
      ? result.facts.texts.map((t, i) => ({
          id: String(i),
          box_2d: t.box_2d,
          label: t.content,
          tone: "neutral",
        }))
      : [];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">CheckAd · Gemini test sayfası (M0)</h1>
        <p className="text-sm text-muted-foreground">
          Bir story görseli yükleyin. Gemini&apos;nin okuduğu yazılar ve kutuları görselin üstünde görünür. Kural
          değerlendirmesi yok, yalnızca ham çıktı.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => onFile(e.target.files?.[0])}
          disabled={loading}
          className="text-sm file:mr-3 file:rounded-md file:border file:bg-muted file:px-3 file:py-1.5 file:text-sm"
        />
        <Button onClick={analyze} disabled={!image || loading}>
          {loading ? "Analiz ediliyor…" : "Analiz et"}
        </Button>
        {image && (
          <span className="text-xs text-muted-foreground">
            Gönderilecek boyut: {image.width}×{image.height}px
          </span>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-[auto_1fr]">
        <div>{image && <AnnotatedImage src={image.url} alt="Yüklenen görsel" annotations={annotations} />}</div>

        <div className="flex min-w-0 flex-col gap-4">
          {result?.ok === false && (
            <Card className="border-destructive">
              <CardHeader>
                <CardTitle>Hata</CardTitle>
                <CardDescription>{result.error}</CardDescription>
              </CardHeader>
            </Card>
          )}

          {result?.ok === true && (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>Okunan yazılar ({result.facts.texts.length})</CardTitle>
                  <CardDescription>
                    Model: {result.meta.model} · {(result.meta.ms / 1000).toFixed(1)} sn · Görünen markalar:{" "}
                    {result.facts.brands_visible.join(", ") || "yok"}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="flex flex-col gap-1.5 text-sm">
                    {result.facts.texts.map((t, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <Badge variant="outline">{t.kind}</Badge>
                        <span className="font-medium">{t.content}</span>
                        <code className="ml-auto text-xs text-muted-foreground">[{t.box_2d.join(", ")}]</code>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Ham JSON</CardTitle>
                </CardHeader>
                <CardContent>
                  <pre className="max-h-96 overflow-auto rounded bg-muted p-3 text-xs">
                    {JSON.stringify(result.facts, null, 2)}
                  </pre>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
