"use client";

import { useRef, useState } from "react";
import { Eye, EyeOff, ImagePlus, Images, RefreshCw } from "lucide-react";
import { AnnotatedImage, type Annotation } from "@/components/AnnotatedImage";
import { InstagramStoryChrome } from "@/components/InstagramStoryChrome";
import { Button } from "@/components/ui/button";
import type { Zone } from "@/lib/pixel";
import { cn } from "@/lib/utils";

const ACCEPT = "image/png,image/jpeg,image/webp";

/**
 * Story-shaped preview: an upload drop zone until an image exists, then the image
 * with violation boxes over Instagram's own story UI. While analysis runs, a scan line sweeps the frame.
 */
export function StoryPreview({
  src,
  annotations,
  activeId,
  scanning,
  disabled,
  onFile,
  onDemo,
  collisionZone,
}: {
  src: string | null;
  annotations: Annotation[];
  activeId: string | null;
  scanning: boolean;
  disabled: boolean;
  onFile: (file: File | undefined) => void;
  onDemo: () => void;
  /** UI zone the disclosure collides with (INF_005), tinted on the image. */
  collisionZone?: Zone | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [chrome, setChrome] = useState(true);
  const pick = () => inputRef.current?.click();

  return (
    <div className="flex flex-col items-center gap-4 [--fh:min(calc(100vh-210px),660px)]">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <div
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) onFile(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "relative h-[var(--fh)] w-[calc(var(--fh)*9/16)] rounded-[34px] p-2.5 transition-[background-color,box-shadow] duration-300",
          src ? "bg-ink shadow-raised" : "bg-card shadow-card",
          dragging && "bg-blue-100 shadow-raised",
        )}
      >
        {src ? (
          <div className="relative grid size-full place-items-center overflow-hidden rounded-[26px] bg-[#0c1620]">
            <AnnotatedImage
              src={src}
              alt="Yüklenen story görseli"
              annotations={scanning ? [] : annotations}
              activeId={activeId}
              imgClassName={cn(
                "max-h-[calc(var(--fh)-20px)] max-w-full transition-[filter] duration-500",
                scanning && "brightness-[0.82] saturate-[0.85]",
              )}
            >
              <InstagramStoryChrome visible={chrome} highlight={scanning ? null : collisionZone} />
            </AnnotatedImage>
            {scanning && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
                <div className="absolute inset-x-0 -top-24 h-24 animate-scan border-b-2 border-blue-100 bg-[linear-gradient(to_bottom,transparent,rgb(127_179_213/0.35))]" />
              </div>
            )}
          </div>
        ) : (
          <div
            className={cn(
              "flex size-full flex-col items-center justify-center gap-5 rounded-[26px] border-2 border-dashed px-6 text-center transition-colors",
              dragging ? "border-blue-400 bg-blue-50" : "border-blue-200",
            )}
          >
            <span className="grid size-14 place-items-center rounded-full bg-blue-100 text-blue-700">
              <ImagePlus className="size-6" strokeWidth={2} aria-hidden />
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-[17px] font-bold text-ink">Story görselini buraya bırakın</span>
              <span className="text-[13px] text-ink-soft">PNG, JPEG veya WebP · dikey 9:16</span>
            </span>
            <span className="flex w-full max-w-[220px] flex-col gap-2">
              <Button onClick={pick} disabled={disabled}>
                Bilgisayardan seç
              </Button>
              <Button variant="ghost" onClick={onDemo} disabled={disabled} className="text-blue-700">
                <Images data-icon="inline-start" aria-hidden />
                Örnek story ile dene
              </Button>
            </span>
          </div>
        )}
      </div>

      {src && (
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={pick} disabled={disabled}>
            <RefreshCw data-icon="inline-start" aria-hidden />
            Görseli değiştir
          </Button>
          <Button variant="ghost" onClick={() => setChrome((v) => !v)} aria-pressed={chrome} className="text-blue-700">
            {chrome ? <EyeOff data-icon="inline-start" aria-hidden /> : <Eye data-icon="inline-start" aria-hidden />}
            {chrome ? "Instagram arayüzünü gizle" : "Instagram arayüzünü göster"}
          </Button>
        </div>
      )}
    </div>
  );
}
