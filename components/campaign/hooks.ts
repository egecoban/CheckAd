"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { isDemoMode } from "@/lib/campaign/demo";
import { resetDemo } from "@/lib/campaign/store";

const noop = () => () => {};

/** ?demo=1, read on the client only (the server render and hydration see `false`). */
export function useDemoMode(): boolean {
  return useSyncExternalStore(noop, isDemoMode, () => false);
}

/** A query string value, read on the client only (null on the server and during hydration). */
export function useQueryParam(name: string): string | null {
  return useSyncExternalStore(
    noop,
    () => new URLSearchParams(window.location.search).get(name),
    () => null,
  );
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * FLIP for cards that move between board columns, whichever window caused the move: every element with
 * `data-flip="<id>"` under `root` slides from where it was to where it is now; a new one fades and slides in.
 * `signature` changes whenever the layout may have changed. Honors prefers-reduced-motion.
 */
export function useFlip(root: RefObject<HTMLElement | null>, signature: string) {
  const last = useRef<Map<string, { x: number; y: number }> | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduce = reducedMotion();
    const next = new Map<string, { x: number; y: number }>();
    for (const node of el.querySelectorAll<HTMLElement>("[data-flip]")) {
      const id = node.dataset.flip!;
      const r = node.getBoundingClientRect();
      const pos = { x: r.left + window.scrollX, y: r.top + window.scrollY };
      next.set(id, pos);
      if (reduce || !last.current) continue;
      const prev = last.current.get(id);
      if (!prev) {
        node.animate(
          [
            { opacity: 0, transform: "translateY(-18px) scale(0.96)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 480, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        );
        continue;
      }
      const dx = prev.x - pos.x;
      const dy = prev.y - pos.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      const far = Math.abs(dx) > 40;
      node.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)${far ? " scale(1.03)" : ""}`, zIndex: 5 },
          { transform: "none", zIndex: 5 },
        ],
        { duration: far ? 620 : 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    }
    last.current = next;
  }, [root, signature]);
}

/** Shift+R resets the demo (demo mode only; ignored while typing). */
export function useResetShortcut(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.key.toLocaleLowerCase("en") !== "r" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      e.preventDefault();
      void resetDemo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

/** Locks page scroll while a drawer or dialog is open. */
export function useScrollLock() {
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, []);
}
