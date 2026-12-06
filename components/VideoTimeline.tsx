"use client";

import { useEffect, useRef, useState } from "react";
import { Clapperboard, Eye, EyeOff, Film, Pause, Play, RefreshCw } from "lucide-react";
import { labelClass, toneClass } from "@/components/AnnotatedImage";
import { InstagramReelsChrome } from "@/components/InstagramReelsChrome";
import { IPhoneFrame } from "@/components/IPhoneFrame";
import { Button } from "@/components/ui/button";
import { boxToPercentStyle } from "@/lib/box";
import type { Zone } from "@/lib/pixel";
import type { TimelineBand, TimelineMarker, TimelineTone } from "@/lib/reels-view";
import { clock } from "@/lib/rules/video";
import { cn } from "@/lib/utils";

const ACCEPT = "video/mp4,video/quicktime,video/webm";

const bandClass: Record<TimelineTone, string> = {
  fail: "bg-fail-mark",
  warn: "bg-warn-mark",
  pass: "bg-pass-mark",
};

/**
 * Reels player (spec §3): the video in the iPhone frame with the on-screen text boxes drawn while they
 * are visible, and below it a timeline: the window the disclosure must appear in, bands for when the
 * disclosure (or a look-alike tag) is on screen, and markers for risky spoken claims. Clicking a band,
 * a marker or the track jumps the video there. Until a video exists, an upload drop zone.
 */
