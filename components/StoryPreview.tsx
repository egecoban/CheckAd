"use client";

import { useRef, useState } from "react";
import { Check, Eye, EyeOff, ImagePlus, Images, RefreshCw } from "lucide-react";
import { AnnotatedImage, type Annotation } from "@/components/AnnotatedImage";
import { InstagramStoryChrome } from "@/components/InstagramStoryChrome";
import { IPhoneFrame } from "@/components/IPhoneFrame";
import { Button } from "@/components/ui/button";
import type { Zone } from "@/lib/pixel";
import type { Box2D } from "@/lib/types";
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
  obstacles,
  approved = false,
}: {
  src: string | null;
  annotations: Annotation[];
  activeId: string | string[] | null;
  scanning: boolean;
  disabled: boolean;
  onFile: (file: File | undefined) => void;
  onDemo: () => void;
  /** UI zone the disclosure collides with (INF_005), tinted on the image. */
  collisionZone?: Zone | null;
  /** Every text box AI Agent read; label chips avoid covering them. */
  obstacles?: Box2D[];
  /** "Böyle düzeltilirse" view: `src` is the suggested version; a big green tick goes on the photo. */
  approved?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [chrome, setChrome] = useState(true);
  const pick = () => inputRef.current?.click();

  return (
    <div className="flex flex-col items-center gap-4 [--fh:min(calc(100vh-200px),700px)] max-md:[--fh:min(calc((100vw-40px)/0.488),640px)]">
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
          "rounded-[calc(var(--fh)*0.078)] transition-[scale,box-shadow] duration-500 ease-out-expo",
          dragging && "scale-[1.02] shadow-lift",
        )}
      >
        <IPhoneFrame screen={src ? "dark" : "light"}>
          {src ? (
            <div className="relative w-full">
              <AnnotatedImage
                src={src}
                alt="Yüklenen story görseli"
                annotations={scanning ? [] : annotations}
                activeId={activeId}
                obstacles={obstacles}
                className="w-full"
                imgClassName={cn(
                  "w-full rounded-[calc(var(--fh)*0.012)] transition-[filter] duration-500",
                  scanning && "brightness-[0.82] saturate-[0.85]",
                )}
              >
                <InstagramStoryChrome
                  visible={chrome}
                  highlight={scanning ? null : collisionZone}
                />
              </AnnotatedImage>
              {approved && !scanning && (
                <div
                  className={cn(
                    "pointer-events-none absolute inset-0 rounded-[calc(var(--fh)*0.012)] ring-4 ring-pass-mark ring-inset transition-opacity duration-300 [&>div]:transition-opacity [&>div]:duration-300",
                    activeId?.length && "[&>div]:opacity-0",
                  )}
                  aria-hidden
                >
                  <div className="absolute inset-x-0 top-[36%] flex flex-col items-center gap-3">
                    <span className="grid size-20 animate-pop place-items-center rounded-full bg-pass-mark text-white shadow-[0_0_0_8px_rgb(255_255_255/0.85),0_18px_40px_-10px_rgb(30_122_60/0.7)]">
                      <Check className="size-11" strokeWidth={3.2} />
                    </span>
                    <span className="animate-rise rounded-full bg-card px-4 py-1.5 text-sm font-bold text-pass shadow-card">
                      Böyle düzeltilirse yayına hazır
                    </span>
                  </div>
                </div>
              )}
              {scanning && (
                <div
                  className="pointer-events-none absolute inset-0 overflow-hidden rounded-[calc(var(--fh)*0.012)] [--sweep:calc(var(--fh)*0.86)]"
                  aria-hidden
                >
                  <div className="absolute inset-x-0 -top-24 h-24 animate-scan border-b-2 border-[#f08ac6] bg-[linear-gradient(to_bottom,transparent,rgb(124_77_244/0.4))] shadow-[0_6px_18px_rgb(229_57_155/0.45)]" />
                </div>
              )}
            </div>
          ) : (
            <div
              className={cn(
                "m-3 flex flex-1 flex-col items-center justify-center gap-5 self-stretch rounded-[calc(var(--fh)*0.04)] border-2 border-dashed px-5 text-center transition-colors",
                dragging ? "border-brand-400 bg-brand-50" : "border-brand-200",
              )}
            >
              <span className="grid size-14 place-items-center rounded-2xl bg-brand-600 text-white shadow-[0_10px_22px_-10px_rgb(102_52_220/0.8)]">
                <ImagePlus className="size-6" strokeWidth={2} aria-hidden />
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-[17px] font-bold text-ink">
                  Story görselini buraya bırakın
                </span>
                <span className="text-[13px] text-ink-soft">
                  PNG, JPEG veya WebP · dikey 9:16
                </span>
              </span>
              <span className="flex w-full max-w-[220px] flex-col gap-2">
                <Button onClick={pick} disabled={disabled}>
                  Bilgisayardan seç
                </Button>
                <Button
                  variant="ghost"
                  onClick={onDemo}
                  disabled={disabled}
                  className="text-brand-700"
                >
                  <Images data-icon="inline-start" aria-hidden />
                  Örnek story ile dene
                </Button>
              </span>
            </div>
          )}
        </IPhoneFrame>
      </div>

      {src && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button variant="outline" onClick={pick} disabled={disabled}>
            <RefreshCw data-icon="inline-start" aria-hidden />
            Görseli değiştir
          </Button>
          <Button
            variant="ghost"
            onClick={() => setChrome((v) => !v)}
            aria-pressed={chrome}
            className="text-brand-700"
          >
            {chrome ? (
              <EyeOff data-icon="inline-start" aria-hidden />
            ) : (
              <Eye data-icon="inline-start" aria-hidden />
            )}
            {chrome
              ? "Instagram arayüzünü gizle"
              : "Instagram arayüzünü göster"}
          </Button>
        </div>
      )}
    </div>
  );
}