export function VideoTimeline({
  src,
  videoRef,
  bands,
  markers,
  windowSec,
  durationHint,
  collisionZone,
  scanning,
  disabled,
  onFile,
  onDemo,
  onSeek,
}: {
  src: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  bands: TimelineBand[];
  markers: TimelineMarker[];
  /** The disclosure must appear within the first `windowSec` seconds (VID_001 maxStartSec). */
  windowSec: number;
  /** Duration from AI Agent, used until the browser has read the video's own duration. */
  durationHint?: number;
  /** UI zone the disclosure collides with (INF_005), tinted on the video. */
  collisionZone?: Zone | null;
  scanning: boolean;
  disabled: boolean;
  onFile: (file: File | undefined) => void;
  onDemo: () => void;
  onSeek: (t: number) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  /** Instagram's Reels UI over the video (illustrative; INF_005 uses data/ui-zones.json). */
  const [chrome, setChrome] = useState(true);
  const pick = () => inputRef.current?.click();

  // Smooth playhead while playing (timeupdate alone fires only ~4 times a second).
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      if (videoRef.current) setTime(videoRef.current.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, videoRef]);

  const total = duration || durationHint || 0;
  const pct = (t: number) => (total > 0 ? `${Math.min(100, Math.max(0, (t / total) * 100))}%` : "0%");
  const visible = scanning ? [] : bands.filter((b) => time >= b.start - 0.05 && time <= b.end + 0.05);
  const ticks = total > 0 ? Array.from({ length: Math.floor(total / 5) + 1 }, (_, i) => i * 5) : [];

  function toggle() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  }

  function seekFromTrack(e: React.MouseEvent<HTMLDivElement>) {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || total <= 0) return;
    onSeek(((e.clientX - rect.left) / rect.width) * total);
  }

  return (
    <div className="flex flex-col items-center gap-4 [--fh:min(calc(100vh-340px),640px)] min-[1400px]:[--fh:min(calc(100vh-320px),660px)] max-md:w-full max-md:[--fh:min(calc((100vw-72px)/0.488),600px)]">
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
              <video
                key={src}
                ref={videoRef}
                src={src}
                playsInline
                preload="auto"
                onClick={toggle}
                onLoadedMetadata={(e) => {
                  setDuration(e.currentTarget.duration || 0);
                  setTime(e.currentTarget.currentTime);
                  setPlaying(!e.currentTarget.paused);
                }}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                onSeeked={(e) => setTime(e.currentTarget.currentTime)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                className={cn(
                  "block w-full cursor-pointer rounded-[calc(var(--fh)*0.012)] transition-[filter] duration-500",
                  scanning && "brightness-[0.82] saturate-[0.85]",
                )}
                aria-label="Yüklenen Reels videosu"
              />

              {collisionZone && !scanning && (
                <div
                  className="pointer-events-none absolute border-2 border-dashed border-fail-mark bg-fail-mark/20"
                  style={{
                    left: `${collisionZone.x * 100}%`,
                    top: `${collisionZone.y * 100}%`,
                    width: `${collisionZone.w * 100}%`,
                    height: `${collisionZone.h * 100}%`,
                  }}
                  aria-hidden
                />
              )}

              <InstagramReelsChrome visible={chrome && !scanning} />

              {visible.map((b) => (
                <div
                  key={b.id}
                  className="pointer-events-none absolute animate-box-in"
                  style={boxToPercentStyle(b.box_2d)}
                  aria-hidden
                >
                  <div className={cn("absolute -inset-1 rounded-md border-2", toneClass[b.tone])} />
                  <span
                    className={cn(
                      "absolute right-[-4px] bottom-full mb-2 max-w-[220px] truncate rounded-full px-2 py-0.5 text-[11px] leading-4 font-bold whitespace-nowrap shadow-sm",
                      labelClass[b.tone],
                    )}
                  >
                    {b.label}
                  </span>
                </div>
              ))}

              {!playing && !scanning && (
                <button
                  type="button"
                  onClick={toggle}
                  className="absolute top-1/2 left-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-transform hover:scale-105"
                  aria-label="Oynat"
                >
                  <Play className="size-6 translate-x-0.5 fill-current" aria-hidden />
                </button>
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
                <Clapperboard className="size-6" strokeWidth={2} aria-hidden />
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-[17px] font-bold text-ink">Reels videosunu buraya bırakın</span>
                <span className="text-[13px] text-ink-soft">MP4, MOV veya WebM · dikey 9:16 · en fazla 30 sn</span>
              </span>
              <span className="flex w-full max-w-[220px] flex-col gap-2">
                <Button onClick={pick} disabled={disabled}>
                  Bilgisayardan seç
                </Button>
                <Button variant="ghost" onClick={onDemo} disabled={disabled} className="text-brand-700">
                  <Film data-icon="inline-start" aria-hidden />
                  Örnek Reels ile dene
                </Button>
              </span>
            </div>
          )}
        </IPhoneFrame>
      </div>

      {src && (
        <section
          aria-label="Zaman çizelgesi"
          className="flex w-[max(calc(var(--fh)*0.488+48px),360px)] max-md:w-full flex-col gap-3 rounded-3xl bg-card px-4 pt-3.5 pb-4 shadow-card ring-1 ring-brand-100/70"
        >
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              onClick={toggle}
              disabled={scanning}
              aria-label={playing ? "Duraklat" : "Oynat"}
            >
              {playing ? <Pause className="fill-current" aria-hidden /> : <Play className="fill-current" aria-hidden />}
            </Button>
            <span className="text-sm font-semibold text-ink tabular-nums">
              {clock(time)} <span className="font-normal text-ink-soft">/ {clock(total)}</span>
            </span>
          </div>

          {/* Track: click anywhere to jump; bands and markers are buttons of their own. */}
          <div ref={trackRef} className="relative cursor-pointer select-none" onClick={seekFromTrack}>
            {windowSec > 0 && total > 0 && (
              <div
                className="pointer-events-none absolute top-0 bottom-5 left-0 rounded-l-md border-r-2 border-dashed border-brand-300 bg-brand-100/70"
                style={{ width: pct(windowSec) }}
                aria-hidden
              />
            )}

            <Lane label="Ekrandaki ibare">
              {bands.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  title={`${clock(b.start)}–${clock(b.end)} · ${b.content} · ${b.label}`}
                  aria-label={`${clock(b.start)}: ${b.content}, ${b.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(b.start);
                  }}
                  className={cn(
                    "absolute inset-y-1 min-w-2 rounded-full shadow-sm ring-2 ring-white transition-transform hover:scale-y-125 focus-visible:outline-2 focus-visible:outline-brand-500",
                    bandClass[b.tone],
                  )}
                  style={{ left: pct(b.start), width: pct(b.end - b.start) }}
                />
              ))}
            </Lane>

            <Lane label="Söylenenler">
              {markers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={`${clock(m.t)} · ${m.label}${m.quote ? ` · “${m.quote}”` : ""}`}
                  aria-label={`${clock(m.t)}: ${m.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(m.t);
                  }}
                  className={cn(
                    "absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-sm ring-2 ring-white transition-transform hover:scale-125 focus-visible:outline-2 focus-visible:outline-brand-500",
                    bandClass[m.tone],
                  )}
                  style={{ left: pct(m.t) }}
                />
              ))}
            </Lane>

            {total > 0 && (
              <div
                className="pointer-events-none absolute -top-1 bottom-0 w-0.5 -translate-x-1/2 rounded-full bg-brand-800"
                style={{ left: pct(time) }}
                aria-hidden
              >
                <span className="absolute -top-1 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-brand-800" />
              </div>
            )}

            <div className="relative mt-1.5 h-4 text-[11px] text-ink-soft tabular-nums" aria-hidden>
              {ticks.map((t) => (
                <span
                  key={t}
                  className={cn("absolute", t === 0 ? "" : "-translate-x-1/2")}
                  style={{ left: pct(t) }}
                >
                  {clock(t)}
                </span>
              ))}
            </div>
          </div>

          <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-[12px] text-ink-soft">
            <Legend swatch="rounded-sm border border-dashed border-brand-300 bg-brand-100">
              İlk {windowSec} sn
            </Legend>
            {bands.some((b) => b.tone === "pass") && <Legend swatch="rounded-full bg-pass-mark">Reklam ibaresi</Legend>}
            {bands.some((b) => b.tone === "fail") && <Legend swatch="rounded-full bg-fail-mark">Sorunlu ibare</Legend>}
            {markers.some((m) => m.tone === "warn") && <Legend swatch="rounded-full bg-warn-mark">Riskli iddia</Legend>}
            {markers.some((m) => m.tone === "fail") && <Legend swatch="rounded-full bg-fail-mark">Yasak iddia</Legend>}
            {markers.some((m) => m.tone === "pass") && <Legend swatch="rounded-full bg-pass-mark">Sesli ibare</Legend>}
          </ul>
        </section>
      )}

      {src && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button variant="outline" onClick={pick} disabled={disabled}>
            <RefreshCw data-icon="inline-start" aria-hidden />
            Videoyu değiştir
          </Button>
          <Button
            variant="ghost"
            onClick={() => setChrome((v) => !v)}
            aria-pressed={chrome}
            className="text-brand-700"
          >
            {chrome ? <EyeOff data-icon="inline-start" aria-hidden /> : <Eye data-icon="inline-start" aria-hidden />}
            {chrome ? "Instagram arayüzünü gizle" : "Instagram arayüzünü göster"}
          </Button>
        </div>
      )}
    </div>
  );
}

function Lane({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="relative">
      <p className="relative pt-1 pl-1.5 text-[11px] font-semibold text-ink-soft">{label}</p>
      <div className="relative h-6 rounded-full bg-brand-50/80">{children}</div>
    </div>
  );
}

function Legend({ swatch, children }: { swatch: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className={cn("size-2.5 shrink-0", swatch)} aria-hidden />
      {children}
    </li>
  );
}
